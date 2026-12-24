---
title: Collections (Admin Console)
description: The admin console Collections page for creating media collections, editing their membership and bulk-adding items by query
---

# Collections (Admin Console)

The Collections page (`/admin/collections`) in the admin console manages **media
collections** — named groups of items scoped to one library. It lists every collection
with its item count, creates and edits them through a modal form, and opens a
per-collection membership view where items can be removed, bulk-added by query, and
smart collections refreshed.

---

## Access

Navigate to **`/admin/collections`** in the admin console sidebar (entry:
**Collections**). Requires admin authentication.

## Collections

The main table shows each collection's **name**, the **library** it belongs to, and its
**item count**.

| Action | How |
|--------|-----|
| Create | **New collection** opens a modal with a **name** text field and a **library** select. The library options are the server's real libraries (`GET /api/v1/libraries`), sorted — the field is a picker over that list, not a free-typed ID. |
| Edit | The row's edit action reopens the same modal with the current values; only the name changes — a collection stays in its library. |
| Delete | The row's delete action asks for confirmation, then removes the collection. |

Each mutation refetches the affected list, and failures surface as error toasts rather
than silent partial state.

## Managing Membership

Opening a collection shows its items. From there:

- **Remove an item** from the collection (the membership row, not the media itself).
- **Bulk add by query**: type a search query and every matching item is added in one
  call (`POST /api/v1/collections/{id}/bulk-add`).
- **Refresh** re-evaluates a **smart collection** — one whose membership the server
  derives from its rule — pulling in items that now match and dropping those that no
  longer do.

## Scope Note

The earlier React admin build embedded a separate **smart-playlist** CRUD (its own
`smartPlaylists` API and rule-builder component) on this page. That module has **no
Vue port yet**, so this page is scoped to the collections API only; the smart-playlist
half is outstanding work, not a hidden feature.

## Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/v1/collections` | List collections with item counts |
| `GET /api/v1/collections/{id}` | One collection plus its membership |
| `POST /api/v1/collections` | Create (`{ name, library_id }`) |
| `PUT /api/v1/collections/{id}` | Rename (`{ name }`) |
| `DELETE /api/v1/collections/{id}` | Delete the collection |
| `DELETE /api/v1/collections/{id}/items/{mediaItemId}` | Remove one item |
| `POST /api/v1/collections/{id}/bulk-add` | Add items matching a query |
| `POST /api/v1/collections/{id}/refresh` | Re-derive a smart collection's membership |

## See Also

- [Playlists & Collections](../libraries/collections) — how collections appear to end users
- [Collections API](../developers/collections) — the developer reference for the same endpoints
- [Library Management](./library-management) — the libraries a collection is scoped to
