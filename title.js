// Runs before anything else: the page title from the last visit's
// branding.name (config.json), so it doesn't flash the one in index.html
// while the app and config load. Not inline: the CSP forbids inline scripts.
try {
	let title = localStorage.getItem("cirrus_title");
	if (title) {
		document.title = title;
	}
} catch {
	// Storage blocked: keep the title in index.html
}
