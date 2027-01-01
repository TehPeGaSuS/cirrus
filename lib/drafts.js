import { drafts as stored, sentLines } from "../store.js";

// What's written but not sent, per conversation. Kept in memory by buffer ID,
// and in this browser by a key that survives reloads (network + buffer name),
// except for lines that may hold a password.

const MAX_DRAFT = 10000;
const MAX_TOTAL = 200000; // characters; the drafts changed longest ago go first

const SECRET_RE = /^(identify|id|pass|password|passwd|passphrase|setpass|resetpass|sasl|sasl_\w+|auth|authenticate|login|oper|register|ghost|recover|regain|release|group|confirm|drop)$/i;

// Better one harmless line too many: it's still there until the page closes.
export function mayHoldSecret(line) {
	line = line.trim();
	let words = line.split(/[\s:]+/).map((word) => word.replace(/^[^\w]+/, ""));
	if (!line.startsWith("/")) {
		// "identify x" to NickServ, "msg nickserv identify x"
		return words.slice(0, 4).some((word) => SECRET_RE.test(word));
	}
	if (/^\/(j|join|quote\s+join)\s+\S+\s+\S/i.test(line)) {
		return true; // join with a key
	}
	if (/\s[+-][\w+-]*k/.test(line)) {
		return true; // mode +k or -k, also as in -l+k
	}
	return words.some((word) => SECRET_RE.test(word));
}

const memory = new Map();

function save(key, text) {
	if (!text.trim() || text.length > MAX_DRAFT || text.split("\n").some(mayHoldSecret)) {
		text = "";
	}
	// Read again: another tab may have changed other drafts.
	let all = stored.load() || {};
	if ((all[key] || "") === text) {
		return;
	}
	delete all[key]; // to the end: changed last
	if (text) {
		all[key] = text;
	}
	for (let k of Object.keys(all)) {
		if (JSON.stringify(all).length <= MAX_TOTAL) {
			break;
		}
		delete all[k];
	}
	try {
		stored.put(Object.keys(all).length > 0 ? all : null);
	} catch (err) {
		console.error("Failed to save draft:", err); // storage full
	}
}

// key may be null while the network isn't known yet.
export function getDraft(bufferID, key) {
	if (memory.has(bufferID)) {
		return memory.get(bufferID);
	}
	return (key && (stored.load() || {})[key]) || "";
}

export function putDraft(bufferID, key, text) {
	memory.set(bufferID, text);
	if (key) {
		save(key, text);
	}
}

// Adds a word to the draft of a conversation that isn't on the screen.
export function addToDraft(bufferID, key, word) {
	let text = getDraft(bufferID, key);
	putDraft(bufferID, key, text ? text + " " + word : word);
}

export function clearDrafts() {
	memory.clear();
	stored.put(null);
	sentLines.put(null);
}

// The last lines sent in each conversation, for Up/Down after a reload
// (LoungeChat). Lines that may hold a password stay out.
const MAX_SENT = 20;
const MAX_SENT_KEYS = 100;

export function getSentLines(key) {
	if (!key) {
		return [];
	}
	try {
		let all = sentLines.load() || {};
		return Array.isArray(all[key]) ? all[key] : [];
	} catch {
		return [];
	}
}

export function putSentLines(key, lines) {
	if (!key) {
		return;
	}
	let all;
	try {
		all = sentLines.load() || {};
	} catch {
		all = {};
	}
	delete all[key]; // to the end: used last
	let kept = lines.filter((line) => line.length <= MAX_DRAFT && !line.split("\n").some(mayHoldSecret)).slice(-MAX_SENT);
	if (kept.length > 0) {
		all[key] = kept;
	}
	let keys = Object.keys(all);
	for (let old of keys.slice(0, Math.max(0, keys.length - MAX_SENT_KEYS))) {
		delete all[old];
	}
	while (keys.length > 1 && JSON.stringify(all).length > MAX_TOTAL) {
		delete all[keys.shift()];
	}
	try {
		sentLines.put(all);
	} catch (err) {
		console.warn("Failed to save sent lines:", err);
	}
}
