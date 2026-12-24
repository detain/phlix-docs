/**
 * Nav census: sidebar membership checked against the docs file tree
 * (phlix-docs-064, leg "sidebar membership not censused").
 *
 * The docs-authoring rule (.claude/rules/docs-authoring.md) states that a new
 * `.md` under `docs/` must be registered in the sidebar, with redirect stubs
 * exempt. Until this file that rule was prose only — a page could ship
 * unreachable from every tree (or a sidebar entry could point at a deleted
 * file) while `npm test` stayed green; only a human noticing caught it.
 *
 * Two directions, both against the RESOLVED config export (the same authority
 * config.test.ts's frozen sidebar-key roster uses):
 *
 *   1. every internal nav/sidebar link resolves to a tracked source page —
 *      a dangling entry reddens here at PR time, before docs:build;
 *   2. every tracked content page is linked from nav or some sidebar tree,
 *      unless it is the home page or a noindex redirect stub (the ratified
 *      exemption) — a new unregistered page reddens here.
 *
 * `docs/old/` and `docs/public/` are skipped exactly like the build's
 * srcExclude and the config.ts noindex scan do, so the census walks the same
 * page set VitePress renders.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const docsRoot = join(__dirname, '../docs')

// Same skip set as the NOINDEX_URL_PATHS walk in config.ts: old/ is
// srcExclude'd, public/ ships verbatim (not content pages), .vitepress/ is
// the app itself.
const SKIP_DIRS = new Set(['old', 'public', '.vitepress'])

/** Every tracked content page as a docs-relative path ('dev/relay/tunnel.md'). */
function contentPages(dir: string, prefix = ''): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...contentPages(join(dir, entry.name), rel))
    } else if (entry.name.endsWith('.md')) {
      out.push(rel)
    }
  }
  return out
}

/** Site-root link a page is reachable at ('/dev/relay/tunnel', '/' for home). */
function pageToLink(rel: string): string {
  const noExt = rel.replace(/\.md$/, '')
  if (noExt === 'index') return '/'
  return `/${noExt.replace(/\/index$/, '')}`
}

/** The ratified stub shape from .claude/rules/docs-authoring.md. */
function isNoindexStub(file: string): boolean {
  const fm = readFileSync(join(docsRoot, file), 'utf-8').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  return !!fm && /name:\s*robots\s*,\s*content:\s*['"]?noindex/.test(fm[1])
}

/** Collect every `link:` string from a nav/sidebar subtree, recursively. */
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

const isInternal = (link: string) =>
  !/^https?:\/\//.test(link) && !link.startsWith('mailto:') && !link.startsWith('#')

describe('Nav census — sidebar membership vs the docs file tree', () => {
  it('every internal nav/sidebar link resolves to a tracked source page', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const links = new Set<string>()
    collectLinks(configModule.default.themeConfig.nav, links)
    collectLinks(Object.values(configModule.default.themeConfig.sidebar), links)
    const internal = [...links].filter(isInternal)
    expect(internal.length).toBeGreaterThan(100) // sanity: the census is not vacuous
    for (const link of internal) {
      const target =
        link === '/'
          ? join(docsRoot, 'index.md')
          : existsSync(join(docsRoot, `${link.replace(/^\//, '')}.md`))
            ? join(docsRoot, `${link.replace(/^\//, '')}.md`)
            : join(docsRoot, link.replace(/^\//, ''), 'index.md')
      expect(existsSync(target), `nav/sidebar link ${link} has no source page`).toBe(true)
    }
  })

  it('every content page is registered in nav/sidebar, except the ratified exemptions', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const links = new Set<string>()
    collectLinks(configModule.default.themeConfig.nav, links)
    collectLinks(Object.values(configModule.default.themeConfig.sidebar), links)
    const internal = new Set([...links].filter(isInternal))

    const unregistered = contentPages(docsRoot).filter(
      (page) => !internal.has(pageToLink(page)) && page !== 'index.md' && !isNoindexStub(page)
    )
    // Empty is the contract: index.md is exempt as the home page (the logo
    // target), and a noindex redirect stub is exempt by the docs-authoring
    // rule — navigation must offer the canonical page, never the tombstone.
    // Any other page arriving here is an unregistered orphan; register it in
    // the sidebar instead of adding to this list.
    expect(unregistered).toEqual([])
  })
})
