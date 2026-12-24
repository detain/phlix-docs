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
listing the **due retry backlog**: `pending`/`failed` rows on attempt ≤ 3 whose
`next_retry_at` has arrived **or was never scheduled** (`next_retry_at IS NULL`, which
is how a fresh first-attempt row looks), matching the server's own scheduler query
(`WebhookService::getPendingRetries()`). Enter an **Event ID** to scope the view to
every attempt recorded for one webhook event instance (`webhook_events.id`), oldest
first.

The table has **six columns**, in this order:

| Column | Meaning |
|--------|---------|
| **Event** | The event instance the attempt belongs to, rendered as `#<event_id>`. |
| **Status** | `pending`, `processing`, `delivered`, or `failed`, as a tone-coded badge. |
| **Attempt** | Execution number within the retry ladder, rendered `N of 3`. |
| **Webhook URL** | The target of the attempt — rows are recorded per event instance, so they carry the URL rather than a subscription link. |
| **Code** | The HTTP answer from the target; `—` until a response arrived. |
| **Created** | When the delivery row was recorded. |

Timestamps are **displayed** in the viewer's locale (`date.toLocaleString()`), with `—`
when the field is null; ISO-8601 is the wire format, not what you see on screen.

Clicking a row expands a detail row carrying the fields that do not fit the grid:
**Delivery ID**, **Next retry**, **Delivered at** and **Response body**.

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

An unparseable `event_id` is silently ignored server-side (no error). In practice the
page never sends one: **Load event** validates the input first and rejects anything that
is not a positive integer with a toast ("Enter a positive numeric webhook event id to
scope the view."), returning without a request — so the reader-facing consequence of a
bad ID is that validation message, not a silent fallback.

## See Also

- [Webhooks](./webhooks) — registering subscriptions, event catalog, signature verification
- [Services](./services) — background service processes
