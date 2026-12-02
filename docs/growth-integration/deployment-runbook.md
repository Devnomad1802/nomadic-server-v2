# Production Deployment Runbook (approval-gated — do NOT run without approval)

Target: DigitalOcean Droplet (Ubuntu 24.04), Node.js, **PM2 app `nomadic-server`
(fork mode)**, Nginx reverse proxy. Admin frontend on Vercel. Outbound IPv4
`168.144.119.114` (PageSpeed key is restricted to it).

> ⚠️ Nothing here is executed by this phase. No server command is run, PM2 is not
> restarted, no migration is applied. This is the exact sequence for the operator.

## 0. Pre-checks
- Confirm credentials present & locked: `google-growth.json` and `pagespeed.key`
  under `/etc/nomadic-townies/credentials/` (root:root, 600; dir 700).
- Confirm the five Google capabilities already returned 200 from this Droplet.
- Back up the current PM2 env / `.env` before editing.

## 1. Deploy code
- Merge the approved backend branch to the deploy branch and pull on the Droplet
  (existing deploy convention). No new npm dependencies are required
  (uses existing `axios`, `jsonwebtoken`).

## 2. Environment
- Add the variables from `config-contract.md` to the backend env, **leaving
  `GROWTH_INTEGRATION_ENABLED=false`** for the first deploy.

## 3. Restart (impact noted)
- PM2 is **fork mode** → `pm2 restart nomadic-server` is NOT zero-downtime; expect
  a brief request interruption. Schedule a low-traffic window. Document before
  requesting approval. (A later `cluster`-mode/`reload` migration is out of scope.)

## 4. Health checks (integration still disabled)
- `GET /api/admin/growth/integrations` → GA4/GSC/PageSpeed = `verification_pending`,
  CrUX = `not_configured`. Confirms wiring without any Google call.
- Existing endpoints (`/api/analytics/*`, bookings) unaffected.

## 5. Enable + verify
- Set `GROWTH_INTEGRATION_ENABLED=true`; restart (same impact as step 3).
- `POST /api/admin/growth/integrations/ga4/test` (and search-console, pagespeed):
  each must return a real 200 before it shows `connected`.
- Smoke `GET /traffic/realtime`, `GET /search?range=7d`, `POST /performance/audit`.
- Admin preview: all nine pages in production mode show live data or honest states.

## 6. Admin frontend (Vercel)
- Ensure `VITE_API_URL` points to the backend. Flip the admin module
  `GROWTH_MODE` to `"production"` (in `src/growth/provider.js`) in the admin deploy.
  **No Google secret is ever added to Vercel.**

## Rollback
- Set `GROWTH_INTEGRATION_ENABLED=false` and restart → instantly reverts to honest
  pending states, Google untouched. Or revert the merge. No data migration to undo.
- The `growthcampaigns` collection is additive; dropping it affects nothing else.

## Database
- Only new collection: `growthcampaigns` (created lazily on first campaign write).
- No change to bookings/payments/trips/users. No migration script required.
