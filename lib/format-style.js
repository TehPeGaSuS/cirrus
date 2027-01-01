// Styles for the formatting panel: what the mIRC codes right before the
// caret (or around a selection) add up to, and rewriting them in place.
// A style is { b, i, u, s, m, r, fg, bg } with fg/bg colour numbers.

// Matching control characters is the point here.
/* eslint-disable no-control-regex */
const RUN = /(?:[\x02\x1d\x1f\x1e\x11\x16]|\x03\d{1,2}(?:,\d{1,2})?)+$/;
const PART = /\x03(\d{1,2})(?:,(\d{1,2}))?|[^\x03]/g;
const ANY = /[\x02\x03\x04\x1d\x1f\x1e\x11\x16]/;
const STRIP = /\x03(\d{1,2}(,\d{1,2})?)?|\x04([0-9a-f]{6}(,[0-9a-f]{6})?)?|[\x02\x0f\x11\x16\x1d\x1e\x1f]/gi;
/* eslint-enable no-control-regex */
const KEYS = { "\x02": "b", "\x1d": "i", "\x1f": "u", "\x1e": "s", "\x11": "m", "\x16": "r" };

const pad = (n) => String(n).padStart(2, "0");
const has = (v) => v !== null && v !== undefined;

export function isEmpty(st) {
	return !st || (!st.b && !st.i && !st.u && !st.s && !st.m && !st.r && !has(st.fg) && !has(st.bg));
}

// The control codes that start a style.
export function codes(st) {
	if (!st) {
		return "";
	}
	let s = (st.b ? "\x02" : "") + (st.i ? "\x1d" : "") + (st.u ? "\x1f" : "")
		+ (st.s ? "\x1e" : "") + (st.m ? "\x11" : "") + (st.r ? "\x16" : "");
	if (has(st.fg) || has(st.bg)) {
		s += "\x03" + pad(st.fg ?? 99) + (has(st.bg) ? "," + pad(st.bg) : "");
	}
	return s;
}

export function strip(text) {
	return (text || "").replace(STRIP, "");
}

// The codes right before the caret, or before a selection that one of our
// own styles wraps (it ends in \x0f): { st, sel, a, b, end, text } with the
// style, where the codes start, where the text starts, where the closing
// reset ends, and the selected text.
export function styleAt(value, start, end) {
	let sel = start !== end;
	let ours = !sel || value[end] === "\x0f";
	let run = ours ? (RUN.exec(value.slice(0, start)) || [""])[0] : "";
	let st = {};
	for (let [c, fg, bg] of run.matchAll(PART)) {
		if (KEYS[c]) {
			st[KEYS[c]] = !st[KEYS[c]];
		} else {
			st.fg = Number(fg) === 99 ? null : Number(fg);
			if (bg !== undefined) {
				st.bg = Number(bg) === 99 ? null : Number(bg);
			}
		}
	}
	return {
		st,
		sel,
		a: start - run.length,
		b: start,
		end: sel && run ? end + 1 : end,
		text: value.slice(start, end),
	};
}

// Puts the codes of st where `at` says instead. Returns the new value and
// the selection to keep (the same text, so more can be picked for it).
export function setStyle(value, at, st) {
	let pre = codes(st);
	let next = value.slice(0, at.a) + pre + at.text + (at.sel && pre ? "\x0f" : "") + value.slice(at.end);
	let from = at.a + pre.length;
	return { value: next, start: from, end: from + at.text.length };
}

// Reset: a selection loses its formatting; codes just typed with nothing
// after them are taken back; a style in effect gets a \x0f. Returns null
// when there is nothing to reset.
export function resetAt(value, start, end) {
	let at = styleAt(value, start, end);
	if (at.sel) {
		return setStyle(value, { ...at, text: strip(at.text) }, {});
	}
	if (at.a !== at.b) {
		return setStyle(value, at, {});
	}
	let line = value.slice(0, start);
	line = line.slice(line.lastIndexOf("\n") + 1);
	if (ANY.test(line.slice(line.lastIndexOf("\x0f") + 1))) {
		let next = value.slice(0, start) + "\x0f" + value.slice(start);
		return { value: next, start: start + 1, end: start + 1 };
	}
	return null;
}

// The kept style goes in front of each line of a message; commands are left
// alone, except the text of /me.
export function applySticky(text, st) {
	if (isEmpty(st)) {
		return text;
	}
	let pre = codes(st);
	return text.split("\n").map((line) => {
		if (!line) {
			return line;
		}
		if (/^\/me /i.test(line)) {
			return line.slice(0, 4) + pre + line.slice(4);
		}
		if (line.startsWith("/") && !line.startsWith("//")) {
			return line;
		}
		return pre + line;
	}).join("\n");
}
