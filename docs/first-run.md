---
title: First Run
description: From a freshly installed Phlix Server to your first playing title
---

# First Run

## TL;DR

There is no separate setup wizard. A fresh Phlix server is simply a login
page: you create the first account (which automatically becomes the administrator),
then add a library folder and press scan. Ten minutes — start to watch — once the
server itself is installed. Not there yet? The install guides add roughly 10–20
minutes (about 15 on Linux), so plan for about half an hour from blank machine to
first title.

Every term used below that sounds like jargon is defined in the
[Glossary](glossary.md).

## Before you start

- Phlix is **installed and running** on some machine (see
  [Install](install/linux.md) if that hasn't happened yet).
- Your media files are **on a folder the server machine can read** — a local disk path,
  or a network share mounted into the server's filesystem (see
  [Libraries](libraries/overview.md)). Phlix scans the server's own folders; it cannot
  browse your laptop's disk from across the room.

## Step 1 — Open the web portal

On any device on the same network, visit:

```text
http://<your-server>:8096/app
```

The plain address `http://<your-server>:8096/` redirects there. You'll see a sign-in
card — **Username or email**, **Password**, **Sign in** — and a link to create an
account.

::: warning Do this on a trusted network
`8096` is the server's plaintext HTTP portal. Anyone on the same network can see the
password you type in Step 2. Run the first-time setup at home, over the LAN — not over
public Wi-Fi — and complete the [Hardening Checklist](security/hardening.md) (TLS in
front before anything reaches the internet) **before** following any of the remote-access
guides, which build on this same account.
:::

## Step 2 — Create the first account (it becomes admin)

Press the sign-up link and fill in:

- **Email** — a valid address; this is also a login name.
- **Username** — at least 3 characters.
- **Password** — at least 8 characters, but that figure is the *enforced floor*, not the
  norm. This first account is your administrator, so choose a long, unique password: the
  [Hardening Checklist](security/hardening.md) §8 recommends at least 12 characters for it
  (an owner can raise the floor itself with the `auth.password.min_length` setting).
- **Confirm password** — mandatory: repeat the password ("Repeat your password").
  The form won't submit until the two entries match.

Normally sign-ups on a Phlix server wait for admin approval (the default
signup mode — see [Adding people](adding-people.md)). The **first account ever**
is the bootstrap exception: it's created active *and* as an administrator, immediately,
on any fresh server. No email verification is involved — the "email" is just a label and
a login handle, and nothing is mailed at sign-up. A fresh server sends no mail at all;
what it *can* send once you configure it is in
[Mail this server sends](#mail-this-server-sends).

Sign in with those credentials. You land on **Browse**, which is, as expected, empty.

## Step 3 — Point Phlix at your media

Go to **Admin → Libraries** and press **Add library**:

- **Name** — anything you'll recognize ("Movies", "Kids TV").
- **Type** — one of: movie, series, music, photo, video, book, audiobook.
- **Paths** — the folders to scan, one per line. They must exist **on the server's
  filesystem**; a missing or unreadable folder is flagged.

Save, then run **Scan** on the new library (the row shows live progress). A first scan
also fetches metadata and artwork for movies and shows — expect it to take longer than
later rescans. When it finishes, titles appear under Browse.

::: tip Folders can be managed later without drama
The library's menu has **Rescan**, **Recheck all metadata**, **Prune removed** (drop
index rows for files you deleted), and **Regenerate media assets** (posters, previews).
You can also add more paths to the same library by editing it.
:::

## Step 4 — Watch something

Click any title, press play. The web player usually starts instantly. If it buffers or
looks off, your device may have needed the server to convert the video on the fly
(*transcoding*) — that's normal; see
[Hardware transcoding](advanced/hardware-transcoding.md) if your server struggles.

## Ports at a glance

A fresh Phlix server listens on two TCP ports; enabling DLNA (off by default)
adds exactly one more — the UDP :1900 discovery listener on the LAN. Open only
what you actually use, and scope your firewall rules to your LAN (worked
`ufw`/`firewalld` examples: [Troubleshooting](troubleshooting.md)):

| Port | Protocol | What it is | Who needs it |
| --- | --- | --- | --- |
| 8096 | TCP | Web portal (`/app`), REST API, streaming | Every client device on your network |
| 8097 | TCP | WebSocket — watch parties (SyncPlay) | Only if clients connect to SyncPlay directly rather than through the Hub relay |
| 1900 | UDP | SSDP multicast — DLNA discovery (announcements and search replies) | LAN only, and only once DLNA is switched on in `config/dlna.php` and the service is restarted |

DLNA is not a separate port: its device description, browse and streaming
endpoints ride the already-open :8096, so turning the feature on opens **no**
new inbound TCP hole. The switch must be set in the config file followed by a
full restart — a fresh install never spawns the discovery worker, so the
admin-UI toggle alone cannot bring :1900 up
([DLNA Server](advanced/dlna.md)).

Nothing else needs an inbound hole. If you claim the server to a Hub, remote
access rides a single **outbound** connection the server keeps to the Hub's
tunnel port (8802 by default) — your router and firewall stay untouched
([Claim your server](hub/claim-server.md)). If you self-host a Hub of your own,
its listener map — 8800 dashboard/API plus the 8802/8803 relay surfaces — is in
[Hub architecture](dev/architecture-hub.md); the SyncPlay relay (8804) and the
hub-to-hub federation tunnel (8805) are covered in
[Federation policy](hub-admin/federation-policy.md).

## Good next steps

- **Harden before you expose** — work through the [Hardening Checklist](security/hardening.md)
  and, if the server will be reachable from outside the LAN, the
  [Reverse Proxy guide](advanced/reverse-proxy.md). Every remote-access option below assumes
  this step is done.
- **Add the rest of the household** — profiles vs. real accounts:
  [Adding People to Your Household](adding-people.md).
- **Cast to your TV** — DLNA is shipped **off**; flip it on in `config/dlna.php`
  and restart the server (the Admin → DLNA toggle alone won't bring discovery up),
  and compatible TVs will find the server on the LAN.
- **Watch from outside the house** — claim the server on a Hub:
  [Claim your server](hub/claim-server.md). (A *relay* handles the hard part —
  no router settings to touch.)
- **Watch together with friends** — [Watch Together (SyncPlay)](advanced/syncplay.md).
  Heads-up: it needs your server's port **8097** reachable by your guests, which home
  networks usually don't offer by default.
- **Keep your data safe** — [Backup & restore](advanced/backup-restore.md).

## Mail this server sends

A fresh install sends **no** email: both mail surfaces ship switched off or
unconfigured, and nothing is ever mailed at sign-up. What the server *can* send,
once you wire it up:

**Admin-issued password resets.** An administrator presses **Reset password** on
a user's row in **Admin → Users**. That mints a single-use token, stores only its
hash with a **15-minute expiry**, and emails the reset instructions to the address
on that account. The user redeems the token at `POST /api/v1/auth/reset-password`
with their new password. Issuing the reset revokes the account's existing sessions
and holds it until the password is actually changed. There is **no self-service
"forgot password"** — a locked-out user can't trigger this mail themselves; only
an admin can.

**The weekly newsletter.** A per-user watch report queued on a schedule and
drained in batches. Recipients are *active* users — anyone with a recorded login
in the last `active_user_days` (default 30). There is no signup checkbox to opt
in or out; the schedule itself is the opt-in, and the `enabled` switch below is
the only off button.

Both ride PHP's built-in `mail()`, so Phlix carries no SMTP username or password
of its own — delivery goes through whatever transport the server's PHP/OS is
configured with (`sendmail_path` in `php.ini`, or a local MTA that speaks SMTP to
your provider). The Phlix-side knobs all live in `config/newsletter.php`:

| Key | Default | What it does |
| --- | --- | --- |
| `enabled` | `false` | Switches the weekly newsletter timer on. Does **not** gate reset mail — a configured `from_email` alone makes resets sendable. |
| `from_email` | *(unset)* | The sender address for **all** mail, resets included. While it stays blank, both send paths **refuse** — no placeholder sender is invented — and the reset endpoint tells you to use the CLI instead. |
| `from_name` | `Phlix Media Server` | Display name on the `From:` header. |
| `send_day` / `send_hour` | `0` / `9` | Weekly slot the campaign runs in (Sunday, 09:00 server time). |
| `batch_size` | `50` | Emails drained per pass. |
| `active_user_days` | `30` | Login-recency window that picks newsletter recipients. |
| `subject_template` | `Your Phlix Weekly Watch Report` | Subject line; `{$week_start}` / `{$week_end}` expand to the report window. |
| `base_url` | *(empty)* | Public URL the links inside the mail point at. Empty derives from `hub.public_url`; if that is empty too, the email ships with no links at all. |

Reset mail additionally needs the target account to have an email address on
file; a user without one gets the same refusal pointing at the CLI.

## If you get locked out

There is no self-service "forgot password" — you can't trigger a reset email on
your own. If another admin can reach the server, they can issue a mailed
one-time token for you (**Admin → Users → Reset password**, and it only sends
once `newsletter.from_email` is configured — see
[Mail this server sends](#mail-this-server-sends)). The universal route is on
the server itself, at a terminal:

```bash
php bin/phlix user:reset-password <username-or-email>
php bin/phlix user:promote <username>          # (re)grant admin
php bin/phlix user:list                        # who exists at all
```

Run these from the Phlix server's own install directory. See
[CLI reference](reference/cli.md) for the rest of the toolbox.

## Related Pages

- [Libraries overview](libraries/overview.md)
- [Adding people](adding-people.md)
- [Glossary](glossary.md)
- [Troubleshooting](troubleshooting.md)
- [Plugins](plugins/install-from-catalog.md)
