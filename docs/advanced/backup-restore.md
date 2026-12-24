---
title: Backup & Restore
description: What Phlix needs backed up to survive a disaster — the database, config files and the runtime stores (artwork, subtitles, plugins, themes, jobs/HLS) — what regenerates itself, and how to test restores
---

# Backup & Restore

**Since:** 0.18.0

## TL;DR

Phlix needs three things to survive a disaster: the **database** (users, watch history, library metadata), **config files** (JWT secret, DB credentials, server settings — plus the environment file that carries the actual secrets), and the **runtime stores on disk** — the artwork cache (`/var/artwork`), the downloaded-subtitle store (`/var/subtitles`), the plugin and UI-theme trees (`var/plugins`, `var/themes`), and the job queues / HLS segment cache. You do NOT need to back up the transcode scratch dir, logs, or compile caches — these are regenerated automatically. Back up regularly (daily is recommended), store off-site, and test restores quarterly.

---

## 1. What to Back Up

### Where the stores live, per layout

The same state lives at different paths on a systemd install versus the stock Docker
stack. Every command in this page uses the **systemd layout** (install dir
`/var/www/phlix`, env file `/etc/phlix/env`); substitute your own install dir if you
chose another. For the Docker layout, see [section 4](#4-docker--docker-compose-backup).

| Store | systemd install | stock Docker stack |
|-------|-----------------|--------------------|
| Database `phlix` | local MySQL/MariaDB — dump with `mysqldump` | `mysql` service, `mysql_data` volume — dump via `docker compose exec` |
| Config files | `/var/www/phlix/config/` | `phlix_config` volume → `/var/phlix/config` (incl. `jwt_secret`) |
| Env file (secrets) | `/etc/phlix/env` | not used — env comes from compose; JWT key persists in `phlix_config` |
| Artwork cache | `/var/artwork` | `/var/artwork` **in the container layer** — not on a volume |
| Subtitle store | `/var/subtitles` | `/var/subtitles` **in the container layer** — not on a volume |
| Plugins | `/var/www/phlix/var/plugins/` | `/var/www/html/var/plugins` **in the container layer** |
| UI themes | `/var/www/phlix/var/themes/` | `/var/www/html/var/themes` **in the container layer** |
| Job queues | `/var/www/phlix/var/jobs/` (`PHLIX_JOB_QUEUE_ROOT`) | `phlix_data` volume → `/var/phlix/data/jobs` |
| HLS segment cache | `/var/phlix/hls` (`PHLIX_SEGMENT_DIR`) | `phlix_data` volume → `/var/phlix/data/hls` |

The container-layer stores are the Docker trap: they survive a `restart` but are
**wiped when the container is recreated** (`docker compose down && up`, an image
upgrade). Either back them up from the running container (section 4) or mount
volumes over those paths.

### 1.1 Database

**What:** All Phlix data — users, watch history, media library metadata, playback state, sessions.

The database is named **`phlix`** by default (that is what the Docker stack and the install
guides create). Substitute your own name if you chose a different one. If you also **self-host a
Hub**, it keeps its own separate database — `phlix_hub` by default — which needs its own dump on
the same schedule.

```bash
mysqldump --single-transaction -u phlix -p phlix > phlix-db-$(date +%Y%m%d).sql
```

`--single-transaction` takes a consistent snapshot without locking any table, so the
library keeps serving while the dump runs — always include it. For MariaDB the command is
identical. Verify the dump is valid:

```bash
# Check the dump starts correctly
head -5 phlix-db-20250601.sql

# Should show: -- MySQL dump 10.x ... or -- MariaDB dump ...
```

### 1.2 Config Files

**What:** `config/` directory — `server.php`, `database.php`, `ffmpeg.php`, `backups.php` (if present). These carry the server settings; the actual secrets they consume (`JWT_SECRET`, `DB_PASSWORD`) are **environment variables**, not literals in these files. On a systemd install they live in `/etc/phlix/env` (installed as `root:phlix`, mode 640; the manual install path in docs/install/linux.md leaves it mode 600, root-readable only) and the config files only read them from there — **back up that file too**, or a restored `config/` boots with no signing key and the server refuses to start. On Docker the signing key is instead persisted at `/var/phlix/config/jwt_secret` inside the `phlix_config` volume, so the config-volume backup already carries it.

```bash
tar czf phlix-config-$(date +%Y%m%d).tar.gz -C /var/www/phlix config/
```

### 1.3 Artwork Cache

**What:** `/var/artwork` — poster/fanart/backdrop images downloaded from the metadata
providers. This is the artwork store the server actually writes (the config default in
`config/artwork.php`, `storage_path`, env override `ARTWORK_STORAGE_PATH`); it is **not**
inside the install tree and it is not stored in the database.

```bash
tar czf phlix-artwork-$(date +%Y%m%d).tar.gz -C / var/artwork
```

These can be re-downloaded by a forced metadata re-match after a restore, but that takes
significant time and may hit provider rate limits. A local backup is much faster to restore.

### 1.4 Subtitle Store

**What:** `/var/subtitles` — external subtitle files fetched by subtitle providers
(`config/subtitles.php`, `storage_path`, env override `SUBTITLE_STORAGE_PATH`) plus the
embedded-subtitle extraction cache under `/var/subtitles/embedded`.

```bash
tar czf phlix-subtitles-$(date +%Y%m%d).tar.gz -C / var/subtitles
```

Like artwork, these re-fetch on demand — but every re-fetch costs provider calls and
playback-time latency that a backup spares you.

### 1.5 Plugins & UI Themes

**What:** the install dir's `var/plugins/` (runtime plugin installs made from the catalog
or an URL) and `var/themes/` (extracted UI-theme assets). Both are written under the
install tree at runtime — `data/plugins/` is **not** a Phlix path and never was — and
neither can be reconstructed from the database alone: an installed plugin's files are
gone if you do not carry them.

```bash
tar czf phlix-plugins-themes-$(date +%Y%m%d).tar.gz -C /var/www/phlix var/plugins var/themes
```

### 1.6 Job Queues & HLS Segment Cache

**What:** the file-backed job queues under the install dir's `var/jobs/` (collection,
marker-detection, media-asset, metadata-write and similarity queues; relocated by
`PHLIX_JOB_QUEUE_ROOT`) and the persistent HLS segment cache at `/var/phlix/hls`
(`PHLIX_SEGMENT_DIR`; the stock Docker stack puts both on the `phlix_data` volume).
Queued-but-unfinished jobs are the only state that dies silently in a crash — carrying
the queue directory means a restore resumes pending work instead of dropping it. The HLS
cache is pure speed: rebuilding it re-pays 3–6.6 s of inline transcode per cold
first-play.

```bash
tar czf phlix-jobs-hls-$(date +%Y%m%d).tar.gz -C / \
  var/www/phlix/var/jobs var/phlix/hls
```

### 1.7 TLS Certificates

**What:** `config/ssl/` for self-hosted deployments using custom HTTPS certificates.

### NOT Needed

| What | Why |
|------|-----|
| `/var/transcodes/*` | Transcode scratch (`config/ffmpeg.php` `transcode_dir`); regenerated on next transcode |
| Active transcode job state | Lost on crash, not recoverable |
| `templates_c/` | Smarty compile cache; regenerated on demand |
| `/var/cache/phlix/anidb` | AniDB plugin's title-dump index; re-downloadable (large — back up only if re-fetching is painful) |
| `.logs/*`, `*.log` | Regenerated by the logging system |

---

## 2. Backup Methods

### 2.1 Manual Backup (CLI)

```bash
# Database
mysqldump --single-transaction -u phlix -p phlix > phlix-db-$(date +%Y%m%d).sql

# Full tarball — every store from the table above (systemd layout).
# Paths are relative to / because of -C /; substitute your install dir.
tar czf phlix-backup-$(date +%Y%m%d).tar.gz \
  --exclude='*.log' \
  -C / \
  var/www/phlix/config var/www/phlix/var/plugins var/www/phlix/var/themes \
  var/www/phlix/var/jobs var/artwork var/subtitles var/phlix/hls etc/phlix/env
```

Because the tar names each store explicitly, nothing regenerable (transcode scratch,
logs) can sneak in, and a store that is missing on the host makes the backup fail loud
at creation time (`tar: var/artwork: Cannot stat`) instead of silently producing a
short archive.

### 2.2 Built-in Backup Manager

Phlix ships a `BackupManager` (`src/Admin/BackupManager.php`) that packages the
MySQL dump, `config/*.php`, the `data/` directory (only if one exists — it does not on
a standard install), and SSL certificates into a single `tar.gz`, with optional S3
upload and retention cleanup. The dump it takes
inside the archive already runs `mysqldump --single-transaction` and the manager
verifies the dump completed before shipping the archive.

::: warning The built-in manager does NOT cover the runtime stores
`backup:create` packages database + config + SSL. It does **not** include `/var/artwork`,
`/var/subtitles`, `var/plugins`, `var/themes`, the job queues or the HLS cache. Treat it as
the config half of your backup and pair it with the OS-level tar below (or a volume
backup on Docker).
:::

You can drive it on demand from the console:

```bash
php bin/phlix backup:create --label="before-upgrade"   # create one archive now
php bin/phlix backup:list                               # every stored backup, newest first
```

Or let the server do it: set `auto_backup_interval_days` and `retention_count` in
`config/backup.php` and a periodic timer creates and prunes backups automatically
(archives land in `local_path`, default `/var/phlix/backups`). See
[Backup](../admin/backup.md) for the full configuration reference (local path, S3
credentials, retention).

### 2.3 Automated (Cron / systemd timer)

If you prefer OS-level scheduling over the built-in interval, the safest cron
line is the built-in command itself — it reads credentials from the server
config, never a command line:

```bash
# /etc/cron.d/phlix-backup — daily at 03:00
0 3 * * * root /usr/bin/php /var/www/phlix/bin/phlix backup:create --label="cron"
```

If you script `mysqldump` directly instead, never put the password in the cron
file: `/etc/cron.d/*` entries are world-readable, and a password passed on the
command line (`-pYOURPASS`) is additionally visible in every process listing.
Keep it in a root-only option file and hand `mysqldump` that file:

```bash
# /root/phlix-backup.cnf — chmod 600, owned by root
[mysqldump]
user=phlix
password=YOURPASS
```

```bash
# /etc/cron.d/phlix-backup — daily at 03:00
0 3 * * * root umask 077 && /usr/bin/mysqldump --single-transaction --defaults-extra-file=/root/phlix-backup.cnf phlix \
  > /backups/phlix-db-$(date +\%Y\%m\%d).sql && \
  /usr/bin/tar czf /backups/phlix-$(date +\%Y\%m\%d).tar.gz --exclude='*.log' \
  -C / var/www/phlix/config var/www/phlix/var/plugins var/www/phlix/var/themes \
  var/www/phlix/var/jobs var/artwork var/subtitles var/phlix/hls etc/phlix/env && \
  /usr/bin/find /backups -name 'phlix-*' -mtime +7 -delete
```

This creates a daily backup and removes backups older than 7 days. Adjust `-mtime +7` to retain more or fewer days. (The [Hub backup guide](../hub-admin/backup-restore.md) uses the same `chmod 600` option-file idiom.)

For systemd instead of cron:

```bash
# /etc/systemd/system/phlix-backup.timer
[Unit]
Description=Daily Phlix backup

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

### 2.4 Third-Party Tools (Restic / Borg / rsync)

Wrap the tarball or point rsync/restic directly at the real store paths:

```bash
# Restic — backup to S3/B2/NAS
restic -r s3:s3.amazonaws.com/bucket/phlix-backups \
  backup /var/www/phlix/config /var/www/phlix/var /var/artwork /var/subtitles /var/phlix/hls

# rsync to NAS
rsync -avz --exclude='*.log' \
  /var/www/phlix/config /var/www/phlix/var /var/artwork /var/subtitles /var/phlix/hls \
  backup-server:/backups/phlix/
```

For off-site copies:

```bash
rclone copy phlix-backup-$(date +%Y%m%d).tar.gz b2:my-bucket/phlix/
```

---

## 3. Restore Process

> **Critical:** Always restore the database, the `config/` directory and the environment file (`/etc/phlix/env` on systemd) from the same backup point. Mixing any of them from different points can cause JWT_SECRET mismatches (see Failure 2 below). The artwork, subtitle, plugin and theme stores should come from the same point too — a plugin that is absent from the restored `var/plugins/` while its catalog row is in the restored database will surface as a load failure on boot.

### Step-by-step

1. **Stop Phlix**

```bash
systemctl stop phlix-server
# or, if running in the foreground, stop the `php start.php start` process (Ctrl+C)
```

2. **Restore database**

```bash
# Fail loud first: an empty or non-dump file here means the backup is broken.
[ -s phlix-db-20250601.sql ] || { echo "FATAL: database dump missing or empty" >&2; exit 1; }
head -1 phlix-db-20250601.sql | grep -qi 'dump' \
  || { echo "FATAL: phlix-db-20250601.sql is not a mysqldump file" >&2; exit 1; }

mysql -u phlix -p phlix < phlix-db-20250601.sql
```

3. **Verify the archive carries every expected store, then restore config and data**

Do not extract first — check the manifest, and refuse to continue when a store is
absent. A backup that silently missed `/var/artwork` or `var/plugins` restores into a
server that boots fine and fails later:

```bash
ARCHIVE=phlix-backup-20250601.tar.gz
tar -tzf "$ARCHIVE" > /tmp/phlix-restore-manifest.txt \
  || { echo "FATAL: archive unreadable" >&2; exit 1; }

missing=0
for store in \
  var/www/phlix/config \
  var/www/phlix/var/plugins \
  var/www/phlix/var/themes \
  var/www/phlix/var/jobs \
  var/artwork \
  var/subtitles \
  var/phlix/hls \
  etc/phlix/env
do
  grep -q "^${store}/\?$" /tmp/phlix-restore-manifest.txt \
    || { echo "FATAL: $store is NOT in the archive" >&2; missing=1; }
done
[ "$missing" -eq 0 ] || { echo "Refusing to restore an incomplete backup." >&2; exit 1; }
```

(Trim the list to your layout — see the table in section 1 — but never skip the check
itself.)

```bash
tar -xzf "$ARCHIVE" -C /
# Verify paths match your installation
ls /var/www/phlix/config/
ls /var/www/phlix/var/plugins/ /var/www/phlix/var/themes/
ls /var/artwork /var/subtitles
```

4. **Start Phlix**

```bash
systemctl start phlix-server
# or, for development, run in the foreground:
php start.php start
```

5. **Verify**

Sign in, check your library items are visible, confirm watch history is present.

If *items* are missing, trigger a library rescan from the admin UI or via the API — it re-walks the tree and indexes every file at a path that is not yet in the catalog:

```bash
curl -X POST http://localhost:8096/api/v1/libraries/{id}/rescan \
  -H "Authorization: Bearer $TOKEN"
```

If the items are there but *metadata images* are missing, a rescan will not help — see [Failure 3](#failure-3-metadata-not-re-fetched-after-restore) below.

::: tip Restoring media to a different path is handled by a rescan (S158)
A parent-less item — `movie`, `video`, `photo`, `book`, `audiobook` — whose file now
sits at a different path under the **same filename** is matched by a path-independent
canonical key, and the prune in the same rescan re-points the existing row at the new
location. The UUID, watch history and resume position survive the relocation, so the
restored backup keeps its value. Episodes were never affected.

Run a **Rescan**, not a standalone **Prune** — a prune does not scan and will delete
the rows instead. If the restore also changed **filenames**, those items will come
back as new rows with new UUIDs; restore to the original names where you can. See
[Moving a file](../admin/library-management#moving-a-file).
:::

---

## 4. Docker / docker-compose Backup

### Using docker compose exec

The stock `docker-compose.yml` names its services **`phlix`** (the app, container
`phlix-server`) and **`mysql`** (container `phlix-mysql`) — `docker compose exec` takes the
*service* name. Config, data and backup archives live in the `phlix_config`, `phlix_data`
and `phlix_backups` volumes, mounted in the app container under `/var/phlix/`. The
artwork cache, subtitle store and the plugin/theme trees (`/var/artwork`, `/var/subtitles`,
`/var/www/html/var`) are **in the container layer** — they must be backed up from the
running container, or you must mount volumes over those paths to persist them.

Run `mysqldump` from the **mysql container**, where the client is guaranteed to exist
(the app image is not documented to ship one):

```bash
# Database dump straight to your terminal's shell (-T keeps stdout clean for the redirect).
# Same law as the cron section above: the password never goes on argv (a process listing
# shows it to every user on the host) — it is read from a 0600 option file written
# inside the container from the environment compose already set.
docker compose exec -T mysql sh -c \
  'umask 077 && printf "[mysqldump]\nuser=phlix\npassword=%s\n" "$MYSQL_PASSWORD" > /tmp/phlix-backup.cnf; \
   mysqldump --defaults-extra-file=/tmp/phlix-backup.cnf --single-transaction phlix; \
   rc=$?; rm -f /tmp/phlix-backup.cnf; exit $rc' \
  > phlix-db-$(date +%Y%m%d).sql

# File backup — every store, landing in the mounted backups volume.
# config + data are volumes; artwork/subtitles/plugins/themes are the container layer.
docker compose exec phlix sh -c \
  'tar czf /var/phlix/backups/phlix-files-$(date +%Y%m%d).tar.gz --exclude="*.log" \
   -C / var/phlix/config var/phlix/data var/artwork var/subtitles var/www/html/var'

# Copy the backup out of the volume
docker compose cp phlix:/var/phlix/backups/phlix-files-20250601.tar.gz ./
```

Or skip all of that and let the built-in manager do both halves in one archive:

```bash
docker compose exec phlix php bin/phlix backup:create --label="docker-manual"
docker compose exec phlix php bin/phlix backup:list
```

::: warning
The built-in manager still covers only database + config + SSL (see the warning in
section 2.2) — on Docker its archive likewise misses the artwork, subtitle, plugin and
theme stores. Use the tar above for the file half.
:::

### Backing up named volumes directly

```bash
# Backup the named volumes directly (does not need Phlix running)
docker run --rm \
  -v phlix_data:/data \
  -v phlix_config:/config \
  -v $(pwd):/backup \
  alpine \
  tar czf /backup/phlix_volumes.tar.gz -C / config data
```

### Restoring Docker volumes

```bash
# Restore the volume contents (containers stopped). The archive was created with
# -C / and paths config/ data/, so it extracts against / the same way:
docker run --rm \
  -v phlix_data:/data \
  -v phlix_config:/config \
  -v $(pwd):/backup \
  alpine \
  tar xzf /backup/phlix_volumes.tar.gz -C /

# Restart Phlix
docker compose up -d phlix
```

---

## 5. What Can Go Wrong

### Failure 1 — Corrupt or Incomplete Backup

**Symptom:** Restore succeeds but some tables are empty or SQL errors on import.

**Fix:** Always verify checksums after backup:

```bash
sha256sum phlix-backup-20250601.tar.gz
# Store the checksum alongside the backup or in a separate log
```

And run the manifest check from section 3 step 3 against every archive you intend to
trust — before the disaster, not during it.

Test restores periodically (e.g. monthly) in a staging environment. A backup that was never tested is not a reliable backup.

---

### Failure 2 — JWT Secret Mismatch (Users Can't Sign In)

**Symptom:** Database restored, but all login attempts fail with auth errors.

**Cause:** the server is signing with a different `JWT_SECRET` than the one that minted the tokens in the restored database. The secret is **not** stored in `config/server.php` — that file only reads it from the environment. On a systemd install the value lives in `/etc/phlix/env`; a restore that replaced the config but not the env file (or an env file edited since the backup point) silently swaps the signing key. On Docker the key is persisted at `/var/phlix/config/jwt_secret` inside the config volume.

**Fix:** restore `/etc/phlix/env` (systemd — or the Docker config volume) from the same backup as the database, then restart the service; resident workers keep signing and verifying with the pre-fork secret until they do. If logins died after a **deliberate rotation**, there is nothing to repair: rotating `JWT_SECRET` invalidates every token issued under the old secret by design — all clients simply re-authenticate (see [Rotating JWT secrets](../security/hardening.md#rotating-jwt-secrets)). Plan for that forced re-login; do not restore a superseded secret just to rescue stale sessions.

```bash
# Verify JWT_SECRET is consistent between backup and running config
grep JWT_SECRET /etc/phlix/env
```

---

### Failure 3 - Metadata Not Re-Fetched After Restore

**Symptom:** Library shows items but poster/fanart missing, and a rescan does not re-download them.

**Cause:** A rescan is a *filesystem* operation, not a metadata one. Only the
music scanner acts on its "read every file" flag; on a movie, TV, photo, book or
audiobook library an already-indexed path is skipped over, so nothing re-resolves
the item's metadata or re-downloads its artwork. (Nothing else picks it up in the
background either — there is no scheduled or filesystem-triggered scan.)

**Fix (movie / TV libraries):** Queue a forced metadata re-match, which re-resolves
items that already carry metadata and re-downloads the artwork for them:

```bash
curl -X POST http://localhost:8096/api/v1/libraries/{id}/refresh-metadata \
  -H "Authorization: Bearer $TOKEN"
```

If only the *local artwork cache* (`/var/artwork`) was lost,
`POST /api/v1/libraries/{id}/clear-artwork`
purges the cached files (metadata text and user data untouched) so the next match
re-downloads them. See
[Force a metadata re-match](../admin/library-management#force-a-metadata-re-match).

There is no need to `touch` your media files first — neither operation looks at
mtime, and neither deletes anything.

**Photo, book and audiobook libraries have no fix here.** Those types have no
metadata provider, and both metadata jobs skip their rows, so a `metadata_refresh`
job on such a library completes having processed zero items. Restore the item rows
from the database backup — re-running a job will not rebuild them. See
[what Match metadata skips](../admin/library-management#what-match-metadata-skips).

---

### Failure 4 — Backup Too Large (Transcode Cache Included)

**Symptom:** Backups are 50 GB+, slow to transfer, fill up backup storage.

**Cause:** the transcode scratch directory (`/var/transcodes`, `config/ffmpeg.php`
`transcode_dir`) — or the whole install tree — included in the tarball.

**Fix:** tar the named stores from the section 1 table (as in 2.1) instead of whole
trees; the transcode dir never enters an allow-list:

```bash
tar czf phlix-backup-$(date +%Y%m%d).tar.gz \
  --exclude='*.log' \
  -C / \
  var/www/phlix/config var/www/phlix/var/plugins var/www/phlix/var/themes \
  var/www/phlix/var/jobs var/artwork var/subtitles var/phlix/hls etc/phlix/env
```

Active transcode job state is not recoverable anyway — excluding it saves space with zero data loss.

---

## 6. Next Steps

- [Troubleshooting](../troubleshooting.md) — general recovery help if restore has unexpected issues, including reading server logs in `.logs/`
- [Reverse proxy](reverse-proxy.md) — verify your server is correctly exposed after restore
- Consider setting up monitoring/alerting on backup job success/failure (e.g. check your cron/timer exit status, or the `backups` table for recent successful entries)
