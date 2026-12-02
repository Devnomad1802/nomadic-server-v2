// Minimal campaign model for UTM campaign management & attribution reporting.
// New, isolated collection ("growthcampaigns") — does NOT touch bookings,
// payments, or any existing schema. Introduced in the feature branch and tested
// against a non-production database; no production migration in this phase.
import mongoose from "mongoose";

const campaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true }, // utm_campaign
    status: { type: String, enum: ["active", "paused", "archived"], default: "active" },
    category: { type: String, default: "" }, // Instagram, Email, WhatsApp, Influencer, Google, Host, Organic, Launch
    utmSource: { type: String, required: true, trim: true },
    utmMedium: { type: String, required: true, trim: true },
    utmContent: { type: String, default: "", trim: true },
    utmTerm: { type: String, default: "", trim: true },
    destinationUrl: { type: String, required: true, trim: true },
    spend: { type: Number, default: 0, min: 0 }, // optional, reporting currency
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const GrowthCampaign = mongoose.model("GrowthCampaign", campaignSchema);
