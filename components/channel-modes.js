import { html, Component } from "../lib/index.js";

// Modes that mean the same on every network
const COMMON_FLAGS = {
	n: "No messages from outside",
	t: "Only ops change the topic",
	i: "Invite only",
	m: "Moderated: only voiced users and ops speak",
	s: "Secret",
	p: "Private",
};
// These differ between ircds (on Libera, z has nothing to do with TLS):
// only for UnrealIRCd and InspIRCd, which agree on them.
const EXTRA_FLAGS = {
	R: "Only registered users can join",
	M: "Only registered users can speak",
	c: "Block colours",
	S: "Strip colours",
	C: "No CTCPs",
	N: "No nick changes",
	T: "No notices",
	K: "No /knock",
	Q: "No kicks",
	G: "Censor bad words",
	z: "Only TLS users can join",
	D: "Delay showing joins",
};
const UNREAL_FLAGS = {
	V: "No invites",
};

// extban: the EXTBAN token's prefix character, which tells ircds apart
function knownFlags(extban) {
	switch (extban) {
	case "~": // UnrealIRCd
		return { ...COMMON_FLAGS, ...EXTRA_FLAGS, ...UNREAL_FLAGS };
	case ",": // InspIRCd
		return { ...COMMON_FLAGS, ...EXTRA_FLAGS };
	default:
		return COMMON_FLAGS;
	}
}

// modes: Map of mode letter to its argument (or true), null while loading.
export default class ChannelModes extends Component {
	state = { k: "", l: "" };

	set(mode, arg) {
		let key = this.props.modes.get("k");
		if (mode === "k" && typeof key === "string") {
			// Servers refuse a new key while there's one. Not in one command:
			// UnrealIRCd would only do the removal.
			this.props.onMode("-k", key);
		}
		this.props.onMode("+" + mode, arg);
		this.setState({ [mode]: "" });
	}

	// A mode with an argument: the key or the user limit
	renderArg(mode, label, value, input, isValid) {
		let { canEdit, onMode } = this.props;
		let arg = this.state[mode].trim();
		let submit = () => isValid(arg) && this.set(mode, arg);
		return html`
			<div class="channel-modes-arg">
				<span><code>${mode}</code> ${label}: ${value ? html`<strong>${value === true ? "set" : value}</strong>` : "none"}</span>
				${canEdit ? html`
					<input
						...${input}
						aria-label=${label}
						value=${this.state[mode]}
						onInput=${(event) => this.setState({ [mode]: event.target.value })}
						onKeyDown=${(event) => event.key === "Enter" && submit()}
						autocomplete="off"
					/>
					<button type="button" disabled=${!isValid(arg)} onClick=${submit}>Set</button>
					${value ? html`
						<button
							type="button"
							onClick=${() => onMode("-" + mode, ...(mode === "k" ? [value === true ? "*" : value] : []))}
						>Remove</button>
					` : null}
				` : null}
			</div>
		`;
	}

	render() {
		let { modes, chanModes: [, , c, d], extban, canEdit, onMode } = this.props;
		if (!modes) {
			return html`<p>Loading the channel's modes…</p>`;
		}
		let labels = knownFlags(extban);
		let flags = Object.keys(labels).filter((mode) => d.includes(mode));
		let others = [...modes.keys()].filter((mode) => !flags.includes(mode) && mode !== "k" && mode !== "l");
		return html`
			<div class="channel-modes">
				${canEdit ? null : html`<p>Only channel ops can change these.</p>`}
				<div class="channel-modes-flags">
					${flags.map((mode) => html`
						<label key=${mode}>
							<input
								type="checkbox"
								checked=${modes.has(mode)}
								disabled=${!canEdit}
								onChange=${(event) => {
									let add = event.target.checked;
									// The server's MODE ticks it, if it agrees
									event.target.checked = modes.has(mode);
									onMode((add ? "+" : "-") + mode);
								}}
							/>
							<code>${mode}</code> ${labels[mode]}
						</label>
					`)}
				</div>
				${this.renderArg("k", "Key (password)", modes.get("k"), { type: "text", placeholder: "new key" }, (arg) => /^[^\s,:][^\s,]*$/.test(arg))}
				${c.includes("l") ? this.renderArg("l", "User limit", modes.get("l"), { type: "number", min: "1", placeholder: "users" }, (arg) => /^[1-9]\d*$/.test(arg)) : null}
				${others.length > 0 ? html`<p>Other modes: <code>+${others.join("")}</code></p>` : null}
			</div>
		`;
	}
}
