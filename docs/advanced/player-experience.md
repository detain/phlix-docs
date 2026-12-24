---
title: Player Experience
description: Skip intro and outro segments, set a sleep timer, and use Picture-in-Picture while watching in the Phlix player
---

# Player Experience

**Since:** phlix-ui 0.12.0

## TL;DR

Player experience features let viewers skip over intro and outro segments, set a sleep timer to stop playback automatically, and use Picture-in-Picture (PiP) to keep watching while using other apps.

---

## 1. Skip Intro / Skip Outro

### Overview — Skip Intro / Outro

Phlix automatically detects and marks intro and outro segments for TV episodes using audio fingerprint clustering. When detected, clients display skip buttons that let viewers jump past familiar content and get straight to the show.

### How Detection Works

The system analyzes audio fingerprints across episodes of the same show:

1. Each episode is fingerprinted using Chromaprint
2. Episodes are compared pairwise using **Jaccard similarity**
3. Episodes with similarity >= 85% are grouped as shared intro or outro
4. Confidence is scored from group size and average similarity (0–100)

See [Intro/Outro Detection](/developers/intro-outro-detection) for the full algorithm and configuration.

### Skip Button Protocol

The server communicates skip boundaries to clients via the `markers` object in playback info:

```json
{
  "playback_info": {
    "id": "abc123",
    "markers": {
      "skip_intro_start": 10,
      "skip_intro_end": 90,
      "skip_outro_start": 2340,
      "skip_outro_end": 2520
    }
  }
}
```

Clients receive the boundaries and control when to show the UI and what to do on click (typically a seek to the `end` position). See [Skip Button Protocol](/reference/skip-button-protocol) for the full protocol specification.

### Configuration — Skip Intro / Outro

Edit the detection knobs in `config/marker_detection.php`:

```php
'intro_start_seconds' => 0,             // Where the intro search window starts
'intro_max_duration' => 180,            // Max intro length (seconds)
'outro_max_duration' => 180,            // Max outro length (seconds)
'min_episodes_for_detection' => 3,      // Minimum episodes needed for detection
'similarity_threshold' => 0.85,         // Jaccard similarity threshold (0.0–1.0)
```

These are the five detection keys as they ship. The same file also carries
`job_queue_dir` and `worker_interval` (the queue location and the worker poll
interval), so edit keys in place — do not replace the file with the block above.
A key that does not exist in the shipped file changes nothing: `min_episode_count`
and `jaccard_threshold` are not read by Phlix.

To force a re-scan (there is no per-show marker-only CLI command — marker
detection re-runs as part of the library scan):

```bash
# Full non-destructive rescan of one library by id
php bin/phlix library:scan <libraryId> --rescan
```

Or enqueue the same from the admin UI (Library → Rescan,
`POST /api/v1/libraries/{id}/rescan`).

---

## 2. Sleep Timer

### Overview — Sleep Timer

The sleep timer stops playback after a chosen duration, useful for falling asleep to music or videos. It ships in the web player, the mobile and Roku apps, the Tizen and Windows clients, and the console client.

### Using the Sleep Timer

1. During playback, open the player controls
2. Tap the sleep timer icon (moon or clock)
3. Select a duration from the preset list — there is no free-form **Custom** entry
4. Playback fades out and stops when the timer expires

The preset list is a fixed set of six durations, and it differs slightly by client:

| Client | Presets (minutes) |
|--------|-------------------|
| Web player, Tizen, Windows | 5, 15, 30, 45, 60, 90 |
| Mobile, Roku, console | 15, 30, 45, 60, 90, 120 |

The timer can be cancelled at any time by opening the controls and tapping the active timer icon.

### Technical Details

The sleep timer is implemented **entirely client-side**. There is no server-side
sleep timer: no `/api/v1/playback/sleep-timer` endpoint exists, the server never
learns that a timer is running, and nothing about it is persisted. A timer
therefore does not survive a reload of the player and does not follow you to
another device — start one on each device you want it on.

---

## 3. Picture-in-Picture (PiP)

### Overview — Picture-in-Picture

Picture-in-Picture lets you minimize the player into a floating window so you can browse the interface or use other apps while the video continues playing.

### Browser Support

PiP is the standard browser Picture-in-Picture API and needs no extension and no
Phlix-side configuration in any supported browser — including Firefox, where the
earlier claim that an extension was required was simply wrong. The one
authoritative support matrix lives in
[Player Quality & Audio](/player/player-quality-audio); this page deliberately
keeps no second copy of it, because the two tables had drifted apart.

### Using PiP

**In the web player:**
- Click the PiP button in the player controls (or right-click the video and select "Picture in Picture")
- The video shrinks to a floating window in the corner of your screen

**In the mobile app:**
- Swipe up to the home screen or switch apps during playback
- The player minimizes automatically if PiP is enabled in app settings

### Server-Side Requirements

PiP requires the media stream to use HLS or DASH with fragmented MP4. Phlix always produces HLS for web delivery, so no special server configuration is needed. The client uses the standard HTML5 `<video>` API:

```javascript
const video = document.querySelector('video');
if (document.pictureInPictureEnabled) {
  video.requestPictureInPicture();
}
```

---

## Related Pages

- [Intro/Outro Detection](/developers/intro-outro-detection) — Developer guide for the detection algorithm
- [Skip Button Protocol](/reference/skip-button-protocol) — Server-to-client protocol reference
- [Trickplay Thumbnails](/advanced/trickplay) — Visual thumbnail scrubbing during seek
