# Configuration file

gamja can be configured using a `config.json` file at the root. Example:

```json
{
	"server": {
		"url": "wss://irc.example.org",
		"autojoin": "#gamja"
	},
	"oauth2": {
		"url": "https://auth.example.org",
		"client_id": "asdf"
	}
}
```

Errors while parsing the configuration file are logged in the
[browser's web console].

## IRC server

The `server` object configures the IRC server.

- `url` (string): WebSocket URL or path to connect to. Defaults to `/socket`.
- `autojoin` (string or array of strings): Channel(s) to automatically join
  after connecting.
- `auth` (string): configure how the password UI is presented to the user. Set
  to `mandatory` to require a password, `optional` to accept one but not
  require it, `disabled` to never ask for a password, `external` to use SASL
  EXTERNAL, `oauth2` to use SASL OAUTHBEARER. Defaults to `optional`.
- `nick` (string): default nickname. If it contains a `*` character, it will be
  replaced with a random string.
- `username` (string): fixed username (ident) for everyone, e.g. `webchat`,
  handy for `*!webchat@host` bans. Defaults to the nickname.
- `realname` (string): fixed real name for everyone, e.g.
  `Cirrus webchat user`. Defaults to the nickname.
- `autoconnect` (boolean): don't display the login UI, immediately connect to
  the server
- `ping` (number): interval in seconds to send PING commands. Set to 0 to
  disable, this is the default. Enabling PINGs can have an impact on client
  power usage and should only be enabled if necessary.

## OAuth 2.0

The `oauth2` object configures OAuth 2.0 authentication.

- `url` (string): OAuth 2.0 server URL. The server must support OAuth 2.0
  Authorization Server Metadata (RFC 8414) or OpenID Connect Discovery.
- `client_id` (string): OAuth 2.0 client ID.
- `client_secret` (string): OAuth 2.0 client secret.
- `scope` (string): OAuth 2.0 scope.

[browser's web console]: https://firefox-source-docs.mozilla.org/devtools-user/web_console/index.html

## User list menu

Clicking a nick in the user list, or right-clicking it there or in a
conversation, opens a menu: Private message, Whois,
Mention, Ignore/Unignore. Channel ops also get Give/Remove op, halfop and
voice, Kick, Ban and Kick + ban (halfops: voice, kick and ban).

Ignore is client-side and stored in the browser: it hides PRIVMSG, NOTICE,
TAGMSG and INVITE from matching users. `/ignore nick` or
`/ignore *!*@host` adds one, `/unignore` removes one, and `/ignore` alone
lists them, as does Settings under "Ignored users". A bare nick means
`nick!*@*`.

- `banMask`: the mask set by Ban, Kick + ban, `/ban`, `/quiet` and `/unban`
  given a nick (KiwiIRC `default_ban_mask` style). `%n` nick, `%i` ident,
  `%h` host, `%a` account (`*` when not logged in), `%%` a literal `%`.
  Default `*!%i@%h`. Examples: `*!*@%h` (any ident on that host),
  `~account:%a` (UnrealIRCd account extban; bans every logged-in user if the target has no account, so only use it for registered users). Passing a full mask to `/ban`
  uses it as is.
- `kickReason`: reason sent with Kick and Kick + ban, and by `/kick` and
  `/kickban` when no reason is typed. Empty (default) sends none.

```json
"banMask": "*!*@%h",
"kickReason": "Bye"
```

## Search and highlights

Ctrl+F (or Search in the header) finds text in the loaded messages of the open
conversation: Enter goes to the older match, Shift+Enter to the newer one. With
a bouncer that supports `soju.im/search` (soju with `message-store db` or `fs`),
History searches everything stored for that conversation, also by sender with
`from:nick`. Clicking a result loads the conversation back to that message, up
to 5000 messages.

Alt+M (or Highlights in the header) lists the messages that mention your nick or
a highlight word, from every conversation, among those loaded so far. A red line
at the top or bottom of the channel list means there's an unread mention further
up or down; click it to go there.

## Avatars

On servers with the IRCv3 metadata extension (`draft/metadata`,
`draft/metadata-2` or `draft/metadata-3`), people's `avatar` picture is shown
in the extended layout, the user list and the whois card, and Settings has a
field to set your own. soju doesn't pass metadata on, so this only works when
connected directly to the IRC server.

```json
"avatars": {
	"allow": ["https://avatars.example.org/"],
	"anyHttps": false,
	"irccloud": false,
	"gravatar": false
}
```

- `allow` (array of strings): URL prefixes whose pictures are always shown.
- `anyHttps` (boolean): the default of the "Show avatars from any website"
  setting. Defaults to `false`: anyone can point their avatar to any website,
  which then sees the IP address of everyone who sees it.

- `irccloud` (boolean): show IRCCloud users' own IRCCloud avatars, found from
  their `uid<number>`/`sid<number>` ident (loaded from IRCCloud's CDN) when
  they have no metadata avatar. **Only turn this on if your network kills
  fake IRCCloud idents**, otherwise anyone can take an IRCCloud user's face by
  setting that ident. Defaults to `false`.
- `gravatar` (boolean): show the Gravatar of an email address found in the
  real name, a habit some clients cater for. Only the address's SHA-256 hash
  is sent, to gravatar.com. Defaults to `false`.

Only `https:` addresses are loaded. Each of these, except `allow`, lets
another website see the IP address of everyone who sees the picture.

## Branding

```json
"branding": {
	"name": "Example IRC",
	"shortName": "Example",
	"network": "Example",
	"logo": "img/logo.svg",
	"logoDark": "img/logo-dark.svg",
	"sidebarLogo": false,
	"favicon": "img/favicon.svg",
	"accent": "#6b8e23",
	"themeColor": "#0f766e",
	"url": "https://example.org",
	"source": "https://github.com/you/cirrus"
}
```

All optional.

- `name`: the page title (instead of "Cirrus IRC client"), also from the first
  moment on later visits, and "<name> runs Cirrus" in Help.
- `network`: the short network name in the connect heading ("Connect to
  Example"; "Connect to IRC" without it; `connect.title` overrides both).
- `logo`: shown on the connect page (`logoDark` when the system is in dark
  mode, `url` makes it a link); `sidebarLogo: true` also shows it at the top of
  the sidebar.
- `favicon`: the browser tab's icon.
- `accent`: colours the Connect button, the radio's slider and the Cloud
  themes' accent.
- `source`: the AGPL source link in Help. Set it when you run changed code.

`make` also writes `name`, `shortName` and `themeColor` into the installed
app's manifest (`dist/manifest.webmanifest`): `name` is the app's name,
`shortName` the name under its icon (`name` when unset) and `themeColor` the
colour of its title bar on phones. After changing them in `dist/config.json`,
run `make manifest` (no rebuild needed). Browsers pick up the new name on
their next manifest check, about once a day in Chrome; an app already
installed may keep the old one until it is reinstalled.

## Public connect form

The optional `connect` object swaps the login screen for a TheLounge-style
guest form: nick, editable channel list, "No authentication" / "Username +
password (SASL PLAIN)", "Remember me", and an optional agreement checkbox.
The server URL is always `server.url`, never shown.

- `title`: the form heading, overriding "Connect to <branding.network>".
- `agreement`: `privacy` and/or `terms` URLs. When set, the user must tick "I
  agree to the Privacy Policy and the Terms of Service" each time.

"Remember me" fills the form in on the next visit (nick, channels, and the
SASL account and password, the password encrypted in the browser); it never
connects by itself, so the agreement is accepted every time.

`server.nick` may contain `?` characters, each replaced by a random digit
(`Guest-????` becomes `Guest-6683`), kept across reloads of the same tab.
`server.autojoin` fills in the channel field.

```json
{
	"server": {
		"url": "wss://irc.example.org/",
		"nick": "Guest-????",
		"autojoin": "#lobby"
	},
	"connect": {
		"title": "Chat on Example",
		"agreement": {
			"privacy": "https://example.org/privacy",
			"terms": "https://example.org/terms"
		}
	}
}
```

## Default settings

```json
"settings": {
	"theme": "cloud-dusk",
	"density": "compact",
	"fontSize": 15
}
```

Defaults for the Settings dialog on this webchat. Users still change them; only
their *differences* from these are saved, so whatever they never touched
follows the config. Keys are those of `settings` in `state.js`.

## Leave confirmation

`"confirmLeave": false` stops the browser's "Leave site?" question on a
refresh or close while connected (on by default).

## Radio

```json
"radio": {
	"volume": 0.5,
	"stations": [{
		"name": "OneFM",
		"source": "https://radio.example.org/live.mp3",
		"nowPlaying": "https://radio.example.org/status-json.xsl",
		"channels": ["#Radio"]
	}]
}
```

A player at the top of the sidebar: play/stop, volume (remembered per
browser), station picker when there are several. `nowPlaying` is optional and
polled every 15 s: Icecast `status-json.xsl` (matched by mount), AzuraCast
`/api/nowplaying/<id>`, Shoutcast v2 `/stats?json=1` (`songtitle`), any JSON with `title` (+ `artist`), or plain text (Shoutcast `/currentsong`). With no title, or none
available, only the station name shows. It must allow CORS from the webchat's origin. `channels` are clickable links that
join/open the channel.

## Nick registration

```json
"register": {
	"email": "required",
	"confirm": true
}
```

For servers without IRCv3 `draft/account-registration`: "Register nickname…"
in the server tab's menu (and "register" in the not-logged-in line) sends
`NICKSERV REGISTER <password> [<email>]`. `email`: `required`, `optional`
(default) or `none`, to match NickServ. `confirm: true` then asks for the
e-mailed code and sends `NICKSERV CONFIRM REGISTER <code>` (Anope 2.1). The
password is saved for the next visit once NickServ logs the user in, if they
chose to be remembered. Leave the block out to turn this off.

## Emoji picker

On computers, the smiley button next to the message box opens an emoji and
emoticon picker ([emoji-picker-element], Apache-2.0). Its code and data are
served by Cirrus itself: `npm run build` puts `emoji-data.json` in `dist/`, and
`npm install` puts it at the root for running without a build. Upload that file
with the rest of the site.

[emoji-picker-element]: https://github.com/nolanlawson/emoji-picker-element
