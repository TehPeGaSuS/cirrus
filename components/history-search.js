import { html, Component, createRef } from "../lib/index.js";
import MessageHits from "./message-hits.js";

// "from:nick some words" to { from, text }
function parseQuery(query) {
	let from = null;
	let words = query.split(/\s+/).filter((word) => {
		let match = /^from:(.+)$/i.exec(word);
		if (match) {
			from = match[1];
		}
		return word && !match;
	});
	return { from, text: words.join(" ") };
}

// Searches what the bouncer has stored for a conversation. onSearch(query,
// before) resolves to { messages, next }, newest message first; next is the
// "before" of the following page, or null.
export default class HistorySearch extends Component {
	input = createRef();
	state = { query: "", search: null, hits: [], next: null, loading: false, error: null };
	lastRequest = 0;

	constructor(props) {
		super(props);
		this.state.query = props.query || "";
		this.handleSubmit = this.handleSubmit.bind(this);
	}

	componentDidMount() {
		this.input.current.focus();
		if (this.state.query.trim()) {
			this.search(parseQuery(this.state.query));
		}
	}

	componentWillUnmount() {
		this.lastRequest = -1;
	}

	async search(search, before = null) {
		let request = ++this.lastRequest;
		this.setState((state) => ({ search, hits: before ? state.hits : [], next: null, loading: true, error: null }));
		let update;
		try {
			let { messages, next } = await this.props.onSearch(search, before);
			update = (state) => ({ hits: [...state.hits, ...messages.map((msg) => ({ msg }))], next, loading: false });
		} catch (err) {
			update = { loading: false, error: err.message };
		}
		// Not if another search was started or the window closed meanwhile
		if (request === this.lastRequest) {
			this.setState(update);
		}
	}

	handleSubmit(event) {
		event.preventDefault();
		let search = parseQuery(this.state.query);
		if (search.text || search.from) {
			this.search(search);
		}
	}

	render() {
		let { query, search, hits, next, loading, error } = this.state;
		let note = null;
		if (error) {
			note = html`<p class="error-text">${error}</p>`;
		} else if (loading) {
			note = html`<p>Searching…</p>`;
		} else if (!search) {
			note = html`<p>Type words to find, <code>from:nick</code>, or both, and press Enter.</p>`;
		} else if (hits.length === 0 && !next) {
			note = html`<p>Nothing found.</p>`;
		}
		return html`
			<form class="history-search" onSubmit=${this.handleSubmit}>
				<input
					ref=${this.input}
					type="search"
					placeholder="Words, from:nick"
					aria-label="Search the history"
					value=${query}
					onInput=${(event) => this.setState({ query: event.target.value })}
				/>
				<button>Search</button>
			</form>
			<${MessageHits}
				hits=${hits}
				words=${search ? search.text.split(" ").filter(Boolean) : []}
				onPick=${this.props.onPick}
			/>
			${note}
			${next ? html`
				<button type="button" onClick=${() => this.search(search, next)}>Load more</button>
			` : null}
		`;
	}
}
