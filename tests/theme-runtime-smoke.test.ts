/**
 * Theme runtime smoke test (phlix-docs-064, leg "enhanceApp/theme runtime
 * never executed in tests (grep-only)").
 *
 * tests/theme.test.ts and tests/theme.enhanceApp.test.ts pin the theme's
 * SOURCE TEXT — string greps that stay green while the runtime behaviour is
 * broken (a renamed selector constant, an inverted idempotence guard, a
 * pass that throws on the first mount). This file executes the real
 * docs/.vitepress/theme/index.ts instead:
 *
 *   - it calls the theme's enhanceApp() for real, with and without a
 *     document, pinning the SSR early-return and the mixin registration;
 *   - it then invokes the registered mounted() hook against a minimal fake
 *     DOM and asserts the ATTRIBUTE EFFECTS the accessibility passes exist
 *     to produce: #VPContent focusable, aria-current="page" mirrored onto
 *     active links, stale aria-current cleared, overflowing tables made
 *     focusable, .table-scroll-wrapped tables stripped and never re-added.
 *
 * `vitepress/theme` is module-mocked: its real entry imports .vue SFCs and
 * CSS the node test environment cannot parse, and the theme only touches
 * DefaultTheme.Layout through h() at import time. The mocked Layout is a
 * plain object, which h() accepts. The fake document answers the selectors
 * the theme asks for by exact string; it is a smoke harness, not a CSS
 * engine — what it proves is that the shipped functions run, in the right
 * order, and write the attributes (grep tests can never show that).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('vitepress/theme', () => ({
  default: {
    Layout: { name: 'MockedDefaultThemeLayout', render: () => null },
    enhanceApp: () => {},
  },
}))

/** Minimal element stand-in exposing only the DOM surface the theme uses. */
interface FakeEl {
  getAttribute(name: string): string | null
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
  hasAttribute(name: string): boolean
  closest(selector: string): FakeEl | null
  scrollWidth: number
  clientWidth: number
}

function fakeEl(options: {
  attrs?: Record<string, string>
  closest?: FakeEl | null
  scrollWidth?: number
  clientWidth?: number
} = {}): FakeEl {
  const attrs = new Map(Object.entries(options.attrs ?? {}))
  const el: FakeEl = {
    getAttribute: (n) => attrs.get(n) ?? null,
    setAttribute: (n, v) => void attrs.set(n, v),
    removeAttribute: (n) => void attrs.delete(n),
    hasAttribute: (n) => attrs.has(n),
    closest: () => options.closest ?? null,
    scrollWidth: options.scrollWidth ?? 0,
    clientWidth: options.clientWidth ?? 0,
  }
  return el
}

/** A nav root: the theme asks it which descendants already announce a page. */
function fakeNavRoot(marked: FakeEl[]): FakeEl & {
  querySelectorAll(selector: string): FakeEl[]
} {
  return Object.assign(fakeEl(), {
    querySelectorAll: (selector: string) =>
      selector === '[aria-current="page"]' ? marked : [],
  })
}

interface Harness {
  vpContent: FakeEl
  activeLink: FakeEl
  staleMarked: FakeEl
  overflowTable: FakeEl
  wrappedTable: FakeEl
  plainTable: FakeEl
  requestedSelectors: string[]
  mount: () => void
}

/**
 * Install the fake document, run the real enhanceApp against it, and return
 * the seeded nodes plus the captured mixin's mounted() invocation.
 */
async function mountTheme(): Promise<Harness> {
  const vpContent = fakeEl()
  const activeLink = fakeEl()
  const staleMarked = fakeEl({ attrs: { 'aria-current': 'page' } })
  const overflowTable = fakeEl({ scrollWidth: 900, clientWidth: 500 })
  // Seeded to OVERFLOW on purpose: a wrapped table whose box is smaller than
  // its content is the only shape that pins both halves of the theme's
  // .table-scroll branch — the strip of the stale tabindex AND the `continue`
  // that keeps the overflow heuristic from re-adding one. With a zero-size
  // box the plain non-overflow arm would remove the attribute anyway, so the
  // "never re-added" claim would be unfalsifiable (r1 minor).
  const wrappedTable = fakeEl({
    attrs: { tabindex: '0' },
    closest: fakeEl(), // answers .closest('.table-scroll')
    scrollWidth: 900,
    clientWidth: 500,
  })
  const plainTable = fakeEl({ scrollWidth: 500, clientWidth: 500 })
  const requestedSelectors: string[] = []

  const navRoot = fakeNavRoot([staleMarked])
  const doc = {
    getElementById: (id: string) => (id === 'VPContent' ? vpContent : null),
    querySelectorAll: (selector: string): FakeEl[] => {
      requestedSelectors.push(selector)
      if (selector.includes('VPNavBarMenuLink')) return [activeLink]
      if (selector === '.vp-doc table') return [overflowTable, wrappedTable, plainTable]
      if (selector === '.VPNavBar') return [navRoot]
      return []
    },
  }
  vi.stubGlobal('document', doc)

  const themeModule = (await import('../docs/.vitepress/theme/index.ts')) as any
  const mixins: any[] = []
  themeModule.default.enhanceApp({
    app: { mixin: (m: any) => void mixins.push(m) },
    router: {},
    siteData: {},
  })
  expect(mixins.length).toBe(1)
  const mounted = mixins[0].mounted
  expect(typeof mounted).toBe('function')
  return {
    vpContent,
    activeLink,
    staleMarked,
    overflowTable,
    wrappedTable,
    plainTable,
    requestedSelectors,
    mount: () => mounted(),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Theme runtime smoke — enhanceApp actually executes', () => {
  it('during SSR (no document) enhanceApp registers no mixin', async () => {
    // Node without a stubbed global document is the SSR shape the guard
    // exists for: the build-time call must not throw and must not register
    // a mounted hook that would dereference document.
    expect(typeof document).toBe('undefined')
    const themeModule = (await import('../docs/.vitepress/theme/index.ts')) as any
    const mixins: any[] = []
    themeModule.default.enhanceApp({
      app: { mixin: (m: any) => void mixins.push(m) },
      router: {},
      siteData: {},
    })
    expect(mixins).toEqual([])
  })

  it('mounted() produces every accessibility effect in the shipped DOM order', async () => {
    const h = await mountTheme()
    h.mount()

    // phlix-docs-059: skip-link target focusable.
    expect(h.vpContent.getAttribute('tabindex')).toBe('-1')
    // phlix-docs-060: active link gains aria-current; the stale mark inside
    // the nav root (no longer active) loses it.
    expect(h.activeLink.getAttribute('aria-current')).toBe('page')
    expect(h.staleMarked.hasAttribute('aria-current')).toBe(false)
    // phlix-docs-090: overflowing table becomes focusable; a table that does
    // not overflow keeps no tabindex; a .table-scroll-wrapped table is
    // stripped and skipped by the overflow heuristic (phlix-docs-065
    // backstop — one tab stop per region, on the wrapper, never the table).
    expect(h.overflowTable.getAttribute('tabindex')).toBe('0')
    expect(h.plainTable.hasAttribute('tabindex')).toBe(false)
    expect(h.wrappedTable.hasAttribute('tabindex')).toBe(false)
    // The passes really interrogated the document, in the shipped order:
    // getElementById('VPContent') first, then the nav selectors, then tables.
    expect(h.requestedSelectors[0]).toContain('VPNavBarMenuLink')
    expect(h.requestedSelectors).toContain('.VPNavBar')
    expect(h.requestedSelectors).toContain('.vp-doc table')
  })

  it('mounted() is idempotent — a second pass changes nothing', async () => {
    const h = await mountTheme()
    h.mount()
    const firstPass = {
      content: h.vpContent.getAttribute('tabindex'),
      active: h.activeLink.getAttribute('aria-current'),
      overflow: h.overflowTable.getAttribute('tabindex'),
    }
    h.mount()
    expect(h.vpContent.getAttribute('tabindex')).toBe(firstPass.content)
    expect(h.activeLink.getAttribute('aria-current')).toBe(firstPass.active)
    expect(h.overflowTable.getAttribute('tabindex')).toBe(firstPass.overflow)
    expect(h.wrappedTable.hasAttribute('tabindex')).toBe(false)
  })
})
