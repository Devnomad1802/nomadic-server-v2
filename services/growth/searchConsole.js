// Search Console: Search Analytics, Sitemaps, URL Inspection (REST, normalized).
// Respects reporting latency (2–3 days) and uses weighted CTR (never a naive
// average of per-row CTR). Opportunity rules are evidence-based with minimum
// sample thresholds so tiny datasets don't produce misleading recommendations.
import { googleClient } from "./googleAuth.js";
import { growthConfig } from "../../config/growth.js";

const SITE = () => encodeURIComponent(growthConfig.gscSiteUrl);
const SC = "https://searchconsole.googleapis.com/v1";
const WM = "https://www.googleapis.com/webmasters/v3";

// Search Console data settles on Pacific Time and lags ~2–3 days.
function rangeDates(range, { lagDays = 3 } = {}) {
  const end = new Date(); end.setDate(end.getDate() - lagDays);
  const start = new Date(end);
  const days = { today: 1, yesterday: 1, "2d": 2, "3d": 3, "7d": 7, "14d": 14, "28d": 28, "30d": 30, "90d": 90 }[range] || 28;
  start.setDate(end.getDate() - days + 1);
  const f = (d) => d.toISOString().slice(0, 10);
  return { startDate: f(start), endDate: f(end), days };
}

async function query(body) {
  const client = await googleClient();
  const { data } = await client.post(`${WM}/sites/${SITE()}/searchAnalytics/query`, body);
  return data.rows || [];
}

// Weighted totals: CTR = Σclicks / Σimpressions (not an average of CTRs).
function totals(rows) {
  const clicks = rows.reduce((s, r) => s + (r.clicks || 0), 0);
  const impressions = rows.reduce((s, r) => s + (r.impressions || 0), 0);
  const posWeighted = impressions ? rows.reduce((s, r) => s + (r.position || 0) * (r.impressions || 0), 0) / impressions : 0;
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: posWeighted };
}

const OPP = {
  MIN_IMPR: 20000, LOW_CTR: 0.015, SD_LOW: 4, SD_HIGH: 20, MIN_SAMPLE: 50,
};
function opportunity(row) {
  if ((row.impressions || 0) < OPP.MIN_SAMPLE) return "";     // too small to judge
  if (row.impressions >= OPP.MIN_IMPR && row.ctr < OPP.LOW_CTR) return "high-impr-low-ctr";
  if (row.position >= OPP.SD_LOW && row.position <= OPP.SD_HIGH) return "striking-distance";
  return "";
}

export async function searchReport(range) {
  const { startDate, endDate } = rangeDates(range);
  const [byQuery, byPage, byCountry, byDevice, byDate] = await Promise.all([
    query({ startDate, endDate, dimensions: ["query"], rowLimit: 100 }),
    query({ startDate, endDate, dimensions: ["page"], rowLimit: 100 }),
    query({ startDate, endDate, dimensions: ["country"], rowLimit: 50 }),
    query({ startDate, endDate, dimensions: ["device"], rowLimit: 10 }),
    query({ startDate, endDate, dimensions: ["date"], rowLimit: 100 }),
  ]);
  const t = totals(byDate);
  const row = (r, keyName) => ({ [keyName]: r.keys[0], clicks: r.clicks, impr: r.impressions, ctr: `${(r.ctr * 100).toFixed(1)}%`, pos: Number(r.position.toFixed(1)) });
  return {
    period: { startDate, endDate },
    kpis: { clicks: t.clicks, impressions: t.impressions, ctr: t.ctr, position: t.position },
    series: byDate.map((r) => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions, position: r.position })),
    tabs: {
      queries: byQuery.map((r) => ({ ...row(r, "query"), opp: opportunity(r) })),
      pages: byPage.map((r) => row(r, "page")),
      countries: byCountry.map((r) => row(r, "country")),
      devices: byDevice.map((r) => row(r, "device")),
    },
    opportunityRules: {
      "high-impr-low-ctr": `Impressions ≥ ${OPP.MIN_IMPR} and CTR < ${OPP.LOW_CTR * 100}%`,
      "striking-distance": `Average position between ${OPP.SD_LOW} and ${OPP.SD_HIGH}`,
    },
    delayNote: "Search Console data uses Pacific Time and lags ~2–3 days; rare queries may be withheld.",
  };
}

export async function listSitemaps() {
  const client = await googleClient();
  const { data } = await client.get(`${WM}/sites/${SITE()}/sitemaps`);
  // Deduplicate submitted URL counts across www/apex duplicates by path.
  const seen = new Map();
  (data.sitemap || []).forEach((s) => {
    const path = new URL(s.path).pathname;
    const submitted = Number(s.contents?.[0]?.submitted || 0);
    const errs = Number(s.errors || 0), warns = Number(s.warnings || 0);
    const prev = seen.get(path);
    if (!prev) seen.set(path, { path, submitted, errors: errs, warnings: warns, lastRead: s.lastDownloaded || null, isPending: !!s.isPending });
  });
  return [...seen.values()];
}

// Deduplicated sitemap URL inventory: fetch each submitted sitemap's XML
// (SSRF-safe, bounded) and extract unique <loc> URLs — so www/apex copies of
// the same page are counted ONCE, not doubled.
export async function sitemapInventory(sitemaps) {
  const { assertSafePublicUrl, SSRF_LIMITS } = await import("./ssrfGuard.js");
  const axios = (await import("axios")).default;
  const urls = new Set();
  for (const sm of (sitemaps || []).slice(0, 10)) {
    const full = sm.path.startsWith("http") ? sm.path : `${growthConfig.siteOrigin}${sm.path}`;
    try {
      await assertSafePublicUrl(full);
      const res = await axios.get(full, { timeout: SSRF_LIMITS.timeoutMs, maxContentLength: SSRF_LIMITS.maxBytes, responseType: "text", maxRedirects: 2 });
      const locs = String(res.data).match(/<loc>([^<]+)<\/loc>/g) || [];
      locs.forEach((l) => {
        // normalize host (www vs apex) so duplicates collapse
        try { const u = new URL(l.replace(/<\/?loc>/g, "").trim()); urls.add(u.pathname); } catch {}
      });
    } catch { /* skip unreachable sitemap */ }
  }
  return { uniquePaths: urls.size, sample: [...urls].slice(0, 50) };
}

export async function inspectUrl(inspectionUrl) {
  const client = await googleClient();
  const { data } = await client.post(`${SC}/urlInspection/index:inspect`, {
    inspectionUrl, siteUrl: growthConfig.gscSiteUrl,
  });
  const r = data.inspectionResult || {};
  const idx = r.indexStatusResult || {};
  return {
    url: inspectionUrl,
    verdict: idx.verdict || "UNKNOWN",
    coverage: idx.coverageState || "Unknown",
    googleCanonical: idx.googleCanonical || "—",
    userCanonical: idx.userCanonical || "—",
    crawl: idx.lastCrawlTime || "—",
    robots: idx.robotsTxtState || "—",
    fetch: idx.pageFetchState || "—",
    indexingState: idx.indexingState || "—",
  };
}
