/**
 * Shared machinery for the screenshot capture roster (see
 * scripts/screenshots.manifest.mjs for WHY the roster exists).
 *
 * Both the gate (check-screenshots.mjs) and the fill tool
 * (capture-screenshots.mjs) parse and transform through these functions, so
 * their ideas of "valid roster", "pending", "filled" can never disagree.
 *
 * Boundary discipline: loadRoster() turns the raw manifest module into a
 * validated, trusted roster (or throws RosterError naming the exact defect);
 * everything downstream works on parsed entries and never re-checks shape.
 * Text transforms (applyPageFill / applyOgFill / applyOgTestFill) are pure:
 * they take text in and return text out, failing loud on unexpected shapes
 * instead of half-editing.
 *
 * PNG checking is deliberately a HEADER check (signature + IHDR dimensions),
 * not a full decode: the gate's job is size/identity drift, and no capture
 * host should need a native image dependency to satisfy it. A file with a
 * valid header and a corrupt body is out of scope by design.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export class RosterError extends Error {}

const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const IMAGES_PREFIX = 'docs/public/images/';

/** Parse a PNG's IHDR size. Returns {width,height} or null if the buffer is
 *  not a PNG header. */
export function pngHeaderSize(buffer) {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24) return null;
  if (!buffer.subarray(0, 8).equals(PNG)) return null;
  // Chunk layout: length(4) type(4) data... — IHDR is always the first chunk,
  // data starts at 16: width(4BE) height(4BE).
  if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** Load + validate the roster. Throws RosterError on any malformed entry —
 *  a broken roster is a real defect, never something to skip past. */
export async function loadRoster(root, manifestPath) {
  const mod = await import(pathToFileURL(manifestPath).href);
  const raw = mod.CAPTURES;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new RosterError(`${manifestPath}: must export a non-empty CAPTURES array`);
  }
  const ids = new Set();
  const kinds = new Set(['page', 'og-image']);
  return raw.map((entry, index) => {
    const where = `entry ${index} (id: ${typeof entry?.id === 'string' ? entry.id : '?'})`;
    if (typeof entry !== 'object' || entry === null) {
      throw new RosterError(`${where}: not an object`);
    }
    const { id, kind, file, width, height, alt, surface } = entry;
    if (typeof id !== 'string' || !ID_RE.test(id)) {
      throw new RosterError(`${where}: id must be a slug matching ${ID_RE}`);
    }
    if (ids.has(id)) throw new RosterError(`${where}: duplicate id "${id}"`);
    ids.add(id);
    if (!kinds.has(kind)) {
      throw new RosterError(`${where} [${id}]: kind must be 'page' or 'og-image'`);
    }
    if (typeof file !== 'string' || !file.startsWith(IMAGES_PREFIX)) {
      throw new RosterError(`${where} [${id}]: file must live under ${IMAGES_PREFIX}`);
    }
    if (file.slice(IMAGES_PREFIX.length).includes('/') || !file.endsWith('.png')) {
      throw new RosterError(`${where} [${id}]: file must be a single .png name under ${IMAGES_PREFIX}`);
    }
    for (const dim of ['width', 'height']) {
      if (!Number.isInteger(entry[dim]) || entry[dim] <= 0) {
        throw new RosterError(`${where} [${id}]: ${dim} must be a positive integer`);
      }
    }
    for (const text of ['alt', 'surface']) {
      if (typeof entry[text] !== 'string' || entry[text].trim() === '') {
        throw new RosterError(`${where} [${id}]: ${text} must be a non-empty string`);
      }
    }
    if (kind === 'page') {
      if (typeof entry.page !== 'string' || !entry.page.startsWith('docs/') || !entry.page.endsWith('.md')) {
        throw new RosterError(`${where} [${id}]: kind 'page' requires a docs/*.md page`);
      }
    }
    if (kind === 'og-image') {
      if (typeof entry.fallback !== 'string' || entry.fallback.trim() === '') {
        throw new RosterError(`${where} [${id}]: kind 'og-image' requires the fallback literal`);
      }
    }
    return entry;
  });
}

/** Canonical marker line for a roster id. Invisible in rendered pages (HTML
 *  comment), machine-anchored for the gate and the fill tool. */
export function markerText(id) {
  return `<!-- phlix-capture:${id} — pending screenshot; roster scripts/screenshots.manifest.mjs -->`;
}

export function markerRegex(id) {
  return new RegExp(`<!-- phlix-capture:${id}(?: \\S[^\\n]*?)? -->`, 'g');
}

/** The ONE buildable markdown embed shape (r2 cure; executed evidence in
 *  /tmp/opencode/phlix-plate-1211/gates/P9r2-proof-filled-build.txt and the
 *  end-to-end legs in tests/screenshot-roster.test.ts): vitepress resolves
 *  root-relative asset hrefs against publicDir (docs/public) and PREPENDS the
 *  site base at build time, so a roster file at docs/public/images/x.png is
 *  embedded as `/images/x.png` and served from /phlix-docs/images/x.png.
 *  Base-injecting the href in markdown ('/phlix-docs/x.png' or
 *  '/phlix-docs/images/x.png') is NOT buildable — vitepress tries to resolve
 *  it as a module import and the build dies (Rollup failed to resolve).
 *  SITE_BASE therefore must never appear in embedText; gate, fill tool and
 *  docs all read the href from this single expression. */
export const PUBLIC_IMAGE_ROOT = '/images/';

export function embedText(entry) {
  return `![${entry.alt}](${PUBLIC_IMAGE_ROOT}${entry.file.slice(IMAGES_PREFIX.length)})`;
}

/**
 * Pure page fill: replace the marker line with the embed line.
 * Returns { text, changed }. Throws on any state the tool must not guess at
 * (multiple markers; neither marker nor prior embed).
 */
export function applyPageFill(pageText, entry) {
  const embed = embedText(entry);
  const markers = pageText.match(markerRegex(entry.id)) ?? [];
  if (markers.length > 1) {
    throw new RosterError(`${entry.id}: ${markers.length} markers on ${entry.page} (expected 1)`);
  }
  if (markers.length === 1) {
    return { text: pageText.replace(markerRegex(entry.id), embed), changed: true };
  }
  if (pageText.includes(embed)) return { text: pageText, changed: false };
  throw new RosterError(
    `${entry.id}: no marker and no prior embed on ${entry.page} — roster drift; run scripts/check-screenshots.mjs`
  );
}

const OG_CONFIG_ANCHOR = `['meta', { property: 'og:image', content: SITE_HOSTNAME + '`;

/**
 * Pure config.ts fill: flip the og:image literal from the roster fallback to
 * 'images/<name>'. Exactly-one anchor is enforced; zero (already flipped or
 * moved) is reported via changed:false when the new shape is present.
 */
export function applyOgFill(configText, entry) {
  const target = `images/${entry.file.slice(IMAGES_PREFIX.length)}`;
  const fallbackLine = `${OG_CONFIG_ANCHOR}${entry.fallback}' }]`;
  const targetLine = `${OG_CONFIG_ANCHOR}${target}' }]`;
  const hasFallback = countOccurrences(configText, fallbackLine);
  const hasTarget = countOccurrences(configText, targetLine);
  if (hasTarget === 1 && hasFallback === 0) return { text: configText, changed: false };
  if (hasFallback === 1) {
    return { text: configText.replace(fallbackLine, targetLine), changed: true };
  }
  throw new RosterError(
    `og-image line in config.ts matches neither fallback nor target shape (${hasFallback} fallback, ${hasTarget} target) — edit by hand`
  );
}

/** SITE_HOSTNAME is single-sourced from the site config alongside SITE_BASE,
 *  so og pin re-anchoring can never disagree with the published hostname. */
export function readSiteHostname(root) {
  const config = readFileSync(join(root, 'docs/.vitepress/config.ts'), 'utf-8');
  const m = /const SITE_HOSTNAME = '([^']+)';?/.exec(config);
  if (!m) {
    throw new RosterError('cannot parse SITE_HOSTNAME from docs/.vitepress/config.ts');
  }
  return m[1];
}

/**
 * Pure tests/config.test.ts fill: re-anchor the og pins. The existsSync line
 * is identical to the favicon section's, so the replacement anchors on the
 * two-line og block as a unit — uniqueness by context, not by luck.
 */
export function applyOgTestFill(testText, entry, host) {
  const target = `images/${entry.file.slice(IMAGES_PREFIX.length)}`;
  const findFallback = `p.content === '${host}${entry.fallback}'`;
  const findTarget = `p.content === '${host}${target}'`;
  const existsOld = `expect(existsSync(join(__dirname, '../docs/public/${entry.fallback}'))).toBe(true)`;
  const existsNew = `expect(existsSync(join(__dirname, '../docs/public/${target}'))).toBe(true)`;
  // The anchor mirrors the real block shape in tests/config.test.ts: the
  // find(...) call closes with ')' on the literal line, then the bare
  // `).toBeTruthy()` line, then the existsSync pin. The existsSync line is
  // identical to the favicon section's, so anchoring the three-line unit is
  // what makes the swap unique.
  const blockFallback = `${findFallback})\n    ).toBeTruthy()\n    ${existsOld}`;
  const blockTarget = `${findTarget})\n    ).toBeTruthy()\n    ${existsNew}`;
  if (countOccurrences(testText, blockTarget) === 1 && countOccurrences(testText, blockFallback) === 0) {
    return { text: testText, changed: false };
  }
  if (countOccurrences(testText, blockFallback) === 1) {
    return { text: testText.replace(blockFallback, blockTarget), changed: true };
  }
  throw new RosterError(
    'og pins in tests/config.test.ts do not match the expected single-block shape — re-anchor by hand'
  );
}

function countOccurrences(haystack, needle) {
  return haystack.split(needle).length - 1;
}

export function fileExists(path) {
  return existsSync(path);
}
