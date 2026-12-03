/**
 * VitePress site configuration.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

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
    { text: 'Live Relay', link: '/developers/live-relay' },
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

export default defineConfig({
  title: 'Phlix',
  // Site-level fallback ONLY. Every docs page must carry its own unique
  // `description:` frontmatter (phlix-docs-021: one shared meta description
  // made ~96 nav entries show the same search snippet). The pair of guards
  // in tests/page-meta.test.ts — source frontmatter + built-HTML meta tags —
  // keeps any page from shipping on this line.
  description: 'Phlix Media Server documentation — end-user, developer, and hub-admin guides',
  base: '/phlix-docs/',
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
            { text: 'Services', link: '/admin/services' },
            { text: 'Integrations', link: '/admin/integrations' },
            { text: 'Remote Access (port forwarding)', link: '/admin/remote-access' },
            { text: 'DLNA Server', link: '/admin/dlna-server' },
            { text: 'Live TV', link: '/admin/live-tv' },
            { text: 'Backup', link: '/admin/backup' },
            { text: 'Plugins', link: '/plugins/admin-management' },
            { text: 'Webhooks', link: '/admin/webhooks' },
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
      // The "Client Integration Briefs" group holds hand-off specs for client
      // builders — engineering-facing documents that sit in this tree, not in
      // the consumer /clients/ sidebar readers browse.
      '/developers/': [
        { text: 'Developer Docs', link: '/developers' },
        streamingProvidersGroup,
        {
          text: 'Client Integration Briefs',
          items: [
            { text: 'Skip Button Integration Brief', link: '/developers/skip-button-integration-brief' },
          ]
        }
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
  // Scoped deliberately to `old/**` only. `archive/` sits at the repository
  // root, outside VitePress's `docs` srcDir, so it is already unreachable by
  // the build and needs no exclusion. No live page links into `old/**`
  // (re-verified 2026-12-03 against both the markdown source and the emitted
  // HTML), so excluding it creates no dead links for the anchor gate to trip
  // over.
  srcExclude: ['old/**'],
  ignoreDeadLinks: false
})
