---
title: Install phlix-server on Linux
description: Install phlix-server on Ubuntu, Debian, or Fedora in roughly 15 minutes with system packages, Composer, and systemd
---

# Install phlix-server on Linux

## TL;DR

phlix-server is a PHP 8.3+ media server with HLS streaming, WebSocket real-time sync, DLNA, and a Vue `/app` web portal. This guide installs it on Linux (Ubuntu 22.04+, Debian 12+, or Fedora 40+) in roughly 15 minutes using system packages, Composer, and systemd.

**Minimum requirements:** 2 CPU / 4 GB RAM. A non-root sudo user is recommended.

**Quick one-liner (Ubuntu/Debian)** — `scripts/install.sh` does the entire install (system packages, MySQL DB + user, dedicated `phlix` system user, code clone, env file at `/etc/phlix/env`, migrations, systemd `phlix-server` service, HAProxy + Let's Encrypt):

```bash
curl -fsSL https://raw.githubusercontent.com/detain/phlix-server/master/scripts/install.sh | sudo bash
```

Or provision HTTPS in the same run by passing your domain and a Let's Encrypt contact email:

```bash
curl -fsSL https://raw.githubusercontent.com/detain/phlix-server/master/scripts/install.sh \
  | sudo bash -s -- --domain phlix.example.com --admin-email you@example.com
```

Then open `http://your-server-ip:8096` (or `https://phlix.example.com` if you set up TLS) in your browser.

The manual step-by-step below is the same workflow done by hand; you only need it if you want to customize something the script doesn't expose, or if you're on a distro other than Ubuntu/Debian.

---

## 1. Supported operating systems

| Distro | Version | Package manager | PHP 8.3 source |
|--------|---------|-----------------|----------------|
| Ubuntu | 22.04+ (LTS) | APT | 24.04 ships PHP 8.3 in `php-*`; 22.04 ships 8.1 — install the `php8.3-*` pins from the ondrej/php PPA (§2a) |
| Debian | 12+ (Bookworm) | APT | Ships PHP 8.2 — install the `php8.3-*` pins from the sury.org repo (§2a) |
| Fedora | 40+ | DNF/RPM | F40+ ships PHP 8.3; RPM Fusion needed for FFmpeg |
| General (source) | Any modern | Source compile | PHP 8.3 from source |

Use a non-root sudo user for all steps below. The automated `scripts/install.sh` is
the Ubuntu/Debian (APT) path, and it asserts the PHP version itself — the install
continues but warns when `php -r 'echo PHP_VERSION;'` is not 8.3.x / 8.4.x / 8.5.x / 9.x.
Where this page and that script disagree, the script is authoritative; §7 and §9
below mirror its generated env file and systemd unit exactly.

---

## 2. Install system dependencies

### 2a. Ubuntu / Debian (APT)

This is exactly the package set `scripts/install.sh` installs on a distro whose
default `php-*` meta-packages resolve to PHP 8.3 (Ubuntu 24.04 ships 8.3 by
default), plus `mysql-server` and `ffmpeg`:

```bash
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl git unzip openssl
sudo apt-get install -y \
  php-cli php-mysql php-mbstring php-curl php-xml php-bcmath php-gd php-zip php-ldap \
  mysql-server ffmpeg
```

`install.sh` additionally installs `haproxy` (and `certbot` when TLS is requested);
skip that if you front the server yourself (§10).

Two load-bearing details in that list:

- **`php-ldap` is required.** `ext-ldap` is a hard `composer.json` requirement
  (S314) — omitting it makes §6's `composer install` refuse to resolve. Every
  other required extension is already covered: `ctype`, `exif`, `fileinfo`,
  `iconv`, `posix`, `sockets` ship in `php8.3-common` (pulled by `php-cli`);
  `dom`/`libxml`/`simplexml` come with `php-xml`; `hash`, `json`, `filter`,
  `openssl`, `pcntl`, `random`, `sodium`, `zlib` are built into the
  `php8.3-cli` binary.
- **No `php-xdebug` on purpose.** The apt package self-enables
  (`conf.d/20-xdebug.ini`) on every SAPI, and loading it at coroutine teardown
  causes production faults; workers must not boot with xdebug (the installer
  even disarms enablements left by older releases).

Verify the interpreter you just installed is 8.3+ before continuing:

```bash
php -r 'echo PHP_VERSION, "\n";'   # 8.3.x / 8.4.x / 8.5.x / 9.x — install.sh warns otherwise
```

**Ubuntu 22.04 (PHP 8.1) / Debian 12 (PHP 8.2)** ship older PHP in the bare
`php-*` names. Install PHP 8.3 from the community repo and use the explicit
version pins — the same list, `php8.3-`-suffixed, including `php8.3-ldap`:

```bash
# Ubuntu — ondrej/php PPA:
sudo add-apt-repository -y ppa:ondrej/php

# Debian 12 — sury.org repo:
sudo apt-get install -y apt-transport-https lsb-release ca-certificates wget
sudo wget -qO /etc/apt/trusted.gpg.d/php.gpg https://packages.sury.org/php/apt.gpg
echo "deb https://packages.sury.org/php/ $(lsb_release -sc) main" | sudo tee /etc/apt/sources.list.d/php.list

sudo apt-get update -y
sudo apt-get install -y \
  php8.3-cli php8.3-mysql php8.3-mbstring php8.3-curl php8.3-xml php8.3-bcmath \
  php8.3-gd php8.3-zip php8.3-ldap mysql-server ffmpeg
```

Make sure `php` on `PATH` is the 8.3 build (`sudo update-alternatives --config php`).

### 2b. Fedora (DNF)

First enable RPM Fusion for a full FFmpeg build:

```bash
sudo dnf install -y https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm
sudo dnf install -y php-cli php-mysqlnd php-curl php-gd php-zip php-xml \
  php-mbstring php-bcmath php-ldap mariadb-server ffmpeg git curl unzip
```

(`php-ldap` is the same hard extension requirement as §2a; Fedora's F40+ default
PHP is 8.3.)

### 2c. PHP Composer (all distros)

Step 6 installs the PHP dependencies with Composer, which is not in the package lists
above (and the distro packages are older than the server expects). Install it with the
official installer — the same recipe the automated `install.sh` runs when Composer is
missing:

```bash
curl -fsSL https://getcomposer.org/installer -o /tmp/composer-setup.php
sudo php /tmp/composer-setup.php --install-dir=/usr/local/bin --filename=composer
rm -f /tmp/composer-setup.php
composer --version
```

### 2d. From source (all distros)

Install PHP 8.3 from source, MariaDB from distro packages, FFmpeg from the
jellyfin-ffmpeg PPA or source, and Composer per §2c.

---

## 3. Database setup (MySQL / MariaDB)

`config/database.php` reads **every** connection parameter from the environment, each with a
sensible localhost default: `DB_HOST` (default `127.0.0.1`), `DB_PORT` (default `3306`),
`DB_DATABASE` — or the legacy alias `DB_NAME` — (default `phlix`), `DB_USER` — or the legacy
alias `DB_USERNAME` — (default `phlix`), and `DB_PASSWORD` (default empty). A stock single-host
install only needs to set `DB_PASSWORD`, so the steps below use the default `phlix` database and
user; if your database is remote or renamed, override the matching `DB_*` var instead:

```bash
sudo mysql_secure_installation

# install.sh creates grants for BOTH '127.0.0.1' (the TCP target) and
# 'localhost' — Ubuntu's reverse-DNS resolves 127.0.0.1 to localhost, and a
# PDO connection then matches the 'localhost' row. Without it: "Access denied
# for user 'phlix'@'localhost'" even though the configured host is 127.0.0.1.
sudo mysql -e "CREATE DATABASE phlix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER IF NOT EXISTS 'phlix'@'127.0.0.1' IDENTIFIED BY 'your_strong_password';"
sudo mysql -e "CREATE USER IF NOT EXISTS 'phlix'@'localhost' IDENTIFIED BY 'your_strong_password';"
sudo mysql -e "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, DROP ON phlix.* TO 'phlix'@'127.0.0.1';"
sudo mysql -e "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, DROP ON phlix.* TO 'phlix'@'localhost';"
sudo mysql -e "FLUSH PRIVILEGES;"

# Connection budget (R19-16): the documented pool maths needs ~140 connections
# against MySQL 8's stock max_connections of 151 — zero headroom, surfacing as
# a "Too many connections" 500-storm exactly when the server is busiest.
# install.sh raises the ceiling where it owns the server (SET PERSIST is
# MySQL-8-only: online, survives restart, idempotent; MariaDB has no PERSIST
# and an external DB host must not fail the install, so the script does this
# best-effort and only warns on failure):
sudo mysql -e "SET PERSIST max_connections = 300;" 2>/dev/null || \
  echo "Could not raise max_connections — verify it covers the pool budget: mysql -e \"SHOW VARIABLES LIKE 'max_connections'\""
```

Replace `your_strong_password` with a real strong password (`openssl rand -base64 24` works).

---

## 4. Create the `phlix` system user

The systemd unit runs as a dedicated unprivileged account:

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin phlix
sudo mkdir -p /var/phlix/{config,data,logs,backups} /var/log/phlix /var/run/phlix /etc/phlix
sudo chown -R phlix:phlix /var/phlix /var/log/phlix /var/run/phlix
```

`install.sh` additionally drops a PAM limits file for the service user, but note that
systemd does **not** read `/etc/security/limits.conf` — the effective file-descriptor
ceiling for the daemon is the unit's `LimitNOFILE=` line (§9), not the PAM drop-in.

---

## 5. Clone phlix-server

```bash
sudo mkdir -p /var/www
sudo git clone --depth 1 --branch master https://github.com/detain/phlix-server.git /var/www/phlix
cd /var/www/phlix
```

---

## 6. PHP dependencies (Composer)

With Composer installed (§2c):

```bash
sudo COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --optimize-autoloader --no-interaction
sudo mkdir -p /var/www/phlix/.logs /var/www/phlix/templates_c \
  /var/www/phlix/var/plugins /var/www/phlix/var/themes /var/www/phlix/var/cache \
  /var/artwork /var/subtitles /var/cache/phlix/anidb
sudo chown -R phlix:phlix /var/www/phlix
sudo chown phlix:phlix /var/artwork /var/subtitles /var/cache/phlix/anidb
```

`/var/artwork` (cover art cache), `/var/subtitles` (downloaded subtitle files) and
`/var/cache/phlix/anidb` (the AniDB plugin's offline title-dump index) are written by the
service at runtime and must be owned by `phlix`; `install.sh` creates and chowns all of
them here, and the systemd unit re-admits them through `ReadWritePaths=` (§9).

---

## 7. Configure environment

The systemd unit loads variables from `/etc/phlix/env`. The block below mirrors, verbatim,
the env file `scripts/install.sh` generates. Only values the script expands at run time
differ here: the generated timestamp reads `<UTC timestamp>`, `DB_PASSWORD`, `JWT_SECRET`
and `PHLIX_DOMAIN` stay the page's placeholders (§3 above / the `sed` line below), and the
flag-dependent lines show the default branch the script writes when `--tls`,
`--tmdb-api-key`, `--hub-url`, `--db-*` / `--http-port` are not passed:

```bash
sudo tee /etc/phlix/env >/dev/null <<'EOF'
# Phlix Media Server environment — generated by install.sh on <UTC timestamp>
# Loaded via the systemd unit's EnvironmentFile= directive.

# Database credentials. config/database.php reads DB_HOST / DB_PORT /
# DB_NAME (|| DB_DATABASE) / DB_USER (|| DB_USERNAME) / DB_PASSWORD — these are
# the keys that actually drive the connection, so a non-default --db-* install
# MUST write them (older installs wrote only the PHLIX_DATABASE_* aliases below,
# which the code does NOT read, and silently ran against the default DB).
# The PHLIX_DATABASE_* lines are recorded aliases the uninstaller reads to
# locate the database/user — keep them in sync with the DB_* values above.
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=phlix
DB_USER=phlix
DB_PASSWORD=your_strong_password
PHLIX_DATABASE_HOST=127.0.0.1
PHLIX_DATABASE_PORT=3306
PHLIX_DATABASE_NAME=phlix
PHLIX_DATABASE_USER=phlix

# Public hostname for hub-paired subdomains / DLNA / CORS.
PHLIX_DOMAIN=your-server.example.com

# Whether the server is served over TLS (set from --tls/--no-tls). Drives the
# scheme of the public URL advertised to the hub during pairing.
PHLIX_TLS_ENABLED=0

# The port the daemon binds (rider R-SERVER-22). Pinned to HTTP_PORT above on
# purpose: HAProxy's backend and the installer healthcheck dial HTTP_PORT,
# while the Workerman listener binds whatever ListenEndpoints.php reads from
# this file (EnvironmentFile= in the unit). Without this row a --http-port
# install leaves the daemon on 8096 behind a proxy pointed at the custom port.
PHLIX_HTTP_PORT=8096

# JWT signing secret (REQUIRED). The server refuses to boot without a unique,
# non-default value: it signs auth JWTs and (HMAC-derived) media signed URLs,
# so a missing/guessable key makes both forgeable. Rotate with
# `openssl rand -hex 32` to invalidate all existing tokens.
JWT_SECRET=

# TRUSTED_PROXIES (SV-4.15): comma-separated reverse-proxy IPs/CIDRs whose
# X-Forwarded-For / X-Real-IP headers are TRUSTED when deriving the real client
# IP used to key auth rate-limiting. UNSET = loopback-only default
# (127.0.0.0/8,::1/128), which is CORRECT for the standard single-box install
# where nginx/HAProxy front Phlix over 127.0.0.1. Set it to your proxy's
# IP/CIDR ONLY if a NON-loopback reverse proxy / load-balancer fronts this
# server — otherwise every client is rate-limited under the proxy's single IP.
# Do NOT add broad RFC1918 ranges on a loopback-proxy box: that re-enables
# X-Forwarded-For spoofing by LAN clients.
#TRUSTED_PROXIES=127.0.0.0/8,::1/128

PHLIX_LOG_LEVEL=info
PHLIX_ENV=production

# Persistent, writable cache dir for the anidb plugin's offline title-dump
# index (title_index.json). Also a systemd ReadWritePath (below). The plugin
# reads this after an explicit ctor arg / cache_dir setting, before falling
# back to sys_get_temp_dir().
PHLIX_ANIDB_CACHE_DIR=/var/cache/phlix/anidb

# Persistent home for the HLS segment cache (transcoded variants + segments;
# config/server.php hls.segment_dir). Unset, the default
# sys_get_temp_dir()/phlix_hls lives INSIDE the unit's PrivateTmp namespace and
# is wiped on every restart — each cold first-play then re-pays 3–6.6 s of
# inline segment transcode. Keep this line so the cache survives restarts; the
# 8 GiB / 3 h budget governs it identically wherever it lives. An unusable
# value (relative, non-writable, uncreatable) aborts boot with a clear message
# rather than silently degrading playback.
PHLIX_SEGMENT_DIR=/var/phlix/hls

# --- Optional integrations (uncomment / fill in to enable) ---
#TMDB_API_KEY=

# Hub relay — set PHLIX_RELAY_ENABLED=1 and PHLIX_HUB_URL once paired via
# scripts/pair-with-hub.php; see docs/install/linux.md.
#PHLIX_HUB_URL=
#PHLIX_RELAY_ENABLED=0

# --- Optional tunables (commented; all have safe code defaults) ---
# Minimum free bytes on the HLS segment-cache filesystem before an on-demand
# encode is attempted (below this => fast 503 + Retry-After + a sweep, instead
# of FFmpeg hitting ENOSPC). Default 500 MiB (config/server.php).
#HLS_MIN_DISK_SPACE_BYTES=524288000
#
# Per-surface auth rate limits (SV-4.15): *_MAX = attempts, *_WINDOW = seconds.
# Absent => RateLimitProfiles::defaults(). Surfaces: register, refresh,
# webauthn_start, webauthn_finish, jwks, ws_connect.
#RATE_LIMIT_REGISTER_MAX=
#RATE_LIMIT_REGISTER_WINDOW=
#RATE_LIMIT_REFRESH_MAX=
#RATE_LIMIT_REFRESH_WINDOW=
#RATE_LIMIT_WEBAUTHN_START_MAX=
#RATE_LIMIT_WEBAUTHN_START_WINDOW=
#RATE_LIMIT_WEBAUTHN_FINISH_MAX=
#RATE_LIMIT_WEBAUTHN_FINISH_WINDOW=
#RATE_LIMIT_JWKS_MAX=
#RATE_LIMIT_JWKS_WINDOW=
#RATE_LIMIT_WS_CONNECT_MAX=
#RATE_LIMIT_WS_CONNECT_WINDOW=
EOF
# The heredoc is quoted, so expand the secret here instead:
sudo sed -i "s|^JWT_SECRET=$|JWT_SECRET=$(openssl rand -hex 32)|" /etc/phlix/env
sudo chmod 640 /etc/phlix/env
sudo chown root:phlix /etc/phlix/env
```

`JWT_SECRET=` is intentionally empty in the template: `install.sh` mints a fresh
`openssl rand -hex 32` at install time (and `--update` preserves the existing value); the
`sed` line above does the same for the manual path. The server refuses to boot on a
missing or placeholder secret.

Note: `PHLIX_SECRET_KEY` is a docker-entrypoint-only alias (the entrypoint copies it into
`JWT_SECRET`). It is not read by the systemd/bare-metal path, so it is deliberately absent
from this file — and from the generated env file.

---

## 8. Database migrations

The migration runner reads `config/database.php`, which pulls the password from
`DB_PASSWORD` (and every other connection parameter from the environment):

```bash
sudo -u phlix DB_PASSWORD=your_strong_password \
  php /var/www/phlix/scripts/run-migrations.php
```

If your database is remote or renamed, prepend the matching `DB_*` vars the same way
(e.g. `DB_HOST=db.internal DB_DATABASE=mediadb DB_USER=mediauser DB_PASSWORD=...`).

The runner is idempotent. It keeps a `schema_migrations` ledger (filename +
checksum): files already recorded with a matching checksum are skipped, and
"already exists"-class duplicate errors (MySQL 1050/1060/1061/1091) are
downgraded to notes rather than failures, so re-runs are safe.

---

## 9. systemd service unit

Save this as `/etc/systemd/system/phlix-server.service`. It mirrors, verbatim, the unit
`scripts/install.sh` writes (its expansion defaults: service user `phlix`, install path
`/var/www/phlix`, data/log/run dirs below):

```ini
[Unit]
Description=Phlix Media Server
Documentation=https://docs.phlix.media
After=network.target mysql.service
Wants=mysql.service
StartLimitIntervalSec=500
StartLimitBurst=5

[Service]
Type=simple
User=phlix
Group=phlix
WorkingDirectory=/var/www/phlix
EnvironmentFile=/etc/phlix/env
Environment="PHLIX_ENV=production"
# Swoole's RemoteObject bridge (used when a coroutine runs a hooked stream op,
# e.g. the plugin catalog/install HTTPS fetch) writes a lock to $HOME/.swoole.
# The user's real home (/home/phlix) is hidden by ProtectHome=true, so
# point HOME at a ReadWritePath (/var/www/phlix/var) — otherwise Swoole throws
# "failed to open lock file[…/.swoole/remote-object-server.lock]" and the Plugins
# page blanks out.
Environment="HOME=/var/www/phlix/var"
# Workerman daemon — start.php is the root-level bootstrap (mirrors
# webman's pattern: thin entry → boot HTTP/WebSocket workers from
# config). public/ remains the document root for static assets.
ExecStart=/usr/bin/php /var/www/phlix/start.php start
# SIGUSR2 is Workerman's GRACEFUL reload: children drain in-flight requests
# before exiting. SIGUSR1 is the NON-graceful one (children stop immediately
# and a SIGKILL arms after stopTimeout) — a reload on it hard-cuts the :8097
# SyncPlay WS workers, in-flight HLS/transcode segment delivery and the hub
# relay tunnel. The admin restart endpoint (AdminRestartController) sends
# SIGUSR2; systemctl reload must not be the worse path of the two.
ExecReload=/bin/kill -SIGUSR2 $MAINPID
ExecStop=/bin/kill -SIGTERM $MAINPID
Restart=on-failure
RestartSec=5s
TimeoutStopSec=30
TimeoutStartSec=30

# Swoole 6's io_uring event loop pins locked memory; the default 8 MB
# RLIMIT_MEMLOCK is too small for the worker pool, so io_uring init fails
# with ENOMEM and workers intermittently drop connections (random 502s).
# Lift the cap so io_uring initialises cleanly.
LimitMEMLOCK=infinity

# File-descriptor ceiling for the master and every worker it forks. systemd
# does NOT read /etc/security/limits.conf, so this line — not the PAM drop-in
# scripts/install.sh also writes — is what the daemon actually gets. The
# systemd default is soft 1024 / hard 524288, and Workerman keeps one fd per
# live connection: an HTTP worker serving HLS holds a socket per client plus
# the open segment files, so a 1024 soft cap is reachable under load and
# surfaces as "Too many open files" with clients dropped mid-stream.
LimitNOFILE=1048576

StandardOutput=journal
StandardError=journal
SyslogIdentifier=phlix-server

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/phlix /var/log/phlix /var/run/phlix /var/www/phlix/.logs /var/www/phlix/templates_c /var/www/phlix/var /var/artwork /var/cache/phlix/anidb
RestrictNamespaces=true
LockPersonality=true
RemoveIPC=true
# Extra kernel/privilege protections (parity with phlix-hub). All safe for this
# service: it does software transcoding (ffmpeg shells out) and optional DVB/DLNA,
# none of which need to load kernel modules, change the clock/hostname, manage
# cgroups, create suid files, or use realtime scheduling. Deliberately NOT setting
# PrivateDevices (would hide /dev/dvb tuners + any /dev/dri), MemoryDenyWriteExecute
# (breaks PHP JIT/opcache), or SystemCallFilter (Swoole io_uring is syscall-sensitive
# — cf. the io_uring reboot incident).
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ProtectHostname=true
ProtectClock=true
RestrictSUIDSGID=true
RestrictRealtime=true

[Install]
WantedBy=multi-user.target
```

The `ReadWritePaths=` line above is the fresh-install list; the default HLS segment cache
(`PHLIX_SEGMENT_DIR=/var/phlix/hls`, §7) sits under the listed `/var/phlix`. On
pre-existing units `install.sh --update` idempotently appends missing paths —
`/var/www/phlix/var` (plugin/theme writes), `/var/www/phlix/config` (hub-pairing Ed25519
key state), `/var/artwork`, `/var/subtitles` (downloaded subtitle writes),
`/var/cache/phlix/anidb`, and a non-default `PHLIX_SEGMENT_DIR`. If you installed by hand
and use subtitle downloads, add `/var/subtitles` to the line yourself.

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now phlix-server
sudo systemctl status phlix-server
```

Note the `start` argument on `ExecStart` — phlix-server is a Workerman app and won't daemonise
without it.

---

## 10. Firewall configuration

The `8096/tcp` portal below is **plaintext HTTP** — scope the rule to your LAN
subnet rather than opening it to the world, and see
[Hardening §3 — Restrict network exposure](/security/hardening#_3-restrict-network-exposure)
before exposing it further.

### UFW (Ubuntu/Debian)

```bash
sudo ufw allow from 192.168.0.0/16 to any port 8096 proto tcp comment 'Phlix HTTP (LAN only)'
sudo ufw allow 1900/udp comment 'DLNA discovery (optional)'
```

### firewalld (Fedora)

```bash
sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="192.168.0.0/16" port port="8096" protocol="tcp" accept'
sudo firewall-cmd --permanent --add-port=1900/udp
sudo firewall-cmd --reload
```

For a public-facing install, put HAProxy or nginx on `:80/:443` in front of phlix on `:8096`
and open only the proxy ports.

---

## 11. Verify the install

```bash
sudo systemctl status phlix-server
curl -I http://localhost:8096/health
```

Expected: HTTP 200 from the `/health` endpoint.

---

## Updating an existing install

If you used `scripts/install.sh` for the initial setup, the same script updates in place —
preserving `/etc/phlix/env` (so `DB_PASSWORD` and `JWT_SECRET` survive), pulling the
latest code, refreshing Composer deps, running pending migrations, and restarting the service.
Those migrations are **forward-only** (some DELETE/rewrite rows), so `--update` refuses to
proceed without a snapshot acknowledgment: take a current database backup first (see
[Upgrading → Back up before upgrading](/install/upgrade#_1-back-up-before-upgrading)) and
pass `--i-have-taken-a-db-snapshot`, or type `yes` at the interactive prompt:

```bash
sudo bash /var/www/phlix/scripts/install.sh --update -y --i-have-taken-a-db-snapshot
```

Pin to a specific branch with `--branch` — on `--update` it takes a branch, not a
tag (tags are fresh-install only, e.g. `install.sh --branch v1.2.3`):

```bash
sudo bash /var/www/phlix/scripts/install.sh --update --branch master -y --i-have-taken-a-db-snapshot
```

The `--update` flow:

1. Discovers the install path from the systemd unit's `WorkingDirectory`.
2. Re-reads `/etc/phlix/env` — every existing value is preserved.
3. Fetches code as the install dir owner (via `sudo -H -u <owner>`) so it doesn't trip Git's
   CVE-2022-24765 dubious-ownership check.
4. `composer install --no-dev --optimize-autoloader` against the committed `composer.lock`.
5. Clears `templates_c/` so Smarty recompiles changed templates.
6. Runs `scripts/run-migrations.php`.
7. `systemctl daemon-reload` then `systemctl restart phlix-server`.
8. `curl http://localhost:8096/health` as a final check.

It explicitly does **not** touch the env file, MySQL grants, HAProxy config, or the Let's
Encrypt cert.

If you did a manual install (didn't use `install.sh`), update by hand:

```bash
cd /var/www/phlix
sudo -u phlix git fetch --depth 1 origin master
sudo -u phlix git reset --hard origin/master
sudo -u phlix composer install --no-dev --optimize-autoloader --no-interaction
sudo find /var/www/phlix/templates_c -mindepth 1 -delete
sudo -u phlix DB_PASSWORD=your_strong_password \
  php /var/www/phlix/scripts/run-migrations.php
sudo systemctl restart phlix-server
curl http://localhost:8096/health
```

---

## Uninstalling

`scripts/install.sh --uninstall` removes an install. It is **interactive by default** and
prompts separately for each destructive step. The MySQL database, the `/var/phlix` data
directory, and the Let's Encrypt certificate are **preserved** unless you opt in.

```bash
sudo bash /var/www/phlix/scripts/install.sh --uninstall
```

Add `--purge` to also drop the database (and user), wipe `/var/phlix`, and delete the
Let's Encrypt certificate via `certbot delete`. Combine with `-y` for a fully unattended
teardown:

```bash
sudo bash /var/www/phlix/scripts/install.sh --uninstall --purge -y
```

Piped, non-interactive runs require an explicit `-y` to proceed.

What it removes when present:

| Step | Artefact | Notes |
|---|---|---|
| 1 | `phlix-server` systemd service | `stop`, `disable`, remove unit, `daemon-reload` |
| 2 | HAProxy fragment | `/etc/haproxy/phlix-managed/phlix-server.cfg.fragment` removed; `haproxy.cfg` rebuilt from remaining Phlix fragments. If phlix-server was the last one, the pre-Phlix snapshot at `/etc/haproxy/haproxy.cfg.pre-phlix.bak` is restored, or `haproxy.cfg` is removed and haproxy is stopped + disabled. |
| 3 | HAProxy TLS cert | The combined PEM at `/etc/haproxy/certs/<domain>.pem` |
| 4 | Certbot helpers | `/etc/cron.d/phlix-server-certbot` and the renewal deploy hook |
| 5 | Let's Encrypt cert | `certbot delete --cert-name <domain>` — only with `--purge` or interactive confirm |
| 6 | MySQL database + user | `DROP DATABASE` / `DROP USER` — only with `--purge` or interactive confirm |
| 7 | Install dir | `/var/www/phlix` (or whatever path was used); system paths refused |
| 8 | Data dirs | `/var/phlix`, `/var/log/phlix`, `/var/run/phlix` — `/var/phlix` only with `--purge` or interactive confirm |
| 9 | `/etc/phlix/env` | env file |
| 10 | Dedicated system user `phlix` | `userdel` — only with `--purge` or interactive confirm. Refuses shared OS accounts. Cross-detects phlix-hub's `User=` and refuses to remove a name that's still being used by the Hub. |

System packages (`php-*`, `mysql-server`, `ffmpeg`, `haproxy`, `certbot`) and `ufw` rules are
left alone — `sudo apt remove …` / `sudo ufw delete …` to remove them.

### Install flags

`sudo bash scripts/install.sh --help` lists every option. Highlights:

| Flag | Effect |
|---|---|
| `--domain HOST` | Public hostname; enables TLS when paired with `--admin-email` |
| `--admin-email EMAIL` | Email registered with Let's Encrypt |
| `--db-name`/`--db-user`/`--db-pass`/`--db-host`/`--db-port` | MySQL identity. `config/database.php` reads every connection parameter from the environment (`DB_DATABASE`/`DB_USER`/`DB_PASSWORD`/`DB_HOST`/`DB_PORT`), defaulting to `127.0.0.1:3306` / `phlix` / `phlix` for a single-host install. |
| `--http-port PORT` | HTTP listen port (default `8096`) |
| `--tmdb-api-key KEY` | Optional TMDB API key |
| `--hub-url URL` | Optional `PHLIX_HUB_URL` for hub relay pairing |
| `--service-user USER` | System user to run as (default `phlix` — dedicated, created if missing) |
| `--branch NAME` | Git branch (or tag, fresh install only) to install (default `master`; `--update` takes a branch, not a tag) |
| `--tls`/`--no-tls`/`--no-proxy` | Force TLS / plain HTTP / skip managed HAProxy |
| `--i-know-plaintext-internet-facing` | Acknowledge that `--no-proxy` leaves the HTTP port serving plaintext to every network ufw allows and skip the interactive confirmation. REQUIRED for non-interactive `--no-proxy` installs |
| `--update` | Pull new code + run migrations on an existing install (preserves env + secrets). Requires a pre-migration snapshot acknowledgment — `--i-have-taken-a-db-snapshot` or a typed "yes"; `-y` alone does not bypass |
| `--i-have-taken-a-db-snapshot` | Acknowledge a current database snapshot exists and skip the interactive checkpoint prompt on `--update` (pending migrations are forward-only and some DELETE/rewrite rows). REQUIRED for non-interactive `--update` runs |
| `--uninstall` | Remove the install — interactive prompts before each destructive step |
| `--purge` | With `--uninstall`, also drop the DB, delete the Let's Encrypt cert, wipe `/var/phlix`, and remove the dedicated system user |
| `-y` / `--interactive` | Override interactivity detection |

---

## Swoole & php-uv (coroutine runtime)

phlix-server runs on Workerman's coroutine event loop, which is backed by the
**Swoole** PHP extension (with **php-uv** as the libuv-backed event-loop driver).
`scripts/install.sh` and `install/systemd.sh` build both extensions **from source**
as part of the install — you do not need to install them separately. This mirrors
what the Docker images ship, so a bare-metal install gets the same coroutine
runtime as a container.

### What the install scripts build, and why

The distro `php-swoole` apt package does **not** match the configuration phlix
needs, so the installers compile Swoole from the upstream
[`swoole/swoole-src`](https://github.com/swoole/swoole-src) repository with a
specific `./configure` flag set (coroutine MySQL/PostgreSQL/SQLite/cURL clients,
async DNS, HTTP/2, zstd/brotli compression, io_uring, SSH2/FTP). That flag set is
copied **verbatim** from `phlix-server/docker/Dockerfile.base` so bare metal and
Docker stay in lockstep — see
[`phlix-server/docker/README.md` → "Swoole build flags"](https://github.com/detain/phlix-server/blob/master/docker/README.md#swoole-build-flags)
for the full per-flag rationale (it is not duplicated here). php-uv is built from
[`bwoebi/php-uv`](https://github.com/bwoebi/php-uv) with `./configure --with-uv`.

To compile them the installers first `apt-get install` the matching build deps —
`build-essential autoconf pkg-config git`, the C-library `-dev` headers each
Swoole flag links against (`libssl-dev libuv1-dev libbrotli-dev libzstd-dev
libnghttp2-dev libpq-dev libsqlite3-dev libc-ares-dev liburing-dev
libssh2-1-dev`), and the version-matched `phpX.Y-dev` package (for `phpize`).
Each extension is then enabled via a small `conf.d` ini (`zz-swoole.ini` /
`zz-uv.ini`).

### It's idempotent (skips if already loaded)

The build is a true no-op when the extension is already present: each step runs
`php -m` first and short-circuits before any clone or compile if `swoole` (or
`uv`) already loads. Re-running `install.sh` — including the `--update` repair
path — therefore never triggers the (slow) recompile on a host that already has
the extensions. After a build the installer re-checks `php -m` and aborts with an
actionable message if the freshly-built extension fails to load.

Verify manually with:

```bash
php -m | grep -iE '^(swoole|uv)$'
# expected output:
# swoole
# uv
```

### disable_functions preflight

Before building anything, the installers run a **preflight** that fails loudly
(and early) if PHP's `disable_functions` directive blocks any of the primitives
Workerman needs. Workerman forks worker processes and manages listening sockets
directly, so it requires these functions to be callable:

- `pcntl_fork`, `pcntl_wait`, `pcntl_signal`, `pcntl_alarm`, `pcntl_async_signals`
- `posix_getpid`, `posix_kill`, `posix_setuid`, `posix_setgid`
- `proc_open`, `proc_close`, `proc_get_status`, `proc_terminate`
- `exec`, `shell_exec`
- `stream_socket_server`, `stream_socket_client`, `stream_socket_accept`

If any of these appear in `disable_functions` the installer stops with a message
naming the offending functions and pointing you at your `php.ini` (and php-fpm
pool config, if present). The check uses an exact-token match, so a function
whose name merely *contains* one of these (e.g. a hypothetical `pcntl_forkx`) is
not flagged. Hardened shared-hosting `php.ini` profiles commonly disable
`exec`/`shell_exec`/`proc_*` — remove them from `disable_functions` for the PHP
SAPI phlix-server runs under before installing.

### io_uring: kernel ≥ 5.6 runtime caveat

Swoole is built with `--enable-iouring` / `--enable-uring-socket`, but io_uring is
a **runtime** capability: those code paths only activate on **Linux kernel 5.6 or
newer**. The build succeeds on any kernel, and on older kernels Swoole silently
falls back to its epoll event loop — no configuration change, no failure, just no
io_uring performance benefit (e.g. RHEL 7 / Ubuntu 18.04-era kernels). Check your
kernel with `uname -r`.

### CI

Both repositories' PHPUnit CI jobs now load Swoole + php-uv (Swoole via
`shivammathur/setup-php`, php-uv via a source-build step) and assert they are
present with `php -m` before running the suite, so the full test suite exercises
the coroutine runtime on every push.

---

## What Can Go Wrong

### PHP extension missing

- **Symptom:** `Class 'PDO' not found` or similar during `composer install`
- **Fix:** `sudo apt install php-mysql php-gd` (installs extensions for your default PHP version)
- **Verify:** `php -m | grep pdo_mysql`

### MariaDB not running

- **Symptom:** `Connection refused` on `localhost:3306` after install
- **Fix:** `sudo systemctl start mariadb && sudo systemctl enable mariadb`
- **Verify:** `sudo mysql -u root -p -e "SELECT 1;"`

### FFmpeg not found / wrong version

- **Symptom:** Transcoding fails, "FFmpeg not found" in logs
- **Fix (Ubuntu/Debian):** `sudo apt install ffmpeg` — for better transcoding use jellyfin-ffmpeg
- **Fix (Fedora):** Enable RPM Fusion first, then `dnf install ffmpeg`
- **Verify:** `ffmpeg -version`

### Permission denied on /var/phlix

- **Symptom:** "Cannot create file /var/phlix/..." in logs
- **Fix:** `sudo chown -R phlix:phlix /var/phlix /var/log/phlix /var/run/phlix`

### Port 8096 already in use

- **Symptom:** `bind(): Address already in use`
- **Fix:** `sudo ss -tlnp | grep 8096` to find the conflicting process; stop it or change the
  bound port. On the shipped systemd layout the port comes from `PHLIX_HTTP_PORT` in
  `/etc/phlix/env` (env beats the config file), so edit that and `systemctl restart
  phlix-server` — changing `port` in `config/server.php` alone does nothing there. Only
  a bare `php start.php start` with no `PHLIX_HTTP_PORT` set falls back to `server.port`.

### Service exits immediately

- **Symptom:** `systemctl status phlix-server` shows the service failing after a few seconds.
- **Cause:** `ExecStart` is missing the trailing `start` argument — Workerman prints help text
  and exits.
- **Fix:** confirm the unit's `ExecStart=` ends with `start.php start`.

### "dubious ownership in repository" on update

- **Symptom:** `git fetch` aborts with *fatal: detected dubious ownership in repository at
  '/var/www/phlix'*.
- **Cause:** the install dir is owned by the `phlix` user but you ran git as root.
- **Fix:** `scripts/install.sh --update` already handles this by `sudo`-ing as the install
  dir owner. For a manual update, prefix the git commands with `sudo -u phlix`.

---

## Next Steps

- [First run](/first-run) — create the first account (it becomes the administrator) at `http://your-server:8096`
- [Docker install](/install/docker) — alternative install method using containers
- [Hardware transcoding](/advanced/hardware-transcoding) — configure NVENC/VAAPI for better performance
