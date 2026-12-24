/**
 * Code-fence language tripwire (phlix-docs-064, leg "code-fence language
 * conventions (sh/ts) unpoliced").
 *
 * The site convention, ratified by the completed conversion recorded in
 * CHANGELOG.md (phlix-docs-076/-079/-080): shell blocks are tagged ```bash
 * and TypeScript ```typescript — the short aliases ```sh / ```ts (and the
 * other Shiki aliases ```shell, ```console, ```js, ```jsx, ```tsx, ```yml)
 * are banned on tracked pages. The conversion drove the tracked census of
 * sh/ts to zero; nothing enforced that zero, so a single new ```sh slid back
 * in unnoticed. This file is the permanent tripwire: any fence line opening
 * with a banned alias reddens `npm test` naming the file and line.
 *
 * The walk skips docs/old/ (srcExclude'd scratch, which still carries ts/js
 * fences by design) and docs/public/ + docs/.vitepress/, the same sets the
 * other doc censuses use.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const docsRoot = join(__dirname, '../docs')
const SKIP_DIRS = new Set(['old', 'public', '.vitepress'])

/** Banned Shiki aliases and their canonical names, per the ratified rule. */
const BANNED: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  console: 'bash',
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  yml: 'yaml',
}

/** Fence-open lines of one file: [lineNumber, language] pairs. */
function fenceLanguages(content: string): Array<[number, string]> {
  const out: Array<[number, string]> = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^```([A-Za-z0-9_+-]+)\s*$/)
    if (m) out.push([i + 1, m[1]])
  }
  return out
}

function markdownFiles(dir: string, prefix = ''): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...markdownFiles(join(dir, entry.name), rel))
    } else if (entry.name.endsWith('.md')) {
      out.push(rel)
    }
  }
  return out
}

describe('Code-fence language convention (sh/ts ban)', () => {
  it('no tracked page opens a fence with a banned alias', () => {
    const offenders: string[] = []
    let canonicalBash = 0
    let canonicalTs = 0
    for (const file of markdownFiles(docsRoot)) {
      for (const [line, lang] of fenceLanguages(readFileSync(join(docsRoot, file), 'utf-8'))) {
        if (BANNED[lang]) offenders.push(`docs/${file}:${line} \`\`\`${lang} → use \`\`\`${BANNED[lang]}`)
        if (lang === 'bash') canonicalBash++
        if (lang === 'typescript') canonicalTs++
      }
    }
    // Non-vacuity: the convention being policed must actually be in use, so a
    // walk that silently finds no files cannot pass this test by emptiness.
    expect(canonicalBash).toBeGreaterThan(100)
    expect(canonicalTs).toBeGreaterThan(10)
    expect(offenders).toEqual([])
  })
})
