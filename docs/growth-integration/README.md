# Growth & Marketing — Backend Integration

Admin-only reporting layer that connects the existing admin Growth UI to real
Google (GA4, Search Console, PageSpeed) and backend booking data through a
secure, maintainable service layer. **Disabled by default** (`GROWTH_INTEGRATION_ENABLED=false`):
no Google call is made and no existing functionality is affected until enabled
on the server after deployment verification.

## Audit summary (what existed vs what this adds)
- Existing: Express + Mongoose app, `isAdmin`/`catchAsync`, `routes/analytics.js`
  (revenue), `utils/bookingRevenue.js` (commission), booking/payment models.
  **No Growth endpoints, no Google clients, no campaign model existed.**
- Added (this branch, isolated): `config/growth.js`, `services/growth/*`,
  `controllers/growth.js`, `routes/growth.js` (mounted `/api/admin/growth`),
  `models/growthCampaign.js`, `utils/growthUtm.js`, tests, docs.
- Reused: `isAdmin`, `catchAsync`, `Bookings`/`Trips`, `bookingRevenue`
  (`isEarningBooking`, `platformCommissionPaise`), existing deps (`axios`,
  `jsonwebtoken`) — **no new SDK, no second backend, no new infra**.

## Architecture
```
config/growth.js          flags + ids + credential PATHS (never contents at import)
services/growth/
  googleAuth.js           SA JWT → OAuth access token (lazy, cached, never logged)
  ga4.js                  GA4 Data API (historical + realtime), path classification
  searchConsole.js        search analytics (weighted CTR), sitemaps, URL inspection
  pageSpeed.js            Lighthouse lab + CrUX field (key from file, URL never logged)
  seoAudit.js             SSRF-safe crawler, light SEO signal extraction
  ssrfGuard.js            allowlist + private/metadata IP block + size/time/redirect caps
  cache.js                in-process TTL cache + request dedupe + stale preservation
  conversions.js          backend-authoritative bookings/gross/commission + GA4 funnel
  health.js               real per-provider status (no "connected" without a live 200)
  envelope.js             standard { available, status, source, data, lastUpdated }
  index.js                facade: guarded(), overview aggregate, honest-pending when disabled
controllers/growth.js     admin handlers (validation, SSRF checks, campaign CRUD)
routes/growth.js          every route isAdmin-protected (server-side)
models/growthCampaign.js  isolated campaign collection (non-prod tested)
utils/growthUtm.js        UTM build/validate (pure, tested)
```

See: [config-contract.md](config-contract.md) · [api.md](api.md) ·
[deployment-runbook.md](deployment-runbook.md) · [security-and-tests.md](security-and-tests.md)

## Honesty guarantees (server-enforced)
- Disabled → every Google report returns `verification_pending`; no Google call.
- A provider is `connected` ONLY after the application performs a live 200.
- No demo data on the server; failures map to auth/permission/quota/unavailable.
- Confirmed bookings & financials are backend-authoritative; gross ≠ commission.
- No credentials read/printed at import; URLs with keys never logged.
