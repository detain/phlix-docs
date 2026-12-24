---
title: Tasks
description: The admin console Tasks page for firing server maintenance jobs by hand and watching the job queue
---

# Tasks

The Tasks page (`/admin/tasks`) in the admin console is the one place an operator can
fire the server's maintenance work by hand. The actions are grouped by what they
touch — library data, stats, backups, stuck jobs — and every button posts to an
endpoint the server actually registers. Where a section names a capability that has
no endpoint, the page says so in a note instead of shipping a button that would 404.

---

## Access

Navigate to **`/admin/tasks`** in the admin console sidebar (entry: **Tasks**).
Requires admin authentication; every endpoint below sits behind the admin middleware.

## Two Modes: Sync and Queued

Each task carries a mode badge, and the two modes answer differently:

| Mode | What the response is | Where you see the result |
|------|----------------------|--------------------------|
| **sync** | The finished result — the work completed inside the request. | Inline feedback under the button. |
| **queued** | A maintenance *job* handed to the queue worker. | The **Recent jobs** table below the task cards. |

Firing a queued task that already has a job `queued` or `running` does **not** start a
second run: the server replies `200 { created: false }` with the *existing* job. That is
a success, not an error — the task is idempotent and refuses to stack.

## The Sections

| Section | What lives there |
|---------|------------------|
| **Library** | *Merge duplicate paths* (`dedupe-paths`, queued, destructive) with an explicit **dry run / apply** mode switch. A note records that no endpoint scans every library at once — scans are started per library on the Libraries page. |
| **Recommendations** | A note, not a button: similarity is computed per item in the background as media is scanned (`SimilarityWorker`); a server-wide recompute is O(N²) per library and unwanted. |
| **Stats & health** | *Take storage snapshot* (`storage-snapshot`, queued) and *Clean up orphaned stats* (`cleanup-orphaned-stats`, sync, destructive — opens a confirmation before it runs). Also hosts the **Recent jobs** table. |
| **Backups** | *Create backup now* (sync) — snapshots the database and settings outside the automatic schedule, with a link to the Backup page. |
| **Reapers** | *Reap stale scan jobs* (`reap-scan-jobs`, sync) and *reap stale transcode jobs* (`reap-transcode-jobs`, sync) — both sweep jobs left `running` by a crashed worker. |
| **Plugins** | A note pointing at the Plugins page, which owns the per-plugin update list and catalogue pin. |
| **Newsletter** | A note: the newsletter is sent on the server's weekly schedule; there is no send-now endpoint. |
| **Server** | *Check for updates now* — dispatches a fresh update check (`POST /api/v1/admin/updates/check`) and renders the status the server persisted as of that response. Restarting the server lives on the Settings page. |

### Recent jobs

The **Recent jobs** card lists the last 20 maintenance jobs with columns **Task**,
**Status**, **Queued**, **Finished**, and **Error**. A job moves through
`queued → running → completed | failed`. A transient poll failure keeps the table on
screen and discloses the error inline rather than replacing the data.

## Destructive Tasks

Two tasks are badged **destructive** and the UI treats them as armed only on purpose:

- **`dedupe-paths`** runs as a **dry run** unless `apply` is the boolean `true` — the
  server checks `=== true` because the string `"false"` is truthy in PHP and this task
  deletes duplicate media rows. The page shows which mode is armed before you click.
- **`cleanup-orphaned-stats`** deletes stats rows whose media is gone and opens a
  confirmation dialog first.

## Endpoints

The maintenance routes plus the two siblings this page posts outside the maintenance
namespace:

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/admin/maintenance/tasks` | The task catalogue (name, mode, label, description, destructive flag) |
| `GET /api/v1/admin/maintenance/jobs` | Recent maintenance jobs (the page asks for the latest 20) |
| `POST /api/v1/admin/maintenance/storage-snapshot` | Queue a storage snapshot |
| `POST /api/v1/admin/maintenance/reap-scan-jobs` | Reap stale scan jobs |
| `POST /api/v1/admin/maintenance/reap-transcode-jobs` | Reap stale transcode jobs |
| `POST /api/v1/admin/maintenance/cleanup-orphaned-stats` | Delete orphaned stats rows (sync) |
| `POST /api/v1/admin/maintenance/dedupe-paths` | Merge duplicate media paths; body `{ apply: true }` to actually change rows |
| `POST /api/v1/admin/backup/create` | *Create backup now* — runs an immediate backup outside the schedule |
| `POST /api/v1/admin/updates/check` | *Check for updates now* — dispatches a fresh server-side update check |

## See Also

- [Services](./services) — background service processes
- [Backup](./backup) — the scheduled backups this page can trigger early
- [Library Management](./library-management) — where per-library scans are started
- [Server Settings](./server-settings) — the settings store, including the restart control
