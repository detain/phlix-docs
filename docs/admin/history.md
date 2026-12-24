---
title: Watch History (Admin Console)
description: The admin console Watch History page for reviewing what every user on the server has watched and how far they got
---

# Watch History (Admin Console)

The History page (`/admin/history`) in the admin console is the **all-users** watch
history view: who watched what, when, and how far they got. Unlike the "Recently
watched" strip in the player — which is always the signed-in user's own list — this
page reads the server's admin-only endpoint and returns every user's entries.

---

## Access

Navigate to **`/admin/history`** in the admin console sidebar (entry: **Watch
history**). Requires admin authentication.

## What the Page Shows

Not a table — the shipped page renders a **card list** (`<ul>` of `<li>`), and each card
shows exactly four things:

| Card element | What it is |
|--------------|------------|
| **Title + type** | The media name as a `RouterLink` to the media detail page (`/app/media/:id`), with a `media_type` badge beside it. |
| **Watched by** | One name, not two: `userLabel()` returns `display_name \|\| username \|\| '—'` — the display name when present, otherwise the username, otherwise a dash. The profile name is **not** shown. |
| **Watched …** | The last-watched time **humanized** — "just now", "N minutes/hours/days/months ago" — not the raw ISO-8601 timestamp on the wire. |
| **Progress** | A bar reflecting `progress_percent`, drawn only when progress is strictly between 0 and 100 (`0 < p < 100`), with a rounded `%` label. |

The page does **not** render `completed_at` or `playback_status` — they ride the wire
(see Endpoint) but are absent from the card. When the list reaches its length, the page
discloses `Showing N items (capped at 200)`; the request is sent with a default `limit`
of 50, and the server clamps it to 1..200.

## Read-Only, Deliberately

There is **no admin delete or clear endpoint** for other users' history, so this page
offers no per-row actions. The Remove / Clear-all / Continue controls an earlier build
showed here were removed: they address the *current* user's own history API
(`/api/v1/users/me/history*`), and firing them from a cross-user list would be
semantically wrong — an admin clicking "clear" on someone else's row would wipe their
own. Per-user history management belongs to the user, not the console.

## Endpoint

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/admin/watch-history` | Every user's watch-history entries, flattened with the user's identity on each row. `?limit=` defaults to 50 and is clamped server-side to 1..200; optional `userId` / `libraryId` filters apply only when non-empty. Response: `{ success, data, count }`. |

The wire row is wider than the card. `WatchHistoryService` selects `id`,
`media_item_id`, `media_name`, `media_type`, `library_id`, `user_id`, `username`,
`display_name`, `profile_name`, `last_watched_at`, `completed_at`, `progress_percent`
and `playback_status` — so **Completed** and **Status** exist on the response even
though the page never renders them, and `profile_name` is carried but unused (the card
shows one name only). Timestamps arrive ISO-8601; the page converts them to relative
text before display.

## See Also

- [Stats](./stats) — aggregate playback numbers rather than per-entry rows
- [User Management](./user-management) — the accounts these entries belong to
- [Webhooks](./webhooks) — `playback.started` / `playback.ended` events as they happen
