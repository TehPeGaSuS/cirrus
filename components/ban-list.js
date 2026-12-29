import { html } from "../lib/index.js";
import * as irc from "../lib/irc.js";
import { formatTimestamp } from "../lib/datefmt.js";

// A channel's bans: [{ mask, setter, time }], or null while loading.
export default function BanList({ bans, error, canEdit, onUnban }) {
	if (error) {
		return html`<p class="error-text">${error}</p>`;
	}
	if (!bans) {
		return html`<p>Loading the ban list…</p>`;
	}
	if (bans.length === 0) {
		return html`<p>Nobody is banned from this channel.</p>`;
	}
	return html`
		<ul class="mask-list">
			${bans.map(({ mask, setter, time }) => {
				let details = [
					setter ? "set by " + irc.parsePrefix(setter).name : null,
					formatTimestamp(time),
				].filter(Boolean).join(" · ");
				return html`
					<li key=${mask}>
						<div>
							<code>${mask}</code>
							${details ? html`<small title=${setter}>${details}</small>` : null}
						</div>
						${canEdit ? html`<button type="button" onClick=${() => onUnban(mask)}>Unban</button>` : null}
					</li>
				`;
			})}
		</ul>
	`;
}
