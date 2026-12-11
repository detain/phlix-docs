/**
 * Screenshot capture roster — the single source of truth for every visual
 * asset the docs corpus owes a capture-equipped host.
 *
 * WHY THIS EXISTS
 * ---------------
 * The plan step behind the capture debt (phlix-docs-055 / S-docs-40) requires
 * a running phlix-server or phlix-ui instance to photograph. The owner ruled
 * this estate runs NO capture environment ("no-capture ruling"), so real
 * screenshots may not be fabricated here. What CAN lawfully ship — and does —
 * is the machinery that makes the debt actionable elsewhere:
 *
 *   - this roster (data only; gate and fill tool both read it and nothing
 *     else restates the list, so it cannot drift from itself);
 *   - scripts/check-screenshots.mjs — the build-time gate. It PASSES while
 *     assets are absent (that is the owner-ratified graceful shape) and fails
 *     loud on every real defect: roster drift, a marker whose asset landed
 *     unfilled, an embed whose asset vanished, a PNG that is not the promised
 *     size, a marker without a roster entry.
 *   - scripts/capture-screenshots.mjs — the fill tool run on a host that HAS
 *     the assets: it validates each PNG header, swaps the page marker for the
 *     markdown embed, and performs the og:image flip in config + test pins.
 *
 * COMPLETING THE DEBT ON A CAPTURE-READY HOST
 * -------------------------------------------
 * 1. For each pending entry below, capture the named surface at the stated
 *    pixel size and save it at `file` (browser screenshots, ImageMagick
 *    crops, whatever the host prefers — only the PNG header and dimensions
 *    are checked).
 * 2. `npm run docs:capture` — fills the markers and the og:image flip.
 * 3. `npm run check:screenshots && npm run docs:build && npm test` — verify.
 * 4. Update the `transformHead` docblock above the sitemap block and add a
 *    CHANGELOG entry by hand (prose is not tool-editable).
 *
 * Entry fields (validated at load by scripts/screenshots-lib.mjs):
 *   id       slug, also the marker id in the page (`phlix-capture:<id>`).
 *   kind     'page' (embed into a docs page) or 'og-image' (site metadata).
 *   file     repo-relative path; must live directly under docs/public/images/.
 *   width    required PNG width in px.
 *   height   required PNG height in px.
 *   alt      embed alt text — always required so a filled embed is a11y-clean.
 *   page     kind 'page' only: repo-relative docs page holding the marker.
 *   surface  honest one-line description of WHAT to capture, grounded in the
 *            page's own committed prose (no invented UI claims).
 *   fallback kind 'og-image' only: the literal currently in og:image that this
 *            capture will replace (documented, not hardcoded in the gate).
 */

export const CAPTURES = [
  {
    id: 'og-hero',
    kind: 'og-image',
    file: 'docs/public/images/og-hero.png',
    width: 1200,
    height: 630,
    alt: 'Phlix — self-hosted media server',
    surface:
      '1200x630 social card: the Phlix web portal (library or home view) on a ' +
      'running server instance, cropped/framed for link previews.',
    fallback: 'apple-touch-icon.png',
  },
  {
    id: 'claim-server',
    kind: 'page',
    file: 'docs/public/images/claim-server.png',
    width: 1440,
    height: 900,
    alt: 'Server admin Remote Access page with Hub Pairing started and a claim code shown',
    page: 'docs/hub/claim-server.md',
    surface:
      'Admin → Remote Access on the server web portal with Initiate Pairing ' +
      'clicked, showing the short claim code (the page’s own TL;DR flow).',
  },
  {
    id: 'admin-remote-access',
    kind: 'page',
    file: 'docs/public/images/admin-remote-access.png',
    width: 1440,
    height: 900,
    alt: 'Server admin Remote Access settings page',
    page: 'docs/admin/remote-access.md',
    surface:
      'Admin → Remote Access settings page as described on the page (pairing ' +
      'state, relay controls, the persisted kill-switch notice).',
  },
  {
    id: 'admin-settings-spa',
    kind: 'page',
    file: 'docs/public/images/admin-settings-spa.png',
    width: 1440,
    height: 900,
    alt: 'Server admin Settings page showing effective values and overrides',
    page: 'docs/admin/server-settings.md',
    surface:
      'Admin → Settings SPA view with the effective-value model visible ' +
      '(override badges / persist-across-restart behavior per the page prose).',
  },
  {
    id: 'admin-dlna-server',
    kind: 'page',
    file: 'docs/public/images/admin-dlna-server.png',
    width: 1440,
    height: 900,
    alt: 'Server admin DLNA Server page with Start and Stop controls',
    page: 'docs/admin/dlna-server.md',
    surface:
      'Admin → DLNA Server settings page showing the enabled/disabled state ' +
      'and the idempotent Start / Stop actions the page describes.',
  },
  {
    id: 'install-macos',
    kind: 'page',
    file: 'docs/public/images/install-macos.png',
    width: 1440,
    height: 900,
    alt: 'Phlix web portal opened at localhost:8096 after the macOS install walkthrough',
    page: 'docs/install/macos.md',
    surface:
      'Browser showing http://localhost:8096 reached at the end of the macOS ' +
      'walkthrough (“Then open http://localhost:8096 in your browser”).',
  },
  {
    id: 'install-windows',
    kind: 'page',
    file: 'docs/public/images/install-windows.png',
    width: 1440,
    height: 900,
    alt: 'Phlix web portal opened at localhost:8096 after the WSL2 install walkthrough',
    page: 'docs/install/windows.md',
    surface:
      'Browser showing http://localhost:8096 reached from Windows via the ' +
      'WSL2 install walkthrough (page’s Quick one-liner flow).',
  },
  {
    id: 'install-kubernetes',
    kind: 'page',
    file: 'docs/public/images/install-kubernetes.png',
    width: 1440,
    height: 900,
    alt: 'Phlix web portal served through the Helm ingress host after the Kubernetes install',
    page: 'docs/install/kubernetes.md',
    surface:
      'Browser showing the ingress host (e.g. https://phlix.example.com) ' +
      'reached after the Helm install (“Then open … in your browser”).',
  },
]
