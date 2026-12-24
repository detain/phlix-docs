---
title: Reverse Proxy Configuration
description: Running Phlix behind nginx, Caddy, or Apache — TLS termination, subfolder paths, the two listeners, and the proxy environment variables
---

# Reverse Proxy Configuration

**Since:** phlix-ui 0.18.0

## TL;DR

Phlix can run behind a reverse proxy (nginx, Caddy, or Apache) to terminate TLS, run in a subfolder, or load-balance across multiple instances. The proxy fronts two independent listeners on the server — plain HTTP on `:8096` and the SyncPlay WebSocket on `:8097` — and the server learns about the proxy through two environment variables: `TRUSTED_PROXIES` (which proxy hops may rewrite client-IP headers) and `PHLIX_DOMAIN` (this server's public host[:port]).

## Why Use a Reverse Proxy?

- **TLS termination** — terminate HTTPS at the proxy and forward plain HTTP to Phlix
- **Subfolder deployment** — host Phlix at `https://example.com/phlix/` instead of root
- **Load balancing** — scale horizontally by proxying to multiple Phlix instances
- **Firewall/NAT traversal** — the proxy is the only host exposed; behind it Phlix listens on `:8096` (HTTP) and `:8097` (SyncPlay WebSocket)

## The Two Listeners

`phlix-server` runs two separate Workerman listeners (bind host/port overridable via `PHLIX_HTTP_HOST` / `PHLIX_HTTP_PORT` / `PHLIX_WS_HOST` / `PHLIX_WS_PORT`, defaults `0.0.0.0:8096` and `0.0.0.0:8097`):

- **`:8096` — the HTTP API and web portal.** This is a plain HTTP worker: it does not carry WebSocket connections, so an `Upgrade` header forwarded here goes nowhere.
- **`:8097` — the SyncPlay (Watch Together) WebSocket.** One authoritative sync worker serves all real-time room traffic. The web UI opens its sync socket directly at `wss://<page-host>:8097` (HTTPS pages escalate the scheme to `wss:`); the sign-in credential rides the `Sec-WebSocket-Protocol` bearer handshake, not the URL.

Because the browser dials **port 8097 by number** — not a path on your 443 listener — a location-based rule on the main site block cannot reach the sync socket. When the portal is served over HTTPS with Watch Together, the proxy must also terminate TLS on port 8097 and forward to the sync worker, as in the dedicated blocks below. (Alternatively, keep `:8097` on the LAN/VPN only: rooms then work for local and tunneled guests while remote HTTPS guests simply have no sync socket; Roku clients require plain `ws://` — see [SyncPlay](syncplay.md).)

::: warning Hub-served pages differ
Pages served by the Hub dial the Hub relay socket and honor the `HUB_WS_URL` / `HUB_WS_PATH` override seam. This page covers fronting your own `phlix-server`.
:::

## General Requirements

When Phlix is behind a reverse proxy:

1. Set the `TRUSTED_PROXIES` environment variable to a comma-separated IP/CIDR list of every proxy hop in front of Phlix. The default is **loopback only** — the CIDRs `127.0.0.0/8` and `::1/128` (`TrustedProxyResolver::DEFAULT_TRUSTED_PROXIES`) — which is correct for the stock install where nginx/HAProxy front Phlix over loopback; set this only when a **non-loopback** proxy is in the path. The env is the only lever: `config/server.php` carries a `trusted_proxies` line, but it is an **introspection-only reflection** of the env (`TrustedProxyResolver::configuredProxies()`) — editing that key in the file has no effect, because the resolver reads the environment itself.
2. Ensure the proxy forwards `X-Forwarded-Proto` (Phlix derives the request scheme from it) and appends the real client to `X-Forwarded-For` (nginx `$proxy_add_x_forwarded_for`, HAProxy `option forwardfor`; `TrustedProxyResolver` walks that list right-to-left and falls back to the proxy-set `X-Real-IP`). Phlix reads neither `X-Forwarded-Host` nor `X-Forwarded-Port` — the public host comes from the request `Host` header the proxy presents, which must match `PHLIX_DOMAIN` (see below).

::: warning Rate-limit client-IP keying
`TRUSTED_PROXIES` is also what lets the built-in [auth rate limiter](/security/hardening#_11-auth-rate-limiting-built-in) derive the **real** client IP from `X-Forwarded-For`/`X-Real-IP`. If your non-loopback proxy hops are **not** listed here, every request buckets under the proxy's address (one abuser locks out everyone) or a client-forged `X-Forwarded-For` can dodge the limit. List each hop that fronts Phlix.
:::

## nginx Configuration

```nginx
# /etc/nginx/sites-available/phlix
server {
    listen 443 ssl;
    server_name example.com;

    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    # HSTS: Phlix itself already sends `Strict-Transport-Security`
    # (max-age=1 year + includeSubDomains) on every response — do NOT
    # `add_header` it here or browsers will see the header twice.
    # If the proxy must own HSTS, set the app's
    # `security.hsts_max_age_seconds` to 0 first. See
    # /security/hardening#hsts-http-strict-transport-security.

    # Phlix HTTP API + web portal on port 8096 (no WebSocket traffic here)
    location /phlix/ {
        proxy_pass http://127.0.0.1:8096/;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Port $server_port;
    }
}

# SyncPlay Watch Together: browsers on HTTPS pages dial wss://example.com:8097
# directly, so TLS must also be terminated on port 8097 and forwarded to the
# server's sync worker with the WebSocket upgrade headers.
server {
    listen 8097 ssl;
    server_name example.com;

    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    location / {
        proxy_pass http://127.0.0.1:8097;
        proxy_http_version 1.1;

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Sync sockets are long-lived; the 60 s default read timeout would
        # silently drop idle rooms.
        proxy_read_timeout 1h;
    }
}
```

::: warning Subfolder Trailing Slash
When deploying to a subfolder, ensure the `proxy_pass` path ends with `/` so that `/phlix/foo` correctly maps to `/foo` on the upstream. Without the trailing slash, the location prefix is preserved in the upstream path.
:::

## Caddy Configuration

```caddy
# Caddyfile
example.com {
    reverse_proxy /phlix/* localhost:8096
}

# SyncPlay sync socket (browsers dial :8097 directly; Caddy terminates TLS here)
example.com:8097 {
    reverse_proxy localhost:8097
}
```

Caddy automatically handles WebSocket upgrades and `X-Forwarded-*` headers.

## Apache Configuration

```apache
# /etc/apache2/sites-available/phlix.conf
<VirtualHost *:443>
    ServerName example.com
    SSLEngine on
    SSLCertificateFile /path/to/fullchain.pem
    SSLCertificateKeyFile /path/to/privkey.pem

    <Location /phlix>
        ProxyPass http://127.0.0.1:8096/
        ProxyPassReverse http://127.0.0.1:8096/
        RequestHeader set X-Forwarded-Proto "https"
        RequestHeader set X-Forwarded-Host "%{HTTP_HOST}s"
    </Location>
</VirtualHost>

# SyncPlay Watch Together: TLS on :8097 forwarded to the server's sync worker.
# The ws:// upstream scheme is provided by mod_proxy_wstunnel (enable it with
# `a2enmod proxy_wstunnel`).
Listen 8097
<VirtualHost *:8097>
    ServerName example.com
    SSLEngine on
    SSLCertificateFile /path/to/fullchain.pem
    SSLCertificateKeyFile /path/to/privkey.pem

    ProxyPass / ws://127.0.0.1:8097/
    ProxyPassReverse / ws://127.0.0.1:8097/
</VirtualHost>
```

## Public Hostname: `PHLIX_DOMAIN`

`PHLIX_DOMAIN` pins **this server's public host[:port]** (e.g. `phlix.example.com`, or `phlix.example.com:8443`). `scripts/install.sh --domain HOST` sets it. Where it matters:

- **Hub pairing** — the server advertises a public URL to the Hub (scheme follows `PHLIX_TLS_ENABLED`); unset, no public URL is advertised.
- **OAuth callbacks** — the GitHub/OAuth redirect may be derived from the request `Host` **only** when it equals `PHLIX_DOMAIN`; unset or mismatched, the callback derivation is refused instead of forging a URL.
- **Plugin admin surfaces** — public URLs are offered only against this operator-pinned host; with no `PHLIX_DOMAIN`, no URL is offered.

Set it to the host your clients actually use through the proxy. There is no separate proxy path-prefix setting: the portal derives its links from the request `Host` and the forwarded headers above.

## Troubleshooting — Reverse Proxy

**Problem: Redirects go to the internal port instead of the proxy**

Phlix builds host-derived URLs from the request `Host` header — it reads neither `X-Forwarded-Host` nor `X-Forwarded-Port`. Check, in order:

1. **The proxy presents the public `Host`.** The nginx blocks above do this with `proxy_set_header Host $host`, and Caddy forwards the incoming `Host` unchanged by default. The Apache example does **not**: its `ProxyPassReverse` only rewrites response `Location` headers — by default Apache presents the *backend address* as the upstream `Host`, so add `ProxyPreserveHost On` to the virtual host to pass the browser's hostname through.
2. **`X-Forwarded-Proto` carries `https`** so the derived scheme is correct.
3. **`PHLIX_DOMAIN` equals that public host[:port].** With a wrong or absent `PHLIX_DOMAIN` the derivation is *refused* (an actionable 503), never forged — so if URLs really do come back pointing at the internal port, the upstream `Host` header is leaking the bind host:port; fix the `Host` handling (check 1), not a header list.

**Problem: Watch Together never syncs (or the status pill sticks on "Re-syncing…")**

The sync socket is **not** on the HTTP port. Clients dial `:8097`; confirm that port is reachable (TLS-terminated at the proxy per the blocks above, or exposed/tunneled directly), that `Upgrade`/`Connection: upgrade` headers pass on that hop, and note that an HTTPS page will only ever attempt `wss:` — against a plaintext-only `:8097` the browser reports a silent close-code 1006 loop. See [SyncPlay](syncplay.md) for the client-side view.

**Problem: Mixed content warnings**

Set `X-Forwarded-Proto: https` so Phlix generates HTTPS links when behind an HTTPS-terminating proxy.
