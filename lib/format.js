import { html } from "./index.js";
import linkify from "./linkify.js";

// Markdown-ish formatting for message text, IRCCloud style:
// `inline code`, ```code``` and a "> " quote prefix.
//
// The markers are kept in the DOM (in .fmt-marker spans) so the display
// settings can turn formatting off with CSS alone, without re-rendering.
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

export default function formatMessage(text, onChannelClick) {
	let quote = text.match(/^(>\s)(.*)$/s);
	if (quote) {
		return html`<span class="fmt-quote"><span class="fmt-marker">${quote[1]}</span>${formatCode(quote[2], onChannelClick)}</span>`;
	}
	return formatCode(text, onChannelClick);
}
