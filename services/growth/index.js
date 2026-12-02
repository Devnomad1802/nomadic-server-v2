// Growth reporting facade. The controller calls these; each returns the standard
// envelope. When the integration is DISABLED, Google-backed reports return an
// honest "verification pending" envelope and NO Google call is made. Backend-only
// reports (conversions) still return real data with the funnel marked accordingly.
import { isGrowthEnabled } from "../../config/growth.js";
import { ok, unavailable, mapError, STATUS } from "./envelope.js";
import { withCache, cacheKey, TTL } from "./cache.js";
import * as ga4 from "./ga4.js";
import * as searchConsole from "./searchConsole.js";
import * as pageSpeed from "./pageSpeed.js";
import * as seoAudit from "./seoAudit.js";
import { conversionsReport } from "./conversions.js";
import { integrationHealth } from "./health.js";

const pending = () => unavailable(STATUS.PENDING, "Integration configured; server-side verification pending. Enable GROWTH_INTEGRATION_ENABLED after deployment verification.");

async function guarded(section, params, ttl, fn) {
  if (!isGrowthEnabled()) return pending();
  try {
    const data = await withCache(cacheKey(section, params), ttl, async () => ({ data: await fn() }));
    return ok(data.data, { cacheStatus: data.cacheStatus, lastUpdated: data.lastUpdated, partial: !!data.stale });
  } catch (err) { return mapError(err); }
}

export const reports = {
  traffic: (range) => guarded("traffic", { range }, TTL.ga4Historical, () => ga4.trafficReport(range)),
  realtime: () => guarded("realtime", {}, TTL.ga4Realtime, () => ga4.realtimeReport()),
  search: (range) => guarded("search", { range }, TTL.searchConsole, () => searchConsole.searchReport(range)),
  sitemaps: () => guarded("sitemaps", {}, TTL.sitemaps, async () => {
    const list = await searchConsole.listSitemaps();
    let inventory = null;
    try { inventory = await searchConsole.sitemapInventory(list); } catch { /* inventory optional */ }
    return { sitemaps: list, inventory }; // inventory.uniquePaths = de-duplicated URL count
  }),
  inspect: (url) => guarded("inspect", { url }, TTL.urlInspection, () => searchConsole.inspectUrl(url)),
  performance: (url, strategy) => guarded("performance", { url, strategy }, TTL.pageSpeed, () => pageSpeed.runAudit(url, strategy)),
  seoAudit: (urls) => guarded("seo-audit", { n: (urls || []).length }, TTL.seoAudit, () => seoAudit.auditUrls(urls)),

  // Overview aggregates the configured providers; partial failures degrade gracefully.
  async overview(range) {
    if (!isGrowthEnabled()) return pending();
    const [t, s, c, top] = await Promise.allSettled([
      ga4.trafficReport(range), searchConsole.searchReport(range), conversionsReport(range, { ga4 }), ga4.topContent(range),
    ]);
    const partial = [t, s, c, top].some((r) => r.status === "rejected");
    return ok({
      traffic: t.status === "fulfilled" ? t.value : null,
      search: s.status === "fulfilled" ? s.value : null,
      conversions: c.status === "fulfilled" ? c.value : null,
      top: top.status === "fulfilled" ? top.value : null, // {experiences,hosts,destinations,blogs}
    }, { partial });
  },

  // Conversions is backend-authoritative and works even while Google is disabled.
  async conversions(range) {
    try {
      const data = await conversionsReport(range, { ga4: isGrowthEnabled() ? ga4 : null });
      return ok(data, {});
    } catch (err) { return mapError(err); }
  },

  integrations: () => integrationHealth(isGrowthEnabled() ? { ga4, searchConsole, pageSpeed } : {}),
};

export { ga4, searchConsole, pageSpeed, seoAudit };
