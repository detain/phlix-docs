---
title: Phlix Plugin Catalog
description: The officially maintained and community-contributed plugins, and how the catalog is sourced and validated
---

# Phlix Plugin Catalog

> **Status:** This document lists officially maintained and community-
> contributed plugins for the Phlix Media Server. Plugin installation
> is documented in [install-from-catalog.md](./install-from-catalog.md)
> and [install-from-url.md](./install-from-url.md).

## How the catalog works

The admin **Plugins** section browses a **catalog** of installable plugins
rather than only accepting a single repo URL. A catalog is a `plugins.json`
document hosted in a git repo. The **default catalog** is
[`detain/phlix-plugins`](https://github.com/detain/phlix-plugins) and ships
configured out of the box; operators can add more catalog URLs from the UI.

### The `plugins.json` format

A catalog document looks like this:

```json
{
  "schemaVersion": 2,
  "name": "Phlix Official Plugins",
  "plugins": [
    {
      "name": "phlix-plugin-anidb",
      "title": "AniDB",
      "type": "metadata-provider",
      "repo": "https://github.com/detain/phlix-plugin-anidb",
      "ref": "a32813d1ee159c9ca2254eaa4a7a02eff4deba0d",
      "artifactSha256": "3741d0762cb7fa3f55fba7972beb179f25db504f790a0708c763a87cf5b4df1d",
      "version": "0.4.1",
      "minServerVersion": "1.2.0",
      "summary": "Anime metadata from AniDB.",
      "description": "AniDB metadata provider — anime titles, descriptions, episodes and ratings via the AniDB UDP API and daily title dump.",
      "verified": true,
      "deprecated": false,
      "yanked": false,
      "author": "detain",
      "tags": ["anime", "metadata"]
    }
  ]
}
```

Under `schemaVersion` 2 the official schema
([`plugins.schema.json`](https://github.com/detain/phlix-plugins/blob/master/plugins.schema.json),
CI-enforced in the `phlix-plugins` repo) requires **eight keys per entry** —
`name`, `title`, `type`, `repo`, `ref`, `artifactSha256`, `version` and
`minServerVersion` — and rejects unknown keys. `ref` pins the exact 40-hex
commit and `artifactSha256` pins the 64-hex SHA-256 of the archive downloaded
from it; `version` is a semver string (the catalog also carries a twin entry
per plugin with `version` set to the literal `"dev"`, always HEAD-pinned and
never `verified`). Optional keys are `summary`, `description`,
`maxServerVersion`, `verified`, `deprecated`, `yanked`,
`deprecationMessage`, `author` and `tags`.

The server's own catalog reader is deliberately lenient: a hand-edited
private catalog with only `name` and `repo` still **renders** in the admin UI
(`title` falls back to `name`), but an entry without both the `ref` and
`artifactSha256` pin is **refused at install** by default — supply-chain
default-deny. Set `PHLIX_PLUGINS_ALLOW_UNVERIFIED=1` only if you knowingly
want to install unpinned entries. `repo` is the git repository URL the plugin
installs from (it is handed verbatim to the existing
[install-from-URL](./install-from-url.md) flow).

### Browsing from the admin UI

The server fetches every configured catalog **server-side** (not from the
browser) — both to dodge GitHub-raw CORS restrictions and to keep a single,
auditable egress path. The admin Plugins section then renders each catalog's
plugins as cards. Each card is annotated with its local **install state**
(installed / not installed, and enabled / disabled), so you can install,
uninstall, or configure straight from the catalog view.

A plugin you installed from a bare URL that is **not listed in any catalog**
still appears, grouped under an **"Other installed plugins"** section.

### Adding another catalog

You can point the section at additional catalogs (e.g. a private or
community-maintained list) by adding their URL in the admin UI. The URL must be
an `http://` or `https://` URL. The **default `detain/phlix-plugins` source
cannot be removed**; operator-added sources are persisted as a
`plugins.catalog.sources` override in `server_settings`. The default itself is
set in the server's `config/plugins.php` under `catalog.default_source` and can
be overridden per install.

The wire contract for the catalog browser (the `GET /plugins/catalog` and
`POST`/`DELETE /plugins/catalog/sources` admin endpoints) is documented in the
[Admin Plugins API](../reference/api/admin-plugins.yaml).

### Release channel (`stable` / `dev`)

The **official** catalog (`detain/phlix-plugins`) is served from a
**release channel**, so operators can choose between a safe pinned release and
the newest unreleased entries. Set it from the admin **Plugins** page or with
the `plugins.catalog.channel` setting:

| Channel | Resolves the official catalog to | For |
|---------|----------------------------------|-----|
| **`stable`** _(default)_ | the audited **pinned release tag** (`CatalogSourceResolver::OFFICIAL_PINNED_REF`) | everyone — the recommended channel |
| **`dev`** | the catalog repo's **moving `master` branch** | **opt-in / advanced** — surfaces the newest, unreleased catalog entries |

`dev` is flagged **opt-in / advanced** in the admin UI (a warning badge plus a
server-authored description). It changes which entries are **discovered** on the
official catalog, and it changes **which document those entries are read from** —
read the note below before enabling it. Operator-added catalogs are unaffected by
the channel; they always resolve at `HEAD`. Anything other than a literal `dev`
(including an empty or unknown value) fails **safe to `stable`**.

**Precedence — env > setting > default.** The ref actually used for the official
catalog is chosen in this order:

1. `PHLIX_PLUGINS_CATALOG_REF` — the environment override, **highest precedence**
   (pin a specific tag/commit; see [env vars](../reference/env-vars#plugins));
2. `plugins.catalog.channel` — `dev` → `master`, `stable` → the pinned tag;
3. `OFFICIAL_PINNED_REF` — the built-in default when neither of the above is set.

**The verification path is the same on both channels — but the trust anchor is
not.** Switching to `dev` does not switch a check off. An install is still gated
by the catalog entry's per-entry pin — its `ref` **and** `artifactSha256` — on
either channel, and a remote entry that carries no pinned digest is refused by
default.

What changes is **who asserts that pin**. Both `ref` and `artifactSha256` are
self-asserted *by the catalog document itself*, so the digest check proves only
that the downloaded artifact matches what that document claimed — never that the
document was audited. On `stable` the document is an audited, pinned release tag.
On `dev` it is whatever the catalog repository's `master` branch says right now,
so anyone able to push `master` can name their own commit **and** the digest that
matches it, and the install will verify normally.

So read `dev` as *"I continuously trust the catalog repository's `master`
branch"* — not as *"this is checked the same way `stable` is"*. The integrity
check survives the channel switch; the thing it anchors to does not.

::: warning Two ways an un-pinned install is still allowed
The default-deny on un-pinned artifacts has two documented exemptions, on both
channels: `file://` (and scheme-less) sources are treated as operator-local bytes
rather than a supply-chain artifact, and setting `PHLIX_PLUGINS_ALLOW_UNVERIFIED`
opts back into installing un-pinned remote sources with only a warning logged.
:::

See [Trusted Plugin List](./trusted-plugin-list.md) for the signature trust
model, which is a separate control. Choosing "always latest" via the GitHub
Releases API is a deferred follow-up, not part of this channel setting.

The read/write wire contract (`GET`/`PUT /api/v1/admin/plugins/catalog/channel`,
returning `{ channel, options: [{ value, label, description, advanced }] }`) is
documented in the [Admin Plugins API](../reference/api/admin-plugins.yaml).

## Official Plugins (Maintained by Phlix)

All **20** first-party plugins published in the default
[`detain/phlix-plugins`](https://github.com/detain/phlix-plugins) catalog are
listed below, grouped by plugin type; each installs from its own repository.
The list is hand-derived from the catalog's `plugins.json` registry, and the
versions shown are the **`stable`-channel** pins.

### Metadata providers

| Plugin | Title | Version | Summary |
|--------|-------|---------|---------|
| `phlix-plugin-anidb` | AniDB | 0.4.1 | Anime metadata from AniDB. |
| `phlix-plugin-anilist` | AniList | 0.4.0 | Anime metadata and watchlist sync from AniList. |
| `phlix-plugin-example` | Example | 0.1.2 | Reference metadata-provider plugin — the smallest working example. |
| `phlix-plugin-musicbrainz` | MusicBrainz | 0.4.0 | Music metadata from MusicBrainz. |
| `phlix-plugin-myanimelist` | MyAnimeList | 0.3.0 | Anime & manga metadata from MyAnimeList. |
| `phlix-plugin-omdb` | OMDb | 0.3.0 | IMDb/RT/Metascore ratings via OMDb API. |

### Subtitle providers

| Plugin | Title | Version | Summary |
|--------|-------|---------|---------|
| `phlix-plugin-opensubtitles` | OpenSubtitles | 0.6.0 | Download subtitles from OpenSubtitles. |

### Scrobblers

| Plugin | Title | Version | Summary |
|--------|-------|---------|---------|
| `phlix-plugin-lastfm` | Last.fm | 1.2.0 | Scrobble music playback to Last.fm. |
| `phlix-plugin-trakt` | Trakt | 1.5.0 | Scrobble playback to Trakt.tv. |

### UI themes

| Plugin | Title | Version | Summary |
|--------|-------|---------|---------|
| `phlix-plugin-arctic-jade-theme` | Arctic Jade Theme | 1.0.0 | Crystalline teal theme on deep ocean-dark surfaces. |
| `phlix-plugin-emerald-abyss-theme` | Emerald Abyss Theme | 1.0.0 | Deep oceanic theme with teal accents. |
| `phlix-plugin-jade-theme` | Jade Theme | 1.0.0 | Deep emerald theme with luminous jade accents. |
| `phlix-plugin-mystic-jade-theme` | Mystic Jade Theme | 1.0.0 | Near-black cool-green theme with bright teal accents. |
| `phlix-plugin-obsidian-flame-theme` | Obsidian Flame Theme | 1.0.0 | Ember orange accents over deep obsidian backgrounds. |
| `phlix-plugin-phantom-mint-theme` | Phantom Mint Theme | 1.0.0 | Deep-sea mint theme on the midnight base. |
| `phlix-plugin-phantom-violet-theme` | Phantom Violet Theme | 1.0.1 | Violet accents over deep purple surfaces with ambient glow. |
| `phlix-plugin-sample-theme` | Sample Theme | 1.0.0 | Two example UI themes — the reference ui-theme plugin. |
| `phlix-plugin-spectral-dusk-theme` | Spectral Dusk Theme | 1.0.0 | Bioluminescent teal-cyan theme with deep purple undertones. |
| `phlix-plugin-void-bloom-theme` | Void Bloom Theme | 1.0.0 | Coral accents with film grain and glass surfaces. |
| `phlix-plugin-volcanic-ember-theme` | Volcanic Ember Theme | 1.0.0 | Ember orange over deep volcanic blacks. |

::: info Dev-channel twins
Every plugin above also carries a second entry in `plugins.json` with
`version` set to the literal `"dev"` — always HEAD-pinned and never
`verified`. Those twins are surfaced only when the official catalog is read
from the `dev` release channel; see
[Release channel](#release-channel-stable-dev) above.
:::

The most-used catalog plugins, plus the bundled OIDC auth provider, get more
detail below.

### phlix-plugin-anidb

**Type:** `metadata-provider` | **Repository:** `detain/phlix-plugin-anidb`

Anime metadata provider sourcing titles, descriptions, and topics/tags from
**AniDB**. Listed as a catalog plugin in `detain/phlix-plugins`.

### phlix-plugin-myanimelist

**Type:** `metadata-provider` | **Repository:** `detain/phlix-plugin-myanimelist`

Anime metadata provider sourcing descriptions and topics from **MyAnimeList**.
Listed as a catalog plugin in `detain/phlix-plugins`.

### phlix-plugin-trakt

**Type:** `scrobbler` | **Repository:** `detain/phlix-plugin-trakt`

Trakt scrobbler / sync integration. Previously bundled into the server, Trakt
is now maintained in its **own repository** and is published as a catalog
plugin in `detain/phlix-plugins`.

### phlix-plugin-lastfm

**Type:** `scrobbler` | **Repository:** `detain/phlix-plugin-lastfm`

Last.fm scrobbler: marks Now Playing on playback start and submits the
scrobble on stop. Like Trakt it is not bundled with the server; it is
published as a catalog plugin in `detain/phlix-plugins`. See the
[Last.fm guide](../integrations/lastfm.md).

### phlix-plugin-oidc

**Type:** `auth-provider` | **Version:** 1.0.0

OpenID Connect / OAuth2 authentication provider plugin. Adds SSO login
via any OIDC-compliant identity provider (Keycloak, Authelia, Authentik,
Google Workspace, GitHub OAuth).

**Not a catalog plugin:** OIDC ships **bundled with phlix-server** — the
code and its manifest live in the server repo at `src/Plugins/Oidc/`, and
it is never published as a standalone `detain/phlix-plugin-oidc` repository
or listed in the official `phlix-plugins` catalog. It is enabled (and its
login routes always registered) by the server itself, not installed from a
catalog.

**Features:**
- Authorization Code flow with PKCE support
- RS256/RS384/RS512 signature validation
- Discovery document caching (24h)
- Automatic user provisioning on first login
- Account linking for existing users
- Admin UI for provider configuration

**Manifest fields:**
```json
{
  "name": "phlix-plugin-oidc",
  "version": "1.0.0",
  "phlix_min_server_version": "0.11.0",
  "type": "auth-provider",
  "entry": "Phlix\\Plugins\\Oidc\\Plugin",
  "settings": {
    "provider_url": { "type": "string", "required": true, "secret": false },
    "client_id": { "type": "string", "required": true, "secret": false },
    "client_secret": { "type": "string", "required": true, "secret": true },
    "scopes": { "type": "string", "required": false, "default": "openid profile email" },
    "redirect_uri": { "type": "string", "required": false, "secret": false }
  }
}
```

**Configuration:**
1. The plugin is bundled with the server — there is nothing to install from a
   catalog. Navigate to **Admin → Auth Providers → OIDC**
2. Enter your OIDC provider's base URL, client ID, and client secret
3. Register your callback URL `https://your-phlix-server/auth/oidc/callback`
   as an allowed redirect URI in your OIDC provider. The server resolves the
   callback it sends in this order: the absolute `redirect_uri` plugin
   setting if you filled one in; otherwise it derives
   `<scheme>://<Host>/auth/oidc/callback` from the request only when the
   request `Host` matches the server's configured `PHLIX_DOMAIN`. With
   neither a `redirect_uri` setting nor a matching `PHLIX_DOMAIN`, the login
   start fails closed with `503 callback_url_not_configured`
4. Save settings and enable the provider

**Supported providers:**
- Keycloak (any version with OIDC support)
- Authelia
- Authentik
- Google Workspace / Gmail OAuth
- GitHub OAuth (limited — not a true OIDC provider)
- Any OIDC-compliant IdP

## Community Plugins

Community plugins are not officially supported by Phlix. Use at
your own risk.

| Plugin | Type | Description |
|--------|------|-------------|
| _(none yet)_ | | |

## Plugin Types

The valid `type` values are the eleven cases of the
`Phlix\Shared\Plugin\ManifestType` enum, documented with their meanings in
[manifest.md](./manifest.md#plugin-types-type-enum) — that table is the
single source of truth for plugin types, so it is not duplicated here.

## Plugin Manifest Reference

Full `plugin.json` schema is documented in [manifest.md](./manifest.md).

## Security

All plugins run with the same privileges as the Phlix server process.
Only install plugins from trusted sources. Review the plugin's code
before installing, especially if it requires network access or handles
sensitive data.

Signing is **optional and off by default**: `PHLIX_PLUGINS_REQUIRE_SIGNATURE`
defaults to `0`, so an unsigned catalog plugin installs with a warning on the
`plugins` log channel. Set it to `1` to refuse unsigned installs. What the
catalog gates on by default is the per-entry **artifact pin** (`ref` +
`artifactSha256`), not a signature — see the un-pinned exemptions above.
See [trusted-plugin-list.md](./trusted-plugin-list.md) for the signature trust
model and how to add trusted keys.
