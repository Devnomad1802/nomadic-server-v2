// Travel Essentials — affiliate partner catalogue.
// New, isolated collection. No change to bookings/payments/hosts/trips.
// Powers the public "Travel Essentials" page and its admin management screen.
import mongoose from "mongoose";

// Bookable categories only (things people book online, never retail goods).
export const TRAVEL_PARTNER_CATEGORIES = [
  "stays", // hotels / homestays
  "flights", // air tickets
  "tours", // tours, activities & sightseeing
  "transport", // ferries, trains, buses, transfers
  "visa", // eVisa / visa services
  "esim", // connectivity / eSIM
  "insurance", // travel insurance
  "other",
];

// A product photo: public url + S3 key (key kept private, like logoKey).
// key is "" for pasted URLs (nothing of ours to delete).
const partnerPhotoSchema = new mongoose.Schema(
  {
    url: { type: String, default: "" },
    key: { type: String, default: "" },
  },
  { _id: false }
);

const travelPartnerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // e.g. "Agoda"
    slug: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
    category: { type: String, enum: TRAVEL_PARTNER_CATEGORIES, default: "other", index: true },
    tagline: { type: String, default: "", trim: true }, // short one-liner
    description: { type: String, default: "", trim: true }, // short paragraph
    affiliateUrl: { type: String, required: true, trim: true }, // the outbound link
    ctaLabel: { type: String, default: "", trim: true }, // e.g. "Book hotels"
    logoUrl: { type: String, default: "" }, // uploaded or pasted image URL (public)
    logoKey: { type: String, default: "" }, // S3 key when uploaded (for replace/delete); empty for pasted URLs
    photos: {
      type: [partnerPhotoSchema], // product photos (first = main); up to 6
      default: [],
      validate: {
        validator: (arr) => !Array.isArray(arr) || arr.length <= 6,
        message: "A partner can have at most 6 photos",
      },
    },
    brandColor: { type: String, default: "" }, // optional accent hex, e.g. "#CF4A2C"
    highlights: { type: [String], default: [] }, // short perks, e.g. ["Free cancellation"]
    badge: { type: String, default: "", trim: true }, // e.g. "Editor's pick"
    discountNote: { type: String, default: "", trim: true }, // e.g. "Members save 10%"
    coverage: { type: String, default: "", trim: true }, // e.g. "Worldwide", "Asia"
    featured: { type: Boolean, default: false, index: true }, // larger hero card
    order: { type: Number, default: 0, index: true }, // manual sort (lower = first)
    status: { type: String, enum: ["draft", "published"], default: "published", index: true },
    clicks: { type: Number, default: 0 }, // outbound click attribution counter
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// Published partners sorted the way the page renders them.
travelPartnerSchema.index({ status: 1, order: 1, createdAt: -1 });

export const TravelPartner = mongoose.model("TravelPartner", travelPartnerSchema);
