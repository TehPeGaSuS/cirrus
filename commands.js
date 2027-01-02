import * as irc from "./lib/irc.js";
import { SERVER_BUFFER, BufferType, ServerStatus, Unread } from "./state.js";
import { formatBanMask } from "./lib/usermask.js";
import { markup } from "./lib/markup.js";
import slap, { pick } from "./lib/slap.js";

function getActiveClient(app) {
	let buf = app.state.buffers.get(app.state.activeBuffer);
	if (!buf) {
		throw new Error("Not connected to server");
	}
	return app.clients.get(buf.server);
}

function getActiveTarget(app) {
	let activeBuffer = app.state.buffers.get(app.state.activeBuffer);
	if (!activeBuffer) {
		throw new Error("Not in a buffer");
	}
	return activeBuffer.name;
}

function getActiveChannel(app) {
	let activeBuffer = app.state.buffers.get(app.state.activeBuffer);
	if (!activeBuffer || activeBuffer.type !== BufferType.CHANNEL) {
		throw new Error("Not in a channel");
	}
	return activeBuffer.name;
}

// Build the mask from config "banMask" (%n nick, %i ident, %h host,
// %a account). Uses the cached user info, falling back to WHOIS.
export async function getBanMask(app, nick) {
	let client = getActiveClient(app);
	let buf = app.state.buffers.get(app.state.activeBuffer);
	let server = buf && app.state.servers.get(buf.server);
	let cached = server && server.users.get(nick);
	let user;
	if (cached && cached.username && cached.hostname) {
		user = { nick, username: cached.username, hostname: cached.hostname, account: cached.account };
	} else {
		let whois = await client.whois(nick);
		const info = whois[irc.RPL_WHOISUSER].params;
		let account = whois["330"] ? whois["330"].params[2] : null;
		user = { nick, username: info[2], hostname: info[3], account };
	}
	return formatBanMask(app.config.banMask, user);
}

async function setUserHostMode(app, args, mode) {
	let nick = args[0];
	if (!nick) {
		throw new Error("Missing nick");
	}
	let activeChannel = getActiveChannel(app);
	let client = getActiveClient(app);
	let mask = nick.includes("!") || nick.includes("@") ? nick : await getBanMask(app, nick);
	client.send({
		command: "MODE",
		params: [activeChannel, mode, mask],
	});
}

function markServerBufferUnread(app) {
	let activeBuffer = app.state.buffers.get(app.state.activeBuffer);
	if (!activeBuffer || activeBuffer.type === BufferType.SERVER) {
		return;
	}
	app.setBufferState({ server: activeBuffer.server }, (buf) => {
		return { unread: Unread.union(buf.unread, Unread.MESSAGE) };
	});
}

const join = {
	name: "join",
	usage: "<name> [password]",
	description: "Join a channel",
	execute: (app, args) => {
		let channel = args[0];
		if (!channel) {
			throw new Error("Missing channel name");
		}
		if (args.length > 1) {
			app.open(channel, null, args[1]);
		} else {
			app.open(channel);
		}
	},
};

const kick = {
	name: "kick",
	usage: "<nick> [comment]",
	description: "Remove a user from the channel",
	execute: (app, args) => {
		let nick = args[0];
		let activeChannel = getActiveChannel(app);
		let params = [activeChannel, nick];
		if (args.length > 1) {
			params.push(args.slice(1).join(" "));
		} else if (app.config && app.config.kickReason) {
			// Without a reason the server uses our nick; use the configured one
			params.push(app.config.kickReason);
		}
		getActiveClient(app).send({ command: "KICK", params });
	},
};

const ban = {
	name: "ban",
	usage: "[nick]",
	description: "Ban a user from the channel, or display the current ban list",
	execute: (app, args) => {
		if (args.length === 0) {
			getActiveChannel(app);
			app.openBanList(app.state.buffers.get(app.state.activeBuffer));
		} else {
			return setUserHostMode(app, args, "+b");
		}
	},
};

function givemode(app, args, mode) {
	// TODO: Handle several users at once
	let nick = args[0];
	if (!nick) {
		throw new Error("Missing nick");
	}
	let activeChannel = getActiveChannel(app);
	getActiveClient(app).send({
		command: "MODE",
		params: [activeChannel, mode, nick],
	});
}

function sendAction(app, action) {
	app.sendAction(getActiveTarget(app), action);
}

function plural(n, noun) {
	return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

// How much IRC there is in here, like WeeChat's weestats.py. Only counts,
// never names, and only what's true right now: connected networks and
// channels we're in.
function countStats(app) {
	let { servers, buffers, bouncerNetworks } = app.state;
	let networks = 0, opers = 0, channels = 0, ops = 0, queries = 0;
	let connected = new Set();
	for (let [id, server] of servers) {
		if (server.status !== ServerStatus.REGISTERED) {
			continue;
		}
		if (server.bouncerNetID) {
			let network = bouncerNetworks.get(server.bouncerNetID);
			if (network && network.state !== "connected") {
				continue;
			}
		} else if (server.isBouncer) {
			continue; // not a network
		}
		connected.add(id);
		networks++;
		let client = app.clients.get(id);
		if (client && server.users.get(client.nick)?.operator) {
			opers++;
		}
	}
	for (let buf of buffers.values()) {
		if (!connected.has(buf.server)) {
			continue;
		}
		if (buf.type === BufferType.NICK) {
			queries++;
		} else if (buf.type === BufferType.CHANNEL && buf.joined) {
			channels++;
			let client = app.clients.get(buf.server);
			let prefixes = (servers.get(buf.server).membershipModes || []).map((membership) => membership.prefix);
			let mine = buf.members.get(client.nick) || "";
			// Operator or higher (admin, owner…)
			if (prefixes.slice(0, prefixes.indexOf("@") + 1).some((prefix) => mine.includes(prefix))) {
				ops++;
			}
		}
	}
	return { networks, opers, channels, ops, queries };
}

// /wi and /wii are WeeChat's aliases.
const whois = {
	name: "whois",
	usage: "<nick>",
	description: "Retrieve information about a user",
	execute: (app, args) => {
		if (!args[0]) {
			throw new Error("Missing nick");
		}
		app.whois(getActiveClient(app), args[0]);
	},
};

const commands = [
	{
		name: "away",
		usage: "[message]",
		description: "Set away message",
		execute: (app, args) => {
			const params = [];
			if (args.length) {
				params.push(args.join(" "));
			}
			getActiveClient(app).send({ command: "AWAY", params });
		},
	},
	ban,
	{
		name: "back",
		description: "Clear your away message",
		execute: (app, args) => {
			getActiveClient(app).send({ command: "AWAY", params: [] });
		},
	},
	{
		name: "cap",
		usage: "[ls|list|req <caps>]",
		description: "Show the IRCv3 capabilities, or send a CAP command",
		execute: (app, args) => {
			let client = getActiveClient(app);
			if (args.length > 0) {
				let params = [args[0].toUpperCase()];
				if (args.length > 1) {
					params.push(args.slice(1).join(" "));
				}
				client.capRequestedUntil = Date.now() + 5000;
				client.send({ command: "CAP", params });
				return;
			}
			let enabled = [...client.caps.enabled].sort();
			let others = [...client.caps.available.keys()].filter((cap) => !client.caps.enabled.has(cap)).sort();
			app.addLocalNotice("Enabled capabilities: " + (enabled.join(" ") || "—"));
			app.addLocalNotice("Also supported by the server: " + (others.join(" ") || "—"));
		},
	},
	{
		name: "cycle",
		usage: "[channel] [reason]",
		description: "Leave and join a channel again",
		execute: (app, args) => {
			let client = getActiveClient(app);
			let channel = args[0] && client.isChannel(args[0]) ? args.shift() : getActiveChannel(app);
			let params = [channel];
			if (args.length > 0) {
				params.push(args.join(" "));
			}
			let buf = [...app.state.buffers.values()].find((b) => b.type === BufferType.CHANNEL && client.cm(b.name) === client.cm(channel));
			let key = buf && buf.modes && buf.modes.get("k");
			client.cycling = channel;
			client.send({ command: "PART", params });
			client.send({ command: "JOIN", params: typeof key === "string" ? [channel, key] : [channel] });
		},
	},
	{
		name: "markall",
		usage: "[-network]",
		description: "Mark all conversations as read, or only this network's",
		execute: (app, args) => {
			let buf = app.state.buffers.get(app.state.activeBuffer);
			app.markAllAsRead(args[0] === "-network" && buf ? buf.server : undefined);
		},
	},
	{
		name: "names",
		usage: "[channel]",
		description: "List the users of the current channel",
		execute: (app, args) => {
			let client = getActiveClient(app);
			let buf = app.state.buffers.get(app.state.activeBuffer);
			if (args[0]) {
				// Another channel: ours if we're in it, else ask the server
				let other = null;
				for (let b of app.state.buffers.values()) {
					if (buf && b.server === buf.server && b.type === BufferType.CHANNEL && b.joined && client.cm(b.name) === client.cm(args[0])) {
						other = b;
					}
				}
				if (!other) {
					client.namesRequested = { channel: args[0], names: [], until: Date.now() + 10000 };
					client.send({ command: "NAMES", params: [args[0]] });
					return;
				}
				buf = other;
			}
			if (!buf || buf.type !== BufferType.CHANNEL) {
				throw new Error("Not in a channel");
			}
			let members = [...buf.members].sort((a, b) => {
				let ra = a[1] ? "~&@%+".indexOf(a[1][0]) : 9, rb = b[1] ? "~&@%+".indexOf(b[1][0]) : 9;
				return ra - rb || a[0].localeCompare(b[0], undefined, { sensitivity: "base" });
			}).map(([nick, prefix]) => (prefix ? prefix[0] : "") + nick);
			app.addLocalNotice(`Users in ${buf.name} (${members.length}): ${members.join(" ")}`);
		},
	},
	{
		name: "boast",
		description: "Count your networks, channels and conversations into the message box",
		execute: (app, args) => {
			let { networks, opers, channels, ops, queries } = countStats(app);
			let parts = [plural(networks, "network")];
			if (channels > 0) {
				parts.push(plural(channels, "channel") + (ops > 0 ? ` (op in ${ops})` : ""));
			}
			if (queries > 0) {
				parts.push(plural(queries, "private conversation"));
			}
			if (opers > 0) {
				parts.push(`IRC operator on ${plural(opers, "network")}`);
			}
			app.composer.current?.setText("Cirrus: " + parts.join(", "));
		},
	},
	{
		name: "ignore",
		usage: "[nick|mask]",
		description: "Hide messages from a user (in this browser), or list ignores",
		execute: (app, args) => {
			if (args.length === 0) {
				app.openDialog("ignores");
				return;
			}
			app.addIgnore(args[0]);
		},
	},
	{
		name: "unignore",
		usage: "<nick|mask>",
		description: "Stop ignoring a user",
		execute: (app, args) => {
			if (!args[0]) {
				throw new Error("Missing nick or mask");
			}
			app.removeIgnore(args[0]);
		},
	},
	{
		name: "buffer",
		usage: "<name>",
		description: "Switch to a buffer",
		execute: (app, args) => {
			let name = args[0];
			for (let buf of app.state.buffers.values()) {
				if (buf.name === name) {
					app.switchBuffer(buf);
					return;
				}
			}
			throw new Error("Unknown buffer");
		},
	},
	{
		name: "close",
		description: "Close the current buffer",
		execute: (app, args) => {
			let activeBuffer = app.state.buffers.get(app.state.activeBuffer);
			if (!activeBuffer || activeBuffer.type === BufferType.SERVER) {
				throw new Error("Not in a user or channel buffer");
			}
			app.close(activeBuffer.id);
		},
	},
	{
		name: "deop",
		usage: "<nick>",
		description: "Remove operator status for a user on this channel",
		execute: (app, args) => givemode(app, args, "-o"),
	},
	{
		name: "devoice",
		usage: "<nick>",
		description: "Remove voiced status for a user on this channel",
		execute: (app, args) => givemode(app, args, "-v"),
	},
	{
		name: "disconnect",
		description: "Disconnect from the server",
		execute: (app, args) => {
			app.disconnect();
		},
	},
	{
		name: "format",
		usage: "<text>",
		description: "Send text with formatting: __bold__, _italic_, ~~strikethrough~~, `monospace`, ||spoiler||",
		execute: (app, args) => {
			let text = args.join(" ");
			if (!text.trim()) {
				throw new Error("Missing text");
			}
			// Sent as text; only /me works inside it
			if (/^\/me /i.test(text)) {
				sendAction(app, markup(text.slice("/me ".length)));
			} else {
				app.privmsg(getActiveTarget(app), markup(text));
			}
		},
	},
	{
		name: "help",
		description: "Show help menu",
		execute: (app, args) => {
			app.openHelp();
		},
	},
	{
		name: "invite",
		usage: "<nick>",
		description: "Invite a user to the channel",
		execute: (app, args) => {
			let nick = args[0];
			if (!nick) {
				throw new Error("Missing nick");
			}
			let activeChannel = getActiveChannel(app);
			getActiveClient(app).send({
				command: "INVITE",
				params: [nick, activeChannel],
			});
		},
	},
	{ ...join, name: "j" },
	join,
	kick,
	{
		name: "kickban",
		usage: "<target>",
		description: "Ban a user and removes them from the channel",
		execute: (app, args) => {
			kick.execute(app, args);
			ban.execute(app, args);
		},
	},
	{
		name: "lusers",
		usage: "[<mask> [<target>]]",
		description: "Request user statistics about the network",
		execute: (app, args) => {
			getActiveClient(app).send({ command: "LUSERS", params: args });
			markServerBufferUnread(app);
		},
	},
	{
		name: "me",
		usage: "<action>",
		description: "Send an action message to the current buffer",
		execute: (app, args) => {
			sendAction(app, args.join(" "));
		},
	},
	{
		name: "mode",
		usage: "[target] [modes] [mode args...]",
		description: "Query or change a channel or user mode",
		execute: (app, args) => {
			let target = args[0];
			if (!target || target.startsWith("+") || target.startsWith("-")) {
				let activeChannel = getActiveChannel(app);
				args = [activeChannel, ...args];
			}
			getActiveClient(app).send({ command: "MODE", params: args });
		},
	},
	{
		name: "motd",
		usage: "[server]",
		description: "Get the Message Of The Day",
		execute: (app, args) => {
			getActiveClient(app).send({ command: "MOTD", params: args });
			markServerBufferUnread(app);
		},
	},
	{
		name: "msg",
		usage: "<target> <message>",
		description: "Send a message to a nickname or a channel",
		execute: (app, args) => {
			let target = args[0];
			let text = args.slice(1).join(" ");
			getActiveClient(app).send({ command: "PRIVMSG", params: [target, text] });
		},
	},
	{
		name: "nick",
		usage: "<nick>",
		description: "Change current nickname",
		execute: (app, args) => {
			let newNick = args[0];
			getActiveClient(app).send({ command: "NICK", params: [newNick] });
		},
	},
	{
		name: "notice",
		usage: "<target> <message>",
		description: "Send a notice to a nickname or a channel",
		execute: (app, args) => {
			let target = args[0];
			let text = args.slice(1).join(" ");
			getActiveClient(app).send({ command: "NOTICE", params: [target, text] });
		},
	},
	{
		name: "op",
		usage: "<nick>",
		description: "Give a user operator status on this channel",
		execute: (app, args) => givemode(app, args, "+o"),
	},
	{
		name: "part",
		usage: "[reason]",
		description: "Leave a channel",
		execute: (app, args) => {
			let reason = args.join(" ");
			let activeChannel = getActiveChannel(app);
			let params = [activeChannel];
			if (reason) {
				params.push(reason);
			}
			getActiveClient(app).send({ command: "PART", params });
		},
	},
	{
		name: "query",
		usage: "<nick> [message]",
		description: "Open a buffer to send messages to a nickname",
		execute: (app, args) => {
			let nick = args[0];
			if (!nick) {
				throw new Error("Missing nickname");
			}
			app.open(nick);

			if (args.length > 1) {
				let text = args.slice(1).join(" ");
				app.privmsg(nick, text);
			}
		},
	},
	{
		name: "quiet",
		usage: "[nick]",
		description: "Quiet a user in the channel, or display the current quiet list",
		execute: (app, args) => {
			if (args.length === 0) {
				getActiveClient(app).send({
					command: "MODE",
					params: [getActiveChannel(app), "+q"],
				});
			} else {
				return setUserHostMode(app, args, "+q");
			}
		},
	},
	{
		name: "quit",
		description: "Quit",
		execute: (app, args) => {
			app.close({ name: SERVER_BUFFER });
		},
	},
	{
		name: "quote",
		usage: "<command>",
		description: "Send a raw IRC command to the server",
		execute: (app, args) => {
			let msg;
			try {
				msg = irc.parseMessage(args.join(" "));
			} catch (err) {
				throw new Error("Failed to parse IRC command", { cause: err });
			}
			getActiveClient(app).send(msg);
		},
	},
	{
		name: "reconnect",
		description: "Reconnect to the server",
		execute: (app, args) => {
			app.reconnect();
		},
	},
	{
		name: "setname",
		usage: "<realname>",
		description: "Change current realname",
		execute: (app, args) => {
			let newRealname = args.join(" ");
			let client = getActiveClient(app);
			if (!client.caps.enabled.has("setname")) {
				throw new Error("Server doesn't support changing the realname");
			}
			client.send({ command: "SETNAME", params: [newRealname] });
			// TODO: save to local storage
		},
	},
	{
		name: "tableflip",
		usage: "[text]",
		description: "Send (╯°□°)╯︵ ┻━┻, after any text",
		execute: (app, args) => {
			app.privmsg(getActiveTarget(app), [...args, "(╯°□°)╯︵ ┻━┻"].join(" ").trim());
		},
	},
	{
		name: "unflip",
		usage: "[text]",
		description: "Send ┬─┬ノ( º _ ºノ), after any text",
		execute: (app, args) => {
			app.privmsg(getActiveTarget(app), [...args, "┬─┬ノ( º _ ºノ)"].join(" ").trim());
		},
	},
	{
		name: "lenny",
		usage: "[text]",
		description: "Send ( ͡° ͜ʖ ͡°), after any text",
		execute: (app, args) => {
			app.privmsg(getActiveTarget(app), [...args, "( ͡° ͜ʖ ͡°)"].join(" ").trim());
		},
	},
	{
		name: "shrug",
		usage: "[text]",
		description: "Send ¯\\_(ツ)_/¯, after any text",
		execute: (app, args) => {
			app.privmsg(getActiveTarget(app), [...args, "¯\\_(ツ)_/¯"].join(" ").trim());
		},
	},
	{
		name: "slap",
		usage: "<nick>",
		description: "Slap someone with a random phrase",
		execute: (app, args) => {
			let buf = app.state.buffers.get(app.state.activeBuffer);
			if (!buf || buf.type === BufferType.SERVER) {
				throw new Error("Not in a user or channel buffer");
			}
			let nick = args[0] || (buf.type === BufferType.NICK ? buf.name : "");
			if (!nick) {
				throw new Error("Missing nick");
			}
			let client = getActiveClient(app);
			let others = [...buf.members.keys()].filter((name) => {
				return !client.isMyNick(name) && name.toLowerCase() !== nick.toLowerCase();
			});
			sendAction(app, slap({
				nick,
				me: client.nick,
				channel: buf.type === BufferType.CHANNEL ? buf.name : "",
				randnick: others.length > 0 ? pick(others) : "",
			}));
		},
	},
	{
		name: "stats",
		usage: "<query> [server]",
		description: "Request server statistics",
		execute: (app, args) => {
			let query = args[0];
			if (!query) {
				throw new Error("Missing query");
			}
			let params = [query];
			if (args.length > 1) {
				params.push(args.slice(1).join(" "));
			}
			getActiveClient(app).send({ command: "STATS", params });
			markServerBufferUnread(app);
		},
	},
	{
		name: "topic",
		usage: "<topic>",
		description: "Change the topic of the current channel",
		execute: (app, args) => {
			let activeChannel = getActiveChannel(app);
			let params = [activeChannel];
			if (args.length > 0) {
				params.push(args.join(" "));
			}
			getActiveClient(app).send({ command: "TOPIC", params });
		},
	},
	{
		name: "unban",
		usage: "<nick>",
		description: "Remove a user from the ban list",
		execute: (app, args) => {
			return setUserHostMode(app, args, "-b");
		},
	},
	{
		name: "unquiet",
		usage: "<nick>",
		description: "Remove a user from the quiet list",
		execute: (app, args) => {
			return setUserHostMode(app, args, "-q");
		},
	},
	{
		name: "voice",
		usage: "<nick>",
		description: "Give a user voiced status on this channel",
		execute: (app, args) => givemode(app, args, "+v"),
	},
	{
		name: "who",
		usage: "<mask>",
		description: "Retrieve a list of users",
		execute: (app, args) => {
			let client = getActiveClient(app);
			// Only replies to a typed /who are shown; the client's own
			// WHO requests (channel joins, away tracking) stay hidden.
			client.userWhoPending = (client.userWhoPending || 0) + 1;
			client.send({ command: "WHO", params: args });
			markServerBufferUnread(app);
		},
	},
	whois,
	{ ...whois, name: "wi" },
	{
		...whois,
		name: "wii",
		description: "Retrieve information about a user from their own server, including idle time",
		execute: (app, args) => {
			if (!args[0]) {
				throw new Error("Missing nick");
			}
			app.whois(getActiveClient(app), args[0], { remote: true });
		},
	},
	{
		name: "whowas",
		usage: "<nick> [count]",
		description: "Retrieve information about an offline user",
		execute: (app, args) => {
			if (args.length < 1) {
				throw new Error("Missing nick");
			}
			getActiveClient(app).send({ command: "WHOWAS", params: args });
			markServerBufferUnread(app);
		},
	},
	{
		name: "list",
		usage: "[filter]",
		description: "Retrieve a list of channels from a network",
		execute: (app, args) => {
			getActiveClient(app).send({ command: "LIST", params: args });
			markServerBufferUnread(app);
		},
	},
];

// /umode <modes>: WeeChat's "mode $nick"
commands.push({
	name: "umode",
	usage: "<modes>",
	description: "Set your own user modes",
	execute: (app, args) => {
		let client = getActiveClient(app);
		client.send({ command: "MODE", params: [client.nick, ...args] });
	},
});

export default new Map(commands.map((cmd) => [cmd.name, cmd]));
