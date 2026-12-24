---
title: Privacy & Security
description: What Phlix does and does not see — no telemetry by default, media on your hardware, and the honest limits of the Hub relay
---

# Privacy & Security

**Since:** phlix-ui 0.18.0

## TL;DR

Phlix is privacy-first. No telemetry, no analytics, no third-party data sharing by default. Media stays on your hardware. The Hub relay is **not** end-to-end encrypted — the Hub terminates your traffic and proxies it, so it can see what it relays. And by default the server↔Hub relay tunnel is **not even encrypted on the wire** (plain `ws://` until you enable relay TLS on both ends — see [Hardening §2](/security/hardening)). The guide below explains exactly what is and is not collected, what the Hub can and cannot see, and how to harden your deployment. New to the terms? [Glossary: Relay / Tunnel / Bearer](/glossary).

```bash
# Verify no unexpected external network calls (drop all egress except DNS/80/443)
# Example iptables rules (run on host):
iptables -A OUTPUT -p udp --dport 53 -j ACCEPT
iptables -A OUTPUT -p tcp --dport 80 -j ACCEPT
iptables -A OUTPUT -p tcp --dport 443 -j ACCEPT
iptables -A OUTPUT -j DROP
```

## What Is Collected (Local Only)

### Watch history per profile (local DB)

- Stored in `playback_state` / `watch_history` tables in the local MySQL database.
- Tied to the user profile; not associated with any external identity.
- Never leaves the server unless you export it, configure an off-site backup destination, or connect an opt-in scrobbling integration (Trakt, Last.fm).

### Server logs (local file)

- Written to `.logs/` directory on the local filesystem.
- Rotated by the `size_rotating` handler (`config/logger.php`): each log file is size-capped and rolled into numbered shards, with per-channel retention — 14 shards for `app.log`, 10 for `error.log`, 7 for `events.log` and `plugins.log` — so the on-disk footprint stays bounded (~392 MB worst case estate-wide) instead of growing without limit.
- Not sent to any external log aggregator by default.

### What is NOT collected

- No viewing habits sent to any third party unless you connect one yourself. The opt-in Trakt and Last.fm integrations scrobble playback to those services; both need an operator to configure them and a user to authorize them, and neither sends anything until then.
- No device IDs shared externally.
- No media filenames transmitted anywhere.
- No analytics, crash reports, or usage telemetry.

## Hub Data Visibility

### Hub sees

- **User email** — used for account identity and server claim status.
- **Server claim status** — whether the server is claimed or unclaimed.
- **Server version string** — for compatibility checks during pairing.
- **Relay session metadata** — WebSocket frame timing, connection duration, session token.
- **Everything that crosses the relay.** When remote access goes through the Hub, the Hub proxies your HTTP requests and responses *in cleartext inside the tunnel*: request paths, headers (including your session token), JSON library listings, and the media bytes themselves.

### Hub does NOT see — when the relay is not in use

When clients reach the server directly — LAN, VPN, Cloudflare Tunnel, or your own reverse proxy — the Hub is involved only in claim, heartbeat and subdomain calls, and never sees:

- Media filenames or folder structure.
- Playback history or watch history.
- Media content or stream content.
- Library metadata (genres, descriptions, actors).
- Any content of the local database.

When traffic **is** relayed through the Hub, all of the above passes through the Hub process in cleartext. If that trust boundary matters to you, use a [direct remote-access option](advanced/remote-access-without-hub.md) or self-host the Hub.

### Hub relay encryption

- **By default, neither leg of a Hub-relayed session is tunneled over TLS to your server:** the Hub's relay listener (`:8802`) serves plaintext unless `HUB_RELAY_TLS=true` (+ cert/key) is configured, and the server's dial scheme is plaintext `ws://` unless `PHLIX_RELAY_TLS=1`. But the server-side policy `PHLIX_RELAY_REQUIRE_TLS` defaults **ON** (fail-closed): it refuses a plaintext `ws://` dial outright, so by default a session is never relayed over an unencrypted tunnel — you get an encrypted tunnel or no tunnel. Only the client↔Hub *HTTPS* front is encrypted out of the box.
- When you enable relay TLS on **both** ends (`HUB_RELAY_TLS=true` on the Hub, `PHLIX_RELAY_TLS=1` on the server), the tunnel and the client↔Hub connection are each encrypted **on the wire**. `PHLIX_RELAY_REQUIRE_TLS` is already ON — nothing to set; only an explicit `PHLIX_RELAY_REQUIRE_TLS=0` opts out to the legacy warn-only posture that lets a plaintext tunnel connect (LAN/lab only). See [Hardening §2](/security/hardening).
- Either way, the Hub **terminates** both connections, so relayed traffic exists in cleartext inside the Hub process. There is no application-layer encryption between client and server today — `phlix-hub/src/Relay/` performs no encryption or decryption of its own, and the proxy decodes each request and response body to forward it.
- The Hub therefore sees connection metadata (IP address, timing) **plus** the proxied request and response content described above.

## How the Web Portal Stores Tokens

Phlix's API authenticates with **JWTs** ([what's a bearer token?](/glossary)). Who *holds* the token depends on the client class:

- **Cookie custody** — a same-origin browser session of the web portal. On login the server (or hub) sets `HttpOnly` + `Secure` + `SameSite=Lax` session and refresh cookies alongside the JSON response, and the app sends them with every same-origin call. Scripts on the page can read **neither** token — there is no `localStorage` copy to exfiltrate.
- **Bearer custody** — apps pointed at a cross-origin API base, and every non-browser client (TVs, phones, consoles, CLI). The token is held by the app and sent as an `Authorization: Bearer` header, which no browser will auto-attach.

Be aware of the trade-offs this makes:

- **XSS degrades, not disappears.** The HttpOnly jar is unreadable to injected scripts, but an XSS flaw can still *use* the session (drive the app's own credentialed calls) and can read anything the page renders. The app keeps a brief in-memory copy of the access token where structurally required (e.g. to dial WebSockets); that mirror is gone on reload by design.
- **Cookie custody imports the CSRF surface — closed by an origin guard.** Every state-changing request that authenticated from the cookie jar must carry an `Origin` (or `Referer`) naming your host; requests with neither are refused fail-closed, with a `403 csrf.invalid_origin`. The Hub additionally rejects a cross-site `Sec-Fetch-Site`. Bearer-lineage requests need no such check because the browser cannot auto-attach a header. Full mechanics: [Auth architecture](/dev/auth-architecture).
- **The identical scheme serves every client.** Bearer remains the estate-wide floor so devices without a cookie jar speak the same API; cookie custody is an added browser path, not a replacement.
- **Local-dev plaintext opt-in.** Cookies carry `Secure` whenever the request arrives over HTTPS or an addressed `localhost` host. Only an explicit opt-out (`PHLIX_COOKIE_INSECURE=1` on the server, `HUB_COOKIE_INSECURE=1` on the Hub, or the matching `auth.cookie.insecure` admin setting) drops the flag for LAN-IP dev URLs — and on the server, running that opt-in under `PHLIX_ENV=production` logs a warning once per worker. Do not run it in production.
- **WebSockets do not ride the jar (yet).** Watch-party/relay sockets authenticate with the bearer token in the `Sec-WebSocket-Protocol` handshake. A cookie-custody browser session that has reloaded (in-memory token gone) cannot open a socket until a cookie-carried WebSocket lands on the server — see [Not (yet) shipped](/dev/auth-architecture#not-yet-shipped).
- Revocation levers: the per-user `tokens_not_valid_after` watermark kills a user's issued JWTs (automatic on password change), and rotating `JWT_SECRET` invalidates every token server-wide — see [Hardening §1](/security/hardening).

## Security Hardening Checklist

### 1. Set a strong JWT_SECRET

Phlix does **not** ship a usable `JWT_SECRET` — the server refuses to boot on a weak key: `AuthServicesProvider::assertSecretConfigured()` runs in `start.php` before the workers start and aborts on an empty value, the shipped sentinel (`default-secret-change-me`), or a publicly-known placeholder (`change_me_generate_with_openssl`, `change-me`, `secret`, …) in every environment, and on anything shorter than 32 bytes outside development. The guard checks *weakness*, not *secrecy*: a published example literal passes it, and anyone who knows your signing key can still forge JWTs — and stream URLs, since the media signed-URL HMAC derives from `JWT_SECRET` unless `PHLIX_SIGNED_URL_SECRET` is set. Production must therefore still generate its own unique secret.

Never put a command substitution on an `Environment=` line — systemd performs no shell expansion, so the unit would hand the server the 23-character literal `$(openssl rand -hex 32)` as its HMAC key. Use the two-step pre-generate + sed idiom instead (full env file: [Linux install §7](/install/linux)):

```bash
# Step 1 — pre-generate: if the environment file the unit loads
# (EnvironmentFile=/etc/phlix/env) has no JWT_SECRET line yet, append an
# empty placeholder. Quoted pattern — nothing expands at this step.
sudo grep -q '^JWT_SECRET=' /etc/phlix/env || echo 'JWT_SECRET=' | sudo tee -a /etc/phlix/env >/dev/null

# Step 2 — inject: the command substitution runs in YOUR shell, and sed
# writes the generated literal hex into the file. The `.*` pattern replaces
# an existing value, so re-running the idiom rotates the secret — on a live
# server that invalidates every issued JWT and signed media URL on restart
# (exactly what you want when retiring a leaked or published example key).
sudo sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" /etc/phlix/env
sudo chmod 600 /etc/phlix/env
```

### 2. Use TLS (reverse proxy with a valid cert)

HTTP port 8096 transmits credentials in clear text when not behind TLS.

```bash
# Example Caddyfile
phlix.example.com {
  reverse_proxy localhost:8096
  tls admin@example.com
}
```

Or with nginx and Let's Encrypt:

```bash
# Obtain a certificate
sudo certbot --nginx -d phlix.example.com

# nginx.conf snippet
server {
    listen 443 ssl;
    server_name phlix.example.com;
    ssl_certificate /etc/letsencrypt/live/phlix.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/phlix.example.com/privkey.pem;
    location / {
        proxy_pass http://127.0.0.1:8096;
    }
}
```

### 3. Firewall — only expose what is needed

Default: expose 8096 (HTTP API) + 1900 (DLNA, optional). Block everything else from ingress.
8096 is **plaintext HTTP** — carry login and tokens only on a network you
trust; scope the rule to your LAN and see
[Hardening §3 — Restrict network exposure](/security/hardening#_3-restrict-network-exposure).

```bash
# Allow only HTTP (LAN-scoped) and optional DLNA
ufw allow from 192.168.0.0/16 to any port 8096 proto tcp comment "Phlix HTTP API (LAN only)"
ufw allow 1900/udp comment "DLNA discovery (optional)"
ufw enable
```

### 4. Disable DLNA if not used

DLNA discovery broadcasts on port 1900/UDP to the local network. If no DLNA/play-to clients are used, disable it to reduce attack surface:

```php
// In config/dlna.php:
'enabled'     => false,  // SSDP advertiser on 1900/UDP — on by default
'cds_enabled' => false,  // ContentDirectory browse + /dlna/stream — already off by default
```

### 5. Strong admin password

- Passwords are hashed with Argon2ID at PHP's built-in defaults (64 MiB memory, 4 iterations, 1 thread) — the server passes no cost overrides to `password_hash()`.
- Minimum recommended: 12+ characters, mixed case, digits, symbols.
- Never reuse your Hub account password for the server admin account.

### 6. Hub claim uses cryptographic validation

The server validates Hub JWTs using the Hub's JWKS endpoint — no shared secret is required. The Hub cannot impersonate a server, and servers cannot impersonate each other via the Hub. Verify the JWKS URL in `config/hub.php`:

```php
'hub_jwks_url' => getenv('PHLIX_HUB_JWKS_URL') ?: null,
```

## Remote Access Privacy

### VPN / tunnel remote access

Phlix ships no VPN of its own; the documented no-port-forward options are **Cloudflare Tunnel, WireGuard, or Tailscale** (see [Remote access without a hub](/advanced/remote-access-without-hub)):

- Traffic stays off the public internet when using a WireGuard/Tailscale VPN or a Cloudflare Tunnel.
- Hub-relay mode needs no port forwarding — the connection is outbound from the server to the relay.
- A VPN encrypts traffic to your VPN endpoint; a Cloudflare Tunnel encrypts client↔edge. Neither is end-to-end to the Phlix server. Same caution as the Hub relay: whoever terminates the tunnel sees the proxied requests.

### Cloud transcoding

- Disabled by default — all transcoding is local to the server hardware.
- No media is sent to a cloud service for transcoding or analysis.

### Media files

- Always remain on the user's own hardware.
- No media is uploaded to any external service.

## What Can Go Wrong

### 1. JWT_SECRET left at default in production

**Symptom:** The server refuses to start with a fatal boot-guard error — `assertSecretConfigured()` aborts on the shipped sentinel or another publicly-known placeholder, so a default never serves traffic. The residual risk is a deployment that copied a *published example* secret — one long enough and absent from the placeholder list, so it passes the guard — leaving tokens forgeable by anyone who knows it.

**Cause:** Production deployment left `JWT_SECRET` unset, at the shipped default, or at an example value published in docs or scripts.

**Fix:** Generate a unique secret with the two-step idiom in the Security Hardening Checklist §1 above and restart. Step 2 overwrites the line's existing value, so the idiom works as-is even when `/etc/phlix/env` already carries the published literal — no manual edit of the old line is needed. Where a published literal was ever in use, treat every token as compromised: rotating the secret invalidates all existing sessions; enable audit logging to identify any unauthorized access that may have occurred.

---

### 2. Port 8096 exposed without TLS

**Symptom:** Login credentials, session tokens, and media streaming data are visible in clear text on the network.

**Cause:** No TLS-terminating reverse proxy in front of port 8096; direct HTTP access allowed.

**Fix:** Configure a TLS-terminating reverse proxy (nginx, Caddy, or Traefik). Force all clients to use HTTPS. Revoke affected sessions and force re-authentication.

---

### 3. Hub account password reused on server

**Symptom:** Attacker uses Hub credentials to access the server admin panel, or uses server credentials to access the Hub.

**Cause:** Password reuse between Hub account and server admin account; no MFA on the Hub account.

**Fix:** Use different passwords for Hub account and server admin account. Enable MFA on the Hub account. Audit recent sessions in the server audit log.

---

### 4. Port 1900 (DLNA) open without network isolation

**Symptom:** DLNA clients on the local network can discover and request media from the server without authentication.

**Cause:** Port 1900/UDP open to the local network without authentication; no network segmentation.

**Fix:** Disable DLNA if unused (`'dlna' => ['enabled' => false]` in `config/server.php`). If needed, restrict to a dedicated VLAN with firewall rules that only allow known DLNA clients.

---

### 5. No egress filtering (unintended outbound connections)

**Symptom:** Server makes outbound connections to unknown external IPs (e.g. metadata providers, update checkers).

**Cause:** Egress not restricted; metadata auto-refresh or update checker making external calls.

**Fix:** Apply strict egress rules (only DNS/80/443 outbound). Disable metadata auto-refresh if privacy-sensitive. Verify with:

```bash
tcpdump -i eth0 -n 'ip and tcp' -A | grep -v 'your-known-domain'
```

Or use iptables to log dropped egress:

```bash
iptables -A OUTPUT -m limit --limit 5/min -j LOG --log-prefix "EGRESS BLOCKED: "
```

::: info Note — browser-side TMDB image fetches
Separate from server egress, the web portal's
Content-Security-Policy (`img-src`) allowlists the TMDB image CDN hosts `image.tmdb.org` and
`tmdb.org`. When poster/backdrop/cast artwork has not yet been cached on your own origin, the
**browser** loads it directly from TMDB — a client-side external connection to TMDB, not from the
Phlix server. This is a stopgap: once local image caching proxies all remote artwork through your
own origin, these hosts will be removed from the policy and no browser-side TMDB call is made.
:::

## Next Steps

- [First-run setup](first-run.md) — initial server configuration and TLS setup.
- [Hub claim and setup](hub/claim-server.md) — understanding what the Hub can and cannot do.
- [Remote access without Hub](advanced/remote-access-without-hub.md) — Cloudflare Tunnel, WireGuard, and Tailscale options.
- [Troubleshooting](troubleshooting.md) — diagnose connection and access issues.
