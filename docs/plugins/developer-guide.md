---
title: Phlix plugin developer guide
description: Authoring a plugin end-to-end — types, manifest, lifecycle, events, packaging, signing, publishing
---

# Phlix plugin developer guide

This is the end-to-end guide for authoring a Phlix plugin. Read it
top-to-bottom once and you'll have everything you need to ship a
working plugin: pick a type, declare the manifest, implement the
lifecycle contract, subscribe to events, package, sign (optional),
publish, and install through the admin UI.

The plugin system — loader, manifest validation, lifecycle, settings,
event dispatch, the install pipeline, admin UI, and reference plugins
— is shipped and in live use, and this guide documents that shipped
surface against the current code. Two areas are deliberately **not**
fully live: host-side integration exists for most plugin types but
not all of them (§2 — the loader instantiates every type, and the
metadata, subtitle, theme, auth, and PSR-14 event paths are wired,
while the library-type, tuner, transcoder-hook and *arr integration
points are still to come), and the signature content check cannot
pass with today's
embedded-digest layout, so real installs ship `"signature": null`
(§9). Everything that anticipates later work is flagged in place.

## Table of Contents

1. [Overview](#_1-overview)
2. [Plugin types](#_2-plugin-types)
3. [Manifest reference](#_3-manifest-reference)
4. [Lifecycle reference](#_4-lifecycle-reference)
5. [Event subscription](#_5-event-subscription)
6. [Settings](#_6-settings)
7. [Walkthrough: the example plugin](#_7-walkthrough-the-example-plugin)
8. [Packaging your plugin](#_8-packaging-your-plugin)
9. [Signing](#_9-signing)
10. [Testing your plugin locally](#_10-testing-your-plugin-locally)
11. [Publishing](#_11-publishing)
12. [Reference](#_12-reference)
13. [Auth Provider Plugins](#_13-auth-provider-plugins)
14. [Scrobbler Plugin Type](#_14-scrobbler-plugin-type)

---

## 1. Overview

A **plugin** is an independently-deployed PHP package that the Phlix
server discovers, validates, autoloads, and wires into its PSR-11
container and PSR-14 dispatcher at runtime. Plugins are the supported
extension point for everything that's not core to the media server
itself — scrobblers, alternative metadata providers, auth backends,
analytics sinks, custom transcoder hooks, and so on.

Concretely, every plugin ships:

- A `plugin.json` manifest describing the plugin's identity, version
  bounds, type, entry class, settings, and subscribed events.
- A `composer.json` declaring its autoload map and its runtime
  dependencies. The loader runs `composer install --no-dev` into a
  per-plugin `vendor/` directory so plugins don't pollute the host's
  dependency tree.
- One PHP entry class implementing
  `Phlix\Shared\Plugin\LifecycleInterface` (the legacy
  `Phlix\Plugins\Contract\LifecycleInterface` FQCN still works as a
  deprecated bridge — deprecated since 0.11.0, slated for removal).
  The loader instantiates
  it through the host container, calls `onEnable()` on enable, and
  unsubscribes its listeners + calls `onDisable()` on disable.

The plugin system is designed so that a **single GitHub repository**
is the entire deliverable: an admin pastes a URL into the admin UI,
the server downloads, validates, installs, and the plugin lights up on
the next enable click. No restart, no FTP, no manual file copying.

### Who plugins are for

- **Phlix operators** running their own server who want to integrate
  with a third-party service (Trakt, Last.fm, Sonarr, Discord, Slack,
  …) without forking the core.
- **Service authors** who want to make their backend Phlix-aware
  without convincing core to take a hard dependency on it.
- **UI / theme authors** who want to restyle the web portal.
- **Storage and library experiments** that don't belong in the
  default scanner pipeline yet.

If you find yourself wanting to add a `case Trakt:` to an enum in
`src/`, that's a plugin instead.

---

## 2. Plugin types

The `type` field in `plugin.json` is an enum of eleven values. Each
type maps to a category of integration; the table below cross-walks
each type with its typical PSR-14 event subscriptions and current
implementation status.

> **Implementation status today:** the loader instantiates and
> dispatches PSR-14 events to plugins of every type uniformly, and
> beyond events the host consults typed plugin sources directly: an
> enabled entry implementing `Phlix\Shared\Metadata\MetadataSourceInterface`
> is registered into the metadata `SourceRegistry` and consulted by
> the movie/series resolvers, `SubtitleSourceInterface` entries feed
> `SubtitleFetchService`, and `ThemeSourceInterface` entries feed the
> theming registry. The remaining host-side integration points —
> library-type, tuner, transcoder-hook and *arr bridges — are still
> to come and land as each subsystem is wired up in future releases.

| `type` value         | Use case                                                       | Typical events subscribed                                                                  | Implemented today                                          |
| -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `metadata-provider`  | Pulls media metadata (alternative TMDb, AniDB, MusicBrainz…)   | `phlix.library.item.added` (refresh-on-add)                                                | Live — resolvers consult registered `MetadataSourceInterface` sources |
| `subtitle-provider`  | Downloads or generates subtitles                               | `phlix.library.item.added`, `phlix.playback.started`                                       | Live — `SubtitleFetchService` consults registered sources  |
| `auth-provider`      | Authenticates users (OIDC, LDAP, SSO)                          | `phlix.user.created`, `phlix.user.logged_in`                                               | Live — bundled Github/LDAP/OIDC plugins + admin routes     |
| `library-type`       | Adds a brand-new library kind (comics, audiobooks, …)          | `phlix.library.scan.started`, `phlix.library.scan.completed`                               | Loader yes; library-type registry still to come            |
| `notifier`           | Sends notifications (push, email, chat)                        | `phlix.library.item.added`, `phlix.user.created`, `phlix.playback.started`                 | Loader yes; notifier dispatch live via PSR-14 today        |
| `scrobbler`          | Reports playback to an external service (Trakt, Last.fm)       | `phlix.playback.started`, `phlix.playback.paused`, `phlix.playback.resumed`, `phlix.playback.stopped` | Loader yes; scrobbling live via PSR-14 today               |
| `tuner`              | Live-TV tuner backend (HDHomeRun, IPTV, …)                     | rarely subscribes — usually exposes a polled API                                           | Loader yes; tuner plug-in registry still to come           |
| `transcoder-hook`    | Adjusts the FFmpeg transcoder pipeline                         | rarely subscribes — usually exposes a filter API                                           | Loader yes; transcoder hook points still to come           |
| `ui-theme`           | Restyles the web portal                                        | none                                                                                       | Live — `ThemeSourceInterface` registry (server ≥ 0.44.0)   |
| `arr-integration`    | Integrates with the *arr stack (Sonarr, Radarr)                | `phlix.library.scan.completed`, `phlix.library.item.added`                                 | Loader yes; dedicated arr bridge still to come             |
| `analytics-sink`     | Exports analytics to external systems                          | every event the operator wants to mirror                                                   | Loader yes; sinks live via PSR-14 today                    |

**Pragmatically**, today you can ship `notifier`, `scrobbler`, and
`analytics-sink` plugins and they fire on real events the moment they
are enabled; `auth-provider` plugins authenticate live users,
`ui-theme` plugins restyle the portal live (see §13 and
[UI Themes](../developers/ui-themes.md)), and `metadata-provider` /
`subtitle-provider` plugins that implement the matching source
interface are consulted by the resolver and subtitle pipelines the
moment they are enabled. The remaining types (`library-type`,
`tuner`, `transcoder-hook`, `arr-integration`) install and enable
cleanly, but their host-side integration points are still to come.
The reference plugin demonstrates the metadata path: a
`metadata-provider` shell that implements `MetadataSourceInterface`
and is therefore genuinely consulted by the resolvers — the demo
fixture inside it is the only make-believe part.

See also: [`manifest.md`](manifest.md) for the enum's canonical home.

---

## 3. Manifest reference

The manifest is a single `plugin.json` at the root of your plugin
repository. Its full schema lives in
[`schemas/manifest.schema.json` in `detain/phlix-shared`](https://github.com/detain/phlix-shared/blob/master/schemas/manifest.schema.json)
and the human-readable field-by-field reference is in
[`manifest.md`](manifest.md). The relevant highlights for plugin authors:

### Canonical example

This is the authoritative manifest shape — it mirrors the machine-readable
schema (`schemas/manifest.schema.json` in the `phlix-shared` package):

```json
{
    "name": "phlix-plugin-lastfm",
    "version": "1.0.0",
    "phlix_min_server_version": "0.10.0",
    "type": "scrobbler",
    "entry": "Phlix\\Plugins\\Scrobbler\\Lastfm\\LastfmPlugin",
    "events": ["phlix.playback.started", "phlix.playback.stopped"],
    "settings": {
        "api_key": { "type": "string", "required": true, "secret": true },
        "shared_secret": { "type": "string", "required": true, "secret": true }
    },
    "signature": null
}
```

### Required fields at a glance

- `name` — kebab-case, **must start with `phlix-plugin-`** (regex
  `^phlix-plugin-[a-z0-9][a-z0-9-]*$`, max 64 chars). The loader
  refuses any plugin whose name does not match this prefix because
  the name is also used as a filesystem path component under
  `var/plugins/<name>/`. Pick the name carefully — it is the
  plugin's identity for the lifetime of the install.
- `version` — semver of the plugin itself (regex
  `^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.\-]+)?$`). Bump it every release.
- `phlix_min_server_version` — minimum Phlix server semver the plugin
  is compatible with. The loader refuses to install when the running
  server's `Phlix\Common\Version::STRING` is older than this value.
  Start at `0.10.0` (the release that introduced the plugin system).
- `type` — one of the eleven values from
  [§2](#_2-plugin-types).
- `entry` — fully-qualified class name of your plugin's entry class.
  Must match `^[A-Z][A-Za-z0-9_]*(?:\\[A-Z][A-Za-z0-9_]*)+$`. The
  loader resolves this through the host PSR-11 container, so the
  class must be autoloadable from your `composer.json`.

### Optional fields

- `events` — list of **manifest aliases** (e.g.
  `phlix.playback.started`). The loader translates each alias to the
  matching event FQCN through
  `Phlix\Shared\Plugin\EventNameMap` (shipped in `detain/phlix-shared`;
  the legacy `Phlix\Plugins\EventNameMap` FQCN is a deprecated alias)
  at enable time. The complete alias →
  FQCN table is in [`docs/dev/event-reference.md`](../dev/event-reference.md).
  Plugins that subscribe via `subscribedEvents()` rather than via
  the manifest can leave this empty (the manifest list is currently
  informational — the dispatcher only reacts to what
  `subscribedEvents()` returns).
- `settings` — keyed object describing operator-facing knobs. See
  [§6](#_6-settings).
- `signature` — `sha256:<64-hex>` digest, or `null` for unsigned
  plugins. See [§9](#_9-signing).

For full field-level details, validation rules, and error codes
returned from `Manifest::validate()`, read
[`manifest.md`](manifest.md).

---

## 4. Lifecycle reference

Every plugin entry class implements
`Phlix\Shared\Plugin\LifecycleInterface` (in the `detain/phlix-shared`
Composer package, since `phlix-server` 0.11.0).

> **Migrating from 0.10.x.** Plugins compiled against
> `Phlix\Plugins\Contract\LifecycleInterface` keep working because the
> old FQCN is a deprecated `interface … extends …` bridge. It has been
> deprecated since 0.11.0 and a removal was originally pencilled for
> 0.12.0; that removal has not landed and the bridge still ships
> today — but do not write new code against it. Update your imports to
> `Phlix\Shared\Plugin\LifecycleInterface` at your earliest
> convenience.

```php
namespace Phlix\Shared\Plugin;

use Psr\Container\ContainerInterface;

interface LifecycleInterface
{
    public function onEnable(ContainerInterface $container): void;

    public function onDisable(): void;

    /** @return array<class-string, string|callable> */
    public function subscribedEvents(): array;
}
```

### Lifecycle stages

```mermaid
sequenceDiagram
    actor Operator
    participant Loader as PluginLoader
    participant Installer as HttpInstaller
    participant Composer as ComposerRunner
    participant Repo as PluginRepository
    participant Plugin as Plugin entry class
    participant Dispatcher as Event dispatcher

    Operator->>Loader: install(sourceUrl)
    Loader->>Installer: download / extract / validate manifest
    Loader->>Composer: composer install --no-dev (per-plugin vendor)
    Loader->>Repo: INSERT INTO plugins (enabled = 0)
    Operator->>Loader: enable(name)
    Loader->>Plugin: require vendor/autoload.php + container->get(entry)
    Loader->>Plugin: onEnable($container)
    Loader->>Plugin: subscribedEvents()
    Loader->>Dispatcher: subscribe each returned listener
    Loader->>Repo: UPDATE plugins SET enabled = 1
    Note over Dispatcher,Plugin: every dispatched event reaches the listener
    Operator->>Loader: disable(name)
    Loader->>Dispatcher: unsubscribe every previously-registered listener
    Loader->>Plugin: onDisable()
    Loader->>Repo: UPDATE plugins SET enabled = 0
    Operator->>Loader: uninstall(name)
    Loader->>Loader: disable(name) if currently enabled
    Loader->>Repo: DELETE FROM plugins
    Loader->>Loader: rm -rf var/plugins/<name>/
```

### Method contracts

#### `onEnable(ContainerInterface $container): void`

Runs once, after the manifest is loaded, the plugin's
`vendor/autoload.php` is registered, and the loader has resolved the
entry class through the host PSR-11 container.

- The container parameter is the **host** container — every binding
  that `Phlix\Common\Container\ContainerFactory` produces is
  resolvable, including loggers, the DB connection, the listener
  registry, and the `AuthManager` / `ItemRepository` services. See
  [`docs/dev/plugin-sdk.md`](../dev/plugin-sdk.md#_1-container-bindings-plugins-can-resolve)
  for the catalog of container IDs.
- Throwing from `onEnable()` aborts enabling — the loader wraps the
  throwable in
  `Phlix\Plugins\Exception\PluginEnableException` and surfaces it to
  the operator UI. The plugin row stays installed but `enabled = 0`.
- Keep this method **cheap and non-blocking**. Heavy work (HTTP
  warmup, polling background workers) belongs in the listeners
  themselves, which only run when a relevant event fires.

#### `subscribedEvents(): array`

Returns a map keyed by **event class FQCN** (e.g.
`PlaybackStarted::class`) to either:

- A **method name** (string) on `$this`. The loader binds it as
  `[$pluginInstance, $methodName]`.
- A **PHP callable** — closure, invokable object, `[$obj, 'method']`,
  `'free_function'`, etc.

The loader translates manifest aliases (`phlix.playback.started`) to
FQCNs through `Phlix\Shared\Plugin\EventNameMap` before calling this method,
so plugin authors deal exclusively with FQCNs at runtime.

If an entry in the returned map references a class that doesn't exist,
or a method name the plugin doesn't implement, the loader throws
`PluginEnableException` with a precise message.

#### `onDisable(): void`

Runs once, after the loader has unsubscribed every listener
previously returned from `subscribedEvents()`. Use it to flush queued
state, close HTTP clients, cancel background workers, etc.

- Exceptions are **caught and logged** but the disable still
  completes (the loader writes a warning to the `plugins` log channel
  and proceeds to flip `enabled = 0` regardless). This is intentional:
  a broken `onDisable()` should never lock a plugin into the enabled
  state.
- The same instance that received `onEnable()` receives `onDisable()`
  — the loader caches `entryInstances[<name>]` between the two calls.

### Auto-enable on boot

The bootstrap path
(`Phlix\Common\Container\Providers\PluginsProvider` →
`PluginLoader::bootstrapEnabled()`) re-enables every plugin with
`plugins.enabled = 1` after the container is built. Per-plugin
failures are logged to the `plugins` channel but **do not** block
other plugins from coming up — one broken plugin cannot take down the
server.

---

## 5. Event subscription

Phlix uses [`Crell\Tukio`](https://github.com/Crell/Tukio) as its
PSR-14 implementation. The loader wires your plugin's
`subscribedEvents()` map into Tukio by calling
`Phlix\Common\Events\ListenerRegistry::subscribe()` for every entry
and stashes the resulting callables so `disable()` can call
`unsubscribe()` for exactly the same callables.

### Twelve events live today

The canonical event catalog is
[`docs/dev/event-reference.md`](../dev/event-reference.md). The
twelve events the server publishes today are:

| Manifest alias                  | Event class FQCN                                       |
| ------------------------------- | ------------------------------------------------------ |
| `phlix.playback.started`        | `Phlix\Shared\Events\Playback\PlaybackStarted`         |
| `phlix.playback.paused`         | `Phlix\Shared\Events\Playback\PlaybackPaused`          |
| `phlix.playback.resumed`        | `Phlix\Shared\Events\Playback\PlaybackResumed`         |
| `phlix.playback.stopped`        | `Phlix\Shared\Events\Playback\PlaybackStopped`         |
| `phlix.library.scan.started`    | `Phlix\Shared\Events\Library\LibraryScanStarted`       |
| `phlix.library.scan.completed`  | `Phlix\Shared\Events\Library\LibraryScanCompleted`     |
| `phlix.library.item.added`      | `Phlix\Shared\Events\Library\MediaItemAdded`           |
| `phlix.library.item.updated`    | `Phlix\Shared\Events\Library\MediaItemUpdated`         |
| `phlix.library.item.removed`    | `Phlix\Shared\Events\Library\MediaItemRemoved`         |
| `phlix.user.created`            | `Phlix\Shared\Events\Auth\UserCreated`                 |
| `phlix.user.logged_in`          | `Phlix\Shared\Events\Auth\UserLoggedIn`                |
| `phlix.user.logged_out`         | `Phlix\Shared\Events\Auth\UserLoggedOut`               |

Each event extends `Phlix\Shared\Events\AbstractEvent` and exposes
an `int $timestamp` (UNIX seconds at construction). All other payload
fields are documented per-event in `event-reference.md`.

### Worked example

A minimal scrobbler that fires on playback start and stop:

```php
namespace Phlix\Plugins\Scrobbler\Lastfm;

use Phlix\Shared\Events\Playback\PlaybackStarted;
use Phlix\Shared\Events\Playback\PlaybackStopped;
use Phlix\Shared\Plugin\LifecycleInterface;
use Psr\Container\ContainerInterface;
use Psr\Log\LoggerInterface;

final class Plugin implements LifecycleInterface
{
    private ?LoggerInterface $logger = null;
    private ?LastfmApi $client = null;

    public function onEnable(ContainerInterface $container): void
    {
        $this->logger = $container->get(LoggerInterface::class);
        $this->client = new LastfmApi(/* API key + shared secret from settings */);
    }

    public function onDisable(): void
    {
        $this->client = null;
    }

    public function subscribedEvents(): array
    {
        return [
            PlaybackStarted::class => 'onPlaybackStarted',
            PlaybackStopped::class => 'onPlaybackStopped',
        ];
    }

    public function onPlaybackStarted(PlaybackStarted $event): void
    {
        $this->client?->updateNowPlaying($event->userId, $event->mediaItemId);
    }

    public function onPlaybackStopped(PlaybackStopped $event): void
    {
        if ($event->reachedEnd) {
            $this->client?->scrobble($event->userId, $event->mediaItemId);
        }
    }
}
```

### Debugging event delivery

Set the env var `PHLIX_DEBUG_EVENTS=1` (truthy values: `1`, `true`,
`yes`, `on`) and every dispatched event lands at debug level on the
`events` channel — `.logs/events.log` by default. This is the fastest
way to confirm that your listener is actually being called.

### Immutability

Every event class is a `readonly` DTO. Listeners must **not** mutate
the payload (the underlying PHP types make this a hard error
anyway). If your plugin needs to influence downstream behavior,
either talk directly to the relevant service through the container or
wait for a phase that introduces a typed extension point.

See also: [`event-reference.md`](../dev/event-reference.md) and
[`docs/dev/plugin-sdk.md`](../dev/plugin-sdk.md).

---

## 6. Settings

The `settings` block in the manifest declares operator-facing knobs
for your plugin. Each key is a setting name; each value is a small
schema object:

```json
"settings": {
    "api_key":   { "type": "string", "required": true, "secret": true },
    "max_items": { "type": "int",    "required": false, "default": 50 },
    "feature_x_on": { "type": "bool", "default": false }
}
```

| Key        | Type    | Notes                                                                  |
| ---------- | ------- | ---------------------------------------------------------------------- |
| `type`     | string  | Required. One of `string`, `int`, `bool`, `float`, `array`.            |
| `required` | boolean | Whether the operator must set a value. Default `false`.                |
| `secret`   | boolean | Hides the value in UI/logs and stores it encrypted (planned). Default `false`. |
| `default`  | any     | Default value when the operator leaves the field blank.                |

### Persistence

When `PluginLoader::install()` finishes, it materializes the default
values from the manifest (`$schema['default']` for every key that
declares one) and persists them as JSON in `plugins.settings_json`
through `PluginRepository::insert()`. At runtime, the
`InstalledPlugin` DTO returned from `PluginLoader::listInstalled()` /
`getEnabled()` exposes the persisted values as `$installed->settings`
— a `array<string, mixed>` keyed by setting name.

### Reading a setting at runtime

The supported seam is
`Phlix\Shared\Plugin\ConfigurableInterface`: the loader calls
`configure()` once, after construction and immediately before
`onEnable()`, with the persisted settings map (the key set the
manifest declares, secrets in the clear — this is server-side). Keep
the constructor autowirable and absorb the values here:

```php
use Phlix\Shared\Plugin\ConfigurableInterface;

final class Plugin implements LifecycleInterface, ConfigurableInterface
{
    private string $apiKey = '';

    public function configure(array $settings): void
    {
        $this->apiKey = (string) ($settings['api_key'] ?? '');
    }
    // ...
}
```

A plugin that doesn't implement the interface can still look its row
up through the host container:

```php
public function onEnable(ContainerInterface $container): void
{
    $repo = $container->get(\Phlix\Plugins\Repository\PluginRepository::class);
    $installed = $repo->findByName('phlix-plugin-lastfm');
    $this->apiKey = (string) ($installed->settings['api_key'] ?? '');
}
```

The manifest schema for the live install is available as
`$installed->manifest->settings` — useful if you need to discover the
declared default at runtime.

> **Settings are editable.** The admin API accepts
> `PUT /api/v1/admin/plugins/{name}/settings`
> (`PluginAdminController::updateSettings`), and the admin UI exposes
> the editor; `secret: true` fields are masked in rendered responses.
> Manifest defaults are the starting point, not a permanent state —
> direct `plugins.settings_json` edits remain possible but the API is
> the supported path.

### Secrets

`secret: true` is a **declaration**, not yet a full encryption
contract. Today the loader respects the flag by masking the value in
admin-UI rendering. End-to-end at-rest encryption of the
`settings_json` column is a stated goal without a shipped
implementation. Until it lands, treat
`secret: true` as "do not log this and do not display it in the
table", but assume the value is plaintext on disk.

---

## 7. Walkthrough: the example plugin

`detain/phlix-plugin-example` is the canonical fork-as-starter
template. It's a `metadata-provider` shell that implements the
lifecycle contract, exposes one configurable setting, and ships its
own PHPUnit suite. The contracts it tests against come from the
`detain/phlix-shared` Composer package, so the suite runs **without**
phlix-server on the classpath.

### Clone it

```bash
git clone https://github.com/detain/phlix-plugin-example.git my-plugin
cd my-plugin
```

### File-by-file tour

```text
my-plugin/
├── plugin.json              # the manifest
├── composer.json            # autoload map + runtime deps
├── src/
│   └── HelloMetadataProvider.php   # the entry class
├── tests/                   # PHPUnit suite
├── phpunit.xml              # test runner config
├── README.md
└── LICENSE
```

#### `plugin.json`

The published manifest:

```json
{
    "name": "phlix-plugin-example",
    "version": "0.1.2",
    "phlix_min_server_version": "1.2.0",
    "type": "metadata-provider",
    "entry": "Phlix\\PluginExample\\HelloMetadataProvider",
    "events": [],
    "settings": {
        "greeting": {
            "type": "string",
            "required": false,
            "default": "Hello, World",
            "label": "Greeting",
            "description": "Title this metadata source returns for the demo fixture. Demonstrates the settings seam: the host delivers the persisted value through ConfigurableInterface::configure()."
        }
    },
    "signature": null
}
```

`events: []` because metadata providers are consulted directly
through `MetadataSourceInterface` — the resolvers iterate registered
sources rather than waiting on PSR-14 events. `signature: null` is
deliberate: the plugin is meant to be forked, so pinning its hash to
an allowlist would be misleading (and see §9 for why any non-null
digest fails the content check today).

#### `composer.json`

```json
{
    "name": "detain/phlix-plugin-example",
    "type": "phlix-plugin",
    "license": "MIT",
    "require": {
        "php": ">=8.3",
        "detain/phlix-shared": "^0.60.0",
        "psr/container": "^1.1 || ^2.0",
        "psr/log": "^3.0"
    },
    "autoload": {
        "psr-4": {
            "Phlix\\PluginExample\\": "src/"
        }
    }
}
```

A few things worth noting:

- `type` is `phlix-plugin`, which is purely informational — no
  Composer installer plugin reads it today, but it's a convention
  that lets the wider ecosystem identify Phlix plugins from their
  `composer.json`.
- The PSR-4 autoload map matches the namespace used in the manifest's
  `entry` field.
- The plugin declares **`psr/container: ^1.1 || ^2.0`** as a soft
  range so it imports cleanly into hosts that pin to either major.
  The host container is `^2.0` today; if your plugin needs strict
  PSR-11 v2 features, narrow the range.
- `detain/phlix-shared` is a hard runtime dependency: every
  plugin-facing contract (`LifecycleInterface`,
  `ConfigurableInterface`, `ManifestType`, `EventNameMap`, the event
  DTOs) ships in that package, which is what lets the test suite run
  against the real interfaces with no server checkout.

#### `src/HelloMetadataProvider.php`

The entry class — `final`, implementing `ConfigurableInterface`,
`LifecycleInterface`, **and** `Phlix\Shared\Metadata\MetadataSourceInterface`.
The loader calls `configure()` with the persisted settings, then
`onEnable()`, which does the minimum: it pulls the host PSR-3 logger
and otherwise returns. Because the instance is
`instanceof MetadataSourceInterface`, the loader also registers it
into the metadata `SourceRegistry` — that registration is what makes
the plugin genuinely consulted by the movie/series resolvers.
`subscribedEvents()` returns `[]`: the consult path invokes providers
directly rather than through the PSR-14 dispatcher. The `lookup()`
method returns the configured greeting for a fixed demo fixture path
and is didactic — the host never calls it (`getDetails()` routes the
fixture id through it); a fork that replaces only `lookup()` installs
and enables but is never consulted, so real forks replace the
`MetadataSourceInterface` bodies.

#### `tests/bootstrap.php`

A single `require` of the Composer autoloader — nothing else. The
suite exercises the **real** `Phlix\Shared\Plugin\LifecycleInterface`
and `ConfigurableInterface`, because `detain/phlix-shared` is a hard
dependency in `composer.json`. Earlier revisions of both the example
and this guide carried a `dev-stubs/` directory holding
byte-compatible stubs of the host interfaces; that pattern is
retired — depend on the published contracts instead. See
[§10](#_10-testing-your-plugin-locally) for the current pattern.

### Install it on a running server

With the plugin admin UI enabled, paste this URL into
**Admin → Plugins → Install from URL** and click **Install**:

```text
https://raw.githubusercontent.com/detain/phlix-plugin-example/master/plugin.json
```

Or via the JSON API:

```bash
TOKEN="…your admin bearer token…"

curl -sS -X POST https://phlix.example.com/api/v1/admin/plugins/install \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"url": "https://raw.githubusercontent.com/detain/phlix-plugin-example/master/plugin.json"}'
```

After install, flip the toggle for `phlix-plugin-example` in the
plugins table to enable it. The `onEnable()` hook fires immediately;
re-disabling the toggle calls `onDisable()`.

For the operator-facing detail, see [`install-from-url.md`](install-from-url.md).

---

## 8. Packaging your plugin

### Where to host

GitHub is the supported path today. Tag releases (`v0.1.0`, `v0.2.0`,
…) so operators can pin to a specific commit through the raw URL.

The loader accepts three URL flavours pointing at your release:

- **A direct `plugin.json` URL** (recommended). The loader fetches the
  manifest first, validates it, then either treats the URL as the
  install source directly or follows a `source` field inside the
  manifest to a tarball/zip if present. For a single-repo plugin
  published on GitHub (`main` or `master`), the canonical install URL is:

  ```text
  https://raw.githubusercontent.com/<owner>/<repo>/<ref>/plugin.json
  ```

  Replace `<ref>` with a tag (`v0.1.0`) to pin, or the repository's
  default branch (`master` for every plugin Phlix publishes) for the
  rolling head.

- **A `.tar.gz` or `.tgz` URL** — the loader fetches and extracts
  with PHP's `PharData`. Useful for GitHub release tarballs.

- **A `.zip` URL** — the loader fetches and extracts with PHP's
  `ZipArchive`.

The loader **flattens single-root archives** automatically, so a
GitHub tarball that unpacks to `<repo>-<sha>/` will end up with
`plugin.json` at the staging root, as the loader expects.

### `composer.json` requirements

- **PSR-4 autoload map.** The loader's `ComposerRunner` runs
  `composer install --no-dev` inside the plugin directory; whatever
  classes you reference from `plugin.json#/entry` must be reachable
  through that autoload map.
- **`psr/container` as a soft range.** Declare
  `"psr/container": "^1.1 || ^2.0"` so the plugin can install against
  hosts that pin to either major. The host container is `^2.0` today.
  Do **not** depend on a specific version of `psr/container` — the
  host always provides one.
- **Pin PHP `>=8.3`.** The host requires PHP 8.3 and every plugin
  Phlix publishes declares the same floor, so the host's minimum is
  the honest one to pick.
- **`require-dev` is dropped at install time** — the `--no-dev` flag
  on the install command means your `phpunit/phpunit` and similar
  tooling deps never reach the production sandbox. Use that to keep
  the per-plugin `vendor/` lean.

### Sandbox layout

Each installed plugin lives at:

```text
var/plugins/<plugin-name>/
├── plugin.json
├── composer.json
├── composer.lock
├── src/...
└── vendor/                 # produced by the loader's composer install
```

The base directory defaults to `var/plugins/` relative to the project
root; override it by setting `plugins_base_dir` in
`config/server.php`.

---

## 9. Signing

Plugin signing today is intentionally minimal — a one-line
`sha256:<64-hex>` digest in the manifest's `signature` field, checked
by the host's `SignatureVerifier` on install against a re-hash of the
manifest bytes plus an operator-configured allowlist (see
"Registering a trusted key" below). The
in-product catalog (see
[install-from-catalog](install-from-catalog.md)) distributes plugins
over git but does not yet add a key-rotation-aware signing layer; the
digest scheme below is the whole contract.

### Signature format

```json
"signature": "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
```

The regex `^sha256:[0-9a-f]{64}$` is enforced by the manifest schema
([`schemas/manifest.schema.json` in phlix-shared](https://github.com/detain/phlix-shared/blob/master/schemas/manifest.schema.json)).
Anything else fails manifest validation.

### What the verifier actually hashes

`SignatureVerifier` re-hashes the **on-disk `plugin.json` bytes as-is**
(`hash_file('sha256', …)`) and compares byte-for-byte against the
declared digest; a mismatch returns `invalid` regardless of allowlist
contents.

Be aware of what that implies while the digest still lives *inside*
`plugin.json`: the declared value would have to equal the SHA-256 of
the very file that contains it — a fixed point that is infeasible to
compute. In practice this means **a manifest that carries a non-null
`signature` today will always fail the content check**, and every
install that passes ships `"signature": null` (result: `unsigned`).
The content check exists to detect post-signing tampering and becomes
usable once the signature moves out of the hashed bytes (detached
signatures in a future signing layer).

Until then, the supported authoring posture is:

```json
"signature": null
```

and, for operators who want trust-on-allowlist installs,
`PHLIX_PLUGINS_REQUIRE_SIGNATURE=1` refuses unsigned plugins outright
(see below for the allowlist seams).

### Verifier outcomes

The host's `Phlix\Plugins\Signature\SignatureVerifier` returns one of
three results per install:

| Manifest state                  | `PHLIX_PLUGINS_REQUIRE_SIGNATURE` | Result    | Loader behavior                                                |
| ------------------------------- | --------------------------------- | --------- | --------------------------------------------------------------- |
| Signature present               | any                               | `invalid` | The content-integrity check re-hashes the on-disk bytes; with the digest embedded in the hashed file it can never match (see above), so the install fails and the staged directory is removed. |
| No signature                    | unset / `0`                       | `unsigned`| Install proceeds; loader logs a `warning` on the `plugins` channel. |
| No signature                    | `1`                               | `invalid` | Install fails.                                                  |

(`valid` is reachable only when the declared digest equals the SHA-256
of the exact bytes on disk — with today's embedded-field layout that
requires a hash fixed point, so treat it as reserved for a future
detached-signature flow.)

The only env var honored today is **`PHLIX_PLUGINS_REQUIRE_SIGNATURE`**.
When unset or falsy (the default) unsigned plugins install with a
warning on the `plugins` log channel; set it to `1`, `true`, `yes`, or
`on` to refuse unsigned installs.

### Registering a trusted key

The allowlist is operator-configured through environment seams
(`Phlix\Plugins\Signature\TrustedSignaturesConfig`):

| Seam | Shape |
| --- | --- |
| `PHLIX_PLUGINS_TRUSTED_SIGNATURES` | Comma-separated list of `sha256:<64-hex>` digests |
| `PHLIX_PLUGINS_TRUSTED_SIGNATURES_FILE` | Path to a JSON file of digest entries |

With neither set, the allowlist is empty and the optimistic/unsigned
default above applies. Advanced operators can still override the
container binding for `SignatureVerifier` directly — its constructor
takes `trustedSignatures` (a `list<string>` of `sha256:<hex>` digests)
and `requireSignature`.

See [`trusted-plugin-list.md`](trusted-plugin-list.md) for the full
operator playbook. The in-product catalog
([install-from-catalog](install-from-catalog.md)) is a *distribution*
list, not a trust list: a **shared, Hub-distributed** trust allowlist
has not shipped. Don't oversell signing yet: today's contract is "the
operator vouches for what they install" plus a defense-in-depth digest
check.

---

## 10. Testing your plugin locally

### Unit tests inside the plugin repo

Depend on the published contracts rather than local stubs, exactly as
the example plugin does: add `detain/phlix-shared` to your
`composer.json` `require` block (it carries `LifecycleInterface`,
`ConfigurableInterface`, `ManifestType`, `EventNameMap` and the event
DTOs), and make `tests/bootstrap.php` nothing but the autoloader:

```php
<?php
require __DIR__ . '/../vendor/autoload.php';
```

Your suite then exercises the genuine host interfaces — no
phlix-server checkout, and no stub that can drift from the real
contract.

`phpunit.xml`:

```xml
<phpunit bootstrap="tests/bootstrap.php" colors="true">
    <testsuites>
        <testsuite name="default">
            <directory>tests</directory>
        </testsuite>
    </testsuites>
</phpunit>
```

Now `composer install && ./vendor/bin/phpunit` works in any clean
checkout of your plugin, no Phlix server required.

### End-to-end install against a real Phlix server (local)

Two paths are supported today:

#### A. Install from a local directory

If you have phlix-server checked out and your plugin lives next to
it, use `installFromDirectory()` instead of going through HTTP:

```bash
cd /path/to/phlix
php -r '
require "vendor/autoload.php";
$container = (new \Phlix\Common\Container\ContainerFactory())
    ->create(require __DIR__."/config/server.php");
$loader = $container->get(\Phlix\Plugins\PluginLoader::class);
$manifest = $loader->installFromDirectory("/path/to/my-plugin");
$loader->enable($manifest->name);
echo "enabled\n";
'
```

This skips the download / extract step entirely — the loader copies
the directory tree directly into `var/plugins/<name>/`, runs composer,
and inserts the row.

#### B. Install from a `file://` URL (HTTP-installer path)

Useful when you want to exercise the same code path the admin UI uses
without exposing the plugin to the network. Stage a tarball locally:

```bash
cd /path/to/my-plugin
tar czf /tmp/my-plugin.tar.gz --transform 's,^,my-plugin/,' \
    plugin.json composer.json src tests
```

Then install:

```bash
php -r '
require "vendor/autoload.php";
$container = (new \Phlix\Common\Container\ContainerFactory())
    ->create(require __DIR__."/config/server.php");
$loader = $container->get(\Phlix\Plugins\PluginLoader::class);
$loader->install("file:///tmp/my-plugin.tar.gz");
'
```

The `file://` scheme is always allowed (unlike `http://`, which
requires `PHLIX_PLUGINS_ALLOW_HTTP=1`).

### Verifying the install

After install:

```bash
mysql -e 'SELECT name, version, enabled, installed_at FROM plugins ORDER BY installed_at DESC LIMIT 5'
ls var/plugins/my-plugin/                   # plugin.json, composer.json, src/, vendor/
tail -f .logs/plugins.log                   # watch for enable / disable events
PHLIX_DEBUG_EVENTS=1 php start.php start   # watch event delivery in .logs/events.log
```

---

## 11. Publishing

Once your plugin is in shape:

1. **Push to GitHub.** A single repository per plugin keeps install
   URLs short and predictable.
2. **Tag a release.** `git tag v0.1.0 && git push origin v0.1.0`. The
   tag becomes the `<ref>` segment of pinned install URLs.
3. **Update `phlix_min_server_version`** in `plugin.json` if you've
   started depending on a feature introduced in a newer Phlix
   release.
4. **Share the install URL.** Operators paste:

   ```text
   https://raw.githubusercontent.com/<owner>/<repo>/v0.1.0/plugin.json
   ```

   into the admin UI's **Install from URL** field. That's it.

Install-from-URL remains fully supported, and the in-product
**catalog** is live: a curated, browsable list of plugin sources
(admin → plugins → catalog; the default source is
`detain/phlix-plugins`). See
[Install from Catalog](install-from-catalog.md) for the operator
walkthrough and the source/config routes behind it.

---

## 12. Reference

### Documentation

- [`docs/plugins/manifest.md`](manifest.md) — full manifest spec.
- [`schemas/manifest.schema.json` in `detain/phlix-shared`](https://github.com/detain/phlix-shared/blob/master/schemas/manifest.schema.json) —
  the JSON Schema used by `ManifestSchema::validate()` (shipped with
  phlix-shared ≥ 0.6.0) and by CI linters.
- [`docs/plugins/install-from-url.md`](install-from-url.md) — the
  operator-facing install walkthrough.
- [`docs/plugins/install-from-catalog.md`](install-from-catalog.md) —
  the catalog install walkthrough.
- [`docs/plugins/trusted-plugin-list.md`](trusted-plugin-list.md) —
  trust model and per-operator allowlist setup.
- [`docs/dev/event-reference.md`](../dev/event-reference.md) —
  canonical event catalog with payload fields and aliases.
- [`docs/dev/plugin-sdk.md`](../dev/plugin-sdk.md) — server-internals
  reference for contributors extending the loader itself.
- [`docs/dev/architecture-server.md`](../dev/architecture-server.md)
  — bootstrap and container overview.

### Source

Canonical plugin-facing contracts ship in `detain/phlix-shared`:

- `src/Plugin/LifecycleInterface.php` (`Phlix\Shared\Plugin\LifecycleInterface`)
  — the contract every plugin implements.
- `src/Plugin/ConfigurableInterface.php` (`Phlix\Shared\Plugin\ConfigurableInterface`)
  — optional contract for plugins that receive their persisted settings
  before `onEnable()`.
- `src/Plugin/Manifest.php`, `src/Plugin/ManifestType.php` — the
  manifest DTO and the eleven-value type enum.
- `src/Plugin/EventNameMap.php` — alias → FQCN translation.

The host machinery ships in `detain/phlix-server`:

- `src/Plugins/PluginLoader.php` — install / enable / disable /
  uninstall orchestrator.
- `src/Plugins/Contract/LifecycleInterface.php` — deprecated
  interface bridge to the shared contract (see §4);
  `src/Plugins/Manifest.php`, `src/Plugins/EventNameMap.php` and
  friends are the matching deprecated FQCN aliases.
- `src/Plugins/Manifest/ManifestSchema.php` — JSON-Schema validation
  (`ManifestSchema::validate()`).
- `src/Plugins/Signature/SignatureVerifier.php` — signature check.
- `src/Plugins/Installer/HttpInstaller.php`,
  `src/Plugins/Installer/ComposerRunner.php` — install pipeline.
- `src/Plugins/Repository/PluginRepository.php` — DB CRUD.
- `src/Common/Container/Providers/PluginsProvider.php` — container
  wiring.

### Reference plugin

- [`detain/phlix-plugin-example`](https://github.com/detain/phlix-plugin-example)
  — the fork-as-starter template.

### Where to file issues

Open a GitHub issue against
[`detain/phlix-server`](https://github.com/detain/phlix-server) with
the label `area:plugins`.

---

## 13. Auth Provider Plugins

Phlix supports pluggable external authentication providers through the
`auth-provider` plugin type — bundled OIDC, LDAP and GitHub providers
run on this interface today, and the same contract covers future
backends (SAML, passkeys, …). This section covers how to implement a
custom auth provider.

### Core interface

All auth providers must implement
`Phlix\Shared\Auth\ProviderInterface` (from `detain/phlix-shared:^0.3.0`).
The interface is **pure PHP with zero I/O dependencies** — all network
calls, token validation, and userinfo fetching happen inside the
concrete implementation.

```php
namespace Phlix\Shared\Auth;

interface ProviderInterface
{
    /** Lowercase ASCII identifier: "oidc", "ldap", "saml", "passkey" … */
    public function name(): string;

    /** True when this provider can handle the given credentials. */
    public function supportsAuthentication(array $credentials): bool;

    /** Authenticate and return an AuthResult. */
    public function authenticate(array $credentials): AuthResult;

    /** Look up user info by provider's external ID. */
    public function getUserInfo(string $externalId): ?UserInfo;

    /** Link an existing local user to this provider. */
    public function linkAccount(string $localUserId, array $externalIds): void;
}
```

### Result types

`Phlix\Shared\Auth\AuthResult` is returned by `authenticate()`:

```php
final readonly class AuthResult
{
    public function __construct(
        public bool   $success,
        public ?string $userId     = null,  // local Phlix UUID
        public ?string $externalId = null,  // provider-specific ID
        public ?string $error      = null,
        public array  $attributes  = [],    // email, name, avatarUrl …
    ) {}

    public function isSuccess(): bool;
    public function isFailure(): bool;
    public function getEmail(): ?string;
    public function getDisplayName(): ?string;
    public function getAvatarUrl(): ?string;
}
```

`Phlix\Shared\Auth\UserInfo` is returned by `getUserInfo()`:

```php
final readonly class UserInfo
{
    public function __construct(
        public string $externalId,
        public ?string $email        = null,
        public ?string $displayName  = null,
        public ?string $avatarUrl    = null,
        public array  $rawAttributes = [],
    ) {}

    public function hasEmail(): bool;
    public function hasDisplayName(): bool;
    public function hasAvatarUrl(): bool;
    public function getClaim(string $name, mixed $default = null): mixed;
}
```

### Manifest

In `plugin.json`, set `type: "auth-provider"`:

```json
{
    "name": "phlix-plugin-oidc-google",
    "version": "1.0.0",
    "phlix_min_server_version": "0.12.0",
    "type": "auth-provider",
    "entry": "Phlix\\Plugins\\GoogleOIDC\\Plugin",
    "settings": {
        "client_id":     { "type": "string", "required": true },
        "client_secret": { "type": "string", "required": true, "secret": true },
        "issuer":        { "type": "string", "required": true }
    }
}
```

### Lifecycle hooks

```php
use Phlix\Shared\Auth\ProviderInterface;
use Phlix\Shared\Plugin\LifecycleInterface;
use Psr\Container\ContainerInterface;

final class Plugin implements LifecycleInterface
{
    private ?\Phlix\Auth\AuthProviderRegistry $registry = null;

    public function onEnable(ContainerInterface $container): void
    {
        $this->registry = $container->get(\Phlix\Auth\AuthProviderRegistry::class);

        // GoogleOidcProvider is your class implementing ProviderInterface.
        $this->registry->registerProvider(new GoogleOidcProvider());
    }

    public function onDisable(): void
    {
        // Drop the registration so logins stop routing to the provider
        // while the plugin is disabled. The key is the provider's
        // name() — a family name for the default instance.
        $this->registry?->unregisterProvider('oidc');
    }

    public function subscribedEvents(): array
    {
        return [];
    }
}
```

### Provider-prefixed login

When a user signs in with a provider prefix (e.g.
`oidc:alice@example.com`), `ProviderManager` resolves `oidc` to the
registered provider and calls `authenticate()`. On first login,
`AuthManager::loginWithProvider()` automatically creates a local user
record with `password_hash = NULL` and the `provider` / `external_id`
columns set, so the user can later set a local password.

### Admin API

The server exposes auth provider management at:

```http
GET    /api/v1/admin/auth-providers              — list registered providers
POST   /api/v1/admin/auth-providers/{name}/enable
POST   /api/v1/admin/auth-providers/{name}/disable
GET    /api/v1/admin/auth-providers/{name}/config-schema
```

See [`docs/reference/api/auth-webauthn.md`](../reference/api/auth-webauthn.md)
for the related authentication API spec.

---

## 14. Scrobbler Plugin Type

A `scrobbler` plugin subscribes to playback events and reports what the
user is listening to/watching to an external service (Last.fm, Trakt,
etc.). The reference implementations are standalone plugin
repositories:
[`detain/phlix-plugin-lastfm`](https://github.com/detain/phlix-plugin-lastfm)
and
[`detain/phlix-plugin-trakt`](https://github.com/detain/phlix-plugin-trakt).

### What gets submitted

| Event                     | Action taken by scrobbler                                                    |
| ------------------------- | ------------------------------------------------------------------------- |
| `phlix.playback.started` | (Optional) Submit "Now Playing" — updates the user's profile live         |
| `phlix.playback.stopped`  | Submit scrobble when the track has been played past the threshold          |

### Core Classes

The reference plugin's classes all live in the
`Phlix\Plugins\Scrobbler\Lastfm` namespace of
[`detain/phlix-plugin-lastfm`](https://github.com/detain/phlix-plugin-lastfm):

| Class                     | Role                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| `LastfmPlugin`            | Entry class; implements `LifecycleInterface` + `ConfigurableInterface`, subscribes to playback events |
| `LastfmApi`               | HTTP client for Last.fm Web Service v2: `auth.getSession`, `track.updateNowPlaying`, `track.scrobble` |
| `LastfmScrobbler`         | Playback-event → submission pipeline (threshold rule, retries, pacing)      |
| `LastfmConfig`            | Typed wrapper over the plugin's persisted settings                          |
| `LastfmSessionRepository` | DB-backed store of per-user session keys (`lastfm_sessions` table)          |
| `LastfmOutcome`           | Typed classification of an API submission result                            |

### Manifest

The shipped `plugin.json` (trimmed to its shape):

```json
{
    "name": "phlix-plugin-lastfm",
    "version": "1.2.0",
    "phlix_min_server_version": "1.2.4",
    "type": "scrobbler",
    "entry": "Phlix\\Plugins\\Scrobbler\\Lastfm\\LastfmPlugin",
    "events": ["phlix.playback.started", "phlix.playback.stopped"],
    "settings": {
        "enabled":              { "type": "boolean", "default": false },
        "api_key":              { "type": "string", "required": true },
        "shared_secret":        { "type": "string", "required": true, "secret": true },
        "cleanup_orphan_state": { "type": "boolean", "default": false }
    }
}
```

### Plugin lifecycle

Settings reach the entry class through `ConfigurableInterface`, not
the constructor — the loader builds the class through the host PSR-11
container, so the constructor must stay autowirable, and it calls
`configure()` once with the persisted settings immediately before
`onEnable()` (see [§6](#_6-settings) for where those values live):

```php
namespace Phlix\Plugins\Scrobbler\Lastfm;

use Phlix\Shared\Events\Playback\PlaybackStarted;
use Phlix\Shared\Events\Playback\PlaybackStopped;
use Phlix\Shared\Plugin\ConfigurableInterface;
use Phlix\Shared\Plugin\LifecycleInterface;
use Psr\Container\ContainerInterface;

final class LastfmPlugin implements LifecycleInterface, ConfigurableInterface
{
    private ?LastfmApi $api = null;
    private LastfmConfig $config;

    /** Called by the loader once, before onEnable(), with the persisted settings. */
    public function configure(array $settings): void
    {
        $this->config = LastfmConfig::fromArray($settings);
    }

    public function onEnable(ContainerInterface $container): void
    {
        $this->api = new LastfmApi(
            apiKey: $this->config->apiKey,
            sharedSecret: $this->config->sharedSecret,
        );
    }

    public function onDisable(): void
    {
        $this->api = null;
    }

    public function subscribedEvents(): array
    {
        return [
            PlaybackStarted::class => 'onPlaybackStarted',
            PlaybackStopped::class => 'onPlaybackStopped',
        ];
    }

    public function onPlaybackStarted(PlaybackStarted $event): void
    {
        // Submit Now Playing via $this->api->updateNowPlaying(...) when
        // the "enabled" setting is on.
    }

    public function onPlaybackStopped(PlaybackStopped $event): void
    {
        // Submit a scrobble via $this->api->scrobble(...) once the
        // >30s AND >50% rule (see below) is satisfied.
    }
}
```

### Session key flow

Last.fm requires a per-user authenticated session key before any
scrobble or Now Playing call succeeds. The reference plugin's flow is
a web-authorization handshake, not a password exchange:

1. The user connects from the UI and authorizes at
   `https://www.last.fm/api/auth/?api_key=...&cb=<callback>`.
2. Last.fm bounces the browser back to that callback with `&token=...`
   appended.
3. The host's Web Auth callback exchanges the token through Last.fm's
   `auth.getSession` (`LastfmApi::getSession()` documents the wire
   protocol the host mirrors) and persists the returned key.
4. The key lives **per-user in the plugin's `lastfm_sessions` DB
   table**, read and deleted through `LastfmSessionRepository`. There
   is no config-file path: an earlier bundled `config/lastfm.php` was
   a ghost setup path no code ever loaded and has been removed.
5. Session keys do not expire unless the user revokes access in their
   Last.fm settings.

### Scrobble threshold

A scrobble is submitted only when the listen passes Last.fm's own
rule, which the reference plugin enforces: the user must have played
**more than 30 seconds and more than 50% of the track's duration**.
This is a fixed rule, not an operator knob — the manifest declares no
threshold or "submit Now Playing" setting; the only playback-related
settings are the API credentials and the master `enabled` switch.

