/**
 * Pins for the docs CI workflow (.github/workflows/docs.yml).
 *
 * This suite answers the question a green docs build cannot: is the workflow
 * still enforcing, or has a "CI-neutering" edit landed unnoticed (phlix-docs-053)?
 * The failure modes it permanently replaces as one-off manual mutations are:
 *
 *   - dropping `npm test` (or any pinned command) from the build job
 *   - reordering the deploy job's steps, or dropping one of its publish steps
 *   - appending `|| true` to a run line so failures stop failing
 *   - swapping the real gate for `docs:build:only`, which skips the anchor check
 *   - adding `continue-on-error:` or an `if:` guard to the build job — a job
 *     that is skipped reports `skipped`, which GitHub counts as SUCCESS for a
 *     required status check, so an `if:`-guarded gate can pass by not running
 *   - removing the `typecheck` step that closes phlix-docs-052 (package.json
 *     documents `npm run typecheck`; before that fix no CI job ever ran it)
 *
 * Both jobs are asserted as exact ordered lists — the build job of run
 * commands, the deploy job of run commands plus its ordered `uses:` steps — so
 * any addition, removal, reorder or tampering reddens this file in `npm test`.
 *
 * The order in the pinned list is load-bearing, not incidental (S-docs-016 b):
 * `docs:build` runs BEFORE the suite, because the built-HTML leg of
 * tests/page-meta.test.ts fails loud when docs/.vitepress/dist is absent, and
 * `test:coverage` (which enforces the coverage floors `npm test` alone never
 * executed) runs last, after the suite it measures.
 *
 * The YAML is read with a purpose-built job slicer rather than a parser: the
 * repo carries no YAML dependency and this lane must not add one. The slicer
 * assumes the house shape of this file — two-space job keys under a zero-indent
 * `jobs:` mapping, list items indented deeper than their key. A rewrite that
 * breaks that shape makes the slicer find no build job, which fails the
 * existence assertion loudly. It can never silently pass as "no problems".
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync } from 'node:fs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..')
const workflowPath = join(repoRoot, '.github/workflows/docs.yml')
const workflow = readFileSync(workflowPath, 'utf-8')

/** Lines of the workflow starting at the `jobs:` mapping. */
const jobLines: string[] = (() => {
  const lines = workflow.split('\n')
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l))
  expect(start, 'docs.yml must keep a top-level `jobs:` mapping').toBeGreaterThan(-1)
  return lines.slice(start + 1)
})()

/**
 * Extract the text slice of one job: from its two-space key line up to (but
 * not including) the next two-space key line — i.e. the next job, or the end
 * of the file. Keys nested inside the job are indented four or more spaces
 * and never match. Returns null when the job does not exist.
 */
function jobSlice(name: string): string | null {
  const key = new RegExp(`^  ${name}:\\s*$`)
  const nextKey = /^  [A-Za-z][A-Za-z0-9_-]*:\s*$/
  let collecting = false
  const out: string[] = []
  for (const line of jobLines) {
    if (collecting && nextKey.test(line)) break
    if (collecting) {
      out.push(line)
    } else if (key.test(line)) {
      collecting = true
      out.push(line)
    }
  }
  return collecting ? out.join('\n') : null
}

/** The `- run: <command>` lines of a job slice, in file order. */
function runLinesOf(slice: string): string[] {
  return [...slice.matchAll(/^\s*-\s+run:\s*(.+)$/gm)].map((m) => m[1].trim())
}

/**
 * The action steps of a job slice, in file order, as `owner/name` — the SHA
 * pin and its tag comment are stripped, since this answers "which actions, in
 * what order", not "are the pins current" (the estate action-pin law covers
 * the pins themselves). Matches both the `- uses:` form and the `- id:` /
 * `uses:` two-line form the deploy-pages step uses.
 */
function usesStepsOf(slice: string): string[] {
  return [...slice.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)].map((m) =>
    m[1].split('@')[0]
  )
}

/** True when the slice carries a YAML key named exactly `if` (job or step level). */
function hasIfKey(slice: string): boolean {
  return /^\s*(?:-\s+)?if\s*:/m.test(slice)
}

/** True when the slice carries a `continue-on-error:` key at any level. */
function hasContinueOnErrorKey(slice: string): boolean {
  return /^\s*(?:-\s+)?continue-on-error\s*:/m.test(slice)
}

describe('docs.yml — build job runs the full gate', () => {
  it('the build job exists with its pre-merge purpose intact', () => {
    const build = jobSlice('build')
    expect(build, 'a `build:` job must exist under jobs: in docs.yml').not.toBeNull()
    expect(build as string).toContain('runs-on:')
    // The deploy commands are mirrored here so breakage is caught pre-merge.
    expect(build as string).toContain('actions/checkout@')
    expect(build as string).toContain('actions/setup-node@')
  })

  it('runs exactly the pinned command sequence, in order', () => {
    const build = jobSlice('build')
    expect(build).not.toBeNull()
    // Exact equality is the point: dropping a command, tacking `|| true` onto
    // one, or renaming it (e.g. to docs:build:only) all redden this assertion.
    expect(runLinesOf(build as string)).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm run docs:build',
      'npm test',
      'npm run test:coverage',
    ])
  })

  it('executes the typecheck script package.json documents', () => {
    // phlix-docs-052: the documented gate must be reachable by name.
    const build = jobSlice('build')
    expect(build).not.toBeNull()
    const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf-8'))
    expect(pkg.scripts.typecheck).toBeTruthy()
    expect(runLinesOf(build as string)).toContain('npm run typecheck')
  })

  it('the build job is unconditional — no if: guard, no continue-on-error', () => {
    // A skipped job counts as success for required checks, so an `if:`-guarded
    // gate is a gate that can pass by not running at all.
    const build = jobSlice('build')
    expect(build).not.toBeNull()
    expect(hasIfKey(build as string), 'build job must not grow an `if:` condition').toBe(false)
    expect(
      hasContinueOnErrorKey(build as string),
      'build job must not grow `continue-on-error`'
    ).toBe(false)
  })
})

describe('docs.yml — deploy job publishes in the pinned step order', () => {
  it('runs exactly the pinned command sequence, in order', () => {
    // The build job's order is pinned above; the deploy job's own order is
    // load-bearing for the same reason (docs.yml's step-order comment): it
    // runs `docs:build` BEFORE `npm test` so the built-HTML leg of
    // tests/page-meta.test.ts sees real output, and `npm ci` must precede
    // both. An exact ordered list is the pin — reordering or dropping a
    // command reddens `npm test` (phlix-docs-064's deploy-order leg).
    const deploy = jobSlice('deploy')
    expect(deploy, 'a `deploy:` job must exist under jobs: in docs.yml').not.toBeNull()
    expect(runLinesOf(deploy as string)).toEqual([
      'npm ci',
      'npm run docs:build',
      'npm test',
    ])
  })

  it('publishes through exactly the pinned action steps, in order', () => {
    // upload-pages-artifact must sit after the build that produces
    // docs/.vitepress/dist and before deploy-pages, which consumes the
    // artifact it uploads. Dropping either step, or swapping them, publishes
    // nothing (or the wrong thing) while still reporting green.
    const deploy = jobSlice('deploy')
    expect(deploy).not.toBeNull()
    expect(usesStepsOf(deploy as string)).toEqual([
      'actions/checkout',
      'actions/setup-node',
      'actions/upload-pages-artifact',
      'actions/deploy-pages',
    ])
  })
})

describe('docs.yml — workflow-level posture', () => {
  it('triggers on push and pull_request, so the build gate runs on every PR', () => {
    expect(/^\s*push:\s*$/m.test(workflow)).toBe(true)
    expect(/^\s*pull_request:\s*$/m.test(workflow)).toBe(true)
  })

  it('no run line anywhere surrenders through `|| true`', () => {
    expect(workflow).not.toMatch(/\|\|\s*true/)
  })

  it('the deploy job keeps its master-only guard', () => {
    // Symmetric to the build-job rule: publishing IS guarded, and silently
    // losing that guard would let PR code reach the live Pages site.
    const deploy = jobSlice('deploy')
    expect(deploy, 'a `deploy:` job must exist under jobs: in docs.yml').not.toBeNull()
    expect(hasIfKey(deploy as string), 'deploy job must carry an `if:` guard').toBe(true)
    expect(deploy as string).toContain('refs/heads/master')
  })
})
