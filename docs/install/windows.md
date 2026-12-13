---
title: Install phlix-server on Windows
description: Running phlix-server on Windows 10 or 11 through WSL2 and Ubuntu, the supported deployment path
---

# Install phlix-server on Windows

## TL;DR

phlix-server is a PHP 8.3+ media server with HLS streaming, WebSocket real-time sync, DLNA, and a Vue `/app` web portal. On Windows the supported path is **WSL2 + Ubuntu**: the server is a Linux CLI process (it forks worker processes and binds its own ports), so it runs inside a real Ubuntu environment — not as an Apache/PHP app. This guide installs it on Windows 10 21H2+ or Windows 11 in roughly 20 minutes.

**Minimum requirements:** Windows 10 21H2+ or Windows 11 with WSL2, 2 CPU / 4 GB RAM.

**Quick one-liner (WSL2):** `wsl --install -d Ubuntu-24.04` → install PHP + MariaDB + FFmpeg (§2d-§2f) → `git clone` → `composer install --no-dev --optimize-autoloader` → `php start.php start` → open `http://localhost:8096`

**Not supported:** running phlix-server natively on Windows (XAMPP, IIS, or a standalone `php.exe`). See §1c for why, and §2 for the WSL2 walkthrough.

![Phlix web portal opened at localhost:8096 after the WSL2 install walkthrough](/images/install-windows.png)

---

## 1. Choose your installation path

### 1a. Option 1: WSL2 + Ubuntu (primary — this guide)

- Runs a real Ubuntu VM inside Windows; the server executes exactly as it would on a Linux host
- Native Linux experience: composer, apt, systemd-style supervision all work
- Requires: Windows 10 21H2+ or Windows 11 with WSL2 enabled
- Full walkthrough in §2

### 1b. Option 2: Docker on Windows

- Containerized install managed by Docker Desktop (which itself runs on WSL2)
- See [Docker install](/install/docker)

### 1c. Why native Windows (XAMPP / IIS / standalone PHP) is not supported

phlix-server cannot run as a native Windows process. This is a platform fact about the server, not a documentation preference:

- **Unix-only PHP extensions.** `composer.json` declares hard requirements on `ext-pcntl` and `ext-posix`, which do not exist in Windows PHP builds. The server's entry point checks for `pcntl` on boot and exits with `ERROR: pcntl extension is required for Workerman.` when it is absent.
- **It is not an Apache/PHP-FPM app.** The server is a long-lived CLI process started with `php start.php start`; it binds its own HTTP port `8096` and WebSocket port `8097`. Starting Apache or configuring IIS does not start phlix-server, and no front controller is involved.
- **There is no front-controller file.** The repo root `start.php` is the only server entry point; earlier revisions of this page quoted a file that does not exist in phlix-server.

Older revisions of this page documented XAMPP and IIS quick paths. Both were removed because neither can boot the server — the instructions below (WSL2) are the supported Windows experience.

---

## 2. Install with WSL2 + Ubuntu

### 2a. Enable WSL2

Open PowerShell as Administrator:

```powershell
wsl --install --no-distribution
```

Restart the computer when prompted.

### 2b. Install Ubuntu

```powershell
wsl --install -d Ubuntu-24.04
```

Create a user account when prompted.

### 2c. Update Ubuntu

```bash
sudo apt update && sudo apt upgrade -y
```

### 2d. Install PHP 8.3 and required extensions

Ubuntu 24.04 ships PHP 8.3 by default, so install straight from the distro repos:

```bash
sudo apt install -y php-cli php-mysql php-curl php-gd php-zip \
  php-xml php-mbstring php-bcmath php-ldap
php -v   # confirm PHP 8.3 or newer
```

`php-cli` is the right package — phlix-server runs as a CLI process, not through `php-fpm`. The `pcntl`, `posix`, `sockets`, `sodium`, `fileinfo`, `exif`, and `random` extensions that `composer.json` requires are bundled with Ubuntu's `php-cli`/`php-common` (or built into the binary); `php-ldap` is a separate package and is required. If `composer install` in §2i reports a missing extension, install its `php-*` package and re-run.

If `php -v` reports something older than 8.3, you're on an older Ubuntu release — upgrade to 24.04 (or newer) rather than pulling PHP from a third-party PPA.

### 2e. Install MariaDB

```bash
sudo apt install -y mariadb-server
sudo mysql_secure_installation
```

### 2f. Install FFmpeg

```bash
sudo apt install -y ffmpeg
```

### 2g. Install Composer

```bash
curl -sS https://getcomposer.org/installer | php
sudo mv composer.phar /usr/local/bin/composer
```

### 2h. Clone phlix-server

```bash
sudo mkdir -p /opt/phlix
sudo chown $USER:$USER /opt/phlix
git clone https://github.com/detain/phlix-server.git /opt/phlix
cd /opt/phlix
```

### 2i. PHP dependencies

```bash
composer install --no-dev --optimize-autoloader
```

### 2j. Configure environment

phlix-server has **no `.env` file loader** — it reads the process environment
directly. Export the variables (a small `env.sh` you `source` works well):

```bash
export DB_HOST=localhost
export DB_DATABASE=phlix
export DB_USER=phlix
export DB_PASSWORD=your_strong_password
export JWT_SECRET="$(openssl rand -hex 32)"
```

`JWT_SECRET` is mandatory: the server refuses to boot when it is missing, empty, or still the shipped placeholder value, because the same secret derives the signed-URL keys for stream URLs.

### 2k. Database setup (MariaDB)

```bash
sudo mysql -u root -p
```

```sql
CREATE DATABASE phlix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'phlix'@'localhost' IDENTIFIED BY 'your_strong_password';
GRANT ALL PRIVILEGES ON phlix.* TO 'phlix'@'localhost';
FLUSH PRIVILEGES;
```

### 2l. Run migrations

```bash
php scripts/run-migrations.php
```

(`php bin/phlix migrate` is the equivalent command-surface entry point.)

### 2m. Start the server

```bash
php start.php start
```

This runs the server in the foreground (debug mode). To run it in the background as a daemon:

```bash
php start.php start -d
```

The other lifecycle commands are `php start.php stop`, `php start.php restart`, and `php start.php status`.

---

## 3. Firewall and access

### 3a. Allow the ports from PowerShell on the Windows host

```powershell
New-NetFirewallRule -DisplayName "Phlix HTTP" -Direction Inbound -Protocol TCP -LocalPort 8096 -Action Allow
New-NetFirewallRule -DisplayName "Phlix WebSocket" -Direction Inbound -Protocol TCP -LocalPort 8097 -Action Allow
```

Or via Windows Defender Firewall UI: Inbound Rule → New Rule → Port → `8096` and `8097` → Allow.

Scope the rules to your LAN where possible — `8096` serves the web portal and `8097` carries the real-time WebSocket channel (SyncPlay and live status updates).

### 3b. Access from a Windows browser

Open `http://localhost:8096` in your Windows browser. WSL2 forwards `localhost` from the Windows host into the distro automatically, so no extra port setup is needed for local access.

---

## 4. Verify the install

```bash
curl http://localhost:8096/health
```

Expected: HTTP 200 with a JSON health payload.

Open your browser:

```text
http://localhost:8096
```

Expected: phlix-server index page loads (HTTP 200).

---

## What Can Go Wrong

### WSL2 not enabled or wrong version

- **Symptom:** `wsl --install` fails, or `wsl -l -v` shows Ubuntu with version 1
- **Fix:** Enable Hyper-V and WSL2 via Windows Features, or run `wsl --set-version Ubuntu-24.04 2` to migrate
- **Verify:** `wsl -l -v` should show Ubuntu-24.04 with version 2

### Hyper-V conflicts preventing WSL2

- **Symptom:** WSL2 fails to start, or Ubuntu stuck at "Installing"
- **Fix:** Ensure Windows is fully updated (21H2 or later); disable conflicting virtualization software (e.g. older VirtualBox)
- **Verify:** `systeminfo | findstr /C:"Hyper-V"` should show Hyper-V present

### PHP version mismatch

- **Symptom:** `composer install` fails with version errors, or runtime errors about missing PHP 8.3 features
- **Fix (WSL2):** `php -v` should show 8.3; if not, upgrade Ubuntu to 24.04 (or newer), whose default PHP is 8.3
- **Verify:** `php -v` shows `PHP 8.3.x`

### composer install reports a missing extension

- **Symptom:** `composer install` stops with `requires extension ... <name> is missing`
- **Fix:** install the Ubuntu package for that extension (e.g. `sudo apt install php-ldap` for `ext-ldap`; most others ship with `php-cli`/`php-common`) and re-run
- **Verify:** `php -m | grep -i <name>` lists the extension, and `composer install` completes

### Path separator issues (Windows vs Unix)

- **Symptom:** "File not found" errors, broken requires/includes
- **Fix:** keep the install inside the Linux filesystem (`/opt/phlix`, not `/mnt/c/...`); Windows-style paths and CRLF endings from a checkout on the NTFS side are the usual cause
- **Verify:** Set `git config --global core.autocrlf true` on the Windows host if you also edit files there; inside WSL leave line endings as-is

### Port 8096 already in use

- **Symptom:** `bind(): Address already in use`
- **Fix:** `netstat -ano | findstr :8096` (PowerShell) or `ss -ltnp | grep 8096` (WSL) to find the conflicting process and stop it. To move the port, set the `PHLIX_HTTP_PORT` environment variable (it overrides `server.port` in `config/server.php`); `PHLIX_WS_PORT` does the same for the WebSocket port
- **Verify:** `curl http://localhost:8096/health` (or your new port) returns 200

### Server exits with "ERROR: pcntl extension is required for Workerman."

- **Symptom:** `php start.php start` refuses to boot with that message
- **Fix:** this is what native-Windows PHP hits — `pcntl` does not exist for Windows. Run the server inside WSL2 (§2) or Docker instead; Ubuntu's `php-cli` provides `pcntl`
- **Verify:** `php -m | grep pcntl` inside WSL prints `pcntl`

---

## Next Steps

- [First run](/first-run) — create the first account (it becomes the administrator) at `http://your-server:8096`
- [Docker install](/install/docker) — alternative install method using containers
- [Hardware transcoding](/advanced/hardware-transcoding) — configure NVENC/VAAPI for better performance (WSL2+Ubuntu only)
- [Linux install](/install/linux) — for mixed Windows/Linux environments
