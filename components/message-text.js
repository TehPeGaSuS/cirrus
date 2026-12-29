import { html, Component } from "../lib/index.js";
import formatMessage, { withoutSpoilers } from "../lib/format.js";
import Previews from "./previews.js";

// A message's formatted text with its media previews. Links in a spoiler get
// no preview until the spoiler is shown.
export default class MessageText extends Component {
	state = { shown: {} };

	constructor(props) {
		super(props);
		this.handleSpoiler = this.handleSpoiler.bind(this);
	}

	handleSpoiler(index, shown) {
		this.setState((state) => ({ shown: { ...state.shown, [index]: shown } }));
	}

	render() {
		let { text, filehost, members, onChannelClick } = this.props;
		return html`
			${formatMessage(text, onChannelClick, members, this.handleSpoiler)}
			<${Previews} text=${withoutSpoilers(text, this.state.shown)} filehost=${filehost}/>
		`;
	}
}
