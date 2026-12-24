---
title: Windows App
description: The native Windows desktop app — an Electron shell over the Phlix web portal with tray and media-key integration
---

# Windows App

**Since:** phlix-windows-client 1.0.0

::: tip
The Phlix app for Windows is a native desktop client: an Electron shell hosting the same `@phlix/ui` web portal you get in a browser, plus system tray, media-key, and deep-link integration. Download the installer from the GitHub releases page — there is no Microsoft Store listing yet. Today's builds are published **unsigned**, so Windows SmartScreen shows a "Windows protected your PC" warning on first run (see [First run](#first-run-windows-protected-your-pc)).
:::

## Install / Store Links

- **GitHub releases (the route today):** [github.com/detain/phlix-windows-client/releases](https://github.com/detain/phlix-windows-client/releases) — the rolling `Latest (master)` pre-release carries the NSIS installer (`Phlix.Setup.*.exe`) plus a `SHA256SUMS` file.
- **Microsoft Store:** not published yet. The Store (`.appx`) package is built every run, but the channel is prepared, not publishable — the signing certificate is the one piece still missing.

## Requirements

- **Windows 10 or 11, 64-bit** — the desktop installer is x64-only
- **Phlix Media Server** — the app checks the server's reported version on every launch and blocks servers older than the minimum it requires (see [What Can Go Wrong](#phlix-server-too-old)). Any current server release works.

## Features

- **Native Desktop Experience**: Electron shell with Windows integration
- **All Media Types**: Video, music, photos, books, and audiobooks via `@phlix/ui`
- **System Tray**: Minimize to tray, background playback, tray media controls
- **Hardware Media Keys**: Windows SMTC integration and taskbar thumbnail buttons
- **Deep Links**: `phlix://` protocol for "Open in app" links
- **Auto-Update**: Checks GitHub tagged releases on startup and asks before restarting to apply — see [Auto-Update](#auto-update)
- **Window Management**: Persistent bounds, maximized state, off-screen fallback

## Installation

1. Download the latest `Phlix.Setup.*.exe` from the [releases page](https://github.com/detain/phlix-windows-client/releases).
2. *(Recommended)* Verify the download: `certutil -hashfile Phlix.Setup.<version>.exe SHA256` and compare the output against the `SHA256SUMS` file published next to it.
3. Run the installer. It does **not** require administrator privileges — it installs per-user to `%LOCALAPPDATA%\Phlix`.

## First run: "Windows protected your PC"

Because builds are published without an Authenticode signature, SmartScreen intercepts the installer and the app on first run with a blue **"Windows protected your PC"** dialog. To proceed:

1. Click the small **"More info"** link on the dialog.
2. Click **"Run anyway"**.

This is expected for the unsigned rolling builds, not a sign that the download was tampered with — the `SHA256SUMS` check above is what verifies integrity. Once a code-signing certificate is provisioned for the project, the dialog will no longer appear.

## Auto-Update

The app checks GitHub for new tagged releases on startup. When a newer version is available, a notification asks for confirmation before restarting to apply the update. The update feed is fetched over HTTPS from this app's own GitHub releases and each download is checksum-verified against the feed. Note that this rides the same signing gap as the installer: builds are unsigned until the certificate is provisioned, so an updated build can re-trigger the SmartScreen prompt on machines that haven't seen it before. Silent, prompt-free updating is release-gated on that same provisioning.

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| Space | Play/Pause (when player focused) |
| Left/Right | Seek (when player focused) |
| F11 | Toggle fullscreen |

## Tech Stack

- Electron 45 shell
- Vue 3 + Pinia + vue-router
- `@phlix/ui` for all UI components (HLS streaming handled by `@phlix/ui`)

## Settings

The app inherits schema-driven settings from the server. Local preferences (window bounds, minimize-to-tray, notifications) are stored in plain JSON via `electron-store` at `%APPDATA%\phlix-windows\config.json`. Authentication JWTs are stored in the renderer process `localStorage`.

## What Can Go Wrong

### "Windows protected your PC" on install or first launch

**Symptom:** SmartScreen blocks the installer or the app with a blue dialog.

**Fix:** This is the expected behavior for unsigned rolling builds — verify the file's SHA256 against the published `SHA256SUMS`, then click **More info → Run anyway** (see [First run](#first-run-windows-protected-your-pc)).

### "Phlix server too old"

**Symptom:** The app shows a persistent "Phlix server too old" screen naming the reported and required versions, with a **Try again** button.

**Fix:** Your server explicitly reports a version older than the app's minimum (the screen names both versions). Update the server, then press **Try again** — the check re-runs in place. A server that does not report a version at all (a very old build) is let through, so if you do not see this screen your server is fine or unversioned.

### Server not reachable

**Symptom:** The app launches but the portal cannot load your library.

**Fix:** Confirm the Phlix server is running and reachable from this PC (open `http://<server>:8096` in a browser). The app hosts the same web portal, so anything the browser can reach, the app can reach.

## Next Steps

- [Casting](./casting.md) — the cast button in the portal player the app hosts
- [Web portal](./web.md) — the same player in any browser
- [Samsung Tizen](./tizen.md) — Smart TV app for the living room
