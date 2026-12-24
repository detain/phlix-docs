/**
 * Tests for VitePress site configuration.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { existsSync, readFileSync, readdirSync } from 'fs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const configPath = join(__dirname, '../docs/.vitepress/config.ts')

describe('VitePress Configuration', () => {
  it('config file exists and is readable', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toBeTruthy()
    expect(configContent.length).toBeGreaterThan(0)
  })

  it('config contains required VitePress imports', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("import { defineConfig } from 'vitepress'")
  })

  it('config exports a default configuration', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('export default defineConfig')
  })

  it('config has valid site title', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("title: 'Phlix'")
  })

  it('config has valid description', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('description:')
    expect(configContent).toContain('Phlix Media Server')
  })

  it('config has base path set correctly', async () => {
    // Rotated for S-docs-20: base now reads from the hoisted SITE_BASE
    // constant (the single source shared by the sitemap hostname, the
    // canonical/og:url layer, and the redirect-stub targets), so the text
    // pin moved to the constant and the resolved config pins the wiring.
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("const SITE_BASE = '/phlix-docs/'")
    expect(configContent).toContain('base: SITE_BASE')
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    expect(configModule.default.base).toBe('/phlix-docs/')
  })

  it('config has themeConfig with navigation', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('themeConfig')
    expect(configContent).toContain('nav:')
    expect(configContent).toContain('Install')
    expect(configContent).toContain('FAQ')
    expect(configContent).toContain('Get Started')
  })

  it('config has sidebar configuration', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('sidebar:')
  })

  it('config has social links with github', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('socialLinks:')
    expect(configContent).toContain('github')
    expect(configContent).toContain('https://github.com/detain/phlix-docs')
  })

  it('config has footer configuration', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('footer:')
    expect(configContent).toContain('BSD-3-Clause')
  })

  it('config has dark mode switch enabled', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('appearance: true')
  })

  it('config has local search provider', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('search:')
    expect(configContent).toContain("provider: 'local'")
  })

  it('config has markdown configuration with theme', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('markdown:')
    expect(configContent).toContain('github-light')
    expect(configContent).toContain('github-dark')
  })

  it('config has language aliases for syntax highlighting', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('languageAlias:')
    expect(configContent).toContain('env:')
    expect(configContent).toContain('dotenv')
    expect(configContent).toContain('brightscript:')
    expect(configContent).toContain('smarty:')
    expect(configContent).toContain('caddy:')
  })

  it('config has cleanUrls disabled', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('cleanUrls: false')
  })

  it('config has ignoreDeadLinks set to false', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('ignoreDeadLinks: false')
  })

  it('nav contains expected menu items', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    const navItems = [
      'Install',
      'FAQ',
      'Get Started',
      'Libraries',
      'Clients',
      'Advanced',
      'Developers',
      'Reference',
      'Integrations',
      'Security',
      'Privacy & Security',
      'Admin',
      'Hub Admin'
    ]
    navItems.forEach(item => {
      expect(configContent).toContain(`text: '${item}'`)
    })
  })

  it('nav splits the two developer trees by audience', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    // 'Developers' lands the task-oriented API guide, 'Engineering' lands
    // the internals docs. One mixed label pointing at a single deep page of
    // either tree is the audience-confusion defect this pins against.
    expect(configContent).toContain("{ text: 'Developers', link: '/developers' }")
    expect(configContent).toContain("{ text: 'Engineering', link: '/dev' }")
    expect(configContent).not.toContain("{ text: 'Developers', link: '/dev/architecture-server' }")
  })

  it('sidebar has installation section with linux link', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/install/'")
    expect(configContent).toContain("text: 'Installation'")
    expect(configContent).toContain("text: 'Linux'")
    expect(configContent).toContain("link: '/install/linux'")
  })

  it('sidebar has libraries section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/libraries/'")
    // The /libraries landing page (docs/libraries.md) does not match the
    // trailing-slash '/libraries/' key, so per the section-landing rule in
    // config.ts it needs its own bare '/libraries' key. Pin the key form
    // (regex, not the substring "'/libraries'") because the existing
    // link: '/libraries' row already contains that bare substring.
    expect(configContent).toMatch(/'\/libraries':\s*\[/)
    expect(configContent).toMatch(/text: 'Libraries',\s*\n\s*link: '\/libraries'/)
    expect(configContent).toContain("text: 'Movies Library'")
    expect(configContent).toContain("text: 'TV Shows'")
    expect(configContent).toContain("text: 'Music Library'")
  })

  it('sidebar has clients section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/clients/'")
    expect(configContent).toContain("text: 'Clients'")
    expect(configContent).toContain("text: 'Mobile App'")
    expect(configContent).toContain("text: 'Web Portal'")
  })

  it('sidebar has advanced section with hardware transcoding', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/advanced/'")
    expect(configContent).toContain("text: 'Advanced'")
    expect(configContent).toContain("text: 'Hardware Transcoding'")
    expect(configContent).toContain("text: 'Live TV & DVR'")
    expect(configContent).toContain("'/advanced/appearance'")
    expect(configContent).toContain("'/advanced/device-sessions'")
  })

  it('sidebar has reference section with environment variables', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/reference/'")
    expect(configContent).toContain("text: 'Reference'")
    expect(configContent).toContain("text: 'Environment Variables'")
    expect(configContent).toContain("text: 'Config Files'")
    expect(configContent).toContain("text: 'CLI'")
  })

  it('sidebar has dev section with architecture docs', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/dev/'")
    expect(configContent).toContain("text: 'Architecture'")
    expect(configContent).toContain("text: 'Server Architecture'")
    expect(configContent).toContain("text: 'Plugin SDK'")
  })

  it('sidebar has hub-admin section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/hub-admin/'")
    expect(configContent).toContain("text: 'Hub Admin'")
    expect(configContent).toContain("text: 'Overview'")
    expect(configContent).toContain("text: 'Admin Console'")
  })

  it('sidebar has hub section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/hub/'")
    expect(configContent).toContain("text: 'Hub'")
    expect(configContent).toContain("text: 'What is the Hub'")
    expect(configContent).toContain("text: 'Relay Internals'")
  })

  it('sidebar has integrations section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/integrations/'")
    expect(configContent).toContain("text: 'Integrations'")
    expect(configContent).toContain("text: 'Last.fm Scrobbling'")
  })

  it('sidebar has security section with passkeys', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/security/'")
    expect(configContent).toContain("text: 'Security'")
    expect(configContent).toContain("text: 'Passkeys'")
    expect(configContent).toContain("text: 'SSO")
  })

  it('sidebar has admin section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/admin/'")
    expect(configContent).toContain("text: 'Server Admin'")
    expect(configContent).toContain("text: 'Webhooks'")
    expect(configContent).toContain("text: 'User Management'")
  })

  it('sidebar has plugins section and admin Plugins row', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/plugins/'")
    expect(configContent).toContain("text: 'Building Plugins'")
    expect(configContent).toContain("{ text: 'Plugins', link: '/plugins/admin-management' }")
    expect(configContent).toContain("{ text: 'Plugins', link: '/plugins/install-from-catalog' }")
  })

  it('sidebar has troubleshooting section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/troubleshooting'")
    expect(configContent).toContain("text: 'Troubleshooting'")
  })

  it('sidebar has privacy-security section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/privacy-security'")
    expect(configContent).toContain("text: 'Privacy & Security'")
  })

  it('sidebar has faq section', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("'/faq'")
    expect(configContent).toContain("text: 'FAQ'")
  })

  it('all nav links are properly formatted', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    const navLinkRegex = /\{ text: '[^']+', link: '[^']+' \}/g
    const matches = configContent.match(navLinkRegex)
    expect(matches).toBeTruthy()
    expect(matches!.length).toBeGreaterThan(0)
  })

  it('head includes favicon configuration', () => {
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain('head:')
    expect(configContent).toContain('rel:')
    expect(configContent).toContain('icon')
  })

  it('head ships base-prefixed raster favicon and apple-touch-icon hrefs with matching files', () => {
    // The emoji SVG data-URI favicon alone is a Safari/iOS gap: raster
    // fallbacks must be listed and the PNGs must actually exist under
    // docs/public/ (VitePress copies that directory verbatim, and does not
    // base-prefix head hrefs, so the /phlix-docs/ prefix is written by hand).
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("type: 'image/png'")
    expect(configContent).toContain("href: '/phlix-docs/favicon.png'")
    expect(configContent).toContain("rel: 'apple-touch-icon'")
    expect(configContent).toContain("href: '/phlix-docs/apple-touch-icon.png'")
    expect(existsSync(join(__dirname, '../docs/public/favicon.png'))).toBe(true)
    expect(existsSync(join(__dirname, '../docs/public/apple-touch-icon.png'))).toBe(true)
  })

  // Sidebar census (phlix-docs-054). This is the ONE authority on which sidebar
  // keys must exist, asserted against the RESOLVED config object. The per-
  // section pins above text-grep config.ts, and a text-grep is false-green
  // prone by the same reasoning the srcExclude note in config.import.test.ts
  // records: a key deleted from the sidebar object but surviving as a string
  // anywhere in the file (a comment, a nav row, a leaf link) keeps those greps
  // green. Before this census nothing pinned the full key set at all — the
  // '/first-run', '/adding-people', '/player/' and '/glossary' trees were
  // deletable without reddening CI.
  //
  // Roster measured from Object.keys(themeConfig.sidebar) of the live import at
  // tip 9e7b7ac (2026-12-01): 26 keys, including the post-fix set the sidebar
  // steps landed (the section-landing bare keys and the Getting Started pair).
  // Compared as a SET (both sides sorted): VitePress picks each page's tree by
  // longest-prefix match, so the authoring order of the keys in config.ts
  // carries no meaning — the membership is the contract. Adding, renaming or
  // deleting a sidebar key therefore must update this list deliberately; that
  // forced deliberation is the entire point of freezing it.
  it('resolved sidebar keys deep-equal the frozen roster', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const sidebarKeys: string[] = Object.keys(configModule.default.themeConfig.sidebar)
    expect(sidebarKeys.sort()).toEqual([
      '/adding-people',
      '/admin/',
      '/advanced/',
      '/clients/',
      '/dev',
      '/dev/',
      '/developers',
      '/developers/',
      '/faq',
      '/first-run',
      '/glossary',
      '/hub',
      '/hub-admin',
      '/hub-admin/',
      '/hub/',
      '/install/',
      '/integrations/',
      '/libraries',
      '/libraries/',
      '/player/',
      '/plugins/',
      '/privacy-security',
      '/reference',
      '/reference/',
      '/security/',
      '/troubleshooting',
    ])
  })

  // ── S-docs-20: sitemap + OG/canonical/JSON-LD meta layer ──────────────

  it('enables sitemap generation with the base-appended hostname', async () => {
    // VitePress 1.6 emits sitemap.xml only when sitemap.hostname is set, and
    // it does NOT prepend `base` to the emitted urls (verified against the
    // v1.6.4 generateSitemap source), so the hostname must carry the base —
    // without it every <loc> would point off-site at detain.github.io root.
    const configContent = readFileSync(configPath, 'utf-8')
    expect(configContent).toContain("const SITE_HOSTNAME = 'https://detain.github.io/phlix-docs/'")
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    expect(configModule.default.sitemap.hostname).toBe('https://detain.github.io/phlix-docs/')
  })

  it('transformHead emits the canonical + OG + Twitter + JSON-LD layer per page', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const head = await configModule.default.transformHead({
      pageData: {
        relativePath: 'dev/relay/tunnel.md',
        title: 'Tunnel',
        description: 'How the hub tunnel frames flow.',
      },
    })
    const find = (tag: string, match: (props: any) => boolean) =>
      head.find((entry: any) => entry[0] === tag && match(entry[1]))
    const pageUrl = 'https://detain.github.io/phlix-docs/dev/relay/tunnel.html'
    expect(find('link', (p) => p.rel === 'canonical' && p.href === pageUrl)).toBeTruthy()
    for (const [property, content] of [
      ['og:title', 'Tunnel'],
      ['og:description', 'How the hub tunnel frames flow.'],
      ['og:type', 'website'],
      ['og:url', pageUrl],
      ['og:site_name', 'Phlix'],
    ]) {
      expect(find('meta', (p) => p.property === property && p.content === content)).toBeTruthy()
    }
    // og:image must name a file that actually ships (the 1200x630 capture
    // stays owed to S-docs-40's no-capture ruling — the property may point
    // at a committed raster, never at a dangling or invented url).
    expect(
      find('meta', (p) => p.property === 'og:image' && p.content === 'https://detain.github.io/phlix-docs/apple-touch-icon.png')
    ).toBeTruthy()
    expect(existsSync(join(__dirname, '../docs/public/apple-touch-icon.png'))).toBe(true)
    expect(find('meta', (p) => p.name === 'twitter:card' && p.content === 'summary')).toBeTruthy()
    const script = find('script', (p) => p.type === 'application/ld+json')
    expect(script).toBeTruthy()
    const json = JSON.parse(script[2])
    expect(json['@type']).toBe('WebPage')
    expect(json.url).toBe(pageUrl)
    expect(json.inLanguage).toBe('en-US')
    expect(json.publisher['@type']).toBe('Organization')
  })

  it('transformHead collapses index pages exactly like the sitemap generator', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const canonicalOf = async (relativePath: string) => {
      const head = await configModule.default.transformHead({
        pageData: { relativePath, title: 't', description: 'd' },
      })
      return head.find((entry: any) => entry[0] === 'link' && entry[1].rel === 'canonical')[1].href
    }
    expect(await canonicalOf('dev/relay/index.md')).toBe('https://detain.github.io/phlix-docs/dev/relay/')
    expect(await canonicalOf('index.md')).toBe('https://detain.github.io/phlix-docs/')
  })

  it('transformHead skips the 404 error page on the payload vitepress actually passes', async () => {
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    // Real cure proof (FIX-docs r1 MAJOR): vitepress 1.6.4 renders the error
    // page through the "404.md" slot with notFoundPageData — relativePath
    // "404.md" + isNotFound: true, verified against the installed generator
    // source. The pre-cure build emitted a bogus canonical/og/ld+json set on
    // dist/404.html; the pin below is anchored to that real shape, not to a
    // fabricated empty path.
    const generated404 = await configModule.default.transformHead({
      pageData: {
        relativePath: '404.md',
        filePath: '',
        title: '404',
        description: 'Not Found',
        headers: [],
        frontmatter: { sidebar: false, layout: 'page' },
        lastUpdated: 0,
        isNotFound: true,
      },
    })
    expect(generated404).toEqual([])
    // A custom docs/404.md (same slot, isNotFound absent) is still the 404
    // page at 404.html — skipped too.
    const custom404 = await configModule.default.transformHead({
      pageData: { relativePath: '404.md', title: 'Custom 404', description: 'd' },
    })
    expect(custom404).toEqual([])
    // Defensive arm pinned for guard legitimacy ONLY: no 1.6.4 build path
    // passes an empty relativePath; if one ever did, the url derivation
    // would collapse onto the site root and collide with the index page's
    // canonical, so it must return the empty head. This is not the 404
    // mechanism — the pins above are.
    const emptyPath = await configModule.default.transformHead({
      pageData: { relativePath: '', title: 't', description: 'd' },
    })
    expect(emptyPath).toEqual([])
    // Anti-over-skip: a CONTENT page that merely ends in 404.md (nested in a
    // directory, rendered at dev/relay/404.html as a real page) must still
    // get the layer — pins strict slot equality, so an endsWith-style drift
    // would redden here.
    const content = await configModule.default.transformHead({
      pageData: { relativePath: 'dev/relay/404.md', title: 't', description: 'd' },
    })
    expect(content.some((entry: any) => entry[0] === 'link' && entry[1].rel === 'canonical')).toBe(true)
  })

  // ── S-docs-53: redirect stubs for historically-moved slugs ────────────

  it('every historically-moved slug ships a meta-refresh stub at its old url', async () => {
    // The roster in config.ts and the files in docs/public are ONE contract:
    // an entry without its stub file (dead old url), a stub whose refresh
    // target drifted from the roster, or a target whose source page was
    // deleted all fail here.
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const base: string = configModule.default.base
    const roster: Record<string, string> = configModule.MOVED_SLUG_REDIRECTS
    // Roster size is the churn census from git (vanished tracked .md paths
    // minus docs/old, paired 1:1 with the rename records, 2026-12-10;
    // re-derived 2026-12-24 with --no-renames, which counts both urls of the
    // 2026-11-06 /clients → /developers relocation, +S-docs-013's retirement
    // of the brief page +S-docs-001's unstubbed live-relay retirement):
    // adding or retiring a moved slug must edit this number and the roster
    // together — the deliberation is the point.
    expect(Object.keys(roster).length).toBe(9)
    for (const [oldPath, newPath] of Object.entries(roster)) {
      const stubFile = join(__dirname, '../docs/public', `${oldPath}.html`)
      expect(existsSync(stubFile), `missing redirect stub for ${oldPath}`).toBe(true)
      const stub = readFileSync(stubFile, 'utf-8')
      expect(stub).toContain(`<meta http-equiv="refresh" content="0;url=${base}${newPath}.html" />`)
      expect(stub).toContain('<meta name="robots" content="noindex" />')
      // The stub's anchor+refresh target must be a real source page.
      expect(
        existsSync(join(__dirname, '../docs', `${newPath}.md`)),
        `redirect target ${newPath} has no source page`
      ).toBe(true)
    }
    // The files on disk must never outgrow the roster in either direction.
    const stubsOnDisk: string[] = []
    const collect = (dir: string, prefix = '') => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) collect(join(dir, entry.name), rel)
        else if (rel.endsWith('.html')) stubsOnDisk.push(rel.replace(/\.html$/, ''))
      }
    }
    collect(join(__dirname, '../docs/public'))
    expect(stubsOnDisk.sort()).toEqual(Object.keys(roster).sort())
  })

  // ── S-docs-42: SEO layer gaps (phlix-docs-062) ────────────────────────

  it('ships a robots.txt with an allow-all policy and the sitemap pointer', async () => {
    // VitePress emits no robots.txt, so the file is a hand-shipped public/
    // asset. The site publishes sitemap.xml (S-docs-20) and marks its
    // tombstones noindex per page (docs-authoring rule), so an explicit
    // allow-all + sitemap declaration is what makes the policy readable to
    // a crawler that never loads a page.
    const robotsPath = join(__dirname, '../docs/public/robots.txt')
    expect(existsSync(robotsPath), 'docs/public/robots.txt missing').toBe(true)
    const robots = readFileSync(robotsPath, 'utf-8')
    expect(robots).toMatch(/^User-agent: \*$/m)
    expect(robots).toMatch(/^Allow: \/$/m)
    // The sitemap line must name the SAME origin the build publishes under:
    // public/ ships verbatim with no build-time generation (the S-docs-53
    // posture), so the url is written by hand and pinned here against the
    // resolved hostname — a site move that forgets robots.txt reddens.
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const host: string = configModule.default.sitemap.hostname
    expect(robots).toContain(`Sitemap: ${host}sitemap.xml`)
  })

  it('transformHead emits no canonical/JSON-LD kit on a noindex stub page', async () => {
    // phlix-docs-062: the redirect stub's own <head> tells crawlers to skip
    // it, so shipping a self-referential canonical + WebPage JSON-LD on top
    // is the same contradiction the sitemap filter removes its <loc> for.
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    const stubHead = await configModule.default.transformHead({
      pageData: {
        relativePath: 'dlna.md',
        title: 'DLNA / Digital Living Network Alliance',
        description: 'This guide has moved.',
      },
    })
    expect(stubHead).toEqual([])
    // Anti-over-skip: the skip keys off the noindex scan, not the filename —
    // the advanced/dlna canonical it points readers to is a real page and
    // must keep the full layer.
    const real = await configModule.default.transformHead({
      pageData: { relativePath: 'advanced/dlna.md', title: 'DLNA Server', description: 'd' },
    })
    expect(real.some((e: any) => e[0] === 'link' && e[1].rel === 'canonical')).toBe(true)
    expect(real.some((e: any) => e[0] === 'script' && e[1].type === 'application/ld+json')).toBe(true)
  })

  it('the noindex skip is generic: it reads the same scan the sitemap filter uses', () => {
    // Both legs consume one NOINDEX_URL_PATHS walk, so a stub added tomorrow
    // loses its <loc> AND its head kit with no config edit. Pin that the
    // head skip is expressed as a lookup on that shared set rather than a
    // hardcoded page list.
    const configContent = readFileSync(configPath, 'utf-8')
    // Anchor the head-hook body on its DECLARATION, not the bare word: the
    // redirect-stub docblock above mentions transformPageData in prose, so a
    // plain indexOf finds that and slices an empty region.
    const headBody = configContent.slice(
      configContent.indexOf('transformHead({ pageData })'),
      configContent.indexOf('transformPageData(pageData)')
    )
    expect(headBody).toMatch(/NOINDEX_URL_PATHS\.has\(/)
    expect(configContent).toMatch(/transformItems: \(items\) =>\s*\n\s*items\.filter\(\(item\) => !NOINDEX_URL_PATHS\.has\(item\.url\)\)/)
  })

  it('the homepage drops the titleTemplate so its title renders single-branded', async () => {
    // phlix-docs-062: with no template VitePress appends ` | <site title>` to
    // every page title, and docs/index.md's frontmatter title already carries
    // the full keyword string — the home tab read "Phlix — … | Phlix".
    const configModule = (await import('../docs/.vitepress/config.ts')) as any
    expect(typeof configModule.default.transformPageData).toBe('function')
    expect(configModule.default.transformPageData({ relativePath: 'index.md', title: 't' })).toEqual({
      titleTemplate: false,
    })
    // Every other page keeps the branded suffix: that is what the site title
    // is for, so the fix must be homepage-scoped, not a site-level false.
    expect(configModule.default.transformPageData({ relativePath: 'faq.md', title: 't' })).toBeUndefined()
    expect(configModule.default.transformPageData({ relativePath: 'dev/relay/index.md', title: 't' })).toBeUndefined()
    // A site-level template must not be set either: `false` here only wins
    // over the appended suffix because nothing else supplies a template.
    expect(configModule.default.titleTemplate).toBeUndefined()
  })
})
