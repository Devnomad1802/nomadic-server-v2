import mongoose from "mongoose";

/**
 * FormDraft — per-admin saved state of an in-progress Admin form (Add/Edit
 * Host, Add/Edit Trip, reusable for other admin forms later). Stores the
 * serialisable form fields as a JSON blob plus durable references to any media
 * already uploaded for the draft (so uploads survive reload without re-picking
 * the file).
 *
 * A draft is NEVER a live record — saving a draft creates no Host/Trip/etc, so
 * it can never appear on the public site, activate a dashboard, reserve seats,
 * or send emails. Scoped to the owning admin (`user`).
 *
 * Draft identity:
 *  - NEW record drafts (refId null): identified by their own `_id`. Multiple
 *    independent new-record drafts may coexist for the same admin + formType.
 *  - EDIT drafts (refId = the entity id being edited): at most one per
 *    (user, formType, refId), enforced by the partial unique index below, so
 *    re-editing the same host/trip updates the same draft instead of piling up.
 */
const draftMediaSchema = new mongoose.Schema(
  {
    field: { type: String, required: true }, // which form field this belongs to (e.g. "bannerImage", "gallery", "aadhaarFront")
    url: { type: String, default: "" }, // public URL (empty for private/sensitive assets)
    key: { type: String, required: true }, // S3 object key (the durable reference)
    originalName: { type: String, default: "" },
    size: { type: Number, default: 0 },
    mimetype: { type: String, default: "" },
    isPrivate: { type: Boolean, default: false }, // sensitive (KYC/bank) → private bucket, streamed via authed endpoint
    draftScoped: { type: Boolean, default: true }, // uploaded for THIS draft → safe to delete when the draft is deleted
  },
  { _id: true, timestamps: true }
);

const formDraftSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    formType: { type: String, required: true, enum: ["host", "trip"] },
    refId: { type: String, default: null }, // entity id when drafting an EDIT; null for a NEW record
    label: { type: String, default: "" }, // human label for the drafts list (host name / trip title)
    data: { type: mongoose.Schema.Types.Mixed, default: {} }, // serialisable form state
    media: { type: [draftMediaSchema], default: [] }, // durable refs to media uploaded for this draft
    lastSection: { type: String, default: "" }, // last active accordion/section, for resume
    schemaVersion: { type: Number, default: 1 },
    revision: { type: Number, default: 0 }, // bumped on every successful save — optimistic concurrency
    status: { type: String, enum: ["draft", "converted", "deleted"], default: "draft", index: true },
  },
  { timestamps: true, minimize: false }
);

// One EDIT draft per edited entity. New-record drafts (refId null) are NOT
// covered by this partial index, so multiple may coexist (keyed by _id).
formDraftSchema.index(
  { user: 1, formType: 1, refId: 1 },
  { unique: true, partialFilterExpression: { refId: { $type: "string" } }, name: "edit_draft_unique" }
);

// Drafts list is queried by (user, formType, status) sorted by updatedAt.
formDraftSchema.index({ user: 1, formType: 1, status: 1, updatedAt: -1 }, { name: "drafts_listing" });

export const FormDraft = mongoose.model("FormDraft", formDraftSchema);
