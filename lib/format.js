import { html } from "./index.js";
import linkify from "./linkify.js";
import { parse as parseIRCFormatting } from "./ansi.js";
import { nickColorIndex } from "../components/avatar.js";
import Spoiler from "../components/spoiler.js";

// Message text formatting:
// - mIRC formatting: bold, italic, underline, strikethrough, monospace,
//   reverse and colours (\x03 and \x04 hex), rendered as styled spans;
// - IRCCloud-style `inline code`, ```code``` and a "> " quote prefix.
//
// Everything is always rendered; the display settings turn each kind off
// with CSS alone (see style.css), so switching needs no re-render. Markers
// (backticks, "> ") stay in the DOM in .fmt-marker spans for that reason.
const CODE_RE = /```([^`]+?)```|`([^`]+)`/g;

// Characters that can appear in a nick: a mention must not be glued to
// more of them on either side ("rui" must not match inside "ruins").
const NICK_CHARS = "A-Za-z0-9\\[\\]\\\\`_^{|}\\-";

// One regexp per channel member list, rebuilt when the list changes.
const mentionRegExps = new WeakMap();

// Returns { re, byLower } for a member map, or null: byLower maps a
// lowercased nick back to the member's real nick, so "TESTER" gets the
// same colour as "tester".
function mentionMatcher(members) {
	if (!members || members.size === 0) {
		return null;
	}
	let matcher = mentionRegExps.get(members);
	if (matcher === undefined) {
		let nicks = Array.from(members.keys()).sort((a, b) => b.length - a.length);
		let byLower = new Map(nicks.map((nick) => [nick.toLowerCase(), nick]));
		let escaped = nicks.map((nick) => nick.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&"));
		let re = new RegExp(`(?<![${NICK_CHARS}])(${escaped.join("|")})(?![${NICK_CHARS}])`, "gi");
		matcher = { re, byLower };
		mentionRegExps.set(members, matcher);
	}
	return matcher;
}

// Wraps channel members' nicks in the text with their nick colour.
function colorMentions(text, members) {
	let matcher = mentionMatcher(members);
	if (!matcher) {
		return [text];
	}
	let out = [];
	let last = 0;
	for (let match of text.matchAll(matcher.re)) {
		if (match.index > last) {
			out.push(text.slice(last, match.index));
		}
		let nick = matcher.byLower.get(match[0].toLowerCase()) || match[0];
		out.push({ mention: match[0], nick });
		last = match.index + match[0].length;
	}
	if (last < text.length) {
		out.push(text.slice(last));
	}
	return out;
}

// Links first, then mentions only in the plain text between links: a nick
// inside a URL (e.g. /uploads/tester/...) must not break the link.
function linkifyWithMentions(text, onChannelClick, members) {
	let children = linkify(text, onChannelClick);
	if (!Array.isArray(children)) {
		children = [children];
	}
	return children.map((child) => {
		if (typeof child !== "string") {
			return child;
		}
		return colorMentions(child, members).map((part) => {
			if (typeof part === "string") {
				return part;
			}
			return html`<span class="mention nick-${nickColorIndex(part.nick)}">${part.mention}</span>`;
		});
	});
}

function formatCode(text, onChannelClick, members) {
	let children = [];
	let last = 0;
	for (let match of text.matchAll(CODE_RE)) {
		if (match.index > last) {
			children.push(linkifyWithMentions(text.slice(last, match.index), onChannelClick, members));
		}
		let ticks = match[1] !== undefined ? "```" : "`";
		let code = match[1] !== undefined ? match[1] : match[2];
		children.push(html`<code class="fmt-code"><span class="fmt-marker">${ticks}</span>${code}<span class="fmt-marker">${ticks}</span></code>`);
		last = match.index + match[0].length;
	}
	if (last < text.length) {
		children.push(linkifyWithMentions(text.slice(last), onChannelClick, members));
	}
	return children;
}

function renderRun(run, onChannelClick, members) {
	let classes = [];
	for (let name of ["bold", "italic", "underline", "strike", "mono"]) {
		if (run[name]) {
			classes.push("irc-" + name);
		}
	}
	let fg = run.fg, bg = run.bg;
	if (run.reverse) {
		classes.push("irc-reverse");
		[fg, bg] = [bg || "var(--main-background)", fg || "var(--main-color)"];
	}
	let style = "";
	if (fg) {
		style += "--irc-fg:" + fg + ";";
		classes.push("irc-fg");
	}
	if (bg) {
		style += "--irc-bg:" + bg + ";";
		classes.push("irc-bg");
	}
	let content = formatCode(run.text, onChannelClick, members);
	if (classes.length === 0) {
		return content;
	}
	return html`<span class=${classes.join(" ")} style=${style}>${content}</span>`;
}

// Groups runs into { spoiler, runs }. A spoiler is text in its own background
// colour; its pieces (it may have bold etc. inside) go together. Blocks of
// only spaces are colour art, not spoilers.
function groupSpoilers(runs) {
	let groups = [];
	for (let run of runs) {
		let spoiler = Boolean(run.fg) && run.fg === run.bg;
		let last = groups[groups.length - 1];
		if (last && last.spoiler === spoiler) {
			last.runs.push(run);
		} else {
			groups.push({ spoiler, runs: [run] });
		}
	}
	for (let group of groups) {
		if (group.runs.every((run) => !run.text.trim())) {
			group.spoiler = false;
		}
	}
	return groups;
}

// The plain text without the spoilers that aren't shown. shown: the state of
// each spoiler by its position in the message, see onSpoilerToggle below.
export function withoutSpoilers(text, shown) {
	return groupSpoilers(parseIRCFormatting(text)).map((group, i) => {
		return group.spoiler && !shown[i] ? " " : group.runs.map((run) => run.text).join("");
	}).join("");
}

// The plain text with every spoiler replaced, for quoting.
export function hideSpoilers(text) {
	return groupSpoilers(parseIRCFormatting(text)).map((group) => {
		return group.spoiler ? "[spoiler]" : group.runs.map((run) => run.text).join("");
	}).join("");
}

// members: the channel's member map, for colourised mentions (optional).
// onSpoilerToggle: called with a spoiler's position and whether it's shown
// (optional).
export default function formatMessage(text, onChannelClick, members, onSpoilerToggle) {
	let runs = parseIRCFormatting(text);
	let quoteMarker = null;
	if (runs.length > 0 && /^>\s/.test(runs[0].text)) {
		quoteMarker = runs[0].text.slice(0, 2);
		runs[0] = { ...runs[0], text: runs[0].text.slice(2) };
	}
	let children = groupSpoilers(runs).map((group, i) => {
		let content = group.runs.map((run) => renderRun(run, onChannelClick, members));
		if (!group.spoiler) {
			return content;
		}
		return html`<${Spoiler} onToggle=${(shown) => onSpoilerToggle?.(i, shown)}>${content}</>`;
	});
	if (quoteMarker) {
		return html`<span class="fmt-quote"><span class="fmt-marker">${quoteMarker}</span>${children}</span>`;
	}
	return children;
}
