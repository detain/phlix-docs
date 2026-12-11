---
title: Hub Claim Guide
description: Connect your Phlix Server to a Phlix Hub for remote access and multi-server management.
---

# Hub Claim Guide

**Since:** phlix-ui 0.18.0

## TL;DR

Claiming links your self-hosted Phlix server to a Phlix Hub account so you can access it remotely without configuring port forwarding or a VPN. As the server admin, you start **Hub Pairing** from your server's **Admin → Remote Access** page, click **Initiate Pairing** to get a short claim code, enter it on the Hub dashboard, and the Hub immediately gains access to your server's libraries and live streams.

<!-- phlix-capture:claim-server — pending screenshot; roster scripts/screenshots.manifest.mjs -->

## Hub Claim Flow

Work through these steps on both your server and the Hub dashboard.

### 1 — Server Admin: Open Remote Access

On your Phlix server, sign in as an administrator and navigate to:

**Admin → Remote Access**

Expand the **Hub Pairing** section. Its status reads "Not paired", or "Paired" with the server ID if the server is already linked.

### 2 — Server Admin: Initiate Pairing

Click **Initiate Pairing**. A dialog opens: enter your Hub's URL and a friendly server name (e.g. "Living Room Server" or "NAS-Phlix") — the name is what will appear in the Hub dashboard — and confirm.

The dialog then shows the claim code: four characters, hyphen, four characters (like `XXXX-XXXX`). The alphabet includes digits as well as letters and deliberately omits the confusable characters `I`, `O`, `0`, and `1`, so a code is unambiguous to read and type. The code is case-insensitive and is valid for **10 minutes**.

Record the code and switch to your Hub dashboard. Complete the Hub dashboard steps before the 10 minutes elapse; if the code expires, initiate pairing again to get a fresh one.

::: info
The 10-minute expiry is intentional. A short window reduces the risk of a claim code being intercepted or reused if it has been shared over an insecure channel.
:::

### 3 — Hub Dashboard: Claim the Server

Open the Hub web portal at `https://hub.phlix.app` (replace with your Hub's
actual URL if you self-host). If you do not have a Hub account yet, create one
there first — see [What Is the Hub?](./what-is-the-hub.md). The Hub opens on
**My Servers** (`/app/servers`) — claiming happens right here.

Enter the claim code from step 2 into the **Claim Code** field and click **Claim**.
(The legacy `/claim-server` page still works, but `/app/servers` is the current
entry point.)

The Hub immediately verifies the code with your server. On success:

- Your server appears in **My Servers** with the name you set in step 2
- The server's libraries become available to any Hub user you grant access to
- The Hub relay tunnel is established, enabling remote playback

### 4 — Verify the Connection

Back on your Phlix server, click **Poll for Completion** in the pairing dialog. The server confirms the claim with the Hub, the dialog closes, and the **Hub Pairing** section on the **Admin → Remote Access** page now reads **Paired** and lists the server ID and the Hub URL you are connected to.

On the Hub dashboard, the server card shows a green "Online" indicator. Clicking the server opens the Hub's server detail view, which displays the server's libraries and current playback status.

## CLI Alternative

Server administrators who prefer the command line can pair from the server with
the `pair-with-hub.php` script. It performs the same flow as the web dialog: it
requests a claim code from the Hub, prints it for you to enter on the Hub
dashboard, and polls automatically until the claim completes:

```bash
php scripts/pair-with-hub.php https://hub.phlix.app "Living Room Server"
```

- First argument — your Hub's base URL
- Second argument — a friendly server name shown in the Hub dashboard

The script initiates pairing, prints a claim code, and polls the Hub until you
enter that code at `https://hub.phlix.app/claim-server` (the `/claim-server`
page the script itself prints; the dashboard entry point is `/app/servers`).
On success it prints the server ID, stores the enrollment, and starts the
heartbeat loop:

```text
Pairing initiated.
Claim code: W7QK-4ZRB
Enter this code at https://hub.phlix.app/claim-server
Claimed! Server ID: <uuid>
Pairing complete. Server is now connected to the hub.
```

Once paired, claim a `*.phlix.media` subdomain (if your hub offers one):

```bash
php scripts/claim-subdomain.php
```

To unclaim (disconnect the server from the Hub), use the Hub web portal:
open **My Servers** (`/app/servers`), select the server, and choose
**Unclaim Server** from its settings. There is no dedicated unclaim script.
Removing the claim terminates the relay tunnel and shared libraries become
inaccessible to Hub users immediately.

## What Can Go Wrong

### Claim code has expired

**Symptom:** The Hub dashboard shows "Claim code is invalid or has expired" when you try to submit the code.

**Fix:** Return to your server's **Admin → Remote Access** page, expand **Hub Pairing**, and run **Initiate Pairing** again to get a fresh code. Work quickly — the new code also expires after 10 minutes. Ensure you start the Hub dashboard step before generating a new code so the window is as short as possible.

### Server has already been claimed

**Symptom:** The Hub dashboard shows "This server has already been claimed by another Hub account."

**Fix:** A server can only be claimed by one Hub account at a time. To transfer ownership, the current Hub admin must first unclaim the server from **My Servers** (`/app/servers`) — select the server and choose **Unclaim Server**. Once unclaimed, any Hub account can claim it.

### Network isolation — server cannot reach the Hub

**Symptom:** The Hub dashboard spins indefinitely after you submit the claim code, then reports "Could not reach server."

**Fix:** The server needs outbound HTTPS access to the Hub's URL (port 443). Check that your server's firewall allows outbound HTTPS connections. If the server is on an isolated network, a proxy or VPN may be required for initial claim. After the claim, ongoing remote access rides the same direction: the server keeps a single outbound relay tunnel open to the Hub (the Hub's tunnel listener is port 8802 by default), so no inbound port is ever needed on the server — but blocking the server's egress will sever remote access.

### Claim code entered incorrectly

**Symptom:** "Invalid claim code" even though you are certain the code was entered correctly.

**Fix:** The Hub ignores formatting differences: it strips spaces and hyphens and uppercases the input, so `dr4q 7axb`, `DR4Q-7AXB`, and `DR4Q7AXB` are all the same code. If a correctly typed code is still rejected, the code has almost certainly expired (they live for 10 minutes) rather than failed a format check. Initiate pairing again for a fresh code; if it still fails, check for extra invisible characters from copy-pasting and retype it manually.

## Next Steps

- [Hub remote access](./remote-access.md) — Access your server from outside your home network using the Hub relay
- [Hub administration](https://hub.phlix.app/app/admin/dashboard) — Manage users, logs, and settings from the Hub admin console (admins only; on a self-hosted hub, the same `/app/admin/dashboard` path on your hub URL)
- [Libraries overview](../libraries/overview.md) — Add or manage media libraries after your server is connected
