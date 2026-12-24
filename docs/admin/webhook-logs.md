---
title: Webhook Logs
description: The admin console Webhook Logs page for inspecting webhook delivery attempts and the retry backlog
---

# Webhook Logs

The Webhook Logs page (`/admin/webhook-logs`) in the admin console shows what the
server's delivery recorder actually knows: each attempt to POST a webhook event to a
target URL, its HTTP response, and where it sits in the automatic retry ladder. It is
the viewer that complements the [Webhooks](./webhooks) subscription manager.

---

## Access

Navigate to **`/admin/webhook-logs`** in the admin console sidebar (entry: **Webhook
Logs**). Requires admin authentication; the data comes from the admin-only
`GET /api/v1/admin/webhooks/deliveries` endpoint.

## What the Page Shows

By default the view answers the operator's first question — *what is stuck?* — by
listing the **due retry backlog**: `pending`/`failed` rows whose `next_retry_at` has
arrived, which is the server's own scheduler view. Enter an **Event ID** to scope the
view to every attempt recorded for one webhook event instance (`webhook_events.id`),
oldest first.

Each row carries the real `webhook_deliveries` fields:

| Column | Meaning |
|--------|---------|
| **Status** | `pending`, `processing`, `delivered`, or `failed`. |
| **Attempt** | Execution number of the retry ladder, 1–3. |
| **Response code / body** | The HTTP answer from the target (`null` until a response arrived). |
| **Next retry** | ISO-8601 timestamp when the next attempt becomes due; `null` means no schedule. |
| **Created / delivered** | ISO-8601 record creation time and, once delivered, the success time. |
| **Webhook URL** | The target of the attempt — rows are recorded per event instance, so they carry the URL rather than a subscription link. |

## Deliberate Limits

The page only offers what the wire can serve, and that set is narrow on purpose:

- **No pagination.** The endpoint returns its window and a `total`; there is no page
  cursor on the wire.
- **No server-side status filter.** The **All statuses / Pending / Processing /
  Delivered / Failed** dropdown is a **client-side filter** over the returned rows and
  is labeled as such in the UI.
- **No manual retry and no delete.** The retry ladder is server-automatic
  (30 s / 5 min / 30 min), and re-queue / prune endpoints do not exist. They are filed
  as a server change request; until they land, this page must not — and does not —
  offer actions the wire cannot serve.

## Endpoint

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/admin/webhooks/deliveries` | Due-retry backlog; with `?event_id=<id>`, every attempt for one event, oldest first. Returns `{ deliveries, total }`. |

An unparseable `event_id` is silently ignored server-side (no error), so the page keeps
its own view state and falls back to the backlog.

## See Also

- [Webhooks](./webhooks) — registering subscriptions, event catalog, signature verification
- [Services](./services) — background service processes
