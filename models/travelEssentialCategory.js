import mongoose from "mongoose";

// Default categories seeded only when missing ($setOnInsert), so admin renames,
// reorders, and hide toggles are never overwritten.
export const DEFAULT_ESSENTIAL_CATEGORIES = [
  { slug: "packing", name: "Packing", description: "Bags, organizers, and luggage that survive real trips.", order: 10, isActive: true, isLegacy: false },
  { slug: "money-cards", name: "Money & cards", description: "Cards and tools that keep fees low abroad.", order: 20, isActive: true, isLegacy: false },
  { slug: "connectivity", name: "Connectivity", description: "Stay online cleanly without airport SIM hunts.", order: 30, isActive: true, isLegacy: false },
  { slug: "gear", name: "Gear", description: "Reliable everyday kit we bring on the road.", order: 40, isActive: true, isLegacy: false },
  { slug: "health-comfort", name: "Health & comfort", description: "Small essentials that make long transit days easier.", order: 50, isActive: true, isLegacy: false },
  // Legacy slugs kept intact so existing TravelPartner records continue to resolve.
  { slug: "stays", name: "Stays", description: "", order: 110, isActive: true, isLegacy: true },
  { slug: "flights", name: "Flights", description: "", order: 120, isActive: true, isLegacy: true },
  { slug: "tours", name: "Tours & Activities", description: "", order: 130, isActive: true, isLegacy: true },
  { slug: "transport", name: "Transport", description: "", order: 140, isActive: true, isLegacy: true },
  { slug: "visa", name: "Visas", description: "", order: 150, isActive: true, isLegacy: true },
  { slug: "esim", name: "eSIM", description: "", order: 160, isActive: true, isLegacy: true },
  { slug: "insurance", name: "Travel Insurance", description: "", order: 170, isActive: true, isLegacy: true },
  { slug: "other", name: "Other", description: "", order: 180, isActive: true, isLegacy: true },
];

const travelEssentialCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
    description: { type: String, default: "", trim: true },
    order: { type: Number, default: 0, index: true },
    isActive: { type: Boolean, default: true, index: true },
    isLegacy: { type: Boolean, default: false },
  },
  { timestamps: true }
);

travelEssentialCategorySchema.index({ isActive: 1, order: 1, name: 1 });

export const TravelEssentialCategory = mongoose.model(
  "TravelEssentialCategory",
  travelEssentialCategorySchema
);
