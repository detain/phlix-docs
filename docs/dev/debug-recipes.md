---
title: Debug Recipes
description: Common debugging scenarios and the commands that diagnose them, starting with the aggregated application and error logs
---

# Debug Recipes

**Since:** phlix-ui 0.18.0

Common debugging scenarios and the commands to diagnose them. Start with `tail -f .logs/app.log` in most cases — it carries every log channel (the channel name prefixes each line); errors also aggregate into `.logs/error.log`.

---

## Playback fails / transcoding errors

### 1. Check the transcode log

Every transcode job writes an `ffmpeg.log` next to its segment output
directory (inside the transcode cache). Find the job ID from the media and
streaming channel records in `app.log`:

```bash
# Watch the media/transcoding channels for job IDs
tail -f .logs/app.log | grep -E '(media|transcoding)\.' | grep -i "transcode\|job"

# Read a specific transcode log
cat /path/to/transcode-cache/<job-dir>/ffmpeg.log
```

### 2. Verify FFmpeg is installed and accessible

```bash
ffmpeg -version
ffprobe -version
```

If FFmpeg is not found or the version is very old, reinstall:

```bash
# Ubuntu/Debian
sudo apt install ffmpeg

# Or use the jellyfin-ffmpeg PPA for a more up-to-date build
sudo add-apt-repository ppa:jonathonf/ffmpeg-4
sudo apt update && sudo apt install ffmpeg
```

### 3. Check hardware acceleration

```bash
# NVIDIA NVENC
ffmpeg -hide_banner -encoders 2>&1 | grep nvenc

# Intel VAAPI
vainfo

# Intel Quick Sync
ffmpeg -hide_banner -encoders 2>&1 | grep qsv

# AMD VAAPI
ffmpeg -hide_banner -encoders 2>&1 | grep vaapi
```

No output for your expected encoder means hardware acceleration is not active. See [/advanced/hardware-transcoding](/advanced/hardware-transcoding) to enable it.

---

## Library scan is slow or hanging

### 1. Watch the media channel

```bash
tail -f .logs/app.log | grep -E 'media\.'
```

Look for `Scanning` entries showing progress and `Matched` or `Unmatched` for each file.

### 2. Force a foreground rescan to see errors

```bash
sudo -u phlix php bin/phlix library:scan {libraryId} --rescan 2>&1
```

This runs the scan **synchronously** in your shell and prints errors that may not
appear in the log.

⚠ `--rescan` also runs the prune, so it is not a read-only diagnostic — it will
delete rows whose files are genuinely gone. It is safe after relocating media,
though: a top-level item whose file was moved without being renamed is re-pointed at
its new path rather than deleted (see
[Moving a file](../admin/library-management#moving-a-file)). A plain
`library:scan {libraryId}` does not prune.

What `--rescan` buys you depends on the library type. On a **music** library it
makes the scanner refuse every unchanged-file skip, so every track is opened and
tag-read — exactly what you want when hunting a file the incremental scan is
silently passing over. (The skip index is still loaded; it just cannot suppress a
read in this mode — see
[Rescan loads the index on purpose](../libraries/music#rescan-loads-the-index-on-purpose).)
On **every other type** the flag is inert (those scanners have no skip index), and
a path that is already indexed is stepped over either way. On a **movie or TV** library, the way to make something look at such a row
again is [`match-metadata` / `refresh-metadata`](../admin/library-management#enqueue-a-metadata-match)
— but note their limits ([what they skip](../admin/library-management#what-match-metadata-skips),
[wrong vs missing match](../admin/library-management#fixing-a-wrong-match)). On a
**photo, book or audiobook** library nothing revisits the row at all: those job
types skip it, so the only option is to remove the row and let a scan re-add it.

The command exits `0` on a clean scan, `1` if the scan did not run at all, and
`3` if it completed but could not index every file it read. It **refuses to
start** (exit `1`) while the library already has a `queued`/`running` job — pass
`--force` only when you know the existing row is stranded. See the
[CLI reference](../reference/cli#library-scan).

### 3. Check file permissions

The `phlix` system user must be able to read all media directories:

```bash
sudo -u phlix php -r "realpath('/mnt/media/movies/');" 2>&1
```

If this returns nothing, the user cannot access the path. Fix with:

```bash
sudo chown -R phlix:phlix /mnt/media
```

---

## Server won't start

### 1. Check the Workerman log

```bash
cat workerman.log
journalctl -u phlix-server --no-pager -n 50
```

### 2. Check for port conflicts

```bash
lsof -i :8096       # HTTP port
lsof -i :8097       # WebSocket port
```

If another process is using either port, either kill it or change Phlix's bind port in `config/server.php`.

### 3. Verify the database can be reached

```bash
mysql -u phlix -p -h 127.0.0.1 phlix -e "SELECT 1;"
```

If this fails, MySQL may not be running or credentials may be wrong. Check `/etc/phlix/env` for `DB_*` values.

### 4. Run migrations explicitly

```bash
sudo -u phlix php scripts/run-migrations.php
```

If migrations fail, restore the database from a backup and retry.

---

## Hub connection fails

### 1. Check the Hub log channel

```bash
tail -f .logs/app.log | grep -i hub
```

### 2. Verify the JWKS URL is reachable from the server

```bash
curl -s https://hub.phlix.media/.well-known/jwks.json | head -c 200
```

If this fails, the server cannot reach the Hub — check network/firewall rules.

### 3. Verify the enrollment token is valid

```bash
cat /etc/phlix/hub-enrollment.json
```

An expired or missing enrollment token prevents the server from connecting. Re-enroll from the Hub admin UI: **Hub Admin → Servers → Re-enroll**.

### 4. Check relay tunnel status

```bash
tail -f .logs/app.log | grep -i relay
```

If the relay is repeatedly reconnecting, check `config/relay.php` — use `ws://127.0.0.1:8802` for a co-located Hub or the correct `wss://` address for a remote Hub.

---

## High CPU / memory usage

### 1. Identify the source process

```bash
top -c
htop
```

### 2. Check transcode jobs

```bash
ps aux | grep ffmpeg | grep -v grep
```

Many concurrent FFmpeg processes indicate the transcode limit (`max_concurrent_transcodes`) is not being respected or is set too high.

### 3. Check for deadlocks

```bash
tail -100 .logs/error.log | grep -i "deadlock\|timeout\|fatal"
```

The DB connection pool is on by default (`DB_POOL_ENABLED` defaults to `1` as of
Stream Quality/ABR step S9). While diagnosing, either pin `DB_POOL_SIZE=1` as a
safe, fully-serialised pool size, or set `DB_POOL_ENABLED=0` to fall all the way
back to the single-connection coroutine mutex path:

```bash
DB_POOL_SIZE=1 sudo systemctl restart phlix-server
# or, to bypass the pool entirely:
DB_POOL_ENABLED=0 sudo systemctl restart phlix-server
```

---

## Plugin installation fails

### 1. Check the plugins log

```bash
tail -f .logs/plugins.log
```

### 2. Verify the catalog is reachable

```bash
curl -s https://github.com/detain/phlix-plugins/contents/plugins.json | head -c 500
```

### 3. Check PHP composer and network access

Plugins are installed via `composer install` over HTTPS. If your server is air-gapped, prefer the no-environment-change path first:

- **Install the plugin manually** by placing it in `var/plugins/` — no security
  control has to move for this to work, so rule it in or out before anything else.
- Only if manual placement is not viable: set `PHLIX_PLUGINS_ALLOW_HTTP=1` and host
  the plugin on an internal HTTP server. This is **forbidden in production**
  ([Security Hardening](../security/hardening.md) tells you to keep it unset — an
  `http://` install carries no transport security), so time-box it: unset it again
  as soon as the install is done, do not leave it in the unit file.

### 4. Verify signature requirements

If `PHLIX_PLUGINS_REQUIRE_SIGNATURE=1` is set, the plugin must have a valid signature from a key in the trusted allowlist. To check whether the signature gate is what is refusing the install, you may set it to `0` **temporarily** — but restore `PHLIX_PLUGINS_REQUIRE_SIGNATURE=1` immediately after diagnosing: the digest check is the only manifest integrity gate the loader has (it proves the plugin matches what the catalog pinned), and with it off an unsigned or tampered plugin loads silently. See
[Security Hardening → plugin signature verification](../security/hardening.md) for the full posture.

---

## Authentication / login failures

### 1. Check the auth records

```bash
tail -f .logs/app.log | grep -E '(auth|audit)\.'
```

Login attempts (with the user identifier, success/failure status and client
address) are recorded on the auth and audit channels — both land in `app.log`,
and failures also surface through the audit logger.

### 2. Verify JWT_SECRET

If tokens are failing immediately after issue, `JWT_SECRET` may have changed (e.g. an env var that was set for one session is not set for another):

```bash
grep JWT_SECRET /etc/phlix/env
```

### 3. Check the database connection

```bash
mysql -u phlix -p -h 127.0.0.1 phlix -e "SELECT id, email FROM users LIMIT 5;"
```

A connection failure here means the auth layer cannot read user credentials.
