import assert from "node:assert/strict";
import {
  cleanBannerLink,
  cleanBannerText,
  cleanBannerField,
  cleanBannerButtonLabel,
  cleanBannerBool,
} from "../controllers/coverImages.js";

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

// cleanBannerField (trip hero eyebrow, headline, highlight, facts)
assert.equal(cleanBannerField("  PRIVATE GUIDED\n  GROUP TRIP  ", 100), "PRIVATE GUIDED GROUP TRIP");
assert.equal(cleanBannerField("x".repeat(150), 100).length, 100);
assert.equal(cleanBannerField(undefined, 120), "");

// cleanBannerButtonLabel
assert.equal(cleanBannerButtonLabel(""), "Book now");
assert.equal(cleanBannerButtonLabel("   "), "Book now");
assert.equal(cleanBannerButtonLabel(null), "Book now");
assert.equal(cleanBannerButtonLabel("  Reserve my spot "), "Reserve my spot");
assert.equal(cleanBannerButtonLabel("b".repeat(80)).length, 40);

// cleanBannerBool
assert.equal(cleanBannerBool(true), true);
assert.equal(cleanBannerBool("true"), true);
assert.equal(cleanBannerBool(1), true);
assert.equal(cleanBannerBool("1"), true);
assert.equal(cleanBannerBool(false), false);
assert.equal(cleanBannerBool("false"), false);
assert.equal(cleanBannerBool(""), false);
assert.equal(cleanBannerBool(null), false);

console.log("bannerFields.selfcheck: OK");
