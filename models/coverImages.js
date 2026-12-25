import mongoose from "mongoose";

const coverImageSchema = mongoose.Schema({
  home: [{ type: String, required: false }], // Changed to array for multiple images
  // Optional click-through link for each home image, same order as `home`.
  // "" = no link. Only site paths ("/trips/...") or https:// URLs are stored.
  homeLinks: [{ type: String, default: "" }],
  // Optional short text overlaid on each home image, same order as `home`.
  // "" = photo-only (default).
  homeTexts: [{ type: String, default: "" }],
  // Optional coded "trip hero" fields per home banner, same order as `home`.
  // When `homeHeadlines[i]` is non-empty, the website renders the full trip hero.
  homeEyebrows: [{ type: String, default: "" }],
  homeHeadlines: [{ type: String, default: "" }],
  homeHighlights: [{ type: String, default: "" }],
  homeFacts: [{ type: String, default: "" }],
  homeButtonLabels: [{ type: String, default: "Book now" }],
  homeShowPrices: [{ type: Boolean, default: false }],
  homeVideo: { type: String, required: false }, // Added homeVideo field
  allPakeges: { type: String, required: false },
  blog: { type: String, required: false },
  aboutUs: { type: String, required: false },
  contactUS: { type: String, required: false },
  footer: { type: String, default: null },
  aboutSection: { type: String, default: null },
  homeLink: { type: String, required: false }, // Added homeLink field
  toggle: { type: Boolean, default: false }, // Added toggle field
  // Editable homepage "category section" copy (managed from admin Category page)
  categorySectionTitle: { type: String, default: "" },
  categorySectionSubtitle: { type: String, default: "" },
  Date: { type: Date, default: Date.now },
});

export const CoverImages = mongoose.model("CoverImages", coverImageSchema);
