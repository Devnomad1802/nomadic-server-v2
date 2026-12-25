import mongoose from "mongoose";

/**
 * SiteThemeSettings — single source of truth for the website's colour theme.
 *
 * ONE document for the whole platform (keyed by `key: "site-theme"`).
 * Default is "classic" (Terracotta Classic) so the site always renders its
 * established palette unless an admin switches themes.
 */
const auditEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: String, default: "" },
    byEmail: { type: String, default: "" },
    action: { type: String, default: "" }, // e.g. "site_theme_changed"
    detail: { type: String, default: "" },
  },
  { _id: false }
);

const siteThemeSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "site-theme", unique: true, index: true },
    siteTheme: { type: String, default: "classic" },
    updatedByEmail: { type: String, default: "" },
    updatedById: { type: String, default: "" },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true, minimize: false }
);

export const SiteThemeSettings = mongoose.model("SiteThemeSettings", siteThemeSettingsSchema);
