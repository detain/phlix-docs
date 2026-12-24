/**
 * CLI-roster drift contract test (docs-030 / phlix-docs::S-docs-024).
 *
 * `docs/reference/cli.md` carries one roster table per repo —
 * phlix-server and phlix-hub — whose first column is the command name. Those
 * tables drifted from the shipped `Phlix\…\Console\Commands\*` classes twice
 * (the page sat at 20/21 server and 9/10 hub commands, missing
 * `backup:restore` and `requests:check-availability`), and nothing went red.
 *
 * This test closes that gap in `npm test`:
 *   - the page's command name-set per section must equal the set extracted
 *     from the sibling repo's command classes (when the checkout is present;
 *     docs-only CI skips that leg rather than false-failing);
 *   - the two commands this step re-derived are pinned from the page alone,
 *     so the roster stays honest even where the sibling repos are absent;
 *   - the spelled-out count in each section's intro sentence must equal the
 *     number of rows in that section's roster table.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = join(__dirname, '..')
const cliPage = join(repoRoot, 'docs', 'reference', 'cli.md')

const SERVER_HEADING = '## phlix-server commands'
const HUB_HEADING = '## phlix-hub commands'
const ROSTER_HEADER = '| Command | Arguments / options | Description |'

const serverCommandsDir = join(repoRoot, '..', 'phlix-server', 'src', 'Console', 'Commands')
const hubCommandsDir = join(repoRoot, '..', 'phlix-hub', 'src', 'Console', 'Commands')

/** The slice of `markdown` from `heading` up to the next `## ` section. */
function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(heading)
  expect(start, `cli.md is missing the "${heading}" section`).toBeGreaterThanOrEqual(0)
  const rest = markdown.slice(start + heading.length)
  const next = rest.indexOf('\n## ')
  return next === -1 ? rest : rest.slice(0, next)
}

/**
 * Command names from the roster table in `text`: the first backticked cell of
 * every data row of the table introduced by `ROSTER_HEADER`.
 */
function rosterNames(text: string): string[] {
  const headerAt = text.indexOf(ROSTER_HEADER)
  expect(headerAt, 'roster table header missing').toBeGreaterThanOrEqual(0)
  const bodyStart = text.indexOf('\n', headerAt)
  expect(bodyStart, 'roster table header unterminated').toBeGreaterThan(-1)
  const names: string[] = []
  for (const line of text.slice(bodyStart + 1).split('\n')) {
    if (!line.startsWith('|')) break // end of the table
    const match = line.match(/^\|\s*`([^`]+)`\s*\|/)
    if (match && match[1] !== 'Command') names.push(match[1])
  }
  return names
}

/** The spelled-out count in the "… N commands are available" intro sentence. */
function statedCount(text: string): number {
  const match = text.match(/([A-Za-z][A-Za-z-]*)\s+commands?\s+are\s+available/)
  expect(match, 'intro count sentence missing').not.toBeNull()
  return wordsToNumber(match![1])
}

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30,
}

/** "Twenty-one" -> 21; unknown words fail the test rather than guess. */
function wordsToNumber(word: string): number {
  let total = 0
  for (const part of word.toLowerCase().split('-')) {
    expect(part in UNITS, `cannot read command count "${word}"`).toBe(true)
    total += UNITS[part]
  }
  return total
}

/** Command names declared by the top-level `#[AsCommand(name: '…')]`
 *  attributes of the command classes in `dir`. */
function sourceCommandNames(dir: string): string[] {
  const names: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.php')) continue
    const source = readFileSync(join(dir, entry.name), 'utf8')
    const match = source.match(/name:\s*'([a-zA-Z][\w:-]*)'/)
    expect(match, `${entry.name} declares no AsCommand name`).not.toBeNull()
    names.push(match![1])
  }
  return names.sort()
}

/** Set equality with a readable two-sided diff in the failure message. */
function expectSameNames(actual: string[], expected: string[], label: string): void {
  const missing = expected.filter((n) => !actual.includes(n))
  const extra = actual.filter((n) => !expected.includes(n))
  expect(
    { missing, extra },
    `${label} drifted: ${missing.length ? `undocumented ${missing.join(', ')}; ` : ''}${extra.length ? `documented but not shipped: ${extra.join(', ')}` : ''}`,
  ).toEqual({ missing: [], extra: [] })
}

const page = readFileSync(cliPage, 'utf8')
const serverSection = section(page, SERVER_HEADING)
const hubSection = section(page, HUB_HEADING)

describe('cli.md roster vs shipped command classes (docs-030)', () => {
  it('pins backup:restore and requests:check-availability from the page alone', () => {
    // Page-only assertions: they hold even in a docs-only checkout where the
    // sibling repos (and the set-comparison legs below) are absent.
    expect(rosterNames(serverSection)).toContain('backup:restore')
    expect(rosterNames(hubSection)).toContain('requests:check-availability')
  })

  it('states a count that matches each roster table row-count', () => {
    expect(statedCount(serverSection)).toBe(rosterNames(serverSection).length)
    expect(statedCount(hubSection)).toBe(rosterNames(hubSection).length)
  })

  describe.skipIf(!existsSync(serverCommandsDir))('phlix-server', () => {
    it('lists exactly the commands the server ships', () => {
      expectSameNames(rosterNames(serverSection).sort(), sourceCommandNames(serverCommandsDir), 'phlix-server roster')
    })
  })

  describe.skipIf(!existsSync(hubCommandsDir))('phlix-hub', () => {
    it('lists exactly the commands the hub ships', () => {
      expectSameNames(rosterNames(hubSection).sort(), sourceCommandNames(hubCommandsDir), 'phlix-hub roster')
    })
  })
})
