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

A table of history rows. Each carries the watching user's identity alongside the media:

| Field | Meaning |
|-------|---------|
| **Media** | Title and type of the item; the title links to the media detail page (`/app/media/:id`) so an admin can open it. |
| **User** | Username plus display/profile name, so a shared household account is still attributable. |
| **Last watched** | ISO-8601 timestamp of the most recent position save. |
| **Completed** | Timestamp when the item was finished, if it was. |
| **Status** | The playback status recorded with the entry. |
| **Progress** | A bar reflecting `progress_percent` — how far into the item the user got. |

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
| `GET /api/v1/admin/watch-history` | Every user's watch-history entries, flattened with the user's identity on each row. |

## See Also

- [Stats](./stats) — aggregate playback numbers rather than per-entry rows
- [User Management](./user-management) — the accounts these entries belong to
- [Webhooks](./webhooks) — `playback.started` / `playback.ended` events as they happen
