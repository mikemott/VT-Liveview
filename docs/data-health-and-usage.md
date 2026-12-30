# Production data health and feature usage

## Health checks

The hourly **Production data health** workflow probes the production Fly API, in
addition to the existing routing workflow. It checks backend health, camera
availability, observation freshness (road weather: two hours; rivers: six
hours), VT 511 partial outages, NWS alert responses, and the power outage feed.
Each run writes a summary to GitHub Actions. Empty event and alert lists are valid.
An unavailable feed, fewer than half of cameras available, or fewer than half
of observations recent enough fails the workflow. Individual offline or frozen
cameras are counted but do not fail a run. These are initial statewide thresholds,
not guarantees about every individual camera, station or upstream feed. Review
the first scheduled runs and tune thresholds against real feed behavior. Enable
GitHub Actions failed-workflow notifications to receive alerts. No extra
upstream requests beyond one cached API read per check per hour are required.

## Conditions sharing

Named point-to-point drives and road corridors have a share summary with the
report time in Eastern time, reported conditions, report counts and a live link.
It is a snapshot, not a prediction or safety guarantee. Copies, native sharing,
email and SMS include the summary; social-network composers keep the short
title and live link. The summary link uses only the public place or corridor
IDs, not the current map position or GPS. GPS-based drives retain the existing
generic share behavior but do not produce a shareable report.

## Feature usage

Production-only requests to `POST /api/usage/<fixed-event>` return 204 without a
payload. No API key or analytics SDK is required, no extra storage is created,
and the request omits cookies, referrers, query strings and identifiers. Browser
DNT and GPC signals disable the client requests. Cloudflare's ordinary request
metadata and retention still apply. The counts are interactions, not visitors
or unique sessions; they may be sampled and can include automated requests.
Preview traffic is excluded client-side.

Event meanings:

- `drive_open`: Check a drive button; `drive_result`: first successful route per
  displayed endpoint pair (including a restored shared drive).
- `camera_open`: explicit camera selection; `camera_gallery`: gallery button.
- `layer_*`: explicit toggles of the corresponding layer (not automatic changes).
- `near_me_open`: conditions near me requested.
- `favorite_save`, `favorite_open`: explicit save and open actions.
- `install_request`: install button; `install_complete`: browser appinstalled
  event, where supported (not a comprehensive PWA install count on iOS).
- `share_link`, `share_summary`: successful clipboard copies.
- `share_native`: completed browser share; `share_destination`: opening an
  external share composer, not confirmation of a posted message.

Query the Cloudflare zone's HTTP request analytics by time window and request
path, filtering POST, HTTP 204, host vtliveview.com and the /api/usage/ prefix.
Use the same filter with www.vtliveview.com if applicable. For example, the
GraphQL `httpRequestsAdaptiveGroups` dataset can group by
`dimensions { clientRequestPath }` and return `count`. These counts should not
be combined with RUM page views as if they were people. Verify the path counts
after deployment, once real production interactions have occurred.
