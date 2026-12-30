# NOAA radar evaluation — 2026-12-30

Status: promising; paused at owner direction while other NH launch work proceeds. An isolated map prototype is included; it has not been browser-validated or integrated into the production app. No production changes. Existing RainViewer/IEM behavior remains untouched. The objective is to assess a replacement without rebuilding existing map controls.

## Provider

[NWS time-enabled MRMS radar ImageServer](https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer) documents CONUS coverage including VT and NH, WMS 1.3.0 and a moving time window. It describes five-minute updates and elsewhere approximately ten-minute time-extent updates. Its timestamps are UTC. Verify actual update cadence and reliability rather than promising either.

[NOAA GIS radar page](https://www.weather.gov/gis/cloudgiswebservices) lists the service as a public GIS source. Public availability does not establish a production SLA, caching authorization, allowable usage or suitability for projected traffic. Confirm those before launch.

## Observed limited checks

At approximately 15:23–15:25 UTC on December 30, 2026:

- Metadata and the catalog returned HTTP 200 with access-control-allow-origin matching the test Origin. Metadata advertised the newest extent endpoint at 15:14:59 UTC while a subsequent catalog query included a record with valid time 15:20:06 UTC. Catalog records include differing valid start/end times and may represent subimages. Do not use a wall-clock guess, HTTP Date, or extent endpoint as an authoritative timestamp for every displayed pixel without further validation.
- Two identical current WMS GetMap requests for a VT/NH-area bounding box returned PNG data, 193,535 bytes each, in 2.67 s and 2.07 s. The response header said Cache-Control: private, with no Age observed; this does not demonstrate a shared cache hit or authorize storing upstream responses in a shared cache. Actual browser caching, NOAA terms and production CDN behavior remain untested.
- Two time-specific WMS GetMap requests returned HTTP 200 but XML content rather than PNG; no interpretation of the XML was retained. A later repeat timed out after 30 seconds. A time-specific REST exportImage request timed out after 20 seconds. These are a small number of observations, not proof the service is consistently broken. Treat content type/signature and response timeout as failures, not HTTP 200 alone. Explore correct time windows and raster selection without putting continuous or load-test traffic on NOAA.
- Current imagery was visually inspected as a standalone transparent image, not as a MapLibre overlay. No VT/NH geographic alignment, legend, actual frame progression, current map UI, animation, browser behavior, storm-period quality or accessibility was validated.

The existing [radar hook](https://github.com/mikemott/VT-Liveview/blob/95c72af753c075ac77bd0554d95093dbee5b33f2/src/hooks/useRadarAnimation.ts) provides animation and currently requests RainViewer, with IEM fallback. The [overlay](https://github.com/mikemott/VT-Liveview/blob/95c72af753c075ac77bd0554d95093dbee5b33f2/src/components/RadarOverlay.tsx) is MapLibre raster-based. WMS can use EPSG:3857 bounding boxes, but tile behavior, genuine observation times, source attribution and error states require a separate implementation and validation.

## Follow-up: time-specific images and prototype

On a follow-up check, WMS returned an XML `ServiceException code="Time"` with “Invalid time” for the earlier ISO timestamp form without fractional seconds. A request using the capabilities-advertised format `YYYY-MM-DDTHH:MM:SS.0Z` returned a PNG. Two further 512 × 512 images, requested ten minutes apart at 15:18:02.0Z and 15:28:02.0Z, returned distinct PNG bytes (183,225 and 184,062 bytes, around 1.92 and 2.15 seconds respectively), both marked `Cache-Control: private`. Distinct images demonstrate different response bytes, not by themselves that all pixels represent observations at the requested time. Confirm source time semantics, temporal windows, coverage and behavior during ingest gaps. These few requests do not establish availability or service capacity.

[experiments/noaa-radar.html](../experiments/noaa-radar.html) is a deliberately isolated MapLibre experiment using a fixed VT/NH-area image extent and four sequential NOAA WMS requests initiated by the user. It preserves the production app and carries clear experimental/requested-time labels. Serve locally from a trusted checkout; it requires network access to NOAA, MapLibre and the OpenFreeMap basemap. JavaScript syntax passed `node --check`. It has not been run interactively, visually aligned with the production map, tested on mobile, or integrated with existing controls. It is not a production caching implementation and is not suitable for travel decisions. Further browser tests must check animation, source-to-map alignment, transparency, stale/error behavior, CORS, offline state and usability.

## Fixture-only cache model

[scripts/simulate-radar-cache.py](../scripts/simulate-radar-cache.py) models exact matching keys, successful upstream loads, single-flight coalescing and fixed TTL; it makes no network requests. A hypothetical scenario of 1,000 users, 12 identical tiles and four identical frames over five minutes, with 60 s TTL and 2 s fetch latency, yielded 48,000 client requests, 240 upstream fetches, 46,320 cache hits and 1,440 coalesced requests. A simultaneous burst yielded 48 upstream fetches and 47,952 coalesced requests. This is an optimistic upper-bound illustration with perfect overlap and one cache; it excludes actual user viewport differences, frame turnover, cache fragmentation, eviction, errors, privacy, real backend limits, edge behavior and production traffic. It is not a measured deployment result and does not establish permission to cache NOAA responses. Assertions for cold fetch, coalescing, hits and TTL expiry passed locally.

## Probe and performance methodology

Run `python3 scripts/probe-noaa-radar.py` for one metadata request and two sequential identical current-image requests. It reports response status, content type, elapsed time, PNG signature, response headers and a digest prefix. It does not run a load test or save image data. Measurements depend on network and current service load. Limit requests and coordinate with NOAA before a high-volume test.

For a real cache/launch assessment, obtain provider permission for any shared caching, set explicit cache keys for bbox, dimensions, actual time and style, and compare upstream request count with user requests in an isolated fixture-backed simulation. Measure age, stale-on-error behavior, latency, bytes and traffic under configurable user/burst scenarios without load-testing a public upstream. A response that is stale, malformed, non-image or unavailable must be labeled or hidden, never presented with a fabricated current timestamp.

## Comparison and next decisions

- [IEM](https://mesonet.agron.iastate.edu/GIS/ridge.phtml) serves as the existing fallback, but its guidance asks apps with thousands of concurrent users not to use those services. Confirm terms and realistic demand before relying on it for expansion.
- [Xweather](https://www.xweather.com/pricing/weather-api-pay-as-you-go) publishes a shared 15,000-access monthly free tier and an illustrative raster maps rate of $0.0006 per map unit thereafter. Check which exact radar layer, unit, retention, attribution, cache rights and plan apply; actual usage is unknown. No quote, account, commitment or contact has been made.
- Browser validation of the isolated NOAA prototype, production map integration, production-style cache measurement, IEM authorization and Xweather quote remain outstanding. Obtain an appropriate quote through normal provider channels if desired. No provider decision is recommended solely from this limited check.

## Operational notes

The repository was inspected through GitHub's connector. A direct local Git checkout failed certificate validation in this environment, so no full project build or UI test was run. Do not disable TLS verification to work around this. Continue via an authorized repository checkout or connector-assisted workflow.
