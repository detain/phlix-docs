#!/usr/bin/env node
//
// Heading-anchor link gate for the VitePress docs site.
//
// WHY THIS EXISTS
// ---------------
// `docs/.vitepress/config.ts` sets `ignoreDeadLinks: false`, which makes
// VitePress fail the build on a dead internal *page path*. Measured 2026-08-03
// (S192), four mutations, each built and each restored by file copy + md5sum:
//
//   [dead page]        /reference/s192-no-such-page                     -> exit 1
//   [cross-page anchor] /reference/api#s192-no-such-anchor              -> exit 0
//   [same-page anchor]  #s192-no-such-anchor                            -> exit 0
//   [dead page+anchor] /reference/s192-no-such-page#s192-no-such-anchor -> exit 1
//
// The fourth case rules out the competing explanation that a `#` suppresses
// checking of the whole link: the page half of `page#anchor` IS validated (and
// the fragment is stripped from VitePress's own report); the fragment half is
// never validated in either form. This script closes that half.
//
// HOW IT WORKS
// ------------
// It runs AFTER `vitepress build` and reads the emitted HTML, not the markdown
// source. That is deliberate: the emitted `id=` attributes are the actual anchor
// targets the browser will resolve, so the check never has to re-implement
// VitePress's slugify rules and cannot drift from them. Two of those rules are
// genuinely surprising and each produced real broken links in this repo:
//
//   `## 1. Overview`                 -> id="_1-overview"        (NOT "1-overview")
//   `## Fixing a single item's match` -> id="fixing-a-single-item-s-match"
//                                                     (the apostrophe becomes `-`)
//
// Scanning rendered HTML also makes the link side strictly broader than the rule
// it enforces: it sees every `<a href>` that actually ships, including links
// emitted by theme components, not only the ones a markdown regex would find.
//
// Since S-docs-16 that breadth pays the other way too: on-site links WITHOUT a
// fragment (nav/sidebar entries and other theme-emitted path links) are resolved
// against the dist page map. VitePress's dead-link check validates page paths
// found in markdown, but config-emitted nav/sidebar hrefs are not markdown links
// a reader can rely on it to catch here — a typo'd sidebar entry used to ship
// green. Same build output, same page map, no new information sources.
//
// Since S-docs-016 (docs-016 c) the walk covers media too: `<img src>` and
// `<source src>` ship to the reader exactly like `<a href>` does, but carried
// no fragment and no `<a>`, so a dead image reference passed every existing
// check (plant-proven). They join the path-target resolution below.
//
// FAILING LOUD
// ------------
// A checker that finds nothing because it scanned nothing is worse than no
// checker. If the dist tree is missing, or has no HTML, or yields no
// fragment-bearing links at all, or falls below the corpus floor described
// next, this exits non-zero saying the gate could not run rather than
// reporting success.
//
// BUILD-CORPUS FLOOR (S-docs-55)
// ------------------------------
// Every verdict above is vacuously true on a stub corpus: a build that
// emitted two placeholder pages has no dead links and would ship a clean
// scan of almost nothing. So the gate also requires the build output to look
// like the real site. By default it fails unless at least DEFAULT_MIN_PAGES
// HTML pages are present. Reference figures, measured 2026-12-03 against this
// repository: 169 tracked .md sources under docs/, and 170 emitted .html from
// a full clean build (169 content pages plus VitePress's generated
// 404.html). A floor of 150 leaves headroom for page merges and trips when
// the corpus has collapsed or changed shape — the failure prose counts in
// comments used to rot before anyone noticed (phlix-docs-089), so the floor,
// not the narrative, is the load-bearing number. Synthetic fixtures (see
// tests/anchor-gate.test.ts) pass --min-pages to stay meaningful at their
// size, which is why this is a flag and not a bare constant.
//
// Usage:
//   node scripts/check-anchor-links.mjs
//   node scripts/check-anchor-links.mjs --dist=<dir> --base=</prefix/> --min-pages=<n>
//
// The flags exist so the gate's own behaviour can be tested against a
// synthetic fixture tree (see tests/anchor-gate.test.ts); fixtures set
// --min-pages because they are two pages, not the site. Without --base the
// base is read from docs/.vitepress/config.ts, so it can never disagree with
// the site's real base. Without --min-pages the floor is DEFAULT_MIN_PAGES.

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIST = join(REPO_ROOT, 'docs', '.vitepress', 'dist');
const SRC_DIR = join(REPO_ROOT, 'docs');

/** Corpus floor (S-docs-55): fewer HTML pages than this means the build
 *  collapsed or changed shape, and a "0 dead links" verdict over a stub
 *  corpus is exactly the false green this gate exists to prevent. Sized from
 *  the real build (170 emitted .html as of 2026-12-03) with headroom for
 *  legitimate page merges; override with --min-pages, fixtures set it low. */
const DEFAULT_MIN_PAGES = 150;

/** An `id` attribute sitting inside a real element tag. Escaped code samples
 *  render `<` as `&lt;`, so `id="…"` shown in a fenced example is not counted
 *  as a live anchor target. */
const ID_IN_TAG = /<[a-zA-Z][^>]*?\sid="([^"]+)"/g;
const A_HREF = /<a\b[^>]*?\shref="([^"]*)"/g;
// S-docs-016 (c): media sources. Same escaped-sample logic as A_HREF — a
// `&lt;img src=…&gt;` shown in a code sample is not a live reference.
const IMG_SRC = /<img\b[^>]*?\ssrc="([^"]*)"/g;
const SOURCE_SRC = /<source\b[^>]*?\ssrc="([^"]*)"/g;

/** Schemes and protocol-relative URLs we do not own. */
const OFF_SITE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = /^--([a-z-]+)=(.*)$/.exec(a);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function readBaseFromConfig() {
  const cfgPath = join(REPO_ROOT, 'docs', '.vitepress', 'config.ts');
  const mod = await import(pathToFileURL(cfgPath).href);
  const cfg = mod.default ?? mod;
  const base = cfg?.base ?? '/';
  if (typeof base !== 'string' || !base.startsWith('/') || !base.endsWith('/')) {
    throw new Error(
      `docs/.vitepress/config.ts exported base=${JSON.stringify(base)}; ` +
        'expected a string like "/" or "/prefix/"'
    );
  }
  return base;
}

function walkHtml(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walkHtml(p, out);
    else if (p.endsWith('.html')) out.push(p);
  }
  return out;
}

/** dist/reference/api.html -> docs/reference/api.md (best effort, for the
 *  error message only; a miss degrades the report, never the verdict). */
function guessSource(distFile, distRoot) {
  const rel = relative(distRoot, distFile);
  const asMd = join(SRC_DIR, rel.replace(/\.html$/, '.md'));
  if (existsSync(asMd)) return asMd;
  const asIndex = join(SRC_DIR, rel.replace(/index\.html$/, 'index.md'));
  if (existsSync(asIndex)) return asIndex;
  return null;
}

/** Locate the line in the markdown source that carries `needle` (a `#fragment`
 *  for anchor links, the bare href for path-only links; report help only). */
function findSourceLine(srcFile, needle) {
  if (!srcFile) return null;
  const lines = readFileSync(srcFile, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(needle)) return i + 1;
  }
  return null;
}

/** Resolve an on-site href to the dist HTML file it targets. Handles hrefs with
 *  a fragment and path-only hrefs (no `#` at all, the S-docs-16 class).
 *  `allowAssetFile` widens a path-only link's target to any real file in the
 *  build output (a docs/public asset such as an OpenAPI .yaml); fragment links
 *  keep page-only resolution, since only pages carry the `id`s they check. */
function resolveTarget(href, fromFile, distRoot, base, pages, allowAssetFile = false) {
  const hash = href.indexOf('#');
  let path = hash >= 0 ? href.slice(0, hash) : href;
  const q = path.indexOf('?');
  if (q >= 0) path = path.slice(0, q);
  if (path === '') return fromFile;

  let file;
  if (path.startsWith('/')) {
    let rel = path;
    if (base !== '/') {
      if (!rel.startsWith(base)) return null; // root-absolute but outside our base
      rel = rel.slice(base.length);
    } else {
      rel = rel.slice(1);
    }
    file = resolve(distRoot, rel);
  } else {
    file = resolve(dirname(fromFile), path);
  }

  if (pages.has(file)) return file;
  for (const candidate of [file + '.html', join(file, 'index.html')]) {
    if (pages.has(candidate)) return candidate;
  }
  // Path-only escape hatch: a real file inside dist (e.g. a copied public asset).
  // Contained to distRoot on purpose — a relative href must not be able to make
  // the gate stat files outside the build output.
  if (allowAssetFile && file.startsWith(distRoot + '/') && existsSync(file) && statSync(file).isFile()) {
    return file;
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distRoot = args.dist ? resolve(args.dist) : DEFAULT_DIST;
  const base = args.base ?? (await readBaseFromConfig());

  // Fail fast on a malformed floor: a typo'd --min-pages that silently
  // disabled the floor would be the exact hole the floor exists to close.
  const rawMinPages = args['min-pages'] ?? String(DEFAULT_MIN_PAGES);
  if (!/^\d+$/.test(rawMinPages)) {
    console.error(
      `[anchor-gate] cannot run: --min-pages=${JSON.stringify(rawMinPages)} ` +
        'is not a non-negative integer.'
    );
    return 1;
  }
  const minPages = Number(rawMinPages);

  if (!existsSync(distRoot)) {
    console.error(
      `[anchor-gate] cannot run: no build output at ${distRoot}. ` +
        'Run `vitepress build docs` first.'
    );
    return 1;
  }

  const htmlFiles = walkHtml(distRoot);
  if (htmlFiles.length === 0) {
    console.error(`[anchor-gate] cannot run: no .html files under ${distRoot}.`);
    return 1;
  }

  // S-docs-55 build-corpus floor: checked before any link verdict so a stub
  // build fails with the true diagnosis (collapsed corpus) instead of a
  // vacuous clean scan or an unrelated scanner-broken message.
  if (htmlFiles.length < minPages) {
    console.error(
      `[anchor-gate] cannot run: build-corpus floor tripped — ` +
        `${htmlFiles.length} HTML page(s) under ${distRoot}, below the ` +
        `--min-pages floor of ${minPages}. A corpus that small is a build that ` +
        'collapsed or changed shape, not docs that are clean; the gate refuses ' +
        'to certify it. Re-run with an explicit --min-pages if this corpus is ' +
        'intended (synthetic fixtures do).'
    );
    return 1;
  }

  /** dist file -> Set of live anchor targets on that page. */
  const pages = new Map();
  /** deduped by from+href, because nav/sidebar/outline links repeat per page. */
  const candidates = new Map();
  /** S-docs-16: on-site hrefs with no fragment, deduped the same way. */
  const pathCandidates = new Map();

  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    const ids = new Set();
    for (const m of html.matchAll(ID_IN_TAG)) ids.add(m[1]);
    pages.set(file, ids);
  }

  let offSite = 0;
  let noFragment = 0;
  let bareHash = 0;
  let mediaSrc = 0;

  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(A_HREF)) {
      const href = m[1];
      if (OFF_SITE.test(href)) { offSite++; continue; }
      const hash = href.indexOf('#');
      if (hash >= 0 && hash === href.length - 1) { bareHash++; continue; } // href="#" or "page#"
      // Key on a JSON-encoded pair, not `file + separator + href`. JSON escaping
      // makes the encoding injective, so two distinct (file, href) pairs can never
      // collapse into one key no matter what characters a path or an href contains.
      // Do not "simplify" this back to string concatenation: a colliding key would
      // silently drop a link from the check, which is the one failure this gate
      // must never have.
      if (hash < 0) {
        noFragment++;
        pathCandidates.set(JSON.stringify([file, href]), { file, href });
        continue;
      }
      candidates.set(JSON.stringify([file, href]), { file, href, fragment: href.slice(hash + 1) });
    }
    // S-docs-016 (c): media srcs carry no fragment, so they are path targets
    // resolved with the same asset escape hatch — docs/public rasters live in
    // dist but are not HTML pages. Off-site schemes (http(s):, //, data:) are
    // not ours to check, same rule as for <a href>.
    for (const re of [IMG_SRC, SOURCE_SRC]) {
      for (const m of html.matchAll(re)) {
        if (OFF_SITE.test(m[1])) { offSite++; continue; }
        mediaSrc++;
        pathCandidates.set(JSON.stringify([file, m[1]]), { file, href: m[1] });
      }
    }
  }

  if (candidates.size === 0) {
    console.error(
      `[anchor-gate] cannot run: scanned ${htmlFiles.length} page(s) and found no ` +
        'on-site link with a #fragment. The scanner is broken, not the docs.'
    );
    return 1;
  }

  const failures = [];
  let checked = 0;

  for (const { file, href, fragment } of candidates.values()) {
    const target = resolveTarget(href, file, distRoot, base, pages);
    if (target === null) {
      // VitePress's own ignoreDeadLinks:false already fails the build on a dead
      // page path, so reaching here means this resolver disagrees with it.
      // That is a defect to surface, not to skip.
      failures.push({ file, href, fragment, reason: 'target page not found in build output' });
      continue;
    }
    checked++;
    const ids = pages.get(target);
    let decoded = fragment;
    try { decoded = decodeURIComponent(fragment); } catch { /* keep raw */ }
    if (ids.has(fragment) || ids.has(decoded)) continue;
    failures.push({
      file,
      href,
      fragment,
      reason: `no element with id="${decoded}" on ${relative(distRoot, target)}`
    });
  }

  // S-docs-16: on-site links with no fragment. A dead one here is a nav/sidebar
  // or theme-emitted path that resolves to nothing in the build output — the
  // class markdown-side link checking was never measured to cover, so this gate
  // is the only thing standing between a typo'd config link and a shipped 404.
  // Path-only links may also target published static assets (docs/public/*.yaml
  // etc.) which exist in dist but are not HTML pages, so allow any real file.
  for (const { file, href } of pathCandidates.values()) {
    const target = resolveTarget(href, file, distRoot, base, pages, true);
    if (target !== null) continue;
    failures.push({ file, href, fragment: null, reason: 'target page not found in build output' });
  }

  console.log(
    `[anchor-gate] ${htmlFiles.length} page(s) (--min-pages=${minPages} floor met), ` +
      `${candidates.size} unique #fragment link(s) ` +
      `checked (${offSite} off-site, ${noFragment} without a fragment checked as path targets, ` +
      `${mediaSrc} img/source src(s) checked as path targets, ` +
      `${bareHash} bare "#" skipped).`
  );

  const anchorFailures = failures.reduce((n, f) => n + (f.fragment === null ? 0 : 1), 0);
  const pathFailures = failures.length - anchorFailures;

  if (failures.length === 0) {
    console.log('[anchor-gate] 0 dead anchor(s) found, 0 dead path(s) found.');
    return 0;
  }

  failures.sort((a, b) => (a.file + a.href).localeCompare(b.file + b.href));
  for (const f of failures) {
    const src = guessSource(f.file, distRoot);
    const line = findSourceLine(src, f.fragment === null ? f.href : '#' + f.fragment);
    const where = src
      ? `${relative(REPO_ROOT, src)}${line ? ':' + line : ''}`
      : `${relative(distRoot, f.file)} (built page)`;
    const kind = f.fragment === null ? 'Dead path' : 'Dead anchor';
    console.error(`(!) ${kind} ${f.href} in ${where} — ${f.reason}`);
  }
  console.error(
    `[anchor-gate] ${anchorFailures} dead anchor(s) found, ${pathFailures} dead path(s) found.`
  );
  console.error(
    'Anchor ids come from the emitted HTML. Check the target page\'s real ids: ' +
      `grep -oE '<h[1-6] id="[^"]+"' docs/.vitepress/dist/<page>.html`
  );
  return 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error('[anchor-gate] crashed:', err?.stack ?? err);
    process.exit(1);
  }
);
