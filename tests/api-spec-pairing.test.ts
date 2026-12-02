/**
 * Tests for the API-reference pairing rule
 * (`.claude/rules/docs-authoring.md`, "API reference pages").
 *
 * Pages under `docs/reference/api/` pair a prose `.md` with a
 * machine-readable OpenAPI `.yaml` served from `docs/public/reference/api/`
 * — a `.yaml` beside the `.md` 404s at runtime because VitePress ships
 * non-markdown assets only from the public directory (the defect TW-089
 * cured, phlix-docs-018). Until this file existed the rule was prose-only:
 * three pages violated it simultaneously and nothing went red. These tests
 * close that gap in `npm test`, which both CI jobs run before `docs:build`.
 *
 * The checks:
 *   - no `.yaml`/`.yml` file sits under `docs/reference/api/`            (TW-089)
 *   - every prose page there has `docs/public/reference/api/<basename>.yaml`
 *     beside it, or carries the explicit opt-out marker
 *     `<!-- api-spec-pairing: N/A — reason -->` in its source
 *   - a paired page links its served spec as a markdown LINK, not bare
 *     inline code (phlix-docs-082)
 *   - every served spec has a paired prose page or a documented home
 *     exception below, and the exception's prose really links it — a
 *     mapping, not a silent hole
 *   - every markdown link to a `.yaml` under `docs/` resolves to a real
 *     file under `docs/public/`
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { basename, dirname, extname, join, relative } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..')

const proseDir = join(repoRoot, 'docs', 'reference', 'api')
const publicApiDir = join(repoRoot, 'docs', 'public', 'reference', 'api')
const docsDir = join(repoRoot, 'docs')

/** Opt-out marker: a page without a machine-readable counterpart carries
 *  `<!-- api-spec-pairing: N/A — reason -->` so the exemption is auditable. */
const NA_MARKER = /<!--\s*api-spec-pairing:\s*N\/A\b[\s\S]*?-->/

/**
 * Served specs under `docs/public/reference/api/` (keyed by path relative to
 * that directory) whose prose home is NOT a same-basename page under
 * `docs/reference/api/`. Each exception names the prose file that must exist
 * AND contain a markdown link resolving to the spec — so the map documents
 * where a yaml's prose lives instead of excusing an orphan.
 */
const HOME_EXCEPTIONS: Record<string, { prose: string }> = {
  'admin-plugins.yaml': { prose: 'docs/plugins/plugin-catalog.md' },
}

/** All regular files under `dir`, recursively; empty if `dir` is absent. */
function listFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listFilesRecursive(full))
    else out.push(full)
  }
  return out
}

function isYamlFile(file: string): boolean {
  return ['.yaml', '.yml'].includes(extname(file).toLowerCase())
}

/** Extract every markdown inline-link target from `markdown`. */
function linkTargets(markdown: string): string[] {
  const targets: string[] = []
  const re = /!?\[[^\]]*\]\(\s*<?([^)>\s]+)>?[^)]*\)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(markdown)) !== null) targets.push(match[1])
  return targets
}

/** Strip fragment/query so `/x/y.yaml#s` compares as `/x/y.yaml`. */
function linkPathname(target: string): string {
  return target.split('#')[0].split('?')[0]
}

/** True for external targets (scheme or protocol-relative). */
function isExternal(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')
}

/**
 * Resolve a markdown link's pathname to its site-served path, given the page
 * that carries it. Root-absolute targets pass through; relative targets are
 * resolved against the linking page's served directory (a page
 * `docs/a/b.md` is served at `/a/b`, so a sibling link resolves from `/a`).
 */
function resolveServedPath(pageRepoPath: string, target: string): string {
  const pageServedRel = relative(docsDir, pageRepoPath).split('\\').join('/')
  if (target.startsWith('/')) return target
  return '/' + join(dirname(pageServedRel), target).split('\\').join('/')
}

/** Repo path under `docs/public/` that actually serves `servedPath`. */
function publicPathFor(servedPath: string): string {
  return join(repoRoot, 'docs', 'public', servedPath.slice(1))
}

describe('API reference pairing (docs-authoring rule)', () => {
  it('keeps every OpenAPI yaml out of docs/reference/api (TW-089)', () => {
    const offenders = listFilesRecursive(proseDir).filter(isYamlFile)
    expect(
      offenders.map((f) => relative(repoRoot, f)),
      'a .yaml beside the prose .md 404s at runtime — move it under docs/public/reference/api/',
    ).toEqual([])
  })

  it('pairs every prose page with a served spec or an N/A marker', () => {
    const offenders: string[] = []
    for (const page of listFilesRecursive(proseDir).filter((f) => f.endsWith('.md'))) {
      const base = basename(page, '.md')
      if (existsSync(join(publicApiDir, `${base}.yaml`))) continue
      if (NA_MARKER.test(readFileSync(page, 'utf8'))) continue
      offenders.push(`${relative(repoRoot, page)} (no docs/public/reference/api/${base}.yaml, no N/A marker)`)
    }
    expect(offenders).toEqual([])
  })

  it('paired pages link their own served spec as a markdown link (phlix-docs-082)', () => {
    const offenders: string[] = []
    for (const page of listFilesRecursive(proseDir).filter((f) => f.endsWith('.md'))) {
      const base = basename(page, '.md')
      const spec = join(publicApiDir, `${base}.yaml`)
      if (!existsSync(spec)) continue // N/A-marked pages: exemption handled above
      const servedSpec = `/reference/api/${base}.yaml`
      const linksOwnSpec = linkTargets(readFileSync(page, 'utf8'))
        .filter((t) => !isExternal(t))
        .some((t) => resolveServedPath(page, linkPathname(t)) === servedSpec)
      if (!linksOwnSpec) {
        offenders.push(`${relative(repoRoot, page)} must contain a markdown link to ${servedSpec}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('every served spec has a paired prose page or a proven home exception', () => {
    const offenders: string[] = []
    for (const spec of listFilesRecursive(publicApiDir).filter(isYamlFile)) {
      const rel = relative(publicApiDir, spec).split('\\').join('/')
      const pairedPage = join(proseDir, basename(spec, extname(spec)) + '.md')
      if (existsSync(pairedPage)) continue
      const exception = HOME_EXCEPTIONS[rel]
      if (exception === undefined) {
        offenders.push(`${rel} has no paired prose page under docs/reference/api/ and no home exception`)
        continue
      }
      const prosePath = join(repoRoot, exception.prose)
      if (!existsSync(prosePath)) {
        offenders.push(`home exception for ${rel}: prose file ${exception.prose} does not exist`)
        continue
      }
      const servedSpec = '/reference/api/' + rel
      const proseLinksSpec = linkTargets(readFileSync(prosePath, 'utf8'))
        .filter((t) => !isExternal(t))
        .some((t) => resolveServedPath(prosePath, linkPathname(t)) === servedSpec)
      if (!proseLinksSpec) {
        offenders.push(`home exception for ${rel}: ${exception.prose} must link ${servedSpec}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('every markdown link to a yaml under docs/ resolves under docs/public', () => {
    const scanned = listFilesRecursive(docsDir).filter(
      (f) =>
        f.endsWith('.md') &&
        !f.startsWith(join(docsDir, 'old')) &&
        !f.startsWith(join(docsDir, '.vitepress')),
    )
    const offenders: string[] = []
    for (const page of scanned) {
      for (const target of linkTargets(readFileSync(page, 'utf8'))) {
        if (isExternal(target)) continue
        const pathname = linkPathname(target)
        if (!isYamlFile(pathname)) continue
        const served = resolveServedPath(page, pathname)
        if (!existsSync(publicPathFor(served))) {
          offenders.push(`${relative(repoRoot, page)} links ${target}, which does not resolve under docs/public/`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
