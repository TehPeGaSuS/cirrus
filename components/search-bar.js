import { html, Component, createRef } from "../lib/index.js";

// Find in the open conversation (Ctrl+F): searches the lines currently
// loaded, newest first. Matches are painted with the CSS Custom Highlight
// API, so the message DOM is never touched; browsers without it still get the
// jump-to-line and the counter.
const HAS_HIGHLIGHTS = typeof CSS !== "undefined" && CSS.highlights && typeof Highlight !== "undefined";

function clearHighlights() {
	if (HAS_HIGHLIGHTS) {
		CSS.highlights.delete("search-hit");
		CSS.highlights.delete("search-current");
	}
}

// Lower case without changing the length, so offsets stay valid ("İ" would
// become two characters).
function fold(s) {
	let lower = s.toLowerCase();
	return lower.length === s.length ? lower : s;
}

// The line's visible text nodes, without timestamps, avatar letters and such.
function visibleTextNodes(line) {
	let nodes = [];
	let walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		let parent = walker.currentNode.parentElement;
		if (!parent.closest(".timestamp, .avatar, .nick-caret") && parent.getClientRects().length > 0) {
			nodes.push(walker.currentNode);
		}
	}
	return nodes;
}

// Ranges of every match of query inside the loaded lines, oldest first. A
// match can span several nodes (a coloured nick in the middle, for instance).
function findRanges(query) {
	let log = document.querySelector("#buffer .logline-list");
	if (!log || !query) {
		return [];
	}
	let needle = fold(query);
	let ranges = [];
	for (let line of log.querySelectorAll(".logline")) {
		if (!fold(line.textContent).includes(needle)) {
			continue;
		}
		let nodes = visibleTextNodes(line);
		let starts = [];
		let text = "";
		for (let node of nodes) {
			starts.push(text.length);
			text += fold(node.data);
		}
		// Node holding the character at offset
		let nodeAt = (offset) => {
			let i = nodes.length - 1;
			while (starts[i] > offset) {
				i--;
			}
			return i;
		};
		let i = text.indexOf(needle);
		while (i >= 0) {
			let last = i + needle.length - 1;
			let from = nodeAt(i), to = nodeAt(last);
			let range = new Range();
			range.setStart(nodes[from], i - starts[from]);
			range.setEnd(nodes[to], last - starts[to] + 1);
			ranges.push(range);
			i = text.indexOf(needle, i + needle.length);
		}
	}
	return ranges;
}

export default class SearchBar extends Component {
	input = createRef();
	state = { query: "", count: 0, index: -1 };
	ranges = [];

	constructor(props) {
		super(props);
		this.handleInput = this.handleInput.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
	}

	componentDidMount() {
		this.focus();
	}

	componentWillUnmount() {
		clearHighlights();
	}

	focus() {
		this.input.current.focus();
		this.input.current.select();
	}

	// step: 0 = jump to the newest match, -1 = older, +1 = newer
	run(query, step) {
		let previous = this.ranges[this.state.index];
		this.ranges = findRanges(query);
		let n = this.ranges.length;
		let index = n - 1;
		if (n > 0 && step !== 0 && previous) {
			// Where the current match is now: lines may have been added
			let at = this.ranges.findIndex((r) => r.startContainer === previous.startContainer && r.startOffset === previous.startOffset);
			if (at >= 0) {
				index = (at + step + n) % n;
			}
		}
		this.paint(index);
		this.setState({ query, count: n, index });
	}

	paint(index) {
		let current = this.ranges[index];
		clearHighlights();
		if (HAS_HIGHLIGHTS) {
			CSS.highlights.set("search-hit", new Highlight(...this.ranges.filter((r) => r !== current)));
			if (current) {
				CSS.highlights.set("search-current", new Highlight(current));
			}
		}
		if (current) {
			current.startContainer.parentElement.closest(".logline").scrollIntoView({ block: "center" });
		}
	}

	handleInput(event) {
		this.run(event.target.value, 0);
	}

	handleKeyDown(event) {
		if (event.key === "Escape") {
			event.preventDefault();
			this.props.onClose();
		} else if (event.key === "Enter") {
			event.preventDefault();
			this.run(this.state.query, event.shiftKey ? 1 : -1);
		}
	}

	render() {
		let { query, count, index } = this.state;
		let status = "";
		if (query) {
			status = count === 0 ? "No matches" : `${index + 1} of ${count}`;
		}
		let historyButton = null;
		if (this.props.onSearchHistory) {
			historyButton = html`
				<button
					type="button"
					class="search-history"
					title="Search everything the bouncer has stored for this conversation"
					onClick=${() => this.props.onSearchHistory(query)}
				>History</button>
			`;
		}
		return html`
			<div class="search-bar" role="search">
				<input
					ref=${this.input}
					type="search"
					placeholder="Find in loaded messages"
					aria-label="Find in loaded messages"
					value=${query}
					onInput=${this.handleInput}
					onKeyDown=${this.handleKeyDown}
				/>
				<span class="search-status" aria-live="polite">${status}</span>
				<button type="button" title="Older match (Enter)" aria-label="Older match" disabled=${count === 0} onClick=${() => this.run(query, -1)}>↑</button>
				<button type="button" title="Newer match (Shift+Enter)" aria-label="Newer match" disabled=${count === 0} onClick=${() => this.run(query, 1)}>↓</button>
				${historyButton}
				<button type="button" title="Close (Esc)" aria-label="Close" onClick=${this.props.onClose}>×</button>
			</div>
		`;
	}
}
