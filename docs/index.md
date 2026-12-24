---
title: Phlix — self-hosted media server for movies, TV, music, photos & home videos
description: Official Phlix documentation — install a self-hosted media server for movies, TV shows, music, and photos, with guides for users, developers, and Hub administrators
layout: home

hero:
  name: "Phlix"
  text: "Media server for everyone"
  tagline: "Stream your movies, TV shows, music, photos, and more — self-hosted on your own hardware."
  actions:
    - theme: brand
      text: Install Phlix
      link: /install/linux
    - theme: alt
      text: Get Started
      link: /first-run
    - theme: alt
      text: Architecture & Internals
      link: /dev/architecture-server
    - theme: alt
      text: Plain-English Glossary
      link: /glossary

features:
  - icon:
      src: /icons/install.svg
      alt: ""
    title: Install
    details: "Linux, Docker, Windows, macOS, and Kubernetes installation guides"
    link: /install/linux
    linkText: View install guides

  - icon:
      src: /icons/libraries.svg
      alt: ""
    title: Libraries
    details: "Organize and browse your movies, TV shows, music, photos, books, and audiobooks"
    link: /libraries/overview
    linkText: Library docs

  - icon:
      src: /icons/clients.svg
      alt: ""
    title: Clients
    details: "Web portal plus first-party apps shipping for Windows and the terminal — iOS, Android, Samsung Tizen, and Roku builds are ready but their store listings are not published yet; see each client page for today's install path"
    link: /clients/overview
    linkText: View clients

  - icon:
      src: /icons/advanced.svg
      alt: ""
    title: Advanced
    details: "Hardware transcoding, Live TV/DVR, reverse proxy, backup & restore, and ARR integration"
    link: /advanced/hardware-transcoding
    linkText: Advanced guides

  - icon:
      src: /icons/architecture.svg
      alt: ""
    title: Architecture & Internals
    details: "Server & Hub architecture, plugin SDK, pairing protocol, event reference, and test harness"
    link: /dev/architecture-server
    linkText: Engineering docs

  - icon:
      src: /icons/hub-admin.svg
      alt: ""
    title: Hub Admin
    details: "Deploy and manage a Phlix Hub — relay tuning, abuse handling, data-handling guidance, and federation policy"
    link: /hub-admin/overview
    linkText: Hub admin docs
---

## What these docs cover

These pages describe the **current** Phlix estate: `phlix-server` (the media
server), `phlix-hub` (the optional Hub and relay service), the `phlix-ui` web
portal, and the shared contract packages (`phlix-shared`, `@phlix/contracts`).
The estate moves continuously, so the docs carry their own currency markers:
feature pages open with a **Since:** stamp, and every page shows a
**Last updated** date drawn from the source file's git history. A **Since:**
stamp always names the project whose version line it belongs to — e.g.
**Since:** `phlix-ui 0.18.0` or **Since:** `phlix-shared 0.59.0` — never a bare
version number, because the components (`phlix-server`, `phlix-hub`, `phlix-ui`,
`phlix-shared`, `@phlix/contracts`) release on independent version lines and a
bare `0.18.0` would not say which one the feature shipped in. These user-facing
feature pages are written against a `phlix-ui` (web portal) release unless the
stamp names another component. The rule is machine-enforced:
`tests/page-meta.test.ts` fails the docs suite on any bare stamp. Looking for a
feature that may postdate a page's stamp? Check the project changelogs
([phlix-server](https://github.com/detain/phlix-server),
[phlix-hub](https://github.com/detain/phlix-hub)) — if the feature shipped
there but is missing from this page, trust the changelog and
[nudge us](https://github.com/detain/phlix-docs/issues) — or read
[Contributing](/dev/contributing) and fix it yourself.

## Why Phlix?

The question a newcomer actually has: what does this do differently from the names
you've already heard?

- **Your machine is the product.** Phlix runs entirely on hardware you own. No vendor
  account is needed to install, sign in, or watch anything — the first account you
  create lives on your server and that server alone
  ([First run](/first-run)).
- **Remote access without opening ports.** The *optional* Hub keeps your media at home
  and still lets you reach it from anywhere: your server dials one outbound connection
  and the relay rides that open line — no port-forwarding, no public IP, and your media
  never lives on the Hub ([What is the Hub?](/hub/what-is-the-hub)).
- **Watch parties, built in.** Play/pause kept in sync across browsers, TVs, and phones
  in one shared room — a core feature, not a bolt-on plugin
  ([Watch Together (SyncPlay)](/advanced/syncplay)).
- **First-party clients, not just a web page.** Besides the web portal, first-party
  apps ship for Windows and as a full-window terminal client. Builds also exist for
  Samsung Tizen and Roku TVs and for iOS and Android, but their TV and mobile store
  listings are not published yet — today Tizen, Roku, and Android install via GitHub
  release download or sideload, and iOS is built from source
  ([Clients](/clients/overview) has each platform's availability).

In short: Plex is the polished commercial option, but much of it routes through the
vendor's cloud and account; Jellyfin shares Phlix's fully-local philosophy; Emby sits
between them with some features behind a paid tier. Phlix's bet is that the Hub relay,
watch-party sync, and TV-native clients belong **in** the product. It is also a younger
project with a smaller [plugin ecosystem](/plugins/plugin-catalog) than any of the three — read the pages, weigh
it honestly, and decide.
