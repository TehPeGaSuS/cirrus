// "/format": Markdown-style markup turned into IRC formatting codes.
//   __bold__ or **bold**, _italic_, ~~strikethrough~~, `monospace`, ||spoiler||
// A backslash before a marker keeps it as typed. Markers inside a word
// (snake_case), links and `monospace` text are left alone.
//
// Ported from LoungeChat (web/src/markup.js).

/* Matching control characters is the point here. */
/* eslint-disable no-control-regex */

// A marker opens before a non-space and not after a letter or digit, and
// closes the other way round.
function pair(marker) {
	return new RegExp(`(?<![\\p{L}\\p{N}_])${marker}(?=\\S)([^\\n]+?)(?<=\\S)${marker}(?![\\p{L}\\p{N}_])`, "gu");
}

const BOLD_RE = pair("__");
const STARS_RE = pair("\\*\\*");
const ITALIC_RE = pair("(?<!_)_(?!_)");
const STRIKE_RE = pair("~~");
const SPOILER_RE = pair("\\|\\|");

// Taken out first, so nothing in them is formatted: escapes, code, links.
const KEEP_RE = /\\([\\`*_~|])|`([^`\n]+)`|(?:(?:https?|ftp):\/\/|www\.)[^\s<>"]+?(?=[*_~|]*(?:[\s<>"]|$))/gi;
// Kept pieces are numbered with one private use character each.
const MAX_KEPT = 6000;

export function markup(text) {
	let kept = [];
	function keep(s) {
		return "\x00" + String.fromCharCode(0xE000 + kept.push(s) - 1) + "\x00";
	}
	return text.replace(/\x00/g, "")
		.replace(KEEP_RE, (match, escaped, code) => {
			if (kept.length >= MAX_KEPT) {
				return match;
			}
			return keep(escaped ?? (code !== undefined ? `\x11${code}\x11` : match));
		})
		.replace(BOLD_RE, "\x02$1\x02")
		.replace(STARS_RE, "\x02$1\x02")
		.replace(ITALIC_RE, "\x1D$1\x1D")
		.replace(STRIKE_RE, "\x1E$1\x1E")
		// Black on black. The \x02\x02 keeps a digit after the spoiler from
		// being read as a colour number.
		.replace(SPOILER_RE, (match, inner, at, all) => {
			let digit = /\d/.test(all[at + match.length] || "");
			return `\x0301,01${inner}\x03` + (digit ? "\x02\x02" : "");
		})
		.replace(/\x00([\uE000-\uF8FF])\x00/g, (_, c) => kept[c.charCodeAt(0) - 0xE000]);
}

const CODES_RE = /\x03(?:\d{1,2}(?:,\d{1,2})?)?|\x04(?:[0-9a-f]{6}(?:,[0-9a-f]{6})?)?|[\x0F\x16]/gi;

// Ends a line that still has a background or reverse on with a reset:
// HexChat and others paint the rest of the line in it otherwise. A colour
// code without numbers at the very end isn't enough for them. Adds at most
// one byte.
export function closeFormat(line) {
	let bg = false, reverse = false, last = "";
	for (let [code] of line.matchAll(CODES_RE)) {
		last = code;
		if (code === "\x0F") {
			bg = reverse = false;
		} else if (code === "\x16") {
			reverse = !reverse;
		} else if (code.length === 1) {
			bg = false;
		} else if (code.includes(",")) {
			bg = !code.endsWith(",99");
		}
	}
	if (bg || reverse) {
		return line + "\x0F";
	}
	if (line.length > 1 && last === "\x03" && line.endsWith("\x03")) {
		return line.slice(0, -1) + "\x0F";
	}
	return line;
}
