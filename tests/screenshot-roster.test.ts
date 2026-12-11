/**
 * Screenshot-roster contract tests (phlix-docs-040 / S-docs-40).
 *
 * Pins the owner-ratified capture shape end to end:
 *
 *   - GATE on synthetic fixture trees (spawnSync + --root/--manifest fixture
 *     convention): absent-and-marked is GREEN with pending notices, filled
 *     state is GREEN, and every real defect class is RED — surrendered
 *     marker, dead embed, landed-asset-never-embedded, wrong-size PNG, orphan
 *     marker, marker on the wrong page, malformed roster, and the three
 *     og:image states.
 *   - CAPTURE TOOL end-to-end: real writes through capture-screenshots.mjs
 *     (page embed + og flip with re-anchored pins) against a fixture tree via
 *     --root, each landing gate-green at subprocess level — the fill path is
 *     exercised with REAL writes, never only --dry-run/--list.
 *   - PURE transforms (screenshots-lib): marker→embed and og flips are
 *     idempotent and refuse to guess on drifted shapes.
 *   - LIVE-TREE invariants, STATE-TOLERANT (r2 minor): per-entry coherence —
 *     marker XOR embed, asset-present implies embedded-and-marker-free —
 *     plus the live gate's rc0, so a legit capture fill does not redden the
 *     suite; and package.json's docs:build chains build → anchors →
 *     screenshots (the exact order ci-wiring's run-line pins must not have to
 *     know).
 *
 * The lib is a .mjs module outside the tsconfig program, so it is loaded
 * through a computed specifier (typechecked as any) rather than a static
 * import vue-tsc cannot resolve.
 */
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'

const repoRoot = join(__dirname, '..')
const gateScript = join(repoRoot, 'scripts/check-screenshots.mjs')
const captureScript = join(repoRoot, 'scripts/capture-screenshots.mjs')
const libUrl = new URL('../scripts/screenshots-lib.mjs', import.meta.url).href
const lib: any = await import(libUrl)

const fixtureBase = mkdtempSync(join(tmpdir(), 'screenshot-roster-'))
afterAll(() => rmSync(fixtureBase, { recursive: true, force: true }))

/** A 24-byte PNG-shaped buffer: signature + IHDR at the promised size. The
 *  gate validates headers only (see screenshots-lib docblock), so fixtures
 *  need no real raster data. */
function pngStub(width: number, height: number): Buffer {
  const head = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0)
  head.writeUInt32BE(13, 8) // IHDR chunk length
  head.write('IHDR', 12, 'ascii')
  head.writeUInt32BE(width, 16)
  head.writeUInt32BE(height, 20)
  return head
}

type Entry = {
  id: string
  kind: 'page' | 'og-image'
  file: string
  width: number
  height: number
  alt: string
  page?: string
  surface: string
  fallback?: string
}

const OG: Entry = {
  id: 'og-hero',
  kind: 'og-image',
  file: 'docs/public/images/og-hero.png',
  width: 1200,
  height: 630,
  alt: 'Phlix hero',
  surface: 'social card',
  fallback: 'apple-touch-icon.png',
}
const PAGE: Entry = {
  id: 'alpha',
  kind: 'page',
  file: 'docs/public/images/alpha.png',
  width: 1440,
  height: 900,
  alt: 'Alpha surface',
  page: 'docs/guide/alpha.md',
  surface: 'the alpha screen',
}

/** Materialize a minimal fixture repo: roster + config + one marked page.
 *  `plant` mutates the working copy before the gate runs. */
function buildFixture(
  name: string,
  opts: { roster?: Entry[]; markerText?: string; pageText?: (marker: string) => string } = {},
): string {
  const dir = join(fixtureBase, name)
  mkdirSync(join(dir, 'scripts'), { recursive: true })
  mkdirSync(join(dir, 'docs/.vitepress'), { recursive: true })
  mkdirSync(join(dir, 'docs/guide'), { recursive: true })
  mkdirSync(join(dir, 'docs/public/images'), { recursive: true })
  const roster = opts.roster ?? [OG, PAGE]
  writeFileSync(
    join(dir, 'scripts/screenshots.manifest.mjs'),
    `export const CAPTURES = ${JSON.stringify(roster, null, 2)}\n`,
  )
  writeFileSync(
    join(dir, 'docs/.vitepress/config.ts'),
    [
      `const SITE_BASE = '/'`,
      `const SITE_HOSTNAME = 'https://example.invalid/'`,
      `transformHead({ pageData }) {`,
      `  return [`,
      `    ['meta', { property: 'og:image', content: SITE_HOSTNAME + '${OG.fallback}' }],`,
      `  ]`,
      `},`,
      '',
    ].join('\n'),
  )
  const marker = opts.markerText ?? lib.markerText(PAGE.id)
  const page = opts.pageText ? opts.pageText(marker) : `# Alpha\n\n${marker}\n`
  writeFileSync(join(dir, 'docs/guide/alpha.md'), page)
  return dir
}

function runGate(dir: string, extra: string[] = []) {
  return spawnSync(
    process.execPath,
    [
      gateScript,
      `--root=${dir}`,
      `--manifest=${join(dir, 'scripts/screenshots.manifest.mjs')}`,
      ...extra,
    ],
    { encoding: 'utf-8', input: '' },
  )
}

/** Run the fill tool against a fixture tree (--root keeps every write inside
 *  the scratch dir — the tool is never pointed at the live repo from tests). */
function runCapture(dir: string, extra: string[] = []) {
  return spawnSync(process.execPath, [captureScript, `--root=${dir}`, ...extra], {
    encoding: 'utf-8',
    input: '',
  })
}

function read(dir: string, rel: string): string {
  return readFileSync(join(dir, rel), 'utf-8')
}

describe('screenshot gate — pending state is green (owner no-capture ruling)', () => {
  it('passes a fully-pending fixture and lists every capture', () => {
    const dir = buildFixture('pending')
    const r = runGate(dir)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('PASS')
    expect(r.stdout).toContain('0 filled, 2 pending')
    expect(r.stdout).toContain('og-hero')
    expect(r.stdout).toContain('alpha → docs/public/images/alpha.png (1440x900)')
  })

  it('--list prints the roster and exits 0', () => {
    const dir = buildFixture('list')
    const r = runGate(dir, ['--list'])
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('alpha')
    expect(r.stdout).toContain('og-hero')
  })
})

describe('screenshot gate — real defects fail loud', () => {
  it('reddens when a page marker was surrendered while the asset is absent', () => {
    const dir = buildFixture('surrendered', { pageText: () => '# Alpha\n\ntext only, marker deleted.\n' })
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('silently surrendered')
  })

  it('reddens when a page embeds a file that does not exist (dead asset)', () => {
    const dir = buildFixture('dead-embed', {
      pageText: () => `# Alpha\n\n${lib.embedText(PAGE)}\n`,
    })
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('the file is absent (dead asset)')
  })

  it('reddens when an asset landed but the marker was never filled', () => {
    const dir = buildFixture('landed-unfilled')
    writeFileSync(join(dir, 'docs/public/images/alpha.png'), pngStub(1440, 900))
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('still holds its marker')
  })

  it('reddens when a committed PNG header declares the wrong size', () => {
    const dir = buildFixture('wrong-size', {
      pageText: () => `# Alpha\n\n${lib.embedText(PAGE)}\n`,
    })
    writeFileSync(join(dir, 'docs/public/images/alpha.png'), pngStub(800, 600))
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('roster demands 1440x900')
  })

  it('reddens on a marker with no roster entry', () => {
    const dir = buildFixture('orphan-marker', {
      pageText: (marker) =>
        `# Alpha\n\n${marker}\n\n<!-- phlix-capture:ghost — pending screenshot -->\n`,
    })
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('"ghost" has no roster entry')
  })

  it('reddens on a marker sitting on a page other than its roster page', () => {
    const dir = buildFixture('wrong-page', {
      roster: [OG, { ...PAGE, page: 'docs/guide/other.md' }],
    })
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('on a page other than its roster page')
  })

  it('reddens on a malformed roster instead of degrading to pending', () => {
    const dir = buildFixture('bad-roster')
    writeFileSync(
      join(dir, 'scripts/screenshots.manifest.mjs'),
      `export const CAPTURES = [{ id: 'x', kind: 'page', file: 'docs/public/images/x.png', width: 10, height: 10, alt: '', page: 'docs/guide/alpha.md', surface: 's' }]\n`,
    )
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('malformed roster')
  })

  it('reddens when og:image was flipped but the capture file is absent', () => {
    const dir = buildFixture('og-dead', { markerText: lib.markerText(PAGE.id) })
    const cfg = read(dir, 'docs/.vitepress/config.ts').replace(
      `SITE_HOSTNAME + '${OG.fallback}'`,
      `SITE_HOSTNAME + 'images/og-hero.png'`,
    )
    writeFileSync(join(dir, 'docs/.vitepress/config.ts'), cfg)
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('og-hero: og:image points at')
  })

  it('reddens when the capture landed but og:image still points at the fallback', () => {
    const dir = buildFixture('og-unflipped')
    writeFileSync(join(dir, 'docs/public/images/og-hero.png'), pngStub(1200, 630))
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('still points at the fallback')
  })

  it('reddens on an og:image literal outside the two known states', () => {
    const dir = buildFixture('og-random')
    const cfg = read(dir, 'docs/.vitepress/config.ts').replace(
      `SITE_HOSTNAME + '${OG.fallback}'`,
      `SITE_HOSTNAME + 'made-up.png'`,
    )
    writeFileSync(join(dir, 'docs/.vitepress/config.ts'), cfg)
    const r = runGate(dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('neither the roster fallback nor the capture')
  })

  it('passes a fixture whose og:image is flipped WITH the file present at size', () => {
    const dir = buildFixture('og-filled')
    const cfg = read(dir, 'docs/.vitepress/config.ts').replace(
      `SITE_HOSTNAME + '${OG.fallback}'`,
      `SITE_HOSTNAME + 'images/og-hero.png'`,
    )
    writeFileSync(join(dir, 'docs/.vitepress/config.ts'), cfg)
    writeFileSync(join(dir, 'docs/public/images/og-hero.png'), pngStub(1200, 630))
    const r = runGate(dir)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('1 filled')
  })
})

describe('capture fill transforms — pure, idempotent, refuse-to-guess', () => {
  it('applyPageFill swaps the marker for the BUILDABLE embed, then no-ops', () => {
    const page = `# A\n\n${lib.markerText(PAGE.id)}\n`
    const once = lib.applyPageFill(page, PAGE)
    expect(once.changed).toBe(true)
    // The canonical href is publicDir-root-relative ('/images/...') —
    // vitepress prepends the site base at build time; a base-prefixed
    // markdown href is unbuildable (r2 MAJOR, proven on a scratch clone).
    expect(once.text).toContain('![Alpha surface](/images/alpha.png)')
    expect(once.text).not.toContain('phlix-capture')
    const twice = lib.applyPageFill(once.text, PAGE)
    expect(twice.changed).toBe(false)
  })

  it('applyPageFill refuses when neither marker nor prior embed is present', () => {
    expect(() => lib.applyPageFill('# A\n\nplain\n', PAGE)).toThrow(/roster drift/)
  })

  it('applyOgFill flips the fallback literal once and never re-detects it', () => {
    const cfg = `['meta', { property: 'og:image', content: SITE_HOSTNAME + 'apple-touch-icon.png' }]`
    const once = lib.applyOgFill(cfg, OG)
    expect(once.changed).toBe(true)
    expect(once.text).toContain(`SITE_HOSTNAME + 'images/og-hero.png'`)
    const twice = lib.applyOgFill(once.text, OG)
    expect(twice.changed).toBe(false)
    expect(() => lib.applyOgFill('nothing here', OG)).toThrow(/matches neither/)
  })

  it('applyOgTestFill re-anchors the og content + existsSync pins as a unit', () => {
    const host = 'https://detain.github.io/phlix-docs/'
    const block =
      `find('meta', (p) => p.property === 'og:image' && p.content === '${host}apple-touch-icon.png')\n` +
      `    ).toBeTruthy()\n` +
      `    expect(existsSync(join(__dirname, '../docs/public/apple-touch-icon.png'))).toBe(true)`
    const once = lib.applyOgTestFill(block, OG, host)
    expect(once.changed).toBe(true)
    expect(once.text).toContain(`${host}images/og-hero.png`)
    expect(once.text).toContain(`docs/public/images/og-hero.png`)
    const twice = lib.applyOgTestFill(once.text, OG, host)
    expect(twice.changed).toBe(false)
    expect(() => lib.applyOgTestFill('drifted shape', OG, host)).toThrow(/re-anchor by hand/)
  })
})

describe('live repo tree invariants', () => {
  it('the roster parses through the gate loader and covers 8 entries, 7 pages + og', async () => {
    const roster = await loadLiveRoster()
    expect(roster.length).toBe(8)
    expect(roster.filter((e) => e.kind === 'page').length).toBe(7)
    expect(roster.filter((e) => e.kind === 'og-image').map((e) => e.id)).toEqual(['og-hero'])
  })

  it('every roster page satisfies per-entry coherence (marker XOR embed, asset-consistent)', async () => {
    for (const entry of (await loadLiveRoster()).filter((e) => e.kind === 'page')) {
      const text = readFileSync(join(repoRoot, entry.page as string), 'utf-8')
      const markers = text.match(lib.markerRegex(entry.id)) ?? []
      const hasEmbed = text.includes(lib.embedText(entry))
      const assetPresent = existsSync(join(repoRoot, entry.file))
      if (assetPresent) {
        // A legit fill: embedded at the canonical buildable href, marker gone.
        expect(markers.length, `${entry.id}: filled page must hold no marker`).toBe(0)
        expect(hasEmbed, `${entry.id}: filled page must carry the embed`).toBe(true)
      } else {
        // The no-capture pending state: exactly one marker, no embed.
        expect(markers.length, `marker count for ${entry.id} on ${entry.page}`).toBe(1)
        expect(hasEmbed, `${entry.id}: pending page must not embed a missing asset`).toBe(false)
      }
    }
  })

  it('every phlix-capture marker in the docs corpus is rostered on its own page', async () => {
    const roster = await loadLiveRoster()
    const pageOf = new Map(roster.map((e) => [e.id, e.page]))
    for (const md of walkMarkdown(join(repoRoot, 'docs'))) {
      const relative = md.slice(repoRoot.length + 1)
      const text = readFileSync(md, 'utf-8')
      for (const hit of text.matchAll(/phlix-capture:([a-z0-9][a-z0-9-]*)/g)) {
        expect(pageOf.get(hit[1]), `${relative}: marker ${hit[1]} is rostered on this page`).toBe(relative)
      }
    }
  })

  it('docs:build chains vitepress, then the anchor gate, then the screenshots gate', () => {
    const scripts = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf-8')).scripts
    expect(scripts['docs:build']).toContain('vitepress build docs')
    expect(scripts['docs:build']).toContain('scripts/check-anchor-links.mjs')
    expect(scripts['docs:build']).toContain('scripts/check-screenshots.mjs')
    expect(scripts['docs:build'].indexOf('check-anchor-links')).toBeLessThan(
      scripts['docs:build'].indexOf('check-screenshots'),
    )
    expect(scripts['check:screenshots']).toBe('node scripts/check-screenshots.mjs')
    expect(scripts['docs:capture']).toBe('node scripts/capture-screenshots.mjs')
  })

  it('the gate PASSES on the live tree (whatever its current fill state is)', () => {
    const r = spawnSync(process.execPath, [gateScript], { encoding: 'utf-8', cwd: repoRoot, input: '' })
    expect(r.status, r.stderr).toBe(0)
    // State-tolerant on purpose (r2 minor): the PENDING count is the estate's
    // momentary truth, not a suite invariant — the gate itself is what prints
    // it and what convicts a half-fabricated state.
    expect(r.stdout).toContain('screenshots gate: PASS')
  })

  it('roster asset paths all sit directly under docs/public/images', async () => {
    for (const entry of await loadLiveRoster()) {
      expect(entry.file.startsWith('docs/public/images/')).toBe(true)
      expect(entry.file.slice('docs/public/images/'.length)).not.toContain('/')
      expect(entry.file.endsWith('.png')).toBe(true)
    }
  })
})

describe('capture tool — end-to-end REAL writes, each landing gate-green', () => {
  /** A fixture the fill tool can act on: buildFixture's tree plus the
   *  tests/config.test.ts pin block (the og leg edits config.ts AND that
   *  file as one unit). Host the fixture config declares. */
  function buildFillable(name: string): string {
    const dir = buildFixture(name)
    const host = 'https://example.invalid/'
    const block =
      `      find('meta', (p) => p.property === 'og:image' && p.content === '${host}${OG.fallback}')\n` +
      `    ).toBeTruthy()\n` +
      `    expect(existsSync(join(__dirname, '../docs/public/${OG.fallback}'))).toBe(true)`
    mkdirSync(join(dir, 'tests'), { recursive: true })
    writeFileSync(join(dir, 'tests/config.test.ts'), `describe('og', () => {\n  it('pins', () => {\n    expect(\n${block}\n  })\n})\n`)
    return dir
  }

  it('page leg: real write embeds the buildable href and the gate turns the entry filled', () => {
    const dir = buildFillable('e2e-page')
    writeFileSync(join(dir, 'docs/public/images/alpha.png'), pngStub(1440, 900))
    const c = runCapture(dir, ['--only=alpha'])
    expect(c.status, c.stderr + c.stdout).toBe(0)
    expect(c.stdout).toContain('filled alpha')
    const page = read(dir, 'docs/guide/alpha.md')
    expect(page).toContain('![Alpha surface](/images/alpha.png)')
    expect(page).not.toContain('phlix-capture')
    const g = runGate(dir)
    expect(g.status, g.stderr).toBe(0)
    expect(g.stdout).toContain('1 filled, 1 pending')
  })

  it('og leg: real write flips config.ts AND re-anchors the test pins, gate green', () => {
    const dir = buildFillable('e2e-og')
    writeFileSync(join(dir, 'docs/public/images/og-hero.png'), pngStub(1200, 630))
    const c = runCapture(dir, ['--only=og-hero'])
    expect(c.status, c.stderr + c.stdout).toBe(0)
    expect(c.stdout).toContain('filled og-hero')
    expect(read(dir, 'docs/.vitepress/config.ts')).toContain(`SITE_HOSTNAME + 'images/og-hero.png'`)
    const pins = read(dir, 'tests/config.test.ts')
    expect(pins).toContain('https://example.invalid/images/og-hero.png')
    expect(pins).toContain('docs/public/images/og-hero.png')
    const g = runGate(dir)
    expect(g.status, g.stderr).toBe(0)
    expect(g.stdout).toContain('1 filled, 1 pending')
  })

  it('both legs together: a fully-filled fixture tree passes the gate with zero pending', () => {
    const dir = buildFillable('e2e-both')
    writeFileSync(join(dir, 'docs/public/images/alpha.png'), pngStub(1440, 900))
    writeFileSync(join(dir, 'docs/public/images/og-hero.png'), pngStub(1200, 630))
    const c = runCapture(dir)
    expect(c.status, c.stderr + c.stdout).toBe(0)
    expect(c.stdout).toContain('2 filled, 0 still pending')
    const g = runGate(dir)
    expect(g.status, g.stderr).toBe(0)
    expect(g.stdout).toContain('2 filled, 0 pending')
    expect(g.stdout).not.toContain('complete on a capture-ready host')
  })

  it('--dry-run writes nothing (git-proven posture, re-asserted at fixture level)', () => {
    const dir = buildFillable('e2e-dry')
    writeFileSync(join(dir, 'docs/public/images/alpha.png'), pngStub(1440, 900))
    const before = read(dir, 'docs/guide/alpha.md')
    const c = runCapture(dir, ['--dry-run'])
    expect(c.status).toBe(0)
    expect(read(dir, 'docs/guide/alpha.md')).toBe(before)
    expect(c.stdout).toContain('1 file edit(s) planned, none written')
  })
})

function walkMarkdown(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !['old', 'public', '.vitepress', 'node_modules'].includes(e.name)) {
      out.push(...walkMarkdown(join(dir, e.name)))
    } else if (e.isFile() && e.name.endsWith('.md')) {
      out.push(join(dir, e.name))
    }
  }
  return out
}

let liveRosterCache: Promise<any[]> | undefined
function loadLiveRoster(): Promise<any[]> {
  // Same loader the gate uses — the tests can never see a roster the gate would reject.
  if (liveRosterCache !== undefined) return liveRosterCache
  const fresh: Promise<any[]> = lib.loadRoster(repoRoot, join(repoRoot, 'scripts/screenshots.manifest.mjs'))
  liveRosterCache = fresh
  return fresh
}
