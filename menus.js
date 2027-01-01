import * as irc from "./lib/irc.js";
import { strip as stripANSI } from "./lib/ansi.js";
import { formatTime } from "./lib/datefmt.js";
import { hideSpoilers } from "./lib/format.js";
import { memberActions } from "./components/member-list.js";
import { BufferType, ServerStatus, Unread, State, getServerName } from "./state.js";

// What a right-click (or a long-press) offers, depending on what's under it.
// Each function returns { title, items, onSelect } for ContextMenu, or null
// to leave the browser's own menu.

async function copyText(app, text) {
	try {
		if (navigator.clipboard) {
			await navigator.clipboard.writeText(text);
			return;
		}
		// Plain HTTP pages have no navigator.clipboard
		let el = document.createElement("textarea");
		el.value = text;
		el.style.position = "fixed";
		el.style.opacity = "0";
		document.body.appendChild(el);
		el.select();
		let ok = document.execCommand("copy");
		el.remove();
		if (!ok) {
			throw new Error("not allowed by the browser");
		}
	} catch (err) {
		app.showError("Copy failed: " + err.message);
	}
}

function oneLine(text) {
	return text.replace(/\s*\n\s*/g, " ").trim();
}

function getActiveBuffer(app) {
	return app.state.buffers.get(app.state.activeBuffer);
}

// The selected text, with hidden spoilers replaced: they're only hidden by
// CSS, so the browser includes them.
function selectionForQuote(selection) {
	let nodes = [];
	for (let el of document.querySelectorAll("#buffer .spoiler:not(.shown)")) {
		if (!selection.containsNode(el, true)) {
			continue;
		}
		let walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		let isFirst = true;
		while (walker.nextNode()) {
			nodes.push([walker.currentNode, walker.currentNode.data]);
			walker.currentNode.data = isFirst ? "[spoiler]" : "";
			isFirst = false;
		}
	}
	let text = selection.toString();
	nodes.forEach(([node, data]) => {
		node.data = data;
	});
	return text;
}

function selectionMenu(app, text, quote) {
	let items = [["copy", "Copy"]];
	if (getActiveBuffer(app).type !== BufferType.SERVER) {
		items.push(["quote", "Quote"]);
	}
	return {
		items,
		onSelect: (action) => {
			if (action === "copy") {
				copyText(app, text);
			} else {
				app.composer.current?.insertQuote(oneLine(quote));
			}
		},
	};
}

function nickMenu(app, nick) {
	let buf = getActiveBuffer(app);
	let client = app.clients.get(buf.server);
	if (!client) {
		return null;
	}
	if (client.isMyNick(nick)) {
		return {
			title: client.nick,
			items: [["whois", "Whois"], ["nick", "Change nickname"]],
			onSelect: (action) => {
				if (action === "nick") {
					app.composer.current?.setText("/nick ");
				} else {
					app.handleMemberAction(action, client.nick);
				}
			},
		};
	}
	let present = buf.type === BufferType.CHANNEL && buf.members.has(nick);
	let membership = present ? buf.members.get(nick) || "" : "";
	let myMembership = present ? buf.members.get(client.nick) || "" : "";
	return {
		title: nick,
		items: memberActions(nick, membership, myMembership, app.isNickIgnored(nick)),
		onSelect: (action) => app.handleMemberAction(action, nick),
	};
}

// A #channel in a message or the topic, or an irc:// link to one, which may be
// on another network
function channelLinkMenu(app, href, url) {
	let name = url.entity;
	let server = app.findServerByURL(url);
	if (!server) {
		return {
			title: name,
			items: [["open-url", "Open link"], ["copy-link", "Copy link"]],
			onSelect: (action) => {
				if (action === "copy-link") {
					copyText(app, href);
				} else if (!app.openURL(href)) {
					window.location.href = href;
				}
			},
		};
	}
	let existing = State.getBuffer(app.state, { server, name });
	let joined = existing && existing.joined;
	return {
		title: name,
		items: [joined ? ["open", "Go to channel"] : ["join", "Join channel"], ["copy", "Copy name"]],
		onSelect: (action) => {
			switch (action) {
			case "open":
				app.switchBuffer(existing.id);
				break;
			case "join":
				app.open(name, server);
				break;
			case "copy":
				copyText(app, name);
				break;
			}
		},
	};
}

function linkMenu(app, href) {
	return {
		items: [["open", "Open link"], ["copy-link", "Copy link"]],
		onSelect: (action) => {
			if (action === "open") {
				window.open(href, "_blank", "noopener,noreferrer");
			} else {
				copyText(app, href);
			}
		},
	};
}

// A line in the message area. Messages are taken from the message itself,
// events (joins, modes...) as they're shown.
function describeLine(app, line) {
	let buf = getActiveBuffer(app);
	let msg = null;
	if (line.dataset.key && !line.classList.contains("foldgroup-summary")) {
		msg = buf.messages.find((m) => String(m.key) === line.dataset.key);
	}
	let isTalk = msg && (msg.command === "PRIVMSG" || msg.command === "NOTICE");
	if (!isTalk || buf.redacted.has(msg.tags.msgid)) {
		// innerText leaves out what the layout hides
		let text = oneLine(line.innerText);
		return { msg: null, nick: null, text, copy: text, quote: text };
	}

	let nick = msg.prefix.name;
	let raw = msg.params[1];
	let who = msg.command === "NOTICE" ? `-${nick}-` : `<${nick}>`;
	let ctcp = irc.parseCTCP(msg);
	if (ctcp) {
		raw = ctcp.param;
		who = ctcp.command === "ACTION" ? `* ${nick}` : `* ${nick} CTCP ${ctcp.command}`;
	}
	let text = stripANSI(raw);
	return {
		// Null for CTCP requests, which can't be answered with a message
		msg: ctcp && ctcp.command !== "ACTION" ? null : msg,
		nick,
		text,
		copy: `[${formatTime(new Date(msg.tags.time))}] ${who} ${text}`,
		// Quoting mustn't give a spoiler away
		quote: `${who} ${hideSpoilers(raw)}`,
	};
}

function lineMenu(app, line, isTouch) {
	let info = describeLine(app, line);
	if (!info.text) {
		return null;
	}
	let items = [];
	let buf = getActiveBuffer(app);
	let client = app.clients.get(buf.server);
	if (info.msg && info.msg.tags.msgid && buf.type !== BufferType.SERVER && client && client.status === ServerStatus.REGISTERED) {
		if (client.canReply()) {
			items.push(["reply", "Reply"]);
		}
		if (client.canReact()) {
			items.push(["react", "React…"]);
		}
	}
	items.push(["copy-message", "Copy message"]);
	if (getActiveBuffer(app).type !== BufferType.SERVER) {
		items.push(["quote", "Quote"]);
	}
	if (isTouch) {
		// With a mouse, drag to select
		items.push(["select", "Select text"]);
	}
	return {
		title: info.nick,
		items,
		onSelect: (action) => {
			switch (action) {
			case "reply":
				app.startReply(buf.id, info.msg);
				break;
			case "react":
				app.openDialog("react", { bufferID: buf.id, msg: info.msg });
				break;
			case "copy-message":
				copyText(app, info.copy);
				break;
			case "quote":
				app.composer.current?.insertQuote(oneLine(info.quote));
				break;
			case "select":
				app.openDialog("select-text", { nick: info.nick, text: info.text });
				break;
			}
		},
	};
}

// Moving around in the message area
function logMenu(app) {
	let items = [];
	let log = app.buffer.current;
	if (log.querySelector(".unread-separator")) {
		items.push(["jump-unread", "Jump to first unread"]);
	}
	if (log.scrollHeight - log.scrollTop - log.clientHeight > 40) {
		items.push(["jump-bottom", "Jump to the bottom"]);
	}
	return {
		items,
		onSelect: (action) => {
			if (action === "jump-unread") {
				log.querySelector(".unread-separator")?.scrollIntoView({ block: "center" });
			} else {
				log.scrollTop = log.scrollHeight;
			}
		},
	};
}

function topicMenu(app) {
	let buf = getActiveBuffer(app);
	if (buf.type !== BufferType.CHANNEL) {
		return null;
	}
	let items = [];
	if (buf.topic) {
		items.push(["copy", "Copy topic"]);
	}
	let client = app.clients.get(buf.server);
	if (client && /[~&@%]/.test(buf.members.get(client.nick) || "")) {
		items.push(["edit", "Edit topic"]);
	}
	if (items.length === 0) {
		return null;
	}
	return {
		items,
		onSelect: (action) => {
			if (action === "copy") {
				copyText(app, stripANSI(buf.topic));
			} else {
				app.composer.current?.setText("/topic " + (buf.topic || ""));
			}
		},
	};
}

function serverMenu(app, buf) {
	let server = app.state.servers.get(buf.server);
	let network = app.state.bouncerNetworks.get(server.bouncerNetID);
	let ready = server.status === ServerStatus.REGISTERED;
	let isBouncerRoot = server.isBouncer && !server.bouncerNetID;
	let unread = [...app.state.buffers.values()].filter((b) => b.server === buf.server && b.unread !== Unread.NONE);

	let items = [];
	if (unread.length > 0) {
		items.push(["read", isBouncerRoot ? "Mark as read" : "Mark network as read"]);
	}
	if (app.state.servers.size > 1 && [...app.state.buffers.values()].some((b) => b.unread !== Unread.NONE)) {
		items.push(["read-all", "Mark all as read"]);
	}
	if (ready && isBouncerRoot) {
		items.push(["add", "Add network…"]);
	} else if (ready) {
		if (!network || network.state === "connected") {
			items.push(["join", "Join channel…"]);
		}
		if (network) {
			items.push(["manage", "Manage network…"]);
		}
	}
	if (app.canRegister(buf.server) && !isBouncerRoot) {
		items.push(["register", "Register nickname…"]);
	}
	items.push(null, ["close", "Disconnect", true]);
	return {
		title: getServerName(server, network),
		items,
		onSelect: (action) => {
			switch (action) {
			case "register":
				app.handleRegisterClick(buf.server);
				break;
			case "read":
				unread.forEach((b) => app.markBufferAsRead(b.id));
				break;
			case "read-all":
				app.markAllAsRead();
				break;
			case "add":
				app.handleAddNetworkClick();
				break;
			case "join":
				app.handleJoinClick(buf);
				break;
			case "manage":
				app.handleManageNetworkClick(buf.server);
				break;
			case "close":
				app.handleBufferListClose(buf.id);
				break;
			}
		},
	};
}

function bufferMenu(app, buf) {
	if (buf.type === BufferType.SERVER) {
		return serverMenu(app, buf);
	}

	let items = [];
	if (buf.unread !== Unread.NONE) {
		items.push(["read", "Mark as read"]);
	}
	let isChannel = buf.type === BufferType.CHANNEL;
	if (isChannel && !buf.joined) {
		items.push(["join", "Join channel"]);
	}
	if (!isChannel) {
		items.push(["whois", "Whois"]);
	}
	let isMuted = app.getNotifyLevel(buf.server, buf.name) === "mute";
	items.push([isMuted ? "unmute" : "mute", isMuted ? "Unmute" : "Mute"]);
	items.push(["options", "Display options…"]);
	if (isChannel && buf.joined) {
		items.push(null, ["modes", "Channel modes…"], ["bans", "Ban list…"]);
	}
	let closeLabel = "Close conversation";
	if (isChannel) {
		closeLabel = buf.joined ? "Leave channel" : "Close channel";
	}
	items.push(null, ["close", closeLabel, true]);

	return {
		title: buf.name,
		items,
		onSelect: (action) => {
			switch (action) {
			case "read":
				app.markBufferAsRead(buf.id);
				break;
			case "join":
				app.handleJoinClick(buf);
				break;
			case "whois":
				app.whois(app.clients.get(buf.server), buf.name);
				break;
			case "mute":
			case "unmute":
				app.setMuted(buf, action === "mute");
				break;
			case "modes":
				app.openChannelModes(buf);
				break;
			case "bans":
				app.openBanList(buf);
				break;
			case "options":
				app.openDialog("display-options", { server: buf.server, name: buf.name });
				break;
			case "close":
				app.handleBufferListClose(buf.id);
				break;
			}
		},
	};
}

// Several menus in one, each with its own actions (keys must differ).
function join(...menus) {
	menus = menus.filter((menu) => menu && menu.items.length > 0);
	if (menus.length === 0) {
		return null;
	}
	return {
		title: menus.find((menu) => menu.title)?.title,
		items: menus.flatMap((menu, i) => i > 0 ? [null, ...menu.items] : menu.items),
		onSelect: (action) => {
			menus.find((menu) => menu.items.some((item) => item && item[0] === action)).onSelect(action);
		},
	};
}

export default function contextMenu(app, event) {
	let target = event.target;
	if (!(target instanceof Element) || !getActiveBuffer(app)) {
		return null;
	}

	let bufferEl = target.closest("#buffer-list [data-buffer-id]");
	if (bufferEl) {
		let buf = app.state.buffers.get(Number(bufferEl.dataset.bufferId));
		return buf ? bufferMenu(app, buf) : null;
	}
	let nickEl = target.closest(":is(#buffer, #member-list) [data-nick]");

	let log = target.closest("#buffer");
	let topic = target.closest("#buffer-header :is(.description, .description-panel)");
	if (!nickEl && !log && !topic) {
		return null;
	}
	// The browser's menu can save or open these
	if (target.closest("img, video, audio, input, textarea")) {
		return null;
	}

	let isTouch = event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents || event.mozInputSource === 5;
	let selection = window.getSelection();
	if (isTouch) {
		// The long-press picked a word
		selection.removeAllRanges();
	} else if (log && !selection.isCollapsed && selection.containsNode(target, true)) {
		let text = selection.toString().trim();
		if (text) {
			return selectionMenu(app, text, selectionForQuote(selection));
		}
	}

	if (nickEl) {
		return nickMenu(app, nickEl.dataset.nick);
	}

	let line = log && target.closest(".logline:not(.nag)");
	let messageMenu = line ? lineMenu(app, line, isTouch) : null;

	// Not the timestamp's link to the message
	let href = target.closest(".timestamp") ? null : target.closest("a[href]")?.getAttribute("href");
	if (href && /^https?:/i.test(href)) {
		return join(linkMenu(app, href), messageMenu);
	}
	let ircURL = href ? irc.parseURL(href) : null;
	if (ircURL && ircURL.entity && ircURL.enttype !== "user") {
		return channelLinkMenu(app, href, ircURL);
	}

	if (topic) {
		return topicMenu(app);
	}
	if (messageMenu) {
		return join(messageMenu, logMenu(app));
	}
	return join(logMenu(app), bufferMenu(app, getActiveBuffer(app)));
}
