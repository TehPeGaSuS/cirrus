import { html, Component } from "../lib/index.js";
import * as irc from "../lib/irc.js";
import { strip } from "../lib/ansi.js";
import { withoutSpoilers } from "../lib/format.js";
import { formatDay, formatTime } from "../lib/datefmt.js";
import { djb2 } from "./avatar.js";

// Highlights panel (Alt+M), as in LoungeChat: the loaded messages that
// mention us or a highlight word, from every conversation, newest first,
// under a heading per day. A click shows one in its conversation.
// hits: [{ msg, where, bufID }].
export default class HighlightsPanel extends Component {
	constructor(props) {
		super(props);
		this.handleKeyDown = this.handleKeyDown.bind(this);
	}

	componentDidMount() {
		document.addEventListener("keydown", this.handleKeyDown);
	}

	componentWillUnmount() {
		document.removeEventListener("keydown", this.handleKeyDown);
	}

	handleKeyDown(event) {
		if (event.key === "Escape") {
			this.props.onClose();
		}
	}

	render() {
		let { hits, onPick, onClose } = this.props;
		let items = [];
		let lastDay = null;
		for (let hit of hits) {
			let { msg, where } = hit;
			let date = new Date(msg.tags.time);
			let day = formatDay(date);
			if (day !== lastDay) {
				items.push(html`<li class="highlights-day" key=${"day-" + day}>${day}</li>`);
				lastDay = day;
			}
			let ctcp = irc.parseCTCP(msg);
			let text = strip(withoutSpoilers(ctcp ? ctcp.param : msg.params[1], {}));
			let nick = msg.prefix.name;
			items.push(html`
				<li key=${msg.key || msg.tags.msgid || msg.tags.time + nick}>
					<button type="button" class="highlights-hit" title="Show in the conversation" onClick=${() => onPick(hit)}>
						<span class="highlights-meta">
							<span class="highlights-where">${where}</span>
							<time>${formatTime(date)}</time>
						</span>
						<span class="highlights-text">
							${ctcp ? "* " : ""}<strong class="nick nick-${djb2(nick) % 16 + 1}">${nick}</strong> ${text}
						</span>
					</button>
				</li>
			`);
		}
		return html`
			<aside class="highlights-panel" aria-label="Highlights">
				<div class="highlights-head">
					<strong>Highlights</strong>
					<button type="button" class="highlights-close" title="Close (Esc)" aria-label="Close" onClick=${onClose}>×</button>
				</div>
				${hits.length > 0 ? html`
					<ul class="highlights-hits">${items}</ul>
				` : html`
					<p class="highlights-note">No highlights yet. Mentions of your nick and your highlight words show up here.</p>
				`}
				<p class="highlights-note">From the messages loaded so far.</p>
			</aside>
		`;
	}
}
