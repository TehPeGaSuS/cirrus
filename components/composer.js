import { EmojiButton, EmojiPicker, hasFinePointer } from "./emoji.js";
import { html, Component, createRef } from "../lib/index.js";
import Formatter, { FORMAT, FORMAT_CODES_RE } from "./formatter.js";
import formatMessage from "../lib/format.js";
import { getDraft, putDraft, addToDraft, getSentLines, putSentLines } from "../lib/drafts.js";
import debounce from "../lib/debounce.js";
import { COLORS } from "../lib/ansi.js";
import { styleAt, setStyle, resetAt, applySticky, isEmpty } from "../lib/format-style.js";
import * as store from "../store.js";

const uploadIcon = html`
	<svg width="1em" height="1em" viewBox="0 0 24 24"
		fill="none" xmlns="http://www.w3.org/2000/svg">
		<path d="M12 5L12 19M5 12L19 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
	</svg>
`;

const spinnerIcon = html`
	<svg class="spinner-icon" width="1em" height="1em"
		viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
		<path d="M12 6a6 6 0 0 1 0 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
	</svg>
`;

const xIcon = html`
	<svg class="x-icon" width="1em" height="1em" viewBox="0 0 24 24"
		fill="none" xmlns="http://www.w3.org/2000/svg">
		<path d="M7 7L17 17M17 7L7 17" stroke="currentColor" stroke-width="1.5"
			stroke-linecap="round" stroke-linejoin="round"/>
	</svg>
`;

function encodeContentDisposition(filename) {
	// Encode filename according to RFC 5987 if necessary. Note,
	// encodeURIComponent will percent-encode a superset of attr-char.
	let encodedFilename = encodeURIComponent(filename);
	if (encodedFilename === filename) {
		return "attachment; filename=\"" + filename + "\"";
	} else {
		return "attachment; filename*=UTF-8''" + encodedFilename;
	}
}

// Messages that would go out as more than this many IRC lines ask first.
const LONG_MESSAGE_LINES = 3;

// "/format text" is sent as text, not as a command.
const FORMAT_COMMAND_RE = /^\/format\s+/i;

export default class Composer extends Component {
	state = {
		text: "",
		// The conversation the text belongs to, see getDerivedStateFromProps.
		bufferID: null,
		draftKey: null,
		uploading: false,
		dragging: false,
		formatterOpen: false,
		emojiOpen: false,
		// Nick suggestions: { items, index, start, end } or null.
		suggest: null,
		// Input history popup (long press on the empty input).
		historyOpen: false,
		// "Send as N messages / upload as a file?" prompt: { count } or null.
		longPrompt: null,
		// "Keep for next messages": { keep, st } (see lib/format-style.js).
		sticky: store.stickyFormat.load() || { keep: false, st: {} },
	};
	longPressTimer = null;
	lastTypingSent = 0;
	longPressStart = null;
	// Caret position to restore after a formatting insert re-renders.
	pendingCaret = null;
	// Selection to restore after the formatting panel rewrote codes: [start, end].
	pendingSelection = null;
	textInput = createRef();
	fileInput = createRef();
	lastAutocomplete = null;
	uploadCount = 0;
	uploadAbortController = null;
	// Per-buffer input history, keyed by buffer ID. Kept outside of state
	// since it doesn't need to trigger re-renders on its own.
	history = new Map();
	// Per-buffer in-progress history navigation, keyed by buffer ID. Holds
	// { index, draft } while the user is cycling through history with
	// Up/Down; absent when not navigating.
	historyNav = new Map();
	maxHistoryLen = 100;

	// Each conversation keeps its own unsent text.
	static getDerivedStateFromProps(props, state) {
		let bufferID = props.buffer?.id ?? null;
		let draftKey = props.draftKey ?? null;
		if (bufferID === state.bufferID) {
			if (draftKey === state.draftKey) {
				return null;
			}
			// The network just became known: its saved draft can be loaded.
			return { draftKey, text: state.text || getDraft(bufferID, draftKey) };
		}
		let text = "";
		if (state.bufferID !== null) {
			putDraft(state.bufferID, state.draftKey, state.text);
		} else {
			text = state.text;
		}
		if (!text && bufferID !== null) {
			text = getDraft(bufferID, draftKey);
		}
		return { bufferID, draftKey, text, suggest: null, historyOpen: false, longPrompt: null };
	}

	constructor(props) {
		super(props);

		this.saveDraft = this.saveDraft.bind(this);
		this.saveDraftSoon = debounce(this.saveDraft, 500);
		this.handleInput = this.handleInput.bind(this);
		this.handleSubmit = this.handleSubmit.bind(this);
		this.handleInputKeyDown = this.handleInputKeyDown.bind(this);
		this.handleHistoryKeyDown = this.handleHistoryKeyDown.bind(this);
		this.handleInputPaste = this.handleInputPaste.bind(this);
		this.handleDragEnter = this.handleDragEnter.bind(this);
		this.handleDragLeave = this.handleDragLeave.bind(this);
		this.handleDragOver = this.handleDragOver.bind(this);
		this.handleDrop = this.handleDrop.bind(this);
		this.handleWindowKeyDown = this.handleWindowKeyDown.bind(this);
		this.handleWindowPaste = this.handleWindowPaste.bind(this);
		this.handleUploadClick = this.handleUploadClick.bind(this);
		this.handleCancelClick = this.handleCancelClick.bind(this);
		this.handleFileInputChange = this.handleFileInputChange.bind(this);
	}

	handleInput(event) {
		this.setState({ [event.target.name]: event.target.value });
		if (event.target.name === "text") {
			this.reportTyping(event.target.value);
			this.updateSuggestions(event.target);
			if (this.state.longPrompt) {
				this.setState({ longPrompt: null });
			}
		}

		if (event.target.name === "text" && this.props.buffer) {
			// The user is editing directly rather than cycling through
			// history: drop any in-progress navigation for this buffer, so
			// the next Up press starts fresh from the current text.
			this.historyNav.delete(this.props.buffer.id);
		}

		if (this.props.readOnly && event.target.name === "text" && !event.target.value) {
			event.target.blur();
		}
	}

	saveDraft() {
		let { bufferID, draftKey, text } = this.state;
		if (bufferID !== null && !this.unmounted) {
			putDraft(bufferID, draftKey, text);
		}
	}

	// Text that was being written can be brought back with Up.
	setText(text) {
		let { bufferID, text: previous } = this.state;
		if (text && bufferID !== null && previous.trim()) {
			this.pushHistory(bufferID, previous);
		}
		this.pendingCaret = text.length;
		this.setState({ text }, () => {
			if (text) {
				this.textInput.current?.focus();
			}
		});
	}

	// On a line of its own, so the reply isn't part of the quote.
	insertQuote(line) {
		let before = this.state.text.trimEnd();
		let text = (before ? before + "\n" : "") + "> " + line + "\n";
		this.pendingCaret = text.length;
		this.setState({ text }, () => this.textInput.current?.focus());
	}

	// At the cursor, replacing the selection. Emoticons are words, so they get
	// a space on each side (":)" glued to text reads badly).
	insertEmoji(emoji, spaced) {
		let input = this.textInput.current;
		let { value, selectionStart: start, selectionEnd: end } = input;
		if (spaced) {
			if (start > 0 && !/\s/.test(value[start - 1])) {
				emoji = " " + emoji;
			}
			if (!/^\s/.test(value.slice(end))) {
				emoji += " ";
			}
		}
		input.setRangeText(emoji, start, end, "end");
		this.setState({ text: input.value });
	}

	// This conversation's sent lines, loaded from the browser the first time
	getHistory(id) {
		let history = this.history.get(id);
		if (!history) {
			let key = id === this.props.buffer?.id ? this.props.draftKey : null;
			history = [...getSentLines(key)];
			if (!key) {
				return history; // loaded once the conversation's key is known
			}
			this.history.set(id, history);
		}
		return history;
	}

	pushHistory(id, text) {
		let history = this.getHistory(id);
		if (history[history.length - 1] !== text) {
			history.push(text);
		}
		if (history.length > this.maxHistoryLen) {
			history.splice(0, history.length - this.maxHistoryLen);
		}
		this.historyNav.delete(id);
		if (id === this.props.buffer?.id) {
			putSentLines(this.props.draftKey, history);
		}
	}

	handleSubmit(event) {
		event.preventDefault();
		let text = this.state.text;

		// Long text (a paste, several lines): ask before flooding the
		// channel with many lines, IRCCloud style.
		let isText = !text.startsWith("/") || FORMAT_COMMAND_RE.test(text);
		if (this.props.confirmLongMessages && isText && this.props.countMessages) {
			let { messages, lines } = this.props.countMessages(text.replace(FORMAT_COMMAND_RE, ""));
			if (lines > LONG_MESSAGE_LINES) {
				this.setState({ longPrompt: { messages, lines }, formatterOpen: false, suggest: null });
				return;
			}
		}

		this.sendText(text);
	}

	sendText(text) {
		// Sending a message implies "done" typing.
		this.lastTypingSent = 0;
		if (this.props.buffer && text.trim()) {
			this.pushHistory(this.props.buffer.id, text);
		}
		// Before onSubmit: a command may put new text in the input (/boast)
		// or switch to another conversation.
		this.setState({ text: "", formatterOpen: false, suggest: null, historyOpen: false, longPrompt: null });
		let sticky = this.state.sticky;
		this.submit(sticky.keep ? applySticky(text, sticky.st) : text);
	}

	// Gives the text back if it can't be sent, e.g. while disconnected.
	submit(text) {
		try {
			this.props.onSubmit(text);
		} catch (err) {
			this.pendingCaret = text.length;
			this.setState({ text });
			this.props.onError(err);
		}
	}

	// Uploads the text as a .txt file to the bouncer and sends the link.
	async uploadTextAndSend() {
		let { text, bufferID, draftKey } = this.state;
		this.setState({ longPrompt: null, uploading: true });
		let file = new File([text.replace(FORMAT_COMMAND_RE, "")], "message.txt", { type: "text/plain;charset=utf-8" });
		let url;
		try {
			url = await this.uploadFile(file, new AbortController().signal);
		} catch (err) {
			this.props.onError(new Error("Failed to upload the message", { cause: err }));
			return;
		} finally {
			this.setState({ uploading: false });
		}
		if (bufferID !== null) {
			this.pushHistory(bufferID, text);
		}
		if (this.state.bufferID !== bufferID) {
			// The user went elsewhere: don't send it to the wrong place.
			putDraft(bufferID, draftKey, url.toString());
			return;
		}
		this.setState({ text: "" });
		this.submit(url.toString());
	}

	// Cycle through this buffer's input history on Up/Down. While
	// navigating, the text the user had typed before pressing Up is stashed
	// so that pressing Down back past the most recent history entry
	// restores it.
	handleHistoryKeyDown(event) {
		let buffer = this.props.buffer;
		if (!buffer) {
			return;
		}

		let input = event.target;
		if (input.selectionStart !== input.selectionEnd) {
			return;
		}

		let history = this.getHistory(buffer.id);
		if (history.length === 0) {
			return;
		}

		let nav = this.historyNav.get(buffer.id);
		if (event.key === "ArrowUp") {
			if (nav === undefined) {
				nav = { index: history.length, draft: this.state.text };
			}
			if (nav.index <= 0) {
				return;
			}
			nav.index--;
		} else { // ArrowDown
			if (nav === undefined || nav.index >= history.length) {
				return;
			}
			nav.index++;
		}

		event.preventDefault();

		let text;
		if (nav.index >= history.length) {
			text = nav.draft;
			this.historyNav.delete(buffer.id);
		} else {
			text = history[nav.index];
			this.historyNav.set(buffer.id, nav);
		}

		this.setState({ text }, () => {
			input.selectionStart = input.selectionEnd = input.value.length;
		});
	}

	// Tells the app to send +typing: "active" at most every 3 s while
	// writing a message, "done" when the input is cleared.
	reportTyping(text) {
		if (!this.props.onTyping) {
			return;
		}
		let typing = text.length > 0 && !text.startsWith("/");
		let now = Date.now();
		if (typing && now - this.lastTypingSent > 3000) {
			this.lastTypingSent = now;
			this.props.onTyping("active");
		} else if (!typing && this.lastTypingSent) {
			this.lastTypingSent = 0;
			this.props.onTyping("done");
		}
	}

	// Nick suggestions (IRCCloud "as you type", TheLounge "@nick"). Looks at
	// the word ending at the caret and offers matching channel members.
	updateSuggestions(input) {
		let text = input.value;
		let caret = input.selectionStart;
		if (input.selectionEnd !== caret || text.startsWith("/") || !this.props.matchNicks) {
			this.setState({ suggest: null });
			return;
		}
		let start = caret;
		while (start > 0 && !/\s/.test(text[start - 1])) {
			start--;
		}
		let word = text.slice(start, caret);
		let query = null;
		// "@" + a nick character; a lone "@" or an email never triggers.
		if (this.props.suggestAt && /^@[A-Za-z[\]\\`_^{|}]/.test(word)) {
			query = word.slice(1);
		} else if (this.props.suggestAsYouType && word.length >= 2 && /^[A-Za-z[\]\\`_^{|}]/.test(word)) {
			query = word;
		}
		let items = query === null ? [] : this.props.matchNicks(query).slice(0, 8);
		// Nothing to suggest if the word already is the only match.
		if (items.length === 1 && items[0].toLowerCase() === word.toLowerCase()) {
			items = [];
		}
		this.setState({ suggest: items.length > 0 ? { items, index: 0, start, end: caret } : null });
	}

	// Long press (touch) on the empty input opens this buffer's input
	// history. With text in the input, the browser's own long press
	// (select/paste) is left alone.
	handleInputPointerDown(event) {
		if (event.pointerType === "mouse" || this.state.text || !this.props.buffer) {
			return;
		}
		this.longPressStart = { x: event.clientX, y: event.clientY };
		clearTimeout(this.longPressTimer);
		this.longPressTimer = setTimeout(() => {
			this.longPressTimer = null;
			if (!this.state.text) {
				this.setState({ historyOpen: true, suggest: null, formatterOpen: false });
			}
		}, 500);
	}

	handleInputPointerMove(event) {
		if (!this.longPressTimer || !this.longPressStart) {
			return;
		}
		let dx = event.clientX - this.longPressStart.x;
		let dy = event.clientY - this.longPressStart.y;
		if (dx * dx + dy * dy > 100) {
			this.cancelLongPress();
		}
	}

	cancelLongPress() {
		clearTimeout(this.longPressTimer);
		this.longPressTimer = null;
	}

	pickHistory(text) {
		this.pendingCaret = text.length;
		this.setState({ text, historyOpen: false });
		this.textInput.current?.focus();
	}

	acceptSuggestion(nick) {
		let { start, end } = this.state.suggest;
		let text = this.state.text;
		let insert = nick + (start === 0 ? ": " : " ");
		let next = text.slice(0, start) + insert + text.slice(end).replace(/^ /, "");
		this.pendingCaret = start + insert.length;
		this.setState({ text: next, suggest: null });
		this.textInput.current?.focus();
	}

	// Inserts formatting codes: wraps the selection, or starts formatting at
	// the caret when nothing is selected.
	insertFormat(open, close) {
		let input = this.textInput.current;
		if (!input) {
			return;
		}
		let text = this.state.text;
		let start = input.selectionStart ?? text.length;
		let end = input.selectionEnd ?? start;
		let next, caret;
		if (start !== end) {
			next = text.slice(0, start) + open + text.slice(start, end) + close + text.slice(end);
			caret = end + open.length + close.length;
		} else {
			next = text.slice(0, start) + open + text.slice(start);
			caret = start + open.length;
		}
		this.pendingCaret = caret;
		this.setState({ text: next });
		input.focus();
	}

	applyFormat(name) {
		let code = FORMAT[name];
		this.insertFormat(code, name === "reset" ? "" : code);
	}

	// Grows the textarea with its content, up to 3 lines (then it scrolls).
	autoGrow() {
		let el = this.textInput.current;
		if (!el) {
			return;
		}
		el.style.height = "auto";
		let style = getComputedStyle(el);
		let lineHeight = parseFloat(style.lineHeight) || 20;
		let extra = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
			+ parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
		let max = lineHeight * 3 + extra;
		el.style.height = Math.min(el.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth), max) + "px";
		el.style.overflowY = el.scrollHeight + extra > max + 1 ? "auto" : "hidden";
	}

	componentDidUpdate(prevProps, prevState) {
		this.autoGrow();
		if (this.state.text !== prevState.text) {
			this.saveDraftSoon();
		}
		if (this.pendingCaret !== null && this.textInput.current) {
			this.textInput.current.setSelectionRange(this.pendingCaret, this.pendingCaret);
			this.pendingCaret = null;
		}
		if (this.pendingSelection && this.textInput.current) {
			this.textInput.current.setSelectionRange(...this.pendingSelection);
			this.pendingSelection = null;
		}
	}

	// The style the formatting panel shows: the kept one, or the one at the
	// caret / of the selection.
	currentStyle() {
		if (this.state.sticky.keep) {
			return this.state.sticky.st;
		}
		let input = this.textInput.current;
		let text = this.state.text;
		let start = input ? input.selectionStart ?? text.length : text.length;
		let end = input ? input.selectionEnd ?? start : start;
		return styleAt(text, start, end).st;
	}

	putSticky(sticky) {
		store.stickyFormat.put(sticky.keep ? sticky : null);
		this.setState({ sticky });
	}

	// A button or swatch in the formatting panel: patch is e.g. { b: true }
	// or { fg: 4 } (null takes the colour off).
	changeStyle(patch) {
		if (this.state.sticky.keep) {
			this.putSticky({ keep: true, st: { ...this.state.sticky.st, ...patch } });
			return;
		}
		let input = this.textInput.current;
		if (!input) {
			return;
		}
		let text = this.state.text;
		let at = styleAt(text, input.selectionStart ?? text.length, input.selectionEnd ?? text.length);
		let next = setStyle(text, at, { ...at.st, ...patch });
		this.pendingSelection = [next.start, next.end];
		this.setState({ text: next.value });
		input.focus();
	}

	// Turning "Keep for next messages" on keeps the style already picked at
	// the caret (or on the selection). Codes just picked with nothing typed
	// after them leave the input: the kept style replaces them.
	toggleKeep(keep) {
		if (!keep) {
			this.putSticky({ keep: false, st: {} });
			return;
		}
		let input = this.textInput.current;
		let text = this.state.text;
		let start = input ? input.selectionStart ?? text.length : text.length;
		let end = input ? input.selectionEnd ?? start : start;
		let at = styleAt(text, start, end);
		if (!at.sel && at.a !== at.b && !text.slice(at.b).trim()) {
			this.pendingSelection = [at.a, at.a];
			this.setState({ text: text.slice(0, at.a) + text.slice(at.b) });
		}
		this.putSticky({ keep: true, st: at.st });
	}

	resetStyle() {
		if (this.state.sticky.keep) {
			this.putSticky({ keep: true, st: {} });
			return;
		}
		let input = this.textInput.current;
		if (!input) {
			return;
		}
		let text = this.state.text;
		let next = resetAt(text, input.selectionStart ?? text.length, input.selectionEnd ?? text.length);
		if (next) {
			this.pendingSelection = [next.start, next.end];
			this.setState({ text: next.value });
		}
		input.focus();
	}

	handleInputKeyDown(event) {
		let input = event.target;

		if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
			let name = { b: "bold", i: "italic", u: "underline", o: "reset" }[event.key.toLowerCase()];
			if (name) {
				event.preventDefault();
				this.applyFormat(name);
				return;
			}
			if (event.key.toLowerCase() === "k") {
				event.preventDefault();
				this.setState({ formatterOpen: true });
				return;
			}
		}
		let suggest = this.state.suggest;
		if (suggest) {
			let n = suggest.items.length;
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				event.preventDefault();
				let index = (suggest.index + (event.key === "ArrowDown" ? 1 : -1) + n) % n;
				this.setState({ suggest: { ...suggest, index } });
				return;
			}
			if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey && !event.isComposing)) {
				event.preventDefault();
				this.acceptSuggestion(suggest.items[suggest.index]);
				return;
			}
			if (event.key === "Escape") {
				this.setState({ suggest: null });
				return;
			}
		}

		if (event.key === "Escape" && this.state.longPrompt) {
			this.setState({ longPrompt: null });
			return;
		}

		if (event.key === "Escape" && this.state.historyOpen) {
			this.setState({ historyOpen: false });
			return;
		}

		if (event.key === "Escape" && this.state.formatterOpen) {
			this.setState({ formatterOpen: false });
			return;
		}

		// Enter sends, Shift+Enter starts a new line (each line is sent as
		// its own message). Not while an IME is composing.
		if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			input.form.requestSubmit();
			return;
		}

		if (event.key === "ArrowUp" || event.key === "ArrowDown") {
			// In a multi-line message, Up/Down move between lines; only the
			// first (Up) or last (Down) line browses history.
			let caret = input.selectionStart;
			let before = input.value.slice(0, caret);
			let after = input.value.slice(caret);
			if ((event.key === "ArrowUp" && before.includes("\n")) || (event.key === "ArrowDown" && after.includes("\n"))) {
				return;
			}
			this.handleHistoryKeyDown(event);
			return;
		}

		if (!this.props.autocomplete || event.key !== "Tab") {
			return;
		}

		if (input.selectionStart !== input.selectionEnd) {
			return;
		}

		event.preventDefault();

		let carretPos = input.selectionStart;
		let text = this.state.text;
		let autocomplete;
		if (this.lastAutocomplete && this.lastAutocomplete.text === text && this.lastAutocomplete.carretPos === carretPos) {
			autocomplete = this.lastAutocomplete;
		} else {
			this.lastAutocomplete = null;

			let wordStart;
			for (wordStart = carretPos - 1; wordStart >= 0; wordStart--) {
				if (text[wordStart] === " ") {
					break;
				}
			}
			wordStart++;

			let wordEnd;
			for (wordEnd = carretPos; wordEnd < text.length; wordEnd++) {
				if (text[wordEnd] === " ") {
					break;
				}
			}

			let word = text.slice(wordStart, wordEnd);
			if (!word) {
				return;
			}

			let replacements = this.props.autocomplete(word);
			if (replacements.length === 0) {
				return;
			}

			autocomplete = {
				text,
				carretPos: input.selectionStart,
				prefix: text.slice(0, wordStart),
				suffix: text.slice(wordEnd),
				replacements,
				replIndex: -1,
			};
		}

		let n = autocomplete.replacements.length;
		if (event.shiftKey) {
			autocomplete.replIndex--;
		} else {
			autocomplete.replIndex++;
		}
		autocomplete.replIndex = (autocomplete.replIndex + n) % n;

		let repl = autocomplete.replacements[autocomplete.replIndex];
		if (!autocomplete.prefix && !autocomplete.suffix) {
			if (repl.startsWith("/")) {
				repl += " ";
			} else {
				repl += ": ";
			}
		}

		autocomplete.text = autocomplete.prefix + repl + autocomplete.suffix;
		autocomplete.carretPos = autocomplete.prefix.length + repl.length;

		input.value = autocomplete.text;
		input.selectionStart = autocomplete.carretPos;
		input.selectionEnd = input.selectionStart;

		this.lastAutocomplete = autocomplete;

		this.setState({ text: autocomplete.text });
	}

	canUploadFiles() {
		let client = this.props.client;
		return client && client.isupport.filehost() && !this.props.readOnly;
	}

	async uploadFile(file, signal) {
		let client = this.props.client;
		let endpoint = client.isupport.filehost();

		let auth;
		if (client.params.saslPlain) {
			let params = client.params.saslPlain;
			auth = "Basic " + btoa(params.username + ":" + params.password);
		} else if (client.params.saslOauthBearer) {
			auth = "Bearer " + client.params.saslOauthBearer.token;
		}

		let headers = {
			"Content-Length": file.size,
			"Content-Disposition": encodeContentDisposition(file.name),
		};
		if (file.type) {
			headers["Content-Type"] = file.type;
		}
		if (auth) {
			headers["Authorization"] = auth;
		}

		let resp = await fetch(endpoint, {
			method: "POST",
			body: file,
			headers,
			credentials: "include",
			signal,
		});

		if (!resp.ok) {
			throw new Error(`HTTP request failed (${resp.status})`);
		}

		let loc = resp.headers.get("Location");
		if (!loc) {
			throw new Error("filehost response missing Location header field");
		}

		return new URL(loc, endpoint);
	}

	async uploadFileList(fileList) {
		if (!this.uploadAbortController) {
			this.uploadAbortController = new AbortController();
		}
		let signal = this.uploadAbortController.signal;
		let { bufferID, draftKey } = this.state;
		this.uploadCount++;
		this.setState({ uploading: true });

		let promises = [];
		for (let file of fileList) {
			promises.push(this.uploadFile(file, signal));
		}

		let urls;
		try {
			urls = await Promise.all(promises);
		} catch (err) {
			if (!signal.aborted) {
				this.props.onError(new Error("Failed to upload files", { cause: err }));
			}
			return;
		} finally {
			this.uploadCount--;
			if (this.uploadCount === 0) {
				this.uploadAbortController = null;
				this.setState({ uploading: false });
			}
		}

		if (this.state.bufferID !== bufferID && bufferID !== null) {
			// The links go to the conversation the files were sent from.
			addToDraft(bufferID, draftKey, urls.join(" "));
			return;
		}

		this.setState((state) => {
			if (state.text) {
				return { text: state.text + " " + urls.join(" ") };
			} else {
				return { text: urls.join(" ") };
			}
		});
	}

	async handleInputPaste(event) {
		if (event.clipboardData.files.length === 0 || !this.canUploadFiles()) {
			return;
		}

		event.preventDefault();
		event.stopImmediatePropagation();

		await this.uploadFileList(event.clipboardData.files);
	}

	isDraggingFiles(event) {
		return Array.from(event.dataTransfer.items).every((item) => item.kind === "file");
	}

	handleDragEnter(event) {
		if (!this.canUploadFiles() || !this.isDraggingFiles(event)) {
			return;
		}
		this.setState({ dragging: true });
	}

	handleDragLeave(event) {
		// ignore spurious dragleave events triggered by moving over child elements
		if (this.base.contains(event.relatedTarget)) {
			return;
		}
		this.setState({ dragging: false });
	}

	handleDragOver(event) {
		if (!this.canUploadFiles() || !this.isDraggingFiles(event)) {
			return;
		}
		event.preventDefault();
	}

	async handleDrop(event) {
		if (event.dataTransfer.files.length === 0 || !this.canUploadFiles()) {
			return;
		}

		event.preventDefault();
		event.stopImmediatePropagation();

		// dragleave does not fire after a drop, so reset manually.
		this.setState({ dragging: false });
		this.textInput.current.focus();
		await this.uploadFileList(event.dataTransfer.files);
	}

	handleUploadClick(event) {
		event.preventDefault();
		this.textInput.current.focus();
		this.fileInput.current.click();
	}

	handleCancelClick(event) {
		event.preventDefault();
		this.uploadAbortController.abort();
	}

	async handleFileInputChange(event) {
		let files = event.target.files;
		if (files.length === 0) {
			return;
		}
		await this.uploadFileList(files);
		event.target.value = "";
	}

	handleWindowKeyDown(event) {
		// If an <input> or <button> is focused, ignore.
		if (document.activeElement && document.activeElement !== document.body) {
			switch (document.activeElement.tagName.toLowerCase()) {
			case "section":
			case "a":
				break;
			default:
				return;
			}
		}

		// If a modifier is pressed, reserve for key bindings.
		if (event.altKey || event.ctrlKey || event.metaKey) {
			return;
		}

		// Ignore events that don't produce a Unicode string. If the key event
		// result in a character being typed by the user, KeyboardEvent.key
		// will contain the typed string. The key string may contain one
		// Unicode non-control character and multiple Unicode combining
		// characters. String.prototype.length cannot be used since it would
		// return the number of Unicode code-points. Instead, the spread
		// operator is used to count the number of non-combining Unicode
		// characters.
		if ([...event.key].length !== 1) {
			return;
		}

		if (this.state.text) {
			return;
		}

		if (this.props.readOnly || (this.props.commandOnly && event.key !== "/")) {
			return;
		}

		event.preventDefault();
		this.setState({ text: event.key }, () => {
			this.focus();
		});
	}

	handleWindowPaste(event) {
		// If an <input> is focused, ignore.
		if (document.activeElement !== document.body && document.activeElement.tagName !== "SECTION") {
			return;
		}

		if (this.props.readOnly) {
			return;
		}

		if (!this.textInput.current) {
			return;
		}

		if (event.clipboardData.files.length > 0) {
			this.handleInputPaste(event);
			return;
		}

		let text = event.clipboardData.getData("text");

		event.preventDefault();
		event.stopImmediatePropagation();

		this.textInput.current.focus();
		this.textInput.current.setRangeText(text, undefined, undefined, "end");
		this.setState({ text: this.textInput.current.value });
	}

	// "nick: " on an empty line, otherwise "nick " at the cursor.
	insertMention(nick) {
		let input = this.textInput.current;
		if (!input) {
			return;
		}
		input.focus();
		if (!input.value.trim()) {
			input.value = "";
			input.setRangeText(nick + ": ", 0, 0, "end");
		} else {
			let start = input.selectionStart ?? input.value.length;
			let end = input.selectionEnd ?? start;
			let before = start > 0 && !/\s/.test(input.value[start - 1]) ? " " : "";
			input.setRangeText(before + nick + " ", start, end, "end");
		}
		this.setState({ text: input.value });
	}

	// Clicking anywhere outside the composer closes the formatter. Clicks in
	// the input keep it open, so text can be selected and then formatted.
	handleDocumentClick(event) {
		if (this.state.formatterOpen && !event.target.closest("#composer")) {
			this.setState({ formatterOpen: false });
		}
		// Not event.target.closest(): picking an emoticon redraws the list, so
		// the clicked button may be gone by now
		if (this.state.emojiOpen && !event.composedPath().some((el) => el.matches?.(".emoji-popup, #composer-emoji"))) {
			this.setState({ emojiOpen: false });
		}
		if (this.state.suggest && !event.target.closest(".composer-suggest")) {
			this.setState({ suggest: null });
		}
		// The click that ends the long press lands on the input: keep open.
		if (this.state.historyOpen && !event.target.closest(".composer-history, #composer textarea")) {
			this.setState({ historyOpen: false });
		}
	}

	componentDidMount() {
		this.handleDocumentClick = this.handleDocumentClick.bind(this);
		document.addEventListener("click", this.handleDocumentClick);
		window.addEventListener("keydown", this.handleWindowKeyDown);
		window.addEventListener("paste", this.handleWindowPaste);
		// The formatting panel shows the style at the caret.
		this.handleSelectionChange = () => {
			if (this.state.formatterOpen && !this.state.sticky.keep && document.activeElement === this.textInput.current) {
				this.forceUpdate();
			}
		};
		document.addEventListener("selectionchange", this.handleSelectionChange);
		window.addEventListener("pagehide", this.saveDraft);
		document.addEventListener("visibilitychange", this.saveDraft);
		this.autoGrow();
	}

	componentWillUnmount() {
		document.removeEventListener("click", this.handleDocumentClick);
		window.removeEventListener("keydown", this.handleWindowKeyDown);
		window.removeEventListener("paste", this.handleWindowPaste);
		document.removeEventListener("selectionchange", this.handleSelectionChange);
		window.removeEventListener("pagehide", this.saveDraft);
		document.removeEventListener("visibilitychange", this.saveDraft);
		this.unmounted = true;
	}

	focus() {
		if (!this.textInput.current) {
			return;
		}
		document.activeElement.blur(); // in case we're read-only
		this.textInput.current.focus();
	}

	render() {
		let classes = [];
		if (this.props.readOnly && !this.state.text) {
			classes.push("read-only");
		}
		if (this.state.uploading) {
			classes.push("uploading");
		}
		if (this.state.dragging) {
			classes.push("dragging");
		}
		let className = classes.join(" ");

		// The kept style, previewed in the input itself (not while empty).
		let inputStyle = "";
		let inputClass = "";
		let sticky = this.state.sticky;
		if (sticky.keep && !isEmpty(sticky.st) && this.state.text) {
			let st = sticky.st;
			let fg = st.fg !== null && st.fg !== undefined ? COLORS[st.fg] : null;
			if (st.r) {
				// Reverse: the text takes the background colour
				fg = st.bg !== null && st.bg !== undefined ? COLORS[st.bg] : null;
			}
			inputClass = ["b", "i", "u", "s", "m"].filter((k) => st[k]).map((k) => "sty-" + k).join(" ");
			// Only the text colour: a text box can't put a background behind
			// just the letters, and a whole coloured box looks wrong. The
			// sample in the panel and the sent line show the background.
			inputStyle = fg ? `color: ${fg};` : "";
		}

		let placeholder = "Type a message";
		if (this.props.commandOnly) {
			placeholder = "Type a command (see /help)";
		}

		let uploadButton = null;
		if (this.canUploadFiles()) {
			uploadButton = html`
				<div id="composer-buttons">
					${this.state.uploading && html`
						<button
							type="button"
							id="composer-spinner"
							title="Cancel upload"
							onClick=${this.handleCancelClick}
						>
							${spinnerIcon}${xIcon}
						</button>
					`}
					<button
						type="button"
						id="composer-upload"
						title="Upload file"
						onClick=${this.handleUploadClick}
					>
						${uploadIcon}
					</button>
				</div>
				<input
					type="file"
					ref=${this.fileInput}
					multiple
					style="display: none"
					onChange=${this.handleFileInputChange}
				/>
			`;
		}

		// WeeChat-style "nick (modes)" in front of the input. Clicking it
		// starts a /nick command.
		let nickLabel = null;
		if (this.props.nick) {
			let modes = this.props.userModes ? html` <span class="composer-modes">(+${this.props.userModes})</span>` : null;
			nickLabel = html`
				<button
					type="button"
					id="composer-nick"
					title="Change nickname"
					onClick=${() => {
						this.setState({ text: "/nick " });
						this.pendingCaret = "/nick ".length;
						this.textInput.current?.focus();
					}}
				><span class="composer-prefix">${this.props.nickPrefix}</span>${this.props.nick}${modes}</button>
			`;
		}

		let formatButton = html`
			<button
				type="button"
				id="composer-format"
				class="${this.state.formatterOpen ? "active" : ""} ${this.state.sticky.keep && !isEmpty(this.state.sticky.st) ? "sticky" : ""}"
				title="Formatting (Ctrl+K for colours)"
				aria-label="Formatting"
				aria-expanded=${this.state.formatterOpen}
				onMouseDown=${(event) => event.preventDefault()}
				onClick=${() => this.setState((s) => ({ formatterOpen: !s.formatterOpen, emojiOpen: false }))}
			><span aria-hidden="true">A</span></button>
		`;

		// Phones have emoji on their keyboard
		let emojiButton = null, emojiPopup = null;
		if (hasFinePointer() && !this.props.readOnly) {
			emojiButton = html`
				<${EmojiButton}
					open=${this.state.emojiOpen}
					onToggle=${() => this.setState((s) => ({ emojiOpen: !s.emojiOpen, formatterOpen: false }))}
				/>
			`;
			if (this.state.emojiOpen) {
				emojiPopup = html`
					<${EmojiPicker}
						onPick=${(emoji, spaced) => this.insertEmoji(emoji, spaced)}
						onFocusInput=${() => this.textInput.current?.focus()}
						onClose=${() => {
							this.setState({ emojiOpen: false });
							this.textInput.current?.focus();
						}}
					/>
				`;
			}
		}

		let formatter = null;
		if (this.state.formatterOpen) {
			formatter = html`
				<${Formatter}
					cur=${this.currentStyle()}
					keep=${this.state.sticky.keep}
					onStyle=${(patch) => this.changeStyle(patch)}
					onReset=${() => this.resetStyle()}
					onKeep=${(keep) => this.toggleKeep(keep)}
					onClose=${() => {
						this.setState({ formatterOpen: false });
						this.textInput.current?.focus();
					}}
				/>
			`;
		}

		// Long messages are split on send (lib/split.js): say so up front.
		let splitInfo = null;
		if (this.props.countMessages && this.state.text && !this.state.text.startsWith("/")) {
			let count = this.props.countMessages(this.state.text).messages;
			if (count > 1) {
				splitInfo = html`<span class="composer-split" title="Too long for one message: it will be sent as ${count} messages">${count} msgs</span>`;
			}
		}

		let suggestions = null;
		if (this.state.suggest) {
			let { items, index } = this.state.suggest;
			suggestions = html`
				<ul class="composer-suggest" role="listbox" aria-label="Nick suggestions">
					${items.map((nick, i) => html`
						<li
							role="option"
							aria-selected=${i === index}
							class=${i === index ? "selected" : ""}
							onMouseDown=${(event) => event.preventDefault()}
							onClick=${() => this.acceptSuggestion(nick)}
						>${nick}</li>
					`)}
				</ul>
			`;
		}

		let historyPopup = null;
		if (this.state.historyOpen) {
			let entries = this.props.buffer ? this.getHistory(this.props.buffer.id) : [];
			entries = entries.slice(-10).reverse();
			historyPopup = html`
				<ul class="composer-suggest composer-history" role="listbox" aria-label="Sent messages">
					${entries.length === 0 ? html`<li class="empty">Nothing sent here yet</li>` : null}
					${entries.map((text) => html`
						<li
							role="option"
							onMouseDown=${(event) => event.preventDefault()}
							onClick=${() => this.pickHistory(text)}
						>${text}</li>
					`)}
				</ul>
			`;
		}

		let longPrompt = null;
		if (this.state.longPrompt) {
			let { messages, lines } = this.state.longPrompt;
			let warning, sendLabel;
			if (messages < lines) {
				// Multiline
				let as = messages === 1 ? "one message" : `${messages} messages`;
				warning = html`This will be sent as ${as} of <strong>${lines}</strong> lines in all. People whose client doesn't support that get them one by one.`;
				sendLabel = "Send";
			} else {
				warning = html`This message will be sent as <strong>${lines}</strong> separate IRC lines.`;
				sendLabel = `Send as ${lines} messages`;
			}
			let uploadButton = null;
			if (this.canUploadFiles()) {
				uploadButton = html`
					<button type="button" onClick=${() => this.uploadTextAndSend()}>Upload as a text file</button>
				`;
			}
			longPrompt = html`
				<div class="composer-prompt" role="alertdialog" aria-label="Long message">
					<div class="composer-prompt-text">${warning}</div>
					<div class="composer-prompt-actions">
						<button type="button" onClick=${() => this.sendText(this.state.text)}>${sendLabel}</button>
						${uploadButton}
						<button type="button" class="secondary" onClick=${() => {
							this.setState({ longPrompt: null });
							this.textInput.current?.focus();
						}}>Keep editing</button>
					</div>
				</div>
			`;
		}

		let typingLine = null;
		let nicks = this.props.typingNicks || [];
		if (nicks.length > 0) {
			let who;
			if (nicks.length === 1) {
				who = html`<strong>${nicks[0]}</strong> is typing…`;
			} else if (nicks.length === 2) {
				who = html`<strong>${nicks[0]}</strong> and <strong>${nicks[1]}</strong> are typing…`;
			} else {
				who = "Several people are typing…";
			}
			typingLine = html`<div class="composer-typing" aria-live="polite">${who}</div>`;
		}

		// Control codes are invisible in the input: preview them.
		let preview = null;
		if (FORMAT_CODES_RE.test(this.state.text)) {
			preview = html`
				<div class="composer-preview" aria-hidden="true">
					${formatMessage(this.state.text, () => {})}
				</div>
			`;
		}

		let replyBar = null;
		if (this.props.reply) {
			let { nick, text } = this.props.reply;
			replyBar = html`
				<div class="composer-reply">
					<span>Replying to <strong>${nick}</strong>: ${text}</span>
					<button type="button" title="Cancel the reply" aria-label="Cancel the reply" onClick=${this.props.onCancelReply}>×</button>
				</div>
			`;
		}

		return html`
			<form
				id="composer"
				class=${className}
				onInput=${this.handleInput}
				onSubmit=${this.handleSubmit}
				onDragEnter=${this.handleDragEnter}
				onDragLeave=${this.handleDragLeave}
				onDragOver=${this.handleDragOver}
				onDrop=${this.handleDrop}
			>
				${replyBar}
				${typingLine}
				${formatter}
				${emojiPopup}
				${suggestions}
				${historyPopup}
				${longPrompt}
				${preview}
				${nickLabel}
				<textarea
					name="text"
					rows="1"
					onPointerDown=${(event) => this.handleInputPointerDown(event)}
					onPointerMove=${(event) => this.handleInputPointerMove(event)}
					onPointerUp=${() => this.cancelLongPress()}
					onPointerCancel=${() => this.cancelLongPress()}
					onContextMenu=${(event) => {
						if (this.state.historyOpen) {
							event.preventDefault();
						}
					}}
					ref=${this.textInput}
					class=${inputClass}
					style=${inputStyle}
					value=${this.state.text}
					autocomplete="off"
					placeholder=${placeholder}
					enterkeyhint="send"
					onKeyDown=${this.handleInputKeyDown}
					onPaste=${this.handleInputPaste}
				></textarea>
				${splitInfo}
				${uploadButton}
				${emojiButton}
				${formatButton}
			</form>
		`;
	}
}
