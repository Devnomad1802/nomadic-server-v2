// Travel Essentials controllers.
// Public: list published partners + outbound-click attribution.
// Admin: full CRUD (behind isAdmin at the route layer). Logos go to public S3
// via the shared uploadFilesToS3 middleware; optional pasted URL also accepted.
import { TravelPartner, TRAVEL_PARTNER_CATEGORIES } from "../models/index.js";
import { uploadFilesToS3, deleteFromS3 } from "../middlewares/s3Upload.js";

const PUBLIC_FIELDS = "-createdBy -logoKey -__v -photos.key";

const MAX_PHOTOS = 6;

// Pasted photo URLs may arrive as an array, a JSON string, or a newline/comma list.
const parsePhotoUrls = (val) => {
  if (Array.isArray(val)) return val.map((s) => String(s).trim()).filter(Boolean);
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return [];
    if (s.startsWith("[")) {
      try { const p = JSON.parse(s); return Array.isArray(p) ? p.map((x) => String(x).trim()).filter(Boolean) : []; }
      catch { /* fall through to split */ }
    }
    return s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
  }
  return [];
};

// The ordered list of EXISTING photos an edit wants to keep: a JSON array of
// { url, key } (key optional). Order here is the desired display order.
const parseKeptPhotos = (val) => {
  let arr = val;
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return [];
    try { arr = JSON.parse(s); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((p) => (p && typeof p === "object" ? { url: String(p.url || "").trim(), key: String(p.key || "").trim() } : { url: String(p || "").trim(), key: "" }))
    .filter((p) => p.url);
};

const slugify = (str) =>
  String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// Ensure a unique slug (append -2, -3… on collision), excluding the current doc.
const uniqueSlug = async (base, excludeId = null) => {
  let slug = slugify(base) || "partner";
  let candidate = slug;
  for (let i = 2; ; i++) {
    const clash = await TravelPartner.findOne({
      slug: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).select("_id").lean();
    if (!clash) return candidate;
    candidate = `${slug}-${i}`;
  }
};

// highlights may arrive as an array, a JSON string, or a newline/comma list.
const parseHighlights = (val) => {
  if (Array.isArray(val)) return val.map((s) => String(s).trim()).filter(Boolean).slice(0, 8);
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return [];
    if (s.startsWith("[")) {
      try { const p = JSON.parse(s); return Array.isArray(p) ? p.map((x) => String(x).trim()).filter(Boolean).slice(0, 8) : []; }
      catch { /* fall through to split */ }
    }
    return s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  }
  return [];
};

const toBool = (v) => v === true || v === "true" || v === "1" || v === 1;

// ── PUBLIC ───────────────────────────────────────────────────────────────────
// GET /api/travel-essentials — published partners only, in page order.
export const listPublicPartners = async (_req, res) => {
  const partners = await TravelPartner.find({ status: "published" })
    .select(PUBLIC_FIELDS)
    .sort({ featured: -1, order: 1, createdAt: -1 })
    .lean();
  res.json({ success: true, count: partners.length, data: partners });
};

// POST /api/travel-essentials/:id/click — outbound attribution counter.
// Fire-and-forget from the client; never blocks the link. Published only.
export const trackClick = async (req, res) => {
  const partner = await TravelPartner.findOneAndUpdate(
    { _id: req.params.id, status: "published" },
    { $inc: { clicks: 1 } },
    { new: false }
  ).select("_id").lean();
  if (!partner) return res.status(404).json({ success: false, message: "Partner not found" });
  res.json({ success: true });
};

// ── ADMIN ────────────────────────────────────────────────────────────────────
// GET /api/admin/travel-essentials — all partners (incl. drafts).
export const adminListPartners = async (_req, res) => {
  const partners = await TravelPartner.find({})
    .sort({ order: 1, createdAt: -1 })
    .lean();
  res.json({ success: true, count: partners.length, data: partners });
};

// GET /api/admin/travel-essentials/:id
export const adminGetPartner = async (req, res) => {
  const partner = await TravelPartner.findById(req.params.id).lean();
  if (!partner) return res.status(404).json({ success: false, message: "Partner not found" });
  res.json({ success: true, data: partner });
};

// Shared body → fields mapper (used by create + update). `partial` keeps
// update from clobbering unspecified fields.
const applyBody = (target, body, { partial } = { partial: false }) => {
  const set = (key, val) => { if (!partial || body[key] !== undefined) target[key] = val; };
  if (body.name !== undefined) target.name = String(body.name).trim();
  if (body.category !== undefined) {
    target.category = TRAVEL_PARTNER_CATEGORIES.includes(body.category) ? body.category : "other";
  }
  set("tagline", String(body.tagline ?? "").trim());
  set("description", String(body.description ?? "").trim());
  if (body.affiliateUrl !== undefined) target.affiliateUrl = String(body.affiliateUrl).trim();
  set("ctaLabel", String(body.ctaLabel ?? "").trim());
  set("brandColor", String(body.brandColor ?? "").trim());
  set("badge", String(body.badge ?? "").trim());
  set("discountNote", String(body.discountNote ?? "").trim());
  set("coverage", String(body.coverage ?? "").trim());
  if (body.highlights !== undefined) target.highlights = parseHighlights(body.highlights);
  if (body.featured !== undefined) target.featured = toBool(body.featured);
  if (body.status !== undefined) target.status = body.status === "draft" ? "draft" : "published";
  if (body.order !== undefined) target.order = Number(body.order) || 0;
  // logoUrl may be pasted directly (no file). A file upload overrides it later.
  if (body.logoUrl !== undefined) target.logoUrl = String(body.logoUrl).trim();
};

// POST /api/admin/travel-essentials — multipart (optional `logo` file) or JSON.
// Returns a Promise that settles once the response is sent, so the catchAsync
// wrapper's .catch(next) has something to attach to (the upload runs in a
// callback, so this handler can't simply be `async`).
export const adminCreatePartner = (req, res) =>
  new Promise((resolve) => {
    uploadFilesToS3([
      { name: "logo", maxCount: 1 },
      { name: "photos", maxCount: MAX_PHOTOS },
    ])(req, res, async (err) => {
      if (err) { res.status(500).json({ success: false, message: "Logo upload failed" }); return resolve(); }
      try {
        const body = req.body || {};
        if (!body.name || !String(body.name).trim()) {
          res.status(400).json({ success: false, message: "Name is required" }); return resolve();
        }
        if (!body.affiliateUrl || !String(body.affiliateUrl).trim()) {
          res.status(400).json({ success: false, message: "Affiliate URL is required" }); return resolve();
        }
        const partner = new TravelPartner({ createdBy: req.user?._id });
        applyBody(partner, body, { partial: false });
        partner.slug = await uniqueSlug(body.slug || body.name);

        const uploaded = req.uploadedFiles?.logo?.[0];
        if (uploaded?.url) { partner.logoUrl = uploaded.url; partner.logoKey = uploaded.key || ""; }

        // Photos: pasted URLs first, then uploaded files (both capped at MAX_PHOTOS).
        const photos = [];
        for (const u of parsePhotoUrls(body.photoUrls)) photos.push({ url: u, key: "" });
        for (const f of (req.uploadedFiles?.photos || [])) if (f?.url) photos.push({ url: f.url, key: f.key || "" });
        partner.photos = photos.slice(0, MAX_PHOTOS);

        await partner.save();
        res.status(201).json({ success: true, data: partner });
      } catch (e) {
        if (e?.code === 11000) res.status(409).json({ success: false, message: "Slug already exists" });
        else res.status(500).json({ success: false, message: e?.message || "Could not create partner" });
      }
      resolve();
    });
  });

// PATCH /api/admin/travel-essentials/:id — multipart (optional `logo`) or JSON.
export const adminUpdatePartner = (req, res) =>
  new Promise((resolve) => {
    uploadFilesToS3([
      { name: "logo", maxCount: 1 },
      { name: "photos", maxCount: MAX_PHOTOS },
    ])(req, res, async (err) => {
      if (err) { res.status(500).json({ success: false, message: "Logo upload failed" }); return resolve(); }
      try {
        const partner = await TravelPartner.findById(req.params.id);
        if (!partner) { res.status(404).json({ success: false, message: "Partner not found" }); return resolve(); }

        const body = req.body || {};
        applyBody(partner, body, { partial: true });
        if (body.name !== undefined || body.slug !== undefined) {
          partner.slug = await uniqueSlug(body.slug || partner.name, partner._id);
        }

        const uploaded = req.uploadedFiles?.logo?.[0];
        if (uploaded?.url) {
          const oldKey = partner.logoKey;
          partner.logoUrl = uploaded.url;
          partner.logoKey = uploaded.key || "";
          if (oldKey) deleteFromS3(oldKey).catch(() => {}); // best-effort orphan cleanup
        }

        // Photos reconciliation — only when the edit mentions photos at all, so
        // existing partners with no photo fields in the payload are untouched.
        const newPhotoFiles = req.uploadedFiles?.photos || [];
        const touchesPhotos =
          body.existingPhotos !== undefined || body.photoUrls !== undefined || newPhotoFiles.length > 0;
        if (touchesPhotos) {
          const prev = Array.isArray(partner.photos) ? partner.photos : [];
          const kept = parseKeptPhotos(body.existingPhotos); // ordered survivors
          const keptIds = new Set(kept.flatMap((p) => [p.key, p.url].filter(Boolean)));

          // Delete S3 objects for our photos the edit dropped (pasted URLs have no key).
          for (const p of prev) {
            if (p.key && !keptIds.has(p.key) && !keptIds.has(p.url)) deleteFromS3(p.key).catch(() => {});
          }

          const next = kept.map((p) => ({ url: p.url, key: p.key || "" }));
          for (const u of parsePhotoUrls(body.photoUrls)) next.push({ url: u, key: "" });
          for (const f of newPhotoFiles) if (f?.url) next.push({ url: f.url, key: f.key || "" });
          partner.photos = next.slice(0, MAX_PHOTOS);
        }

        await partner.save();
        res.json({ success: true, data: partner });
      } catch (e) {
        if (e?.code === 11000) res.status(409).json({ success: false, message: "Slug already exists" });
        else res.status(500).json({ success: false, message: e?.message || "Could not update partner" });
      }
      resolve();
    });
  });

// DELETE /api/admin/travel-essentials/:id
export const adminDeletePartner = async (req, res) => {
  const partner = await TravelPartner.findByIdAndDelete(req.params.id).lean();
  if (!partner) return res.status(404).json({ success: false, message: "Partner not found" });
  if (partner.logoKey) deleteFromS3(partner.logoKey).catch(() => {}); // best-effort
  for (const p of (partner.photos || [])) if (p?.key) deleteFromS3(p.key).catch(() => {});
  res.json({ success: true });
};

// POST /api/admin/travel-essentials/reorder — body { items: [{ id, order }] }.
export const adminReorderPartners = async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ success: false, message: "No items to reorder" });
  await Promise.all(
    items
      .filter((it) => it && it.id)
      .map((it) => TravelPartner.updateOne({ _id: it.id }, { $set: { order: Number(it.order) || 0 } }))
  );
  res.json({ success: true });
};
