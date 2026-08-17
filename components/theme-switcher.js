import { html, Component } from "../lib/index.js";

const paletteIcon = html`
	<svg width="1em" height="1em" viewBox="0 0 24 24"
		fill="none" xmlns="http://www.w3.org/2000/svg">
		<path d="M12 3C7 3 3 7 3 12C3 16.5 6.5 20 11 21C11.5 21.1 12 20.7 12 20.2C12 19.9 11.9 19.7 11.6 19.5C11.2 19.2 11 18.8 11 18.3C11 17.6 11.6 17 12.3 17H14.5C18.1 17 21 14.1 21 10.5C21 6.4 17 3 12 3Z"
			stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
		<circle cx="7.5" cy="11.5" r="1.2" fill="currentColor"/>
		<circle cx="9.5" cy="7.5" r="1.2" fill="currentColor"/>
		<circle cx="14.5" cy="7.5" r="1.2" fill="currentColor"/>
		<circle cx="16.5" cy="11.5" r="1.2" fill="currentColor"/>
	</svg>
`;

const THEMES = [
	{ value: "auto", label: "Auto" },
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
	{ value: "discord", label: "Discord-ish" },
];

// A theme picker that works before logging in, unlike the full Settings
// dialog which is only reachable once connected.
export default class ThemeSwitcher extends Component {
	handleChange(event) {
		this.props.onChange(event.target.value);
	}

	render() {
		let options = THEMES.map((t) => html`
			<option value=${t.value} selected=${this.props.theme === t.value}>${t.label}</option>
		`);
		return html`
			<label id="theme-switcher" title="Theme">
				${paletteIcon}
				<select onChange=${(event) => this.handleChange(event)}>
					${options}
				</select>
			</label>
		`;
	}
}
