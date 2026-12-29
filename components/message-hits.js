import { html } from "../lib/index.js";
import * as irc from "../lib/irc.js";
import { strip as stripANSI } from "../lib/ansi.js";
import { hideSpoilers } from "../lib/format.js";
import { formatDateTime } from "../lib/datefmt.js";

function markWords(text, words) {
	if (!words || words.length === 0) {
		return text;
	}
	let escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	// With a capture group, every odd part is a match
	return text.split(new RegExp(`(${escaped.join("|")})`, "gi")).map((part, i) => {
		return i % 2 === 1 ? html`<mark>${part}</mark>` : part;
	});
}

// Messages found by a search or the highlights window; a click shows one in
// its conversation. hits: [{ msg, where }], where is optional.
export default function MessageHits({ hits, words, onPick }) {
	return html`
		<ul class="message-hits">
			${hits.map((hit) => {
				let { msg, where } = hit;
				let ctcp = irc.parseCTCP(msg);
				let text = stripANSI(hideSpoilers(ctcp ? ctcp.param : msg.params[1]));
				return html`
					<li key=${msg.key || msg.tags.msgid}>
						<button type="button" title="Show in the conversation" onClick=${() => onPick(hit)}>
							<small>
								<span>${where}</span>
								<time>${formatDateTime(new Date(msg.tags.time))}</time>
							</small>
							<span>${ctcp ? "* " : ""}<strong>${msg.prefix.name}</strong> ${markWords(text, words)}</span>
						</button>
					</li>
				`;
			})}
		</ul>
	`;
}
