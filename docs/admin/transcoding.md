---
title: Transcoding (Admin Console)
description: The admin console Transcoding page for viewing detected hardware accelerators and setting HDR tone-mapping behavior
---

# Transcoding (Admin Console)

The Transcoding page (`/admin/transcoding`) in the admin console covers the two
transcode decisions an operator can actually make from a browser: **which hardware
accelerator the server detected**, and **how HDR is mapped down for SDR output**. The
rest of the transcode engine — presets, CRF, bitrates, concurrency — is edited through
the settings store, and is documented under
[Server Settings](./server-settings) and
[Hardware Transcoding](../advanced/hardware-transcoding).

---

## Access

Navigate to **`/admin/transcoding`** in the admin console sidebar (entry:
**Transcoding**). Requires admin authentication.

## Hardware Accelerators

The page probes the server and lists every detected accelerator with its display name
(`cuda`, `qsv`, `videotoolbox`, `amf`, …), the encoder names it provides
(`h264_nvenc`, `hevc_nvenc`, …), and whether it is hardware or the software fallback.
The detected FFmpeg version and the server's current preferred accelerator are shown
alongside.

::: warning The preferred-accelerator control is display-only
The radio group showing which accelerator is preferred cannot be changed from this
page. The server registers **only** `GET` at `/api/v1/admin/transcoding/accelerators`
— there is no `PUT` on that path — so Save never issues one. Choosing the accelerator
means editing `transcoding.preferred_accelerator` in
[Server Settings](./server-settings); that key is badged **restart-required** there,
because its value is captured when the transcode container is built.
:::

## HDR Tone Mapping

Two controls here **are** writable, and they save through the live endpoint:

| Control | Value |
|---------|-------|
| **Prefer HDR output** (`prefer_hdr_output`) | Toggle. When on, the server prefers to pass HDR through to a capable client instead of mapping it down. |
| **Tone-map mode** (`tone_mapping_mode`) | Dropdown over the three modes the server accepts: **None** — passthrough, no tone mapping; **Zscale** — lightweight filmic tone mapping; **Libplacebo** — high-quality HDR → SDR mapping. |

Saving issues `PUT /api/v1/admin/transcoding/tone-mapping` with both keys. A rejected
value (anything outside the three-mode vocabulary) comes back as a validation error and
is surfaced as a toast; the page does not optimistically render an unsaved state.

## Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/admin/transcoding/accelerators` | Detected accelerators, their encoders, FFmpeg version, current preferred accelerator. Read-only — no `PUT` is routed. |
| `GET /api/v1/admin/transcoding/tone-mapping` | Current `prefer_hdr_output` + `tone_mapping_mode` |
| `PUT /api/v1/admin/transcoding/tone-mapping` | Save both keys; body `{ prefer_hdr_output, tone_mapping_mode }` |

## See Also

- [Hardware Transcoding](../advanced/hardware-transcoding) — the engine behind this page
- [Server Settings](./server-settings) — `transcoding.*` and `hwaccel.*` keys
- [Tasks](./tasks) — reaping stale transcode jobs
