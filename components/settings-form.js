import { html, Component } from "../lib/index.js";
import { DEFAULT_IGNORE_CHARS } from "../lib/nickmatch.js";

export default class SettingsForm extends Component {
	state = {};

	constructor(props) {
		super(props);

		this.state.secondsInTimestamps = props.settings.secondsInTimestamps;
		this.state.clock24 = props.settings.clock24;
		this.state.bufferEvents = props.settings.bufferEvents;
		this.state.sendUnknownCommands = props.settings.sendUnknownCommands;
		this.state.theme = props.settings.theme;
		this.state.density = props.settings.density;
		this.state.timestamps = props.settings.timestamps;
		this.state.monospace = props.settings.monospace;
		this.state.fontSize = props.settings.fontSize
			?? ({ small: 12, large: 17 }[props.settings.textSize] || 14);
		this.state.modeSymbols = props.settings.modeSymbols;
		this.state.nickColors = props.settings.nickColors;
		this.state.mentionColors = props.settings.mentionColors;
		this.state.composerNick = props.settings.composerNick;
		this.state.unreadCounts = props.settings.unreadCounts;
		this.state.previews = props.settings.previews;
		this.state.previewUploads = props.settings.previewUploads;
		this.state.previewThirdParty = props.settings.previewThirdParty;
		this.state.suggestAsYouType = props.settings.suggestAsYouType;
		this.state.confirmLongMessages = props.settings.confirmLongMessages;
		this.state.shareTyping = props.settings.shareTyping;
		this.state.suggestAt = props.settings.suggestAt;
		this.state.nickIgnoreChars = props.settings.nickIgnoreChars ?? DEFAULT_IGNORE_CHARS;
		this.state.highlightWords = props.settings.highlightWords || "";
		this.state.composerModes = props.settings.composerModes;
		this.state.formatMessages = props.settings.formatMessages;
		this.state.formatCode = props.settings.formatCode;
		this.state.formatColors = props.settings.formatColors;
		this.state.formatQuotes = props.settings.formatQuotes;

		this.handleInput = this.handleInput.bind(this);
		this.handleSubmit = this.handleSubmit.bind(this);
	}

	handleInput(event) {
		let target = event.target;
		let value = target.type === "checkbox" ? target.checked : target.value;
		this.setState({ [target.name]: value }, () => {
			this.props.onChange(this.state);
		});
	}

	handleSubmit(event) {
		event.preventDefault();
		this.props.onClose();
	}

	registerProtocol() {
		let url = window.location.origin + window.location.pathname + "?open=%s";
		try {
			navigator.registerProtocolHandler("irc", url);
			navigator.registerProtocolHandler("ircs", url);
		} catch (err) {
			console.error("Failed to register protocol handler: ", err);
		}
	}

	render() {
		let protocolHandler = null;
		if (this.props.showProtocolHandler) {
			protocolHandler = html`
				<div class="protocol-handler">
					<div class="left">
						Set Cirrus as your default IRC client for this browser.
						IRC links will be automatically opened here.
					</div>
					<div class="right">
						<button type="button" onClick=${() => this.registerProtocol()}>
							Enable
						</button>
					</div>
				</div>
				<br/><br/>
			`;
		}

		return html`
			<form onInput=${this.handleInput} onSubmit=${this.handleSubmit}>
				<label>
					Theme:
					<select name="theme">
						<option value="auto" selected=${this.state.theme === "auto"}>Auto (follow system)</option>
						<option value="light" selected=${this.state.theme === "light"}>Light</option>
						<option value="dark" selected=${this.state.theme === "dark"}>Dark</option>
						<option value="cloud" selected=${this.state.theme === "cloud"}>Cloud</option>
						<option value="cloud-ash" selected=${this.state.theme === "cloud-ash"}>Cloud Ash</option>
						<option value="cloud-dusk" selected=${this.state.theme === "cloud-dusk"}>Cloud Dusk</option>
						<option value="cloud-emerald" selected=${this.state.theme === "cloud-emerald"}>Cloud Emerald</option>
						<option value="cloud-orchid" selected=${this.state.theme === "cloud-orchid"}>Cloud Orchid</option>
						<option value="cloud-rust" selected=${this.state.theme === "cloud-rust"}>Cloud Rust</option>
						<option value="cloud-sand" selected=${this.state.theme === "cloud-sand"}>Cloud Sand</option>
						<option value="cloud-tropic" selected=${this.state.theme === "cloud-tropic"}>Cloud Tropic</option>
					</select>
				</label>
				<br/><br/>

				<label>
					<input
						type="radio"
						name="density"
						value="compact"
						checked=${this.state.density !== "extended"}
					/>
					Compact layout
				</label>
				<br/>
				<label>
					<input
						type="radio"
						name="density"
						value="extended"
						checked=${this.state.density === "extended"}
					/>
					Extended layout (avatars in messages and member list)
				</label>
				<br/><br/>

				<label>
					Timestamps:
					<select name="timestamps">
						<option value="right" selected=${this.state.timestamps !== "left"}>Right (IRCCloud)</option>
						<option value="left" selected=${this.state.timestamps === "left"}>Left (WeeChat)</option>
					</select>
				</label>
				<div class="settings-hint">The extended layout always shows them on the right.</div>
				<br/>

				<label class="font-size-setting">
					Text size:
					<input
						type="range"
						name="fontSize"
						min="10"
						max="22"
						step="1"
						value=${this.state.fontSize}
					/>
					<output>${this.state.fontSize}px</output>
				</label>
				<br/><br/>

				<label>
					<input type="checkbox" name="monospace" checked=${this.state.monospace !== false}/>
					Monospace font in chat
				</label>
				<br/>
				<label>
					<input type="checkbox" name="nickColors" checked=${this.state.nickColors !== false}/>
					Colourise nicknames
				</label>
				<br/>
				<label>
					<input type="checkbox" name="mentionColors" checked=${this.state.mentionColors !== false}/>
					Colourise mentions of nicknames in messages
				</label>
				<br/><br/>
				<label>
					<input type="checkbox" name="composerNick" checked=${this.state.composerNick !== false}/>
					Show my nick next to the message box
				</label>
				<div class="settings-suboptions">
					<label>
						<input type="checkbox" name="composerModes" checked=${this.state.composerModes !== false} disabled=${this.state.composerNick === false}/>
						…with my user modes, e.g. (+iw)
					</label>
				</div>
				<br/>
				<label>
					Highlight words:
					<input
						type="text"
						name="highlightWords"
						value=${this.state.highlightWords}
						placeholder="e.g. pegasus, ptirc"
					/>
				</label>
				<div class="settings-hint">Besides your nick. Separate with commas or spaces; whole words, any case.</div>
				<br/>
				<label>
					<input type="checkbox" name="unreadCounts" checked=${this.state.unreadCounts !== false}/>
					Show unread message counts in the channel list
				</label>
				<br/><br/>
				<label>
					<input type="checkbox" name="previews" checked=${this.state.previews !== false}/>
					Show previews
				</label>
				<div class="settings-suboptions">
					<label>
						<input type="checkbox" name="previewUploads" checked=${this.state.previewUploads !== false} disabled=${this.state.previews === false}/>
						Files uploaded to the bouncer (images, video, audio)
					</label>
					<br/>
					<label>
						<input type="checkbox" name="previewThirdParty" checked=${this.state.previewThirdParty === true} disabled=${this.state.previews === false}/>
						Images, video and audio from other sites
					</label>
					<div class="settings-hint">Loading media from other sites reveals your IP address to them.</div>
				</div>
				<br/><br/>
				<label>
					<input type="checkbox" name="confirmLongMessages" checked=${this.state.confirmLongMessages !== false}/>
					Ask before sending messages longer than 3 IRC lines
				</label>
				<div class="settings-hint">Offers to upload them as a text file instead, when the bouncer supports uploads.</div>
				<br/>
				<label>
					<input type="checkbox" name="shareTyping" checked=${this.state.shareTyping !== false}/>
					Share my typing status
				</label>
				<div class="settings-hint">Others' "is typing…" is only shown while you share yours.</div>
				<br/>
				<div>Suggest nicknames:</div>
				<div class="settings-suboptions">
					<label>
						<input type="checkbox" name="suggestAsYouType" checked=${this.state.suggestAsYouType !== false}/>
						As you type
					</label>
					<br/>
					<label>
						<input type="checkbox" name="suggestAt" checked=${this.state.suggestAt !== false}/>
						When prefixing with @
					</label>
					<br/>
					<label>
						Ignore these characters when matching:
						<input type="text" name="nickIgnoreChars" value=${this.state.nickIgnoreChars} class="settings-short"/>
					</label>
					<div class="settings-hint">Typing "rui" also finds _rui_, [rui] and rui|away. Also used by Tab completion.</div>
				</div>
				<br/>
				<label>
					<input type="checkbox" name="modeSymbols" checked=${this.state.modeSymbols !== false}/>
					Show mode symbols (@, +) in the member list
				</label>
				<br/><br/>

				<label>
					<input type="checkbox" name="formatMessages" checked=${this.state.formatMessages !== false}/>
					Format messages
				</label>
				<div class="settings-suboptions">
					<label>
						<input type="checkbox" name="formatColors" checked=${this.state.formatColors !== false} disabled=${this.state.formatMessages === false}/>
						Colours, bold, italic and underline
					</label>
					<br/>
					<label>
						<input type="checkbox" name="formatCode" checked=${this.state.formatCode !== false} disabled=${this.state.formatMessages === false}/>
						\`Inline code\` and \`\`\`code blocks\`\`\`
					</label>
					<br/>
					<label>
						<input type="checkbox" name="formatQuotes" checked=${this.state.formatQuotes !== false} disabled=${this.state.formatMessages === false}/>
						Quoted text (lines starting with ${"\"> \""})
					</label>
				</div>
				<br/>

				<label>
					<input
						type="checkbox"
						name="secondsInTimestamps"
						checked=${this.state.secondsInTimestamps}
					/>
					Show seconds in time indicator
				</label>
				<br/>
				<label>
					<input type="checkbox" name="clock24" checked=${this.state.clock24 !== false}/>
					24-hour clock
				</label>
				<br/><br/>

				<label>
					<input
						type="radio"
						name="bufferEvents"
						value="fold"
						checked=${this.state.bufferEvents === "fold"}
					/>
					Show and fold chat events
				</label>
				<br/>
				<label>
					<input
						type="radio"
						name="bufferEvents"
						value="expand"
						checked=${this.state.bufferEvents === "expand"}
					/>
					Show and expand chat events
				</label>
				<br/>
				<label>
					<input
						type="radio"
						name="bufferEvents"
						value="hide"
						checked=${this.state.bufferEvents === "hide"}
					/>
					Hide chat events
				</label>
				<br/><br/>

				<label>
					<input
						type="checkbox"
						name="sendUnknownCommands"
						checked=${this.state.sendUnknownCommands}
					/>
					Send unrecognized "/commands" to the server as-is (e.g. "/ns identify ...")
				</label>
				<br/><br/>

				${protocolHandler}

				<button type="button" class="danger" onClick=${() => this.props.onDisconnect()}>
					Disconnect
				</button>
				<button>
					Close
				</button>
			</form>
		`;
	}
}
