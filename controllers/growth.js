// Growth & Marketing admin controllers. All routes are admin-protected at the
// router (isAdmin). Reporting delegates to services/growth (honest envelopes,
// no demo substitution). Campaign CRUD uses the isolated GrowthCampaign model.
import { reports } from "../services/growth/index.js";
import { assertSafePublicUrl, SsrfError } from "../services/growth/ssrfGuard.js";
import { GrowthCampaign } from "../models/index.js";
import { buildUtmUrl, validateCampaignInput } from "../utils/growthUtm.js";
import { growthConfig } from "../config/growth.js";

const RANGES = new Set(["today", "yesterday", "2d", "3d", "7d", "14d", "28d", "30d", "90d"]);
const range = (req) => (RANGES.has(req.query.range) ? req.query.range : "28d");

// ---- Reporting (read) -------------------------------------------------------
export const getOverview = async (req, res) => res.json(await reports.overview(range(req)));
export const getTraffic = async (req, res) => res.json(await reports.traffic(range(req)));
export const getRealtime = async (_req, res) => res.json(await reports.realtime());
export const getSearch = async (req, res) => res.json(await reports.search(range(req)));
export const getSitemaps = async (_req, res) => res.json(await reports.sitemaps());
export const getConversions = async (req, res) => res.json(await reports.conversions(range(req)));
export const getIntegrations = async (_req, res) => res.json({ success: true, data: await reports.integrations() });

// URL inspection — must be an allowlisted public site URL (SSRF-safe).
export const inspectUrl = async (req, res) => {
  const url = req.body?.url;
  try { await assertSafePublicUrl(url); }
  catch (e) { return res.status(400).json({ success: false, message: e instanceof SsrfError ? e.message : "Invalid URL" }); }
  res.json(await reports.inspect(url));
};

// PageSpeed audit — validated URL + strategy; bounded/cached in the service.
export const runPerformanceAudit = async (req, res) => {
  const url = req.body?.url || growthConfig.siteOrigin;
  const strategy = req.body?.strategy === "desktop" ? "desktop" : "mobile";
  try { await assertSafePublicUrl(url); }
  catch (e) { return res.status(400).json({ success: false, message: e instanceof SsrfError ? e.message : "Invalid URL" }); }
  res.json(await reports.performance(url, strategy));
};

// Technical SEO audit over a bounded set of allowlisted URLs.
export const runSeoAudit = async (req, res) => {
  const urls = Array.isArray(req.body?.urls) && req.body.urls.length
    ? req.body.urls
    : [growthConfig.siteOrigin + "/"];
  for (const u of urls) {
    try { await assertSafePublicUrl(u); }
    catch (e) { return res.status(400).json({ success: false, message: `${u}: ${e.message}` }); }
  }
  res.json(await reports.seoAudit(urls));
};
export const getSeoIssues = async (req, res) => res.json(await reports.seoAudit([growthConfig.siteOrigin + "/"]));

// Integration test/sync — genuine protected ops. While disabled, honest pending.
export const testIntegration = async (req, res) => {
  const providers = await reports.integrations();
  const p = providers.find((x) => x.name.toLowerCase().includes(String(req.params.provider || "").toLowerCase()));
  if (!p) return res.status(404).json({ success: false, message: "Unknown provider" });
  res.json({ success: true, provider: p.name, status: p.status, verified: p.status === "connected", lastSync: p.lastSync || null });
};
export const syncIntegration = async (req, res) => testIntegration(req, res);

// ---- Campaigns (CRUD + attribution) ----------------------------------------
export const listCampaigns = async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, parseInt(req.query.limit, 10) || 25);
  const sort = ["name", "status", "spend", "createdAt"].includes(req.query.sort) ? req.query.sort : "createdAt";
  const order = req.query.order === "asc" ? 1 : -1;
  const [rows, total] = await Promise.all([
    GrowthCampaign.find().sort({ [sort]: order }).skip((page - 1) * limit).limit(limit).lean(),
    GrowthCampaign.countDocuments(),
  ]);
  res.json({
    success: true, page, limit, total,
    data: rows.map((c) => ({ ...c, trackingUrl: safeBuild(c) })),
    // GA4 sessions vs outbound clicks are distinct; outbound click tracking is
    // not implemented unless a verified mechanism exists.
    clickTracking: false,
  });
};

const safeBuild = (c) => {
  try { return buildUtmUrl({ url: c.destinationUrl, source: c.utmSource, medium: c.utmMedium, campaign: c.name, content: c.utmContent, term: c.utmTerm }); }
  catch { return null; }
};

export const createCampaign = async (req, res) => {
  const { valid, errors } = validateCampaignInput(req.body);
  if (!valid) return res.status(400).json({ success: false, errors });
  try {
    const doc = await GrowthCampaign.create({ ...req.body, createdBy: req.user?._id });
    res.status(201).json({ success: true, data: { ...doc.toObject(), trackingUrl: safeBuild(doc) } });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ success: false, message: "Campaign name already exists" });
    res.status(500).json({ success: false, message: "Could not create campaign" });
  }
};

export const updateCampaign = async (req, res) => {
  const patch = { ...req.body };
  if (patch.status === "archived") patch.archivedAt = new Date();
  const doc = await GrowthCampaign.findByIdAndUpdate(req.params.id, patch, { new: true, runValidators: true });
  if (!doc) return res.status(404).json({ success: false, message: "Campaign not found" });
  res.json({ success: true, data: { ...doc.toObject(), trackingUrl: safeBuild(doc) } });
};

// Stateless UTM preview (no persistence) for the builder.
export const buildTrackingUrl = async (req, res) => {
  try {
    const url = buildUtmUrl({
      url: req.body?.url, source: req.body?.source, medium: req.body?.medium,
      campaign: req.body?.campaign, content: req.body?.content, term: req.body?.term,
    });
    res.json({ success: true, url });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
};
