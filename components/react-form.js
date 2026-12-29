import { html, Component } from "../lib/index.js";

const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🎉", "👀", "🙏"];

export default class ReactForm extends Component {
	state = { text: "" };

	constructor(props) {
		super(props);
		this.handleSubmit = this.handleSubmit.bind(this);
	}

	handleSubmit(event) {
		event.preventDefault();
		let text = this.state.text.trim();
		if (text) {
			this.props.onPick(text);
		}
	}

	render() {
		return html`
			<div class="react-quick">
				${QUICK.map((emoji) => html`
					<button type="button" key=${emoji} onClick=${() => this.props.onPick(emoji)}>${emoji}</button>
				`)}
			</div>
			<form class="react-other" onSubmit=${this.handleSubmit}>
				<input
					type="text"
					maxlength="32"
					placeholder="Another emoji or a short word"
					aria-label="Another emoji or a short word"
					value=${this.state.text}
					onInput=${(event) => this.setState({ text: event.target.value })}
				/>
				<button>React</button>
			</form>
		`;
	}
}
