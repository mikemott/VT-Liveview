# Frontend staging

- Production: https://vtliveview.com/ (Cloudflare Pages, `main`)
- Stable preview: https://staging.vt-liveview.pages.dev/ (Cloudflare Pages, `staging`)
- Backend: Fly.io `vt-liveview-api` (shared with production)

The stable branch is a disposable frontend test environment, not a separate
backend or database. Do not use it to test admin operations or destructive
changes. Use the mocked local backend for those or for upstream failure tests.

Cloudflare builds preview branches automatically using the project's preview
environment variables. Preview deployments are normally served with
`X-Robots-Tag: noindex` to avoid duplicate search results; confirm this when
changing the hosting configuration.

## Testing a change

1. Create a feature branch from current `main`; open a PR targeting `main`.
2. Run CI and review the automatic branch preview for visual changes and
   server-rendered pages. Other branch previews intentionally do not have
   direct browser access to the production API.
3. Fast-forward `staging` to the specific candidate commit when possible
   (or coordinate a reset with the owner if it has diverged). Check the
   Cloudflare deployment's commit and status before testing the stable URL.
4. Test the map, search, road pages and mobile viewport. Confirm live requests
   succeed on staging; never change production secrets just to test a branch.
5. Merge the PR after review and approval; smoke-test production. Return
   staging to the latest approved baseline before the next test cycle.

The backend's `STAGING_ORIGIN` is a single exact origin configured in
`backend/fly.toml`; it augments rather than replaces `ALLOWED_ORIGINS`.
It is not a wildcard and does not alter admin authentication. Remove that
setting and redeploy the backend to disable staging API access.
