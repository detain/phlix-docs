/**
 * Landing-page parity (phlix-docs-055).
 *
 * The /dev and /developers landing pages are the only in-body map for their
 * trees: a reader who arrives through search, not the sidebar, sees only the
 * page's own links. Both pages had drifted from their sidebar group —
 * /dev omitted whole groups (Auth Architecture, the console client build,
 * the plugin pages the tree carries) — and nothing pinned the parity, so the
 * drift was invisible to CI. The suggested cure in the finding is exactly
 * this: "add a test that nav pages appear on their landing".
 *
 * Parity is asserted against the RESOLVED sidebar export (the same authority
 * tests/nav-census.test.ts censuses): every internal link in the '/dev/'
 * tree must be linked from docs/dev.md, and every internal link in the
 * '/developers/' tree (the shared Streaming & Providers group) from
 * docs/developers.md. A new sidebar entry therefore forces the landing map
 * to grow in the same change — the drift becomes a build failure instead of
 * a reader complaint.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const docsRoot = join(__dirname, '../docs')

/** Collect every `link:` string from a sidebar subtree, recursively. */
function collectLinks(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    for (const child of node) collectLinks(child, out)
    return
  }
  if (node && typeof node === 'object') {
    const rec = node as Record<string, unknown>
    if (typeof rec.link === 'string') out.add(rec.link)
    if (rec.items !== undefined) collectLinks(rec.items, out)
  }
}

/** Site-root hrefs of every markdown link in a page (anchors/query stripped). */
function pageHrefs(file: string): Set<string> {
  const content = readFileSync(join(docsRoot, file), 'utf-8')
  return new Set(
    [...content.matchAll(/\]\((\/[^)\s#?]+)[^)]*\)/g)].map((m) => m[1].replace(/\/$/, ''))
  )
}

describe('Landing pages link every child of their sidebar tree', () => {
  it('/dev links every entry of the Engineering tree', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const treeLinks = new Set<string>()
    collectLinks(configModule.default.themeConfig.sidebar['/dev/'], treeLinks)
    const internal = [...treeLinks].filter((l) => !/^https?:\/\//.test(l) && l !== '/dev')
    expect(internal.length).toBeGreaterThan(40) // sanity: the tree is censused, not empty
    const hrefs = pageHrefs('dev.md')
    const missing = internal.filter((link) => !hrefs.has(link.replace(/\/$/, '')))
    expect(missing, `docs/dev.md must link every /dev/ sidebar child`).toEqual([])
  })

  it('/developers links every entry of its tree', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const treeLinks = new Set<string>()
    collectLinks(configModule.default.themeConfig.sidebar['/developers/'], treeLinks)
    const internal = [...treeLinks].filter((l) => !/^https?:\/\//.test(l) && l !== '/developers')
    expect(internal.length).toBeGreaterThan(15) // sanity: the Streaming & Providers group
    const hrefs = pageHrefs('developers.md')
    const missing = internal.filter((link) => !hrefs.has(link.replace(/\/$/, '')))
    expect(missing, `docs/developers.md must link every /developers/ sidebar child`).toEqual([])
  })
})
