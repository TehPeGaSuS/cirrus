.PHONY: all build manifest

# Clean install of the locked dependencies, then the production build in
# dist/, with the app manifest named after dist/config.json's branding.
all build:
	npm ci --include=dev --no-audit --no-fund && npm run build
	node scripts/brand-manifest.js dist

# After editing dist/config.json: the installed app's name and colour only.
manifest:
	node scripts/brand-manifest.js dist
