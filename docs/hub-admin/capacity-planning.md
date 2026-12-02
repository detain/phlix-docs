---
title: Capacity Planning
description: Real hub capacity knobs, per-user relay quotas and throttles, bandwidth math, and sizing policy for a Phlix Hub instance
---

# Capacity Planning

## TL;DR

The Hub is a single resident instance: MySQL is the only shared state, and relay/tunnel state
lives in-process. Capacity is governed by four real mechanisms, not by one global switch:

1. **Admission caps** — per-user server quota and per-server collaborator quota
   (`HUB_MAX_SERVERS_PER_USER` / `HUB_MAX_USERS_PER_SERVER`, both `0` = unlimited by default,
   overridable live through `hub_settings`).
2. **Per-surface rate limiters** — every entry point (login, proxy, heartbeat, relay connect,
   client mount, SyncPlay mount, federation, …) has its own `max`/`window`, env-overridable
   (`PHLIX_HUB_RATELIMIT_*`).
3. **Per-user relay shaping** — a sustained bandwidth throttle (default **3 Mbps** per user) and
   monthly byte quotas stored in the DB and managed from the admin console or the admin API —
   there is **no** env Mbps knob.
4. **Bounded in-process backpressure** — hard-coded byte caps per tunnel/connection keep a
   single misbehaving stream from growing memory without limit; overflow closes the tunnel
   deliberately instead of OOMing the worker.

Everything below names the actual config keys and defaults, verified against the code.

## What the Hub actually runs

| Process / surface | Default | Real knob |
| --- | --- | --- |
| HTTP API workers | `2` | `HUB_WORKERS` |
| HTTP listen | `0.0.0.0:8800` | `HUB_HOST`, `HUB_PORT` |
| :8802 server relay tunnels | `count=1`, bind `0.0.0.0` | `HUB_RELAY_PORT`, `HUB_RELAY_BIND` |
| :8803 client relay mounts | `count=1` | `HUB_CLIENT_RELAY_PORT`, `HUB_WS_BIND` |
| :8804 SyncPlay relay | `count=1` | `HUB_SYNCPLAY_PORT`, `HUB_WS_BIND` |
| :8805 federation links | `count=1`, bind `0.0.0.0` | `HUB_FEDERATION_PORT`, `HUB_FEDERATION_BIND` |
| :2206 channel broker (cross-process RPC) | `count=1` | `HUB_CHANNEL_PORT` |
| Maintenance worker (reapers) | `count=1`, 60 s poll | fixed in `config/process.php` |

Each **enrolled server** holds exactly one persistent WebSocket tunnel to :8802 (the
`relay_sessions` table enforces at most one open session per server; a validated reconnect
displaces the incumbent, with a drain grace — see below). Remote clients mount on :8803;
watch-party clients on :8804. Hub-to-hub federation links ride :8805.

::: warning Relay state is in-process
Tunnel and session state is held by the single relay workers — it is not shared through the DB.
You cannot put two hub instances behind a load balancer and expect a tunnel established on one
to serve a proxy request admitted by the other. Scale **up** (one bigger box, `HUB_WORKERS`
tuned for the HTTP surface) rather than **out**; joining hubs is what federation (:8805) is for,
not horizontal relay scaling.
:::

## Config Knobs (env, read at boot from `config/server.php`)

| Env var | Default | Meaning |
| --- | --- | --- |
| `HUB_WORKERS` | `2` | HTTP worker process count. Multiplies per-worker rate-limit and concurrent-stream budgets (see below). |
| `HUB_MAX_SERVERS_PER_USER` | `0` (unlimited) | How many servers one user may claim. Enforced live in `ClaimRequestHandler::handleClaimCode()` before each insert. Schema ceiling 1000. |
| `HUB_MAX_USERS_PER_SERVER` | `0` (unlimited) | How many distinct active collaborators a single server's libraries may be shared into. Enforced live in `LibrarySharingHandler::shareLibrary()`. Schema ceiling 10000. |
| `HUB_ENROLLMENT_TTL` | `604800` (7 d) | Enrollment-JWT lifetime; the mint resolves the live `hub_settings` override per request. |
| `HUB_RELAY_RECONNECT_DRAIN_GRACE` | `5.0` s | Seconds an incumbent tunnel keeps draining in-flight requests after being displaced by a validated reconnect. `0` disables the drain (immediate hard close). |
| `HUB_RELAY_WS_HANDSHAKE_TIMEOUT_SECONDS` | `30.0` s | Deadline for the HTTP `Upgrade` request on the governed WS surfaces (:8802/:8803/:8804/:8805). Bounds slow-loris socket holds. `0` disables. |
| `HUB_AUDIT_RETENTION_DAYS` | `365` | Days of `audit_logs` the maintenance reaper keeps; non-positive/oversized values are clamped back to the default by the consumer, never to "delete everything". |
| `HUB_MAINTENANCE_STALE_SECONDS` | `180` | How long without a completed maintenance sweep before `/health` reports the maintenance worker down. |
| `HUB_PUBLIC_DOMAIN` | `phlix.media` | Domain that subdomain-allocated server names are built under. |
| `PHLIX_HUB_RATELIMIT_*` | per surface | Full table in [Relay Tuning](./relay-tuning.md#rate-limiting). Key-count ceiling `PHLIX_HUB_RATELIMIT_CAP` (default 10000 distinct keys per limiter). |
| `PHLIX_HUB_METRICS_ENABLED` | `true` | Master switch for the traffic-telemetry collector. |
| `PHLIX_HUB_METRICS_FLUSH_INTERVAL` | `5` s | Registry → MySQL flush cadence. |
| `PHLIX_HUB_METRICS_BUCKET_SECONDS` | `10` s | Time-bucket granularity for rollups. |
| `PHLIX_HUB_METRICS_RETENTION_DAYS` | `7` | Days of `metrics_rollup` rows kept before the prune (admin-UI twin: `server.metrics.retention_days`, 1–3650). |
| `PHLIX_HUB_METRICS_CONNECTION_TTL` | `15` s | Idle before a live-connection row is considered stale. |
| `HUB_RELAY_TLS` + `HUB_RELAY_TLS_CERT`/`_KEY` | off | Native `wss://` on :8802. `HUB_RELAY_REQUIRE_TLS=1` makes the worker **refuse** a plaintext bind (fail-closed mandate; default is warn-only at boot). |
| `HUB_FEDERATION_TLS` / `HUB_FEDERATION_REQUIRE_TLS` | off | Same tri-state for :8805. |
| `HUB_CLIENT_RELAY_TLS` / `HUB_CLIENT_RELAY_REQUIRE_TLS` | off | Same tri-state for :8803. |
| `HUB_SYNCPLAY_TLS` / `HUB_SYNCPLAY_REQUIRE_TLS` | off | Same tri-state for :8804. |

There is **no** relay on/off kill-switch env var, no relay-session-count limit knob, and no
env-based per-session Mbps setting — none of those keys exist in the codebase. The relay is
always on when the hub runs; you gate it with TLS mandates, the handshake deadline, and the
rate limiters, and you shape bandwidth per user via the settings/quota system below.

## Live overrides — `hub_settings` (admin UI, no restart)

The `hub_settings` allow-list (shared schema + `HubSettingsRepository::ALLOWED_KEYS`) lets an
admin override config defaults at runtime; resolution order is **DB override → env/config
default**, consulted live by the consumers. Capacity-relevant keys (bounds from
`hub-settings.schema.json`):

| Key | Type | Bounds / default | Notes |
| --- | --- | --- | --- |
| `server.max_servers_per_user` | int | 0–1000, default 0 = unlimited | Twin of `HUB_MAX_SERVERS_PER_USER`. |
| `server.max_users_per_server` | int | 0–10000, default 0 = unlimited | Twin of `HUB_MAX_USERS_PER_SERVER`. |
| `server.enrollment_ttl` | int | 60–2592000 s, default 604800 | Applies to the next mint without a restart. |
| `server.relay.reconnect_drain_grace_seconds` | number | 0–300, default 5.0 | Twin of `HUB_RELAY_RECONNECT_DRAIN_GRACE`. |
| `server.rate_limit` | json | default `{}` | Per-surface limiter overrides. |
| `server.metrics.enabled` / `server.metrics.retention_days` | bool / int | retention 1–3650, default 7 | Telemetry controls. |
| `invite.default_expiry_seconds` | int | 0–31536000, default 604800 | Invite-link lifetime default. |
| `hub.maintenance_mode` | bool | default false | Flips the 503 maintenance gate. |
| `federation.enabled` | bool | default true | Gates hub-to-hub link dials and :8805 mutators. |
| `auth.access_ttl` / `auth.refresh_ttl` / `auth.signups_disabled` | int / int / bool | — | Auth budget; signups gate. |

## Relay bandwidth: the real model

Per-user shaping lives in the **database**, is edited from the **admin console** (Users page →
**Relay** action) or the admin API, and is enforced on both relay transports (the :8803 WS
client mount and the browser HTTP-over-relay proxy):

| Mechanism | Storage | Default | Enforced |
| --- | --- | --- | --- |
| Sustained rate **throttle** | `relay_user_settings.throttle_bps` (migration `043`) | **3 Mbps** per user; fixed levels Unlimited / 1 / 3 / 5 / 10 / 20 / 50 Mbps | Token bucket per connection/channel; `0` = Unlimited bypasses pacing entirely. One throttled viewer never slows other users multiplexed on the same tunnel. |
| Monthly byte **quota** | `relay_user_quotas.quota_bytes_in/_out` (migrations `035`/`038`) | 0 = unlimited | Over cap → 429 `quota.exceeded` at proxy admission, with a `Retry-After`/`retry_at` recovery epoch at the monthly period roll. Resets per calendar-month period row. |
| Concurrent-stream cap | `relay_user_quotas.max_concurrent_streams` | 0 = unlimited | **Per HTTP worker** — effective soft-global is `cap × HUB_WORKERS`. Over cap → 429 `stream.limit` (no `Retry-After` — the next free slot is not derivable). |

API: `GET /api/v1/me/bandwidth` (own usage), `GET /api/v1/admin/users/{id}/bandwidth`,
`PUT /api/v1/admin/users/{id}/quota`, `PUT /api/v1/admin/users/{id}/throttle`. Full semantics in
[Relay Tuning](./relay-tuning.md).

### Bandwidth math (using the enforced levels)

Video bitrates themselves are set by the **media server's transcode profiles**, not the hub —
the hub only paces what it relays. Plan aggregate uplink from the throttle levels:

```text
Worst-case hub uplink  = Σ (active relayed viewers × their throttle_bps)
Example: 50 viewers on the 3 Mbps default      ≈ 150 Mbps ceiling
Same 50 viewers raised to Unlimited            ≈ bounded only by NIC + server encode output
One 1080p stream at typical server profile     ≈ 4–8 Mbps → fits an Unlimited user, not the 3 Mbps default
```

The default 3 Mbps is comfortable for SD/720p; raise specific users (or the whole population)
to a higher level or Unlimited via the throttle API/console before promising HD or 4K remote
playback.

## Example manual hosting policy

The hub ships **no tier system, no billing hooks, and no free/paid code path** — there is
nothing to "enforce a 720p/2-stream limit on free users" in software. If you host for others
and want tiers, you implement them **by hand** with the per-user controls above:

```bash
# "Starter": cap the user at 1 Mbps sustained, 2 concurrent streams, 50 GiB/mo download
curl -X PUT https://<hub>/api/v1/admin/users/<id>/throttle \
  -H "Authorization: Bearer <admin-token>" -H 'Content-Type: application/json' \
  -d '{"throttle_bps": 1000000}'

curl -X PUT https://<hub>/api/v1/admin/users/<id>/quota \
  -H "Authorization: Bearer <admin-token>" -H 'Content-Type: application/json' \
  -d '{"quota_bytes_in": 53687091200, "max_concurrent_streams": 2}'
```

Keep it simple: a small set of throttle levels is easier to reason about than arbitrary bps,
and `0` (Unlimited) is a real, commonly-correct choice for your own devices and family.

For site-wide ceilings (a shared hub used by a group), tighten the admission knobs instead:
`server.max_servers_per_user = 1` and `server.max_users_per_server = 8` are a reasonable
"one server per member, small families only" posture — set once in the admin UI, enforced per
claim/share with no restart.

## Abuse and usage accounting (real tables)

All relay accounting queries below run against the hub database — no external analytics stack
is required. Note there is **no `relay_session_logs` table**; sessions are metered in
`relay_sessions` (per-tunnel bytes, live while open) and rolled up per user-month in
`relay_user_quotas`.

```sql
-- Top relay talkers this month (bytes streamed to each user)
SELECT user_id, bytes_in, bytes_out, quota_bytes_in, quota_bytes_out
  FROM relay_user_quotas
 WHERE period_start = DATE_FORMAT(NOW(), '%Y-%m-01')
 ORDER BY bytes_in DESC
 LIMIT 20;

-- Current open tunnels and their byte totals
SELECT rs.server_id, rs.worker_node, rs.opened_at,
       rs.bytes_in, rs.bytes_out
  FROM relay_sessions AS rs
 WHERE rs.closed_at IS NULL
 ORDER BY rs.bytes_out DESC;

-- Which close reasons are firing (drop reasons = abuse signal)
SELECT close_reason, COUNT(*) AS n
  FROM relay_sessions
 WHERE closed_at > NOW() - INTERVAL 24 HOUR
 GROUP BY close_reason
 ORDER BY n DESC;
```

Time-bucketed traffic gauges (pending requests, 503/504 counts, latency histograms) are in
`metrics_rollup` — query shapes and column list in
[Relay Tuning](./relay-tuning.md#relay-observability-metrics).

## What can go wrong

**Hub OOM.** There is no unlimited session-count knob to mis-set, because per-tunnel memory is
bounded in code: relay backlog per tunnel is capped at 32 MiB (`Tunnel::MAX_PENDING_BYTES`) —
exceeding it closes the tunnel with `backpressure_overflow` rather than growing forever;
inbound WS reassembly is capped at 10 MiB per connection (`InboundPackageCap`); a buffered
(relay) HTTP response tops out at 50 MiB (`RelayProxyManager::DEFAULT_MAX_BUFFERED_RESPONSE_BYTES`).
The realistic pressure points are the **rate-limiter key space** (bounded by
`PHLIX_HUB_RATELIMIT_CAP` distinct keys per limiter, default 10000) and raw concurrent streams —
size the box by the bandwidth math above, and watch RSS per worker against a headroom budget.

**Slow-loris WS holds.** Before the handshake deadline existed, a client that completed TCP (and
TLS) and then went silent could pin a socket for minutes-to-indefinitely. `HUB_RELAY_WS_HANDSHAKE_TIMEOUT_SECONDS`
(default 30) closes it and logs `reason=handshake_timeout` on :8802/:8803/:8804/:8805. `0`
disables the deadline — treat that as a hazard flag, not a tuning choice.

**Deployment blips killing playback.** When a server reconnects while its old tunnel still has
in-flight requests, the drain grace (default 5 s; `0` = immediate hard displacement) lets the
incumbent finish serving them. On a flaky link, raising the grace is cheaper than chasing
"playback died during deploy" reports.

**Silent limit dilution.** Two budgets multiply by `HUB_WORKERS` because they are held
per-worker in memory: the concurrent-stream cap (`× HUB_WORKERS`) and the eleven per-worker
rate-limit surfaces (see relay-tuning for which surfaces are genuinely global via the DB-backed
`DbRateLimiter`). Setting `max_concurrent_streams = 4` with `HUB_WORKERS = 2` admits up to
~8 streams; size the per-worker values accordingly.

**Audit/metrics growth.** Both are pruned for you — `audit_logs` by the maintenance worker's
reaper (`HUB_AUDIT_RETENTION_DAYS`, 365) and `metrics_rollup` from the count=1 relay worker's
flush (`PHLIX_HUB_METRICS_RETENTION_DAYS` / `server.metrics.retention_days`, 7). Disabling metrics
(`PHLIX_HUB_METRICS_ENABLED=0`) is a legitimate capacity choice on a tiny box: the collector
no-ops with zero per-request overhead, at the cost of the live-traffic panel.

## Next Steps

- [First Boot](./first-boot.md) — initial hub setup
- [Relay Tuning](./relay-tuning.md) — rate-limiter table, quota/throttle API, observability metrics
- [Monitoring & Alerting](./monitoring-alerting.md) — health, logs, metrics API
- [Sharing with Friends](../hub/share-with-friends.md) — user-facing share/collaborator guide
- [Troubleshooting](../troubleshooting.md) — common issues
