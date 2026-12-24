---
title: Engineering Docs
description: Phlix internals for contributors — server and Hub architecture, the coroutine runtime, protocols, database schemas, client build guides, and release process
---

# Engineering Docs

Internals for people working *on* Phlix. For guides on extending it, see the
[Developer docs](/developers); for API and CLI specifics, see the
[Reference](/reference).

New contributors should start with
[Contributing to Phlix](/dev/contributing) and
[Server architecture](/dev/architecture-server).

This page maps every entry in the Engineering sidebar tree, so readers who
arrive through search still get the complete map. The tree (and this page)
also carry the Streaming & Providers group whose pages live under
`/developers` — the same group rides in both technical trees by design.

## Architecture

- [Server architecture](/dev/architecture-server)
- [Hub architecture](/dev/architecture-hub)
- [Auth Architecture (Bearer & Cookie)](/dev/auth-architecture)
- [Coroutine runtime (Workerman 5 + Swoole)](/dev/coroutine-runtime)
- [Pairing Protocol Specification](/dev/pairing-protocol)
- [Relay Protocol Specification](/dev/relay-protocol)
- [Hub database schema](/dev/schema-hub)
- [TLS Certificates](/dev/tls-certificates)
- [Event reference](/dev/event-reference)

## Relay Internals

- [Tunnel / TunnelManager](/dev/relay/tunnel)
- [Frame Decoder / Encoder](/dev/relay/frame-decoder)
- [Idle Reaper](/dev/relay/idle-reaper)
- [WS Multiplexer Plan (design record)](/dev/relay/ws-multiplexer-plan)

## Plugin SDK

- [Plugin SDK](/dev/plugin-sdk)
- [Plugin Manifest](/plugins/manifest)
- [Install from Catalog](/plugins/install-from-catalog)
- [Install from URL](/plugins/install-from-url)
- [Managing Plugins (Admin UI)](/plugins/admin-management)
- [Plugin Catalog](/plugins/plugin-catalog)
- [Trusted Plugin List](/plugins/trusted-plugin-list)

## Developer Guides

- [Auth Providers](/plugins/auth-providers)
- [Plugin Developer Guide](/plugins/developer-guide)
- [Arr API Clients](/dev/arr-clients)
- [Shared Schemas & Catalogs](/dev/shared-schemas)
- [Library Scan Worker](/dev/library-scan-worker)

## Developer Reference

- [Contributing to Phlix](/dev/contributing)
- [Media API Contract](/dev/server-contracts-media)
- [Admin SPA (admin-ui)](/dev/admin-spa)
- [Admin Gate Invariant](/dev/admin-gate-invariant)
- [Test Harness](/dev/test-harness)
- [Debug Recipes](/dev/debug-recipes)
- [Release Process](/dev/release-process)

## Client App Build Guides

- [Mobile (iOS & Android)](/dev/client-mobile)
- [Samsung Tizen](/dev/client-tizen)
- [Roku](/dev/client-roku)
- [Windows](/dev/client-windows)
- [Console Client Build](/dev/client-console)

## Streaming & Providers

These pages document the subsystems at the `/developers` urls; they are listed
here because the sidebar tree on every Engineering page shows them (and on
`/developers` pages too — one shared group, so the trees cannot drift):

- [Streaming Protocols](/developers/streaming-protocols)
- [Stream Quality / ABR](/developers/stream-quality-abr)
- [Music Providers](/developers/music-providers)
- [IPTV](/developers/iptv)
- [HDHomeRun](/developers/hdhomerun)
- [DVB-T](/developers/dvbt)
- [DVR](/developers/dvr)
- [Schedules Direct](/developers/schedules-direct)
- [Media Index API](/developers/media-index-api)
- [Comskip / Live](/developers/comskip-live)
- [Chromaprint](/developers/chromaprint)
- [Scrobbler Plugins](/developers/scrobbler-plugins)
- [Last.fm Plugin](/developers/lastfm-plugin)
- [Intro/Outro Detection](/developers/intro-outro-detection)
- [Subtitle Processing](/developers/subtitle-processing)
- [Theme Media](/developers/theme-media)
- [Trailers & Extras](/developers/trailers-and-extras)
- [Smart Playlists](/developers/smart-playlists)
- [Collections](/developers/collections)
- [Discovery](/developers/discovery)
- [UI Themes](/developers/ui-themes)
- [Hardware Acceleration](/developers/hardware-acceleration)
