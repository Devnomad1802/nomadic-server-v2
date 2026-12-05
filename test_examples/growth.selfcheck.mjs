// Growth & Marketing self-check. Deterministic, offline, NO live Google calls.
// Verifies: UTM build/validate, SSRF guard rejections, error→status mapping,
// path classification, and that disabled integration yields honest pending
// states (never demo data, never a Google request).
import assert from "node:assert";
import { buildUtmUrl, validateCampaignInput } from "../utils/growthUtm.js";
import { assertSafePublicUrl, SsrfError } from "../services/growth/ssrfGuard.js";
import { mapError, ok, unavailable, STATUS } from "../services/growth/envelope.js";
import { classifyPath } from "../services/growth/ga4.js";
import { reports } from "../services/growth/index.js";
import { isGrowthEnabled, growthCapabilities } from "../config/growth.js";

let pass = 0;
const t = (name, fn) => { try { fn(); console.log("  ok -", name); pass++; } catch (e) { console.error("  FAIL -", name, "\n   ", e.message); process.exit(1); }; };
const ta = async (name, fn) => { try { await fn(); console.log("  ok -", name); pass++; } catch (e) { console.error("  FAIL -", name, "\n   ", e.message); process.exit(1); }; };

console.log("growth.selfcheck");

// --- UTM ---
t("buildUtmUrl requires source/medium/campaign", () => {
  assert.throws(() => buildUtmUrl({ url: "https://x.com" }), /utm_source required/);
  assert.throws(() => buildUtmUrl({ url: "https://x.com", source: "s" }), /utm_medium required/);
  assert.throws(() => buildUtmUrl({ url: "https://x.com", source: "s", medium: "m" }), /utm_campaign required/);
});
t("buildUtmUrl preserves existing params + adds utm", () => {
  const u = buildUtmUrl({ url: "https://www.nomadictownies.com/x?a=1", source: "instagram", medium: "social", campaign: "dec", content: "c1" });
  const p = new URL(u).searchParams;
  assert.equal(p.get("a"), "1");
  assert.equal(p.get("utm_source"), "instagram");
  assert.equal(p.get("utm_campaign"), "dec");
  assert.equal(p.get("utm_content"), "c1");
  assert.equal(p.has("utm_term"), false);
});
t("validateCampaignInput flags missing fields", () => {
  const r = validateCampaignInput({ utmMedium: "social" });
  assert.equal(r.valid, false);
  assert.ok(r.errors.name && r.errors.utmSource && r.errors.destinationUrl);
});

// --- SSRF guard (pre-DNS rejections, deterministic offline) ---
await ta("ssrf blocks http scheme", async () => {
  await assert.rejects(() => assertSafePublicUrl("http://www.nomadictownies.com/"), (e) => e instanceof SsrfError && /HTTPS/.test(e.message));
});
await ta("ssrf blocks non-allowlisted host", async () => {
  await assert.rejects(() => assertSafePublicUrl("https://evil.example.com/"), (e) => e instanceof SsrfError && /allowlist/i.test(e.message));
});
await ta("ssrf blocks credentials in URL", async () => {
  await assert.rejects(() => assertSafePublicUrl("https://user:pass@www.nomadictownies.com/"), (e) => e instanceof SsrfError);
});
await ta("ssrf rejects invalid URL", async () => {
  await assert.rejects(() => assertSafePublicUrl("not a url"), (e) => e instanceof SsrfError);
});

// --- error → honest status mapping ---
t("mapError maps auth/permission/quota/server", () => {
  assert.equal(mapError({ response: { status: 401 } }).status, STATUS.AUTH_ERROR);
  assert.equal(mapError({ response: { status: 403 } }).status, STATUS.PERMISSION_ERROR);
  assert.equal(mapError({ response: { status: 429 } }).status, STATUS.RATE_LIMITED);
  assert.equal(mapError({ response: { status: 500 } }).status, STATUS.UNAVAILABLE);
});
t("envelope shapes", () => {
  const good = ok({ a: 1 });
  assert.equal(good.available, true); assert.equal(good.source, "live");
  const bad = unavailable(STATUS.PENDING, "pending");
  assert.equal(bad.available, false); assert.equal(bad.data, null);
});

// --- path classification uses real route prefixes ---
t("classifyPath (incl. /trips/ → Experiences)", () => {
  assert.equal(classifyPath("/"), "Other");
  assert.equal(classifyPath("/trips/banaras"), "Experiences");   // actual public route
  assert.equal(classifyPath("/experiences/x"), "Experiences");    // legacy
  assert.equal(classifyPath("/hosts/y"), "Hosts");
  assert.equal(classifyPath("/destinations/z"), "Destinations");
  assert.equal(classifyPath("/blog/a"), "Blogs");
  assert.equal(classifyPath("/trips/x?utm_source=ig"), "Experiences"); // query stripped
});

// --- disabled integration → honest pending, no Google call, no demo data ---
t("integration disabled by default", () => {
  assert.equal(isGrowthEnabled(), false);
  assert.equal(growthCapabilities().booking, true);
});
await ta("disabled reports return verification_pending (no network)", async () => {
  for (const fn of [reports.traffic, reports.search]) {
    const r = await fn("28d");
    assert.equal(r.available, false);
    assert.equal(r.status, STATUS.PENDING);
    assert.equal(r.data, null); // never demo
  }
});
await ta("integrations health honest when disabled", async () => {
  const list = await reports.integrations();
  assert.ok(Array.isArray(list) && list.length === 5);
  const crux = list.find((x) => x.name === "CrUX");
  assert.equal(crux.status, STATUS.NOT_CONFIGURED);
  // no provider is "connected" while disabled, and no fake timestamps
  assert.ok(list.every((x) => x.status !== STATUS.OK));
  assert.ok(list.every((x) => x.lastSync === null));
});

console.log(`growth.selfcheck: ${pass} checks passed`);
