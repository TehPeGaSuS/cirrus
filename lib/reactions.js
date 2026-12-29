// Reactions (IRCv3 +draft/react) of a conversation:
// Map of msgid to Map of emoji to Map of nick key to { nick, mine, on, time }.
// Removed ones are kept with on: false, so that history loaded later doesn't
// bring them back.

const MAX_LENGTH = 64;
const MAX_PER_MESSAGE = 30;

function getTag(msg, name) {
	return msg.tags["+draft/" + name] || msg.tags["+" + name];
}

export function getReplyID(msg) {
	return getTag(msg, "reply") || null;
}

// What a TAGMSG adds or removes: { msgid, emoji, on }, or null.
export function parseReaction(msg) {
	let msgid = getReplyID(msg);
	let on = Boolean(getTag(msg, "react"));
	let emoji = (getTag(msg, "react") || getTag(msg, "unreact") || "").trim();
	if (!msgid || !emoji || emoji.length > MAX_LENGTH) {
		return null;
	}
	return { msgid, emoji, on };
}

// Returns the updated map, or the same one if nothing changed.
export function applyReaction(reactions, { msgid, emoji, on }, { key, nick, mine, time }) {
	let byEmoji = reactions.get(msgid) || new Map();
	let byNick = byEmoji.get(emoji);
	if (!byNick && byEmoji.size >= MAX_PER_MESSAGE) {
		return reactions;
	}
	let previous = byNick && byNick.get(key);
	if (previous && previous.time > time) {
		return reactions;
	}
	byNick = new Map(byNick).set(key, { nick, mine, on, time });
	return new Map(reactions).set(msgid, new Map(byEmoji).set(emoji, byNick));
}

// [{ emoji, nicks, mine }] of one message's reactions
export function listReactions(byEmoji) {
	let list = [];
	for (let [emoji, byNick] of byEmoji || []) {
		let active = [...byNick.values()].filter((reaction) => reaction.on);
		if (active.length > 0) {
			list.push({ emoji, nicks: active.map(({ nick }) => nick), mine: active.some(({ mine }) => mine) });
		}
	}
	return list;
}
