<img src="icons/logo.svg" alt="" width="96" height="96">

# [Cirrus]

An IRCCloud-style IRC web client, built for [soju]. Cirrus is a fork of
[upstream gamja].

> [!IMPORTANT]
> **Cirrus is developed with AI assistance** (Claude). Every change is reviewed and tested by a human on real networks and soju instances before it is released, but if that is a deal-breaker for you, gamja itself is the better choice.
>
> **Cirrus is not affiliated with or endorsed by the gamja or soju developers, nor by IRCCloud.** Please do not ask for Cirrus support in their channels or issue trackers. Report Cirrus problems here.
>
> A special thanks to [@ryanwohara](https://github.com/ryanwohara) for the tool(s) that made this possible!

## Usage

Requires an IRC WebSocket server.

First install dependencies:

    npm install --omit=dev

Then [configure an HTTP server] to serve the gamja files.

### Development server

If you don't have an IRC WebSocket server at hand, gamja's development server
can be used. For instance, to run gamja on Libera Chat:

    npm install --include=dev
    npm start -- irc.libera.chat

See `npm start -- -h` for a list of options.

### Production build

Optionally, [Parcel] can be used to build a minified version of gamja, in
`dist/`:

    make        # = npm ci --no-audit --no-fund && npm run build

Run it again after each `git pull`, then reload the page with Ctrl+Shift+R.
With a `branding` section in `dist/config.json`, `make` also names the
installed app after it; `make manifest` does only that, after editing the
config.

## Configuration

Cirrus can be configured via a [configuration file] and via [URL parameters].

## Contributing

This is a fork of [upstream gamja]. Send patches or report bugs on
[GitHub], not upstream.

## License

AGPLv3, see LICENSE.

Copyright (C) 2020 The gamja Contributors
Copyright (C) 2026 The Cirrus Contributors

The Cloud theme's dark palettes (Ash, Dusk, Emerald, Orchid, Rust, Sand,
Tropic) are derived from IRCCloud Android's `generate-theme.py`,
Copyright (c) 2015 IRCCloud, Ltd., licensed under the Apache License 2.0.

[Cirrus]: https://github.com/TehPeGaSuS/cirrus
[soju]: https://soju.im
[upstream gamja]: https://codeberg.org/emersion/gamja
[GitHub]: https://github.com/TehPeGaSuS/cirrus
[Issue tracker]: https://github.com/TehPeGaSuS/cirrus/issues
[Parcel]: https://parceljs.org
[configure an HTTP server]: doc/setup.md
[configuration file]: doc/config-file.md
[URL parameters]: doc/url-params.md
