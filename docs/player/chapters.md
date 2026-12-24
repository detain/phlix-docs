---
title: Player Chapters
description: Video chapter extraction, trickplay generation, chapter markers, and skip intro/outro
---

# Player Chapters

Phlix supports video chapters, trickplay thumbnails, chapter markers in the player timeline, and skip intro/outro functionality.

## Chapter Extraction

### Supported Formats

Chapters are read from the container's chapter metadata with **ffprobe**. The same command works for every supported container — FFmpeg reads MKV, MP4 (including `chpl`-atom chapters) and WebM chapter tracks natively:

| Container | Method | Notes |
|------------|--------|-------|
| MKV | `ffprobe -show_chapters` | Matroska chapter atoms |
| MP4/M4A/M4B | `ffprobe -show_chapters` | Native MP4 chapter support (`chpl` atom) |
| WebM | `ffprobe -show_chapters` | WebM containers |

### The Extraction Command

`ChapterMarkerService` (server-side) runs one deadline-wrapped probe per file:

```bash
timeout -k 2 10 ffprobe -v quiet -print_format json -show_chapters video.mkv
```

The `timeout -k` wrapper gives the probe a 10-second deadline with a 2-second
SIGTERM-to-SIGKILL grace — the same budget as the format probe in
`FfmpegRunner::probe()` — so a wedged ffprobe can never park a worker.

The JSON `chapters` array is parsed into marker objects, each carrying:

| Field | Meaning |
|-------|---------|
| `start_seconds` | Chapter start time in seconds |
| `end_seconds` | Chapter end time in seconds |
| `title` | Chapter title (`null` when the chapter is untitled) |

When ffprobe returns no chapters (or the file cannot be probed), extraction
yields an empty list — a file simply has no chapters, and no error surfaces.

### Storage

Extracted chapters are persisted per item in the `media_items.chapters_json`
column. Clients read them back through the media API; see
[Chapter JSON Storage](#chapter-json-storage) below.

::: warning Not shipped: mkvmerge / mkvextract
Earlier drafts of this page described chapter extraction via the
`mkvmerge --identify` / `mkvextract` CLI tools. Phlix does **not** shell out to
mkvtoolnix — all container chapter reads go through the single ffprobe command
above.
:::

## Trickplay Sprite Sheet Generation

Trickplay provides visual scrubbing previews in the player timeline.

### Specifications

These values are the `FfmpegRunner` constants that drive generation:

| Parameter | Value |
|-----------|-------|
| Thumbnail size | 160×90 pixels |
| Tiles per row (columns) | 6 |
| Row thumbnail span | 960 px (6 × 160); composed sheet 969 px wide (margin 2, padding 1) |
| Default thumbnail count | 60 (a 6×10 grid) |
| Grid margin / padding | 2 px / 1 px |
| Format | JPEG sprite sheet |

The thumbnail count must be a whole number of grid rows (a multiple of 6);
other counts are refused so a sheet is never published with black cells.

### Generation Pipeline

1. **Probe** the item duration and derive the sampling interval
   (`duration / count`).
2. **Sample** one frame per interval, at the interval **midpoint**
   (`(i + 0.5) × interval`).
3. **Scale** each frame to 160×90.
4. **Tile** into a 6-column sheet (`tile` filter, 2 px margin, 1 px padding)
   and write a single JPEG.

The sprite pass shares one decode with the Roku BIF branch when both are
requested (the `fps` sampler sits after the decoder, so frames cannot be
skipped before sampling).

### Artefacts

Each pass writes into the item's trickplay directory:

| File | Contents |
|------|----------|
| `sprite.jpg` | The tiled JPEG sheet |
| `timeline.json` | One entry per thumbnail: `time` (the sampled instant, seconds), `x`/`y` (pixel offset within the sheet), `generation` |
| `sprite.gen` | The pass's generation token |

The `generation` token is stamped identically into `sprite.gen`, every
timeline entry and the BIF; an artefact set whose tokens disagree is treated
as incomplete. That check is a read-side signal for the backfill, not a
publish gate: the trickplay byte routes do not consult it and serve whichever
of the files exist, so a torn set is served until the next regeneration
replaces it.

### Sprite Sheet Layout

```text
[row 0: thumbs 0-5]   (960×90)
[row 1: thumbs 6-11]  (960×90)
...
[row N: remaining]    (960×90)
```

### API Usage

```http
GET /api/v1/media/{id}/trickplay
```

Returns the sprite sheet URL and timeline metadata. Sprite and timeline bytes
are served under the `/trickplay/{itemId}/` routes.

## Chapter Markers in Player Timeline

### Display

Chapter markers appear as **clickable dots** on the player timeline:

```text
|=====●=====●=====●=====●=====|
  Ch1    Ch2    Ch3    Ch4
```

### User Interaction

1. **Hover** — Tooltip shows chapter title and start time
2. **Click** — Seek to chapter start position
3. **Scrub indicator** — Current position shown relative to chapters, using
   the trickplay timeline to pick the thumbnail for the hovered time

### Timeline Integration

```typescript
interface ChapterMarker {
  start: number       // Start time in seconds
  end: number         // End time in seconds
  title: string       // Chapter title
  thumbIndex?: number // Trickplay thumbnail index
}
```

## Chapter List Overlay

Press the **chapters button** (or `C` key) to open the chapter list overlay:

```text
┌────────────────────────────────────┐
│ Chapters                     [×]  │
├────────────────────────────────────┤
│ ▶ Chapter 1: Opening          0:00 │
│   Chapter 2: The Journey    5:32   │
│   Chapter 3: Confrontation  12:45 │
│   Chapter 4: Resolution      21:18 │
│   Chapter 5: Credits         28:03 │
├────────────────────────────────────┤
│ Currently playing: Chapter 2      │
└────────────────────────────────────┘
```

### Navigation

- **Click** chapter to seek
- **Up/Down arrows** to navigate
- **Enter** to select highlighted chapter
- **Escape** to close overlay

## Skip Intro/Outro Markers

### Marker Structure

Detected candidates are stored in the item's metadata under
`intro_candidate` / `outro_candidate`, each carrying the cluster's
representative fingerprint (one value written to every episode of the show —
not a per-episode fingerprint) and a confidence score 0–100. The bounds are
the detection window, not the segment's position in the episode: the
clusterer stores `0` to its configured max duration (180 s by default):

```json
{
  "intro_candidate": {
    "start_seconds": 0,
    "end_seconds": 180,
    "fingerprint": "AQADkMay…",
    "confidence": 95
  },
  "outro_candidate": {
    "start_seconds": 0,
    "end_seconds": 180,
    "fingerprint": "AQADkMay…",
    "confidence": 88
  }
}
```

The player-facing skip spec (`SkipButtonSpec`) exposes only the resolved
bounds: `skip_intro_start` / `skip_intro_end` / `skip_outro_start` /
`skip_outro_end`, each `null` when that segment was not detected.

### Detection Sources

| Source | Used for | How |
|--------|----------|-----|
| Comskip EDL | Commercials in live/recorded TV | `ComskipRunner` executes Comskip; `ComskipEdlParser` reads the EDL (three tab-separated columns, `start end type`, type `3` = commercial; all types are kept as chapters — the type only labels the chapter title), ignoring segments shorter than the parser's minimum-length parameter (default 30 s) |
| Embedded chapters | Chapter navigation | The ffprobe pass described in [Chapter Extraction](#chapter-extraction) |
| Fingerprint clustering | Intro/outro segments | Per-episode audio fingerprints (`fpcalc` binary, or the Chromaprint library via FFI) are grouped by `FingerprintClusterer`; matching clusters across episodes yield intro/outro candidates with a confidence score |

Candidates are stored in `media_items.metadata_json` by the background
detector worker and promoted to the formal marker columns per item
(`promoteCandidates`) or per show (`promoteShowMarkers`).

::: warning Not shipped
- **ML model detection** — intro/outro detection is fingerprint clustering,
  not a machine-learning model. No model inference runs in Phlix.
- **A "Confidence >= 70%" display gate** — candidate confidence is stored,
  but the server applies no 70% threshold to showing skip buttons; a button
  appears whenever the marker bounds are present.
:::

### Skip Button Behavior

The player shows **Skip Intro** or **Skip Outro** when the playback position
is within the marker's skip range (`[start, end)`). The button is stateless —
it keeps no "already skipped" memory, emits the absolute target time and the
player owns the seek.

### Button Actions

| Button | Action | State |
|--------|--------|-------|
| Skip Intro | Seek to `skip_intro_end` | Shown during intro |
| Skip Outro | Seek to `skip_outro_end` | Shown during outro |

## Player Integration

### Web Portal

```typescript
// Check for available chapters
const markers = await api.getMediaMarkers(mediaId);

// Render timeline with chapter dots
player.on('timeupdate', () => {
  const currentChapter = markers.chapters.find(
    c => c.start <= player.currentTime && c.end > player.currentTime
  );
  updateChapterDisplay(currentChapter);
});
```

### Mobile Clients

Chapter support on mobile uses the same API with platform-specific UI:

- **iOS**: Bottom sheet chapter list
- **Android**: Slide-up panel with seek functionality

### Chapter JSON Storage

The `chapters_json` column holds a bare JSON array of chapter objects
(`start` / `end` in seconds; `title` omitted when null). The media API
returns them wrapped in a `chapters` key:

```json
{
  "chapters": [
    {
      "start": 0,
      "end": 332,
      "title": "Opening Credits"
    },
    {
      "start": 332,
      "end": 765,
      "title": "Act One"
    }
  ]
}
```

## Related Pages

- [Comskip / Live](/developers/comskip-live) — Commercial detection
- [Chromaprint](/developers/chromaprint) — Audio fingerprinting
- [Intro/Outro Detection](/developers/intro-outro-detection) — Fingerprint-cluster marker detection
