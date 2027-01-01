import { html, Component } from "../lib/index.js";
import { SettingsContext } from "../state.js";

export function djb2(s) {
	let hash = 5381;
	for (let i = 0; i < s.length; i++) {
		hash = (hash << 5) + hash + s.charCodeAt(i);
		hash = hash >>> 0; // convert to uint32
	}
	return hash;
}

export function nickColorIndex(nick) {
	return djb2(nick) % 16 + 1;
}

const MAX_URL_LENGTH = 400;
const PICTURE_SIZE = 128; // pixels, enough for the whois card on sharp screens

// config.json "avatars". allow: URL prefixes whose pictures are always shown.
// anyHttps: show those of any website unless the user turned that off.
// irccloud: IRCCloud users' own avatars, from their uid/sid ident; only safe
// where the network kills fake IRCCloud idents. gravatar: the Gravatar of an
// email address in the real name (only its SHA-256 hash is sent). All off by
// default: each sends viewers' IP addresses to another website.
let config = { allow: [], anyHttps: false, irccloud: false, gravatar: false };

export function setAvatarConfig(cfg) {
	let allow = [];
	for (let prefix of Array.isArray(cfg?.allow) ? cfg.allow : []) {
		try {
			allow.push(new URL(prefix, window.location.href).href);
		} catch (err) {
			console.error("Invalid URL in the avatars.allow setting:", prefix, err);
		}
	}
	config = { allow, anyHttps: cfg?.anyHttps === true, irccloud: cfg?.irccloud === true, gravatar: cfg?.gravatar === true };
}

export function showsAnyAvatar(settings) {
	return settings.avatarsAnyHttps ?? config.anyHttps;
}

// The address to load for an "avatar" METADATA value, or null if it isn't a
// usable one.
export function parseAvatarURL(value) {
	if (typeof value !== "string" || value.length > MAX_URL_LENGTH) {
		return null;
	}
	let url;
	try {
		url = new URL(value.replaceAll("{size}", String(PICTURE_SIZE)));
	} catch (_err) {
		return null;
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		return null;
	}
	return url.href;
}

// Pictures that failed to load, not asked for again until the page reloads
const failed = new Set();

const IRCCLOUD_IDENT = /^~?[us]id(\d+)$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

// email → Gravatar URL, or a promise while its hash is being computed
const gravatars = new Map();

function gravatarURL(realname, onReady) {
	let m = config.gravatar && realname && window.crypto && window.crypto.subtle ? realname.match(EMAIL) : null;
	if (!m) {
		return null;
	}
	let email = m[0].trim().toLowerCase();
	let entry = gravatars.get(email);
	if (typeof entry === "string") {
		return entry;
	}
	if (!entry) {
		entry = window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)).then((buf) => {
			let hex = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
			// d=404: no picture means "not found", so the initial stays
			let url = `https://gravatar.com/avatar/${hex}?s=${PICTURE_SIZE}&d=404`;
			gravatars.set(email, url);
			return url;
		});
		gravatars.set(email, entry);
	}
	entry.then(onReady);
	return null;
}

// The picture when there's no usable "avatar" metadata: IRCCloud's, then
// Gravatar's, when the config turns them on
function fallbackURL(user, onReady) {
	if (config.irccloud && user.username) {
		let m = user.username.match(IRCCLOUD_IDENT);
		if (m) {
			return `https://static.irccloud-cdn.com/avatar-redirect/${m[1]}`;
		}
	}
	return gravatarURL(user.realname, onReady);
}

// A round initial in the nick's colour, with the user's picture on top if
// there's one. Always rendered; CSS only shows it with the "extended" layout
// density, so switching needs no re-render. Pictures load lazily, so hidden
// ones aren't fetched.
export default class Avatar extends Component {
	constructor(props) {
		super(props);
		this.handleError = this.handleError.bind(this);
	}

	handleError(event) {
		failed.add(event.target.getAttribute("src"));
		this.forceUpdate();
	}

	// trusted: show the picture whatever the settings (our own)
	renderPicture(settings) {
		let user = this.props.user;
		let src = parseAvatarURL(user?.avatar);
		if (src && !this.props.trusted && !showsAnyAvatar(settings) && !config.allow.some((prefix) => src.startsWith(prefix))) {
			src = null;
		}
		if ((!src || failed.has(src)) && user) {
			src = fallbackURL(user, () => this.forceUpdate());
		}
		if (!src || failed.has(src)) {
			return null;
		}
		return html`
			<img
				key=${src}
				loading="lazy"
				decoding="async"
				referrerpolicy="no-referrer"
				alt=""
				src=${src}
				onError=${this.handleError}
			/>
		`;
	}

	render() {
		let { nick } = this.props;
		let letter = nick.replace(/^[^\p{L}\p{N}]+/u, "").charAt(0).toUpperCase() || "?";
		// The nick-N class gives the avatar the same colour as the nick in every
		// theme; CSS paints it as the background and the letter on top.
		return html`
			<span class="avatar nick-${nickColorIndex(nick)}" data-nick=${nick} aria-hidden="true">
				<span>${letter}</span>
				<${SettingsContext.Consumer}>${(settings) => this.renderPicture(settings)}</>
			</span>
		`;
	}
}
