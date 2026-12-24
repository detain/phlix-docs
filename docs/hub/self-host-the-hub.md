---
title: Self-Host the Hub
description: Running your own Phlix Hub instead of the shared one, and where the full operator runbook lives
---

# Self-Host the Hub

You can run your own Phlix Hub instead of relying on a shared/public Hub. A
self-hosted Hub gives you full control over user accounts, claimed servers, and
relay bandwidth.

Self-hosting the Hub is a Hub-operator task with its own setup, scaling, and
operational concerns. The full runbook lives in the Hub-admin section.

## Where to Start

- [Hub-admin install & first boot](../hub-admin/install.md) — install the Hub via
  Docker, docker-compose, Helm, or source, and create the first admin.
- [Hub-admin capacity planning](../hub-admin/capacity-planning.md) — size hardware
  for your expected user and server counts.
- [Hub-admin scaling](../hub-admin/scaling.md) — scale a Hub beyond a single instance.
- [Hub-admin monitoring & alerting](../hub-admin/monitoring-alerting.md) — keep the
  Hub healthy in production.

## See Also

- [What is the Hub?](what-is-the-hub.md) — overview of Hub features.
- [Claim your server to the Hub](claim-server.md) — connect a server to your Hub.
