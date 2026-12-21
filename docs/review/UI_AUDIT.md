# UI consistency and mobile polish audit

Date: 2026-12-21. Baseline: production first polish pass (#187), with staging and
homepage search identity (#188) approved separately. Mike approved the priorities on 2026-12-21. The first implementation batch
addresses the current-weather card only; the remaining items stay separate.

## Visual evidence and test scope

Live desktop visual review in both color modes at approximately 1363 × 936:
[map](https://vtliveview.com/). Captures were viewed in the review session;
they have not been attached as binary files in this repository yet. Reproduce:
open the map in dark mode, wait for stations, traffic and radar; toggle light,
wait for the basemap and logo, then compare the weather card and scrollable
controls. Use the same viewport for both captures.

On #188 the frontend and backend jobs and all six Playwright browser/device
jobs passed (Chromium, WebKit, Pixel/mobile, iPhone, iPhone SE, Android small).
`e2e/layout.spec.ts` also checks floating controls on short viewports and
tablet/landscape widths, and `e2e/mobile.spec.ts` exercises sheet expansion,
search, layer toggles, drag and detail cards. This is emulation, not physical
phone verification. Mobile screenshots and real device checks still need to
be collected before signing off on mobile visual changes.

## Findings and implementation order

| Priority | Finding and evidence | Suggested fix / acceptance |
| --- | --- | --- |
| P1 | Weather card: cloud outline is nearly invisible on the light background; visible in dark mode. `WeatherIcon.tsx` renders a packaged SVG as an img, so `CurrentWeather.css` color does not recolor the SVG itself. Its mobile selectors target svg rather than the rendered img. | Theme-aware treatment of the icon and consistent image sizing. Check light/dark, collapsed/expanded, actual image dimensions and multiple conditions; preserve the condition text. |
| P1 | Current-weather expansion is an onClick on a div with disabled a11y lint (source comment says keyboard support is TODO). | Use a named semantic expansion control that supports Enter/Space, announces expanded state, and does not wrap the existing interactive forecast controls. Keyboard-test it and preserve mouse/touch behavior. |
| P1 | The six lightweight condition links are visible during loading but fall below the scroll area when the radar and map layers appear. Desktop screenshot shows only part of Places at the bottom. | Keep one clear route to lightweight pages near the high-priority actions without adding a second long menu or taking over the map; keep all crawlable links and contact. Verify at short and tall desktop sizes and on phone sheets. |
| P2 | Token scale and documentation diverge: design-system.md describes body 11px and small 10px, whereas current CSS uses 13px for both. Shared button/chip tokens are 36/28px; physical touch usability needs measurement, not blanket increases. | Audit computed touch targets in phone sheet, radar controls and marker/detail interactions. Increase only small controls where spacing cannot provide a comfortable target; update docs to match current tokens. |
| P2 | Weather/road status presentation differs between the interactive map and the lightweight SEO pages. Existing semantic alert/status labels should stay explicit. | Align terminology, focus states, text contrast and status tones; preserve independent server-rendered HTML, data source information and timestamp semantics. |

## Performance baseline (build evidence, not field timings)

Frontend CI job [157165512712](https://github.com/mikemott/VT-Liveview/pull/188/checks)
produced these Vite build sizes (see exact PR #188 checks). Sizes are output
sizes, not measured network transfer or paint durations.

| JavaScript chunk | Minified kB | Gzip kB |
| --- | ---: | ---: |
| MapLibre | 1014.21 | 274.48 |
| Application index | 315.70 | 100.15 |
| Vendor | 212.16 | 57.37 |
| React | 192.36 | 60.29 |
| DetailContent (separate) | 55.42 | 15.67 |

The four main chunks total 1,734.43 kB minified / 492.29 kB gzip. MapLibre is
expected to be substantial for an interactive map; do not replace it merely
to improve a bundle-size warning. Existing Vite configuration already
separates stable vendor chunks and emits weather icons as separate assets.
Measure cold-load time to usable base map, controls, and live weather/road
data on a throttled mobile profile. Measure LCP, INP and CLS from real user
analytics where available. No trace or field measurements were obtained in
this review, so no performance scores or savings are claimed.

## Release gates

- Preserve the map-first experience, current branding, URL sharing, map and
  layer behavior, and all six crawlable quick links.
- Validate on staging with live API; test 320px, 360px, 393px, 412px, landscape,
  tablet and desktop widths, in both color modes.
- Add targeted regression tests and run the existing CI matrix.
- Physical iOS/Android check (including keyboard and browser toolbars).
- Capture before/after screenshots; do not commit locally generated visual
  regression baseline PNGs (ADR 0002).
- Findings and implementation order approved by Mike on 2026-12-21.

No new features, analytics scripts, dependencies, state expansions or broad
visual redesigns are proposed.
