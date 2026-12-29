import { html, Component, createRef } from "../lib/index.js";

// The floating menu for right-clicks (and long-presses on touch screens).
// open() takes { x, y, title, items, onSelect }, where items are
// [key, label, danger?] or null for a separator. Keeps its own state, so
// opening it doesn't redraw the whole app.
export default class ContextMenu extends Component {
	ref = createRef();
	state = { menu: null, left: 0, top: 0, ready: false };
	previousFocus = null;

	constructor(props) {
		super(props);
		this.close = this.close.bind(this);
		this.handleResize = this.handleResize.bind(this);
		this.handleKeyDown = this.handleKeyDown.bind(this);
		this.handleBackdrop = this.handleBackdrop.bind(this);
	}

	componentDidMount() {
		document.addEventListener("keydown", this.handleKeyDown);
		window.addEventListener("blur", this.close);
		window.addEventListener("resize", this.handleResize);
	}

	componentWillUnmount() {
		document.removeEventListener("keydown", this.handleKeyDown);
		window.removeEventListener("blur", this.close);
		window.removeEventListener("resize", this.handleResize);
	}

	open(menu) {
		// No separators at the ends or next to each other
		let items = menu.items.filter((item, i, all) => item || (i > 0 && all[i - 1]));
		if (!items[items.length - 1]) {
			items.pop();
		}
		this.previousFocus = document.activeElement;
		this.setState({ menu: { ...menu, items }, ready: false }, () => this.place());
	}

	close() {
		if (!this.state.menu) {
			return;
		}
		if (this.ref.current?.contains(document.activeElement)) {
			this.previousFocus?.focus?.({ preventScroll: true });
		}
		this.previousFocus = null;
		this.setState({ menu: null });
	}

	// Not a reason to close: on phones, taking the focus from the message box
	// hides the keyboard, which resizes the page.
	handleResize() {
		if (this.state.menu) {
			this.place();
		}
	}

	// Keep the whole menu on screen: flip left/up near the edges.
	place() {
		let el = this.ref.current;
		if (!el) {
			return;
		}
		let { width, height } = el.getBoundingClientRect();
		let { x, y } = this.state.menu;
		let left = x + width > window.innerWidth - 4 ? x - width : x;
		let top = Math.min(y, window.innerHeight - height - 4);
		this.setState({ left: Math.max(4, left), top: Math.max(4, top), ready: true }, () => {
			if (!el.contains(document.activeElement)) {
				el.querySelector("button")?.focus({ preventScroll: true });
			}
		});
	}

	handleBackdrop(event) {
		if (event.target === event.currentTarget) {
			event.preventDefault();
			this.close();
		}
	}

	handleKeyDown(event) {
		if (!this.state.menu || event.altKey || event.ctrlKey || event.metaKey) {
			return;
		}
		let buttons = Array.from(this.ref.current.querySelectorAll("button"));
		let i = buttons.indexOf(document.activeElement);
		switch (event.key) {
		case "Escape":
		case "Tab":
			this.close();
			break;
		case "ArrowDown":
			buttons[(i + 1) % buttons.length].focus();
			break;
		case "ArrowUp":
			buttons[(Math.max(i, 0) - 1 + buttons.length) % buttons.length].focus();
			break;
		case "Home":
			buttons[0].focus();
			break;
		case "End":
			buttons[buttons.length - 1].focus();
			break;
		default:
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	}

	render() {
		let { menu, left, top, ready } = this.state;
		if (!menu) {
			return null;
		}
		return html`
			<div class="context-menu-backdrop" onClick=${this.handleBackdrop} onContextMenu=${this.handleBackdrop}>
				<div
					class="context-menu"
					role="menu"
					ref=${this.ref}
					style="left: ${left}px; top: ${top}px; visibility: ${ready ? "visible" : "hidden"};"
				>
					${menu.title ? html`<div class="context-menu-title">${menu.title}</div>` : null}
					${menu.items.map((item, i) => item ? html`
						<button
							type="button"
							role="menuitem"
							key=${item[0]}
							class=${item[2] ? "danger" : ""}
							onClick=${() => {
								this.close();
								menu.onSelect(item[0]);
							}}
						>${item[1]}</button>
					` : html`<hr key=${"sep" + i}/>`)}
				</div>
			</div>
		`;
	}
}
