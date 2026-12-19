# 0007: Node 24, Fastify 5 and Apollo Server 5

- **Date:** 2026-12-19
- **Issue:** none (follows a CI deprecation warning on Node 20 actions)

## Decision
- **Runtime: Node 24** in `.nvmrc` (CI and Cloudflare Pages) and `backend/Dockerfile`
  (`node:24-alpine`). `@types/node` is `^24` in both packages, to match it.
- **Backend: Fastify 5 and Apollo Server 5** (`@fastify/cors` 11,
  `@fastify/rate-limit` 11, `@as-integrations/fastify` 3).
- **GitHub Actions on Node 24:** `actions/checkout`, `setup-node` and
  `upload-artifact` v7, `superfly/flyctl-actions/setup-flyctl` 1.6.
- `backend/fly.toml` `primary_region` is `ewr`, where the machine has run since
  July 2026. Fly no longer lists `bos`.

Done in three steps, each checked in CI and deployed before the next: the actions,
then the backend frameworks on Node 22, then the runtime.

## Why
- Node 22's support ends 2027-04-30. Node 24 is supported until 2028-04-30.
- Fastify 4 reached end of life on 2025-06-30, and its last supported Node is 22, so
  it had to move before the runtime. Apollo Server 4 reached end of life on
  2026-01-26 and is marked deprecated on npm.
- GitHub is retiring Node 20 for actions; every action here ran on it.

The upgrade needed no code changes. Each step was compared with production by
running the backend against the real upstreams (not MSW): every REST route,
GraphQL over POST and GET, CORS, preflight and rate-limit headers matched. One
intended difference: since Apollo 5, a GraphQL variable of the wrong type returns
HTTP 400 instead of 200 with an error.

## Rejected alternatives
- **Node 26** (LTS since 2026-10-28, supported until 2029-04-30): an extra year,
  but new as an LTS. Moving 24 → 26 later is a one-line change now that Fastify 5
  supports it.
- **Apollo Server 6** (2026-12-10): `@as-integrations/fastify` 3.1 supports Apollo
  4 and 5 only.
- **drizzle-orm and node-cron upgrades:** only the history collectors use them, and
  those are off (ADR 0006). Upgrade them when history comes back.
