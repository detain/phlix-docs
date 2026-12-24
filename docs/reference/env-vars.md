---
title: Environment Variables
description: The curated census of environment variables that matter for running the server and Hub, each with its default
---

# Environment Variables

Reference list of the environment variables that matter for operating the Phlix
Media Server and Hub, each with its default and a one-line description. Every
entry links back to the file that consumes it. This page is curated, not
exhaustive — the authoritative full census for phlix-server is the environment
table in the
[phlix-server README](https://github.com/detain/phlix-server/blob/master/README.md)
("definitive" by its own wording); consult it for variables that are niche or
still moving.

## Container & bootstrap

| Variable                   | Default | Description |
| -------------------------- | ------- | ----------- |
| `PHLIX_CONTAINER_COMPILE`  | _unset_ | Mechanically, truthy (`1`, `true`, `yes`, `on`) enables PHP-DI's compiled-container cache in `var/cache/container/` (`Phlix\Common\Container\ContainerFactory`). **Do not set:** the shipped provider set still contains compiler-rejected `use`-capturing closures, so the compiled build cannot complete — leave unset until those bindings become invokable classes (see [Architecture → Compiled containers](/dev/architecture-server#compiled-containers-production)). |

## Events

| Variable               | Default | Description |
| ---------------------- | ------- | ----------- |
| `PHLIX_DEBUG_EVENTS`   | `0`     | When truthy (`1`, `true`, `yes`, `on`) it (1) wraps the PSR-14 dispatcher in Tukio's `DebugEventDispatcher`, which logs every dispatched event class at debug level on the `events` channel, and (2) enables the `events` log handler so those records are actually written to `.logs/events.log`. When off, `events.log` stays empty. Useful for tracing plugin behavior; leave off in production. See `Phlix\Common\Events\EventDispatcherFactory`, `config/logger.php`, and `docs/dev/event-reference.md`. |

## Plugins

| Variable                              | Default | Description |
| ------------------------------------- | ------- | ----------- |
| `PHLIX_PLUGINS_ALLOW_HTTP`            | `0`     | When truthy (`1`, `true`, `yes`, `on`) lets the plugin loader accept plain `http://` source URLs. Default off — HTTPS or `file://` only. See `Phlix\Plugins\Installer\HttpInstaller`. |
| `PHLIX_PLUGINS_REQUIRE_SIGNATURE`     | `0`     | When truthy, the plugin loader refuses to install unsigned plugins and refuses signatures missing from the trusted-key allowlist. Default off, which means unsigned plugins install with a warning on the `plugins` log channel. See `Phlix\Plugins\Signature\SignatureVerifier`. |
| `PHLIX_PLUGINS_COMPOSER_TIMEOUT`      | `120`   | Hard timeout (seconds) on the per-plugin `composer install --no-dev` subprocess. See `Phlix\Plugins\Installer\ComposerRunner`. |
| `PHLIX_PLUGINS_CATALOG_REF`           | _(unset)_ | Overrides the git ref the **official** catalog (`detain/phlix-plugins`) resolves to — a release tag or commit. **Highest precedence:** wins over the `plugins.catalog.channel` setting and over the built-in `OFFICIAL_PINNED_REF` default (precedence: env > setting > default). Use it to pin a newer catalog release or roll back without a code change. See [Plugin Catalog → Release channel](../plugins/plugin-catalog#release-channel-stable-dev) and `Phlix\Plugins\Catalog\CatalogSourceResolver`. |
| `PHLIX_PLUGINS_ALLOW_UNVERIFIED`      | `0`     | Default-deny override. When unset, the loader **refuses** to install a plugin whose source is remote and whose catalog entry carries no pinned artifact `sha256`, throwing `PluginInstallException`. When truthy (`1`, `true`, `yes`, `on`) the install proceeds and a warning is logged on the `plugins` channel. `file://` and scheme-less sources are exempt — the gate never applies to them — and a source that **is** digest-pinned bypasses it regardless of this variable. See `Phlix\Plugins\PluginLoader::assertVerifiedOrOverride()`. |
| `PHLIX_GITHUB_TOKEN`                  | _(unset)_ | GitHub OAuth token seeded into the per-plugin `COMPOSER_HOME/auth.json` (mode `0600`) so `composer install --no-dev` can reach private or rate-limited GitHub repositories. Checked **first**, then `GITHUB_TOKEN`, then `GH_TOKEN`. With none set the token-less path stays fully functional. See `Phlix\Plugins\Installer\ComposerRunner::discoverGithubToken()`. |
| `GITHUB_TOKEN`                        | _(unset)_ | Second-priority fallback for the plugin composer GitHub token. See `PHLIX_GITHUB_TOKEN`. |
| `GH_TOKEN`                            | _(unset)_ | Third-priority fallback for the plugin composer GitHub token. See `PHLIX_GITHUB_TOKEN`. |
| `PHLIX_ANIDB_CACHE_DIR`               | `sys_get_temp_dir()/phlix-plugin-anidb` | Writable directory outside the plugin tree where the AniDB plugin writes its `title_index.json` title-dump cache. The packaged systemd unit exports it as `/var/cache/phlix/anidb` and adds it to `ReadWritePaths`, because `ProtectSystem=strict` would otherwise block the write. Resolution order: constructor argument → the `cache_dir` plugin setting → this variable → `sys_get_temp_dir()`. Read by the AniDB plugin, not by the server itself. |

## Auth

| Variable      | Default                       | Description |
| ------------- | ----------------------------- | ----------- |
| `JWT_SECRET`  | _refused at boot_ | HMAC secret used to sign / verify JWT access and refresh tokens. There is no usable default: boot refuses an unset or weak key — `AuthServicesProvider::assertSecretConfigured()` runs in `start.php` before the workers start and aborts on an empty value, the shipped sentinel, or the publicly-known placeholder family (`change-me`, `secret`, …) in every environment, and on anything shorter than 32 bytes outside development. Generate with `openssl rand -hex 32`. Read by `Phlix\Common\Container\Providers\AuthServicesProvider`. |
| `PHLIX_SIGNED_URL_SECRET` | _derived from `JWT_SECRET`_ | HMAC key for the [signed media URLs](/security/signed-media-urls) that gate the binary/streaming endpoints (`/media/{id}/stream`, `/hls/**`, `/dash/**`, book/audiobook/photo bytes). When unset it is derived from `JWT_SECRET` via a domain-separated HMAC, so a leaked stream token can never be replayed as a JWT (and vice-versa). Set an explicit value to rotate stream tokens independently of JWTs. Read by `Phlix\Auth\SignedUrl::fromEnv()`. |
| `PHLIX_SIGNED_URL_TTL`    | `21600` (6 h)               | Lifetime, in seconds, of a minted signed media URL before it expires. Must be a positive integer. Read by `Phlix\Auth\SignedUrl::fromEnv()`. |
| `PHLIX_COOKIE_INSECURE`   | _unset_                     | Local-dev opt-out that drops the `Secure` flag from the `phlix_session` / `phlix_refresh` auth cookies so they work over a LAN-IP HTTP URL. Must be **exactly `1`** (a string comparison — `true` does not match); with the env unset the admin setting `auth.cookie.insecure` is the stored twin that governs (env-`1` short-circuits ahead of it). `auth.cookie.enabled=false` is the separate master switch that stops cookie emission entirely. Under `PHLIX_ENV=production` the opt-in logs a once-per-worker warning but remains honored — loud, not fatal. **Never set in production.** See [Auth architecture](/dev/auth-architecture). |

## Auth rate limiting

The previously-unlimited auth surfaces (`register`, `refresh`, WebAuthn login
`start`+`finish`, PIN verify, the public JWKS endpoint, WS-connect on `:8097`,
and the S518 quick-connect surfaces plus client telemetry heartbeats) are
rate-limited per surface. HTTP surfaces reply `429 Too Many Requests` with a
`Retry-After` header and body `{"error":"Too Many Requests","code":"rate_limited"}`;
WS-connect rejects the handshake. `login` keeps its own IP-keyed DB-backed limiter
(migration 074) and is not configured here. Read by `config/server.php` →
`rate_limit` and `Phlix\Common\RateLimit\RateLimitProfiles` (shipped in server
`de990be6`).

Each surface's `max` (attempts) and `window` (seconds) are overridable by a pair
of env vars named for the surface. `<SURFACE>` ∈ `REGISTER`, `REFRESH`,
`WEBAUTHN_START`, `WEBAUTHN_FINISH`, `PIN_VERIFY`, `JWKS`, `WS_CONNECT`,
`QUICK_CONNECT_INITIATE`, `QUICK_CONNECT_STATUS`, `QUICK_CONNECT_APPROVE`,
`TELEMETRY_HEARTBEAT`.

| Variable | Default | Description |
| --- | --- | --- |
| `RATE_LIMIT_REGISTER_MAX` / `_WINDOW` | `5` / `600` | Registration attempts per window. |
| `RATE_LIMIT_REFRESH_MAX` / `_WINDOW` | `30` / `60` | Token-refresh attempts per window. |
| `RATE_LIMIT_WEBAUTHN_START_MAX` / `_WINDOW` | `10` / `60` | WebAuthn login-ceremony start attempts per window. |
| `RATE_LIMIT_WEBAUTHN_FINISH_MAX` / `_WINDOW` | `10` / `60` | WebAuthn login-ceremony finish attempts per window. |
| `RATE_LIMIT_PIN_VERIFY_MAX` / `_WINDOW` | `5` / `300` | Profile-PIN verification attempts (`pin_verify`, S81) per window. |
| `RATE_LIMIT_JWKS_MAX` / `_WINDOW` | `120` / `60` | Public JWKS (`/.well-known/jwks.json`) requests per window. |
| `RATE_LIMIT_WS_CONNECT_MAX` / `_WINDOW` | `30` / `60` | WebSocket (`:8097`) connection attempts per window. |
| `RATE_LIMIT_QUICK_CONNECT_INITIATE_MAX` / `_WINDOW` | `10` / `3600` | Quick-connect initiations (`quick_connect_initiate`, S518) per IP per window. |
| `RATE_LIMIT_QUICK_CONNECT_STATUS_MAX` / `_WINDOW` | `120` / `60` | Quick-connect status polls (`quick_connect_status`, S518) per IP per window — token redemption shares this bucket. |
| `RATE_LIMIT_QUICK_CONNECT_APPROVE_MAX` / `_WINDOW` | `30` / `3600` | Quick-connect approvals (`quick_connect_approve`, S518) per **user** per window. |
| `RATE_LIMIT_TELEMETRY_HEARTBEAT_MAX` / `_WINDOW` | `20` / `3600` | Client telemetry heartbeats (`telemetry_heartbeat`, S518) per IP per window. |
| `TRUSTED_PROXIES` | loopback only (CIDRs `127.0.0.0/8`, `::1/128`) | Comma-separated IP/CIDR list of the reverse-proxy hops in front of Phlix. Used to derive the **real** client IP from `X-Forwarded-For`/`X-Real-IP` for rate-limit keys **and the [DLNA IP allowlist](/admin/server-settings#dlna-access-control)**. **Must list every non-loopback proxy hop (nginx/HAProxy)** — otherwise IP-keyed limits bucket every request under the proxy address (or trust a client-forged header), and a non-loopback proxy fronting DLNA makes every request appear to come from the proxy. The stock install fronts Phlix over loopback, so the default is correct. Read by `Phlix\Common\Http\TrustedProxyResolver`. See [Reverse Proxy Configuration](/advanced/reverse-proxy). |

> Register / refresh / WebAuthn / PIN-verify and the quick-connect + telemetry
> surfaces use a **shared DB-backed** limiter (migration
> `085_rate_limit_buckets.sql`) so the budget is truly global across all HTTP
> workers. Quick-connect spans two devices — an unpaired TV initiates and polls, a
> signed-in phone (app) approves — so `quick_connect_initiate` and
> `quick_connect_status` key on IP while `quick_connect_approve` keys on the
> user. JWKS and WS-connect use a worker-local in-memory limiter (JWKS is
> cache-frontable; the `:8097` WS worker runs `count=1`, so per-worker equals
> global there). **Apply migration 085 on deploy.**

## HLS / segment cache

| Variable | Default | Description |
| --- | --- | --- |
| `HLS_MIN_DISK_SPACE_BYTES` | `524288000` (500 MiB) | Free-space floor for the HLS segment-cache directory (`config/server.php` → `hls.min_disk_space_bytes`). When free space on the segment-cache filesystem drops below this, the server sweeps the cache and returns `503` with `Retry-After: 3` rather than failing an encode with `ENOSPC`. |
| `HLS_MAX_CONCURRENT_SEGMENTS` | `8` | Ceiling on concurrent on-demand segment encodes (`config/server.php` → `hls.max_concurrent_segments`). Above it, new segment requests answer fast with `503` + `Retry-After` instead of piling onto the encoder pool. |
| `HLS_CACHE_MAX_BYTES` | `8589934592` (8 GiB) | Budget for the on-disk HLS segment cache (`config/server.php` → `hls.cache_max_bytes`). Over budget, an LRU sweep evicts the coldest segments. |
| `HLS_CACHE_MAX_AGE` | `10800` (3 h) | Idle horizon after which the cache reclaims a watch session's segments (`config/server.php` → `hls.cache_max_age`) — the abandoned-watch cleaner. Raise it (e.g. to `604800`) for perma-warm caches; see the phlix-server README env census. |

## Hub / Pairing (phlix-server)

| Variable                        | Default | Description |
| ------------------------------- | ------- | ----------- |
| `PHLIX_HUB_URL`                 | _unset_ | Base URL of the Phlix Hub to pair with (e.g. `https://hub.example.com`). When set, the server initiates pairing automatically on startup if enrolled. See `Phlix\Hub\HubClient` and `config/hub.php`. |
| `PHLIX_HUB_JWKS_URL`            | _unset_ | URL of the Hub's JWKS endpoint for validating hub-issued JWTs. Typically set automatically during enrollment. See `Phlix\Hub\HubJwtValidator` and `config/hub.php`. |
| `PHLIX_HUB_KEY_PATH`            | _unset_ (resolution chain) | Location of this server's Ed25519 hub-identity key pair. Resolution order (`Phlix\Hub\Ed25519KeyManager::resolveKeyPath()`): (1) the `hub.key_path` config value when set (itself env-sourced via `EnvConfig::nullableText`), (2) this env var — covers the manual-fallback constructors, (3) the **legacy** `config/hub-server-key.pem` if that file exists (so pre-SH-019 pairings keep their identity), (4) the default `var/hub-server-key.pem` — the generator creates the containing directory mode `0700` and writes the key file `0600` atomically. SH-019 removed every default key from the git tree and `.gitignore`s `*.pem` — provision the key with the generator, do not commit one. See `config/hub.php`. |
| `PHLIX_HUB_ENROLLMENT_TOKEN`    | _unset_ | **Documented but not implemented — do not set.** No code in phlix-server reads this variable. Enrollment state lives in the `hub-enrollment.json` file that `Phlix\Hub\HubClient::loadEnrollment()` reads — that loader takes **no env override**, contrary to what earlier revisions of this page claimed. Kept here only so existing scripts know the name is dead; slated for removal from this page. |
| `PHLIX_HUB_HEARTBEAT_INTERVAL`  | `60`    | Interval in seconds between hub heartbeat calls. Must be between 30 and 3600. See `Phlix\Hub\HubClient::startHeartbeatLoop()` and `config/hub.php`. |
| `PHLIX_SUBDOMAIN_AUTO_CLAIM`    | `1`     | When truthy (`1`, `true`, `yes`, `on`) automatically claims a *.phlix.media subdomain from the Hub after enrollment. See `Phlix\Hub\SubdomainClient` and `config/hub.php`. |
| `PHLIX_TLS_ENABLED`            | `1`     | When truthy enables TLS/HTTPS for the server's public hostname. Requires a subdomain to be allocated. See `config/hub.php`. |
| `PHLIX_DOMAIN`                 | _unset_ (`config/hub.php` substitutes `phlix.media` for its own `hub.domain`) | This server's public **authority** — a host, optionally with a port (`media.example.com`, `media.example.com:8443`). No scheme, no path, no trailing dot. `scripts/install.sh --domain <domain>` writes it to the env file the systemd unit reads. Two jobs: (1) the base domain for server subdomains (e.g. `abc12345.phlix.media`) that `config/hub.php` composes into `hub.domain` / `hub.public_url`; (2) the **allowlist for deriving the OAuth2/OIDC `redirect_uri`** — see below. |

### `PHLIX_DOMAIN` and external sign-in

`/auth/oidc/authorize` and `/auth/github/authorize` must send the provider an
**absolute** `redirect_uri`. Phlix builds `<scheme>://<Host><callback path>` from
the request **only** when the request's `Host` equals `PHLIX_DOMAIN` — the port is
part of the comparison, with the scheme's default port (`:443` https, `:80` http)
normalized away on both sides. `Host` is client-supplied, so an unvouched-for value
could otherwise be turned into a `redirect_uri` pointing at an attacker's host.

**It fails closed.** If `PHLIX_DOMAIN` is unset *or* malformed, nothing is derived
and the authorize endpoint answers `503 callback_url_not_configured` — no
`Location`, no cookie, no OAuth state row. A malformed value is treated as
*unconfigured*, never as an allowlist that cannot match: `https://media.example.com/`,
`media.example.com/app`, `media.example.com:`, `media.example.com.`,
`media.example.com:99999`, `media.example.com:https` and whitespace all mean "no
derivation".

The escape hatch is a per-provider **absolute `redirect_uri` setting**, which takes
priority and works with `PHLIX_DOMAIN` unset. Full setup, the misconfiguration
response and when to prefer each option:
[Single Sign-On → Callback URLs and `PHLIX_DOMAIN`](../security/sso-oidc-ldap#callback-urls-and-phlix-domain).

## Hub / Server (phlix-hub)

These environment variables apply when running `phlix-hub` itself (not when the server connects to a hub).

### HTTP worker (`config/server.php`)

| Variable             | Default                       | Description                                                                  |
| -------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| `HUB_HOST`           | `0.0.0.0`                     | Bind address for the Workerman HTTP worker.                                  |
| `HUB_PORT`           | `8800`                        | TCP port the worker listens on.                                              |
| `HUB_WORKERS`        | `2`                           | Number of worker processes Workerman should fork.                            |
| `HUB_WORKERMAN_LOG`  | `<repo>/.logs/workerman.log`  | Path Workerman writes its master-log to. Directory must exist or be writable. |
| `HUB_WS_URL`         | _unset_ (same-origin derivation) | Pin the WebSocket base the hub-served shell dials (emitted as `window.__PHLIX__.wsUrl`). Grammar `ws://`/`wss://` + host + optional port — no path; unlike the server's twin `PHLIX_WS_URL`, bracketed IPv6 literals are not accepted here. Unset/blank or malformed fails **soft** back to same-origin derivation with a log notice. Read by `Phlix\Http\Controllers\SharedUiController`. |
| `HUB_WS_PATH`        | _unset_ (built-in default path) | Absolute socket path the shell dials (emitted as `window.__PHLIX__.wsPath`, grammar `/` + `[A-Za-z0-9._~/-]`), for mounts behind a proxy path prefix. Malformed values fail soft to the built-in default. Twin of the server seam. Read by `Phlix\Http\Controllers\SharedUiController`. |

### Auxiliary listeners (`config/server.php`)

Beyond the HTTP worker on `:8800`, the Hub binds four service sockets, each with
its own port override, an **opt-in** TLS trio, and a **default-off** fail-closed
plaintext mandate:

| Listener | Port (env) | Purpose | TLS opt-in | Plaintext mandate |
| --- | --- | --- | --- | --- |
| Relay (server tunnels) | `8802` (`HUB_RELAY_PORT`) | phlix-server relay tunnels (the `Application` relay site). | `HUB_RELAY_TLS` + `HUB_RELAY_TLS_CERT` / `HUB_RELAY_TLS_KEY` | `HUB_RELAY_REQUIRE_TLS` |
| Client relay | `8803` (`HUB_CLIENT_RELAY_PORT`) | Remote client sockets (`ClientRelayWorker`). | `HUB_CLIENT_RELAY_TLS` + `_CERT` / `_KEY` | `HUB_CLIENT_RELAY_REQUIRE_TLS` |
| SyncPlay relay | `8804` (`HUB_SYNCPLAY_PORT`) | Watch-party clients (`SyncPlayRelayWorker`). | `HUB_SYNCPLAY_TLS` + `_CERT` / `_KEY` | `HUB_SYNCPLAY_REQUIRE_TLS` |
| Federation | `8805` (`HUB_FEDERATION_PORT`) | Hub-to-hub WebSocket (`FederationWorker`). | `HUB_FEDERATION_TLS` + `_CERT` / `_KEY` | `HUB_FEDERATION_REQUIRE_TLS` |

- **TLS tri-state:** only the truthy words (`true`, `1`, `yes`, `on`) put a listener
  on `wss://`; anything else (unset included) serves plaintext `ws://`. Point that
  listener's `_CERT` / `_KEY` vars at the cert and key files.
- **The four `*_REQUIRE_TLS` mandates default `false` (warn-only advisory).**
  Setting one makes its listener **refuse to bind** on plaintext instead of
  logging. The relay mandate (`:8802`, M21) is the one to enable on a public
  Hub: the tunnel carries Ed25519 enrollment material and relayed HTTP in the
  clear and is not fronted by the managed install's HAProxy. Federation (M22)
  stays advisory-by-default because proxy-terminated `:8805` is a documented
  common prod shape; the client-relay and SyncPlay mandates (SH-064) shipped
  under the same estate default-off law — flipping a mandate to on-by-default is
  a whole-topology owner move, both dials and docs together.
- Bind hosts default to `0.0.0.0` and are overridable per listener
  (`HUB_RELAY_BIND`, `HUB_FEDERATION_BIND`, and `HUB_WS_BIND` for the
  client-facing `:8803`/`:8804` pair).
- **Direction asymmetry:** the **server-side dial** switch
  `PHLIX_RELAY_REQUIRE_TLS` (Relay Tunnel section) defaults **ON**, while these
  **hub-side bind** mandates default **OFF**. A hardened pair needs
  `HUB_RELAY_REQUIRE_TLS=true` set explicitly on the Hub.
- A fifth socket, the cross-process RPC channel `HUB_CHANNEL_PORT` (default
  `2206`, `RelayProxyProtocol`), is Hub-internal plumbing with no TLS surface.

### Database (`config/database.php`)

| Variable          | Default       | Description                                       |
| ----------------- | ------------- | ------------------------------------------------- |
| `HUB_DB_HOST`     | `127.0.0.1`   | MySQL host the Hub connects to.                   |
| `HUB_DB_PORT`     | `3306`        | MySQL port.                                       |
| `HUB_DB_USER`     | `phlix_hub`   | MySQL username (unconditional literal default — only the password is gated, see below). |
| `HUB_DB_PASSWORD` | **no usable default outside dev** | MySQL password. Outside the dev/CI paths below, an unset `HUB_DB_PASSWORD` makes the Hub **refuse to boot** with `RuntimeException: No database password configured...`. The `phlix_hub` literal is admitted **only** when `APP_ENV`/`HUB_ENV` normalizes to `dev`/`development`/`local`, when `PHLIX_HUB_ALLOW_DEFAULT_DB_PASSWORD=1`, or under PHPUnit. `scripts/install.sh` generates a random password into `/etc/phlix-hub.env`; set this variable explicitly everywhere else. See `config/database.php`. |
| `HUB_DB_NAME`     | `phlix_hub`   | Database name.                                    |
| `PHLIX_HUB_ALLOW_DEFAULT_DB_PASSWORD` | `0` | Explicit opt-in that admits the `phlix_hub` default password outside dev/CI (deny-by-default; same true/false word grammar as the other env bools). Escape hatch only — the managed path is the `install.sh`-generated secret. Read by `config/database.php`. |

### Auth (`config/auth.php`)

| Variable               | Default   | Description                                                                                                                                  |
| ---------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `HUB_JWT_SECRET`       | (dev fallback) | HMAC-SHA256 secret for issuing JWTs. **Required in production** — must be ≥32 bytes. Falls back to a random per-process secret in dev. |
| `HUB_JWT_ACCESS_TTL`   | `3600`    | Access-token lifetime in seconds (default 1 hour).                                                                                           |
| `HUB_JWT_REFRESH_TTL`  | `604800`  | Refresh-token lifetime in seconds (default 7 days).                                                                                          |
| `HUB_COOKIE_INSECURE`  | _unset_   | Local-dev opt-out dropping the `Secure` flag from the `phlix_hub_token` / `phlix_hub_refresh` auth cookies for LAN-IP HTTP URLs. Exactly `1` or `true`; with the env unset the stored twin (hub setting `auth.cookie.insecure`) governs. Unlike the server, an active opt-in is honored **without** any production warning. Cookie emission itself is governed by the shared master switch `auth.cookie.enabled` (fail-open). See [Auth architecture](/dev/auth-architecture). |

> When `HUB_JWT_SECRET` is unset the outcome depends on the environment: outside `dev`/`local` the Hub **refuses to boot** — `AuthServicesProvider::resolveSecret()` throws `MissingJwtSecretException` before any token is minted. Only `dev`/`local` fall back to a random per-process secret (with a loud warning); its tokens die on every restart and break across workers. The Docker image sidesteps both paths: `docker/docker-entrypoint.sh` persists a generated key to `/var/phlix/config/hub_jwt_secret` when the var is unset. Always set this var explicitly.

### Container caching

| Variable                       | Default | Description                                                                                                                       |
| ------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `PHLIX_HUB_CONTAINER_COMPILE`  | unset   | Mechanically, truthy (`1`, `true`, `yes`, `on`) makes PHP-DI write compiled definitions to `var/cache/container/`. **Do not set:** the Hub's providers still contain compiler-rejected `use`-capturing closures (e.g. in `HubServicesProvider`), so the compiled build cannot complete — the same limitation as `PHLIX_CONTAINER_COMPILE` above. |

## Hub / Arr Integration

Controls Radarr (movies) and Sonarr (series) connectivity for the Hub's media-request system. The Hub uses these to push approved requests into the appropriate Arr instance. Both instances must be reachable from the Hub host and have API v3 enabled.

| Variable | Default | Description |
| --- | --- | --- |
| `HUB_RADARR_URL` | `http://localhost:7878` | Base URL of the Radarr instance (API v3). |
| `HUB_RADARR_API_KEY` | _empty_ | Radarr API key. Generate in Radarr → Settings → General → Security → API Key. |
| `HUB_RADARR_ENABLED` | `0` | When truthy (`1`, `true`, `yes`, `on`) enables Radarr integration. When falsy, movie approvals fail with `approve_failed`. |
| `HUB_SONARR_URL` | `http://localhost:8989` | Base URL of the Sonarr instance (API v3). |
| `HUB_SONARR_API_KEY` | _empty_ | Sonarr API key. Generate in Sonarr → Settings → General → Security → API Key. |
| `HUB_SONARR_ENABLED` | `0` | When truthy (`1`, `true`, `yes`, `on`) enables Sonarr integration. When falsy, series approvals fail with `approve_failed`. |
| `HUB_REQUESTS_AUTO_APPROVE` | `false` | When truthy (`1`, `true`, `yes`, `on`) approves every new media request automatically instead of queueing it for an admin. Boot default for the `requests.auto_approve` hub setting, which Hub Admin → Settings can override at runtime. See [Skipping approval](../hub/requests.md#skipping-approval-auto-approve). |

> **Tip:** Both Arr instances must have at least one quality profile and root folder configured before requests can be approved. The Hub uses the first available profile and root folder automatically.

See [`docs/hub/requests.md`](../hub/requests.md) for the full media-request workflow.

## Relay Tunnel

| Variable                       | Default                            | Description |
| ------------------------------ | ---------------------------------- | ----------- |
| `PHLIX_RELAY_ENABLED`          | `0`                                | When truthy (`1`, `true`, `yes`, `on`) enables the persistent relay tunnel to the Hub. **A stored enrollment auto-enables the tunnel on its own** — once the server is paired with a Hub, the presence of that enrollment is sufficient and this var is not needed (see `RelayConfig::withAutoEnable()`); set it truthy to force the tunnel on without waiting on enrollment. An operator kill-switch (`PHLIX_RELAY_DISABLED` / the persisted `relay-control.json` flag) still wins. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_DISABLED`         | _unset_ (not disabled)             | Operator kill-switch. When truthy (`1`, `true`, `yes`, `on`) the relay-tunnel fork **does not start the tunnel at all** — it overrides a stored enrollment's auto-enable. Read by `Phlix\Hub\RelayTunnelBoot` (via `EnvConfig::boolValue`, E-04 grammar: unset/empty/junk answer not-disabled, values trimmed and case-folded); the persisted twin is the `relay-control.json` flag written by the admin Disable control, and either lever suppresses the boot. When suppressed the fork writes an honest "disabled" state to `relay-tunnel.state.json`, so `/api/v1/health/relay` and the admin relay status report "down, because you disabled it". Takes effect on the next (graceful) reload. See `Phlix\Hub\RelayTunnelBoot` and `Phlix\Hub\RelayStateStore`. |
| `PHLIX_RELAY_HUB_URL`          | `''` (empty)                   | Legacy hub relay endpoint template (config key `relay.hub_wss_url`). The multiplexed tunnel does **not** connect here: the URL is normally derived from the enrollment's `hub_base_url` (`RelayConfig::withAutoEnable()`); this value is used only to derive the hub **host** when no explicit `PHLIX_RELAY_HUB_WS_URL` is set. `{id}` is replaced with the server's UUID from enrollment. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_HUB_WS_URL`       | _empty_ (derived from enrollment)  | Explicit hub server-tunnel WS endpoint (config key `relay.hub_relay_ws_url`). **Highest-precedence override** — when empty the URL is derived from the enrollment's `hub_base_url` at start time. The transport keys off the scheme: a `ws://` URL is plaintext, a `wss://` URL is TLS. If you set a `wss://` URL here, also set `PHLIX_RELAY_TLS=1` so the cert/verify vars apply. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_TLS`              | `false`                            | When truthy (`1`, `true`, `yes`, `on`) the *derived* relay scheme becomes `wss://` and the tunnel connects with TLS. **Default is `false` (plaintext `ws://`)**, mirroring the Hub's `HUB_RELAY_TLS` default — the Hub relay listener (`:8802`) is plaintext unless `HUB_RELAY_TLS=true` is set on the Hub. A TLS relay deploy requires **both** `PHLIX_RELAY_TLS=1` here **and** `HUB_RELAY_TLS=true` on the Hub. Independent of the server's public HTTP TLS. Config key `relay.relay_tls`. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_TLS_VERIFY`       | `true`                             | Whether to verify the Hub's presented relay TLS certificate. Default is secure (on). Set to `0`/`false` to accept a self-signed hub relay cert (`verify_peer=false` + `allow_self_signed=true`, mirroring the Hub's permissive relay server context). Production should use a CA-signed cert and leave verification on. Config key `relay.relay_tls_verify`. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_TLS_CAFILE`       | `/etc/ssl/certs/ca-certificates.crt` | CA bundle used to verify the Hub's relay TLS certificate when `PHLIX_RELAY_TLS_VERIFY` is on. Config key `relay.relay_tls_cafile`. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_TUNNEL_HOSTNAME`  | _empty_                            | Public hostname assigned to this server's relay tunnel (e.g. `my-server.phlix.media`). See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_RECONNECT_DELAY`  | `5`                                | Seconds to wait before attempting to reconnect after the relay tunnel is disconnected. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_PING_INTERVAL`    | `30`                               | Seconds between keep-alive ping frames sent over the relay tunnel. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_PING_TIMEOUT`     | `10`                               | Seconds to wait for a pong response before considering the relay connection dead. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |
| `PHLIX_RELAY_ALLOW_PLAINTEXT`  | `false`                            | When truthy, permits the Hub tunnel to dial a plaintext `ws://` endpoint (warn-only posture). **Subordinate to `PHLIX_RELAY_REQUIRE_TLS`** — that switch now defaults ON and wins, so this override only has effect when the requirement is explicitly opted out (`PHLIX_RELAY_REQUIRE_TLS=0`). See `Phlix\Hub\RelayConfig`. |
| `PHLIX_RELAY_REQUIRE_TLS`      | **ON** (opt-out via `0`)           | Hardening switch read through `EnvConfig::boolOptOut`: unset, empty, or unrecognized values keep TLS **required** (junk values log a warning and still require it); only the explicit false words (`0`, `false`, `no`, `off`) opt out, and the opt-out is announced in the startup log. When on, the relay **refuses plaintext `ws://` hub dials at connect time** and fails closed instead of warning. It **wins over** `PHLIX_RELAY_ALLOW_PLAINTEXT`. The opt-out exists for LAN/lab topologies only: a plaintext tunnel honors the Hub's `X-Phlix-Relay-User` header, so anyone who can reach the socket could impersonate relayed users. Default flipped ON by server `73b7c845` (was warn-only opt-in). Config key `relay.require_tls`. See `Phlix\Hub\RelayConfig` and `config/relay.php`. |

## Port forwarding / remote access

| Variable                     | Default       | Description |
| ---------------------------- | ------------- | ----------- |
| `PHLIX_PORT_FORWARD_AUTO`    | `0`          | When truthy (`1`, `true`, `yes`, `on`) enables automatic port forwarding via UPnP-IGD on startup. **Ships off (default-deny)**: a fresh install never asks the LAN router to publish the port — exposure is an explicit opt-in. See `Phlix\Network\PortForwardService` and `config/port-forward.php`. |
| `PHLIX_EXTERNAL_PORT`        | `32400`      | Port to use for automatic port forwarding. Both external and internal ports use this value by default. See `Phlix\Network\PortForwardService` and `config/port-forward.php`. |
| `PHLIX_EXTERNAL_HTTP_PORT`   | `8080`       | External HTTP port for the web portal when accessed remotely. See `config/port-forward.php`. |
| `PHLIX_EXTERNAL_HTTPS_PORT`  | `8443`       | External HTTPS port for the web portal when accessed remotely. See `config/port-forward.php`. |
| `PHLIX_UPNP_ENABLED`          | `0`          | When truthy enables UPnP-IGD port mapping attempts. **Ships off**: when falsy (the default), only STUN-based external IP detection is used, and NAT-PMP alone does not need this switch. See `Phlix\Network\UpnpIgdClient` and `config/port-forward.php`. |
| `PHLIX_STUN_SERVER`          | `stun.l.google.com` | STUN server hostname for discovering the server's public IP address. See `Phlix\Network\StunClient` and `config/port-forward.php`. |
| `PHLIX_STUN_PORT`            | `19302`       | STUN server port. See `Phlix\Network\StunClient` and `config/port-forward.php`. |

::: warning Port forwarding is opt-in — and its default port does not match the server's
Automatic port forwarding **ships off** (`PHLIX_PORT_FORWARD_AUTO=0`,
`PHLIX_UPNP_ENABLED=0`): a fresh install never asks the router to publish a port.
When you **do** opt in, note that `PHLIX_EXTERNAL_PORT` defaults to `32400` and is
used as **both** the external and the internal port of the UPnP/NAT-PMP mapping —
the router is told to forward WAN `32400` to `<server-lan-ip>:32400`.
phlix-server listens on **`8096`** (`config/server.php` `server.port`), so with
both defaults left alone the mapping points at a port nothing is bound to and
direct remote access will not work.

Set `PHLIX_EXTERNAL_PORT` to the port the server actually listens on:

```bash
PHLIX_EXTERNAL_PORT=8096
```

The same value is what `phlix portforward status` advertises to the Hub as this
server's hostname candidates, so getting it wrong makes those candidates
unreachable too.
:::

## Server

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_PUBLIC_URL` | _unset_ | **Documented but not implemented — do not set.** No code in phlix-server reads this variable (the `Phlix\Server\Core\Application` reference in earlier revisions was false). The server's public authority comes from `PHLIX_DOMAIN` (see the Hub section) and enrollment-derived URLs. |
| `PHLIX_LOG_LEVEL` | per-handler defaults (`info` for the app file, `error` for the error file, `debug` for events/plugins) | **Live since SRV-OPS (2026-10-14).** Lowers or raises the floor of **every** logger handler at once. PSR-3 level names, case-insensitive; `warn` is accepted as an alias of `warning`. An unknown value fails **soft** — the shipped per-handler defaults stay in force, nothing crashes. Application logs live under `.logs/` split by channel. See `config/logger.php` / `Phlix\Common\Logger\StructuredLogger`. |
| `PHLIX_LOG_STDOUT` | _unset_ (off) | **Live.** When truthy, adds a `php://stdout` sink carrying ALL channels on top of the file handlers — the container/systemd-journal friendly switch. See `config/logger.php` and `Phlix\Common\Logger\LogChannels::LOG_STDOUT_ENV`. |
| `PHLIX_WS_URL` | _unset_ (same-origin derivation) | Pin the WebSocket base URL the web shell dials instead of deriving it from the page origin (config seam `window.__PHLIX__.wsUrl`). Accepted grammar: `ws://` or `wss://` + host (or bracketed IPv6) + optional port `1`–`65535` — **no path, query, or userinfo, and no bare `//host`**. Unset/blank keeps the legacy same-origin derivation; a malformed value fails **soft** back to that derivation — the shell never breaks; unlike the hub twin, a rejected value is not logged. The pinned origin is also admitted by the CSP `connect-src` policy. Use it when the socket is fronted on a different host/port than the page. Read by `Phlix\Server\WebPortal\Controllers\SharedUiController::configuredSocketBaseUrl()` (twins: hub `HUB_WS_URL`, see the Hub section). |
| `PHLIX_SSRF_ALLOW_CIDRS` | _empty_ | Comma-separated CIDR list **added to** the SSRF guard's allowlist, overriding its default private-range deny (loopback, `0.0.0.0`/`::`, link-local incl. `169.254.169.254`, RFC1918, CGNAT `100.64.0.0/10`, ULA `fc00::/7`). Set it when a webhook target or plugin-catalog source legitimately lives on a private range. Consulted at admin-config time (webhook create, plugin source add) and on outbound dispatch — never on the media hot path. See `Phlix\Common\Net\SsrfGuard`. |

### Listen endpoints (`Phlix\Server\Runtime\ListenEndpoints`)

These five variables are **live** (wired by SRV-OPS, 2026-10-14) and control
where the Workerman processes bind at boot:

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_HTTP_HOST` | `0.0.0.0` | Bind address of the HTTP worker. |
| `PHLIX_HTTP_PORT` | `8096` | HTTP listen port. Environment takes precedence over `config/server.php` `server.port`. |
| `PHLIX_HTTP_WORKER_COUNT` | `14` | Number of HTTP worker processes; the literal `auto` also means the default. |
| `PHLIX_WS_HOST` | `0.0.0.0` | Bind address of the WebSocket (:8097) worker. |
| `PHLIX_WS_PORT` | `8097` | WebSocket listen port. |

::: warning Correction of an earlier revision of this page
Earlier revisions carried a danger callout asserting `PHLIX_HTTP_PORT` "was
never implemented" and did nothing. **That is no longer true** — since
`ListenEndpoints` shipped, the variable is read at boot with default `8096`.
The `config/server.php` edit and `scripts/install.sh --http-port` routes remain
valid alternatives.
:::

### Job queues

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_JOB_QUEUE_ROOT` | `<repo>/var/jobs` | Root directory for the on-disk job queues (markers, media assets, collections, metadata writes, similarity). Resolution order: **per-queue env > this root > `<repo>/var/jobs/<name>`**. See `Phlix\Config\JobQueuePaths`. |
| `PHLIX_MARKER_JOBS_DIR` | derived | Per-queue override for the marker-detection queue. |
| `PHLIX_MEDIA_ASSET_JOBS_DIR` | derived | Per-queue override for the media-asset queue. |
| `PHLIX_COLLECTION_JOBS_DIR` | derived | Per-queue override for the collection queue. |
| `PHLIX_METADATA_WRITE_JOBS_DIR` | derived | Per-queue override for the metadata-write queue. |
| `PHLIX_SIMILARITY_JOBS_DIR` | derived | Per-queue override for the similarity queue. |

### Container boot behavior

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_MIGRATIONS_STRICT` | **`1` in all shipped images** | Entrypoint-shell only (the PHP runtime never reads it). On a failed — or skipped-because-unconfigured — migration run, `1`/`true`/`yes`/`on` makes the container **refuse to start** with the migration's exit code; falsy boots anyway behind a `PHLIX-MIGRATION-FAILURE` banner. See `docker/docker-entrypoint.sh` and `docker/README.md`. |

## Database

These are the **production runtime** connection parameters. `config/database.php`
reads **every** one of them from the environment, each with a localhost default
that targets a stock single-host install (the `install.sh`-managed `phlix` MySQL
user on `127.0.0.1`). A default install only needs to set `DB_PASSWORD`; override
any of the others when your database is remote or renamed. See `config/database.php`.

| Variable | Default | Description |
| --- | --- | --- |
| `DB_HOST` | `127.0.0.1` | MySQL host consumed by `config/database.php` `connections.mysql.host`. |
| `DB_PORT` | `3306` | MySQL port consumed by `config/database.php` `connections.mysql.port`. |
| `DB_DATABASE` | `phlix` | Database name consumed by `config/database.php` `connections.mysql.database`. Legacy alias: `DB_NAME` (used only when `DB_DATABASE` is unset). |
| `DB_USER` | `phlix` | Database username consumed by `config/database.php` `connections.mysql.username`. Legacy alias: `DB_USERNAME` (used only when `DB_USER` is unset). |
| `DB_PASSWORD` | _empty_ | Database password consumed by `config/database.php` `connections.mysql.password` via `getenv('DB_PASSWORD')`. Set this on every non-dev install. |
| `DB_POOL_ENABLED` | `1` | The per-worker coroutine connection pool is **on by default** (Stream Quality/ABR step S9): each coroutine leases its own connection so independent queries within a worker run in parallel instead of serialising on one shared socket. Set `DB_POOL_ENABLED=0` (or `false`/`no`/`off`) to opt back into the single-connection mutex path. See `config/database.php`. |
| `DB_POOL_SIZE` | `8` | Per-worker connection-pool ceiling while `DB_POOL_ENABLED` is on (the default). The server-wide max is roughly (worker count × pool size); keep it under MySQL `max_connections`. See `config/database.php`. |
| `PHLIX_REQUIRE_DB_CREDENTIALS` | `0` | Legacy explicit-strictness alias (read with `filter_var(..., FILTER_VALIDATE_BOOLEAN)`). When truthy **and** `PHLIX_ENV=production`, forces the empty/missing-`DB_PASSWORD` refusal even when `PHLIX_ALLOW_EMPTY_DB_PASSWORD` is on (both set → refuse — it **outranks** the opt-out). Outside production the credential-guard block in `config/database.php` is never entered, so this alias arms nothing on dev/staging hosts whatever it is set to. |
| `PHLIX_ALLOW_EMPTY_DB_PASSWORD` | `0` | When truthy, restores the historic **warn-only** posture for the production-tier credential guard: an *unset* `DB_PASSWORD` logs a startup warning instead of refusing, and an explicitly-empty value stays silent (escape hatch for containers injecting credentials through another channel — leave unset on real installs). Overridden by `PHLIX_REQUIRE_DB_CREDENTIALS=1`. See `config/database.php`. |

> **Production refusal is fatal by default (platform-037).** When `PHLIX_ENV` is
> exactly `production`, `config/database.php` refuses to boot on an **unset or
> explicitly empty** `DB_PASSWORD` (`RuntimeException`) — the shipped Docker
> entrypoint sets `PHLIX_ENV=production`, so containerized installs must carry a
> password. Dev/test/CI paths are unchanged. The guard arms only on the exact
> string `production` (SH-024 posture note), unlike the broader environment reads
> used by the auth providers — deliberate for now, not yet unified.

> **Test overrides:** `phpunit.xml`'s `<env>` block overrides these same `DB_*`
> vars for the integration test suite (e.g. `DB_DATABASE=phlix_test`,
> `DB_USER=root`, plus `APP_ENV=testing`). Those values apply **only** when
> running the test suite — they are not the production defaults shown above.

### `PHLIX_DATABASE_*` aliases

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_DATABASE_HOST` | `127.0.0.1` | MySQL host; maps to `config/database.php` `connections.mysql.host`. |
| `PHLIX_DATABASE_PORT` | `3306` | MySQL port; maps to `config/database.php` `connections.mysql.port`. |
| `PHLIX_DATABASE_NAME` | `phlix` | Database name; maps to `config/database.php` `connections.mysql.database`. |
| `PHLIX_DATABASE_USER` | `phlix` | Database username; maps to `config/database.php` `connections.mysql.username`. |
| `PHLIX_DATABASE_PASSWORD` | _empty_ | Database password. Alias for the `DB_PASSWORD` env var consumed by `config/database.php`. Prefer setting `DB_PASSWORD` to avoid confusion. |

## Theme music

Controls the theme-audio pass of the metadata scan (feature M3): local Emby/Kodi-style
`theme.mp3` / `theme.mp4` / `theme.ogg` files are found first, with a TheTVDB →
Plex theme-music-archive fallback for series. A hit is stored as
`metadata_json.theme_audio_url`; every miss degrades to "no theme audio" and never
fails the scan. Movies resolve from local files only. Read by `config/theme_music.php`
→ `Phlix\Media\Metadata\ThemeMusic\ThemeMusicResolver`.

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_THEME_MUSIC_ENABLED` | **on** | Master switch. Unset or empty defaults to on; only the truthy words (`1`, `true`, `yes`, `on`) keep it enabled — any other value, including unrecognized ones, disables the pass. |
| `PHLIX_THEME_MUSIC_SOURCE` | `local_then_plex` | Where theme audio may come from: `local_then_plex` (local files first, remote series fallback), `local_only` (never contacts the remote archive), or `off`. Unset or unrecognized values fall back to `local_then_plex`. |
| `PHLIX_THEME_MUSIC_CACHE_DIR` | `<repo>/var/theme-music` | Writable directory for downloaded remote theme audio. |
| `PHLIX_THEME_MUSIC_TIMEOUT` | `8` | Timeout in seconds for the remote archive fetch. Must be a positive integer; anything else uses `8`. |

## Transcoding / Hardware acceleration

| Variable | Default | Description |
| --- | --- | --- |
| `PHLIX_HWACCEL` | — | **Documented but not implemented — do not set.** No code in phlix-server reads this variable (verified against current source; earlier revisions of this page described a value set that never existed). Hardware acceleration is auto-detected via `php bin/phlix hwaccel:probe`; pin a specific accelerator with **`PREFERRED_ACCELERATOR`** (default empty = auto; see `config/transcoding.php` and the phlix-server README env census). |

## Timezone

| Variable | Default | Description |
| --- | --- | --- |
| `TZ` | system TZ | PHP `date_default_timezone_set()` value. Controls timestamps in logs and EPG data. Set to your local timezone (e.g. `America/New_York`, `Europe/London`). |

> The production database credentials live in `config/database.php`
> (which reads `DB_PASSWORD` from the environment via `getenv('DB_PASSWORD')`).
