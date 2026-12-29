// Phrases for /slap, sent as an action. Ported from LoungeChat
// (examples/slaps.toml).
//
// {nick} is who gets slapped, {me} us, {channel} the current channel and
// {randnick} someone else in it; {fish} and {object} are picked from WORDS.
const PHRASES = [
	"slaps {nick} around a bit with {fish}",
	"slaps {nick} with {fish}",
	"hits {nick} over the head with {object}",
	"smacks {nick} with {object}",
	"whacks {nick} with {fish} until it stops wriggling",
	"throws {fish} at {nick}. Splat!",
	"winds up and hurls {object} at {nick}",
	"bonks {nick} on the head with {object}",
	"slaps {nick} across the face with {fish}, then apologises to the fish",
	"hands {randnick} {fish} so they can slap {nick} too",
	"slaps {nick} so hard they end up in the next channel",
	"trips {nick} and hits them with {object} on the way down",
	"chases {nick} around {channel} waving {fish}",
	"slaps {nick} with {fish} on behalf of everyone in {channel}",
	"gives {nick} a friendly slap with {object}",
	"pokes {nick} with {object}. Then pokes them again",
	"slaps {nick} with {fish} while {randnick} holds them down",
	"challenges {nick} to a duel: {fish} versus {object}",
	"dropkicks {nick} into next week",
	"slaps {nick} with {fish}. {randnick} grabs some popcorn",
	"drops {object} on {nick} from a great height",
	"slaps {nick} with the wet end of {fish}",
	"lets {randnick} pick the weapon. They choose {object} for {nick}",
	"slaps {nick} with {fish}, {object} and a bit of extra enthusiasm",
	"swings {object} at {nick} like a baseball bat",
	"slaps {nick} with {fish} in slow motion for dramatic effect",
	"serves {nick} a fresh slap, garnished with {fish}",
	"slaps {nick} back to the 1990s with {object}",
	"slaps {nick} with {fish}. The fish looks disappointed in {nick}",
	"tries to slap {nick} but misses and hits {randnick} with {object} instead",
	"slaps {nick} with {fish} and runs before {nick} can retaliate",
	"slaps {nick} with {object}. {me} doesn't make the rules",
	"empties a bucket of fish over {nick}, then slaps them with {fish}",
	"reads {nick} a bedtime story, then slaps them with {object}",
];

const WORDS = {
	fish: ["a large trout", "a wet mackerel", "a frozen herring", "a slimy cod"],
	object: ["a rubber chicken", "a rolled-up newspaper", "a keyboard", "a pillow"],
};

function pick(list) {
	return list[Math.floor(Math.random() * list.length)];
}

// vars: { nick, me, channel, randnick }. Phrases that need one that is empty
// (e.g. {channel} in a private conversation) are skipped.
export default function slap(vars) {
	let usable = PHRASES.filter((phrase) => {
		return [...phrase.matchAll(/\{(\w+)\}/g)].every(([_, name]) => vars[name] || WORDS[name]);
	});
	return pick(usable).replace(/\{(\w+)\}/g, (_, name) => vars[name] || pick(WORDS[name]));
}

export { pick };
