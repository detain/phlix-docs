---
title: Plugin manifest (plugin.json)
description: Every field of a plugin's plugin.json and how the loader, admin UI, and signature verifier read them
---

# Plugin manifest (`plugin.json`)

## TL;DR

Every Phlix plugin ships a `plugin.json` at the root of its package.
This file is the source of truth for the plugin loader, the admin UI,
and the signature verifier. It defines:

- **The schema** —
  [`schemas/manifest.schema.json` in `detain/phlix-shared`](https://github.com/detain/phlix-shared/blob/master/schemas/manifest.schema.json)
  (JSON Schema draft 2020-12). IDEs and CI lint manifests against this
  file. The runtime validator (`Phlix\Plugins\Manifest\ManifestSchema`)
  loads it from `vendor/detain/phlix-shared/schemas/manifest.schema.json`
  on installs of `phlix-shared` ≥ 0.6.0.
- **The parser** — `Phlix\Shared\Plugin\Manifest`, an immutable PHP
  value object (shipped in the `detain/phlix-shared` Composer package).
  Parses `plugin.json` into typed properties. The validator
  (`Phlix\Plugins\Manifest\ManifestSchema`) stays in `phlix-server` and
  emits `Phlix\Shared\Plugin\ManifestValidationError` instances. The
  legacy `Phlix\Plugins\Manifest` and `Phlix\Plugins\ManifestValidationError`
  FQCNs still resolve on current `phlix-server` releases as deprecated
  compatibility aliases (deprecated since server 0.11.0 — `Manifest` via
  a thin wrapper class, `ManifestValidationError` via the autoloaded
  `Phlix\Plugins\AliasCompatShim`). The removal once announced for a
  `0.12.0` release never shipped — the server version line went from 0.11
  straight to 1.0 — so no removal release is currently committed; new
  code should use the `Phlix\Shared\Plugin\…` FQCNs directly.

> **Scope reminder.** This page covers the manifest spec and the parser
> only. The loader, sandbox, signature verification, and
> event-alias→FQCN resolution are documented in the
> [plugin developer guide](developer-guide.md).

## Canonical example

```json
{
    "name": "phlix-plugin-lastfm",
    "version": "1.0.0",
    "phlix_min_server_version": "0.10.0",
    "type": "scrobbler",
    "entry": "Phlix\\Plugins\\Lastfm\\Plugin",
    "events": ["phlix.playback.started", "phlix.playback.stopped"],
    "settings": {
        "api_key": { "type": "string", "required": true, "secret": true },
        "api_secret": { "type": "string", "required": true, "secret": true }
    },
    "signature": "sha256:..."
}
```

This example mirrors the JSON Schema
(`schemas/manifest.schema.json` in
[`detain/phlix-shared`](https://github.com/detain/phlix-shared)) and the
`Phlix\Shared\Plugin\ManifestType` enum. The two `valid-*.json` fixtures under
`tests/Fixtures/Plugins/` are minimal, working manifests you can copy
to bootstrap a new plugin.

## Field reference

### Required

| Field | Type | Constraints |
| --- | --- | --- |
| `name` | string | Kebab-case. Must start with `phlix-plugin-`. Max 64 chars. Single hyphens only (no leading/trailing/doubled). Regex `^phlix-plugin-[a-z0-9]+(-[a-z0-9]+)*$`. |
| `version` | string | Plugin semver (optional prerelease and/or build metadata). Regex `^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$`. |
| `phlix_min_server_version` | string | Minimum supported Phlix server semver. Same regex. |
| `type` | string | One of the eleven values below. |
| `entry` | string | Fully-qualified entry class name. Regex `^[A-Z][A-Za-z0-9_]*(?:\\[A-Z][A-Za-z0-9_]*)+$`. |

### Plugin types (`type` enum)

Mirrors `Phlix\Shared\Plugin\ManifestType` (from `detain/phlix-shared`):

| Value | Purpose |
| --- | --- |
| `metadata-provider` | Pulls media metadata (e.g. an alternative TMDb). |
| `subtitle-provider` | Downloads or generates subtitles. |
| `auth-provider` | Authenticates users (OIDC, LDAP, SSO, …). |
| `library-type` | Adds a brand-new library kind. |
| `notifier` | Sends notifications (push, email, chat). |
| `scrobbler` | Reports playback to an external service. |
| `tuner` | Live-TV tuner backend. |
| `transcoder-hook` | Adjusts the transcoder pipeline. |
| `ui-theme` | Restyles the web portal. |
| `arr-integration` | Integrates with *arr stack (Sonarr, Radarr). |
| `analytics-sink` | Exports analytics to external systems. |

### Optional

#### `events`

An array of **manifest aliases**. Each alias is a dotted string of the
form `phlix.<area>.<verb>(.<sub>)*` (regex
`^phlix\.[a-z]+(?:\.[a-z_]+)+$`; segments after `<area>` may contain
underscores, e.g. `phlix.user.logged_in`). The canonical alias list lives in
[`docs/dev/event-reference.md`](../dev/event-reference.md). The plugin
loader resolves these aliases to event FQCNs at install time.

#### `settings`

A keyed object describing the settings the plugin exposes to operators
via the admin UI. Each value is an object:

| Key | Type | Notes |
| --- | --- | --- |
| `type` | string | One of `string`, `int`, `bool`, `float`, `array`. Required. |
| `required` | boolean | Whether the operator must set a value. Default `false`. |
| `secret` | boolean | Masks the value in admin-UI rendering and admin API responses (`SettingsMasker`). The stored value is **plaintext** in `plugins.settings_json` — at-rest encryption has not shipped; treat read access to that column as disclosure of the secret. Default `false`. |
| `default` | any | Default value when the operator leaves the field blank. |

#### `signature`

Either `null` (unsigned plugin) or a string matching
`^sha256:[0-9a-f]{64}$`. The schema validates the format; verification
at install time is implemented by `Phlix\Plugins\Signature\SignatureVerifier`
(see [Trusted plugin signature allowlist](trusted-plugin-list.md) —
note that with the digest embedded in the hashed file, signed
installs cannot currently pass the content check, so `"signature":
null` is the supported value).

## Parsing and validating in PHP

```php
use Phlix\Plugins\Manifest\ManifestSchema;
use Phlix\Shared\Plugin\Manifest;
use Phlix\Shared\Plugin\ManifestType;
use RuntimeException;

try {
    $manifest = Manifest::fromJson(file_get_contents('plugin.json'));
} catch (RuntimeException $e) {
    // Hard parse failure — the file isn't even valid JSON.
    throw $e;
}

$errors = (new ManifestSchema())->validate($manifest);
if ($errors !== []) {
    foreach ($errors as $error) {
        printf("[%s] %s — %s\n", $error->code, $error->field, $error->message);
    }
    return;
}

assert($manifest->manifestType() instanceof ManifestType);
```

### Error codes returned by `validate()`

The `code` field on `ManifestValidationError` mirrors the JSON Schema
constraint that failed (`required`, `pattern`, `enum`, `type`,
`additionalProperties`, …), plus a Phlix-specific `unknown_field` code
for top-level keys that the schema does not allow.

## Authoring checklist

1. Copy `tests/Fixtures/Plugins/valid-lastfm.json` (scrobbler) or
   `valid-oidc.json` (auth provider) into your plugin's root.
2. Replace `name`, `entry`, `events`, and `settings` to match your
   plugin.
3. Lint your `plugin.json` against the schema (optional — the loader
   will validate again at install time):
   ```bash
   # If you have phlix-shared checked out next to phlix-server:
   npx ajv-cli validate -s ../phlix-shared/schemas/manifest.schema.json -d plugin.json
   # …or from a phlix-server install:
   npx ajv-cli validate -s vendor/detain/phlix-shared/schemas/manifest.schema.json -d plugin.json
   ```
4. Commit the manifest alongside your PHP entry class. The server's
   `PluginLoader` handles install staging, signature checking,
   composer install, activation, and event dispatch — enabling the
   plugin from the admin UI (or `plugin:enable`) is all that remains.

## See Also

- [`docs/plugins/developer-guide.md`](developer-guide.md) — top-level
  plugin authoring guide.
- [`docs/dev/event-reference.md`](../dev/event-reference.md) — canonical
  alias → FQCN table for `events`.
- [`Phlix\Shared\Plugin\ManifestType`](https://github.com/detain/phlix-shared/blob/master/src/Plugin/ManifestType.php)
  — the canonical `type` enum the table above mirrors.
