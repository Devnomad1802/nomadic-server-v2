import mongoose from "mongoose";
import { FormDraft } from "../models/formDrafts.js";
import { smartUploadToS3, deleteFromS3 } from "../middlewares/s3Upload.js";
import { uploadPrivateToS3, getPrivateObjectStream, deletePrivateFromS3 } from "../middlewares/privateS3.js";

/**
 * Admin form drafts — owner-scoped CRUD + draft-scoped media. All routes are
 * Admin-only and every query is filtered by the authenticated admin's id, so
 * one admin can never see or touch another's drafts or uploads.
 *
 * Identity rules (see models/formDrafts.js):
 *  - NEW-record draft (no refId): identified by its own _id. Multiple allowed.
 *  - EDIT draft (refId set): one per (user, formType, refId); Save overwrites.
 */

const ownerId = (req) => req.user?._id;
export const ALLOWED_TYPES = ["host", "trip"];
const MAX_DATA_BYTES = 2 * 1024 * 1024; // 2MB serialised form state — generous, blocks abuse
const DRAFT_MEDIA_FOLDER = "admin/form-drafts";

// Reject non-object / oversized / wrong-type payloads before they hit the DB.
export const validateCore = (formType, data) => {
  if (!formType || !ALLOWED_TYPES.includes(formType)) return "formType must be one of: " + ALLOWED_TYPES.join(", ");
  if (data !== undefined && (typeof data !== "object" || data === null || Array.isArray(data)))
    return "data must be a plain object";
  if (data !== undefined) {
    let size = 0;
    try { size = Buffer.byteLength(JSON.stringify(data), "utf8"); } catch { return "data is not serialisable"; }
    if (size > MAX_DATA_BYTES) return "draft is too large to save";
  }
  return null;
};

export const cleanLabel = (label) => String(label ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);

// Shape sent to the client — never leak private media keys as if public.
const presentDraft = (draft, reqBaseId) => {
  const d = draft.toObject ? draft.toObject() : draft;
  d.media = (d.media || []).map((m) => ({
    _id: m._id,
    field: m.field,
    originalName: m.originalName,
    size: m.size,
    mimetype: m.mimetype,
    isPrivate: m.isPrivate,
    // Public assets expose their CDN URL; private assets expose only an
    // owner-authenticated streaming path (never the raw key or a public URL).
    previewUrl: m.isPrivate ? `/api/form-drafts/${reqBaseId || d._id}/media/${m._id}` : m.url,
  }));
  return d;
};

// POST /api/form-drafts
// Body: { id?, formType, refId?, label?, data?, lastSection?, revision? }
//  - id present     → update that specific draft (owner-scoped) with optimistic
//                     concurrency against `revision`.
//  - refId present  → upsert the single EDIT draft for (user, formType, refId).
//  - neither        → create a NEW-record draft (multiple allowed).
export const saveDraft = async (req, res) => {
  const { id, formType, refId = null, label = "", data = {}, lastSection = "", revision } = req.body || {};
  const err = validateCore(formType, data);
  if (err) return res.status(400).json({ success: false, message: err });

  const user = ownerId(req);
  const patch = { label: cleanLabel(label), data, lastSection: String(lastSection || "").slice(0, 120) };

  // 1) Update an existing draft by id (used by repeated saves of a NEW draft,
  //    and by EDIT drafts once created).
  if (id) {
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid draft id" });
    const existing = await FormDraft.findOne({ _id: id, user, status: { $ne: "deleted" } });
    if (!existing) return res.status(404).json({ success: false, message: "Draft not found" });
    // Optimistic concurrency: a stale tab / out-of-order retry must not clobber newer work.
    if (revision !== undefined && Number(revision) !== existing.revision)
      return res.status(409).json({
        success: false,
        code: "DRAFT_CONFLICT",
        message: "This draft was updated elsewhere. Reload to get the latest version before saving again.",
        data: presentDraft(existing),
      });
    existing.label = patch.label;
    existing.data = patch.data;
    existing.lastSection = patch.lastSection;
    existing.revision += 1;
    await existing.save();
    return res.status(200).json({ success: true, data: presentDraft(existing) });
  }

  // 2) EDIT draft — one per edited entity, Save overwrites.
  if (refId) {
    const updated = await FormDraft.findOneAndUpdate(
      { user, formType, refId: String(refId) },
      { $set: patch, $inc: { revision: 1 }, $setOnInsert: { user, formType, refId: String(refId), schemaVersion: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return res.status(200).json({ success: true, data: presentDraft(updated) });
  }

  // 3) Brand-new NEW-record draft — multiple coexist, keyed by _id.
  const created = await FormDraft.create({ user, formType, refId: null, ...patch, schemaVersion: 1, revision: 1 });
  return res.status(201).json({ success: true, data: presentDraft(created) });
};

// GET /api/form-drafts?formType=host  → the admin's active drafts (newest first).
export const listDrafts = async (req, res) => {
  const filter = { user: ownerId(req), status: { $ne: "deleted" } };
  if (req.query.formType) {
    if (!ALLOWED_TYPES.includes(req.query.formType))
      return res.status(400).json({ success: false, message: "Invalid formType" });
    filter.formType = req.query.formType;
  }
  const drafts = await FormDraft.find(filter).sort({ updatedAt: -1 });
  return res.status(200).json({
    success: true,
    count: drafts.length,
    data: drafts.map((d) => presentDraft(d)),
  });
};

// GET /api/form-drafts/:id  (owner only)
export const getDraft = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
  const draft = await FormDraft.findOne({ _id: req.params.id, user: ownerId(req), status: { $ne: "deleted" } });
  if (!draft) return res.status(404).json({ success: false, message: "Draft not found" });
  return res.status(200).json({ success: true, data: presentDraft(draft) });
};

// DELETE /api/form-drafts/:id  (owner only). No live record is affected. Any
// media uploaded FOR this draft (draftScoped) is removed from storage too;
// shared/published assets are never touched.
export const deleteDraft = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
  const draft = await FormDraft.findOne({ _id: req.params.id, user: ownerId(req) });
  if (!draft) return res.status(404).json({ success: false, message: "Draft not found" });

  await Promise.all(
    (draft.media || [])
      .filter((m) => m.draftScoped && m.key)
      .map((m) => (m.isPrivate ? deletePrivateFromS3(m.key) : deleteFromS3(m.key).catch(() => {})))
  );
  await FormDraft.deleteOne({ _id: draft._id, user: ownerId(req) });
  return res.status(200).json({ success: true, message: "Draft deleted" });
};

// ── Draft-scoped media ──────────────────────────────────────────────────────

export const sniffMedia = (buffer, declaredMime) => {
  if (!buffer || buffer.length < 4) return null;
  const b = buffer;
  if (b.slice(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  // Video containers (mp4/mov) carry "ftyp" at offset 4; accept only for public media.
  if (b.slice(4, 8).toString("latin1") === "ftyp") return declaredMime && declaredMime.startsWith("video/") ? declaredMime : "video/mp4";
  return null;
};

// POST /api/form-drafts/:id/media   (multipart: file=<binary>, field, private?)
// Uploads one file as a durable, draft-scoped asset and returns its reference.
export const uploadDraftMedia = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
  const draft = await FormDraft.findOne({ _id: req.params.id, user: ownerId(req), status: { $ne: "deleted" } });
  if (!draft) return res.status(404).json({ success: false, message: "Draft not found" });
  if (!req.file || !req.file.buffer?.length) return res.status(400).json({ success: false, message: "No file uploaded" });

  const field = cleanLabel(req.body?.field) || "attachment";
  const isPrivate = String(req.body?.private || "") === "true";
  const sniffed = sniffMedia(req.file.buffer, req.file.mimetype);
  if (!sniffed) return res.status(415).json({ success: false, message: "Unsupported or unverifiable file type" });
  // Private (KYC/bank) must be a still document, never a video.
  if (isPrivate && sniffed.startsWith("video/"))
    return res.status(415).json({ success: false, message: "Videos cannot be stored as private documents" });

  let ref;
  if (isPrivate) {
    const key = await uploadPrivateToS3(req.file.buffer, sniffed, `${DRAFT_MEDIA_FOLDER}/private`);
    ref = { field, url: "", key, originalName: req.file.originalname, size: req.file.size, mimetype: sniffed, isPrivate: true, draftScoped: true };
  } else {
    const up = await smartUploadToS3({ ...req.file, mimetype: sniffed }, `${DRAFT_MEDIA_FOLDER}/public`);
    ref = { field, url: up.url, key: up.key, originalName: req.file.originalname, size: req.file.size, mimetype: sniffed, isPrivate: false, draftScoped: true };
  }

  // NOTE: media uploads do NOT bump `revision`. `revision` is the optimistic-
  // concurrency guard for FORM-DATA saves only (a stale tab clobbering newer
  // fields). Media is append-only and uploaded as part of the same Save action
  // immediately after the form save, so counting it here would make a single
  // logical save advance `revision` several times — drift the client can only
  // recover from with a follow-up read, which, if stale, wedges every later
  // save into a false DRAFT_CONFLICT.
  draft.media.push(ref);
  await draft.save();
  const saved = draft.media[draft.media.length - 1];
  return res.status(201).json({
    success: true,
    data: {
      _id: saved._id,
      field: saved.field,
      originalName: saved.originalName,
      size: saved.size,
      mimetype: saved.mimetype,
      isPrivate: saved.isPrivate,
      previewUrl: saved.isPrivate ? `/api/form-drafts/${draft._id}/media/${saved._id}` : saved.url,
    },
  });
};

// GET /api/form-drafts/:id/media/:mediaId  (owner only)
// Public assets redirect to their CDN URL; private assets are streamed back.
export const getDraftMedia = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
  const draft = await FormDraft.findOne({ _id: req.params.id, user: ownerId(req), status: { $ne: "deleted" } }).lean();
  if (!draft) return res.status(404).json({ success: false, message: "Draft not found" });
  const m = (draft.media || []).find((x) => String(x._id) === String(req.params.mediaId));
  if (!m) return res.status(404).json({ success: false, message: "Media not found" });

  if (!m.isPrivate) return res.redirect(m.url);
  const { body, contentType, contentLength } = await getPrivateObjectStream(m.key);
  res.setHeader("Content-Type", contentType);
  if (contentLength) res.setHeader("Content-Length", contentLength);
  res.setHeader("Cache-Control", "private, no-store");
  return body.pipe(res);
};

// DELETE /api/form-drafts/:id/media/:mediaId  (owner only)
export const deleteDraftMedia = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid id" });
  const draft = await FormDraft.findOne({ _id: req.params.id, user: ownerId(req), status: { $ne: "deleted" } });
  if (!draft) return res.status(404).json({ success: false, message: "Draft not found" });
  const m = (draft.media || []).id(req.params.mediaId);
  if (!m) return res.status(404).json({ success: false, message: "Media not found" });

  if (m.draftScoped && m.key) {
    if (m.isPrivate) await deletePrivateFromS3(m.key);
    else await deleteFromS3(m.key).catch(() => {});
  }
  // See uploadDraftMedia: media changes must not advance the form-save
  // concurrency counter.
  m.deleteOne();
  await draft.save();
  return res.status(200).json({ success: true, message: "Media removed" });
};
