// Controlled, SSRF-safe technical SEO auditor for authorized public URLs.
// Fetches server-rendered HTML (bounded size/time/redirects) and extracts SEO
// signals with light, dependency-free parsing. Reports real findings and audit
// limitations (JS-rendered content not executed). Never modifies any content.
import axios from "axios";
import { assertSafePublicUrl, SSRF_LIMITS, SsrfError } from "./ssrfGuard.js";

// Fetch HTML safely: https-only, allowlisted host, public IP, size/time capped.
async function fetchHtml(url) {
  await assertSafePublicUrl(url);
  const res = await axios.get(url, {
    timeout: SSRF_LIMITS.timeoutMs,
    maxRedirects: 0,               // handle redirects manually, re-validating each
    maxContentLength: SSRF_LIMITS.maxBytes,
    validateStatus: () => true,
    responseType: "text",
    headers: { "User-Agent": "NomadicTowniesSEOAudit/1.0" },
  });
  return { status: res.status, headers: res.headers, html: typeof res.data === "string" ? res.data : "" };
}

const tag = (html, re) => { const m = html.match(re); return m ? m[1].trim() : null; };

export async function auditUrl(url) {
  let r;
  try { r = await fetchHtml(url); }
  catch (e) { if (e instanceof SsrfError) throw e; throw new Error(`Fetch failed: ${e.message}`); }

  const issues = [];
  const add = (sev, type, evidence, fix) => issues.push({ url, sev, type, issue: type, evidence, fix, checked: new Date().toISOString() });

  // HTTP status / redirects (intentional redirects are NOT errors; just reported).
  if (r.status >= 500) add("high", "Server error", `HTTP ${r.status}`, "Investigate the server response.");
  else if (r.status === 404) add("high", "Broken URL (404)", `HTTP 404`, "Fix or 301-redirect this URL.");
  else if (r.status >= 300 && r.status < 400) {
    issues.push({ url, sev: "info", type: "Redirect (intentional)", issue: "Redirect", evidence: `HTTP ${r.status} → ${r.headers.location || ""}`, fix: "No action if intentional.", checked: new Date().toISOString() });
  }

  const html = r.html || "";
  const title = tag(html, /<title[^>]*>([^<]*)<\/title>/i);
  const desc = tag(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  const canonical = tag(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i);
  const robots = tag(html, /<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i);
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const imgsNoAlt = imgs.filter((i) => !/\balt\s*=/.test(i)).length;
  const hasOg = /<meta[^>]+property=["']og:/i.test(html);
  const hasJsonLd = /<script[^>]+type=["']application\/ld\+json["']/i.test(html);

  if (r.status === 200) {
    if (!title) add("high", "Missing title", "No <title> in <head>.", "Add a unique page title.");
    if (!desc) add("high", "Missing meta description", "No <meta name=description>.", "Add a 140–160 char description.");
    if (!canonical) add("med", "Missing canonical", "No rel=canonical link.", "Add a self-referential canonical.");
    if (h1Count === 0) add("med", "Missing H1", "No <h1> heading.", "Add a single descriptive H1.");
    if (h1Count > 1) add("low", "Multiple H1", `${h1Count} <h1> tags.`, "Use one H1 per page.");
    if (imgsNoAlt > 0) add("med", "Images missing alt", `${imgsNoAlt}/${imgs.length} <img> without alt.`, "Add descriptive alt text.");
    if (!hasOg) add("low", "Missing Open Graph", "No og: meta tags.", "Add Open Graph tags for sharing.");
    if (!hasJsonLd) add("low", "No structured data", "No JSON-LD found.", "Add relevant schema.org JSON-LD.");
  }

  return {
    url,
    status: r.status,
    signals: { title, description: desc, canonical, robots, h1Count, imgCount: imgs.length, imgsNoAlt, hasOg, hasJsonLd },
    issues,
    limitation: "Server-rendered HTML only — client-side JS-injected SEO tags are not evaluated.",
  };
}

// Audit a bounded set of allowlisted URLs with limited concurrency.
export async function auditUrls(urls = []) {
  const unique = [...new Set(urls)].slice(0, 25);
  const out = [];
  const queue = [...unique];
  const workers = Array.from({ length: Math.min(SSRF_LIMITS.maxConcurrency, queue.length) }, async () => {
    while (queue.length) {
      const u = queue.shift();
      try { out.push(await auditUrl(u)); }
      catch (e) { out.push({ url: u, error: e.message, issues: [] }); }
    }
  });
  await Promise.all(workers);
  const issues = out.flatMap((r) => r.issues || []);
  const summary = { high: issues.filter((i) => i.sev === "high").length, med: issues.filter((i) => i.sev === "med").length, low: issues.filter((i) => i.sev === "low").length };
  return { summary, rows: issues, audited: out.map((r) => ({ url: r.url, status: r.status, error: r.error })), lastRun: new Date().toISOString() };
}
