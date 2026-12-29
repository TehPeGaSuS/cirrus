import { html, Component } from "../lib/index.js";

// Text in its own background colour, shown and hidden with a click. Links,
// nicks and channels in it only work while it's shown (see style.css).
export default class Spoiler extends Component {
	state = { shown: false };

	constructor(props) {
		super(props);
		this.handleClick = this.handleClick.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
	}

	toggle(event) {
		event.preventDefault();
		event.stopPropagation();
		let shown = !this.state.shown;
		this.setState({ shown });
		this.props.onToggle?.(shown);
	}

	handleClick(event) {
		let link = event.target.closest("a, button");
		if (link && event.currentTarget.contains(link)) {
			return;
		}
		if (window.getSelection().toString()) {
			return; // selecting text, not a click
		}
		this.toggle(event);
	}

	handleKeyDown(event) {
		if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
			this.toggle(event);
		}
	}

	render() {
		return html`
			<span
				class="spoiler${this.state.shown ? " shown" : ""}"
				role="button"
				tabindex="0"
				aria-expanded=${this.state.shown}
				title="Spoiler: click to show or hide"
				onClick=${this.handleClick}
				onKeyDown=${this.handleKeyDown}
			><span class="spoiler-text">${this.props.children}</span></span>
		`;
	}
}
