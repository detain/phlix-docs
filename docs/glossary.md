---
title: Glossary
description: Plain-English meanings of the technical words Phlix docs use
---

# Glossary

Everyday meanings for the jargon this documentation uses. Each entry is one plain
sentence; linked pages tell the full story.

## Product names

Each part of the estate has one **canonical name**: the brand form to reach for in
page titles, front-matter `description`s, nav labels and headings. The table below
is that registry; it fixes which brand name belongs to which product rather than
banning the other registers.

Those registers are ratified in
[Contributing → Documentation writing style](dev/contributing.md#documentation-writing-style):
the capitalized brand name in title and label positions, a lowercase generic in
running prose ("restart the Phlix server"), and the code-font repo slug when
writing about artifacts (`phlix-server`). All three are correct in their slot, so
a page may say "the Phlix server" in mid-sentence while its title names the same
product in the brand form — that is the law working, not a page contradicting the
registry. Mass-normalizing one form over another is a rejected edit.

The server's canonical entry is the full brand **Phlix Media Server**, the string
the product uses in its own output: the DLNA `friendlyName`, the systemd unit
`Description`, the config `name` shown in the portal header. Quote it verbatim
when writing about those. **Phlix Server** is the same brand register with the
word *Media* dropped — equally correct in a title or label, and the same product.

The **Page** column links the page that covers each product. A page title renders
that name in title case and sometimes adds a qualifier — "Samsung Tizen App",
"Phlix Console Client" — which is the same product in the same register, not a
further name for it.

| Product | Canonical name | Short form | Page |
|---------|----------------|------------|------|
| The software you install at home | **Phlix Media Server** | the server | [What Phlix is](index.md) |
| Optional address book and remote door | **Phlix Hub** | the Hub | [What is the Hub?](hub/what-is-the-hub.md) |
| The interface in a browser | **Web portal** | the portal | [Web Portal](clients/web.md) |
| Native Windows desktop client | **Windows app** | the Windows app | [Windows App](clients/windows.md) |
| Full-window terminal (TUI) client | **Console client** | the console client | [Phlix Console Client](clients/console.md) |
| iOS and Android client | **Mobile app** | the mobile app | [Mobile App](clients/mobile.md) |
| Samsung TV client | **Tizen app** | the Tizen app | [Samsung Tizen App](clients/tizen.md) |
| Roku TV client | **Roku channel** | the Roku channel | [Roku Channel](clients/roku.md) |

**ABR (adaptive bitrate)** — the player automatically stepping video quality up or down
to match your connection, so a stream keeps playing instead of buffering when the line
gets busy.
See [Stream quality / ABR](developers/stream-quality-abr.md).

**Bearer (token)** — "whoever *bears* this string gets in": the way Phlix apps attach
their login token to each request, like showing a wristband instead of an ID.
See **Token** below.

**CRF (constant rate factor)** — the quality dial for software video encoding: instead
of a fixed bitrate, each frame gets the bits it needs to hold a chosen quality level —
lower numbers mean better picture and bigger files.
See [Stream quality / ABR](developers/stream-quality-abr.md).

**Cookie custody** — the browser's arrangement for holding your login token: the site
stores it in an HttpOnly cookie that page scripts can't read, and the browser attaches it
to requests automatically. Native apps (TVs, phones, consoles) keep **bearer custody**
instead — they hold the token themselves and send it as a header. See
[Auth architecture](dev/auth-architecture.md).

**DLNA** — the family of standards that lets smart TVs, game consoles, and media players
on your local network find a media server by themselves and stream from it. Phlix answers
those discovery calls out of the box.
See [DLNA server](advanced/dlna.md).

**DTS (Digital Theater Systems)** — a surround-sound audio codec common on movie discs.
Many TVs and receivers can't decode it bit-faithfully, so Phlix often re-encodes DTS
tracks for those clients.
See [file formats Phlix plays directly](faq.md#which-file-formats-does-phlix-play-directly-and-which-need-transcoding).

**EAC3 (Enhanced AC-3)** — a surround-sound audio format (the "E" version of Dolby
Digital). You'll see it in client codec lists; a TV or speaker that can't decode it
needs the server to transcode the audio.
See [file formats Phlix plays directly](faq.md#which-file-formats-does-phlix-play-directly-and-which-need-transcoding).

**Estate** — the whole family of Phlix projects taken together: the server, the Hub, the
web portal, the client apps, and the shared packages they all build on. When these docs
say "the estate", they mean everything at once rather than any single app.
See [What these docs cover](index.md#what-these-docs-cover).

**Federation** — hubs talking to *other hubs*, with cryptographic handshakes, so a
person on one hub's address book can reach servers shared from another. Advanced; a hub
administrator can switch it off.
See [Federation policy](hub-admin/federation-policy.md).

**HEVC (H.265)** — the modern video codec that delivers roughly half the file size of
H.264 at the same picture quality. Older devices often can't decode it, in which case the
server transcodes on the fly.
See [file formats Phlix plays directly](faq.md#which-file-formats-does-phlix-play-directly-and-which-need-transcoding).

**HLS (HTTP Live Streaming)** — how Phlix actually delivers video to players: each title
is cut into small segments served over ordinary HTTP, so the player keeps playing through
a busy connection and can change quality mid-stream.
See [Streaming protocols](developers/streaming-protocols.md).

**Hub** — a separate, optional service that acts as your address book and remote door:
you claim your servers on it, and it helps your devices find and reach them from outside
your home. Your media never lives on the Hub.
See [What is the Hub?](hub/what-is-the-hub.md).

**Invite link** — a one-time URL you create on the Hub that lets one person join your
server as a user or collaborator without you typing out a password. After it's used (or
you revoke it) it stops working.
See [Invite links](hub/invite-links.md).

**Mount** — attaching a folder or disk (a drive, a NAS share, a Docker volume) so the
Phlix server can see the files inside it. A library scans a mount; if nobody mounted
the drive, Phlix can't watch it.
See [Docker volume mounts](install/docker.md#_4-volume-mounts).

**NAT** — the address-translation your home router does so twenty devices can share one
public IP. Its side effect: computers on the internet can't simply knock on your
server's door — which is exactly the problem the Hub's relay was built to avoid.
See [Remote access](hub/remote-access.md).

**NVENC** — Nvidia's dedicated on-GPU video encoder. When a supported Nvidia card is
configured, transcoding runs there instead of eating CPU cores.
See [Hardware transcoding](advanced/hardware-transcoding.md).

**OPDS** — Open Publication Distribution System: a standard "catalog feed" format that
ebook readers (Ubooquity, KyBook and friends) use to browse and download books over the
internet. Phlix's book library serves its shelves as an OPDS 1.2 feed.
See [Books](libraries/books.md#opds-feed-url).

**Relay** — the Hub's long-lived connection trick: your server dials *out* to the Hub
and keeps the line open, and remote browsing flows back over that already-open line.
No ports opened on your router, no public IP needed.
See [Remote access](hub/remote-access.md).

**Reverse proxy** — a front-door web server (nginx, Caddy, Traefik…) that owns your
domain name and HTTPS certificate and forwards requests to Phlix behind it. You visit
`https://phlix.example.com`; the proxy talks to `127.0.0.1:8096` so you never have to.
See [Reverse proxy](advanced/reverse-proxy.md).

**SSDP** — the local-network shout ("anyone here who serves video?") that lets DLNA
devices and some apps discover your server without you typing an address. Home-LAN only;
it's the first thing that stops working when you leave the house.
See [DLNA server](advanced/dlna.md).

**TMDB (The Movie Database)** — the community-run database of movie and TV metadata
(titles, years, posters, plots, cast) that Phlix queries to match your scanned files to
real entries. Metadata lookups go out; your media never does.
See [Movies library](libraries/movies.md).

**Login session** — one signed-in device on your account (technically a *login family*: a sign-in plus every token refreshed from it). You review and end these in Settings → Sessions. Not the same as a **playback session**, the legacy registry of devices that are playing or remote-controllable. See [Device Sessions](advanced/device-sessions.md).

**Token** — the login receipt your server hands the app after the right password: a
signed string (`JWT`) that says "this is Maya, expires at 9pm." Apps show it with every
request instead of your password. It can expire and be refreshed — and anyone holding it
holds the access, so who holds it matters: TV/phone/console apps keep it in the device's
secure storage, while a browser session hands it to the site's HttpOnly cookie jar, where
page scripts can't read it. See **Bearer (token)** above and
[Auth architecture](dev/auth-architecture.md).

**Transcode** — re-encoding video *while you watch* so a picky device can play it, or
shrinking it to fit a slow connection. Costs the server real CPU; a direct connection
that "just works" skipped transcoding.
See [Hardware transcoding](advanced/hardware-transcoding.md).

**Tunnel** — inside a relay connection, each browsing session gets its own private pipe
(a "tunnel" multiplexed over one socket) so your server's HTTP responses find their way
back to the right remote device. You'll mostly meet the word in logs.
See [Hub architecture](dev/architecture-hub.md).

**VAAPI (Video Acceleration API)** — the Linux interface that lets Intel and AMD GPUs do
the video encode/decode work. On a Linux machine with a supported GPU, this is the
accelerator Phlix's transcoding settings point at.
See [Hardware transcoding](advanced/hardware-transcoding.md).

**Watch Together** — the everyday name for watching the same title in lockstep with
other people: one person hosts, the rest follow. The technical name is **SyncPlay**,
and the session you start is a **group** (older docs called it a *watch group*).
See [Watch Together (SyncPlay)](advanced/syncplay.md).

**Web portal** — the Phlix interface you open in a browser (the Vue app served at `/app`), on both a media server and the Hub. Docs use "web portal" everywhere instead of "web app", "web UI" or "web client".
See [Web Portal](clients/web.md).

**WebSocket** — a phone-call connection (the internet kind): unlike ordinary web
requests that ask-and-hang-up, a WebSocket stays open both ways, which is how Watch
Together groups deliver "someone just paused" a quarter-second later instead of on page refresh.
See [Watch Together (SyncPlay)](advanced/syncplay.md).

## Related Pages

- [What is the Hub?](hub/what-is-the-hub.md)
- [First run](first-run.md) — where most of these words first appear
- [Troubleshooting](troubleshooting.md)
