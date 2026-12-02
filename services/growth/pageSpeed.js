// PageSpeed Insights (Lighthouse lab) via REST. The restricted API key is read
// lazily from its file and sent as a query param — the request URL (which then
// contains the key) is NEVER logged. Field (CrUX) data is reported separately
// and only when present; it is never fabricated or shown as zero.
import axios from "axios";
import { getPageSpeedKey } from "./googleAuth.js";

const BASE = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export async function runAudit(url, strategy = "mobile") {
  const key = await getPageSpeedKey();
  const params = new URLSearchParams({ url, strategy });
  ["performance", "accessibility", "best-practices", "seo"].forEach((c) => params.append("category", c));
  params.set("key", key);
  // 60s: Lighthouse runs are slow. Do not retry aggressively (quota).
  const { data } = await axios.get(`${BASE}?${params.toString()}`, { timeout: 60000 });

  const lh = data.lighthouseResult || {};
  const cats = lh.categories || {};
  const audits = lh.audits || {};
  const score = (c) => (cats[c]?.score != null ? Math.round(cats[c].score * 100) : null);
  const metric = (id) => audits[id]?.displayValue || null;

  // Field data (CrUX) if the origin/url has sufficient real-user data.
  const loadingExp = data.loadingExperience?.metrics || null;
  const fieldAvailable = Boolean(loadingExp && Object.keys(loadingExp).length);

  return {
    testedUrl: url,
    strategy,
    at: new Date().toISOString(),
    scores: [
      { l: "Performance", v: score("performance") },
      { l: "Accessibility", v: score("accessibility") },
      { l: "Best practices", v: score("best-practices") },
      { l: "SEO", v: score("seo") },
    ],
    labMetrics: [
      { l: "First Contentful Paint", v: metric("first-contentful-paint") },
      { l: "Speed Index", v: metric("speed-index") },
      { l: "Total Blocking Time", v: metric("total-blocking-time") },
      { l: "Largest Contentful Paint", v: metric("largest-contentful-paint") },
      { l: "Cumulative Layout Shift", v: metric("cumulative-layout-shift") },
    ],
    // CrUX field — NOT lab. TBT is never relabeled as INP.
    fieldAvailable,
    field: fieldAvailable ? [
      { l: "LCP (field)", v: pct(loadingExp.LARGEST_CONTENTFUL_PAINT_MS) },
      { l: "INP (field)", v: pct(loadingExp.INTERACTION_TO_NEXT_PAINT) },
      { l: "CLS (field)", v: pct(loadingExp.CUMULATIVE_LAYOUT_SHIFT_SCORE) },
    ] : [],
    diagnostics: Object.values(audits)
      .filter((a) => a.details?.type === "opportunity" && a.score != null && a.score < 0.9)
      .slice(0, 8)
      .map((a) => ({ title: a.title, sub: a.displayValue || "", detail: a.description || "" })),
  };
}

function pct(m) {
  if (!m) return "Insufficient field data";
  return m.category ? `${m.category}` : "Insufficient field data";
}
