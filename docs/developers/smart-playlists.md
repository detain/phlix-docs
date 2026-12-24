---
title: Smart Playlists Developer Guide
description: How smart playlists derive membership from JSON DSL rules evaluated against the media library
---

# Smart Playlists Developer Guide

**Since:** phlix-ui 0.14.0

Smart playlists populate from JSON DSL rules evaluated against the media library. Unlike manual playlists, their membership is derived from the rules rather than curated by hand.

::: warning Evaluation is request-driven, not automatic
`SmartPlaylistEngine::evaluateOnScan()` is reached from `CollectionManager::refreshSmartCollection()`
(itself reached from the **live** `POST /api/v1/collections/{id}/refresh`; the standalone
smart-playlist endpoints below are unrouted — see [API Endpoints](#api-endpoints)) — i.e. when
something asks for it. It is **not** triggered by a library scan, and it is not triggered by a folder-watch cycle: nothing calls `FolderWatcher::checkForChanges()` in production, so the `LibraryUpdated` event below is never dispatched, and `SmartPlaylistRefreshHandler::register()` — which is what would subscribe the handler to it — has no caller either. See [Scan triggering](/libraries/movies#scan-triggering).
:::

## Architecture

```text
┌─────────────────────────────────────────────────────────────┐
│                    Smart Playlist System                     │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌─────────────┐    ┌──────────────┐    ┌────────────────┐  │
│  │  Router     │───▶│ Controller   │───▶│ Repository     │  │
│  │  (HTTP API) │    │ (CRUD+       │    │ (MySQL CRUD)   │  │
│  │             │    │  Preview)    │    │                │  │
│  └─────────────┘    └──────────────┘    └────────────────┘  │
│                            │                    │            │
│                            ▼                    │            │
│                     ┌──────────────┐            │            │
│                     │   Engine      │◀───────────┘            │
│                     │ (Evaluate    │                         │
│                     │  Rules)       │                         │
│                     └──────────────┘                         │
│                            ▲                                 │
│                            │                                 │
│  ┌─────────────┐    ┌──────────────┐    ┌────────────────┐  │
│  │ Folder      │───▶│ Refresh      │───▶│ Listener       │  │
│  │ Watcher     │    │ Handler      │    │ Registry       │  │
│  │             │    │              │    │ (PSR-14)       │  │
│  └─────────────┘    └──────────────┘    └────────────────┘  │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## JSON DSL Rule Format

The rule DSL mirrors Plex/Emby's smart playlist structure for familiarity:

```json
{
  "logic": "and",
  "rules": [
    { "field": "genre", "op": "contains", "value": "Drama" },
    { "field": "year", "op": "gt", "value": 2010 },
    {
      "logic": "or",
      "rules": [
        { "field": "rating", "op": "gte", "value": 8.0 },
        { "field": "criticScore", "op": "gte", "value": 85 }
      ]
    }
  ]
}
```

### Field Names

Fields map to `metadata_json` keys in media items:
- `genre` - Genre(s) as string or array
- `year` - Release year
- `rating` - Content rating (G, PG, etc.)
- `criticScore` - Critic review score
- `title` - Media title
- `studio` - Production studio
- `director` - Director name
- `actor` - Actor names
- `addedAt` - Library add timestamp

## Operators

| Operator | Description | Value Type |
|----------|-------------|------------|
| `equals` | Exact match (case-sensitive) | string, int, float |
| `notEquals` | Not equal | string, int, float |
| `contains` | Substring match | string |
| `notContains` | No substring | string |
| `gt` | Greater than | int, float |
| `gte` | Greater than or equal | int, float |
| `lt` | Less than | int, float |
| `lte` | Less than or equal | int, float |
| `between` | Range (inclusive) | array [lo, hi] |
| `in` | Set membership | array |
| `notIn` | Not in set | array |
| `startsWith` | String prefix | string |
| `endsWith` | String suffix | string |

## Adding New Operators

To add a new operator:

1. **Add method to `RuleOperators`:**
   ```php
   public static function myOperator(mixed $itemValue, mixed $ruleValue): bool
   {
       // Implementation
   }
   ```

2. **Register in `SmartPlaylistEngine::evaluateRule`:**
   ```php
   'myOperator' => RuleOperators::myOperator($itemValue, $ruleValue),
   ```

3. **Add tests to `RuleOperatorsTest`**

4. **Update this documentation**

## API Endpoints

::: warning The standalone CRUD surface is NOT routed
The handlers below exist (`SmartPlaylistController`), and `Router::smartPlaylists()`
would register them — but that helper is **never called** by the application, so
`/api/v1/smart-playlists` answers `404` on a shipped server (see `phlix-server`
`src/Server/Http/Router.php` — "There is NO live /api/v1/smart-playlists surface").
The **live** smart surface is the collections trio wired in
`src/Server/Core/Application.php`:

| Method | Endpoint | Status |
|--------|----------|--------|
| `POST` | `/api/v1/collections/{id}/refresh` | **Live** — re-evaluates the smart rules of the collection's bound `smart_playlist_id` |
| `GET` | `/api/v1/collections` (+ `/{id}`) | **Live** — carries `smart_playlist_id` on the collection payload |
| `POST` | `/api/v1/collections` | **Live** — accepts `smart_playlist_id` at create time |

`smart_playlist_id` rows are therefore created out-of-band (database or tooling);
the table carries no per-owner column today. Do not build clients against
`/api/v1/smart-playlists` — it is not shipped. The endpoint table below documents
the unrouted handlers as design reference only.
:::

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/smart-playlists` | List all smart playlists — **unrouted** |
| POST | `/api/v1/smart-playlists` | Create smart playlist — **unrouted** |
| GET | `/api/v1/smart-playlists/{id}` | Get playlist details — **unrouted** |
| PUT | `/api/v1/smart-playlists/{id}` | Update playlist — **unrouted** |
| DELETE | `/api/v1/smart-playlists/{id}` | Delete playlist — **unrouted** |
| POST | `/api/v1/smart-playlists/{id}/preview` | Preview rules against library — **unrouted** |

### Create Example (unrouted design reference — will 404 today)

```bash
curl -X POST /api/v1/smart-playlists \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Drama Collection",
    "library_id": "lib-123",
    "rules_json": "{\"logic\":\"and\",\"rules\":[{\"field\":\"genre\",\"op\":\"contains\",\"value\":\"Drama\"}]}",
    "limit": 20,
    "sort_by": "rating",
    "sort_desc": true
  }'
```

### Preview Example (unrouted design reference — will 404 today)

```bash
curl -X POST /api/v1/smart-playlists/{id}/preview \
  -H "Content-Type: application/json" \
  -d '{
    "rules_json": "{\"logic\":\"and\",\"rules\":[{\"field\":\"year\",\"op\":\"gt\",\"value\":2020}]}",
    "limit": 10
  }'
```

## Database Schema

```sql
CREATE TABLE smart_playlists (
    id CHAR(36) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    library_id CHAR(36) NOT NULL,
    rules_json JSON NOT NULL,
    `limit` INT DEFAULT 0,
    sort_by VARCHAR(32) DEFAULT 'addedAt',
    sort_desc TINYINT(1) DEFAULT 1,
    created_at DATETIME,
    updated_at DATETIME,
    INDEX idx_smart_pl_library (library_id)
);
```

## Evaluation Algorithm

1. Parse JSON DSL into `RuleNode` tree via `buildFromDsl()`
2. For each media item in library:
   - Recursively evaluate node tree
   - AND nodes: all children must match
   - OR nodes: at least one child must match
   - NOT nodes: invert child result
   - RULE nodes: apply operator to field value
3. Apply sorting (random shuffles in place)
4. Apply limit (slice to N items)

## Events

### LibraryUpdated

Intended to be fired when the folder watcher detects library changes. **It is never
dispatched in production** — its only construction site is
`FolderWatcher::dispatchLibraryUpdated()`, reachable only from
`FolderWatcher::checkForChanges()`, which has no caller. Treat the shape below as the
contract for the event, not as something you can rely on receiving:

```php
final class LibraryUpdated
{
    public function __construct(
        public readonly string $libraryId,
        public readonly string $path,
        public readonly \DateTimeImmutable $occurredAt = new \DateTimeImmutable(),
    ) {}
}
```

## Collections (Phase H.2 — shipped)

H.2 introduced collections that can combine smart playlists and manual selections —
this has since shipped (see [Collections](/developers/collections) for the ownership
law). A `SmartPlaylistChanged` event for collection synchronization is still future
work.

## Testing

Run all playlist tests:

```bash
./vendor/bin/phpunit --testsuite Unit tests/Unit/Playlists/
./vendor/bin/phpunit tests/Integration/Playlists/
```

Coverage target: ≥85% on `SmartPlaylistEngine`, `RuleNode`, `RuleOperators`, `SmartPlaylistRepository`.
