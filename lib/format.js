import { html } from "./index.js";
import linkify from "./linkify.js";
import { parse as parseIRCFormatting } from "./ansi.js";

// Message text formatting:
// - mIRC formatting: bold, italic, underline, strikethrough, monospace,
//   reverse and colours (\x03 and \x04 hex), rendered as styled spans;
// - IRCCloud-style `inline code`, ```code``` and a "> " quote prefix.
//
// Everything is always rendered; the display settings turn each kind off
// with CSS alone (see style.css), so switching needs no re-render. Markers
// (backticks, "> ") stay in the DOM in .fmt-marker spans for that reason.
const CODE_RE = /```([^`]+?)```|`([^`]+)`/g;

function formatCode(text, onChannelClick) {
	let children = [];
	let last = 0;
	for (let match of text.matchAll(CODE_RE)) {
		if (match.index > last) {
			children.push(linkify(text.slice(last, match.index), onChannelClick));
		}
		let ticks = match[1] !== undefined ? "```" : "`";
		let code = match[1] !== undefined ? match[1] : match[2];
		children.push(html`<code class="fmt-code"><span class="fmt-marker">${ticks}</span>${code}<span class="fmt-marker">${ticks}</span></code>`);
		last = match.index + match[0].length;
	}
	if (last < text.length) {
		children.push(linkify(text.slice(last), onChannelClick));
	}
	return children;
}

function renderRun(run, onChannelClick) {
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
	let content = formatCode(run.text, onChannelClick);
	if (classes.length === 0) {
		return content;
	}
	return html`<span class=${classes.join(" ")} style=${style}>${content}</span>`;
}

export default function formatMessage(text, onChannelClick) {
	let runs = parseIRCFormatting(text);
	let quoteMarker = null;
	if (runs.length > 0 && /^>\s/.test(runs[0].text)) {
		quoteMarker = runs[0].text.slice(0, 2);
		runs[0] = { ...runs[0], text: runs[0].text.slice(2) };
	}
	let children = runs.map((run) => renderRun(run, onChannelClick));
	if (quoteMarker) {
		return html`<span class="fmt-quote"><span class="fmt-marker">${quoteMarker}</span>${children}</span>`;
	}
	return children;
}
