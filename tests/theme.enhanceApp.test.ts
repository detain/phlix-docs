/**
 * Tests for theme enhanceApp function execution, including the
 * accessibility enhancements (phlix-docs-059/060/090) and the
 * decorative-icon conversion (phlix-docs-091).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const themePath = join(__dirname, '../docs/.vitepress/theme/index.ts')
const stylePath = join(__dirname, '../docs/.vitepress/theme/style.css')
const configPath = join(__dirname, '../docs/.vitepress/config.ts')
const indexPath = join(__dirname, '../docs/index.md')
const wsPlanPath = join(__dirname, '../docs/dev/relay/ws-multiplexer-plan.md')
const librariesPath = join(__dirname, '../docs/libraries.md')
const photosPath = join(__dirname, '../docs/libraries/photos.md')
const booksPath = join(__dirname, '../docs/libraries/books.md')
const musicPath = join(__dirname, '../docs/libraries/music.md')
const deviceSessionsPath = join(__dirname, '../docs/advanced/device-sessions.md')
// Pictographs, misc symbols/arrows, and variation selectors — the ranges
// the decorative home-page icons and warning-markup emoji were drawn from.
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u

describe('Theme Configuration Structure', () => {
  it('theme file exists and has required structure', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toBeTruthy()
    expect(content.length).toBeGreaterThan(0)
  })

  it('theme uses h function from vue', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain("import { h } from 'vue'")
  })

  it('theme uses satisfies Theme type assertion', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('satisfies Theme')
  })

  it('theme extends DefaultTheme', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('extends: DefaultTheme')
  })

  it('theme has Layout component using h()', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('Layout:')
    expect(content).toContain('h(DefaultTheme.Layout)')
  })

  it('enhanceApp function signature accepts app, router, siteData', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('enhanceApp({ app, router, siteData })')
  })

  it('enhanceApp function body is defined', () => {
    const content = readFileSync(themePath, 'utf-8')
    // The enhanceApp function exists and has an empty body in the current implementation
    const enhanceAppMatch = content.match(/enhanceApp\s*\(\s*\{[^}]+\}\s*\)\s*\{([^}]*)\}/)
    expect(enhanceAppMatch).toBeTruthy()
  })

  it('theme has all required imports', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain("import { h } from 'vue'")
    expect(content).toContain("import type { Theme } from 'vitepress'")
    expect(content).toContain("import DefaultTheme from 'vitepress/theme'")
    expect(content).toContain("import './style.css'")
  })

  it('theme exports default configuration', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('export default')
  })

  it('theme configuration matches Theme interface shape', () => {
    const content = readFileSync(themePath, 'utf-8')
    // Theme interface requires: extends, Layout, enhanceApp
    expect(content).toMatch(/extends\s*:\s*DefaultTheme/)
    expect(content).toMatch(/Layout\s*:\s*h\(DefaultTheme\.Layout\)/)
    expect(content).toMatch(/enhanceApp\s*\(\s*\{\s*app/)
  })
})

describe('Accessibility Enhancements (phlix-docs-059/060/090/091)', () => {
  it('skip-link target #VPContent is made focusable idempotently', () => {
    const content = readFileSync(themePath, 'utf-8')
    // phlix-docs-059: the default skip link points at #VPContent which is
    // not focusable; it gains tabindex="-1" and re-applying must be a no-op.
    expect(content).toContain("getElementById('VPContent')")
    expect(content).toContain("content.getAttribute('tabindex') !== '-1'")
    expect(content).toContain("content.setAttribute('tabindex', '-1')")
  })

  it('active navigation links are announced with aria-current="page"', () => {
    const content = readFileSync(themePath, 'utf-8')
    // phlix-docs-060: nav/menu/sidebar links carry only a color cue.
    expect(content).toContain('.VPNavBarMenuLink.active')
    expect(content).toContain('.VPMenuLink a.active')
    expect(content).toContain('.VPSidebarItem.is-active > .item > .link')
    expect(content).toContain("link.setAttribute('aria-current', 'page')")
    expect(content).toContain("marked.removeAttribute('aria-current')")
  })

  it('horizontally scrollable tables become keyboard focusable', () => {
    const content = readFileSync(themePath, 'utf-8')
    // phlix-docs-090: .vp-doc tables are overflow-x: auto with no tabindex,
    // unreachable by keyboard; overflowing ones gain tabindex="0", others
    // keep any author-set value when they no longer overflow.
    expect(content).toContain("document.querySelectorAll('.vp-doc table')")
    expect(content).toContain('table.scrollWidth > table.clientWidth')
    expect(content).toContain("table.setAttribute('tabindex', '0')")
    expect(content).toContain("table.removeAttribute('tabindex')")
  })

  it('enhancements run from the mounted hook of an app mixin and stay SSR-safe', () => {
    const content = readFileSync(themePath, 'utf-8')
    expect(content).toContain('app.mixin({')
    expect(content).toContain('mounted() {')
    expect(content).toContain('enhanceAccessibility()')
    expect(content).toContain("if (typeof document === 'undefined')")
  })

  it('styles indicate the current page and focused scrollable tables', () => {
    const content = readFileSync(stylePath, 'utf-8')
    expect(content).toContain('.VPNavBarMenuLink[aria-current="page"]')
    expect(content).toContain('.VPSidebar .link[aria-current="page"]')
    expect(content).toContain('text-decoration: underline')
    expect(content).toContain('.vp-doc table[tabindex="0"]:focus-visible')
  })

  it('home page feature icons are decorative images, not announced emoji', () => {
    const content = readFileSync(indexPath, 'utf-8')
    // phlix-docs-091: string icons render via v-html into a role="figure"
    // div, so screen readers announce the emoji glyph itself; the object
    // form renders an img with alt="" instead.
    expect(EMOJI_RE.test(content)).toBe(false)
    expect(content).toContain('src: /icons/install.svg')
    expect(content).toContain('src: /icons/hub-admin.svg')
    expect(content).toContain('alt: ""')
  })

  it('the multiplexer plan conveys warnings with containers, not heading emoji', () => {
    const content = readFileSync(wsPlanPath, 'utf-8')
    // phlix-docs-091: heading emoji read aloud mid-navigation; the site
    // convention is ::: warning containers with emoji-free titles.
    expect(content).not.toMatch(/^#{1,6} .*[\u{26A0}\u{1F6A8}]/mu)
    expect(content).not.toMatch(/\*\*[\u{26A0}]/u)
    expect(content).toContain('::: warning Design conflict')
    expect(content).toContain('::: warning Server-side coordination required')
  })
})

describe('Accessibility low cluster (phlix-docs-065)', () => {
  it('text-3 gains AA-compliant overrides on the repo background surfaces', () => {
    const content = readFileSync(stylePath, 'utf-8')
    // The default #929295/#6a6a71 measured 3.10:1 light / 3.53:1 dark on the
    // repo backgrounds; both overrides must hold >= 4.5:1 on every surface
    // text-3 renders on (ratios pinned in the style.css comments).
    expect(content).toContain('--vp-c-text-3: #6e6e73')
    expect(content).toContain('--vp-c-text-3: #8e8e95')
  })

  it('the statically wrapped tables get exactly one tab stop from the built markup', () => {
    // phlix-docs-065: a .table-scroll region div already carries tabindex="0"
    // from the markdown source, so VitePress's hard-coded
    // `<table tabindex="0">` would make the region two consecutive stops. The
    // authoritative cure is the render-time table_open override in
    // docs/.vitepress/config.ts — a runtime strip alone was proven inert
    // (round-1 finding: the content subtree is re-created after the mount
    // hook runs, so the SSR attribute survives). tests/markdown-table-region.test.ts
    // renders real markdown through the configured renderer and is the
    // behaviour test; these greps only pin that both halves stay in place.
    const config = readFileSync(configPath, 'utf-8')
    expect(config).toContain('md.renderer.rules.table_open')
    expect(config).toContain('insideStaticTableScroll')
    expect(config).toContain("'<table>\\n'")
    expect(config).toContain("'<table tabindex=\"0\">\\n'")
    const theme = readFileSync(themePath, 'utf-8')
    // Backstop: the mount pass still clears any wrapped table's tabindex and
    // skips the overflow heuristic for it, so it cannot be re-added.
    expect(theme).toContain("table.closest('.table-scroll')")
    expect(theme).toMatch(/closest\('\.table-scroll'\)\)\s*\{[\s\S]*?table\.removeAttribute\('tabindex'\)/)
  })

  it('the style sheet defines the static table-scroll region without forcing a scroll', () => {
    const content = readFileSync(stylePath, 'utf-8')
    expect(content).toContain('.vp-doc .table-scroll {')
    expect(content).toContain('overflow-x: auto;')
    expect(content).toContain('.vp-doc .table-scroll:focus-visible')
    // Round-1 finding: `width: max-content` sized the wrapped tables to their
    // unwrapped content and forced music.md and device-sessions.md into a
    // permanent horizontal scroll at every viewport. The inner table must
    // wrap with the column (width: auto) and only overflow when it truly must.
    const tableRule = content.match(/\.vp-doc \.table-scroll > table\s*\{([\s\S]*?)\}/)
    expect(tableRule).toBeTruthy()
    // Check declarations only — the rule's comment narrates the old value.
    const declarations = tableRule![1].replace(/\/\*[\s\S]*?\*\//g, '')
    expect(declarations).toContain('width: auto;')
    expect(declarations).not.toContain('max-content')
  })

  it('the widest table in photos.md is a static scroll region too', () => {
    // Round-1 finding: the photos endpoint list carries the 50-character
    // unbreakable token `/photo/photos/{id}/thumbnail?w=300&h=300&fit=cover`
    // and was the widest cited table, yet shipped without static region
    // semantics.
    const content = readFileSync(photosPath, 'utf-8')
    expect(content).toContain('<div class="table-scroll" role="region" aria-label="Photo endpoint list" tabindex="0">')
  })

  it('status emoji columns carry text labels, never bare glyphs', () => {
    const content = readFileSync(librariesPath, 'utf-8')
    // A cell that is only an emoji announces nothing to a screen reader and
    // conveys meaning by color alone (WCAG 1.1.1 / 1.4.1).
    expect(content).not.toMatch(/\|\s*[\u{2705}\u{274C}]\s*\|/u)
    expect(content).toContain('✅ Yes')
    expect(content).toContain('❌ No')
  })

  it('the fuzzy-match example table is a static scroll region', () => {
    const content = readFileSync(librariesPath, 'utf-8')
    expect(content).toContain('<div class="table-scroll" role="region" aria-label="Fuzzy title matching examples" tabindex="0">')
  })

  it('no comparison table ships an all-empty header row', () => {
    for (const path of [photosPath, booksPath]) {
      const content = readFileSync(path, 'utf-8')
      // A `| | |` header row gives every data cell no column name to read
      // back; these two-column scenario tables now name both columns.
      expect(content).not.toMatch(/^\|[\t ]*\|[\t ]*\|$/m)
      expect(content).toContain('| Scenario | What actually happens |')
    }
  })

  it('the wide comparison tables name their row-header column and wrap statically', () => {
    const music = readFileSync(musicPath, 'utf-8')
    expect(music).not.toMatch(/^\|[\t ]*\|\*\*/m)
    expect(music).toContain('| Aspect | **Scan** | **Rescan** |')
    expect(music).toContain('<div class="table-scroll" role="region" aria-label="Scan versus rescan comparison" tabindex="0">')
    const sessions = readFileSync(deviceSessionsPath, 'utf-8')
    expect(sessions).not.toMatch(/^\|[\t ]*\|Login session/m)
    expect(sessions).toContain('| Aspect | Login session (this page) | Playback session |')
    expect(sessions).toContain('<div class="table-scroll" role="region" aria-label="Login session versus playback session comparison" tabindex="0">')
  })
})
