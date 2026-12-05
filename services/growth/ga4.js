// GA4 Data API (historical + realtime) via REST, normalized to the admin shapes.
// Timezone/reporting-delay handled by GA4; we pass date ranges only.
import { googleClient } from "./googleAuth.js";
import { growthConfig } from "../../config/growth.js";

const BASE = "https://analyticsdata.googleapis.com/v1beta";
const prop = () => `properties/${growthConfig.ga4PropertyId}`;

function rangeToDates(range) {
  // GA4 relative-date tokens. endDate=today except single-day ranges.
  switch (range) {
    case "today": return { startDate: "today", endDate: "today" };
    case "yesterday": return { startDate: "yesterday", endDate: "yesterday" };
    case "2d": return { startDate: "1daysAgo", endDate: "today" };
    case "3d": return { startDate: "2daysAgo", endDate: "today" };
    case "7d": return { startDate: "7daysAgo", endDate: "today" };
    case "14d": return { startDate: "14daysAgo", endDate: "today" };
    case "28d": return { startDate: "28daysAgo", endDate: "today" };
    case "30d": return { startDate: "30daysAgo", endDate: "today" };
    case "90d": return { startDate: "90daysAgo", endDate: "today" };
    default: return { startDate: "28daysAgo", endDate: "today" };
  }
}

async function runReport(body) {
  const client = await googleClient();
  const { data } = await client.post(`${BASE}/${prop()}:runReport`, body);
  return data;
}
async function runRealtime(body) {
  const client = await googleClient();
  const { data } = await client.post(`${BASE}/${prop()}:runRealtimeReport`, body);
  return data;
}

// Normalize a GA4 report into array<object> keyed by dimension/metric names.
function normalize(report) {
  const dims = (report.dimensionHeaders || []).map((h) => h.name);
  const mets = (report.metricHeaders || []).map((h) => h.name);
  return (report.rows || []).map((r) => {
    const o = {};
    (r.dimensionValues || []).forEach((v, i) => { o[dims[i]] = v.value; });
    (r.metricValues || []).forEach((v, i) => { o[mets[i]] = Number(v.value); });
    return o;
  });
}

// Classify a page path into a content type using ACTUAL public route prefixes.
// NOTE: verify these against production routes before relying on them.
// Public site serves experiences under /trips/ (and legacy /experiences/).
export function classifyPath(path = "") {
  const p = (path || "").split("?")[0];
  if (p === "/") return "Other";
  if (p.startsWith("/trips") || p.startsWith("/experiences")) return "Experiences";
  if (p.startsWith("/hosts") || p.startsWith("/host/")) return "Hosts";
  if (p.startsWith("/destinations")) return "Destinations";
  if (p.startsWith("/blog")) return "Blogs";
  return "Other";
}

// Listing/index pages that must NOT appear in individual item rankings.
const LISTING_PATHS = new Set(["/", "/trips", "/experiences", "/hosts", "/destinations", "/blog", "/blogs"]);
const isListing = (p) => LISTING_PATHS.has((p || "").split("?")[0].replace(/\/$/, "") || "/");

export async function trafficReport(range) {
  const dateRanges = [rangeToDates(range)];
  const [totals, trend, acq, geoC, geoCity, devices, landing] = await Promise.all([
    runReport({ dateRanges, metrics: ["activeUsers", "newUsers", "sessions", "engagedSessions", "screenPageViews", "engagementRate", "averageSessionDuration"].map((name) => ({ name })) }),
    runReport({ dateRanges, dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }] }),
    runReport({ dateRanges, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "engagementRate" }] }),
    runReport({ dateRanges, dimensions: [{ name: "country" }], metrics: [{ name: "activeUsers" }, { name: "sessions" }], limit: 10 }),
    runReport({ dateRanges, dimensions: [{ name: "city" }], metrics: [{ name: "activeUsers" }], limit: 10 }),
    runReport({ dateRanges, dimensions: [{ name: "deviceCategory" }], metrics: [{ name: "activeUsers" }] }),
    runReport({ dateRanges, dimensions: [{ name: "landingPage" }], metrics: [{ name: "sessions" }, { name: "engagementRate" }], limit: 25 }),
  ]);
  const t = normalize(totals)[0] || {};
  return {
    kpis: t,
    trend: normalize(trend).map((r) => ({ date: r.date, current: r.sessions })),
    acquisition: normalize(acq).map((r) => ({ channel: r.sessionDefaultChannelGroup, users: r.activeUsers, sessions: r.sessions, eng: `${(r.engagementRate * 100).toFixed(0)}%` })),
    geoCountry: normalize(geoC).map((r) => ({ country: r.country, users: r.activeUsers, sessions: r.sessions })),
    geoCity: normalize(geoCity).map((r) => ({ city: r.city, users: r.activeUsers })),
    devices: normalize(devices).map((r) => ({ l: r.deviceCategory, v: r.activeUsers })),
    landing: normalize(landing).map((r) => ({ page: r.landingPage, type: classifyPath(r.landingPage), sessions: r.sessions, eng: `${(r.engagementRate * 100).toFixed(0)}%` })),
  };
}

export async function realtimeReport() {
  const data = await runRealtime({ metrics: [{ name: "activeUsers" }] });
  const rows = normalize(data);
  const active = rows.reduce((s, r) => s + (r.activeUsers || 0), 0);
  return { active, window: "Last 30 minutes" };
}

// Top content by type (Experiences / Hosts / Destinations / Blogs) from GA4
// page views — fills the Overview "top" lists. Uses ACTUAL public route
// prefixes via classifyPath (verify against production routes).
export async function topContent(range) {
  const data = await runReport({
    dateRanges: [rangeToDates(range)],
    dimensions: [{ name: "pagePath" }],
    metrics: [{ name: "screenPageViews" }],
    limit: 200,
  });
  // Exclude listing/index pages — rankings are of individual items only.
  const rows = normalize(data)
    .filter((r) => !isListing(r.pagePath))
    .map((r) => ({ path: r.pagePath, type: classifyPath(r.pagePath), views: r.screenPageViews }));
  const top = (type, k = 5) => rows.filter((r) => r.type === type).sort((a, b) => b.views - a.views).slice(0, k)
    .map((r) => ({ name: r.path, slug: r.path, views: r.views }));
  return {
    experiences: top("Experiences"),
    hosts: top("Hosts"),
    destinations: top("Destinations"),
    blogs: top("Blogs"),
  };
}

// GA4 funnel events for conversion reporting (top of funnel only; payment is
// backend-authoritative). Returns per-event counts if the events exist.
export async function funnelEvents(range) {
  const data = await runReport({
    dateRanges: [rangeToDates(range)],
    dimensions: [{ name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: ["experience_view", "batch_select", "booking_start", "checkout_start"] } } },
  });
  const out = {};
  normalize(data).forEach((r) => { out[r.eventName] = r.eventCount; });
  return out;
}
