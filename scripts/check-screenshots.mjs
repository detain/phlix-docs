#!/usr/bin/env node
//
// Screenshot-roster gate for the phlix-docs build.
//
// WHY THIS EXISTS
// ---------------
// The docs corpus owes real screenshots (see scripts/screenshots.manifest.mjs
// for the roster and the owner no-capture ruling that shapes this design).
// The gate makes the debt VISIBLE and the repo's capture bookkeeping TRUE
// without ever requiring the assets to exist:
//
//   - PASSES (exit 0) while roster assets are absent, printing each pending
//     capture — that is the owner-ratified graceful state, and a no-capture
//     CI box must stay green on it.
//   - FAILS LOUD (exit 1) on real defects only: a malformed roster, a page
//     marker that vanished while its asset is still missing (silently
//     surrendering the debt), an asset that landed but was never embedded,
//     an embed whose file was deleted (dead asset — exactly what
//     ignoreDeadLinks:false guards against for links), a committed file that
//     is not a valid-sized PNG, a marker with no roster entry, or an
//     og:image literal outside the two known states.
//
// Usage:
//   node scripts/check-screenshots.mjs
//   node scripts/check-screenshots.mjs --list
//   node scripts/check-screenshots.mjs --root=<dir> --manifest=<path> --base=</p/>
//
// The flags exist so the gate's verdicts can be tested against a synthetic
// fixture tree (see tests/screenshot-roster.test.ts). Without --manifest the
// roster is read from <root>/scripts/screenshots.manifest.mjs; without --base
// the site base is parsed from the fixture's or the repo's config.ts, so embed
// href checking can never disagree with the published base.

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  RosterError,
  loadRoster,
  pngHeaderSize,
  markerRegex,
  embedText,
  readSiteBase,
} from './screenshots-lib.mjs';

/** Directories under docs/ excluded from the marker census — same skip set
 *  the page-meta guard uses (old is the archive, public holds assets). */
const SKIP_DIRS = new Set(['old', 'public', '.vitepress', 'node_modules']);

function parseFlags(argv) {
  const flags = {};
  for (const arg of argv) {
    if (arg === '--list') flags.list = true;
    else if (arg.startsWith('--root=')) flags.root = arg.slice(7);
    else if (arg.startsWith('--manifest=')) flags.manifest = arg.slice(11);
    else if (arg.startsWith('--base=')) flags.base = arg.slice(7);
    else fail(`cannot run: unknown flag ${arg}`);
  }
  if (flags.base !== undefined && flags.base !== '/' && !/^\/.*\/$/.test(flags.base)) {
    fail(`cannot run: --base must look like / or /prefix/, got "${flags.base}"`);
  }
  return flags;
}

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

function walkMarkdown(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkMarkdown(join(dir, entry.name), out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const root = flags.root ?? new URL('..', import.meta.url).pathname.replace(/\/$/, '');
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    fail(`cannot run: --root "${root}" is not a directory`);
  }
  const manifestPath = flags.manifest ?? join(root, 'scripts/screenshots.manifest.mjs');
  if (!existsSync(manifestPath)) fail(`cannot run: roster not found at ${manifestPath}`);

  // A malformed roster is a real defect: fail loud, never degrade to "pending".
  let roster;
  try {
    roster = await loadRoster(root, manifestPath);
  } catch (err) {
    if (err instanceof RosterError || err instanceof SyntaxError) {
      fail(`malformed roster: ${err.message}`);
    }
    throw err;
  }

  const base = flags.base ?? readSiteBase(root);

  if (flags.list) {
    console.log(`screenshot capture roster (${roster.length} entries), site base ${base}`);
    for (const e of roster) {
      const state = e.kind === 'og-image' ? 'og:image meta' : e.page;
      console.log(`  ${e.id.padEnd(22)} ${e.file}  ${e.width}x${e.height}  ${state}`);
    }
    process.exit(0);
  }

  const problems = [];
  const pending = [];
  const filled = [];

  for (const entry of roster) {
    const assetPath = join(root, entry.file);
    const assetPresent = existsSync(assetPath);
    if (assetPresent) verifyPngSize(entry, assetPath, problems);

    if (entry.kind === 'og-image') {
      checkOg(entry, assetPresent, root, problems, pending, filled);
      continue;
    }
    checkPage(entry, assetPresent, root, base, problems, pending, filled);
  }

  censusOrphanMarkers(root, roster, problems);

  if (problems.length > 0) {
    for (const problem of problems) console.error(`FAIL ${problem}`);
    console.error(`screenshots gate: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(
    `screenshots gate: PASS — ${filled.length} filled, ${pending.length} pending ` +
      `(owner no-capture ruling: pending is the expected green state)`
  );
  for (const line of pending) console.log(`  pending ${line}`);
  if (pending.length > 0) {
    console.log(
      '  complete on a capture-ready host: see docs/dev/contributing.md (Screenshot captures)'
    );
  }
  process.exit(0);
}

function verifyPngSize(entry, assetPath, problems) {
  const head = readFileSync(assetPath).subarray(0, 24);
  const size = pngHeaderSize(head);
  if (size === null) {
    problems.push(`${entry.id}: ${entry.file} is not a valid PNG header`);
    return;
  }
  if (size.width !== entry.width || size.height !== entry.height) {
    problems.push(
      `${entry.id}: ${entry.file} is ${size.width}x${size.height}, roster demands ${entry.width}x${entry.height}`
    );
  }
}

function checkPage(entry, assetPresent, root, base, problems, pending, filled) {
  const pagePath = join(root, entry.page);
  if (!existsSync(pagePath)) {
    problems.push(`${entry.id}: roster page ${entry.page} does not exist`);
    return;
  }
  const text = readFileSync(pagePath, 'utf-8');
  const markerCount = (text.match(markerRegex(entry.id)) ?? []).length;
  const embedPresent = text.includes(embedText(entry, base));

  if (assetPresent) {
    if (markerCount > 0) {
      problems.push(
        `${entry.id}: asset committed but ${entry.page} still holds its marker — run npm run docs:capture`
      );
      return;
    }
    if (!embedPresent) {
      problems.push(`${entry.id}: asset committed but ${entry.page} has no embed — roster/fill drift`);
      return;
    }
    filled.push(entry.id);
    return;
  }
  // Asset absent — the pending state is lawful ONLY with its marker kept.
  if (embedPresent) {
    problems.push(`${entry.id}: ${entry.page} embeds ${entry.file} but the file is absent (dead asset)`);
    return;
  }
  if (markerCount === 0) {
    problems.push(
      `${entry.id}: asset absent AND marker absent on ${entry.page} — pending debt was silently surrendered`
    );
    return;
  }
  if (markerCount > 1) {
    problems.push(`${entry.id}: ${markerCount} markers on ${entry.page} (expected 1)`);
    return;
  }
  pending.push(`${entry.id} → ${entry.file} (${entry.width}x${entry.height}) — ${entry.surface}`);
}

function checkOg(entry, assetPresent, root, problems, pending, filled) {
  const config = readFileSync(join(root, 'docs/.vitepress/config.ts'), 'utf-8');
  const m = /property: 'og:image', content: SITE_HOSTNAME \+ '([^']*)'/.exec(config);
  if (!m) {
    problems.push('og-hero: no parsable og:image literal in docs/.vitepress/config.ts');
    return;
  }
  const literal = m[1];
  const target = `images/${entry.file.slice('docs/public/images/'.length)}`;
  if (literal === entry.fallback) {
    if (assetPresent) {
      problems.push(
        'og-hero: capture committed but og:image still points at the fallback — run npm run docs:capture'
      );
      return;
    }
    pending.push(`${entry.id} → ${entry.file} (${entry.width}x${entry.height}) — ${entry.surface}`);
    return;
  }
  if (literal === target) {
    if (!assetPresent) {
      problems.push(`og-hero: og:image points at ${entry.file} but the file is absent (dead asset)`);
      return;
    }
    filled.push(entry.id);
    return;
  }
  problems.push(`og-hero: og:image literal "${literal}" is neither the roster fallback nor the capture`);
}

/** Any phlix-capture marker in the docs corpus must have a roster entry on
 *  its own page — future pages join by extending the roster, never quietly. */
function censusOrphanMarkers(root, roster, problems) {
  const byPage = new Map(roster.filter((e) => e.kind === 'page').map((e) => [e.page, e]));
  const knownIds = new Map(roster.map((e) => [e.id, e]));
  const docsDir = join(root, 'docs');
  if (!existsSync(docsDir)) {
    problems.push('cannot run: docs/ directory missing under root');
    return;
  }
  for (const mdPath of walkMarkdown(docsDir, [])) {
    const relative = mdPath.slice(root.length + 1);
    const text = readFileSync(mdPath, 'utf-8');
    for (const hit of text.matchAll(/phlix-capture:([a-z0-9][a-z0-9-]*)/g)) {
      const entry = knownIds.get(hit[1]);
      if (entry === undefined) {
        problems.push(`${relative}: marker "${hit[1]}" has no roster entry`);
      } else if (entry.kind !== 'page' || byPage.get(relative)?.id !== entry.id) {
        problems.push(`${relative}: marker "${hit[1]}" sits on a page other than its roster page`);
      }
    }
  }
}

await main();
