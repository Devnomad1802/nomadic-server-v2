# Growth API Reference

Base: `/api/admin/growth` · every route requires `isAdmin` (JWT + role Admin).
Responses use the envelope: `{ success, available, status, source, data, lastUpdated, cacheStatus?, partial?, message? }`.
`status` ∈ connected · verification_pending · not_configured · authentication_failed ·
permission_denied · rate_limited · temporarily_unavailable · stale · tracking_not_configured.

| Method | Route | Params | Source | Cache | Notes |
|---|---|---|---|---|---|
| GET | `/overview` | `range` | GA4+GSC+DB | per-provider | aggregate; `partial` on provider failure |
| GET | `/traffic` | `range` | GA4 | 45m | kpis/trend/acquisition/geo/devices/landing |
| GET | `/traffic/realtime` | — | GA4 realtime | 2m | 30-min window, distinct from historical |
| GET | `/search` | `range` | Search Console | 8h | weighted CTR; queries/pages/countries/devices |
| GET | `/indexing/sitemaps` | — | GSC Sitemaps | 24h | deduped by path |
| POST | `/indexing/inspect` | `{url}` | GSC URL Inspection | 48h/URL | url must be allowlisted (SSRF-safe) |
| POST | `/performance/audit` | `{url,strategy}` | PageSpeed | manual | lab + CrUX field (separate) |
| GET | `/conversions` | `range` | booking DB (+GA4) | — | backend-authoritative; gross ≠ commission |
| GET | `/campaigns` | `page,limit,sort,order` | DB | — | paginated; `clickTracking:false` |
| POST | `/campaigns` | body | DB | — | validates utm_*; unique name |
| PATCH | `/campaigns/:id` | body | DB | — | archive sets archivedAt |
| POST | `/campaigns/build-url` | body | — | — | stateless UTM preview |
| GET | `/seo-audit/issues` | — | crawler | manual | homepage audit |
| POST | `/seo-audit/run` | `{urls[]}` | crawler | manual | allowlisted URLs only |
| GET | `/integrations` | — | real probes | — | honest statuses, real lastSync only |
| POST | `/integrations/:provider/test` | — | real probe | — | pending until enabled |
| POST | `/integrations/:provider/sync` | — | real probe | — | pending until enabled |

### Validation / limits
- `range` ∈ {today,7d,28d,90d} (defaults 28d). Unknown → 28d.
- URL endpoints reject non-HTTPS, non-allowlisted hosts, credentials-in-URL, and
  any host resolving to a private/loopback/link-local/metadata address.
- Campaign create/update validated by `utils/growthUtm.js`; duplicate name → 409.
- PageSpeed audit timeout 60s; SEO crawl: 2 MB / 10s / 3 redirects / concurrency 3 / depth 1.

### Data freshness
GA4 historical settles ~24–48h; realtime ~minutes. Search Console lags ~2–3 days
(Pacific Time). On provider failure the last successful cached result is returned
with `status:"stale"` and its real `lastUpdated`.
