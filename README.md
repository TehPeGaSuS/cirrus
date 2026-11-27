# [Cirrus]

An IRCCloud-style IRC web client, built for [soju]. Cirrus is a fork of
[upstream gamja].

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

Optionally, [Parcel] can be used to build a minified version of gamja.

    npm install --include=dev
    npm run build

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
