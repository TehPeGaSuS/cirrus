import { html, Component } from "../lib/index.js";
import { COLORS } from "../lib/ansi.js";
import formatMessage from "../lib/format.js";
import { codes, isEmpty } from "../lib/format-style.js";

// mIRC control codes, see https://modern.ircdocs.horse/formatting.html
export const FORMAT = {
	bold: "\x02",
	italic: "\x1D",
	underline: "\x1F",
	strike: "\x1E",
	mono: "\x11",
	reverse: "\x16",
	color: "\x03",
	reset: "\x0F",
};

// Matching control characters is the point here.
// eslint-disable-next-line no-control-regex
export const FORMAT_CODES_RE = /[\x02\x03\x04\x0F\x11\x16\x1D\x1E\x1F]/;

const BASE_NAMES = [
	"white", "black", "blue", "green", "red", "brown", "magenta", "orange",
	"yellow", "light green", "cyan", "light cyan", "light blue", "pink", "grey", "light grey",
];

function colorName(i) {
	return i < BASE_NAMES.length ? `${i} (${BASE_NAMES[i]})` : String(i);
}

// Formatting panel above the composer. The buttons and swatches show the
// style in effect at the caret (or of the selection), and clicking one turns
// it on or off there; with "Keep for next messages" they edit the kept style
// instead, which goes in front of everything sent. The composer does the
// editing (Composer.changeStyle).
export default class Formatter extends Component {
	state = { target: "fg", more: false };

	render() {
		let { cur, keep, onStyle, onReset, onKeep, onClose } = this.props;
		let target = this.state.target;
		let chosen = target === "fg" ? cur.fg : cur.bg;
		// onMouseDown preventDefault keeps the text selection in the input.
		let keepFocus = (event) => event.preventDefault();
		let swatch = (i) => {
			let label = (target === "fg" ? "Text colour " : "Background colour ") + colorName(i);
			return html`
				<button
					type="button"
					class="formatter-swatch ${chosen === i ? "on" : ""}"
					style="background: ${COLORS[i]}"
					title=${label}
					aria-label=${label}
					aria-pressed=${chosen === i}
					onMouseDown=${keepFocus}
					onClick=${() => onStyle({ [target]: chosen === i ? null : i })}
				></button>
			`;
		};
		// First square: takes the colour off (text or background, by the tab).
		let noneLabel = target === "fg" ? "No text colour" : "No background colour";
		let none = html`
			<button
				type="button"
				class="formatter-swatch formatter-none ${chosen === null || chosen === undefined ? "on" : ""}"
				title=${noneLabel}
				aria-label=${noneLabel}
				onMouseDown=${keepFocus}
				onClick=${() => onStyle({ [target]: null })}
			></button>
		`;
		let base = [none];
		for (let i = 0; i < 16; i++) {
			base.push(swatch(i));
		}
		let extended = null;
		if (this.state.more) {
			let swatches = [];
			for (let i = 16; i < COLORS.length; i++) {
				swatches.push(swatch(i));
			}
			extended = html`<div class="formatter-swatches extended">${swatches}</div>`;
		}
		let styleButton = (key, label, title, cls) => html`
			<button type="button" class="formatter-style ${cls} ${cur[key] ? "on" : ""}" title=${title} aria-label=${title}
				aria-pressed=${Boolean(cur[key])} onMouseDown=${keepFocus} onClick=${() => onStyle({ [key]: !cur[key] })}>${label}</button>
		`;
		let dot = (n) => n !== null && n !== undefined ? html`<span class="formatter-dot" style="background: ${COLORS[n]}"></span>` : null;
		let sample = null;
		if (keep && !isEmpty(cur)) {
			sample = html`<div class="formatter-sample">${formatMessage(codes(cur) + "This is how your messages look", () => {})}</div>`;
		}
		return html`
			<div class="formatter" role="dialog" aria-label="Text formatting">
				<button type="button" class="formatter-close" title="Close (Esc)" aria-label="Close"
					onMouseDown=${keepFocus} onClick=${onClose}>×</button>
				<div class="formatter-row">
					${styleButton("b", "B", "Bold (Ctrl+B)", "b")}
					${styleButton("i", "I", "Italic (Ctrl+I)", "i")}
					${styleButton("u", "U", "Underline (Ctrl+U)", "u")}
					${styleButton("s", "S", "Strikethrough", "s")}
					${styleButton("m", "M", "Monospace", "m")}
					${styleButton("r", html`<span class="formatter-rev">R</span>`, "Reverse colours", "r")}
					<div class="formatter-tabs" role="tablist">
						<button type="button" role="tab" aria-selected=${target === "fg"}
							onMouseDown=${keepFocus} onClick=${() => this.setState({ target: "fg" })}>Text${dot(cur.fg)}</button>
						<button type="button" role="tab" aria-selected=${target === "bg"}
							onMouseDown=${keepFocus} onClick=${() => this.setState({ target: "bg" })}>Background${dot(cur.bg)}</button>
					</div>
				</div>
				<div class="formatter-swatches">${base}</div>
				${extended}
				<div class="formatter-foot">
					<button type="button" class="formatter-more" onMouseDown=${keepFocus}
						onClick=${() => this.setState((s) => ({ more: !s.more }))}
					>${this.state.more ? "Fewer colours" : "More colours"}</button>
					<label class="formatter-keep">
						<input type="checkbox" checked=${keep} onClick=${(event) => onKeep(event.target.checked)}/>
						Keep for next messages
					</label>
					<button type="button" class="formatter-reset" title="Clear formatting (Ctrl+O)"
						onMouseDown=${keepFocus} onClick=${onReset}>Clear formatting</button>
				</div>
				${sample}
			</div>
		`;
	}
}
