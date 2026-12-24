import mongoose from "mongoose";

/**
 * FestiveSettings — single source of truth for the website's seasonal overlay.
 *
 * ONE document for the whole platform (keyed by `key: "festive"`).
 * Default is deliberately "off" so the site always renders its standard look
 * unless an admin explicitly turns a theme on.
 */
const auditEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: String, default: "" },
    byEmail: { type: String, default: "" },
    action: { type: String, default: "" }, // e.g. "theme_changed"
    detail: { type: String, default: "" },
  },
  { _id: false }
);

const festiveSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "festive", unique: true, index: true },
    activeTheme: { type: String, default: "off" },
    updatedByEmail: { type: String, default: "" },
    updatedById: { type: String, default: "" },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true, minimize: false }
);

export const FestiveSettings = mongoose.model("FestiveSettings", festiveSettingsSchema);
