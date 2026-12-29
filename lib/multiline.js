// IRCv3 draft/multiline: a message of several lines, or one too long for a
// single IRC line, sent and received as a batch.

import { closeFormat } from "./markup.js";

const encoder = new TextEncoder();
// eslint-disable-next-line no-control-regex
const FORMAT_CODES_RE = /[\x02\x03\x04\x11\x16\x1D\x1E\x1F]/;
const DEFAULT_MAX_LINES = 100; // when the server doesn't say

function byteLength(s) {
	return encoder.encode(s).length;
}

// The limits in the capability's value ("max-bytes=4096,max-lines=100"), or
// null if it can't be used.
export function parseLimits(value) {
	let params = new Map((value || "").split(",").map((param) => param.split("=")));
	let maxBytes = parseInt(params.get("max-bytes"), 10);
	let maxLines = parseInt(params.get("max-lines"), 10) || DEFAULT_MAX_LINES;
	if (!(maxBytes > 0) || maxLines < 2) {
		return null;
	}
	return { maxBytes, maxLines };
}

// Cuts a line into pieces of at most maxBytes, after a space when possible.
// Nothing is dropped: put together, the pieces are the same line again.
function cutLine(line, maxBytes) {
	let pieces = [];
	let start = 0, end = 0, bytes = 0;
	for (let ch of line) {
		let n = byteLength(ch);
		if (bytes + n > maxBytes && end > start) {
			let space = line.lastIndexOf(" ", end - 1) + 1;
			let cut = space - start > (end - start) / 2 ? space : end;
			pieces.push(line.slice(start, cut));
			start = cut;
			bytes = byteLength(line.slice(start, end));
		}
		end += ch.length;
		bytes += n;
	}
	pieces.push(line.slice(start));
	return pieces;
}

// Splits text into messages within the server's limits, between lines when
// possible. Each message is a list of { text, concat }, where concat means it
// continues the piece before. Blank lines are kept, except at the ends.
export function splitMultiline(text, maxLineBytes, { maxBytes, maxLines }) {
	let messages = [];
	let current = [], bytes = 0;
	let flush = () => {
		while (current.length > 0 && !current[0].text.trim()) {
			current.shift();
		}
		while (current.length > 0 && !current[current.length - 1].text.trim()) {
			current.pop();
		}
		if (current.length > 0) {
			current[0].concat = false;
			messages.push(current);
		}
		current = [];
		bytes = 0;
	};
	for (let line of text.split(/\r\n|\r|\n/)) {
		let pieces = cutLine(closeFormat(line), Math.min(maxLineBytes, maxBytes - 1));
		let sizes = pieces.map((piece) => byteLength(piece) + 1);
		let total = sizes.reduce((sum, size) => sum + size, 0);
		if (current.length + pieces.length > maxLines || bytes + total > maxBytes) {
			flush();
		}
		pieces.forEach((piece, i) => {
			if (current.length >= maxLines || bytes + sizes[i] > maxBytes) {
				flush();
			}
			current.push({ text: piece, concat: i > 0 });
			bytes += sizes[i];
		});
	}
	flush();
	return messages;
}

// The text of a message from its pieces. Formatting ends with its line, as in
// separate messages.
export function joinMultiline(pieces) {
	let lines = [];
	for (let { text, concat } of pieces) {
		if (concat && lines.length > 0) {
			lines[lines.length - 1] += text;
		} else {
			lines.push(text);
		}
	}
	return lines.map((line, i) => {
		return i < lines.length - 1 && FORMAT_CODES_RE.test(line) ? line + "\x0F" : line;
	}).join("\n");
}
