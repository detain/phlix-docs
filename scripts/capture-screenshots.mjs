#!/usr/bin/env node
//
// Screenshot capture fill tool (run on a CAPTURE-READY host only).
//
// This is a human-facing tool, not a gate — the gate is
// scripts/check-screenshots.mjs, and CI never runs this file. On this estate's
// no-capture boxes nothing here works or needs to: the tool only operates on
// PNGs that a capture-equipped host has already produced per the roster
// (scripts/screenshots.manifest.mjs; procedure in docs/dev/contributing.md,
// "Screenshot captures").
//
// For every roster entry whose asset file now exists it:
//   - validates the PNG header + promised dimensions (fail loud on a mismatch —
//     never edits pages for an asset that will not pass the gate);
//   - swaps the page's `phlix-capture` marker for the markdown embed
//     (site base parsed from config, same single-source as the gate);
//   - for the og-image entry, flips the og:image literal in config.ts and
//     re-anchors the tests/config.test.ts pins as one deterministic unit.
// Entries still lacking their file are reported with their roster surface
// description — the manual capture instruction is the roster itself.
//
// Usage:
//   npm run docs:capture                     # fill everything fillable
//   npm run docs:capture -- --only=<id>      # one entry
//   npm run docs:capture -- --list           # show roster + per-entry state
//   npm run docs:capture -- --dry-run        # print planned edits, write none
//   npm run docs:capture -- --root=<dir>     # operate on a scratch tree
//     (--root exists so the fill path can be proven end-to-end against a
//      disposable fixture — tests/screenshot-roster.test.ts runs REAL writes
//      through it; CI never points it at the live repo)
//
// Exit codes: 0 = requested entries are consistent/filled; 1 = a real defect
// (bad PNG, roster drift, ambiguous flip anchor) or nothing fillable.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  RosterError,
  loadRoster,
  pngHeaderSize,
  PUBLIC_IMAGE_ROOT,
  readSiteHostname,
  applyPageFill,
  applyOgFill,
  applyOgTestFill,
} from './screenshots-lib.mjs';

const IMAGES_PREFIX = 'docs/public/images/';

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

function parseFlags(argv) {
  const flags = { only: null, dryRun: false, list: false, root: null };
  for (const arg of argv) {
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--list') flags.list = true;
    else if (arg.startsWith('--only=')) flags.only = arg.slice(7);
    else if (arg.startsWith('--root=')) flags.root = arg.slice(7);
    else fail(`unknown flag ${arg} (see scripts/capture-screenshots.mjs header)`);
  }
  return flags;
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const root = (flags.root ?? new URL('..', import.meta.url).pathname).replace(/\/$/, '');
  if (!existsSync(join(root, 'scripts/screenshots.manifest.mjs'))) {
    fail(`cannot run: no roster under --root "${root}"`);
  }
  let roster;
  try {
    roster = await loadRoster(root, join(root, 'scripts/screenshots.manifest.mjs'));
  } catch (err) {
    fail(`malformed roster: ${err.message}`);
  }
  if (flags.only !== null && !roster.some((e) => e.id === flags.only)) {
    fail(`--only=${flags.only} is not a roster id (ids: ${roster.map((e) => e.id).join(', ')})`);
  }

  const targets = flags.only === null ? roster : roster.filter((e) => e.id === flags.only);
  let filledCount = 0;
  let pendingCount = 0;
  const writes = [];

  for (const entry of targets) {
    const assetPath = join(root, entry.file);
    if (!existsSync(assetPath)) {
      console.log(`pending  ${entry.id}: no file at ${entry.file} yet`);
      console.log(`         capture this surface at ${entry.width}x${entry.height}: ${entry.surface}`);
      pendingCount += 1;
      continue;
    }
    const size = pngHeaderSize(readFileSync(assetPath).subarray(0, 24));
    if (size === null) fail(`${entry.id}: ${entry.file} is not a valid PNG header — fix the file, then re-run`);
    if (size.width !== entry.width || size.height !== entry.height) {
      fail(`${entry.id}: ${entry.file} is ${size.width}x${size.height}, roster demands ${entry.width}x${entry.height}`);
    }
    try {
      if (entry.kind === 'page') {
        const pagePath = join(root, entry.page);
        const before = readFileSync(pagePath, 'utf-8');
        const { text, changed } = applyPageFill(before, entry);
        if (changed) writes.push([pagePath, text]);
        console.log(`${changed ? 'filled' : 'already'} ${entry.id} → embed in ${entry.page}`);
      } else {
        const configPath = join(root, 'docs/.vitepress/config.ts');
        const testPath = join(root, 'tests/config.test.ts');
        const cfg = applyOgFill(readFileSync(configPath, 'utf-8'), entry);
        const tst = applyOgTestFill(readFileSync(testPath, 'utf-8'), entry, readSiteHostname(root));
        if (cfg.changed) writes.push([configPath, cfg.text]);
        if (tst.changed) writes.push([testPath, tst.text]);
        console.log(
          `${cfg.changed || tst.changed ? 'filled' : 'already'} ${entry.id} → og:image flipped to ${readSiteHostname(root)}${PUBLIC_IMAGE_ROOT.slice(1)}${entry.file.slice(IMAGES_PREFIX.length)} (pins re-anchored)`
        );
        console.log(
          `         reminder: update the transformHead docblock + CHANGELOG by hand on a capture commit`
        );
      }
      filledCount += 1;
    } catch (err) {
      if (err instanceof RosterError) fail(`${entry.id}: ${err.message}`);
      throw err;
    }
  }

  if (flags.list) {
    console.log(`\nroster (${roster.length} entries):`);
    for (const e of roster) {
      const state = existsSync(join(root, e.file)) ? 'asset present' : 'asset absent';
      console.log(`  ${e.id.padEnd(22)} ${state.padEnd(14)} ${e.file} (${e.width}x${e.height})`);
    }
    // --list is a read-only view: it never edits and never fails "nothing
    // fillable", whatever the assets' state.
    process.exit(0);
  }

  if (flags.dryRun) {
    console.log(`dry-run: ${writes.length} file edit(s) planned, none written`);
    process.exit(0);
  }
  for (const [path, text] of writes) writeFileSync(path, text);

  console.log(`\ndocs:capture: ${filledCount} filled, ${pendingCount} still pending`);
  if (filledCount === 0) {
    fail('nothing was fillable — place captured PNGs per the roster first (npm run docs:capture -- --list)');
  }
  console.log('next: npm run check:screenshots && npm run docs:build && npm test, then commit (+ CHANGELOG)');
  process.exit(0);
}

await main();
