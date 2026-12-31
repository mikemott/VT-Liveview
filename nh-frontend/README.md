# NH frontend build root

Cloudflare Pages builds the shared application from the repository root and copies its output into this directory. Keeping this as the Pages root prevents Vermont-specific Pages Functions from being deployed to NH. The NH build must set `VITE_LIVEVIEW_STATE=NH` and use the separate NH backend.

Cloudflare Pages runs `npm --prefix .. ci && npm --prefix .. run build && cp -R ../dist ./dist` from this directory and publishes `dist`.

Production uses the NH API at `api.nhliveview.com`.
