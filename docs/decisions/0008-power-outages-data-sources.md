# 0008: Data sources for power outages and utility service territories

- **Date:** 2026-12-22
- **Branch:** `feat/power-outages`

## Decision

- **Statewide baseline (all 17 Vermont electric utilities): `vtoutages.org`**
  (`https://api.vtoutages.com/outage/town?utilityType=electric&expand=utility` and
  `/outage/utility?utilityType=electric`). Unauthenticated JSON covering all 17 regulated
  utilities, 256 towns/cities/gores, and 14 counties, proxied and cached on `vt-liveview-api`
  (`GET /api/power-outages`, 3-minute TTL, stale-on-error fallback, `CONTACT_EMAIL` in
  `User-Agent`).
- **Incident-level enrichment (~74% of Vermont customers): Green Mountain Power**
  (`https://api.greenmountainpower.com/api/v2/outages/`):
  - `incidents?active=true&format=geojson` (exact incident point markers, ETR, crew status, age)
  - `incidents/boundaries?active=true&format=geojson&groupBy=town` (affected area polygons)
  - `incidents/towns?all=true` (total customer denominator for `% affected`)
  - `planned?pending=true&expand=customersByTown` (filtered to `publishToWeb && !deleted && !isDraftMode`)
  - `forecast` (storm/outage risk outlook)
  - GMP runs in parallel via `Promise.allSettled` and degrades cleanly to the `vtoutages.org`
    baseline if GMP's API errors or switches to its standalone storm-mode host
    (`api2.greenmountainpower.com`). GMP's `crew_name` field is stripped on the backend.
- **Static build-time geometry (VCGI):**
  - `scripts/build-vt-town-polygons.mjs` → `src/data/vtTownPolygons.ts` (256 simplified town
    polygons, lazy-loaded when the layer turns on).
  - `scripts/build-vt-utilities.mjs` → `src/data/vtUtilities.ts` (all 17 VCGI Electric Utility
    Franchise Areas from `OPENDATA_PSD_LAYERS_SP_NOCACHE_v1/MapServer/40`, paired with
    outage-reporting links and phone numbers for "What's here?" and "Conditions near me").
- **Auto-show threshold:** `powerOutages` auto-shows on fresh loads (until toggled by the user)
  when **≥ 250 customers are out statewide OR ≥ 100 customers are out in any single town**.
  Below that, the map stays calm on fresh loads (applying the ADR 0004 lesson from fire danger).

## Why

- `vtoutages.org` is the only free public feed covering all 17 Vermont utilities (including the
  smaller municipal electric departments that have no separate outage maps).
- Combining `vtoutages.org` with GMP's public GeoJSON gives statewide completeness while adding
  exact affected areas, ETRs, crew status, and planned maintenance for roughly three-quarters of
  Vermont customers.
- Caching on the backend protects the utility APIs from per-browser fan-out and keeps GMP
  outage-schema changes isolated behind a normalized contract.

## Rejected alternatives

- **ORNL / DOE ODIN (`ornl.opendatasoft.com/.../odin-real-time-outages-county`):** Verified
  live on 2026-12-22: only 1 of 17 Vermont utilities (`VEC`, ~10% of customers) participates
  (GMP, BED, WEC, and all municipals are absent), and the OpenDataSoft feed was 14 days stale
  (last updated 2026-12-08).
- **PowerOutage.us:** Web pages return Cloudflare `HTTP 403` bot-blocking (disqualified under
  ADR 0004: we don't work around bot blocking), and its REST API is a paid commercial product.
- **DOE EAGLE-I:** Live operational dashboard is restricted (Official Use Only); public releases
  are multi-year historical archives only.
- **Scraping individual co-op/municipal maps (VEC, WEC, BED):** VEC and WEC already push live
  counts to `vtoutages.org` every ~5 minutes; scraping their Angular/NISC GWT frontends would add
  brittleness for ~13% of customers.
