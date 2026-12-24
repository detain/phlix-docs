---
title: Contributing to Phlix
description: Everything needed to contribute across the Phlix repositories — server, hub, clients, and plugins
---

# Contributing to Phlix

Everything you need to contribute across all Phlix repositories — server, hub, clients, and plugins.

## TL;DR

```bash
# Clone the repos you need — HTTPS works anonymously (full list below)
for r in phlix-server phlix-hub phlix-shared phlix-ui phlix-contracts \
         phlix-syncplay phlix-tokens phlix-mobile-client phlix-tizen-client \
         phlix-roku-client phlix-windows-client phlix-console-client; do
  git clone https://github.com/detain/$r.git
done

# Before the server or hub will boot, you need three things the commands
# below assume:
#   1. PHP 8.3+ with Composer.
#   2. A running MySQL/MariaDB. The migrations create the tables, but a
#      database server is a prerequisite, not something setup starts for you.
#      Defaults target the `phlix` user and `phlix` database on 127.0.0.1;
#      the Hub uses the `phlix_hub` user and database.
#   3. Exported environment — there is no .env loader. Boot refuses to run
#      without a JWT secret (`JWT_SECRET` for the server, `HUB_JWT_SECRET`
#      for the Hub) and the database password (`DB_PASSWORD` /
#      `HUB_DB_PASSWORD`). Full census: docs/reference/env-vars.md.
export JWT_SECRET="$(openssl rand -hex 32)"
export DB_PASSWORD="the password you gave the phlix MySQL user"

# Server dev setup (needs the MySQL + env above)
cd phlix-server && composer install && php scripts/run-migrations.php && php start.php start

# Hub dev setup (needs its own database and the HUB_* vars, same pattern)
cd phlix-hub && composer install && php start.php start

# UI library (design system shipped into the server/hub SPAs and two clients)
cd phlix-ui && npm install && npm run dev

# Mobile/Windows clients
cd phlix-mobile-client && npm install
cd phlix-windows-client && npm install
```

Branch → commit → PR → squash-merge → delete. PSR-12, phpstan level 9, all PHPUnit tests must pass.

---

## Cloning all repositories

Phlix is split across many small repositories under the
[`detain` GitHub account](https://github.com/detain?tab=repositories&q=phlix).
The table below names every component this site documents.

| Repository | Language / stack | What it runs |
|-----------|-----------------|---------------|
| [`phlix-server`](https://github.com/detain/phlix-server) | PHP 8.3+, Workerman 5 | Media server (HTTP, WS, HLS, DLNA, LiveTV) |
| [`phlix-hub`](https://github.com/detain/phlix-hub) | PHP 8.3+, Workerman 5 | Hub orchestration (pairing, relay tunnel) |
| [`phlix-shared`](https://github.com/detain/phlix-shared) | PHP 8.3+ | Shared types, DTOs, event classes |
| [`phlix-ui`](https://github.com/detain/phlix-ui) | TypeScript / Vue 3 | Shared design system + web app shell (the portal embedded by server and hub) |
| [`phlix-contracts`](https://github.com/detain/phlix-contracts) | TypeScript | Wire contracts: REST DTO types and the error-code registry shared by the JS clients |
| [`phlix-syncplay`](https://github.com/detain/phlix-syncplay) | TypeScript | Canonical SyncPlay wire protocol + NTP time-sync client for the JS clients |
| [`phlix-tokens`](https://github.com/detain/phlix-tokens) | TypeScript / CSS | Design tokens — single source of truth for the web theme |
| [`phlix-mobile-client`](https://github.com/detain/phlix-mobile-client) | React Native | iOS + Android mobile app |
| [`phlix-tizen-client`](https://github.com/detain/phlix-tizen-client) | JavaScript / Tizen | Samsung Tizen TV app |
| [`phlix-roku-client`](https://github.com/detain/phlix-roku-client) | BrightScript | Roku channel |
| [`phlix-windows-client`](https://github.com/detain/phlix-windows-client) | Electron | Windows desktop app |
| [`phlix-console-client`](https://github.com/detain/phlix-console-client) | PHP 8.3+ (SugarCraft) | Terminal (TUI) client — see [Console client build guide](client-console.md) |
| [`phlix-plugins`](https://github.com/detain/phlix-plugins) | JSON catalog | Default plugin catalog (`plugins.json`) the admin Plugins screen loads |
| `phlix-plugin-{trakt,lastfm,anidb,anilist,myanimelist,musicbrainz,omdb,opensubtitles}` | PHP | Metadata / provider plugins, built on the plugin SDK ([`phlix-plugin-example`](https://github.com/detain/phlix-plugin-example) is the scaffold) |
| `phlix-plugin-{arctic-jade,emerald-abyss,jade,mystic-jade,obsidian-flame,phantom-mint,phantom-violet,sample,spectral-dusk,void-bloom,volcanic-ember}-theme` | PHP + CSS | `ui-theme` plugin packages (gallery theme cards) |
| [`phlix-docs`](https://github.com/detain/phlix-docs) | Markdown / VitePress | This documentation site |
| [`phlix-devtools`](https://github.com/detain/phlix-devtools) | PHP | Scanner core for the estate CI guard-test family |
| [`phlix-testkit`](https://github.com/detain/phlix-testkit) | PHP | Test-support SSOT for `phlix-server` and `phlix-hub` (real-MySQL harness) |
| [`phlix-website`](https://github.com/detain/phlix-website) | Static site | Marketing / landing site |

```bash
# HTTPS clones work without any GitHub account; use them for the repos you need
for r in phlix-server phlix-hub phlix-shared phlix-ui phlix-contracts \
         phlix-syncplay phlix-tokens phlix-mobile-client phlix-tizen-client \
         phlix-roku-client phlix-windows-client phlix-console-client \
         phlix-plugins phlix-docs; do
  git clone "https://github.com/detain/$r.git"
done
```

To push (open a PR from a fork, or land directly if you are a collaborator),
switch the remote to its SSH form — `git remote set-url origin
git@github.com:detain/<repo>.git` — so you authenticate with your GitHub
deploy key instead of a password/HTTPS token.

---

## Development environment setup

### phlix-server

```bash
cd phlix-server
composer install
php scripts/run-migrations.php   # creates all DB tables
php start.php start             # starts the server on 0.0.0.0:8096 (defaults; PHLIX_HTTP_HOST / PHLIX_HTTP_PORT override)
```

The server uses `Workerman\MySQL\Connection` (never PDO or mysqli). All DB access goes through the connection pool. See [`docs/dev/architecture-server.md`](architecture-server.md) for the bootstrap path.

### phlix-hub

```bash
cd phlix-hub
composer install
php start.php start            # starts the Hub on 0.0.0.0:8800
```

The Hub holds server claim codes, runs heartbeat loops, multiplexes relay tunnels, and issues HS256 user-session JWTs. See [`docs/dev/architecture-hub.md`](architecture-hub.md) for internals.

::: warning Dev servers bind all interfaces
Both `php start.php start` commands listen on `0.0.0.0` by default, and on a fresh database the first account registered becomes admin (see [first boot](/hub-admin/first-boot)). On an untrusted network, bind to loopback instead: `PHLIX_HTTP_HOST=127.0.0.1` for the server, `HUB_HOST=127.0.0.1` for the Hub.
:::

### phlix-ui (shared design system)

`phlix-ui` ships the `/app` portal embedded by the server and the hub, and its
built bundle is vendored into the Tizen and Windows clients. It is distributed
as a **git-tagged dependency** (never published to npm), so a change to it ends
in a tag plus a re-vendor across every consumer — the cascade the estate
practices most.

Dev loop:

```bash
cd phlix-ui
npm install
npm run dev          # Vite dev server — primitive Gallery at http://localhost:5173/src/dev/gallery.html
npm run build        # vue-tsc typecheck + vite lib build + .d.ts emit + fonts
npm run typecheck    # vue-tsc --noEmit
npm run lint         # eslint
npm run test:run     # vitest (the CI form; npm run test is the watch form)
npm run dist:check   # fails if the committed dist/ drifted from src/
```

`dist/` is committed in the repo, so any source change runs `npm run build`
and lands the rebuilt `dist/` in the same commit; `dist:check` is the CI
diff gate.

Tag ritual: bump the `package.json` version, commit, tag `vX.Y.Z`, push the
tag. Breaking changes ship only in a new major, and every consumer pins an
exact tag. After cutting a tag, rotate the README's status stamp,
install-example pin, and bundle-size figures to it — the repo's release
checklist names all three.

Consumer re-vendor: a release is not shipped until every consumer re-pins the
new tag. They always track the same major:

| Consumer | Pin form | Re-vendor action |
| --- | --- | --- |
| `phlix-server/web-ui` | tag-archive URL in its `package.json` | bump the pin, `npm ci && npm run build` — vite writes the SPA bundle into the server's committed `public/assets/app/**`; commit the rebuilt bundle in `phlix-server` |
| `phlix-hub/web-ui` | same | same, into the hub's `public/assets/app/**` |
| `phlix-tizen-client` | `github:detain/phlix-ui#vX.Y.Z` | bump the pin and re-vendor the built bundle into the widget package |
| `phlix-windows-client` | same | bump the pin and re-vendor into the Electron `package/` |

The full contract — export surface, engine matrix, source-map posture — is in
the `phlix-ui` README.

### Mobile client (phlix-mobile-client)

```bash
cd phlix-mobile-client
npm install          # or: yarn
npx react-native start   # Metro bundler
npx react-native run-android   # Android emulator
npx react-native run-ios        # iOS simulator
```

### Windows client (phlix-windows-client)

```bash
cd phlix-windows-client
npm install          # or: yarn
npm run dev        # starts Electron with hot reload
```

### Tizen client (phlix-tizen-client)

Tizen builds require the Tizen Studio toolchain. The full build walkthrough —
toolchain setup, packaging, deployment — is on this site at
[`docs/dev/client-tizen.md`](client-tizen.md); the repo's `README.md` is the
quick reference. Do not duplicate the steps here.

### Roku client (phlix-roku-client)

Roku builds require the Roku SDK. The full build walkthrough is at
[`docs/dev/client-roku.md`](client-roku.md); the repo's `README.md` is the
quick reference. Do not duplicate the steps here.

---

## Branch naming

Use a consistent prefix so the purpose of each branch is obvious at a glance:

| Prefix | Use for |
|--------|---------|
| `feature/{slug}` | New features |
| `fix/{slug}` | Bug fixes |
| `step-{phase}.{step}-{slug}` | Phase/step deliverables (e.g. `step-n.23-contributing`, `step-c.2-hubclient`) |

Never commit directly to `master`. All work happens in feature branches.

---

## Commit format

```text
{type}: {description}
```

Types for conventional contributions:

| Type | When to use |
|------|-------------|
| `feat:` | New feature |
| `fix:` | Bug fix |
| `chore:` | Tooling, dependencies, config |
| `docs:` | Documentation only |
| `refactor:` | Code restructure without behavior change |
| `step-N.M:` | Phase/step deliverable (e.g. `step-N.23:`) |

Examples:
```text
step-N.23: add contributing guide (repo structure, dev setup, branch conventions)
fix: resolve race condition in HubClient heartbeat loop
feat: add FanartProvider for TV series artwork
docs: document DLNA ContentDirectoryBrowse response format
```

---

## Pull request process

1. **Branch** from `master`.
2. **Write** your change + tests + docs.
3. **Run locally** before pushing:
   ```bash
   ./vendor/bin/phpcs --standard=PSR12 src/
   ./vendor/bin/phpstan analyze src/ --level=9
   ./vendor/bin/phpunit
   ```
4. **Push** and open a PR. Title format: `step-N.M: {description}` for phase work.
5. **Review** — CI must be green, at least one approval required.
6. **Merge** — squash-merge preferred; branch is deleted after merge.
7. **Sync** — pull `master` locally and delete the topic branch.

---

## PHPDoc requirements

Every `public` and `protected` method must have:

```php
/**
 * @param string $mediaId  The unique media item identifier.
 * @param int    $position Ticks position in the playback stream.
 * @return array{media_id: string, user_id: string}
 * @throws InvalidArgumentException If the media ID is not found.
 */
public function getPosition(string $mediaId, int $position): array
```

Minimum required tags: `@param`, `@return`, `@throws`. Add `@see` for related methods and `@internal` when a method is not part of the public API.

---

## Code standards

### PSR-12

```bash
./vendor/bin/phpcs --standard=PSR12 src/
```

All PHP files must pass PSR-12. No exceptions in submitted PRs.

### Static analysis (phpstan level 9)

```bash
./vendor/bin/phpstan analyze src/ --level=9
```

Level 9 is the maximum. If phpstan reports errors, fix them — do not lower the level to silence warnings.

### Syntax check

```bash
find src -name '*.php' -exec php -l {} \;
```

All files must parse cleanly. No output means no errors.

### PHPUnit tests

```bash
./vendor/bin/phpunit                        # all suites
./vendor/bin/phpunit --testsuite Unit      # unit tests only
./vendor/bin/phpunit --testsuite Integration
```

All tests must pass. Unit tests mock `Workerman\MySQL\Connection`:

```php
$db = $this->createMock(Workerman\MySQL\Connection::class);
$db->method('query')
   ->willReturn([['col' => 'val']]);  // SELECT result
$db->expects($this->once())
    ->method('query')
    ->with($this->stringContains('INSERT'), $this->anything());  // write assertion
```

Test files live in `tests/Unit/{Module}/{Class}Test.php` with namespace `Phlix\Tests\Unit\{Module}` and extend `PHPUnit\Framework\TestCase`.

Some tests skip themselves when the box lacks MySQL, Chromium, mysqldump or FFI, so the `Skipped: N` figure is not comparable between machines or between CI jobs. If you need to know whether your change moved the skip set, compare the skipped-test **names** — see [Test Harness](test-harness.md).

### Code coverage

```bash
./vendor/bin/phpunit --coverage-text
```

Coverage writes to `coverage.xml` and `coverage-report/` (configured in `phpunit.xml`). Target ≥ 80% on `src/Common/Container/**`.

---

## CI / GitHub Actions policy

All Phlix repositories share a single rule for GitHub Actions:

> **Pin action `uses:` references to a single major (`@vN`), never to a
> minor or to `@main`. The major must be a Node-current build.**

As of late 2026, that means Node 24 for every JavaScript-runtime action,
and the current major generation for the core actions is `@v7`. An
estate-wide pin table is deliberately no longer printed here: the 2026-05
snapshot that used to sit in this section ("the repos use
`actions/checkout@v6`") stopped describing reality partway through the
v6 → v7 migration, so a repo's own `.github/workflows/` is authoritative.
Audit any repo with:

```bash
grep -h "uses:" .github/workflows/*.yml | sort -u
```

This repo (`phlix-docs`) pins its `docs.yml` workflow to:

| Action | Pin |
| --- | --- |
| `actions/checkout` | `@v7` |
| `actions/setup-node` | `@v7` |
| `actions/upload-pages-artifact` | `@v5` |
| `actions/deploy-pages` | `@v5` |

Other repos sit at different points of the same migration: `phlix-server`
workflows still carry `@v6`-generation checkout/setup-node pins, while
`phlix-hub` and `phlix-console-client` pin some actions to full commit
SHAs (e.g. `# v7.0.1` annotations). The lock-step rule above governs the
next bump across the estate.

The repo-wide opt-in `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24=true` env shim
has been removed everywhere **except one named residual**:
`phlix-roku-client` still sets it in the job-level `env:` block of the
single `test` job in `.github/workflows/test.yml` — not a workflow-wide
`env:`, and the repo's other workflows (`lint.yml`, `package.yml`) do not
set it. The action majors now run on Node 24 natively, so the shim is
redundant; it is slated to clear when the next pin bump lands in the roku
repo. Do not re-introduce it anywhere else, and do not copy the roku
job's env block into new repos.

**When a new action major lands:** bump every workflow across every
phlix repo in lock-step. We deliberately do not pin minors (e.g.
`@v6.1`) because dependabot churn vastly outweighs the supply-chain
risk for these first-party Actions vendors, and partial bumps cause
hard-to-debug behavior drift between repos.

---

## Code coverage / Codecov

All repos upload coverage to Codecov from CI. What a contributor needs to
know:

- Generate coverage locally — the *Code coverage* section under Code
  standards above has the command.
- The upload step reads `CODECOV_TOKEN` from repo secrets, which
  maintainers provision; a contributor never sets it up. The step is
  guarded by `if: env.CODECOV_TOKEN != ''` after exporting the secret
  into the step's `env:` block — the `secrets` context is unavailable
  inside `step.if` expressions (GitHub Actions limitation). A fork PR
  has no token, so the upload simply skips.
- Uploads are non-blocking (`fail_ci_if_error: false`): a red or skipped
  Codecov step never fails your PR. Repo activation on Codecov is a
  maintainer action, and when it lands no workflow change is required —
  the same upload step starts succeeding on the next run.

### Coverage threshold parses Clover, not Cobertura

The "Check minimum coverage threshold" step in each repo's `phpunit.yml`
reads PHPUnit's `--coverage-clover` output. Clover writes:

```xml
<coverage>
  <project>
    <metrics statements="..." coveredstatements="..." .../>
```

and the workflow computes the percentage as
`coveredstatements * 100 / statements`. Cobertura's `@line-rate`
attribute does **not** exist on PHPUnit's Clover XML — if a future
edit tries to read it with `xmllint --xpath "string(.../@line-rate)"`
it returns the empty string, bash coerces to `0`, and CI hard-fails
"Coverage 0% is below minimum N%" while PHPUnit itself reports the real
number. Stick with `@statements` / `@coveredstatements`.

The minimum is set per-repo (currently 40 in `phlix-server`, intentionally
just below actual coverage so small regressions trip the check). Raise it
as coverage improves; never raise it above current coverage.

---

## Plugin contribution

Plugins extend the Phlix feature set without modifying the core server. The plugin SDK lives in [`docs/dev/plugin-sdk.md`](plugin-sdk.md) — it covers the manifest schema, lifecycle (install → enable → disable → uninstall), container bindings plugins can use, and how to add a new plugin type.

To list a plugin in the in-product catalog, submit a PR to
[`detain/phlix-plugins`](https://github.com/detain/phlix-plugins) — the
default catalog (`plugins.json`) the admin Plugins screen loads — with the
plugin's manifest and metadata. Servers read a pinned catalog **release
tag**, so a merged PR goes live only after a catalog release is cut; see
[`docs/plugins/plugin-catalog.md`](../plugins/plugin-catalog.md).

See [`docs/plugins/developer-guide.md`](../plugins/developer-guide.md) for the full author-facing guide.

---

## What Can Go Wrong

### PHP version mismatch

**Symptom:** `composer install` succeeds but the server crashes with `Error: Class 'Workerman\MySQL\Connection' not found`.

**Cause:** The project requires PHP 8.3+. Older PHP versions lack required features (e.g. attributes, `readonly` properties, first-class enum constants).

**Fix:**
```bash
php -v                    # confirm PHP 8.3+
composer install          # re-run after upgrading PHP
php start.php start       # verify the server starts
```

Use `phpbrew`, `nvm` (with phpenv), or Docker to manage multiple PHP versions.

---

### Migration failure on first run

**Symptom:** `php scripts/run-migrations.php` exits non-zero. DB tables are missing or partially created.

**Cause:** Migration script run against a pre-existing database with stale schema, or the MySQL server is not reachable.

**Fix:**
```bash
# Verify MySQL is reachable
mysql -h 127.0.0.1 -u phlix -p -e "SELECT 1"

# Drop and recreate (development only — NEVER do this in production):
mysql -h 127.0.0.1 -u phlix -p -e "DROP DATABASE IF EXISTS phlix"
mysql -h 127.0.0.1 -u phlix -p -e "CREATE DATABASE phlix"
php scripts/run-migrations.php

# Or run the SQL files directly for incremental fixes:
mysql -h 127.0.0.1 -u phlix -p phlix < migrations/001_initial_schema.sql
```

Check `migrations/` for the current set of SQL files.

---

### Missing environment variables

**Symptom:** Server starts but returns 500 on all requests. Log shows `RuntimeException: JWT_SECRET environment variable is not set`.

**Cause:** Required env vars are not set. The server reads config from `config/server.php` which may reference `getenv()`.

**Fix:**
```bash
# There is no .env loader — export the required values in the shell
# (JWT_SECRET, DB_* credentials, etc.), then start the server:
export JWT_SECRET="$(openssl rand -hex 32)"
php start.php start
```

The required variables are documented in [`docs/reference/env-vars.md`](../reference/env-vars.md).

---

### phpstan level 9 failures

**Symptom:** `phpstan analyze` reports errors on new code.

**Cause:** Level 9 is the strictest level. Common issues: missing return types, incorrect nullable types, accessing properties that may not exist on a mixed value.

**Fix:** Add explicit type declarations. Do not use `@var` annotations to silence phpstan — fix the underlying code.

```bash
# Audit your specific file only while developing
./vendor/bin/phpstan analyze src/Server/Http/Router.php --level=9
```

---

## Documentation writing style

The `docs/` tree follows a few deliberate conventions; keep them intact when
editing prose.

**Product and artifact names.** Three registers, all correct in their slot:

| Form | Use for | Example |
|------|---------|---------|
| `phlix-server` / `phlix-hub` / `phlix-shared` / `phlix-ui` (code font) | the repositories, packages, binaries, units, paths — artifacts | "`phlix-server` 0.18.0 adds …" |
| "the Phlix server" / "the Phlix hub" (lowercase noun) | a running instance as a generic noun in prose | "restart the Phlix server" |
| "Phlix Hub" / "Phlix Server" (capitalized brand) | the **product/service name** — page titles, front-matter `description`s, nav labels, headings, and first-persona introductions ("The Phlix Hub is an optional companion service…") | "Operator documentation for the Phlix Hub" |

The split is ratified: repo-slug in code font, lowercase generic in mid-prose,
capitalized brand in title/label and product-naming positions. Mass-normalizing
one form over another is a rejected edit.

**Voice.** User-facing pages address the reader as "you" (second person).
Third-person phrasing — "the user", "users can" — is legitimate in
admin-facing and reference prose, where "the user" means an account the
admin manages, not the reader. Do not rewrite one voice into the other, and
don't mix them inside a single instruction.

**Internal markers.** Public pages carry user-relevant facts only: no phase
codes, program markers, or private planning-file references (e.g. "Phase:
P1-S9", or citing documents a reader cannot open). A feature's era belongs in
a **Since:** stamp, not in planning shorthand.

**Page front matter.** Every live page opens with a YAML block carrying `title`
and `description` (the home page's hero layout and moved-page redirect stubs may
carry their additional keys). `title` repeats the page's H1 text — or its sidebar
label where the page has no H1 — with markdown stripped; `description` is one
sentence naming what the page covers, written to be read without the page in
front of you, because it feeds `<title>`, search snippets, and share cards. New
pages start compliant; when touching a page that predates the pair, add it in the
same change. The clients, plugins, hub, libraries, and integrations families plus
`faq.md` and `troubleshooting.md` reached full coverage in the 2026-10-30 pass;
remaining pre-law pages follow the touch-in rule.

**Orthography and typography.** US spelling is the house standard across the
prose (behavior, color, catalog, program, defense, favorite, organize,
normalize). British variants are legacy noise and normalize to the US form on
touch; code identifiers, package names, and quoted upstream strings keep their
own spelling — they are code, not prose. `e.g.` and `i.e.` take no comma after
the period; the comma-less form is the house rule and the corpus majority.

**Shared section headings.** Boilerplate sections that recur across pages
("See Also", "Next Steps", "What Can Go Wrong", "How It Works") follow one
casing family per heading, majority-dominant, with ties resolved to title
case. Capitalization does not change a heading's anchor slug, so unifying
casing never breaks in-page links.

## Screenshot captures

Pages that describe a visual surface (install flows ending in the web portal,
admin settings screens, the social card) keep a machine-readable capture
marker where the screenshot belongs — an invisible HTML comment of the form
`<!-- phlix-capture:<id> ... -->` — and one roster entry naming the asset.
The roster is `scripts/screenshots.manifest.mjs`: for every owed capture it
records the exact file path, the required pixel dimensions, the page that
embeds it, and an honest one-line description of **what** to photograph.
Inspect it any time with `npm run docs:capture -- --list`.

This estate builds the site on hosts with **no running Phlix instance and no
browser capture environment**, so by owner ruling screenshots are never
fabricated or committed blind here. The build-time gate
(`scripts/check-screenshots.mjs`, run automatically at the end of
`npm run docs:build`) therefore **passes while captures are absent**, printing
each pending item, and fails loudly only on real bookkeeping defects: a marker
deleted while its asset still doesn't exist, an embed whose file vanished, a
committed PNG at the wrong size, or a marker the roster never promised. The
debt stays visible without ever blocking a no-capture CI box.

To complete a capture on a host that *can* run Phlix and take screenshots:

1. Read the roster entry's `surface` and dimensions
   (`npm run docs:capture -- --list`), run a matching Phlix instance, and
   save the PNG at the entry's `file` path. Only the PNG header and exact
   dimensions are validated — any capture method is fine.
2. `npm run docs:capture` — the tool swaps each page marker for the proper
   `![alt](/images/<name>.png)` embed (vitepress resolves root-relative
   markdown asset paths against `docs/public` and prepends the site base at
   build time, so the published url comes out as `/phlix-docs/images/…` on
   its own — writing the base into the markdown yourself is unbuildable)
   and, for the social card, flips `og:image` in `docs/.vitepress/config.ts`
   plus its test pins. Entries without their file yet are reported and
   skipped.
3. Verify with `npm run check:screenshots && npm run docs:build && npm test`,
   update the sitemap/`transformHead` prose comment if og:image changed,
   add a CHANGELOG entry, and commit the images **and** the page flips
   together.

---

## Next Steps

- [`docs/dev/plugin-sdk.md`](plugin-sdk.md) — Plugin SDK internals (manifest schema, lifecycle, container bindings, events). Start here for plugin development.
- [`docs/dev/architecture-hub.md`](architecture-hub.md) — Hub internals (pairing protocol, relay tunnel, namespace map).
- [`docs/dev/architecture-server.md`](architecture-server.md) — Server bootstrap, container, request lifecycle.
