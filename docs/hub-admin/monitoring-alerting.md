---
title: "Hub-Admin: Monitoring & Alerting"
description: The Hub health probe (computed ok/unhealthy verdict with a 503 arm), the admin metrics API, and what to alert on when there is no Prometheus scrape endpoint
---

# Hub-Admin: Monitoring & Alerting

## TL;DR

Phlix Hub exposes a health probe, `GET /health`, whose `status` is a **computed verdict** rather than a constant: it answers `ok` over HTTP 200 while the dedicated maintenance worker keeps completing its sweeps, and `unhealthy` over HTTP **503** as soon as that worker stops completing them. The body has two arms — an anonymous caller sees `status`, `service`, `timestamp` and the `maintenance` sub-object, while a caller presenting an **admin bearer token** additionally gets `version`, `phlixShared`, `maintenance.consecutive_failures` and the `channel_broker` probe. Alongside it the Hub ships an **admin metrics API** under `GET /api/v1/admin/metrics/*` that serves traffic, latency, live-connection, and per-route rollups as JSON. It does **not** ship a Prometheus `/metrics` scrape endpoint — there is nothing for a Prometheus server to scrape directly. Monitor the Hub by polling `/health` from an external uptime monitor, tailing the systemd journal (`journalctl -u phlix-hub`), reading request/latency/connection metrics from the admin metrics API, reading fleet/relay/request/user counts from the admin dashboard summary (`GET /api/v1/admin/dashboard/summary`), and querying the Hub's MySQL/MariaDB tables for what those APIs do not expose (audit-trail detail, server-registry state, relay observability counters). Ship structured logs to Loki or your ELK stack.

```bash
# Probe hub health — HTTP 200 "ok" while maintenance sweeps complete, HTTP 503 "unhealthy" when they stop
curl https://hub.example.com/health
# {"status":"ok","service":"phlix-hub","timestamp":1700000000,"maintenance":{"status":"ok","reason":"sweeping","task":null,"pid":1841,"incarnations":1,"age_seconds":12,"last_error":null,"stale_after_seconds":180}}

# The same probe with an admin JWT adds version, phlixShared, consecutive_failures and channel_broker
curl -H "Authorization: Bearer $ADMIN_JWT" https://hub.example.com/health

# Read current traffic/latency/connection metrics (requires an admin JWT)
curl -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/snapshot?window=60"

# Read fleet/relay/request/user counts (requires an admin JWT)
curl -H "Authorization: Bearer $ADMIN_JWT" \
  https://hub.example.com/api/v1/admin/dashboard/summary
```

---

## What You Can Monitor

The Hub does **not** expose a Prometheus `/metrics` endpoint and has no Prometheus instrumentation. There are five practical signals you can monitor today:

### 1. `/health` health probe

`GET /health` answers a **computed** verdict, not a fixed string: `ok` over HTTP 200 while the dedicated maintenance worker keeps completing its sweeps, and `unhealthy` over HTTP **503** when it stops. The verdict comes from reading one small JSON record that the maintenance fork writes for itself, so the probe is cheap, safe to hit while the rest of the stack is still starting up, and failure-proof by construction — an absent or malformed record answers `down`, never an exception. An anonymous probe touches no database at all (the admin gate defers its repository construction until a request actually carries a bearer token). Use it for load-balancer health checks and external uptime monitors (see [Uptime Monitoring](#uptime-monitoring)).

What it reports is the HTTP workers plus the maintenance sweep cadence. It does **not** poll the database, relay capacity, or federation links, and it answers 200 for the commonest partial failure — a worker that is alive and ticking while its DB work fails (`maintenance.status: "degraded"`). See [Health Endpoint](#health-endpoint) for the payload and [What Can Go Wrong](#what-can-go-wrong) for what to layer on top.

### 2. systemd / journal logs

The Hub runs as a long-lived Workerman daemon (`php start.php start`). When supervised by systemd, follow its output with:

```bash
# Live tail of the Hub daemon
journalctl -u phlix-hub -f

# Errors only, last hour
journalctl -u phlix-hub --since "1 hour ago" -p err
```

Ship these logs to Loki or ELK for retention and alerting (see [Log Aggregation](#log-aggregation)).

### 3. MySQL/MariaDB queries

The Hub stores all persistent state (users, server registry, grants, relay session records, audit logs, metrics rollups) in MySQL/MariaDB. The admin metrics API (section 5) and the dashboard summary (section 4) already expose traffic, latency, route, connection, and fleet counts, so reach for direct SQL for what those APIs do **not** return: audit-trail detail, server-registry state, and the relay-observability counters that live in `metrics_rollup` (the API's four endpoints cover HTTP traffic/latency, routes, and live connections — not the relay-proxy columns). Query the Hub database directly for ad-hoc operational checks, for example:

```sql
-- Enrolled servers and how recently each checked in
SELECT id, server_name, status, last_seen_at FROM servers ORDER BY last_seen_at DESC;

-- Recent failed logins (brute-force signal). Password failures land as
-- event='login' rows with success=0 and a reason tag; they carry the
-- attempted user_id/device_id, not a client IP (ip_address is null on
-- this path — check the `reason`/`context_json` columns for detail).
SELECT user_id, device_id, COUNT(*) AS failures
FROM audit_logs
WHERE event = 'login' AND success = 0
  AND created_at > NOW() - INTERVAL 5 MINUTE
GROUP BY user_id, device_id ORDER BY failures DESC;
```

(Adjust column/table names to your schema; inspect with `SHOW TABLES;` / `DESCRIBE <table>;`.)

### 4. Admin dashboard summary

The admin console aggregates fleet, relay, request, and user counts. Read them programmatically from:

- `GET /api/v1/admin/dashboard/summary` — servers (total / online / offline), active relay sessions, pending requests, and user count.
- `GET /api/v1/admin/dashboard/activity` — recent activity feed.

Both require an authenticated admin JWT (`[AuthMiddleware, AdminMiddleware]`) and back the `/app/admin/dashboard` page. Poll the summary endpoint on an interval and alert on threshold crossings (for example, online server count dropping) from your own tooling.

::: tip In-process relay state
Relay tunnel/session state lives in the in-process Workerman managers (`RelaySessionManager`, `TunnelManager`) on each hub instance, so the relay-session count returned by the dashboard summary reflects the instance that answered the request. With multiple hub instances behind a load balancer, query each instance to see the full picture. (The admin metrics API in section 5 is not affected by this caveat: its connection and traffic reads come from the shared MySQL rollups, not from the answering process's memory.)
:::

### 5. Admin metrics API

The Hub ships a built-in metrics collector that accumulates HTTP traffic, latency, per-route, and per-connection counters in-process and flushes them into the MySQL rollup tables (`metrics_rollup`, `metrics_route_rollup`, `metrics_connections`; see `migrations/033_metrics_schema.sql`). Four read-only JSON endpoints expose that data, all under `/api/v1/admin/metrics` and all gated by `[AuthMiddleware, AdminMiddleware]` (admin JWT), returning `{"success":true,"data":...}`:

| Endpoint | Query parameters (defaults) | `data` |
|---|---|---|
| `GET /api/v1/admin/metrics/snapshot` | `window` — seconds to look back (60) | Object: `requests_per_sec`, `error_rate` (errors ÷ requests over the window), `bytes_in_per_sec`, `bytes_out_per_sec`, `active_connections` (connections seen within the TTL window), `p50_ms`, `p95_ms`, `p99_ms` |
| `GET /api/v1/admin/metrics/history` | `minutes` (60), `resolution` — bucket width in seconds (60) | Array, oldest bucket first: `bucket`, `bytes_in`, `bytes_out`, `requests`, `errors`, `p50_ms`, `p95_ms` |
| `GET /api/v1/admin/metrics/connections` | `ttl` — seconds since last byte to count as live (15) | Array, highest `bytes_out_rate` first: `connection_id`, `kind` (`http` \| `websocket` \| `stream`), `user_id`, `remote_ip`, `session_id`, `media_item_id`, `bytes_in`, `bytes_out`, `bytes_in_rate`, `bytes_out_rate`, `opened_at`, `last_seen_at` |
| `GET /api/v1/admin/metrics/routes` | `minutes` (15), `limit` (20) | Array, busiest first: `method`, `route`, `request_count`, `error_count`, `avg_ms`, `max_ms` |

```bash
# Current traffic + latency over the last 60 s (requires an admin JWT)
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/snapshot?window=60"

# 6 hours of 1-minute buckets for a bandwidth graph
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/history?minutes=360&resolution=60"

# Top routes by traffic in the last 15 minutes
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/routes?minutes=15&limit=20"
```

Because every hub process that arms a flush timer (HTTP workers, the relay worker, and the client-relay workers) flushes additively into the same shared rollup rows — keyed by the fixed `worker_id` label `hub-relay` — a single read of these endpoints covers all processes flushing to that database. That makes the metrics API the right source for fleet-wide traffic dashboards, while the dashboard summary's relay-session count stays per-instance (see the tip above).

Caveats that matter when building panels and alerts on these:

- **Not Prometheus scrape output.** These are authenticated admin JSON endpoints; a Prometheus server cannot scrape them directly. Poll them from your own exporter/alert tooling (see [Dashboards & Alerting](#dashboards-alerting)).
- **Percentiles are coarse upper-bound estimates.** Latencies are kept as a fixed histogram (buckets `≤10/50/100/250/500/1000/2500/5000 ms` plus `>5000`), and a reported percentile is the upper bound of the bucket containing it (the overflow bucket reports 5000 as a floor). Good enough for admin traffic graphs — not SLA-grade.
- **Retention and route cardinality.** Rollup rows are pruned after `server.metrics.retention_days` (live setting, clamped; env default `PHLIX_HUB_METRICS_RETENTION_DAYS=7`), so history queries reach back at most that far. Route rows are capped at `PHLIX_HUB_METRICS_ROUTE_CAP=200` distinct routes per bucket; anything beyond folds into a single `__other__` route.
- **The enabled toggle is a boot-time read.** `server.metrics.enabled` resolves per worker at first use (a live flip mid-flight would orphan in-RAM counters), so after changing it, apply it to running workers with the graceful restart endpoint (`POST /api/v1/admin/restart`) or a service restart. While disabled, the collector no-ops and the endpoints return zeros/empty arrays rather than errors — check `/health` and send a request before trusting an empty panel.

Tunables (`config/metrics.php`, all env-overridable): `PHLIX_HUB_METRICS_ENABLED` (true), `PHLIX_HUB_METRICS_FLUSH_INTERVAL` (5 s), `PHLIX_HUB_METRICS_BUCKET_SECONDS` (10 s), `PHLIX_HUB_METRICS_RETENTION_DAYS` (7), `PHLIX_HUB_METRICS_CONNECTION_TTL` (15 s), `PHLIX_HUB_METRICS_ROUTE_CAP` (200).

---

## Dashboards & Alerting

The Hub ships no Grafana dashboards and no Prometheus `/metrics` scrape endpoint, so there are no PromQL panels or `phlix_hub_*` alert rules to import. Build dashboards and alerts on the real signals instead: the admin metrics API (`/api/v1/admin/metrics/*`, section 5), the admin dashboard summary endpoint, the Hub's MySQL/MariaDB tables, the structured logs, and host-level metrics from a generic exporter such as `node_exporter`.

### Fleet & relay status

The built-in admin console at `/app/admin/dashboard` already renders servers online/offline, active relay sessions, pending requests, and user count. For your own dashboards or alerting, poll the underlying API on an interval and compare against thresholds in your tooling:

```bash
# Poll fleet/relay/request/user counts (requires an admin JWT)
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  https://hub.example.com/api/v1/admin/dashboard/summary
# -> servers (total/online/offline), active relay sessions, pending requests, user count
```

Because relay session state is held in-process per hub instance (`RelaySessionManager`/`TunnelManager`), poll each instance to total relay sessions across a multi-instance deployment. For fleet-wide traffic and live-connection counts this is not needed — the admin metrics API reads from the shared MySQL rollups, so one response covers every hub process flushing to that database.

### Traffic & latency

For request rates, error rates, bandwidth, latency, top routes, and live connections, poll the admin metrics API endpoints from section 5 on an interval:

```bash
# Instantaneous traffic/latency snapshot for alerting
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/snapshot?window=60" | jq .data
# -> requests_per_sec, error_rate, bytes_in_per_sec, bytes_out_per_sec,
#    active_connections, p50_ms, p95_ms, p99_ms

# Time-series history for graphing (1-minute buckets, last hour)
curl -s -H "Authorization: Bearer $ADMIN_JWT" \
  "https://hub.example.com/api/v1/admin/metrics/history?minutes=60&resolution=60" | jq .data
```

### Suggested alert conditions

You can express these conditions in any scheduler/alerting tool by querying the metrics API, the database, or the summary endpoint; the Hub does not evaluate them for you.

| Condition | Source signal | Threshold idea |
|---|---|---|
| Servers offline | `summary` online vs. total, or `last_seen_at` age in the `servers` table | > 20% offline for 10 min |
| Relay sessions high | `summary` active relay sessions (per instance), or `metrics/connections` row count (fleet-wide, TTL window) | Approaching your configured relay cap |
| Error rate high | `metrics/snapshot` `error_rate` over a polling window | e.g. > 5% errors for 5 min |
| Latency regressed | `metrics/snapshot` `p95_ms`, or a `history` bucket spike | e.g. p95 > 1000 ms for 10 min |
| Traffic anomaly | `metrics/snapshot` `requests_per_sec` / `bytes_out_per_sec` vs. your baseline | Order-of-magnitude swings |
| Brute-force attempts | failed-login rows in `audit_logs` (`event='login' AND success=0`) grouped by `user_id`/`device_id` | > 10 failures per account/device in 5 min |
| Disk space low | host `node_exporter` (filesystem free), not the Hub itself | < 20% free on `/` |
| Hub maintenance stalled | `/health` returning HTTP 503 (`status: "unhealthy"`) | Any failed probe (see [Uptime Monitoring](#uptime-monitoring)) |
| Maintenance sweeps failing | `maintenance.status == "degraded"` in the `/health` body (admin arm) | Any `degraded` reading for 5 min — the probe stays 200, so watch the body |

### Disk space (host-level)

Disk pressure on the Hub host is a host concern, not a hub metric. If you run `node_exporter` on the host, a standard Prometheus rule covers it:

```yaml
- alert: HubHostDiskSpaceLow
  expr: |
    (node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"}) < 0.20
  for: 5m
  labels:
    severity: warning
  annotations:
    summary: "Disk space low on hub host"
    description: "Disk usage is above 80% on {{ $labels.instance }}. Investigate log rotation and old backup files."
```

### Routing alerts to email

Once your tooling evaluates the conditions above, route notifications however you prefer — for example with Prometheus Alertmanager driven by your `node_exporter` host rules:

```yaml
# Alertmanager config (alertmanager.yml)
route:
  receiver: hub-admin-email
receivers:
  - name: hub-admin-email
    email_configs:
      - to: hub-admin@example.com
        from: alerts@example.com
        smarthost: smtp.example.com:587
        auth_username: alerts@example.com
        auth_password: $ALERTMANAGER_SMTP_PASSWORD
```

---

## Log Aggregation

### Structured JSON Format

All hub logs are JSON-lines (one JSON object per line) to each service type:

```json
{"level":"info","service":"hub","ts":"2026-01-15T10:30:00Z","msg":"Server claimed","server_id":"srv_abc123","owner_id":"usr_xyz"}
{"level":"warn","service":"hub","ts":"2026-01-15T10:31:00Z","msg":"Auth failure","reason":"bad_password","ip":"1.2.3.4","user_id":"usr_xyz"}
```

### Two Log Streams

**1. Hub audit log** — high-value admin and security events, persisted in the `audit_logs` table (columns: `event`, `user_id`, `session_id`, `device_id`, `resource`, `action`, `success`, `reason`, `ip_address`, `context_json`, `created_at`). The `event` values written today include:
- `login` — user_id, device_id, success (0 = failed password; a `reason` tag like `bad_password` accompanies failures — note the client `ip_address` is not populated on the password-login path)
- `logout` — user_id, session_id
- `auth_failure` — reason tag, context_json
- `permission_denied` — user_id, resource, action
- `signup` — user_id, username in `resource`, email in `context_json`
- `server_claim` — user_id, server_id, claim-code fingerprint in context
- `admin_action` — admin user_id plus dot-style `action` (e.g. `request.approve`) and `resource`
- `hub_connect` / `hub_disconnect` — federation peer_id/peer_url/success
- `admin_delegation` / `library_share_cross_hub` — cross-hub administration and sharing

**2. Access log** — *aspirational; not implemented.* The hub emits no per-request access log today: `config/logger.php` defines exactly five handlers (file/error/hub/relay/audit), there is no access channel, and nothing produces `hub.access` records. The only per-request side effect is the in-memory metrics collector, readable through the metrics API above. The shape below is a design sketch of what such a stream would carry — you will not find it on disk:
```json
{"level":"info","service":"hub.access","ts":"2026-01-15T10:30:00Z","method":"POST","route":"/api/v1/relay/session","status":200,"user_id":"usr_xyz","server_id":"srv_abc123","duration_ms":45,"ip":"1.2.3.4"}
```

### Shipping to Loki (Grafana Agent)

```bash
# Grafana Agent config (agent.yaml)
server:
  log_level: info

client:
  url: https://loki.example.com/loki/api/v1/push
  basic_auth:
    username: grafana-agent
    password: $LOKI_PASSWORD

scrape_configs:
  - job_name: phlix-hub
    static_configs:
      - targets: ['localhost']
        labels:
          service: phlix-hub
          env: production
    relabel_configs:
      - source_labels: ['service']
        target_label: 'job'
```

### Shipping to ELK (Filebeat)

```bash
# /etc/filebeat/filebeat.yml
filebeat.inputs:
  - type: log
    enabled: true
    json.keys_under_root: true
    fields:
      service: phlix-hub
      env: production
    paths:
      - /var/log/phlix-hub/*.log

output.elasticsearch:
  hosts: ["https://elasticsearch.example.com:9200"]
  username: filebeat
  password: $FILEBEAT_PASSWORD
  ssl.certificate_authorities: ["/etc/ssl/certs/ca.crt"]
```

---

## Uptime Monitoring

### Health Endpoint

`GET /health` — returns the Hub's health JSON. `status` is a **computed verdict**, and the HTTP code follows it: `ok` answers **200**, `unhealthy` answers **503**. The verdict is `MaintenanceHeartbeat::isProbeFailure()` over the maintenance worker's own liveness record — `unhealthy` if and only if that record says `down` (no completed sweep inside the stale window). The endpoint is answered by the HTTP workers and reads one small file, so it never queries MySQL, never opens a socket on an anonymous request, and cannot throw: an absent or malformed record is reported as `down`, not as a 500.

```bash
# Anonymous liveness arm — what HAProxy, an uptime monitor and the container HEALTHCHECK read
curl https://hub.example.com/health
# {"status":"ok","service":"phlix-hub","timestamp":1700000000,
#  "maintenance":{"status":"ok","reason":"sweeping","task":null,"pid":1841,
#                 "incarnations":1,"age_seconds":12,"last_error":null,"stale_after_seconds":180}}

# Admin detail arm — the same probe with a bearer token
curl -H "Authorization: Bearer $ADMIN_JWT" https://hub.example.com/health
# ... adds "version", "phlixShared", "channel_broker", and maintenance.consecutive_failures
```

**Top-level fields**

| Field | Arm | Description |
|---|---|---|
| `status` | both | The probe verdict: `"ok"` (HTTP 200) or `"unhealthy"` (HTTP 503). Deliberately two-valued — HAProxy and the container `HEALTHCHECK` both consume it, and a third value would read as "not ok" to one and "not unhealthy" to the other. Everything finer-grained lives in `maintenance.status` |
| `service` | both | Service identity; always `"phlix-hub"` |
| `timestamp` | both | Unix timestamp (seconds) when the response was generated |
| `maintenance` | both | The maintenance worker's liveness sub-object — see below |
| `version` | admin only | Running `phlix-hub` version |
| `phlixShared` | admin only | Version of the bundled `Phlix\Shared` package |
| `channel_broker` | admin only | Cross-process channel broker probe — see below |

**The `maintenance` sub-object**

| Field | Arm | Description |
|---|---|---|
| `status` | both | `ok` — sweeps completing cleanly · `degraded` — the worker is alive and ticking but its work is failing (an unreachable DB, most often) · `down` — no sweep completed inside the stale window: the worker is looping, hung, dead, or was never armed · `disabled` — `config/process.php` has `maintenance.enabled = false`, so there is nothing to be alive |
| `reason` | both | Machine tag behind the status: `sweeping`, `sweep_failing`, `starting_up`, `stale_sweep`, `no_sweep_completed`, `no_heartbeat_record`, `maintenance_worker_disabled`, `no_heartbeat_configured` |
| `task` | both | Which sweep drove the verdict. The record is kept **per task** and the verdict is taken over the WORST of them (the freshness test uses the OLDEST `last_sweep_at`), so one permanently stuck sweep beside three healthy ones cannot read as healthy |
| `pid` | both | Worker pid that last wrote the record |
| `incarnations` | both | Distinct pids that have written the current lineage — diagnostic only, but this is the number that says "this worker has re-forked 9 times", which `docker inspect`'s `RestartCount=0` never would |
| `age_seconds` | both | Seconds since the stalest completed sweep |
| `consecutive_failures` | admin only | Worst task's failure run. Withheld from the anonymous arm (the key is **absent**, not zero — a withheld field must not look like a measured zero): the failure-count trajectory is crash-loop forensics, not liveness |
| `last_error` | both | Exception class plus the stable token `error_message_withheld_see_hub_logs`. Raw DB driver text carries host/port/user, so the message is redacted at the boundary; the full line stays in the on-disk record and in the hub logs |
| `stale_after_seconds` | both | The window in force (default 180 = three `maintenance.poll_seconds` ticks of 60; env `HUB_MAINTENANCE_STALE_SECONDS`) |

**`channel_broker` (admin arm only)** — `"up"` or `"down"`, from a 0.25-second TCP connect to the broker on loopback. It is informational: it never flips `status`, same precedent as `degraded`. It runs only on the admin arm so an anonymous scrape cannot open one connect per request against the broker port.

::: info Why a probe answered by the HTTP workers reports on another fork
Until S312 this endpoint had no dependency at all, on purpose, so it stayed answerable while the stack was still starting up — and that property was also the defect. Measured under `docker run --network none`, the maintenance worker was killed and re-forked every 60 seconds while `/health` answered `ok` and `docker inspect` reported `healthy` with `RestartCount=0`: the probe was green because it is answered by a **different fork**, which genuinely was fine. The heartbeat record is what closes that gap. ⚠ It is deliberately NOT "is any worker alive" — every arm of the measured failure had six healthy workers. The assertion is specifically that the maintenance worker **completed a sweep** recently, which is why the record is stamped from inside the sweep rather than by a timer of its own (a timer would have renewed its own grace on every re-fork).
:::

::: tip `degraded` is not a probe failure — on purpose
A worker whose timers are armed and whose DB work is failing will succeed on its own the moment the dependency returns. That is a different condition from "the worker is gone", and pulling a reachable hub out of an HAProxy pool because its database blipped is not this verdict's decision to make. The condition is published in the body (`maintenance.status: "degraded"`) for an operator or a dashboard to alert on — but the probe stays 200, so watch the body, not only the code.
:::

**The admin arm.** The split is on the PRESENCE of an admin credential: a valid, unexpired access token presented as a **bearer** credential, still inside a live session family, whose subject is an active admin — the same admission `AdminMiddleware` applies to `/admin` routes. There is deliberately **no cookie fallback**: an ambient browser session must never silently upgrade a scrape endpoint into version disclosure. The gate is fail-closed in every direction — no gate, a refusal, or a gate that throws all serve the liveness arm — so the disclosure decision can never break the endpoint it guards. A bare controller (no injected gate) serves the liveness arm to everyone.

### External Uptime Monitors

For public hubs, configure an external monitor from:
- **UptimeRobot** — free tier: 50 monitors, 5-min interval, email alerts
- **BetterStack** — free tier: 10 monitors, 30-sec interval, email/Slack/PagerDuty
- **Gatus** — self-hosted: define endpoints in `gatus.yaml`, deploy alongside hub

### BetterStack Config

```bash
# Create a new monitor in BetterStack dashboard
# URL: https://hub.example.com/health
# Expected status: 200
# Expected response to contain: "status":"ok"
# Interval: 1 minute
# Alert on: connection failure, SSL expiry, status != 200, response mismatch
# Note: a stalled maintenance worker answers 503, so the status check alone catches it.
```

### Gatus (self-hosted)

```yaml
# gatus.yaml
services:
  - name: phlix-hub
    url: https://hub.example.com/health
    interval: 30s
    conditions:
      - "[STATUS] == 200"
      - '[BODY].status == "ok"'
    alerts:
      - type: email
        enabled: true
        recipients:
          - hub-admin@example.com
```

### SSL Certificate Expiry Check

```bash
# Check SSL cert expiry date
openssl s_client -connect hub.example.com:443 \
  -servername hub.example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -dates

# Add to cron job (check every 7 days)
0 0 */7 * * ~
  openssl s_client -connect hub.example.com:443 \
    -servername hub.example.com </dev/null 2>/dev/null \
    | openssl x509 -noout -dates \
    | grep NotAfter \
    | awk -F'= ' '{print $2}' \
    | while read date; do
        expiry_ts=$(date -d "$date" +%s)
        now_ts=$(date +%s)
        days_left=$(( (expiry_ts - now_ts) / 86400 ))
        if [ $days_left -lt 30 ]; then
          echo "SSL cert expires in $days_left days on $date" \
            | mail -s "SSL Warning: hub.example.com" hub-admin@example.com
        fi
      done
```

---

## What Can Go Wrong

### Expecting a `/metrics` Endpoint (there isn't one)

**Symptom:** Prometheus scrape of the Hub fails; Grafana panels show "No data"; `curl .../metrics` returns 404.

**Cause:** The Hub has no Prometheus instrumentation and no `/metrics` endpoint — `/health` is a health probe, not a metrics scrape target, and the admin metrics API (`/api/v1/admin/metrics/*`) is an authenticated JSON read surface. Neither is a format a Prometheus server can scrape.

**Fix:** Don't scrape the Hub for metrics. Drive dashboards and alerts off the real signals instead: the admin metrics API (snapshot/history/connections/routes), the admin dashboard summary (`/api/v1/admin/dashboard/summary`), MySQL/MariaDB queries for what the APIs lack, structured logs, and host-level `node_exporter`. If you want the numbers inside Prometheus, poll the metrics API from a textfile/JSON exporter of your own. See [Admin metrics API](#_5-admin-metrics-api) and [Dashboards & Alerting](#dashboards-alerting).

### Health Probe Treated as a Whole-System Verdict (partial coverage)

**Symptom:** Monitors stay green while users hit failures, because the monitor only checks `/health`.

**Cause:** `/health` does compute a verdict now — it is not a fixed `"ok"` — but that verdict asserts exactly one thing: that the maintenance worker completed its sweeps recently. It answers 200 for a depleted DB connection pool, an exhausted relay capacity, or a broken federation link, and it answers 200 even when the maintenance worker is alive but its DB work is failing (`maintenance.status: "degraded"`, which is deliberately not a probe failure — see [Health Endpoint](#health-endpoint)).

**Fix:** Keep `/health` as your outage signal — a 503 there is real, and it catches a crash-looping worker that `docker inspect` reports as `healthy`. Then add the coverage it does not claim: alert on `maintenance.status == "degraded"` in the body, layer on DB-level checks (query the Hub tables) and the admin summary endpoint (online server / relay-session counts), and alert on those.

### Admin Endpoint Poll Returns 401/403 (missing admin JWT)

**Symptom:** Your dashboard-summary poller logs `auth.required` (401) or a 403, so fleet/relay panels never populate.

**Cause:** `/api/v1/admin/dashboard/summary` is gated by `[AuthMiddleware, AdminMiddleware]`; an anonymous or non-admin request is rejected.

**Fix:** Authenticate the poller with an admin JWT (`Authorization: Bearer <token>`) belonging to an admin account; confirm the token has not expired. This applies equally to the `/api/v1/admin/metrics/*` endpoints — they sit behind the same `[AuthMiddleware, AdminMiddleware]` pair as the dashboard summary.

### Metrics API Returns Zeros / Empty Arrays (collector disabled or data pruned)

**Symptom:** `snapshot` reports all-zero rates and empty histograms, or `history`/`connections` return empty arrays even though `/health` is green and traffic is flowing.

**Cause:** Three common culprits: (1) `server.metrics.enabled` is off (or was off since boot — the flag is read once per worker at startup, so toggling it does not retro-apply to workers that are already running); (2) the hub was restarted / the database pruned and the retention window (`server.metrics.retention_days`) has already aged out the older buckets you are querying; (3) `connections` only reports rows seen within its TTL (default 15 s), so an idle hub legitimately returns an empty list.

**Fix:** Check the setting and then apply it to live workers with `POST /api/v1/admin/restart` (or a service restart). Confirm the collector is flushing by checking `metrics_rollup` has recent buckets (`SELECT MAX(bucket_started_at) FROM metrics_rollup;`). Verify panel time ranges are inside the retention window.

### Percentile Graphs Look Clamped (histogram upper bounds)

**Symptom:** `p50_ms`/`p95_ms`/`p99_ms` jump between fixed values (10, 50, …, 5000) and large requests all report the same number.

**Cause:** The metrics API stores latencies as a fixed histogram, and percentiles are reported as the **upper bound** of the bucket containing them (the `>5000` overflow bucket reports 5000 as a floor). These are coarse estimates, not exact measurements.

**Fix:** Treat the values as bucket bounds for trend/graphing, not SLA numbers. Exact per-request latency is not recorded anywhere in the hub — `metrics_rollup` stores only per-bucket aggregates (`duration_ms_sum`/`duration_ms_max`) — so use `metrics/routes` `max_ms` for the worst observed request per route bucket.

### Relay Session Count Looks Wrong Across Instances (per-instance state)

**Symptom:** The relay-session count reported by the summary endpoint jumps around or undercounts when you run multiple hub instances.

**Cause:** Relay tunnel/session state lives in the in-process Workerman managers (`RelaySessionManager`, `TunnelManager`) on whichever instance answered the request; it is not shared across instances.

**Fix:** Query each hub instance's summary endpoint directly (bypassing the load balancer) and sum the counts, rather than reading a single load-balanced response.

---

## Next Steps

- [Hub claim and first boot](first-boot.md) — enrolling your first server with the Hub
- [Hub-admin install & first boot](install.md) — hub setup and admin account creation
- [Relay tunnel deep-dive](relay-tuning.md) — how the WSS relay works
- [Troubleshooting](../troubleshooting.md) — diagnose health-check failures, log gaps, and dashboard issues
- [Hub capacity planning](capacity-planning.md) — sizing hub hardware based on server and user count
