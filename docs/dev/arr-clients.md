---
title: Arr API clients developer guide
description: How Phlix talks to Sonarr, Radarr, Prowlarr, and Bazarr over their REST APIs, and why these classes are the shared zero-I/O exception
---

# Arr API clients developer guide

::: info
The `Arr/` classes are the sole exception to the `phlix-shared`
"Zero I/O" policy. They perform real HTTP calls (via an injectable transport, curl by default) because they model
cross-repository integration for media indexers (Sonarr, Radarr, Prowlarr,
Bazarr). `TrashGuidesProvider` additionally performs an optional local
`config/trash_guides.php` read — a filesystem `include` that resolves inside
the package's own root (see its section below). See
[`phlix-shared/AGENTS.md`](https://github.com/detain/phlix-shared/blob/main/AGENTS.md)
for the full rationale.
:::

## Overview — Arr API Clients

Phlix integrates with four *arr* applications via their REST APIs — Sonarr and Radarr
at their **v3** surface, Prowlarr and Bazarr at their **v1** surface (each app's own
API version; see the per-client tables below):

| Application | Role | Default port |
|------------|------|--------------|
| **Sonarr** | TV series management (monitoring, search, download) | 8989 |
| **Radarr** | Movie management (monitoring, search, download) | 7878 |
| **Prowlarr** | Indexer management (handles multiple indexer APIs) | 9696 |
| **Bazarr** | Subtitle management (search, download subtitles) | 6767 |

The ten classes in `src/Arr/` plus the two in `src/Arr/Transport/` (twelve in
all) live under the `Phlix\Shared\Arr` namespace and ship in the
`detain/phlix-shared` Composer package.

## The classes

Ten files sit directly in `src/Arr/`: `ArrClientInterface`, `AbstractArrClient`,
`SonarrClient`, `RadarrClient`, `ProwlarrClient`, `BazarrClient`, `SyncResult`,
`TrashGuidesProvider`, `ArrClientFactory` and `SecretRedactor`. The `Transport/`
subdirectory adds `ArrTransportInterface` and `CurlArrTransport`.

### `ArrClientInterface` (`ArrClientInterface.php`)

Common contract implemented by Sonarr and Radarr clients. Defines four methods:

```php
interface ArrClientInterface
{
    public function getQueue(): array;              // paginated `{records, page, pageSize, totalRecords}`
    public function getQualityProfiles(): array;     // `array<int, array<string, mixed>>`
    public function getTagList(): array;            // `array<int, array<string, mixed>>`
    public function testConnection(): bool;        // hits /api/v3/system/status
}
```

Sonarr and Radarr share this interface. Prowlarr and Bazarr are separate
because they serve different purposes and do not expose quality profiles
or tag lists in the same way.

---

### `SonarrClient` (`SonarrClient.php`)

Implements `ArrClientInterface`. Wraps the Sonarr v3 API through the `ArrTransportInterface` seam (default `CurlArrTransport`).

**Key methods beyond the interface:**

| Method | Description |
|--------|-------------|
| `getSeries()` | All tracked series |
| `getSeriesById(int $sonarrSeriesId)` | Single series |
| `getEpisodeFile(int $episodeId)` | Episode file metadata |
| `getWantedMissing(int? $startSeason)` | Missing episodes (wanted) |
| `addSeries(int $tvdbId, int $qualityProfileId, string $rootFolder, ?string $monitor = 'all', ?string $title = null)` | Add one series to Sonarr. POSTs the v3 resource shape: `rootFolderPath`, `monitored`, `addOptions.monitor`, `addOptions.searchForMissingEpisodes`, optional `title` |
| `triggerDownload(int $episodeId): bool` | Force search for a specific episode |
| `testConnection(): bool` | Returns `true` if `/api/v3/system/status` returns a `version` key |

---

### `RadarrClient` (`RadarrClient.php`)

Implements `ArrClientInterface`. Wraps the Radarr v3 API through the `ArrTransportInterface` seam (default `CurlArrTransport`).

**Key methods beyond the interface:**

| Method | Description |
|--------|-------------|
| `getMovies()` | All tracked movies |
| `getMovieById(int $radarrId)` | Single movie |
| `getCustomFormats()` | All custom formats |
| `createCustomFormat(array $payload): int` | Create a custom format, return its ID |
| `updateCustomFormat(int $id, array $payload): bool` | Update a custom format |
| `deleteCustomFormat(int $id): bool` | Delete a custom format |
| `createQualityProfile(array $payload): int` | Create a quality profile |
| `updateQualityProfile(int $id, array $payload): bool` | Update a quality profile |
| `addMovie(int $tmdbId, int $qualityProfileId, string $rootFolder, bool $monitored = true, ?string $title = null)` | Add one movie to Radarr. POSTs the v3 resource shape: `rootFolderPath`, `monitored`, `addOptions.monitor` (`movieOnly`/`none`), `addOptions.searchForMovie`, optional `title` |
| `triggerDownload(int $movieId): bool` | Force search for a specific movie |
| `testConnection(): bool` | Returns `true` if `/api/v3/system/status` returns a `version` key |

---

### `ProwlarrClient` (`ProwlarrClient.php`)

Standalone client (does **not** implement `ArrClientInterface`). Wraps the
Prowlarr v1 API through the `ArrTransportInterface` seam (default `CurlArrTransport`).

| Method | Description |
|--------|-------------|
| `getIndexers()` | All configured indexers |
| `getIndexerStats(int $indexerId)` | Statistics for one indexer |
| `getHealth()` | Health check results |
| `triggerReindexerCheck(int $indexerId): bool` | Re-trigger indexer check |
| `testConnection(): bool` | Returns `true` if `/api/v1/system/status` returns a `version` key |

---

### `BazarrClient` (`BazarrClient.php`)

Standalone client (does **not** implement `ArrClientInterface`). Wraps the
Bazarr v1 API through the `ArrTransportInterface` seam (default `CurlArrTransport`).

| Method | Description |
|--------|-------------|
| `getSubtitles(string $sonarrSeriesId, ?int $episodeFileId)` | Subtitles for a series/episode |
| `getSubtitleLanguages(string $videoFilePath)` | Available subtitle languages for a file |
| `downloadSubtitle(string $videoFilePath, string $languageCode): array` | Download a subtitle |
| `getLanguages()` | All configured subtitle languages |
| `testConnection(): bool` | Returns `true` if `/api/v1/system` returns a `version` or `bazarr` key |

---

### `SyncResult` (`SyncResult.php`)

Value object (no I/O) representing the outcome of a TRaSH-Guides sync
operation.

```php
readonly class SyncResult
{
    public function __construct(
        public readonly int $customFormatsAdded,
        public readonly int $customFormatsUpdated,
        public readonly int $qualityProfilesAdded,
        public readonly int $qualityProfilesUpdated,
        public readonly string $version,           // git SHA
        public readonly DateTimeImmutable $syncedAt,
    );

    public function getTotalCustomFormatsChanged(): int;
    public function getTotalQualityProfilesChanged(): int;
    public function getTotalChanges(): int;
    public function isEmpty(): bool;
    public function toArray(): array;           // for serialization
}
```

---

### `TrashGuidesProvider` (`TrashGuidesProvider.php`)

Fetches and parses TRaSH-Guides quality profiles and custom formats JSON from
GitHub raw URLs. **This class performs real HTTP I/O** — it is the only other
I/O class besides the four clients and the bundled cURL transport.

Features:
- 24-hour static cache (`CACHE_TTL_SECONDS = 86400`). Known limitation: the
  three static caches share one timestamp, so worst-case staleness is ~2× the
  TTL, and `clearCache()` on one instance flushes the statics but not another
  instance's memo until its next genuinely-expired check.
- `clearCache()` to force a refresh
- `getQualityProfiles()`, `getCustomFormats()`, `getVersion()`
- Optional local override: an `include` of `config/trash_guides.php` resolving
  inside the package's own root (`vendor/detain/phlix-shared/config/`). The
  package ships no `config/` directory, so the override is only reachable by
  creating that file in the vendor tree; otherwise the built-in defaults apply.

**Inert by default — read this before relying on it.** The built-in fallback
URLs point at two *consolidated* TRaSH-Guides files
(`radarr-collection-of-custom-formats.json` and
`radarr-setup-quality-profiles-parent.json`) under a `main` branch that does
not exist upstream — the repo's default branch has always been `master`, and
zero commits have ever touched either filename. The provider's fetch also does
not assert the final HTTP status, so a 404's error body falls through to the
JSON parser and the data methods throw `RuntimeException`
(`Invalid JSON response from TRaSH-Guides`). The default posture is fail
closed, not graceful: consumers who want live data must supply
`custom_formats_url` / `quality_profiles_url` pointing at files that exist.
The config default `enabled => false` is read by nothing in the class (a
phantom knob tracked by finding phlix-shared-009), and neither is
`auto_sync_interval`; only the two `*_url` keys have behavior in this class.
Fetch legs enforce https-only at every redirect hop (`MAX_REDIRECT_HOPS = 5`
manual walk), cap responses at 32 MiB, and attach wrapper warnings via a
restored error handler. The full forensics — probed refs and the upstream
per-file layout — live in the class header docblock, which ships in the
Composer dist (see the distribution note at the end of this guide).

---

### `AbstractArrClient` (`AbstractArrClient.php`)

Shared base class of the four clients. It performs all HTTP I/O through an
`ArrTransportInterface` (injected, or the bundled `CurlArrTransport` when none is
given; building the default requires `ext-curl`), builds headers, maps non-2xx
statuses to errors, and does not follow redirects.

### `SecretRedactor` (`SecretRedactor.php`)

Final static utility that replaces API keys with `***` in log and exception
messages (longest secret first). Used in the clients' catch blocks so keys never
reach logs.

### `ArrTransportInterface` and `CurlArrTransport` (`Transport/`)

```php
interface ArrTransportInterface
{
    /** @return array{status:int, body:string} */
    public function request(string $method, string $url, array $headers, ?string $body): array;
}
```

Implementations return the status and raw body without throwing on non-2xx, and
may throw on genuine transport failure (DNS, refused, timeout). `CurlArrTransport`
is the only bundled implementation and is blocking.

**Async-injection posture.** Event-loop consumers (Workerman/Webman) should inject
a non-blocking transport (for example one backed by `workerman/http-client`) so a
slow *arr instance cannot stall the worker. The one exception is phlix-hub, which
keeps the default `CurlArrTransport`: its Swoole worker start installs a *curated*
runtime-hook mask that **drops the curl hooks**, so on Hub workers `curl_exec` is
an ordinary blocking syscall. Running the default transport there is an
adjudicated, tolerated worker stall (bounded by the request timeout, several calls
deep on the admin approve chain) — not a coroutine-friendly property; the
async-injection law above stands everywhere else. The bundled default serializes
on one process-wide shared cURL handle and fail-louds if a transfer is already in
flight, because an overlapping call would corrupt the live transfer on a
curl-hooked runtime.
`TrashGuidesProvider` is outside this seam: it does its own blocking stream fetches
and has nothing to inject.

---

### `ArrClientFactory` (`ArrClientFactory.php`)

Factory that builds `SonarrClient` or `RadarrClient` from a configuration
array. Returns `null` if the target is disabled or has an empty API key.

```php
class ArrClientFactory
{
    /**
     * @param array{
     *     sonarr?: array{url?: string, api_key?: string, enabled?: bool},
     *     radarr?: array{url?: string, api_key?: string, enabled?: bool}
     * } $config
     * @param ArrTransportInterface|null $transport propagated to every created
     *     client; null selects the default CurlArrTransport
     */
    public function __construct(
        private readonly array $config,
        private readonly ?ArrTransportInterface $transport = null
    ) {}

    public function createSonarrClient(?LoggerInterface $logger = null): ?SonarrClient;
    public function createRadarrClient(?LoggerInterface $logger = null): ?RadarrClient;
}
```

> Prowlarr and Bazarr are not yet wired through `ArrClientFactory`. Direct
> instantiation with `new ProwlarrClient($url, $apiKey)` /
> `new BazarrClient($url, $apiKey)` is currently required.

---

## Configuration — Arr API Clients

```php
// config/arr.php  (read by ArrClientFactory)
return [
    'sonarr' => [
        'enabled' => true,
        'url'     => 'http://localhost:8989',
        'api_key' => 'your-sonarr-api-key',
    ],
    'radarr' => [
        'enabled' => true,
        'url'     => 'http://localhost:7878',
        'api_key' => 'your-radarr-api-key',
    ],
];
```

Pass this array to `ArrClientFactory`, then call the factory methods to
obtain client instances. All four clients share one constructor shape:

```php
public function __construct(
    string $baseUrl,
    string $apiKey,
    ?LoggerInterface $logger = null,                 // optional, 3rd position
    int $timeout = 30,
    ?ArrTransportInterface $transport = null,        // null → bundled CurlArrTransport
    int $connectTimeout = 5
)
```

`$timeout` and `$connectTimeout` are forwarded to the default transport only —
an injected transport owns its own timing. An `http://` base URL is accepted
but logs a warning: the `X-Api-Key` header then travels in clear text.

```php
$factory = new ArrClientFactory($config['arr'] ?? []);

$sonarr = $factory->createSonarrClient($logger);
if ($sonarr !== null) {
    $profiles = $sonarr->getQualityProfiles();
}
```

### TRaSH-Guides configuration

`TrashGuidesProvider` reads `config/trash_guides.php` if present — the path
resolves inside the package's own root (`vendor/detain/phlix-shared/config/`),
which the package does not ship, so in practice the built-in defaults apply
unless you create that file in the vendor tree. An included file must return
an array or construction fails loud with a `RuntimeException` naming the path
and the actual type. Only two keys are read by the class —
`custom_formats_url` and `quality_profiles_url`:

```php
// config/trash_guides.php — shape of the override
return [
    // Read by NOTHING in TrashGuidesProvider (server-side contract surface;
    // the built-in default is `false` and acts as a phantom knob — finding
    // phlix-shared-009):
    'enabled'            => true,
    'auto_sync_interval' => 86400,             // 24 h — likewise unread here
    // The two keys the class consumes. Point these at files that exist:
    // the built-in defaults name consolidated `main`-branch JSONs that do
    // not exist upstream (see the provider section above), and every hop of
    // a fetched URL must be https://.
    'custom_formats_url'   => 'https://example.org/radarr-collection-of-custom-formats.json',
    'quality_profiles_url' => 'https://example.org/radarr-setup-quality-profiles-parent.json',
];
```

Without the file, the built-in defaults are
`https://raw.githubusercontent.com/TRaSH-Guides/Guides/main/docs/json/radarr/radarr-collection-of-custom-formats.json`
and
`https://raw.githubusercontent.com/TRaSH-Guides/Guides/main/docs/json/radarr/radarr-setup-quality-profiles-parent.json`
— inert, as documented above.

---

## Error Handling

All four clients throw `RuntimeException` in three bands.

**Construction-time** (`AbstractArrClient::__construct`):

| Condition | Message pattern |
|-----------|----------------|
| `baseUrl` scheme is not `http`/`https` | `Invalid baseUrl scheme "{scheme}": must be http or https` |
| API key contains CR or LF | `API key must not contain CR or LF — it would inject a malformed X-Api-Key header.` |
| `ext-curl` missing and no transport injected | `The bundled default *arr transport requires the PHP curl extension (ext-curl): install it or inject an ArrTransportInterface implementation.` |

**Request-time** — a non-empty 2xx body must decode to a JSON array; an
empty body returns `[]`:

| Condition | Message pattern |
|-----------|----------------|
| HTTP 401 | `<App> API authentication failed (401)` |
| HTTP 404 | `<App> API resource not found (404): <path>` |
| HTTP ≥ 400 | `<App> API error: HTTP <code>` plus a capped single-line body excerpt, `SecretRedactor`-redacted before the cap |
| HTTP ≥ 300 (redirects are never followed) | `<App> API redirect not followed (HTTP <code>): <path>` |
| Body decodes to a non-array | `Invalid JSON response from <App>` |
| Request body `json_encode` fails | `json_encode failed for <App> request body` |

**Default-transport failures** (`CurlArrTransport`), which surface through the
request path. An injected transport must return non-2xx statuses without
throwing and may throw only on genuine transport failure:

| Condition | Message pattern |
|-----------|----------------|
| Genuine cURL error | `cURL error: {message}` (libcurl errno carried as the exception code) |
| Empty URL / empty method passed to the transport | `CurlArrTransport: empty request URL` / `CurlArrTransport: empty request method` |
| A second transfer attempted while one is in flight on the process-wide handle | `CurlArrTransport: refusing to start a transfer — one is already in flight on the process-wide shared handle ...` (shared-handle law) |
| `curl_init()` fails | `curl_init() failed` |
| Response exceeds the byte cap | `cURL response exceeded the {maxResponseBytes}-byte cap` |

`testConnection()` and `triggerDownload()` / `triggerReindexerCheck()` are
the only methods that swallow exceptions — they return `false` instead.

**Always wrap I/O calls in try/catch** unless you are using those
lower-risk convenience methods.

```php
use Phlix\Shared\Arr\RadarrClient;
use Psr\Log\NullLogger;

$client = new RadarrClient('http://localhost:7878', 'your-key', new NullLogger());

try {
    $movies = $client->getMovies();
} catch (RuntimeException $e) {
    // log and fall back
    $logger->error('Radarr unavailable: ' . $e->getMessage());
    $movies = [];
}
```

---

## Distribution note — forensics visibility {#distribution-note-forensics-visibility}

`phlix-shared`'s `composer.json` excludes `AGENTS.md`, `CHANGELOG.md`, and
`CALIBER_LEARNINGS.md` from the Composer archive, so a
`composer require detain/phlix-shared` consumer never receives them — they
exist in the git checkout only. That is deliberate, and it carries a duty:
consumer-facing operational forensics (the TRaSH-Guides inert-defaults
posture above, the shared-handle law, the Hub runtime-hook truth) must live
in **shipped surfaces** — the class docblocks under `src/` and this published
guide — not only in the excluded files. When you correct or extend a note
like those, write it where a dist consumer can actually read it.

## Architecture note — why I/O in phlix-shared {#architecture-note-why-i-o-in-phlix-shared}

The `phlix-shared` package maintains a **"Zero I/O" policy**: no filesystem
reads, no network calls, no database, no logging side-effects. It ships
_only_ interfaces and value objects.

The `Arr/` classes are an explicit exception to this rule. The rationale:

1. **Cross-repo integration point.** Both `phlix-server` and the
   `phlix-hub` daemon need to talk to Sonarr/Radarr/Prowlarr/Bazarr.
   Putting the client classes in `phlix-shared` avoids duplicating HTTP
   integration logic across two repositories.
2. **Typed DTOs for responses.** `SyncResult` and the paginated queue
   response shapes are genuine shared contracts, not server-specific.
3. **A pluggable transport, curl by default.** HTTP goes through
   `ArrTransportInterface`; the bundled `CurlArrTransport` uses `ext-curl` (no
   Guzzle, no Httplug), keeping the dependency footprint minimal, while
   consumers may inject their own (async) transport.

> A future refactor may extract the I/O classes into a new
> `phlix-arr-client` package, leaving `phlix-shared` entirely I/O-free.
> Track this in the [phlix issue tracker](https://github.com/detain/phlix/issues).
