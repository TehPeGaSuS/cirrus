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
let config = { allow: [], anyHttps: false };

export function setAvatarConfig(cfg) {
	let allow = [];
	for (let prefix of Array.isArray(cfg?.allow) ? cfg.allow : []) {
		try {
			allow.push(new URL(prefix, window.location.href).href);
		} catch (err) {
			console.error("Invalid URL in the avatars.allow setting:", prefix, err);
		}
	}
	config = { allow, anyHttps: cfg?.anyHttps === true };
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
		let src = parseAvatarURL(this.props.user?.avatar);
		if (!src || failed.has(src)) {
			return null;
		}
		if (!this.props.trusted && !showsAnyAvatar(settings) && !config.allow.some((prefix) => src.startsWith(prefix))) {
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
