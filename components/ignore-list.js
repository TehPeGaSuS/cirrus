import { html, Component } from "../lib/index.js";

// The masks ignored in this browser, with a field to add one. Shown in
// Settings and by /ignore. Not a <form>: Settings already is one.
export default class IgnoreList extends Component {
	state = { mask: "" };

	constructor(props) {
		super(props);
		this.handleInput = this.handleInput.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
		this.add = this.add.bind(this);
	}

	handleInput(event) {
		event.stopPropagation(); // not a setting
		this.setState({ mask: event.target.value });
	}

	handleKeyDown(event) {
		if (event.key === "Enter") {
			event.preventDefault();
			this.add();
		}
	}

	add() {
		// Masks have no spaces
		let mask = this.state.mask.replace(/\s/g, "");
		if (mask) {
			this.props.onIgnore(mask);
			this.setState({ mask: "" });
		}
	}

	render() {
		let ignores = this.props.ignores || [];
		return html`
			<div class="ignore-panel">
				<p class="setting-hint">
					Their messages are hidden in this browser only, and they aren't told. A plain nick stops matching when they change it; *!*@host doesn't.
				</p>
				${ignores.length === 0 ? html`<p class="setting-hint">Nobody is ignored.</p>` : html`
					<ul class="mask-list">
						${ignores.map((mask) => html`
							<li key=${mask}>
								<code>${mask}</code>
								<button type="button" onClick=${() => this.props.onUnignore(mask)}>Remove</button>
							</li>
						`)}
					</ul>
				`}
				<div class="ignore-add">
					<input
						type="text"
						placeholder="nick or nick!user@host"
						aria-label="Nick or mask to ignore"
						value=${this.state.mask}
						onInput=${this.handleInput}
						onKeyDown=${this.handleKeyDown}
						autocapitalize="off"
						autocorrect="off"
						autocomplete="off"
						spellcheck="false"
					/>
					<button type="button" disabled=${!this.state.mask.trim()} onClick=${this.add}>Ignore</button>
				</div>
			</div>
		`;
	}
}
