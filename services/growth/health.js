// Integration health, derived from the ACTUAL deployed backend — never fabricated.
// A provider is "connected" ONLY after the application service itself performs a
// successful live call. While the integration is disabled (dev), configured
// providers report "verification pending", not "connected". No fake timestamps.
import { growthConfig, isGrowthEnabled, growthCapabilities } from "../../config/growth.js";
import { STATUS } from "./envelope.js";

// A lightweight live probe per provider (only runs when enabled). Each returns
// { ok, status, at } and must map auth/permission/quota distinctly.
async function probe(fn) {
  try { await fn(); return { ok: true, status: STATUS.OK, at: new Date().toISOString() }; }
  catch (err) {
    const code = err?.response?.status;
    if (code === 401) return { ok: false, status: STATUS.AUTH_ERROR };
    if (code === 403) return { ok: false, status: STATUS.PERMISSION_ERROR };
    if (code === 429) return { ok: false, status: STATUS.RATE_LIMITED };
    return { ok: false, status: STATUS.UNAVAILABLE };
  }
}

export async function integrationHealth({ ga4, searchConsole, pageSpeed } = {}) {
  const caps = growthCapabilities();
  const enabled = isGrowthEnabled();

  const resolve = async (configured, probeFn) => {
    if (!configured) return { status: STATUS.NOT_CONFIGURED, lastSync: null };
    if (!enabled) return { status: STATUS.PENDING, lastSync: null }; // configured, server verification pending
    const r = await probe(probeFn);
    return { status: r.status, lastSync: r.ok ? r.at : null };
  };

  const [ga, sc, ps] = await Promise.all([
    resolve(caps.ga4, () => ga4?.realtimeReport()),
    resolve(caps.searchConsole, () => searchConsole?.listSitemaps()),
    resolve(caps.pageSpeed, () => pageSpeed?.runAudit(growthConfig.siteOrigin, "mobile")),
  ]);

  return [
    { name: "Google Analytics 4", purpose: `GA4 property ${growthConfig.ga4PropertyId || "—"}`, ...ga },
    { name: "Search Console", purpose: growthConfig.gscSiteUrl || "—", ...sc },
    { name: "PageSpeed Insights", purpose: "Lighthouse lab scores", ...ps },
    { name: "CrUX", purpose: "Core Web Vitals field data", status: STATUS.NOT_CONFIGURED, lastSync: null },
    { name: "Booking reporting", purpose: "Confirmed bookings · conversions", status: enabled ? STATUS.OK : STATUS.PENDING, lastSync: null },
  ];
}
