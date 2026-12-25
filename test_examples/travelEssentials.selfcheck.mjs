import assert from "node:assert/strict";
import mongoose from "mongoose";
import { DEFAULT_ESSENTIAL_CATEGORIES } from "../models/travelEssentialCategory.js";
import { normalizeCategorySlug, sortCategories } from "../controllers/travelPartners.js";
import { parseRecommendedEssentials } from "../controllers/blogs.js";

console.log("travelEssentials self-check:");

// 1) Default + legacy categories present
const slugs = new Set(DEFAULT_ESSENTIAL_CATEGORIES.map((c) => c.slug));
for (const reqSlug of ["packing", "money-cards", "connectivity", "gear", "health-comfort"]) {
  assert.ok(slugs.has(reqSlug), `missing default category: ${reqSlug}`);
}
for (const legacySlug of ["stays", "flights", "tours", "transport", "visa", "esim", "insurance", "other"]) {
  assert.ok(slugs.has(legacySlug), `missing legacy category: ${legacySlug}`);
}
console.log("  ✓ default curated + legacy category slugs all present");

// 2) Slug normalization & sorting
assert.equal(normalizeCategorySlug("Money & Cards"), "money-cards");
assert.equal(normalizeCategorySlug("Health & comfort"), "health-comfort");
assert.equal(normalizeCategorySlug("  "), "other");
const sorted = sortCategories([
  { name: "Gear", order: 40 },
  { name: "Packing", order: 10 },
  { name: "Alpha", order: 10 },
]);
assert.deepEqual(sorted.map((c) => c.name), ["Alpha", "Packing", "Gear"]);
console.log("  ✓ normalizeCategorySlug and sortCategories work properly");

// 3) Blog linked essentials capped at 3 unique valid ObjectIds
const id1 = String(new mongoose.Types.ObjectId());
const id2 = String(new mongoose.Types.ObjectId());
const id3 = String(new mongoose.Types.ObjectId());
const id4 = String(new mongoose.Types.ObjectId());
assert.deepEqual(
  parseRecommendedEssentials(JSON.stringify([id1, "bad-id", id1, id2, id3, id4])),
  [id1, id2, id3]
);
assert.deepEqual(parseRecommendedEssentials(`${id1},${id2}`), [id1, id2]);
assert.deepEqual(parseRecommendedEssentials(""), []);
assert.deepEqual(parseRecommendedEssentials(null), []);
console.log("  ✓ parseRecommendedEssentials dedupes, validates ObjectIds, and caps at 3");

console.log("travelEssentials self-check: 3/3 groups passed.");
