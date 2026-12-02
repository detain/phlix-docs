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
const indexPath = join(__dirname, '../docs/index.md')
const wsPlanPath = join(__dirname, '../docs/dev/relay/ws-multiplexer-plan.md')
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
