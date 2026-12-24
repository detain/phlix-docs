/**
 * Executable test over the markdown renderer that produces the shipped table
 * HTML (phlix-docs-065, round-1 cure).
 *
 * VitePress hard-codes `md.renderer.rules.table_open` to render every table as
 * `<table tabindex="0">`. For a table authored inside a static
 * `.table-scroll` region div — which already carries
 * role="region" + aria-label + tabindex="0" in the markdown source — that
 * makes the region two consecutive tab stops scrolling the same content. The
 * runtime strip in theme/index.ts cannot be the cure: the content subtree is
 * re-created after the mount hook has run, so the SSR attribute survives on the
 * node that is actually in the final DOM. The attribute has to be absent from
 * the built markup, which is what this file checks by rendering real markdown
 * through the repo's own configured renderer.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { createMarkdownRenderer } from 'vitepress'
import type { MarkdownRenderer } from 'vitepress'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const docsDir = join(__dirname, '../docs')

let md: MarkdownRenderer

beforeAll(async () => {
  // The same options object the site builds with, so this exercises the
  // markdown.config hook in docs/.vitepress/config.ts rather than a copy.
  const configModule = (await import('../docs/.vitepress/config.ts')) as any
  md = await createMarkdownRenderer(docsDir, configModule.default.markdown, '/')
})

function render(src: string): string {
  return md.render(src)
}

describe('table_open rendering (phlix-docs-065)', () => {
  it('keeps VitePress tabindex="0" on a plain markdown table', () => {
    const html = render('| A | B |\n|---|---|\n| 1 | 2 |\n')
    expect(html).toContain('<table tabindex="0">')
  })

  it('renders a table inside a static .table-scroll region without a second tab stop', () => {
    const html = render(
      '<div class="table-scroll" role="region" aria-label="Comparison" tabindex="0">\n\n' +
      '| A | B |\n|---|---|\n| 1 | 2 |\n\n' +
      '</div>\n'
    )
    // The wrapper keeps its static focus stop; the inner table must not have one.
    expect(html).toContain('<div class="table-scroll" role="region" aria-label="Comparison" tabindex="0">')
    expect(html).toContain('<table>')
    expect(html).not.toContain('<table tabindex')
  })

  it('does not treat any old div as a scroll region', () => {
    const html = render('<div class="note">\n\n| A |\n|---|\n| 1 |\n\n</div>\n')
    expect(html).toContain('<table tabindex="0">')
  })

  it('resumes the default rendering after the region closes', () => {
    const html = render(
      '<div class="table-scroll" role="region" aria-label="First" tabindex="0">\n\n' +
      '| A |\n|---|\n| 1 |\n\n' +
      '</div>\n\n' +
      '| B |\n|---|\n| 2 |\n'
    )
    expect(html.match(/<table>/g)).toHaveLength(1)
    expect(html.match(/<table tabindex="0">/g)).toHaveLength(1)
  })

  it('strips every table of a region that holds more than one', () => {
    const html = render(
      '<div class="table-scroll" role="region" aria-label="Pair" tabindex="0">\n\n' +
      '| A |\n|---|\n| 1 |\n\n' +
      '| B |\n|---|\n| 2 |\n\n' +
      '</div>\n'
    )
    expect(html.match(/<table>/g)).toHaveLength(2)
    expect(html).not.toContain('<table tabindex')
  })

  it('looks through a nested div inside the region', () => {
    const html = render(
      '<div class="table-scroll" role="region" aria-label="Nested" tabindex="0">\n\n' +
      '<div class="inner">\n\n' +
      '| A |\n|---|\n| 1 |\n\n' +
      '</div>\n\n' +
      '</div>\n'
    )
    expect(html).toContain('<table>')
    expect(html).not.toContain('<table tabindex')
  })

  it('renders the repo comparison tables the way the pages author them', () => {
    // Real source text, so the rule cannot drift from what these pages ship.
    for (const path of [
      join(docsDir, 'libraries.md'),
      join(docsDir, 'libraries/music.md'),
      join(docsDir, 'advanced/device-sessions.md'),
      join(docsDir, 'libraries/photos.md')
    ]) {
      const html = render(readFileSync(path, 'utf-8'))
      const wrapped = /<div class="table-scroll"[^>]*>\s*<table([^>]*)>/g
      let match: RegExpExecArray | null
      let seen = 0
      while ((match = wrapped.exec(html)) !== null) {
        seen += 1
        expect(match[1]).toBe('')
      }
      expect(seen).toBeGreaterThan(0)
    }
  })
})
