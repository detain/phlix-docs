---
title: Casting to Your TV
description: Sending the item you are watching from a Phlix app to a Chromecast, AirPlay, Roku or DLNA device on your local network
---

# Casting

**Since:** phlix-ui 0.12.0 for the four server-side cast backends; the cast button in the player control bar shipped with `@phlix/ui` 1.1.0.

Phlix can hand the title you are watching over to a device on your network — a Chromecast, an AirPlay speaker or Apple TV, a Roku box, or any DLNA/UPnP renderer — and let you keep driving it from the app you pressed the button in.

## How casting works in Phlix

Casting here is **server-mediated**. Your app does not open a socket to the TV; it asks the Phlix server to discover the device and push the item to it, and then keeps asking the server to control playback. Three consequences follow, and most "casting is broken" reports turn out to be one of them:

- **You must be signed in.** Every cast endpoint sits behind the normal account auth gate, and a take-over is refused when the server cannot name an owner for the session. Casting is not an anonymous feature.
- **Sender, server and receiver all have to be on the same LAN.** Discovery is a multicast shout on the local network, and the server will only ever talk to a device address inside private space (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`). A device reached through the Hub relay, or parked on a different subnet, is invisible to this path.
- **The receiver pulls the stream from your server, not from your phone.** When you take an item over, the app hands the server the signed stream URL it resolved for you, and the device fetches that URL itself. The screen can therefore stay black on a device that is happily listed — see [Why a listed device shows nothing](#why-a-listed-device-shows-nothing).

A cast session is recorded in the server's database rather than in one worker's memory, so controlling it does not depend on which server process answered the first request.

## The four device families

<div class="table-scroll" role="region" aria-label="Cast device family comparison" tabindex="0">

| Family | What shows up | How Phlix finds it | Transport verbs the server exposes |
|--------|---------------|--------------------|-------------------------------------|
| **Chromecast** | Chromecast and Chromecast-built-in TVs and speakers | mDNS `_googlecast._tcp.local.`; device API on TCP `8009` | play/pause, seek |
| **AirPlay** | Apple TVs, HomePods, AirPlay 2 speakers and receivers | mDNS `_airplay._tcp.local.` and `_raop._tcp.local.`; RAOP control on TCP `7000` | pause/resume — no seek, the receiver owns the clock |
| **Roku** | Roku streaming players and Roku TVs | mDNS `_roku-ecnp._tcp.local.`; ECP control on TCP `8060` | none — the member surface is send/launch/key only |
| **DLNA** | DLNA/UPnP MediaRenderers: smart TVs, game consoles, AV receivers | SSDP `M-SEARCH` to `239.255.255.250:1900` | pause, seek — no resume; `play` is the launch verb |

</div>

The last column lists what the server exposes to the mobile and console clients. The web cast menu itself offers only **Take over** and **Send back**, for every family.

### Chromecast

Phlix drives the device's local HTTP setup surface on port `8009` and plays through the Default Media Receiver app. That is deliberately the small, dependency-free path: the full Google Cast sender protocol (the authenticated protobuf-over-TLS channel the Cast SDK uses) is **not** implemented. Most Chromecast-family hardware answers the local surface fine; a firmware or network configuration that only accepts a real Cast sender will not.

Seek on Chromecast is expressed in milliseconds; the player converts your scrub position for you.

### AirPlay

The AirPlay leg Phlix opens is **RAOP** — the audio streaming protocol. The launch body carries an audio URL and content type, so what lands on the device is the item's audio, and the receiver owns the clock (there is no AirPlay seek route). An Apple TV or AirPlay 2 speaker will appear in the list and play; do not expect the TV to switch to a Phlix video screen.

### Roku

A Roku take-over drives the device's External Control Protocol on port `8060`: Phlix launches Roku's **built-in MediaPlayer channel** and posts your stream URL to it. The Phlix Roku channel does not need to be installed on the target for this to work — and correspondingly, what you see on the TV is Roku's plain player, not the Phlix interface.

Roku is the one family with no send-back: the member-facing API exposes send, launch and keypress, but no stop verb, so a Roku row always offers **Take over** and a second take-over simply replaces whatever that device is playing. Stop it on the device itself.

### DLNA

The DLNA leg of casting is **Play To**: Phlix finds renderers on the network and tells them to play your stream over UPnP AVTransport. Renderers report real session state back, so a TV already playing something from your server is badged as active in the list before you touch anything, and choosing it again sends playback back. Seek here is expressed in 100-nanosecond ticks, which is the unit UPnP uses.

This is the opposite direction from the [DLNA MediaServer](../advanced/dlna.md) that makes your Phlix library appear in a TV's source list. The `dlna.enabled` switch belongs to that server side (the SSDP advertiser); casting *to* a renderer does not require it.

## Using the cast menu

The cast button lives in the player's control bar. Opening it queries all four families at once and groups whatever answers by family:

- **Take over** sends the item you are watching to that device. The button then flips to **Send back**, which stops playback on the device and returns the item to the player you cast from (Roku excepted, per above).
- Only one action runs at a time — the rows lock while a request is in flight.
- **No devices found** and **could not list devices** are different messages on purpose. A family that answers nothing is honest and its rows simply do not appear; a malformed answer is reported as a failure rather than pretending the room is empty. Reopening the menu retries discovery only when the whole listing failed — a listing that succeeded once is kept for the rest of the session, so a device that joined the network in between appears after a page reload, not after a reopen.
- The menu closes on **Esc** or a click outside it, and focus returns to the button.
- Volume, quality negotiation and live per-device status polling are not part of this control: use the device's own remote or app for volume, and the quality you cast at is the quality the player had resolved.

## Which apps have a cast button

| App | Cast surface |
|-----|--------------|
| [Web portal](./web.md) | Cast button in the player control bar (the menu described above) |
| [Windows app](./windows.md) | Same portal player, so the same cast button |
| [Samsung Tizen app](./tizen.md) | Same portal player bundle |
| [Mobile app](./mobile.md) | A Cast screen from the detail page and a glyph in the player row; all four backends, with the controls a backend genuinely supports enabled and the rest inert (no seek except Chromecast and DLNA, no stop for Roku, no resume for DLNA) |
| [Console client](./console.md) | Press `C` while an item is selected |
| [Roku channel](./roku.md) | No cast button — a Roku is a cast *target* here, not a sender |

## Why a device does not show up

1. **Same network, same subnet.** The server's shout never crosses a router, and the server refuses to control a non-private address. A device on a guest network, a separate VLAN, or a Wi-Fi band with **client/AP isolation** enabled will not appear. This is by far the most common cause.
2. **Multicast has to be allowed.** Discovery rides UDP `5353` (mDNS: Chromecast, AirPlay, Roku) and UDP `1900` (SSDP: DLNA renderers). Routers and managed switches with IGMP snooping, "multicast enhancement" off, or multicast filtering between ports can swallow it. If you only ever need one family, checking that family's port is the quick test.
3. **Discovery is live, and slow.** The first open of the menu queries the network rather than reading a cache (a listing that succeeded is then kept for the session), and an AirPlay lookup queries two service types, so a few seconds of "searching" is normal, not a hang.
4. **The family may be switched off.** Chromecast, Roku and AirPlay each have an admin setting — see [Turning a family off](#turning-a-family-off).
5. **The device may simply not be advertising.** Smart-TV firmware that ships its Chromecast or AirPlay support disabled, or a Roku whose network discovery is turned off, answers nothing and is reported as absent.

## Why a listed device shows nothing

Discovery and playback use different paths, so a device can be findable and still fail to play:

- The device fetches the stream URL on its own. It must be able to reach the address your server advertises — the LAN IP or hostname the app used, or whatever host your server publishes for streams. Behind a reverse proxy or port-forward, the URL is checked against the server's own authority, so a device that can only reach the proxy's public name may not be able to reach the stream at all.
- The stream URL is a signed mint with an expiry. A session restored later gets a fresh mint for the same content, so a paused cast does not die because its original URL aged out.
- Firewall rules between the device and the server must allow inbound TCP to the server's HTTP port (`8096`, or your proxy port) from the device's address. See [Privacy & Security](../privacy-security.md) for the port posture.

## Turning a family off

Casting is on by default. An admin can disable any one of the three switchable families in server settings:

| Setting | Gates | Takes effect |
|---------|-------|--------------|
| `casting.chromecast.enabled` | the Chromecast routes | immediately, no restart |
| `casting.roku.enabled` | the Roku routes | immediately, no restart |
| `casting.airplay.enabled` | the AirPlay routes | immediately, no restart |

With a family off, its endpoints answer 404 — deliberately made to look absent — so in a menu that still lists other devices its rows simply do not appear and the other families keep working. If the switched-off family is the only one your box answers, though, every query fails and the menu reports **could not list devices** rather than **No devices found**. The switches are read per request precisely because a discovery query is expensive, so an admin who wants discovery to stop pays one menu-open, not a restart. The DLNA renderer surface is not behind these switches — it belongs to the DLNA module, documented in [DLNA Server](../advanced/dlna.md). Full key list: [Server Settings](../admin/server-settings.md).

## Security notes

- Cast control requires a signed-in account, and a session is owned by the user who started it.
- The media URL a take-over may name is checked before it reaches the device: it must be an absolute URL on your own server's authority, and for the signed stream families it must carry a fresh, authentic signature. A caller-chosen foreign URL is refused even when it carries real signature bytes.
- Device endpoints discovered on the network are pinned to the address that actually answered, and only private LAN ranges are ever contacted — a hostile SSDP response cannot point your server at an arbitrary host.
- DLNA's IP allowlist and LAN restriction apply to the *inbound* direction (a TV browsing your library), not to the outbound control channel described on this page; see [DLNA Server](../advanced/dlna.md).

## See Also

- [Clients overview](./overview.md) — every Phlix app
- [DLNA / Play To](./dlna.md) — the client-facing DLNA notes and status checks
- [DLNA Server](../advanced/dlna.md) — the server that lets devices browse your library
- [SSDP + mDNS Discovery](../developers/discovery.md) — the protocol internals behind the discovery step above
- [Signed Media URLs](../security/signed-media-urls.md) — what the stream mint on a cast really is
- [Server Settings](../admin/server-settings.md) — the `casting.*` and `dlna.*` keys
