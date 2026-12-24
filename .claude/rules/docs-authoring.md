---
description: Authoring and publishing conventions for the VitePress docs site
paths:
  - docs/**/*.md
  - docs/.vitepress/config.ts
---

# Docs authoring

## New pages must be registered in the sidebar

A new `.md` file under `docs/` does not appear in site navigation on its own —
add a matching entry to the sidebar array in `docs/.vitepress/config.ts`:

```ts
{ text: 'SSO (OIDC, LDAP & GitHub)', link: '/security/sso-oidc-ldap' },
{ text: 'JWKS API', link: '/reference/api/hub-jwks' },
```

Links are site-root-relative and omit the `.md` extension.

### Exception: redirect stubs are exempt from sidebar registration

When a guide moves, the old path sometimes survives as a redirect stub — a page
whose only job is to point at its canonical replacement, like `docs/dlna.md`
after the DLNA restructure. Such a stub is **exempt** from the rule above: do
not add a nav entry for it. The decision was weighed register-vs-exempt and
landed on **exempt**, deliberately — navigation should offer the canonical
page, never the tombstone, while the stub itself stays reachable for links
that were saved before the move. The exemption carries one obligation: search
engines must not index a page with no content of its own, so every redirect
stub must carry a `robots: noindex` head entry in its front-matter, and only
pages that follow this exact shape may use the exemption:

```yaml
---
head:
  - - meta
    - { name: robots, content: noindex }
---
```

## Section landing pages need their own sidebar key

A `docs/<section>.md` landing page serves `/<section>` with no trailing slash, so
it does not match the `'/<section>/'` sidebar keys — give it a separate key in
`docs/.vitepress/config.ts` (longest-prefix matching keeps `'/hub-admin/'`
winning over `'/hub'` for pages inside `docs/hub-admin/`):

```ts
'/reference': [{ text: 'Reference', link: '/reference' }],
```

## Link labels are human words, never the URL path

The label is what a reader sees and what a screen reader says aloud; the href is
where the link goes. Never paste the site path as the label — it reads aloud as
"slash advanced slash hardware hyphen transcoding" and looks like debug output
in prose. Use the target page's title (or a short human description of it):

```md
See [/advanced/hardware-transcoding](/advanced/hardware-transcoding).   ✗
See [Hardware Transcoding](/advanced/hardware-transcoding).             ✓
```

Exception: a link to a downloadable artifact — an OpenAPI `.yaml` — may carry
the bare filename in code font as its label, since the file name *is* the
artifact's name: `` [`hub-jwks.yaml`](/reference/api/hub-jwks.yaml) ``.

Census the tree for offenders (outside `docs/old/`, which is srcExclude'd):

```bash
grep -rnE '\[\`?/[^]]+\]\(/' docs --include='*.md'
```

The remaining hits should be inline code, not links.

## The build is the link gate — but it is TWO gates, not one

`npm run docs:build` fails on a bad internal **page path** *and* on a bad
**heading anchor**, but those are two separate mechanisms and it matters which
one you are relying on:

| broken link | caught by | since |
|---|---|---|
| page path — `/reference/no-such-page` | VitePress `ignoreDeadLinks: false` | always |
| same-page anchor — `#no-such-slug` | `scripts/check-anchor-links.mjs` | S192 |
| cross-page anchor — `/reference/api#no-such-slug` | `scripts/check-anchor-links.mjs` | S192 |
| on-site path link with no fragment — a config/nav/sidebar `link:` like `/advanced/typo` | `scripts/check-anchor-links.mjs` (path-target half: resolves against the built page map, real `docs/public` assets like `.yaml` included) | S-docs-16 |

⚠ **`ignoreDeadLinks: false` alone does NOT check anchors.** Measured 2026-08-03
(S192), four mutations each built and each restored by file copy + `md5sum`: a
dead page exits 1 with `1 dead link(s) found`; a bad `#anchor`, same-page *and*
cross-page, built clean and exited **0**. `page#anchor` with a dead page exits 1
— the page half is checked and the fragment is discarded, so a `#` does not
suppress the whole link. Before S192 this rule file claimed anchors were
covered; they were not. Do not remove the second gate on the belief that
VitePress covers it.

Run after any edit that adds or changes links or headings:

```bash
npm test                # the Vitest suite — CI runs it before the build
npm run docs:build      # vitepress build + the anchor gate
npm run check:anchors   # anchor gate alone, against the existing dist/
npm run docs:preview
```

### Anchor slugs are not what you would guess

The anchor gate compares link fragments against the `id=` attributes in the
**emitted HTML**, so it is always right about the real target. Three rules bite
often — all three produced real broken links in this repo:

```text
## 1. Overview                  ->  id="_1-overview"    (leading _ before a digit)
## Fixing a single item's match  ->  id="fixing-a-single-item-s-match"
## Hub & Arr integration         ->  id="hub-arr-integration"   (not "hub--arr")
```

Check a page's real targets rather than guessing:

```bash
grep -oE '<h[1-6] id="[^"]+"' docs/.vitepress/dist/reference/api.html
```

When the generated id contains an em or en dash, do **not** encode the dash into
every inbound link — give the target heading an explicit ASCII anchor:

```md
## Architecture note — why I/O in phlix-shared {#architecture-note-why-i-o-in-phlix-shared}
```

### Enforcement is advisory

Both gates run in CI on every push to master, every PR, and manual dispatch as
the `Docs / Build Docs` job (that job deliberately carries no `if:`, because a
skipped job reports `skipped`, which counts as success). That job runs
`npm test` before `npm run docs:build`, so the gate script's own coverage in
`tests/anchor-gate.test.ts` fails first — see `.claude/rules/repo-tests.md`.
This repository has **no branch protection**, so a red check is visible on the
pull request but does not by itself block a merge.

## API reference pages

Pages under `docs/reference/api/` pair a prose `.md` with a machine-readable
OpenAPI `.yaml` — e.g. `docs/reference/api/hub-jwks.md` alongside
`docs/public/reference/api/hub-jwks.yaml`. The spec must live under
`docs/public/`, never beside the `.md`: VitePress ships non-markdown assets
only from the public directory, so a `.yaml` under `docs/reference/api/`
404s at runtime (the defect TW-089 cured). Pages reference the spec by its
served path — `/reference/api/<name>.yaml`, reached relatively from other
sections as `../reference/api/<name>.yaml` — written as a markdown LINK, never
bare inline code, so readers can click straight through to the spec.

`tests/api-spec-pairing.test.ts` enforces the rule and runs in `npm test`,
which both CI jobs execute before `docs:build`. It checks: no `.yaml`/`.yml`
file sits under `docs/reference/api/`; every prose page there either has
`docs/public/reference/api/<basename>.yaml` and links that served path, or
carries an explicit opt-out marker in its source —
`<!-- api-spec-pairing: N/A — <reason> -->`; every served spec has a paired
prose page or a documented home exception in the test's exception map, and
each exception's prose home must actually link the spec; and every markdown
link to a `.yaml` anywhere under `docs/` (outside `docs/old/` and
`docs/.vitepress/`) resolves to a file under `docs/public/`. Current home
exception: `admin-plugins.yaml`, whose prose home is
`docs/plugins/plugin-catalog.md` (linked there relatively, together with
`docs/plugins/install-from-catalog.md`).
