# Configuration Contract

Server-only. Reconcile names with the actual backend before enabling. The
integration stays OFF until `GROWTH_INTEGRATION_ENABLED=true` is set on the Droplet.

```
GROWTH_INTEGRATION_ENABLED=false          # master switch (keep false until verified)
GOOGLE_CLOUD_PROJECT=nomadic-townies-498019
GOOGLE_APPLICATION_CREDENTIALS=/etc/nomadic-townies/credentials/google-growth.json
GA4_PROPERTY_ID=564813108
GSC_SITE_URL=sc-domain:nomadictownies.com
PAGESPEED_API_KEY_FILE=/etc/nomadic-townies/credentials/pagespeed.key
GROWTH_REPORTING_TIMEZONE=Asia/Kolkata
GROWTH_REPORTING_CURRENCY=INR
GROWTH_SITE_ORIGIN=https://www.nomadictownies.com
# CRUX_API_KEY is NOT used in this phase (CrUX stays "not configured").
```

## Credential handling (already on server, verified)
- Service account JSON: `/etc/nomadic-townies/credentials/google-growth.json` (root:root, 600).
- PageSpeed key: `/etc/nomadic-townies/credentials/pagespeed.key` (root:root, 600; dir 700).
- Both OUTSIDE the repo. `config/growth.js` records PATHS only — never reads contents
  at import. Secrets are read lazily by `googleAuth.js`, only when enabled, and are
  never logged. `PAGESPEED_API_KEY_FILE` is an application-specific mechanism the
  backend reads explicitly (not an automatic Google SDK variable).
- Scopes are read-only: `analytics.readonly`, `webmasters.readonly`.
- Missing credentials disable ONLY the affected provider; the server never crashes.

## Local development
Keep `GROWTH_INTEGRATION_ENABLED=false`. All reports return honest pending states
and the self-check (`npm test`) runs fully offline with no Google calls.
