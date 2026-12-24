---
title: Clients
description: Phlix client apps for TVs, phones, desktop, and the web
---

# Clients

## TL;DR

Phlix is available on a wide range of platforms — from living-room TVs to phones to the web browser on your laptop.

## Available Clients

| Platform | What it is | Getting it today |
|----------|------------|------------------|
| [Windows](./windows) | Native desktop app — an Electron shell over the web portal, plus tray, media-key, and deep-link integration | Installer from GitHub releases; no Microsoft Store listing yet |
| [macOS / Linux](./web) | Web portal in any current browser (Safari, Chrome, Firefox, Edge) | Nothing to install. The Electron desktop source can be built for either, but no macOS or Linux artifacts ship and that route is unsupported |
| [Mobile](./mobile) | iOS & Android app (iOS 15+, Android 10+) | Android: sideload the APK from GitHub releases. iOS: build from source. No App Store or Google Play listing yet |
| [Web](./web) | The portal your server itself serves | Nothing to install — open `http://<your-server>:8096/app` from any browser on your network |
| [Roku](./roku) | Channel app for Roku streaming players and TVs | Developer sideload from GitHub releases; not in the Roku Channel Store yet |
| [Samsung Tizen](./tizen) | Smart TV app for 2018-and-newer Samsung TVs | `.wgt` sideload from a USB drive; Galaxy Store listing pending |
| [Console](./console) | Full-window terminal (TUI) client with poster-grid browsing and in-terminal playback | PHAR from GitHub releases; needs PHP 8.3 (gd, pcntl) and ffmpeg |

## Casting

Every app with a cast button can hand the current item to a device on your network — Chromecast, AirPlay, Roku or DLNA. That is every Phlix app except the Roku channel, which plays video but has no cast button: a Roku box is a cast *target*, not a sender. See [Casting to Your TV](./casting.md) for which families each app offers and why a device you can see may still refuse to play.

## Skip Button

Phlix supports the [Skip Button protocol](../reference/skip-button-protocol) for hands-free navigation during intros and recaps.
