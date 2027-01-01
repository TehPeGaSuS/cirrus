// Fills the built app manifest (dist/manifest.webmanifest) from
// dist/config.json, so an installed app is named after branding.name.
// Run by `make` after the build, and alone by `make manifest` after editing
// config.json. Without a config.json, the manifest is left as built.
import fs from "node:fs";

const dist = process.argv[2] || "dist";
const manifestPath = `${dist}/manifest.webmanifest`;
const configPath = `${dist}/config.json`;

if (!fs.existsSync(configPath)) {
	console.log(`${configPath} not found: manifest left as built`);
	process.exit(0);
}
if (!fs.existsSync(manifestPath)) {
	console.error(`${manifestPath} not found: run make first`);
	process.exit(1);
}

let config;
try {
	config = JSON.parse(fs.readFileSync(configPath, "utf8"));
} catch (err) {
	console.error(`${configPath} is not valid JSON: ${err.message}`);
	process.exit(1);
}

let branding = config.branding || {};
let manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
let text = (v) => typeof v === "string" && v.trim() !== "";

if (text(branding.name)) {
	manifest.name = branding.name;
}
if (text(branding.shortName)) {
	manifest["short_name"] = branding.shortName;
} else if (text(branding.name)) {
	manifest["short_name"] = branding.name;
}
if (text(branding.themeColor)) {
	manifest["theme_color"] = branding.themeColor;
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, "\t") + "\n");
console.log(`${manifestPath}: ${manifest.name} (${manifest.short_name})`);
