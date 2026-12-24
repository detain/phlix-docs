/**
 * VitePress theme entry point.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { h } from 'vue'
import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import './style.css'

/**
 * Accessibility enhancements applied to the rendered DOM (phlix-docs-059,
 * -060, -065, -090). The default theme expresses these states only as classes or
 * brand colour, which Safari/VoiceOver users and keyboard users cannot use:
 *
 * - the skip link targets #VPContent, a plain non-focusable div (WCAG 2.4.1);
 * - current-page nav state is color-only, with no aria-current anywhere in
 *   the shipped bundle (WCAG 4.1.2 / 1.4.1);
 * - .vp-doc tables are display:block with overflow-x:auto, so horizontally
 *   scrolled columns are unreachable from the keyboard (WCAG 2.1.1).
 *
 * Every pass below is idempotent — attributes are written only when they
 * would change and stale ones are cleared — so re-running the whole set
 * after any mount or route change is safe.
 */

/**
 * Links the default theme marks as the current page: desktop nav-bar links
 * and dropdown menu links carry .active on the anchor itself; sidebar links
 * carry it through the .is-active ancestor. In-page outline links are
 * deliberately excluded — they track section position, not page identity.
 */
const CURRENT_PAGE_LINK_SELECTOR = [
  'a.VPNavBarMenuLink.active',
  '.VPMenuLink a.active',
  '.VPSidebarItem.is-active > .item > .link',
].join(', ')

/** Containers whose aria-current state the enhancement owns. */
const NAVIGATION_ROOT_SELECTORS = ['.VPNavBar', '.VPNavScreen', '.VPSidebar']

/**
 * phlix-docs-059: make the skip-link target focusable. tabindex="-1" keeps
 * #VPContent out of the tab sequence while letting focus land on it, and it
 * stays put across route changes (the div itself is never re-created).
 */
function makeSkipTargetFocusable(): void {
  const content = document.getElementById('VPContent')
  if (content && content.getAttribute('tabindex') !== '-1') {
    content.setAttribute('tabindex', '-1')
  }
}

/**
 * phlix-docs-060: mirror the theme's .active/.is-active classes with
 * aria-current="page" (announced) plus the CSS cue in style.css (visible).
 * Stale aria-current values inside navigation are cleared first, so links
 * that lost their active state on route change stop announcing themselves.
 */
function announceCurrentPageLinks(): void {
  const activeLinks = new Set<Element>(
    Array.from(document.querySelectorAll(CURRENT_PAGE_LINK_SELECTOR))
  )

  for (const rootSelector of NAVIGATION_ROOT_SELECTORS) {
    for (const root of document.querySelectorAll(rootSelector)) {
      for (const marked of root.querySelectorAll('[aria-current="page"]')) {
        if (!activeLinks.has(marked)) {
          marked.removeAttribute('aria-current')
        }
      }
    }
  }

  for (const link of activeLinks) {
    if (link.getAttribute('aria-current') !== 'page') {
      link.setAttribute('aria-current', 'page')
    }
  }
}

/**
 * phlix-docs-090: any .vp-doc table whose content overflows its rendered box
 * becomes focusable (tabindex="0") so the keyboard can scroll it; the
 * :focus-visible ring lives in style.css. Tables that stop overflowing (for
 * example after a window resize to a wider viewport) lose the tabindex.
 * phlix-docs-065: a table wrapped in a static .table-scroll region is not the
 * scroll box — its wrapper is, and the wrapper already carries
 * role="region" + aria-label + tabindex="0" from the markdown source, so this
 * pass must neither add a second stop nor leave a stale one. The authoritative
 * fix is at render time (the table_open rule in docs/.vitepress/config.ts
 * never emits tabindex on a wrapped table); a runtime strip alone was proven
 * inert, because the content subtree is re-created after the mounted hook has
 * run, so the attribute survives on the node in the final DOM. The branch
 * below stays as the backstop that both clears any such attribute and — via
 * `continue` — keeps the overflow heuristic from re-adding one.
 */
function makeScrollableTablesFocusable(): void {
  for (const table of document.querySelectorAll('.vp-doc table')) {
    if (table.closest('.table-scroll')) {
      if (table.hasAttribute('tabindex')) {
        table.removeAttribute('tabindex')
      }
      continue
    }
    const overflowing = table.scrollWidth > table.clientWidth
    if (overflowing && table.getAttribute('tabindex') !== '0') {
      table.setAttribute('tabindex', '0')
    } else if (!overflowing && table.hasAttribute('tabindex')) {
      table.removeAttribute('tabindex')
    }
  }
}

function enhanceAccessibility(): void {
  makeSkipTargetFocusable()
  announceCurrentPageLinks()
  makeScrollableTablesFocusable()
}

export default {
  extends: DefaultTheme,
  Layout: h(DefaultTheme.Layout),
  enhanceApp({ app, router, siteData }) {
    // enhanceApp also runs during build-time SSR, where there is no DOM.
    if (typeof document === 'undefined') {
      return
    }

    // A global mixin's mounted hook fires after the first hydration/mount and
    // again whenever navigation re-mounts a content subtree; the passes are
    // idempotent, so running them on every mount (instead of tracking routes)
    // is the smallest correct hook point.
    app.mixin({
      mounted() {
        enhanceAccessibility()
      },
    })
  }
} satisfies Theme
