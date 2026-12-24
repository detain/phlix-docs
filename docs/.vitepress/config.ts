/**
 * VitePress site configuration.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'

// The Streaming & Providers pages live under /developers/*, but the sidebar
// group that lists them has always sat in the '/dev/' tree. VitePress picks a
// page's sidebar by longest matching key: '/developers/streaming-protocols'
// does NOT start with '/dev/', so those pages matched only the 1-item
// '/developers' landing entry and rendered a sidebar with a single link —
// navigation vanished exactly where their group's siblings point them.
// The group is defined once here and referenced from BOTH keys, so the trees
// cannot drift.
const streamingProvidersGroup = {
  text: 'Streaming & Providers',
  items: [
    { text: 'Streaming Protocols', link: '/developers/streaming-protocols' },
    { text: 'Stream Quality / ABR', link: '/developers/stream-quality-abr' },
    { text: 'Music Providers', link: '/developers/music-providers' },
    { text: 'IPTV', link: '/developers/iptv' },
    { text: 'HDHomeRun', link: '/developers/hdhomerun' },
    { text: 'DVB-T', link: '/developers/dvbt' },
    { text: 'DVR', link: '/developers/dvr' },
    { text: 'Schedules Direct', link: '/developers/schedules-direct' },
    { text: 'Media Index API', link: '/developers/media-index-api' },
    { text: 'Comskip / Live', link: '/developers/comskip-live' },
    { text: 'Chromaprint', link: '/developers/chromaprint' },
    { text: 'Scrobbler Plugins', link: '/developers/scrobbler-plugins' },
    { text: 'Last.fm Plugin', link: '/developers/lastfm-plugin' },
    { text: 'Intro/Outro Detection', link: '/developers/intro-outro-detection' },
    { text: 'Subtitle Processing', link: '/developers/subtitle-processing' },
    { text: 'Theme Media', link: '/developers/theme-media' },
    { text: 'Trailers & Extras', link: '/developers/trailers-and-extras' },
    { text: 'Smart Playlists', link: '/developers/smart-playlists' },
    { text: 'Collections', link: '/developers/collections' },
    { text: 'Discovery', link: '/developers/discovery' },
    { text: 'UI Themes', link: '/developers/ui-themes' },
    { text: 'Hardware Acceleration', link: '/developers/hardware-acceleration' },
  ]
}

/**
 * Canonical published location (S-docs-20). GitHub Pages serves this repo
 * under the project base, and the VitePress sitemap generator does NOT
 * prepend `base` to the page urls it emits (verified against the v1.6.4
 * generateSitemap source: items are srcDir-relative paths with only the
 * index-collapse and .md→.html substitutions applied), so the base must ride
 * inside `hostname` — the rule stated in the sitemap-generation guide.
 * SITE_BASE/SITE_HOSTNAME are the single origin pair: `base` below, every
 * canonical/og:url from transformHead, the sitemap hostname, and the stub
 * targets all derive from them, so a site move edits two lines, not five.
 */
const SITE_BASE = '/phlix-docs/'
const SITE_HOSTNAME = 'https://detain.github.io/phlix-docs/'

/**
 * Redirect stubs for historically-moved slugs (S-docs-53, phlix-docs-087).
 *
 * Strategy, settled here because S-docs-53 gated on S-docs-20's head layer:
 * STATIC files under `docs/public/`, not build-time generation.
 * transformHead/transformPageData only run for pages the build renders, and
 * an old slug renders nothing; a buildEnd generator would hand-roll a second
 * head pipeline for nine static files. public/ ships verbatim, needs no
 * build coupling, and is naturally absent from the sitemap (sitemap items
 * come from the content-page scan). Stubs carry robots noindex — the
 * redirect-stub posture already ratified for markdown stubs in
 * .claude/rules/docs-authoring.md (S-docs-44).
 *
 * Roster provenance: re-derived at this tip from git — every `.md` path ever
 * tracked, minus every currently-tracked path, minus `docs/old/**`
 * (gitignored scratch that was never published). Run the add-census with
 * `--no-renames` so a relocation (e.g. the 2026-11-06 /clients → /developers
 * move) counts BOTH urls it ever served. That census is EXACTLY the
 * nine vanished slugs below, and it pairs one-to-one with the
 * `git log --diff-filter=R` rename records, so no invented legacy url rides
 * along. (The step body pointed at a churn list in an old config.ts docblock
 * at :9-16; that text was superseded by the sidebar-grouping comment during
 * the streaming-restructure and no longer exists — this census replaced it as
 * the authority rather than trusting the stale pointer. The count was seven
 * until S-docs-013 retired the skip-button brief page (its /developers/ url
 * stubbed here) and the census re-check caught that S-docs-001's live-relay
 * retirement had left its url unstubbed too — that gap is closed here.)
 *
 * Keys and values are site-root-relative, WITHOUT the base and WITHOUT the
 * `.html` suffix (cleanUrls is false, so live urls do carry it — each stub
 * writes base+target+'.html' itself). tests/config.test.ts pins roster↔files
 * both directions: a roster entry without its stub, or a stub whose target
 * lost its source page, reddens the suite.
 */
export const MOVED_SLUG_REDIRECTS: Record<string, string> = {
  'advanced/adding-people': 'adding-people',
  'clients/skip-button-integration-brief': 'reference/skip-button-protocol',
  'developers/live-relay': 'developers',
  'developers/skip-button-integration-brief': 'reference/skip-button-protocol',
  'hub/relay/frame-decoder': 'dev/relay/frame-decoder',
  'hub/relay/idle-reaper': 'dev/relay/idle-reaper',
  'hub/relay/tunnel': 'dev/relay/tunnel',
  'hub/relay/ws-multiplexer-plan': 'dev/relay/ws-multiplexer-plan',
  'server-contracts-media': 'dev/server-contracts-media',
}

/**
 * Url paths of pages whose frontmatter carries the ratified redirect-stub
 * noindex head entry (.claude/rules/docs-authoring.md: a tombstone page must
 * tell crawlers to skip it). VitePress's sitemap generator lists every
 * RENDERED content page, so a markdown stub like /dlna would ride into
 * sitemap.xml while its own <head> says noindex — the self-contradicting SEO
 * posture phlix-docs-044 convicted (S-docs-53's public/ stubs — now nine,
 * see the roster above — sidestep it structurally: they are never content
 * pages). This set closes that loop
 * for content-page stubs and `sitemap.transformItems` drops them.
 *
 * The scan mirrors the generator's own url derivation (index.md collapses to
 * its directory; .md becomes .html because cleanUrls is false) so a key here
 * is byte-identical to the emitted <loc> path, and it skips the same
 * directories the page census in tests/ skips (old/, public/, .vitepress/).
 * Generic on purpose: the next noindex stub added under docs/ is out of the
 * sitemap from its first build, with no config edit.
 */
const NOINDEX_URL_PATHS: ReadonlySet<string> = (() => {
  const docsRoot = join(fileURLToPath(import.meta.url), '..', '..')
  const skipDirs = new Set(['old', 'public', '.vitepress'])
  const paths = new Set<string>()
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) walk(join(dir, entry.name), `${prefix}${entry.name}/`)
      } else if (entry.name.endsWith('.md')) {
        const fm = readFileSync(join(dir, entry.name), 'utf-8').match(/^---\r?\n([\s\S]*?)\r?\n---/)
        // The exact flow-mapping shape the authoring rule ratifies for stubs.
        if (fm && /name:\s*robots\s*,\s*content:\s*['"]?noindex/.test(fm[1])) {
          paths.add(
            `${prefix}${entry.name}`
              .replace(/(^|\/)index\.md$/, '$1')
              .replace(/\.md$/, '.html')
          )
        }
      }
    }
  }
  walk(docsRoot, '')
  return paths
})()

/**
 * phlix-docs-065 (round-1 cure): is the table at `idx` authored inside a
 * static `.table-scroll` region div?
 *
 * VitePress hard-codes `table_open` to emit `<table tabindex="0">`
 * (node_modules/vitepress/dist/node/chunk-D3CUZ4fa.js:35735). For a table
 * wrapped in a region div that already carries tabindex="0" statically in the
 * markdown, that makes the region two consecutive tab stops scrolling the same
 * content. The theme's mount pass cannot be the cure: the content subtree is
 * re-created after the mixin's mounted hook has run, so the strip lands on a
 * node that is then thrown away and the SSR attribute survives on the node in
 * the final DOM (measured in the built pages, r1 verdict). The attribute has
 * to be absent from the built markup, so it is never emitted in the first
 * place — this hook is VitePress's documented escape hatch and runs after the
 * built-in plugins have installed their rules.
 *
 * The scan is a div-depth stack over the raw html_block tokens preceding the
 * table: markdown-it treats the authored `<div class="table-scroll" …>` lines
 * as opaque blocks, so "still inside an unclosed region div at the table" is
 * the exact authored nesting, including a region that holds several tables or
 * a nested div inside it.
 */
function insideStaticTableScroll(
  tokens: { type: string; content: string }[],
  idx: number
): boolean {
  const stack: boolean[] = []
  for (let i = 0; i < idx; i++) {
    const token = tokens[i]
    if (token.type !== 'html_block') {
      continue
    }
    for (const match of token.content.matchAll(/<\/?div\b[^>]*>/gi)) {
      if (match[0].startsWith('</')) {
        stack.pop()
      } else {
        stack.push(/\btable-scroll\b/.test(match[0]))
      }
    }
  }
  return stack.includes(true)
}

export default defineConfig({
  title: 'Phlix',
  // Site-level fallback ONLY. Every docs page must carry its own unique
  // `description:` frontmatter (phlix-docs-021: one shared meta description
  // made ~96 nav entries show the same search snippet). The pair of guards
  // in tests/page-meta.test.ts — source frontmatter + built-HTML meta tags —
  // keeps any page from shipping on this line.
  description: 'Phlix Media Server documentation — end-user, developer, and hub-admin guides',
  base: SITE_BASE,
  lastUpdated: true,
  appearance: true, // light/dark toggle (VitePress default; replaces the non-existent themeConfig.darkModeSwitch)
  // The inline SVG data-URI entry renders in Chrome/Firefox, but Safari
  // (macOS and iOS) has no reliable SVG-favicon support and iOS home-screen
  // icons are only ever taken from a raster rel="apple-touch-icon" link.
  // VitePress does NOT base-prefix `head` hrefs, so these paths repeat the
  // `base` literal by hand — keep them in sync if base ever moves.
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22><text y=%2224%22 font-size=%2224%22>📺</text></svg>' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/phlix-docs/favicon.png' }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: '/phlix-docs/apple-touch-icon.png' }],
  ],
  themeConfig: {
    lastUpdated: { text: 'Last updated' },
    // Thirteen direct entries plus one "Help" dropdown = fourteen top-level
    // items. The dropdown is deliberate: the default theme wraps/clips an
    // over-long nav on narrow desktop widths, so FAQ and Reference are folded
    // into a menu that collapses responsively instead of competing for
    // top-level space. Troubleshooting and Glossary ride along so those
    // newcomer pages have a visible entry point (they previously lived in
    // single-item sidebars reachable only via body links). The two technical
    // trees split by audience: "Developers" lands the task-oriented API guide
    // (/developers) and "Engineering" lands the internals docs (/dev); a
    // single mixed label previously sent both audiences to whichever page the
    // nav author happened to link.
    nav: [
      { text: 'Get Started', link: '/first-run' },
      { text: 'Install', link: '/install/linux' },
      { text: 'Libraries', link: '/libraries/overview' },
      { text: 'Player', link: '/player/overview' },
      { text: 'Clients', link: '/clients/overview' },
      { text: 'Hub', link: '/hub/what-is-the-hub' },
      { text: 'Advanced', link: '/advanced/hardware-transcoding' },
      { text: 'Developers', link: '/developers' },
      { text: 'Engineering', link: '/dev' },
      { text: 'Integrations', link: '/integrations/lastfm' },
      { text: 'Security', link: '/security/passkeys' },
      { text: 'Admin', link: '/admin/dashboard' },
      { text: 'Hub Admin', link: '/hub-admin/overview' },
      {
        text: 'Help',
        items: [
          { text: 'FAQ', link: '/faq' },
          { text: 'Troubleshooting', link: '/troubleshooting' },
          { text: 'Glossary', link: '/glossary' },
          { text: 'Privacy & Security', link: '/privacy-security' },
          { text: 'Plugins', link: '/plugins/install-from-catalog' },
          { text: 'Reference', link: '/reference' },
        ]
      },
    ],
    sidebar: {
      '/install/': [
        {
          text: 'Installation',
          items: [
            { text: 'Linux', link: '/install/linux' },
            { text: 'Docker', link: '/install/docker' },
            { text: 'Windows', link: '/install/windows' },
            { text: 'macOS', link: '/install/macos' },
            { text: 'Kubernetes', link: '/install/kubernetes' },
            { text: 'Upgrade', link: '/install/upgrade' },
          ]
        }
      ],
      '/first-run': [
        {
          text: 'Getting Started',
          items: [
            { text: 'First Run', link: '/first-run' },
            { text: 'Adding People to Your Household', link: '/adding-people' },
          ]
        }
      ],
      '/adding-people': [
        {
          text: 'Getting Started',
          items: [
            { text: 'First Run', link: '/first-run' },
            { text: 'Adding People to Your Household', link: '/adding-people' },
          ]
        }
      ],
      // Section landing pages. These live at /<section> (no trailing slash), so
      // they do NOT match the '/<section>/' sidebar keys below — hence their own
      // entries. Longest-prefix matching means '/hub-admin/' still wins over
      // '/hub' for pages inside hub-admin/.
      '/reference': [
        {
          text: 'Reference',
          link: '/reference'
        }
      ],
      '/developers': [
        {
          text: 'Developer Docs',
          link: '/developers'
        }
      ],
      '/hub-admin': [
        {
          text: 'Hub Admin',
          link: '/hub-admin'
        }
      ],
      '/hub': [
        {
          text: 'The Hub',
          link: '/hub'
        }
      ],
      '/dev': [
        {
          text: 'Engineering Docs',
          link: '/dev'
        }
      ],
      '/glossary': [
        {
          text: 'Glossary',
          link: '/glossary'
        }
      ],
      '/faq': [
        {
          text: 'FAQ',
          link: '/faq'
        }
      ],
      '/libraries': [
        {
          text: 'Libraries',
          link: '/libraries'
        }
      ],
      '/libraries/': [
        {
          text: 'Libraries',
          items: [
            { text: 'Overview', link: '/libraries/overview' },
            { text: 'Movies Library', link: '/libraries/movies' },
            { text: 'TV Shows', link: '/libraries/tv-shows' },
            { text: 'Music Library', link: '/libraries/music' },
            { text: 'Photos', link: '/libraries/photos' },
            { text: 'Books', link: '/libraries/books' },
            { text: 'Audiobooks Library', link: '/libraries/audiobooks' },
            { text: 'Metadata & Ratings', link: '/libraries' },
            { text: 'Playlists & Collections', link: '/libraries/collections' },
          ]
        }
      ],
      '/player/': [
        {
          text: 'Player',
          items: [
            { text: 'Overview', link: '/player/overview' },
            { text: 'Chapters', link: '/player/chapters' },
            { text: 'Quality & Audio', link: '/player/player-quality-audio' },
          ]
        }
      ],
      '/clients/': [
        {
          text: 'Clients',
          items: [
            { text: 'Overview', link: '/clients/overview' },
            { text: 'Mobile App', link: '/clients/mobile' },
            { text: 'Samsung Tizen App', link: '/clients/tizen' },
            { text: 'Roku Channel', link: '/clients/roku' },
            { text: 'Windows App', link: '/clients/windows' },
            { text: 'Web Portal', link: '/clients/web' },
            { text: 'Casting', link: '/clients/casting' },
            { text: 'DLNA / Play To', link: '/clients/dlna' },
            { text: 'Console', link: '/clients/console' },
          ]
        }
      ],
      '/advanced/': [
        {
          text: 'Advanced',
          items: [
            { text: 'Hardware Transcoding', link: '/advanced/hardware-transcoding' },
            { text: 'Live TV & DVR', link: '/advanced/live-tv' },
            { text: 'Remote Access Without the Hub', link: '/advanced/remote-access-without-hub' },
            { text: 'Reverse Proxy', link: '/advanced/reverse-proxy' },
            { text: 'Backup & Restore', link: '/advanced/backup-restore' },
            { text: 'DLNA Server', link: '/advanced/dlna' },
            { text: 'Live TV Comskip', link: '/advanced/live-tv-comskip' },
            { text: 'Trickplay Thumbnails', link: '/advanced/trickplay' },
            { text: 'ARR Integration', link: '/advanced/arr-integration' },
            { text: 'Player Experience', link: '/advanced/player-experience' },
            { text: 'Recommendations & Discovery', link: '/advanced/recommendations' },
            { text: 'Parental & Session Controls', link: '/advanced/parental-controls' },
            { text: 'Music & Audio', link: '/advanced/music-audio' },
            { text: 'Watch Together (SyncPlay)', link: '/advanced/syncplay' },
            { text: 'Appearance & Themes', link: '/advanced/appearance' },
            { text: 'Device Sessions', link: '/advanced/device-sessions' },
          ]
        }
      ],
      '/privacy-security': [
        {
          text: 'Privacy & Security',
          link: '/privacy-security'
        }
      ],
      '/admin/': [
        {
          text: 'Server Admin',
          // Day-one admin surfaces first (dashboard, settings, users, libraries);
          // the power-feature pages (webhooks, stats) sit at the end so the tree
          // opens where an admin actually starts.
          items: [
            { text: 'Dashboard', link: '/admin/dashboard' },
            { text: 'Server Settings', link: '/admin/server-settings' },
            { text: 'User Management', link: '/admin/user-management' },
            { text: 'Library Management', link: '/admin/library-management' },
            { text: 'Collections', link: '/admin/collections' },
            { text: 'Watch History', link: '/admin/history' },
            { text: 'Services', link: '/admin/services' },
            { text: 'Transcoding', link: '/admin/transcoding' },
            { text: 'Integrations', link: '/admin/integrations' },
            { text: 'Remote Access (port forwarding)', link: '/admin/remote-access' },
            { text: 'DLNA Server', link: '/admin/dlna-server' },
            { text: 'Live TV', link: '/admin/live-tv' },
            { text: 'Backup', link: '/admin/backup' },
            { text: 'Tasks', link: '/admin/tasks' },
            { text: 'Plugins', link: '/plugins/admin-management' },
            { text: 'Webhooks', link: '/admin/webhooks' },
            { text: 'Webhook Logs', link: '/admin/webhook-logs' },
            { text: 'Stats', link: '/admin/stats' },
          ]
        }
      ],
      '/troubleshooting': [
        {
          text: 'Troubleshooting',
          link: '/troubleshooting'
        }
      ],
      '/reference/': [
        {
          text: 'Reference',
          items: [
            { text: 'Environment Variables', link: '/reference/env-vars' },
            { text: 'Config Files', link: '/reference/config-files' },
            { text: 'CLI', link: '/reference/cli' },
            { text: 'API', link: '/reference/api' },
            { text: 'Admin Reference', link: '/reference/admin-reference' },
            { text: 'Skip Button Protocol', link: '/reference/skip-button-protocol' },
            { text: 'WebAuthn / Passkey API', link: '/reference/api/auth-webauthn' },
            { text: 'Hub Media Requests API', link: '/reference/api/hub-media-requests' },
            { text: 'JWKS API', link: '/reference/api/hub-jwks' },
          ]
        }
      ],
      '/dev/': [
        {
          text: 'Architecture',
          items: [
            { text: 'Server Architecture', link: '/dev/architecture-server' },
            { text: 'Hub Architecture', link: '/dev/architecture-hub' },
            { text: 'Auth Architecture (Bearer & Cookie)', link: '/dev/auth-architecture' },
            { text: 'Coroutine Runtime', link: '/dev/coroutine-runtime' },
            { text: 'Pairing Protocol', link: '/dev/pairing-protocol' },
            { text: 'Relay Protocol', link: '/dev/relay-protocol' },
            { text: 'Hub Database Schema', link: '/dev/schema-hub' },
            { text: 'TLS Certificates', link: '/dev/tls-certificates' },
            { text: 'Event Reference', link: '/dev/event-reference' },
          ]
        },
        {
          text: 'Relay Internals',
          items: [
            { text: 'Tunnel / TunnelManager', link: '/dev/relay/tunnel' },
            { text: 'Frame Decoder / Encoder', link: '/dev/relay/frame-decoder' },
            { text: 'Idle Reaper', link: '/dev/relay/idle-reaper' },
            { text: 'WS Multiplexer Plan (design record)', link: '/dev/relay/ws-multiplexer-plan' },
          ]
        },
        {
          text: 'Plugin SDK',
          items: [
            { text: 'Plugin SDK', link: '/dev/plugin-sdk' },
            { text: 'Plugin Manifest', link: '/plugins/manifest' },
            { text: 'Install from Catalog', link: '/plugins/install-from-catalog' },
            { text: 'Install from URL', link: '/plugins/install-from-url' },
            { text: 'Managing Plugins (Admin UI)', link: '/plugins/admin-management' },
            { text: 'Plugin Catalog', link: '/plugins/plugin-catalog' },
            { text: 'Trusted Plugin List', link: '/plugins/trusted-plugin-list' },
          ]
        },
        {
          text: 'Developer Guides',
          items: [
            { text: 'Auth Providers', link: '/plugins/auth-providers' },
            { text: 'Plugin Developer Guide', link: '/plugins/developer-guide' },
            { text: 'Arr API Clients', link: '/dev/arr-clients' },
            { text: 'Shared Schemas & Catalogs', link: '/dev/shared-schemas' },
            { text: 'Library Scan Worker', link: '/dev/library-scan-worker' },
          ]
        },
        {
          text: 'Developer Reference',
          items: [
            { text: 'Contributing', link: '/dev/contributing' },
            { text: 'Media API Contract', link: '/dev/server-contracts-media' },
            { text: 'Admin SPA (admin-ui)', link: '/dev/admin-spa' },
            { text: 'Admin Gate Invariant', link: '/dev/admin-gate-invariant' },
            { text: 'Test Harness', link: '/dev/test-harness' },
            { text: 'Debug Recipes', link: '/dev/debug-recipes' },
            { text: 'Release Process', link: '/dev/release-process' },
          ]
        },
        {
          text: 'Client App Build Guides',
          items: [
            { text: 'Mobile (iOS & Android)', link: '/dev/client-mobile' },
            { text: 'Samsung Tizen', link: '/dev/client-tizen' },
            { text: 'Roku', link: '/dev/client-roku' },
            { text: 'Windows', link: '/dev/client-windows' },
            { text: 'Console Client Build', link: '/dev/client-console' },
          ]
        },
        streamingProvidersGroup
      ],
      // Same tree for the /developers/* pages themselves (see the const
      // docblock): landing link on top, then the full sibling group.
      // The former "Client Integration Briefs" group held the skip-button
      // hand-off brief; it was retired in favour of the canonical protocol
      // spec at /reference/skip-button-protocol (S-docs-013).
      '/developers/': [
        { text: 'Developer Docs', link: '/developers' },
        streamingProvidersGroup,
      ],
      '/hub-admin/': [
        {
          text: 'Hub Admin',
          items: [
            { text: 'Overview', link: '/hub-admin/overview' },
            { text: 'Admin Console', link: '/hub-admin/admin-console' },
            { text: 'Install', link: '/hub-admin/install' },
            { text: 'First Boot', link: '/hub-admin/first-boot' },
            { text: 'Capacity Planning', link: '/hub-admin/capacity-planning' },
            { text: 'Relay Tuning', link: '/hub-admin/relay-tuning' },
            { text: 'Abuse Handling', link: '/hub-admin/abuse-handling' },
            { text: 'GDPR & Data Rights', link: '/hub-admin/gdpr-data-rights' },
            { text: 'Monitoring & Alerting', link: '/hub-admin/monitoring-alerting' },
            { text: 'Scaling', link: '/hub-admin/scaling' },
            { text: 'Backup & Restore', link: '/hub-admin/backup-restore' },
            { text: 'Federation Policy', link: '/hub-admin/federation-policy' },
            { text: 'Audit Log', link: '/hub-admin/audit-log' },
            { text: 'Network', link: '/hub-admin/network' },
            { text: 'TLS Certificates', link: '/hub-admin/tls' },
          ]
        }
      ],
      '/hub/': [
        {
          text: 'Hub',
          items: [
            // The account decision point (phlix-docs-015): readers land in this
            // tree to wire up the Hub, so the "where do I get one" answer sits
            // at the top as an external link to the hosted instance — the same
            // URL what-is-the-hub.md and claim-server.md name.
            { text: 'Sign up for the hosted Hub', link: 'https://hub.phlix.app' },
            { text: 'What is the Hub', link: '/hub/what-is-the-hub' },
            { text: 'Claim Server', link: '/hub/claim-server' },
            { text: 'Server Detail', link: '/hub/server-detail' },
            { text: 'Remote Access (via the Hub)', link: '/hub/remote-access' },
            { text: 'Share with Friends', link: '/hub/share-with-friends' },
            { text: 'Library Sharing', link: '/hub/library-sharing' },
            { text: 'Invite Links', link: '/hub/invite-links' },
            { text: 'Media Requests', link: '/hub/requests' },
            { text: 'Self-Host the Hub', link: '/hub/self-host-the-hub' },
          ]
        }
      ],
      '/plugins/': [
        {
          text: 'Plugins',
          items: [
            { text: 'Install from Catalog', link: '/plugins/install-from-catalog' },
            { text: 'Install from URL', link: '/plugins/install-from-url' },
            { text: 'Managing Plugins (Admin UI)', link: '/plugins/admin-management' },
            { text: 'Plugin Catalog', link: '/plugins/plugin-catalog' },
            { text: 'Trusted Plugin List', link: '/plugins/trusted-plugin-list' },
          ]
        },
        {
          text: 'Building Plugins',
          items: [
            { text: 'Plugin SDK', link: '/dev/plugin-sdk' },
            { text: 'Plugin Developer Guide', link: '/plugins/developer-guide' },
            { text: 'Plugin Manifest', link: '/plugins/manifest' },
            { text: 'Auth Providers', link: '/plugins/auth-providers' },
          ]
        }
      ],
      '/integrations/': [
        {
          text: 'Integrations',
          items: [
            { text: 'Last.fm Scrobbling', link: '/integrations/lastfm' },
            { text: 'Trakt.tv', link: '/integrations/trakt' },
            { text: 'MCP (Model Context Protocol)', link: '/integrations/mcp' },
          ]
        }
      ],
      '/security/': [
        {
          text: 'Security',
          items: [
            { text: 'Vulnerability Disclosure', link: '/security/vulnerability-disclosure' },
            { text: 'Passkeys', link: '/security/passkeys' },
            { text: 'SSO (OIDC, LDAP & GitHub)', link: '/security/sso-oidc-ldap' },
            { text: 'Signed Media URLs', link: '/security/signed-media-urls' },
            { text: 'Hardening Checklist', link: '/security/hardening' },
          ]
        }
      ]
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/detain/phlix-docs' }
    ],
    footer: {
      message: 'BSD-3-Clause',
      copyright: 'Copyright 2026 Phlix contributors'
    },
    search: {
      provider: 'local'
    }
  },
  markdown: {
    theme: {
      light: 'github-light',
      dark: 'github-dark'
    },
    // phlix-docs-065 (round-1 cure): VitePress's own `table_open` rule
    // (chunk-D3CUZ4fa.js:35735) hard-codes `<table tabindex="0">` on every
    // rendered table. Inside a static `.table-scroll` region div — which
    // already carries role="region" + aria-label + tabindex="0" from the
    // markdown source — that is a second tab stop scrolling the same content,
    // and the runtime strip in theme/index.ts cannot catch it (the content
    // subtree is re-created after the mount pass runs, so the SSR attribute
    // survives on the node in the final DOM). Drop the attribute at render
    // time for those tables only; `md.config` runs after the built-in plugins
    // have installed their rules, so this replaces theirs.
    config: (md) => {
      md.renderer.rules.table_open = (tokens, idx, opts, env, self) =>
        insideStaticTableScroll(tokens as { type: string; content: string }[], idx)
          ? '<table>\n'
          : '<table tabindex="0">\n'
    },
    // Shiki doesn't bundle grammars for these fence languages; alias each to
    // the closest bundled grammar so highlighting works and the
    // "language not loaded, falling back to txt" build warnings go away.
    languageAlias: {
      env: 'dotenv',        // dotenv is the real id for .env files
      brightscript: 'vb',   // BrightScript is BASIC-like → Visual Basic grammar
      smarty: 'twig',       // Smarty templates ≈ Twig's {…} delimited syntax
      caddy: 'nginx'        // Caddyfile ≈ nginx-style web-server config directives
    }
  },
  // Sitemap (S-docs-20, phlix-docs-020/051/093): the site published no
  // sitemap.xml at all — VitePress emits one only when `sitemap.hostname` is
  // set (a silent early-return otherwise, verified against the v1.6.4
  // source). SITE_HOSTNAME already carries the base per the generator rule;
  // <lastmod> tags come free from `lastUpdated: true` above.
  sitemap: {
    hostname: SITE_HOSTNAME,
    // Noindex stubs (docs/dlna.md today) must never be submitted: a <loc> for
    // a url whose own head says robots noindex is a crawler instruction and a
    // sitemap entry disagreeing (phlix-docs-044 / S-docs-35). Item urls here
    // are the same srcDir-relative paths the generator feeds SitemapStream —
    // the hostname is joined later — so NOINDEX_URL_PATHS matches them exactly.
    transformItems: (items) =>
      items.filter((item) => !NOINDEX_URL_PATHS.has(item.url)),
  },
  // Per-page social/SEO head layer (S-docs-20). VitePress ships only
  // <meta name="description"> — og:/twitter:/canonical and JSON-LD were never
  // emitted, so shared links rendered as text-only cards and crawlers had no
  // canonical url to prefer. The hook runs only in the static build (never
  // dev), receives { pageData }, and the returned entries are merged into the
  // page head automatically.
  //
  // og:image points at the committed apple-touch-icon raster — a file that
  // actually ships today, so the property never dangles. A dedicated
  // 1200x630 social capture stays OWED to S-docs-40; its no-capture owner
  // ruling is precisely why this lane may not fabricate a screenshot to hang
  // on og:image, and registering the debt beats emitting a dead or invented
  // url. The debt is actionable, not just noted: scripts/screenshots.manifest.mjs
  // carries the capture's size and path, and `npm run docs:capture` on a
  // capture-ready host flips this literal to images/og-hero.png (test pins
  // included) while the capture stays absent here.
  transformHead({ pageData }) {
    // The error page is the "404.md" render slot: with no custom docs/404.md
    // the build substitutes its notFoundPageData (relativePath "404.md",
    // isNotFound: true — verified against the installed vitepress 1.6.4
    // source 2026-12-10; an r1 review convicted this lane's earlier claim
    // that the 404 arrives with an empty relativePath — that describes
    // filePath, never relativePath), and a custom docs/404.md would still be
    // served at 404.html. A 404 must never advertise itself as canonical or
    // indexable, so every render of that slot gets no meta layer. The empty
    // arm stays as a pure defensive guard: no 1.6.4 build path passes an
    // empty relativePath, and one would collapse to the site-root url and
    // collide with the real index page's canonical.
    if (
      pageData.isNotFound ||
      pageData.relativePath === '404.md' ||
      !pageData.relativePath
    )
      return []

    // Same url shape the sitemap generator emits (index.md collapses to its
    // directory; .md becomes .html because cleanUrls is false), so canonical
    // and <loc> can never disagree.
    const urlPath = pageData.relativePath
      .replace(/(^|\/)index\.md$/, '$1')
      .replace(/\.md$/, '.html')

    // A noindex redirect stub must not advertise itself (phlix-docs-062 /
    // S-docs-42): a canonical + JSON-LD kit on a tombstone page is the same
    // self-contradicting posture the sitemap filter below removes its <loc>
    // for — the page's own head tells crawlers to skip it while the head kit
    // tells them it is the preferred url. NOINDEX_URL_PATHS is the single
    // scan both legs share, so the skip is generic: the next noindex stub
    // added under docs/ loses its head kit from its first build too.
    if (NOINDEX_URL_PATHS.has(urlPath)) return []

    const pageUrl = SITE_HOSTNAME + urlPath

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: pageData.title,
      description: pageData.description,
      url: pageUrl,
      inLanguage: 'en-US',
      isPartOf: { '@type': 'WebSite', name: 'Phlix', url: SITE_HOSTNAME },
      publisher: {
        '@type': 'Organization',
        name: 'Phlix',
        url: SITE_HOSTNAME,
        sameAs: 'https://github.com/detain/phlix-docs',
      },
    }

    return [
      ['link', { rel: 'canonical', href: pageUrl }],
      ['meta', { property: 'og:title', content: pageData.title }],
      ['meta', { property: 'og:description', content: pageData.description }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:url', content: pageUrl }],
      ['meta', { property: 'og:site_name', content: 'Phlix' }],
      ['meta', { property: 'og:image', content: SITE_HOSTNAME + 'apple-touch-icon.png' }],
      ['meta', { name: 'twitter:card', content: 'summary' }],
      ['meta', { name: 'twitter:title', content: pageData.title }],
      ['meta', { name: 'twitter:description', content: pageData.description }],
      [
        'script',
        { type: 'application/ld+json' },
        // \u003c stays valid JSON after parse and prevents a `</script>`
        // sequence in authored text from closing the inline tag early.
        JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
      ],
    ]
  },
  // Home title composition (phlix-docs-062 / S-docs-42). VitePress appends
  // ` | <site title>` to every page title when no titleTemplate is set
  // (createTitleTemplate, verified against the installed 1.6.4 chunk), and
  // docs/index.md's frontmatter title already carries the full keyword
  // string — so the homepage rendered "Phlix — self-hosted media server for
  // movies, TV, music, photos & home videos | Phlix": the brand duplicated
  // at both ends of one title tag. A site-level `titleTemplate: false` is
  // not the fix: it strips the brand suffix from EVERY page, and the
  // per-page suffix is the point of the site title. The hook drops the
  // template on the homepage slot only — pageData.titleTemplate feeds
  // createTitle through the same resolver (verified against the same
  // source), so the built home <title> renders single-branded while every
  // other page keeps its ` | Phlix` suffix.
  transformPageData(pageData) {
    if (pageData.relativePath === 'index.md') return { titleTemplate: false }
  },
  cleanUrls: false,
  // `docs/old/` is a scratch archive of superseded planning notes. It is
  // gitignored (the `docs/old/` entry at .gitignore:16) and untracked, so
  // `actions/checkout` never materialises it and the PUBLISHED site has never
  // contained those pages —
  // this exclusion is therefore not a fix to what ships.
  //
  // What it does fix is the local-vs-CI divergence. On a developer machine the
  // archive is present (its file count varies per machine), VitePress happily
  // builds whatever is there, and every locally measured figure silently
  // disagrees with CI, with the anchor gate's link corpus inflated to match.
  // That gap has already cost review time. The exact pair this comment used to
  // quote — "159 pages locally vs 157 in a clean checkout", over "two files" —
  // had rotted within months of being written: prose corpus counts decay
  // (phlix-docs-089 / S-docs-55), which is why they no longer live here. The
  // divergence this exclusion removes is structural, not numeric; excluding
  // the directory makes a local `npm run docs:build` produce the same corpus
  // CI does.
  //
  // Corpus authority is the build gate, not this comment: the anchor gate
  // fails below its `--min-pages` build-corpus floor (default 150 — see
  // scripts/check-anchor-links.mjs). For context only, measured 2026-12-03:
  // 169 tracked .md sources under `docs/`, and 170 emitted .html from a full
  // clean build (169 content pages plus VitePress's generated `404.html`). If
  // a future figure and the floor disagree, the floor is right.
  //
  // Scoped deliberately to `old/**` only. This used to carry a second
  // sentence explaining why `archive/` — a directory at the repository root,
  // outside VitePress's `docs` srcDir — needed no entry here. That dir was
  // deleted at bda9821 (2026-12-01, phlix-docs-058: internal coordinator
  // transcripts publishing open-defect intel on a public repo), so the note
  // described a path that no longer exists; it is gone rather than
  // reworded. `docs/old/` is the only scratch tree the build can reach.
  // No live page links into `old/**` (re-verified 2026-12-03 against both
  // the markdown source and the emitted HTML), so excluding it creates no
  // dead links for the anchor gate to trip over.
  srcExclude: ['old/**'],
  ignoreDeadLinks: false
})
