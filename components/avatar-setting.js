import { html, Component } from "../lib/index.js";
import Avatar, { parseAvatarURL } from "./avatar.js";

// Our own avatar on the current network, kept by the IRC server (METADATA).
export default class AvatarSetting extends Component {
	constructor(props) {
		super(props);

		this.state = { url: props.user?.avatar || "", busy: false, status: null, error: false };

		this.handleInput = this.handleInput.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
	}

	handleInput(event) {
		event.stopPropagation(); // Not one of the settings of the form around
		this.setState({ url: event.target.value, status: null, error: false });
	}

	handleKeyDown(event) {
		if (event.key === "Enter") {
			event.preventDefault(); // Would close the settings
			this.save(this.state.url.trim());
		}
	}

	async save(url) {
		if (this.state.busy) {
			return;
		}
		if (url && !parseAvatarURL(url)) {
			this.setState({ status: "Enter the address of a picture, starting with https://", error: true });
			return;
		}
		this.setState({ busy: true, status: null, error: false });
		try {
			await this.props.onSave(url);
			this.setState({ url, status: url ? "Avatar saved." : "Avatar removed." });
		} catch (err) {
			this.setState({ status: err.message, error: true });
		} finally {
			this.setState({ busy: false });
		}
	}

	render() {
		let { nick, user, network } = this.props;
		let { url, busy, status, error } = this.state;
		return html`
			<div class="setting-row setting-row-stacked avatar-setting">
				<span class="setting-text">
					<span class="setting-label">My avatar on ${network}</span>
					<span class="setting-hint">The address of a picture. Everyone on the network can see it, in clients that show avatars.</span>
				</span>
				<span class="avatar-setting-controls">
					<${Avatar} nick=${nick} user=${user} trusted/>
					<input
						type="url"
						placeholder="https://"
						aria-label="Address of the picture"
						value=${url}
						onInput=${this.handleInput}
						onKeyDown=${this.handleKeyDown}
					/>
					<button type="button" disabled=${busy} onClick=${() => this.save(url.trim())}>Save</button>
					${user?.avatar ? html`<button type="button" disabled=${busy} onClick=${() => this.save("")}>Remove</button>` : null}
				</span>
				<span class="setting-hint${error ? " error-text" : ""}" role="status">${status}</span>
			</div>
		`;
	}
}
