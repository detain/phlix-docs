/**
 * phlix-docs-021 — per-page metadata guard.
 *
 * Before this finding was fixed, ~96 nav-listed pages carried no `description:`
 * frontmatter of their own, so VitePress fell back to the site-level default in
 * docs/.vitepress/config.ts — every page showed the SAME boilerplate snippet in
 * search results and link cards, and the homepage <title> was a bare "Phlix".
 * This suite is the permanent tripwire:
 *
 *   - every docs page must have a leading frontmatter block with a non-empty
 *     `title:` and a non-empty `description:`
 *   - no page description may reuse the site fallback string
 *   - titles and descriptions must be unique site-wide — per-page metadata that
 *     duplicates another page defeats the whole point
 *   - the homepage (docs/index.md) title must carry the product keywords that
 *     bare "Phlix" was missing
 *   - every `**Since:**` stamp must name its product (docs-011) — a bare
 *     version number is a red test, since the estate components release on
 *     independent version lines (the law lives in docs/index.md)
 *   - no generic heading label (Overview / Configuration / Troubleshooting /
 *     Getting Started) may repeat BARE across the site (docs-045) — S-docs-036
 *     qualified every such heading to its page or section subject
 *   - config.ts keeps its "fallback only" note next to the site description
 *   - every built page's <title> and meta description must be present and
 *     non-boilerplate — this leg is NOT opportunistic (S-docs-016 b): docs.yml
 *     runs `docs:build` before the suite, so a missing dist is a wiring
 *     failure and the guard fails loud instead of self-passing
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join, sep } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..')
const docsRoot = join(repoRoot, 'docs')
const configPath = join(docsRoot, '.vitepress', 'config.ts')
const distRoot = join(docsRoot, '.vitepress', 'dist')

/** Directories under docs/ excluded from the page census: `old` is the
 *  archived tree, `public` holds static assets, `.vitepress` is config/theme. */
const SKIP_DIRS = new Set(['old', 'public', '.vitepress', 'node_modules'])

function walk(dir: string, predicate: (name: string) => boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      out.push(...walk(join(dir, entry.name), predicate))
    } else if (entry.isFile() && predicate(entry.name)) {
      out.push(join(dir, entry.name))
    }
  }
  return out.sort()
}

/** Extract a top-level scalar from a leading YAML frontmatter block.
 *  Understands the two shapes this repo writes: bare `key: value` and
 *  double-quoted `key: "value"` (YAML quoting for embedded `: `). */
function frontmatterField(content: string, key: string): string | null {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!m) return null
  const fm = m[1]
  const line = fm.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'))
  if (!line) return null
  let v = line[1].trim()
  if (v.startsWith('"')) {
    try {
      v = JSON.parse(v) as string
    } catch {
      return null
    }
  }
  return v
}

const configSrc = readFileSync(configPath, 'utf-8')

/** The site-level fallback pair, read from defineConfig itself (first two
 *  top-level keys after the call opens) so the guard tracks config drift. */
const dcIdx = configSrc.indexOf('export default defineConfig({')
const dcHead = configSrc.slice(dcIdx, dcIdx + 600)
const siteTitle = dcHead.match(/\n {2}title: '([^']*)'/)?.[1]
const siteDescription = dcHead.match(/\n {2}description: '([^']*)'/)?.[1]

interface PageMeta {
  rel: string
  title: string | null
  description: string | null
}

const pages: PageMeta[] = walk(docsRoot, (n) => n.endsWith('.md')).map((abs) => ({
  rel: abs.slice(docsRoot.length + 1).split(sep).join('/'),
  title: frontmatterField(readFileSync(abs, 'utf-8'), 'title'),
  description: frontmatterField(readFileSync(abs, 'utf-8'), 'description'),
}))

describe('per-page metadata (phlix-docs-021)', () => {
  it('reads the site fallback from config.ts', () => {
    expect(dcIdx).toBeGreaterThan(-1)
    expect(siteTitle).toBeTruthy()
    expect(siteDescription).toBeTruthy()
  })

  it('config.ts marks the site description as a fallback only', () => {
    expect(configSrc).toMatch(/fallback only/i)
  })

  it('censuses the expected number of docs pages', () => {
    // 169 tracked pages as of the fix; S-docs-001 retired the phantom
    // live-relay.md page (168). The census is a walk, so growing the
    // site legitimately moves this number — a collapse (walk skipping real
    // directories) would show as a sudden drop.
    expect(pages.length).toBeGreaterThanOrEqual(168)
    expect(pages.some((p) => p.rel === 'index.md')).toBe(true)
  })

  it('every page has non-empty title and description frontmatter', () => {
    const missing = pages
      .filter((p) => !p.title || !p.description)
      .map((p) => `${p.rel} (title=${p.title ? 'ok' : 'MISSING'} desc=${p.description ? 'ok' : 'MISSING'})`)
    expect(missing).toEqual([])
  })

  it('no page description reuses the site fallback', () => {
    const offenders = pages.filter((p) => p.description === siteDescription).map((p) => p.rel)
    expect(offenders).toEqual([])
  })

  it('titles are unique site-wide', () => {
    const byTitle = new Map<string, string[]>()
    for (const p of pages) {
      if (!p.title) continue
      byTitle.set(p.title, [...(byTitle.get(p.title) ?? []), p.rel])
    }
    const dupes = [...byTitle.entries()].filter(([, ps]) => ps.length > 1).map(([t, ps]) => `${t}: ${ps.join(', ')}`)
    expect(dupes).toEqual([])
  })

  it('descriptions are unique site-wide', () => {
    const byDesc = new Map<string, string[]>()
    for (const p of pages) {
      if (!p.description) continue
      byDesc.set(p.description, [...(byDesc.get(p.description) ?? []), p.rel])
    }
    const dupes = [...byDesc.entries()].filter(([, ps]) => ps.length > 1).map(([d, ps]) => `${d.slice(0, 48)}…: ${ps.join(', ')}`)
    expect(dupes).toEqual([])
  })

  it('homepage title carries product keywords, not a bare brand', () => {
    const index = pages.find((p) => p.rel === 'index.md')
    expect(index?.title).toBeTruthy()
    const t = (index?.title ?? '').toLowerCase()
    expect(t).toContain('phlix')
    expect(t).toContain('media server')
    expect(t).toContain('self-hosted')
    expect(index?.title).not.toBe('Phlix')
  })

  it('every page description reads as a sentence about that page', () => {
    // Light shape check: unique-ness is enforced above; here guard against a
    // regression where descriptions were pasted as bare titles again.
    const sameAsTitle = pages.filter((p) => p.title && p.description === p.title).map((p) => p.rel)
    expect(sameAsTitle).toEqual([])
  })

  it('every Since: stamp names its product (docs-011)', () => {
    // The law lives in docs/index.md: a stamp reads `**Since:** phlix-ui 0.18.0`,
    // never `**Since:** 0.18.0` — the estate components (`phlix-server`,
    // `phlix-hub`, `phlix-ui`, `phlix-shared`, `@phlix/contracts`) release on
    // independent version lines, so a bare number names nothing. S-docs-011
    // swept the 59 existing occurrences; this is the permanent teeth: plant a
    // bare stamp in any page and the suite reddens. The pattern mirrors the
    // acceptance grep `\*\*Since:\*\* +[0-9]` over the same page census the rest
    // of this file walks (SKIP_DIRS: old/, public/, .vitepress/, node_modules/).
    const offenders: string[] = []
    for (const abs of walk(docsRoot, (n) => n.endsWith('.md'))) {
      const rel = abs.slice(docsRoot.length + 1).split(sep).join('/')
      readFileSync(abs, 'utf-8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (/\*\*Since:\*\* +[0-9]/.test(line)) {
            offenders.push(`${rel}:${i + 1}: ${line.trim()}`)
          }
        })
    }
    expect(offenders).toEqual([])
  })

  it('no generic heading label appears bare site-wide (docs-045)', () => {
    // S-docs-036 swept the ~47 heading sites that reused one of these four
    // labels with no reference to their subject, because a bare
    // `## Configuration` renders the anchor `#configuration` on every page that
    // carries it — a screen-reader outline built from these labels is ambiguous
    // (WCAG 2.4.4) and a deep link like `#/configuration` cannot resolve
    // site-wide. The sweep qualified each label to its page or section subject
    // (`## Configuration — Trickplay`), which changes the generated anchor id
    // and makes it unique. This is the permanent teeth.
    //
    // The law is stated ABSOLUTE (zero bare occurrences), not as "no
    // duplicates": the sweep left the census at zero, so zero is the state this
    // repo is entitled to hold, and a single bare label is the seed the next
    // duplicate grows from — plus WCAG 2.4.4 asks the label itself to be
    // descriptive, not merely to be unique among its twins. An absolute rule
    // also has teeth: a duplicate-only rule passes vacuously on a clean tree,
    // since planting the first bare label of a kind is then legal.
    //
    // A heading carrying an explicit `{#anchor}` is exempt: its id is authored
    // rather than derived, so it cannot collide by accident. Same census the
    // rest of this file walks (SKIP_DIRS).
    const GENERIC = new Set(['Overview', 'Configuration', 'Troubleshooting', 'Getting Started'])
    const offenders: string[] = []
    for (const abs of walk(docsRoot, (n) => n.endsWith('.md'))) {
      const rel = abs.slice(docsRoot.length + 1).split(sep).join('/')
      readFileSync(abs, 'utf-8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          const m = line.match(/^#{1,6}[ \t]+(.+?)[ \t]*$/)
          if (!m || /\{#[^}]+\}$/.test(m[1])) return
          if (GENERIC.has(m[1].trim())) offenders.push(`${rel}:${i + 1}: ${m[1]}`)
        })
    }
    expect(offenders).toEqual([])
  })
})

describe('built HTML (docs/.vitepress/dist must exist — CI builds before testing)', () => {
  // S-docs-016 (b): these legs used to short-circuit to `expect(true).toBe(true)`
  // when dist was absent, and CI ordered `npm test` before `docs:build` — so the
  // built-site checks ran vacuously on every push. docs.yml now builds first; a
  // missing dist is a gate-wiring failure and the tests below report it as one.
  it('the build output exists — docs:build must run before the suite', () => {
    expect(existsSync(distRoot), `no build output at ${distRoot}; run \`npm run docs:build\` first (CI orders it before the suite)`).toBe(true)
  })

  const htmls = existsSync(distRoot) ? walk(distRoot, (n) => n.endsWith('.html')) : []

  it('every built page carries a concrete <title> and meta description', () => {
    expect(htmls.length).toBeGreaterThanOrEqual(pages.length)
    const offenders: string[] = []
    for (const abs of htmls) {
      const rel = abs.slice(distRoot.length + 1).split(sep).join('/')
      if (rel === '404.html') continue
      const html = readFileSync(abs, 'utf-8')
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1]?.trim()
      const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1]?.trim()
      if (!title || title === siteTitle || !desc || desc === siteDescription) {
        offenders.push(`${rel} (title=${JSON.stringify(title)} desc=${JSON.stringify(desc?.slice(0, 60))})`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the built homepage title contains the product keywords', () => {
    const indexHtml = join(distRoot, 'index.html')
    expect(existsSync(indexHtml)).toBe(true)
    const title = readFileSync(indexHtml, 'utf-8').match(/<title>([^<]*)<\/title>/)?.[1]?.toLowerCase() ?? ''
    expect(title).toContain('media server')
    expect(title).toContain('self-hosted')
  })
})
