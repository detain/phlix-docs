---
title: Collections (Admin Console)
description: The admin console Collections page for creating media collections, editing their membership and bulk-adding items by ID
---

# Collections (Admin Console)

The Collections page (`/admin/collections`) in the admin console manages **media
collections** — named groups of items scoped to one library. It lists every collection,
creates and edits them through a modal form, and opens a per-collection membership view
where items can be removed, bulk-added by ID, and smart collections refreshed.

---

## Access

Navigate to **`/admin/collections`** in the admin console sidebar (entry:
**Collections**). Requires admin authentication.

## Collections

The main table shows each collection's **name**, the **library** it belongs to, and an
**item count** column.

> **The item-count column is always `0`.** The list endpoint (`GET
> /api/v1/collections`) serializes each collection through `Collection::toArray()`,
> whose keys are `id, name, library_id, smart_playlist_id, parent_id, sort_order,
> is_smart, created_at, updated_at, created_by` — no count field. The console reads
> `item_count` as optional and renders `item_count ?? 0`, so every row shows a literal
> zero. It is an unpopulated column, not a real total: the server computes per-library
> counts elsewhere (`LibraryController`) and never per collection.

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
- **Bulk add**: the server's bulk-add route takes an explicit list of media IDs —
  `POST /api/v1/collections/{id}/bulk-add` with body `{ "media_item_ids": ["<id>", …] }`.
  The handler validates that key and answers `400 { error: "Media item IDs array is
  required" }` for anything else; `CollectionManager::bulkAddFromSearch()` takes the IDs
  and adds them — despite the name, it does no searching. **The console's query box does
  not reach this contract:** the client posts `{ query }` (a search string), which the
  server always rejects with that `400`, so the page's bulk-add-by-query is a known
  broken path, not a working feature. There is exactly one bulk-add route, mapped to the
  ID-list handler.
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
| `GET /api/v1/collections` | List collections — no item count is serialized (see the item-count note above) |
| `GET /api/v1/collections/{id}` | One collection plus its membership |
| `POST /api/v1/collections` | Create (`{ name, library_id }`) |
| `PUT /api/v1/collections/{id}` | Rename (`{ name }`) |
| `DELETE /api/v1/collections/{id}` | Delete the collection |
| `DELETE /api/v1/collections/{id}/items/{mediaItemId}` | Remove one item |
| `POST /api/v1/collections/{id}/bulk-add` | Add items by ID — body `{ media_item_ids: [...] }`; a missing/empty array is `400` |
| `POST /api/v1/collections/{id}/refresh` | Re-derive a smart collection's membership |

## See Also

- [Playlists & Collections](../libraries/collections) — how collections appear to end users
- [Collections API](../developers/collections) — the developer reference for the same endpoints
- [Library Management](./library-management) — the libraries a collection is scoped to
