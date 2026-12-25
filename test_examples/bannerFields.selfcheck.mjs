import assert from "node:assert/strict";
import { cleanBannerLink, cleanBannerText } from "../controllers/coverImages.js";

// cleanBannerLink
assert.equal(cleanBannerLink("/trips/thailand/trip-1"), "/trips/thailand/trip-1");
assert.equal(cleanBannerLink("  /experiences  "), "/experiences");
assert.equal(cleanBannerLink("https://nomadictownies.com/blog"), "https://nomadictownies.com/blog");
assert.equal(cleanBannerLink("//evil.com/x"), "");
assert.equal(cleanBannerLink("javascript:alert(1)"), "");
assert.equal(cleanBannerLink("http://insecure.example.com"), "");
assert.equal(cleanBannerLink(""), "");
assert.equal(cleanBannerLink(null), "");

// cleanBannerText
assert.equal(cleanBannerText(""), "");
assert.equal(cleanBannerText("   "), "");
assert.equal(cleanBannerText(null), "");
assert.equal(cleanBannerText("  Spiti  in\nJuly  "), "Spiti in July");
assert.equal(cleanBannerText("a".repeat(250)).length, 180);

console.log("bannerFields.selfcheck: OK");
