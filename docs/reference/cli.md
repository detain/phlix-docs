---
title: CLI Reference
description: The bin/phlix console commands shipped with the server and Hub, plus the standalone scripts they do not cover
---

# CLI Reference

The Phlix Media Server and the Phlix Hub each ship a `bin/phlix` console
entrypoint built on `webman/console` (a thin wrapper around Symfony Console).
A handful of operations that are network-, daemon-, or TLS-bound are still
provided as standalone `scripts/*.php` and are documented at the end of this
page.

## `bin/phlix` — what it is

`webman/console` only auto-discovers commands from an `app/command` directory,
which neither repo has (both use a PSR-4 `Phlix\… → src/` layout). So each
repo ships a small `bin/phlix` executable that bootstraps the autoloader and
config, then explicitly registers its `Phlix\…\Console\Commands\*` classes on a
`Webman\Console\Command` application and runs it.

`bin/phlix` is a **one-shot CLI** — not the resident Workerman/Swoole worker —
so it does not start the event loop. The DI container and the database
connection are resolved **lazily**: a command only builds the container or opens
a connection when it actually needs one. Consequently:

```bash
php bin/phlix list      # list every available command (no database needed)
php bin/phlix help <command>
```

`php bin/phlix list` works with **no database configured or reachable** — it
never builds the container, so you can always discover the available commands.

All commands return a standard exit code: `0` on success, `1` on failure (the
error is written to output). Commands never call `exit()`/`die()` internally.

---

## phlix-server commands

Run from the phlix-server install directory (`phlix-server/`). Twenty-one
commands are available.

| Command | Arguments / options | Description |
| --- | --- | --- |
| `migrate` | — | Apply database migrations (`migrations/*.sql`). |
| `library:list` | — | List all configured media libraries. |
| `library:scan` | `<libraryId>` `[--rescan]` `[--force]` | Scan (or, with `--rescan`, fully re-read) a media library. |
| `plugin:list` | — | List installed plugins and their enabled state. |
| `plugin:enable` | `<name>` | Enable an installed plugin by name. |
| `plugin:disable` | `<name>` | Disable an enabled plugin by name. |
| `plugin:install` | `{source}` | Install a plugin from a source URL. |
| `plugin:uninstall` | `<name>` | Uninstall a plugin by name. |
| `backup:create` | `[--label=]` | Create a new server backup archive. |
| `backup:list` | — | List stored server backups. |
| `backup:restore` | `<backup>` `--confirm=<backup>` | Restore the server from a stored backup (destructive; `--confirm` must echo the backup ID verbatim). |
| `hwaccel:probe` | — | Probe for available hardware-acceleration encoders. |
| `media:dedupe-paths` | `[--dry-run]` `[--apply]` `[--batch-size=500]` | Find and merge duplicate media items that share the same filesystem path (preview unless `--apply`). |
| `user:create` | `<username>` `--email=` `--password=` or `--password-file=` `[--display-name=]` `[--json]` | Create a new user account (password hashed at rest). Prefer `--password-file=<path>` (or `--password-file=-` to read stdin) so the password never lands in argv, `ps` or shell history; a trailing newline is trimmed, and an explicit non-empty `--password=` wins over the file. |
| `user:list` | `[--status=pending\|active\|disabled]` `[--json]` | List users, optionally filtered by account status. |
| `user:promote` | `<user>` `[--revoke]` `[--json]` | Promote a user to admin, or demote with `--revoke`. |
| `user:approve` | `<user>` `[--json]` | Approve a user (set status to active). |
| `user:reject` | `<user>` `[--json]` | Reject a pending user by deleting the account. |
| `user:disable` | `<user>` `[--json]` | Disable a user (set status to disabled; last admin is protected). |
| `user:delete` | `<user>` `[--force]` `[--json]` | Delete a user account (last admin is protected; `--force` skips only the confirmation prompt). |
| `user:reset-password` | `<user>` `[--password=]` | Reset a user's password by username or email. |

### Server `migrate`

Applies pending `migrations/*.sql` files in sorted order. The runner keeps a
**`schema_migrations` tracking ledger** (filename + checksum): files already
recorded with a matching checksum are skipped outright, and a recorded file
whose checksum has diverged is re-applied with a warning (then re-recorded).
As a second safety net, "already exists"-class statement errors
(MySQL 1050/1060/1061/1091) are downgraded to notes rather than failures —
other duplicate-key errors like 1062 are *not* squelched, so migration authors
must write idempotent data statements themselves (`INSERT IGNORE` etc.). A file
that fails is left unrecorded and retried on the next run. This is the
supported equivalent of `php scripts/run-migrations.php` (both delegate to the
same `Phlix\Common\Database\MigrationRunner`); the script remains for the Docker
entrypoint and installer.

```bash
php bin/phlix migrate
```

Returns exit `1` if a genuine (non-idempotent) statement error occurs.

### `library:list`

Prints the id, name, type, and configured path(s) of each library as a table.

```bash
php bin/phlix library:list
```

### `library:scan`

Scans a library for new content.

This command runs **synchronously** and blocks until the scan completes. (The
HTTP `POST /api/v1/libraries/{id}/scan` endpoint is asynchronous instead — it
queues a job; see the [Library Scan Worker](../dev/library-scan-worker).)

| Argument / option | Description |
| --- | --- |
| `libraryId` (required) | The library identifier to scan. |
| `--rescan` | Full rescan: re-walk the tree, index files at paths not yet in the catalog, backfill missing source metadata on `video` / `movie` / `episode` / `audio` / `audiobook` rows, then prune items whose file is gone. User data is preserved, including for a top-level item whose file was **moved without being renamed** — the prune re-points the row instead of deleting it (S158). A move that also renames still creates a new row; see [Moving a file](../admin/library-management#moving-a-file). On a **music** library it additionally re-reads every track's tags (this can take hours) and is what repairs tracks filed under the wrong album/artist; on every other library type the re-read flag is ignored. |
| `--force` | Start even when the library already has a `queued`/`running` scan job. |

```bash
php bin/phlix library:scan 3
php bin/phlix library:scan 3 --rescan
```

#### `--rescan` does not purge the library

`--rescan` never purged, and the old description of this flag ("clear existing
items and rescan from scratch") was wrong in both halves. What it does is re-walk
the library tree, index files at paths that are not yet in the catalog, backfill
missing source metadata on the already-existing rows whose type is `video`,
`movie`, `episode`, `audio` or `audiobook` (`photo` and `book` rows get nothing),
and then prune the items whose source file has disappeared. Use a plain scan for an
incremental refresh.

::: tip A moved file keeps its row (S158)
A parent-less item — `movie`, `video`, `photo`, `book`, `audiobook` — whose file
was **moved without being renamed** is matched by a path-independent canonical key,
and the prune in the same `--rescan` re-points the existing row at the new path
rather than deleting it. The UUID, `user_item_data` and resume position survive,
and no flag is needed. Episodes were never affected.

A move that also **renames** the file still produces a new row with a new UUID —
see [Moving a file](../admin/library-management#moving-a-file).
:::

#### `--rescan` re-reads every file on MUSIC libraries only

The flag reaches the scanner as `readEveryFile`, and **only the music scanner
consumes it** — the other scanners have no skip index for it to switch off:

- On a **music** library it makes the scanner refuse every unchanged-file skip, so
  every track is opened and tag-read. That is what repairs a track filed under the
  wrong album or artist after a retag: the incremental skip normally fires before
  the file is opened, so a plain scan does not see the corrected tags. (The skip
  index is still *loaded* during a rescan — it is consulted only to avoid rewriting
  identity stamps that are already correct, never to suppress a read. See
  [Rescan loads the index on purpose](../libraries/music#rescan-loads-the-index-on-purpose).)
- On a **movie, TV, photo, book or audiobook** library a path that is already in
  the catalog is **not** re-parsed and **not** re-matched. The scan does a
  missing-source-metadata backfill on that row and moves on — and even that is
  type-gated to `video` / `movie` / `episode` / `audio` / `audiobook`, so on a
  **photo** or **book** library the existing-item branch does nothing at all.
  `--rescan` will not fix a wrong or duplicated match on those types.

There is **no CLI command for metadata matching** at all — `bin/phlix` ships
`library:scan` and `library:list` and nothing else for libraries, so the remedies
below are HTTP-only:

- **Movie / TV** — [`match-metadata`](../admin/library-management#enqueue-a-metadata-match)
  for an item that was never matched, the
  [single-item match](../admin/library-management#fixing-a-single-items-match) for one
  that matched the wrong title. A wrong match is **not** fixed by
  `refresh-metadata` on its own; see
  [Fixing a wrong match](../admin/library-management#fixing-a-wrong-match).
- **Photo / book / audiobook** — nothing. The metadata jobs skip every row of those
  types and complete having processed zero items; see
  [what Match metadata skips](../admin/library-management#what-match-metadata-skips).

#### A CLI scan is visible in the admin UI

The command creates its own `library_scan_jobs` row up front (typed `scan` or
`rescan`), streams `items_found` / `items_updated` / `current_path` onto it
through the same throttled sink the background worker uses, and stamps
`completed` / `failed` on exit — including when it is killed by `SIGTERM`,
`SIGINT` or `SIGHUP`, so a `cancelled` run never strands a permanently-`running`
row. The admin **Libraries** page therefore shows a live badge and progress bar
for a CLI scan just as it does for a web-triggered one.

Job tracking is observability only and never blocks the scan: if the job store is
absent or unreachable the command warns on stderr and scans anyway.

::: warning It refuses to start when a scan is already in flight
If the library has **any** job in `queued` or `running` — not merely its newest
one — the command **exits with a failure code and does not scan**. The check is an
existence test over the whole set (`WHERE library_id = ? AND status IN ('queued',
'running') LIMIT 1`), which is deliberate: "newest" reports idle for a library that
is actively being scanned whenever a newer terminal job sits alongside an older
live one (say a `metadata` job that completed while a CLI `rescan` from ten minutes
earlier is still `running`). Two scanners over one library race on every per-file
lookup, and they share one job row's worth of UI, so the badge would report one
scan's progress under the other's counters.

⚠ This can therefore disagree with the admin **Libraries** badge, which *does* show
the newest row. That is intended — the badge answers "what happened last", the
refusal answers "is it safe to start another scan". A library showing a
`completed` badge can still be refused because of an older stranded `running` row.

`--force` overrides the refusal. Use it only to get past a row left `running` by
a `kill -9` or a power loss, which no in-process handler can clean up. (Restarting
`phlix-server` also clears such rows — the scan worker reaps every `running` row
at boot.)

Two residual behaviors, stated rather than glossed: a `phlix-server` restart
during a long CLI scan marks that row `failed` while the CLI keeps running (the
worker's boot reaper is unscoped and has no age guard), and `SIGKILL` cannot be
trapped by anyone, so it leaves the row `running` until the next server boot reaps
it. Both are false badges, never a lost scan.
:::

#### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | The scan completed and indexed every file it read. |
| `1` | The scan did **not** run (unknown library, the scan threw, or it refused because a job was already in flight). |
| `3` | The scan **completed** but could not index every file it read — the library is now missing *N* files. |

Exit `3` is deliberately not `2`: Symfony reserves `2` for invalid input/usage,
which is the meaning code `1` already covers here. A wrapper switching on the exit
code can therefore tell "fix your arguments" from "files were silently lost".

On exit `3` the job row stays `completed`, not `failed` — the *scan* completed;
the lost files are reported through the row's `items_failed` counter, matching
what the background worker does for the same case.

### `plugin:list`

Lists installed plugins with their version and enabled state (yes/no) as a
table.

```bash
php bin/phlix plugin:list
```

### `plugin:enable` / `plugin:disable` / `plugin:uninstall`

Each takes a required `name` argument — the plugin's manifest name.

```bash
php bin/phlix plugin:enable my-plugin
php bin/phlix plugin:disable my-plugin
php bin/phlix plugin:uninstall my-plugin
```

### `plugin:install`

Installs a plugin from a source. The `source` argument is required and accepts
an HTTPS URL or a `file://` path for local sources. (Plain `http://` is rejected
unless `PHLIX_PLUGINS_ALLOW_HTTP` is enabled — see
[Environment variables](env-vars.md).)

| Argument | Description |
| --- | --- |
| `source` (required) | The plugin source URL (HTTPS, or `file://` for local sources). |

```bash
php bin/phlix plugin:install https://plugins.example.com/my-plugin.zip
```

On success it prints the installed plugin's name and version.

### `backup:create`

Creates a new server backup archive and prints the backup id, file path, and
size.

| Option | Description |
| --- | --- |
| `--label=` | Optional human-readable label for the backup. |

```bash
php bin/phlix backup:create
php bin/phlix backup:create --label="before 1.2 upgrade"
```

### `backup:list`

Lists stored backups (id, label, size, location — local or S3 — and creation
time) as a table.

```bash
php bin/phlix backup:list
```

### `backup:restore`

Restores the server from a stored backup. This is the destructive door of the
backup trio — the CLI parity leg of the same `Phlix\Admin\BackupManager` the
HTTP endpoint drives — so it refuses to run without a confirmation token: pass
`--confirm=` with the backup ID echoed back verbatim. On a confirmed restore
the manager snapshots the current database before importing and stages config
changes as `.php.new` files rather than overwriting them in place. A missing
or mismatched `--confirm` exits `1` with the manager's refusal, never a silent
half-action.

| Argument / option | Description |
| --- | --- |
| `backup` (required) | ID of the stored backup to restore. |
| `--confirm=` (required) | Destructive-action guard: the backup ID passed back verbatim. |

```bash
php bin/phlix backup:restore 550e8400-e29b-41d4-a716-446655440000 --confirm=550e8400-e29b-41d4-a716-446655440000
```

Returns exit `1` on any refusal or failed restore arm, `0` on success.

### `hwaccel:probe`

Probes for available hardware-acceleration encoders/decoders using the
configured `ffmpeg` binary (from `config/ffmpeg.php`) and renders the detected
vendor, encoder, decoder, HDR support, and codecs per capability. Needs neither
the container nor a database.

```bash
php bin/phlix hwaccel:probe
```

### `user:reset-password`

Resets a user's password, looking the user up by username first, then by email.
The password is hashed with Argon2ID before storage.

| Argument / option | Description |
| --- | --- |
| `user` (required) | The username or email of the user to reset. |
| `--password=` | The new password. When omitted, a strong random password is generated and **printed** to stdout. |

```bash
# Preferred: generate and print a strong random password (nothing on argv)
php bin/phlix user:reset-password alice@example.com

# Set a specific password (not echoed back)
php bin/phlix user:reset-password alice --password='S3cret!Passphrase'
```

The first form is the safer default: with `--password` omitted the command
generates a strong password and prints it once for you to hand over. A value
typed on the command line is not — it sits in your shell history and in the
process listing while the command runs. Use the inline form only when the
passphrase itself is throwaway (the account resets its password again at first
login, or it guards nothing real).

Returns exit `1` if the user is not found.

---

## phlix-hub commands

Run from the phlix-hub install directory (`phlix-hub/`). Ten commands are
available.

| Command | Arguments / options | Description |
| --- | --- | --- |
| `migrate` | — | Apply database migrations (`migrations/*.sql`). |
| `smoke:jwt` | — | Smoke-test the JWT create-validate round-trip. |
| `user:create` | `<username>` `--email=` `[--password=]` `[--display-name=]` `[--json]` | Create a new Hub user account. Omit `--password` to be prompted (hidden input) or, when not interactive, to read the password from one stdin line — either keeps it off argv. The Hub has no `--password-file` option. |
| `user:list` | `[--json]` | List Hub user accounts. |
| `user:promote` | `<user>` `[--revoke]` `[--json]` | Promote a Hub user to admin, or demote with `--revoke`. |
| `user:delete` | `<user>` `[--force]` `[--json]` | Delete a Hub user account (last admin is protected). |
| `oauth:client:register` | `<client-id>` `<name>` `--redirect-uri=` `--scope=` `[--confidential]` `[--secret=]` | Register (or re-provision) an OAuth 2.0 client in the Hub client registry. |
| `oauth:client:list` | — | List every registered OAuth 2.0 client, including disabled and unusable rows. |
| `oauth:client:disable` | `<client-id>` `[--revoke-tokens]` | Disable an OAuth 2.0 client so it can obtain no further grants (`--revoke-tokens` also kills live tokens). |
| `requests:check-availability` | `[--json]` | Promote approved requests whose titles the configured Radarr/Sonarr backends report as imported. |

### Hub `migrate`

Applies the Hub's pending `migrations/*.sql`. Like the server, the Hub keeps a
real migration-tracking table (`migrations`, managed by
`Phlix\Hub\Common\Database\MigrationRunner`), so already-applied migrations are
skipped by filename. Since HB-4.11 the table also carries a checksum column
(added by `041_migrations_checksum.sql`): a recorded file whose (comment-
normalized) checksum diverges from the on-disk file is surfaced rather than
silently skipped, and pre-checksum rows are backfilled without re-executing
them. Unlike the server, the Hub has no idempotent-error-code squelch list —
the tracking table is its sole idempotency mechanism, and every Hub migration
ships `CREATE TABLE IF NOT EXISTS` as a belt-and-braces guard. It is the
supported equivalent of `php scripts/run-migrations.php`.

```bash
php bin/phlix migrate
```

Output reports each newly applied file and the total, or "All migrations
already applied. Nothing to do." when up to date.

### `smoke:jwt`

Runs a self-contained JWT create-then-validate round-trip using a throwaway
test secret (no config or database). Useful for verifying the
`JwtHandler` ↔ `JwtClaims` wiring after a deploy. Prints
`OK: JWT round-trip succeeded` and the asserted claim fields on success;
returns exit `1` on any mismatch.

```bash
php bin/phlix smoke:jwt
```

### `requests:check-availability`

Sweeps every **approved** request, asks the configured Radarr/Sonarr backends
whether each title is fully imported, and promotes the ones that are to
`available` — the observation site of the approved → available transition.
Intended for an operator cron: the Hub runs no internal scheduler for this.

| Option | Description |
| --- | --- |
| `--json` | Emit machine-readable `{"ok":true,"data":{"transitioned":[…]}}` JSON. |

An unconfigured or unreachable backend skips its media type with a warning
rather than failing the run, so a completely unwired Hub promotes nothing and
still exits `0` — honestly, not silently: the skipped sides are logged. The
member-visible surface of a promotion is the request list status
(`available`); the audit-log entry it stamps is only readable by admins.

```bash
php bin/phlix requests:check-availability
```

Returns exit `1` only when the sweep itself throws.

---

## Standalone scripts (not yet `bin/phlix` commands)

The following operations remain `scripts/*.php` rather than `bin/phlix`
commands. They are network-, daemon-, or TLS-bound and are deferred to a later
phase; there is **no** `bin/phlix` equivalent for them today.

### `php scripts/pair-with-hub.php <hub-url> <server-name>`

Initiates pairing between this server and a Phlix Hub instance.

**Arguments:**

| Argument       | Description                                      |
| -------------- | ------------------------------------------------ |
| `hub-url`     | Base URL of the Hub (e.g. `https://hub.example.com`). |
| `server-name` | Human-readable name shown on the Hub dashboard.  |

**Example:**

```bash
php scripts/pair-with-hub.php https://hub.example.com "Alice's NAS"
```

**Output:**

```text
Pairing initiated.
Claim code: ABCD-1234
Enter this code at https://hub.example.com/claim-server
Waiting for claim... (press Ctrl+C to cancel)
Claimed! Server ID: 550e8400-e29b-41d4-a716-446655440000
Enrollment stored.
Pairing complete. Server is now connected to the hub.
Heartbeat loop has been started in the background.
```

**Behavior:**

1. Resolves the Ed25519 keypair path via `Phlix\Hub\Ed25519KeyManager::resolveKeyPath()`
   — `PHLIX_HUB_KEY_PATH` (the `hub.key_path` config seam) first, then a pre-existing
   legacy `config/hub-server-key.pem`, then the default `var/hub-server-key.pem` —
   and generates the keypair there if none exists yet.
2. Sends a claim request to `POST <hub-url>/api/v1/server-claims/new`.
3. Displays the returned claim code for the operator to enter on the Hub's web portal.
4. Polls `GET <hub-url>/api/v1/server-claims/{claimId}` every 2 seconds.
5. On successful claim, stores enrollment JWT to `config/hub-enrollment.json`.
6. Starts the background heartbeat loop.

**Exit codes:**

- `0` — Pairing completed successfully.
- `1` — Error (network failure, invalid arguments, Hub rejection).

See `Phlix\Hub\HubClient` and `docs/dev/pairing-protocol.md`.

### `php scripts/claim-subdomain.php`

Claims a `*.phlix.media` subdomain for the enrolled server after pairing.
Note: automated TLS provisioning is **not implemented** — certificates must be
provisioned out-of-band (see [TLS Certificates](../dev/tls-certificates.md)).

### `php scripts/port-forward.php <command>`

Manages UPnP-IGD and NAT-PMP port forwarding for direct server access without a
relay tunnel.

**Commands:**

| Command  | Description |
| -------- | ----------- |
| `status` | Show current port forwarding status, enabled state, method, and hostname candidates. |
| `enable` | Attempt automatic port forwarding via UPnP-IGD or NAT-PMP. Falls back to manual instructions on failure. |
| `disable` | Remove all port mappings and disable automatic port forwarding. |
| `info`   | Display detailed network information: local IP, public IP (via STUN), port accessibility, and UPnP IGD discovery status. |
| `help`   | Show usage information. |

**Example output (status):**

```text
Port Forwarding Status
=======================
Enabled:  YES
Method:   upnp
External IP: 203.0.113.42
Port:     32400
Endpoint: 203.0.113.42:32400

Hostname Candidates:
  [lan] http://192.168.1.100:32400
  [lan-mdns] http://phlix.local:32400
  [public] http://203.0.113.42:32400
```

**Example output (info):**

```text
Network Information
====================
Local IP:  192.168.1.100
Port:      32400

Testing STUN (public IP detection)...
Public IP: 203.0.113.42
Port 32400 on 203.0.113.42: OPEN

UPnP IGD Discovery...
Gateway:  http://192.168.1.1:1900/gateway.xml
External WAN IP: 203.0.113.42
```

**How it works:**

1. **UPnP-IGD** — Sends SSDP M-SEARCH to `239.255.255.250:1900` to discover
   a UPnP InternetGatewayDevice, then uses SOAP `AddPortMapping` to open the
   port. See `Phlix\Network\UpnpIgdClient`.
2. **NAT-PMP** — Falls back to Apple NAT-PMP (RFC 6886) on routers like
   AirPort Extreme. See `Phlix\Network\NatPmpClient`.
3. **STUN** — Uses RFC 5389 STUN binding to discover the server's public
   IP address and test port accessibility. See `Phlix\Network\StunClient`.

**See also:** `docs/hub/remote-access.md`.

### `php scripts/run-marker-detection-worker.php`

Intro/outro marker-detection background worker (an infinite daemon loop). This
script is a carry-over and is **not** wrapped as a `bin/phlix` command — it
belongs to a future queue/worker step.

### `php scripts/dedup-series.php [--library=ID] [--dry-run|--apply]`

Find and (optionally) merge **duplicate top-level items** (series and movies) across
the catalog. Title-slug variance — separators, year bleed, a flat→per-directory
re-scan, or a concurrent-scan race — can create a second top-level row for the same
show or film (the classic "100 episodes + 1 episode" symptom). This script is the
offline counterpart of the admin
[Duplicates page](../admin/library-management#merging-duplicate-series-movies) /
[`POST /api/v1/admin/media/merge`](./api#post-api-v1-admin-media-merge) endpoint: it
runs `DuplicateFinder` per library and, on `--apply`, collapses each group with
`SeriesMerger`.

**Options:**

| Option | Description |
| ------ | ----------- |
| `--library=ID` | Restrict to a single library UUID. Omit to process every library. |
| `--dry-run` | List the duplicate groups that would be merged, **without** mutating anything. **This is the default.** |
| `--apply` | Actually merge each group (re-parent children onto the primary, delete empty shells / duplicate movie rows). |

**Behavior:**

- Default mode is **dry-run** — you must pass `--apply` to make changes.
- The "primary" of each group is the member with the most descendants; the rest are
  re-parented into it. Re-parented episodes keep their ids, so per-user playback
  progress survives; only empty shells and duplicate movie rows are deleted (their
  own per-user rows go via `ON DELETE CASCADE`).
- A re-run after `--apply` reports **zero groups** (idempotent).

**Prerequisite:** migration `043_media_items_canonical_key.sql` (adds a nullable,
**non-unique** `canonical_key` column + a `(library_id, type, canonical_key)` index).
There is intentionally **no** UNIQUE constraint — historical duplicates exist;
uniqueness is enforced in application code at scan time.

**Example:**

```bash
# Preview duplicate groups in one library (no changes)
php scripts/dedup-series.php --library=550e8400-e29b-41d4-a716-446655440001 --dry-run

# Merge duplicates across every library
php scripts/dedup-series.php --apply
```
