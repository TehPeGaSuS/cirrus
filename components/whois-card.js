import { html } from "../lib/index.js";
import * as irc from "../lib/irc.js";
import formatMessage from "../lib/format.js";
import { formatTimestamp } from "../lib/datefmt.js";
import Avatar from "./avatar.js";

// Card for a WHOIS the user asked for (menu, /whois or /wii). The same
// replies still show as lines; this collects them in one place.

function duration(s) {
	let d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
	return [d && d + "d", (d || h) && h + "h", m + "m", !d && !h && (s % 60) + "s"].filter(Boolean).join(" ");
}

// UnrealIRCd puts codes in the middle params, readable text last
const LAST_PARAM = new Set([irc.RPL_WHOISCOUNTRY, irc.RPL_WHOISGATEWAY, irc.RPL_WHOISASN]);
// Shown as "<nick> <text>"
const FACTS = new Set([
	irc.RPL_WHOISOPERATOR, irc.RPL_WHOISREGNICK, irc.RPL_WHOISSPECIAL, irc.RPL_WHOISBOT,
	irc.RPL_WHOISCERTFP, irc.RPL_WHOISHOST, irc.RPL_WHOISMODES, irc.RPL_WHOISSECURE,
	irc.RPL_WHOISACTUALLY, ...LAST_PARAM,
]);

const RANKS = [
	["~", "Owner in"],
	["&", "Admin in"],
	["@", "Operator in"],
	["%", "Halfop in"],
	["+", "Voiced in"],
	["", "Member of"],
];

function parse(replies) {
	let w = { channels: [], facts: [] };
	for (let msg of replies) {
		let p = msg.params;
		switch (msg.command) {
		case irc.RPL_WHOISUSER:
			w.nick = p[1];
			w.user = p[2];
			w.host = p[3];
			w.realname = p[5];
			break;
		case irc.RPL_WHOISSERVER:
			w.server = p[2];
			w.serverInfo = p[3];
			break;
		case irc.RPL_WHOISIDLE:
			w.idle = parseInt(p[2], 10);
			w.signon = p[3];
			break;
		case irc.RPL_WHOISCHANNELS:
			w.channels.push(...p[2].split(/\s+/).filter(Boolean));
			break;
		case irc.RPL_WHOISACCOUNT:
			w.account = p[2];
			break;
		case irc.RPL_AWAY:
			w.away = p[2] || "";
			break;
		default:
			if (FACTS.has(msg.command)) {
				w.facts.push(LAST_PARAM.has(msg.command) ? p[p.length - 1] : p.slice(2).join(" "));
			}
		}
	}
	return w;
}

// Grouped by the highest rank the user has in each: [[label, names]...]
function groupChannels(channels, prefixes, chanTypes) {
	// UnrealIRCd shows IRC operators "?" before secret channels and "!" before
	// ones the user hides
	let isMark = (c) => prefixes.includes(c) || ((c === "?" || c === "!") && !chanTypes.includes(c));
	let groups = new Map(RANKS.map(([, label]) => [label, []]));
	for (let name of channels) {
		let i = 0;
		// "&" can be both a prefix and the start of a channel's name
		while (isMark(name[i]) && (isMark(name[i + 1]) || chanTypes.includes(name[i + 1]))) {
			i++;
		}
		let rank = [...name.slice(0, i)].find((c) => prefixes.includes(c)) || "";
		let label = RANKS.find(([prefix]) => prefix === rank)?.[1] || `${rank} in`;
		if (!groups.has(label)) {
			groups.set(label, []);
		}
		groups.get(label).push(name.slice(i));
	}
	return [...groups].filter(([, names]) => names.length > 0);
}

function Section({ title, children }) {
	return html`<section><h3>${title}</h3><div>${children}</div></section>`;
}

export default function WhoisCard({ nick, user, replies, memberships, chanTypes, onChannelClick, onJoin, onMessage }) {
	let w = parse(replies);
	if (!w.nick) {
		return html`<div class="whois-card"><p>There's nobody called ${nick} here right now.</p></div>`;
	}

	// "@+": the server's list, so a channel's own first character stays
	let prefixes = (memberships || []).map((m) => m.prefix);
	return html`
		<div class="whois-card">
			<div class="whois-head">
				<${Avatar} nick=${w.nick} user=${user}/>
				<strong>${w.nick}</strong>
			</div>
			<${Section} title="Name">
				${formatMessage(w.realname || w.nick, onChannelClick)}
				${w.account ? html` <span class="whois-muted">(logged in as ${w.account})</span>` : null}
			</>
			<${Section} title="User mask">${w.user}@${w.host}</>
			${w.server ? html`
				<${Section} title="Server">
					${w.server}
					${w.serverInfo ? html` <span class="whois-muted">(${formatMessage(w.serverInfo, onChannelClick)})</span>` : null}
				</>
			` : null}
			${w.away !== undefined ? html`
				<${Section} title="Away">${w.away ? formatMessage(w.away, onChannelClick) : "No reason given"}</>
			` : null}
			${w.facts.length > 0 ? html`
				<section>
					${w.facts.map((fact) => html`<p>${w.nick} ${formatMessage(fact, onChannelClick)}</p>`)}
				</section>
			` : null}
			${groupChannels(w.channels, prefixes, chanTypes).map(([label, names]) => html`
				<${Section} title=${label}>
					<ul class="whois-channels">
						${names.map((name) => html`
							<li>
								<a
									href=${irc.formatURL({ entity: name })}
									onClick=${(event) => {
										event.preventDefault();
										onJoin(name);
									}}
								>${name}</a>
							</li>
						`)}
					</ul>
				</>
			`)}
			${w.idle >= 0 ? html`
				<${Section} title="Idle">
					${duration(w.idle)}
					${formatTimestamp(w.signon) ? html` <span class="whois-muted">· connected since ${formatTimestamp(w.signon)}</span>` : null}
				</>
			` : null}
			${onMessage ? html`
				<div class="whois-actions">
					<button type="button" onClick=${() => onMessage(w.nick)}>Private message</button>
				</div>
			` : null}
		</div>
	`;
}
