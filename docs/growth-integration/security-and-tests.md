# Security Review & Test Results

## Security review
- **Authorization:** every `/api/admin/growth/*` route is `isAdmin` (JWT + role Admin)
  server-side. Frontend protection is not relied upon.
- **Credentials:** paths only in config; contents read lazily, only when enabled,
  never logged. PageSpeed request URL (contains key) is never logged. No secret in
  any API response, test fixture, or frontend bundle. Nothing uploaded to Vercel.
- **Scopes:** read-only (`analytics.readonly`, `webmasters.readonly`).
- **SSRF (SEO audit + URL inspection):** HTTPS-only, hostname allowlist (public site),
  DNS resolution checked, private/loopback/link-local/CGNAT/ULA and `169.254.169.254`
  metadata blocked, redirects re-validated, 2 MB / 10s / 3-redirect / concurrency-3 /
  depth-1 caps, no auth'd admin pages crawled. XML/HTML parsed with light regex (no
  external XML entity expansion).
- **Quota/abuse:** TTL cache + request dedupe prevent repeated refreshes from
  exhausting Google quota; PageSpeed/SEO are manual/controlled only.
- **No fabrication:** disabled → pending; failures → auth/permission/quota/unavailable;
  `connected` only after a real 200; real `lastSync` only on success.
- **Untouched:** OAuth, Razorpay, bookings, payments, GST, invoices, commission %,
  payouts, refunds, prod schema, PM2/Nginx/OS. Running-as-root is documented as a
  separate hardening concern, not changed here.

## Automated tests (ran locally, offline, no Google calls)
`npm test` → existing suites + `growth.selfcheck.mjs` (**13 checks, all pass**):
UTM build/validate, SSRF rejections (scheme/host/credentials/invalid), error→status
mapping, envelope shapes, path classification, disabled-integration honesty
(pending, no network, no demo), integration-health honesty (no `connected`, no fake
timestamps, CrUX not_configured).

**Not run here (require an authorized environment + enabled integration):** live
Google smoke tests (GA4/GSC/PageSpeed 200s), campaign CRUD against a non-prod Mongo,
PM2 restart behavior. These are listed in the runbook for deployment-time verification.

## Honest status
- Implemented & locally tested: service layer, protected endpoints, SSRF guard,
  cache, campaign model+CRUD, UTM, conversions (backend financials), honest states,
  admin live-wiring (inert in demo).
- Requires deployment-time verification: actual Google connectivity, live data shape
  reconciliation with the admin page shapes, PM2 restart window.
