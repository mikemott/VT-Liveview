# NH LiveView launch specification

**Status:** Proposed for owner approval — December 30, 2026  
**Working domain:** nhliveview.com (availability, registration and trademark questions not yet verified)  
**Objective:** Launch a genuinely local New Hampshire road, weather and conditions product using the existing VT LiveView codebase, without disrupting Vermont or requiring a fork. Prepare for Maine later.

## 1. Product and launch scope

NH LiveView should feel like the same trusted product tailored to New Hampshire: same light-blue LiveView identity, topographic map/brand styling, light and dark modes, responsive desktop and mobile layout, compact panels, and consistent icons. Create NH logo, favicon, PWA icon, social preview artwork and manifest from owned LiveView design assets. Keep VT branding unchanged. A small explicit state selector links the two sites once NH launches; don't auto-redirect based on location.

**Required at public launch (P0):**
- NH map extent/boundary, place search, statewide conditions overview, GPS-based Conditions near me, saved routes and cameras, shareable reports, PWA install.
- Live traffic cameras with gallery, timestamps, stale/frozen/offline handling, route camera strip and attribution; verified incidents, construction/closures, road weather stations and traffic layer.
- Check a drive: NH place autocomplete and traffic-aware TomTom routing; report summary, cameras in route order, compact warnings/reports (collapse long lists), destination weather, full detail on demand. Match desktop and mobile experience.
- Current weather, hourly/multi-day forecast, radar (30% default opacity, minimized controls), active NWS alert panel initially minimized with polygons only when selected, river gauge warnings displayed automatically and other gauges on toggle.
- NH road/corridor, town and camera landing pages; NH site metadata, sitemap, robots, sources, privacy and about pages.
- Per-state feed health monitoring and privacy-conscious feature analytics.

**P1: launch only where data is verified, otherwise follow shortly after:** plow tracker (prominent during snow), highway signs, power outages (toggle; show coverage clearly), seasonal roads and closures, ski/snow conditions, EV charging and air quality. Treat seasonal roads as a launch priority for mountain driving; if authoritative current status is unavailable, show unknown rather than inventing a closure. No unverified layer should be enabled merely for parity.

**Post-launch:** optional neighboring-state camera layer near the border (off by default), saving those cameras within each site's local favorites, multi-state trip reports, camping, beaches/lakes, recreation, fire danger, local summer attractions and Maine expansion. No accounts, commercial partner widgets or third-party tracking SDKs in the MVP.

## 2. Source policy — government and primary sources first

Prefer official state/federal data feeds and direct operators. Do not scrape another independent consumer road/weather aggregator. Publicly visible data is not automatically licensed for bulk retrieval, republication, commercial use, or image archiving. Record source owner, endpoint, authorization/terms, attribution, coverage, expected cadence, rate limits, retention and failure modes before enabling each source. Use primary-source data and our own presentation; no competitor assets or summaries.

| Dataset | Proposed source | Required verification |
|---|---|---|
| Traffic cameras, incidents, lane closures, road weather, signs and plows | NHDOT via official tri-state New England Compass/511 data feeds | Official developer portal lists NH CCTV snapshots/status, DMS, RWIS, incidents, lane closures, network, traffic conditions and travel time feeds. General redistribution is expressly licensed under the Developer Agreement. Verify actual payloads, timestamps, units, resource usage, camera history retention and any third-party restrictions. Plows are not listed; investigate NHDOT separately. |
| Forecast, warnings, observations | NOAA/NWS; state NH filter and coordinate-based point forecasts | Verify stations/zone geometry and White Mountains weather office coverage; preserve source timestamps. |
| River levels and flood categories | NOAA/NWPS; USGS where appropriate | Verify NH gauge state and observed/forecast categories and coverage near borders. |
| Radar | Existing licensed/authorized radar provider | Verify NH geographic coverage and display/attribution terms. |
| Traffic speeds and point-to-point routing | Existing TomTom integration | Verify entitlement, NH coverage, key restrictions, quotas and pricing before enabling NH domain; no browser exposure of server keys. |
| Roads, boundaries, towns | NHDOT GIS and state/federal geographic datasets (e.g., Census TIGER/Line) | Validate metadata, licenses and municipal boundaries, stable IDs and town names; create reproducible import scripts. |
| Power outages | Direct utility/operator sources: Eversource NH, Unitil, Liberty, NH Electric Co-op; municipal utilities where feasible | Confirm redistribution and source support; avoid aggregators; reconcile coverage, do not imply zero statewide where sources are missing. |
| Seasonal roads | NHDOT, US Forest Service/White Mountain National Forest and direct road operators (Mt. Washington Auto Road) | Verify segments, effective dates, actual status and links; distinguish winter season from temporary closure. |
| Ski areas and snow | Direct resorts/official feeds, NOAA | Verify data reuse; use link and unknown status if no permission. |
| Air quality, EV charging | EPA AirNow, DOE AFDC (existing adapters) | Verify access and state filtering. |
| State parks, recreation, fire danger | NH State Parks, NH Division of Forests and Lands/other responsible agencies | Separate later work; no Vermont source assumptions. |

### New England Compass due diligence
New England 511 is a public service operated by MaineDOT, NHDOT and VTrans; Compass is their shared traffic-management system. Existing `backend/src/services/c2c.ts` requests the Vermont network and the camera and RWIS services use that helper. Reuse the official developer feed rather than the public UI. The official Developer Agreement grants limited, nonexclusive, revocable rights to use, reproduce and redistribute the data. The separate data-sharing principles expressly contemplate profitable developer projects. Use acknowledges acceptance of both documents; the owner authorized NH feed sampling after reviewing the terms summary on December 30, 2026. Clearly credit Tri-State across all LiveView sites and Compass-derived data surfaces (and the originating NHDOT/VTrans/MaineDOT where known), do not use their logos or assert endorsement, do not claim ownership or misrepresent data, respect upstream resources and avoid infringing third-party rights. General NH camera snapshot and road-data publication is supported by the developer terms; confirm specific archival/history expectations, polling cadence, and restrictions on vendor-supplied traffic products with NHDOT TSMO if unclear. No Waze/Google content from the public UI. The portal's license is revocable; preserve feed degradation handling. Test direct official NH feed payloads following owner acceptance and resource limits.

Primary references:
- [Official New England Compass developer portal and state-specific downloads](https://nec-por.ne-compass.com/DeveloperPortal/)
- [Compass Developer Agreement](https://nec-por.ne-compass.com/DeveloperPortal/Home/Terms)
- [Compass data-sharing principles](https://nec-por.ne-compass.com/DeveloperPortal/Home/DataSharing)
- [MaineDOT: tri-state New England 511 partnership](https://www.maine.gov/dot/news/new-england-511-website-upgrade)
- [NH Executive Council: May 2026 Compass contract agenda](https://www.sos.nh.gov/meeting/may-6-2026-gc-agenda)
- [New England 511: state-specific terms](https://www.newengland511.org/terms)
- [Maine Turnpike Authority: Compass distribution to third-party developers](https://www.maineturnpike.com/traveler-services/traffic-management-communications-center)
- [NWS API documentation](https://www.weather.gov/documentation/services-web-api)
- [NOAA NWPS API](https://water.noaa.gov/about/api)
- [NHDOT GIS metadata guide](https://www.dot.nh.gov/sites/g/files/ehbemt811/files/inline-documents/map-metadata-guide.pdf)
- [Visit NH: White Mountains roads](https://www.visitnh.gov/things-to-do/scenic-drives/white-mountains)

## 3. Architecture

One repository, one shared frontend and backend implementation, independent state deployments initially. No copy/paste fork; no changes to production behavior during refactor.

- Introduce a typed state configuration (VT and NH initially; extensible ME): trusted state identifier, display/brand metadata, canonical host and allowed origins, map bounds/center, search and static datasets, enabled capabilities, provider network identifiers, source attribution, SEO routes and PWA assets. Validate config at build/startup; unknown state fails closed. Keep credentials environment-specific and server-side.
- Cloudflare Pages: separate NH project/domain and preview from same repo/content; build-time trusted state configuration, separate analytics properties, data cache keys, PWA scope/icons. Preserve existing VT Pages project, canonical URLs, deep links and staging. New NH previews must be noindex and not counted as production.
- Fly.io: initially separate NH app/runtime with same image/build, secrets, state-scoped service instances and resource limits to protect existing VT traffic. Evaluate consolidation only after measured resource use. Existing backend shared VT production/staging is not an NH test environment. Provision isolated NH staging or trusted preview origin with exact CORS entries.
- REST and GraphQL contracts stay backward compatible. Resolve state explicitly on server from trusted deployment config, never an arbitrary caller host or arbitrary upstream URL. Use state-aware providers; graph resolvers, C2C network selection, cache keys, camera history, scheduled jobs, IDs, route report search, alert filters, geocoding, static data, SEO renderer and feature usage host allowlist all require audit. Ensure both API primary and server-side routing fallback use correct configuration. If shared services become multi-state, namespace all keys by state/provider/ID.
- Camera memory/bandwidth: current `trafficCameras.ts` documents ~17 MB Vermont snapshot payload and capped history. Measure NH sizes, cadence and memory before enabling history, maintain single-flight fetches and global cap, and avoid multiplying aggregate pulls per viewer. Keep cached/stale vs fresh state explicit and never label frozen images live.
- Do not write exact GPS addresses, user-selected coordinates, query strings or source IDs into feature analytics. Favorites/local storage stay origin-specific at launch; don't introduce accounts or silently sync them across domains.
- Cross-state: each site's ordinary camera map focuses on its own state. Later offer an optional, off-by-default neighboring-state camera layer, prioritizing border communities, and allow users to favorite those cameras locally on either site. Saved favorites remain origin-specific; cross-domain sync is out of scope.
- Model routes geographically (do not create a state-border restriction in TomTom). At NH launch, reports promise verified NH coverage only; if a route leaves verified territory, visibly state incomplete coverage and do not claim an all-clear. Multi-state reports are post-launch: automatically aggregate authorized VT/NH reports and ordered cameras across the full route, with deduplication, provenance and explicit gaps, from either site. Do not silently omit off-state hazards. Add ME or other states only when verified.

## 4. NH geography and launch content

Reproducible curated NH place dataset covering towns/cities, ski areas, major hubs, highway junctions and mountain destinations; use proper naming and coordinates. Search should disambiguate same-named places. Seed drive destinations including Manchester, Nashua, Concord, Portsmouth, Dover, Keene, Lebanon, Hanover, Plymouth, Lincoln, Littleton, Berlin, Gorham, North Conway, Laconia and relevant ski areas.

Initial road pages prioritize I-93, I-89, I-95, US-3, US-2, US-4, US-302, NH-16, NH-101, NH-112/Kancamagus Highway, NH-125, NH-9, Spaulding Turnpike and F.E. Everett Turnpike. Treat road names/aliases and exact corridor segments as data to validate, not a blanket geometric bounding box. Cover Franconia, Crawford, Pinkham and Kinsman Notches; Bear Notch Road and other seasonal routes separately. Never conflate a nearby notch closure with a drive that does not use it. Verify precise geometry and source dates before adding closure rules.

SEO: self-canonical NH pages and unique useful NH-specific live content (not copies with state names substituted). Include road and camera sources, local descriptions and last available data. Avoid indexing thin/empty pages. Map NH search landing pages to correct map selection. Generate per-domain sitemap and structured metadata; validate canonical/OG URLs and internal links; configure Google Search Console, Cloudflare RUM and feature event analytics for NH. Keep VT canonical, indexable existing URLs and sitemap stable. No speculative regional domain migration.

## 5. Delivery phases and exit criteria

| Phase | Work and exit gate |
|---|---|
| A — Discovery (first) | Confirm domain/brand, source rights and NH normalized sample data. Inventory current hardcoded VT assumptions and document provider coverage matrix. Confirm TomTom and radar entitlements. No production changes. |
| B — Shared platform | Introduce config and provider abstraction with VT defaults. Existing VT unit, contract, desktop and mobile E2E tests pass; compare representative VT URLs/metadata, map and route reports pre/post. Review PR before merging. |
| C — NH core | Implement verified source adapters, NH geographic data, route reports, camera freshness, alert/river defaults and brand assets. Preview isolated, noindex; core uptime/freshness and data provenance verified. |
| D — NH launch readiness | Render NH mobile/desktop and SEO pages, set up per-state monitoring, analytics, source attribution, DNS/TLS, PWA, privacy and support. Review launch feature matrix and missing-source behavior. Obtain owner approval. |
| E — Soft launch | Enable production NH domain only after readiness. Test direct URLs, mobile install, real NH camera/route/alert results, analytics and scheduled checks; announce to NH local audiences after verification. VT remains live. |
| F — Post-launch | Monitor baseline, optimize under real traffic, add verified P1 layers, investigate cross-state routing, then reuse architecture for ME. |

Proposed timing: discovery/source approval drives schedule; parallelize branding/static dataset preparation after discovery. No fixed launch date until NH data availability is verified. Estimate incremental Cloudflare/Fly/TomTom costs after real feed sizing; owner approves spending or purchases separately.

## 6. Acceptance test checklist

- [ ] Correct state name/logo/host/manifest/SEO metadata on both domains; each site's default camera layer remains state-focused, and VT URLs, local favorites, maps and PWA do not regress.
- [ ] NH camera gallery shows representative working cameras in north, central, seacoast and southern areas; timestamps/frozen/offline cases accurately labelled; sample direct-feed snapshots verified; no permissions violations.
- [ ] NH incident, road/weather and alert feeds distinguish empty valid response from unavailable, timeout, stale or partially missing feeds. Failed upstream feed never changes report to silently all-clear.
- [ ] E2E drives: Manchester–Concord, Nashua–Portsmouth, Concord–Lincoln, Lincoln–North Conway, Lebanon–Manchester, and a VT/NH border-crossing route. Validate realistic route geometry, ordered camera sites in verified coverage and unrelated seasonal road exclusion; the border-crossing report visibly flags incomplete coverage and does not claim an all-clear. Simulate closure on actual route; destination weather remains easy to reach.
- [ ] Post-launch cross-border acceptance: White River Junction–Lebanon and other border drives show verified cameras and reports across both states, in route order, with source attribution and clear missing/stale coverage. Test neighbor layer default-off, optional display and locally saved neighboring favorites on each origin.
- [ ] NH weather alert panel starts minimized and area shading only on selection; radar starts minimized at 30%, river gauges show warnings by default, enabled layers display proper icons and relevant contextual controls.
- [ ] PWA install/launch verified on supported mobile platforms; named-drive share links open correct NH view; GPS privacy protected; favorites work separately on each domain; feature analytics events visible on NH host only, DNT/GPC respected.
- [ ] Unit/contract tests for both state configs, parser fixtures, identity/cache isolation, CORS and invalid state; build both; all desktop/mobile CI jobs pass. Visual check on small desktop, iPhone SE, Android small and larger phone.
- [ ] Per-state production routing, data freshness, camera freeze and alert checks configured; establish proposed 7-day quiet/storm baseline in preview where practical, tune alert thresholds to actual coverage; clear monitoring owner and notifications. No alerts for valid zero events.
- [ ] Load test at projected launch demand and burst conditions without live upstream load (fixtures), measure memory, CPU, API latency, bandwidth, cache hit rates and TomTom usage. Compare VT baseline. Owner approves measured hosting budget/limits.
- [ ] Clearly credit Tri-State across VT, NH and future LiveView sites wherever Compass data is presented, including source/about pages, detail views and relevant search and route-report pages; retain state agency credit when known and distinguish unrelated providers. Verify VT attribution through a separately reviewed change.
- [ ] All required feed source approvals and attribution recorded; additional unavailable layers hidden or clearly identified; owner explicitly accepts scope before DNS/public launch.
- [ ] Rollback rehearsed: independently disable NH release or revert its deployment, no VT DNS or data changes, preserve current NH deep links when restoring. Stop NH collectors if necessary.

## 7. Open decisions

1. Approve NH LiveView brand/domain and state-selector treatment; verify domain availability and branding rights before registration.
2. Owner authorized NH feed use on December 30, 2026 after review of the terms summary; confirm appropriate NHDOT contact, any camera archive/history limitations and vendor-data terms not addressed by the general grant.
3. Confirm core feed coverage and choose P1 scope based on actual source capabilities rather than parity with VT.
4. Approve independent initial NH deployment costs after feed sizing and quota checks.
5. Define public launch timing. Multi-state trip reports and optional neighboring-state cameras are post-launch; incomplete coverage must be explicit at launch.

**Next action:** Phase A source verification and hardcoded-state audit; general Compass redistribution permission and core NH feed listings have been confirmed from the official developer portal; validate payload coverage and remaining source-specific obligations before implementation PRs. No code, production configuration, domain purchase or public launch authorized by this spec alone.
