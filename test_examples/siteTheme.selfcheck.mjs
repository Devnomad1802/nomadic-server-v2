import assert from "node:assert/strict";
import {
  SITE_THEMES,
  isValidSiteTheme,
  normalizeSiteTheme,
  getSiteThemeMeta,
} from "../services/siteThemes.js";

console.log("siteTheme self-check:");

const expectedIds = ["classic", "monsoon", "desert", "midnight", "slate", "charcoal"];
assert.deepEqual(
  SITE_THEMES.map((t) => t.id),
  expectedIds,
  "must expose all 6 site themes in order with classic first"
);
for (const theme of SITE_THEMES) {
  assert.ok(theme.label && theme.description, `${theme.id} needs label and description`);
  assert.ok(Array.isArray(theme.swatches) && theme.swatches.length >= 3, `${theme.id} needs swatches`);
}
console.log("  ✓ registry includes all 6 themes with metadata and swatches");

for (const id of expectedIds) {
  assert.equal(isValidSiteTheme(id), true);
  assert.equal(isValidSiteTheme(` ${id} `), true);
}
assert.equal(isValidSiteTheme("neon"), false);
assert.equal(isValidSiteTheme("off"), false);
assert.equal(isValidSiteTheme(""), false);
assert.equal(isValidSiteTheme(null), false);
assert.equal(isValidSiteTheme({}), false);
console.log("  ✓ isValidSiteTheme accepts allow-listed IDs only");

assert.equal(normalizeSiteTheme("midnight"), "midnight");
assert.equal(normalizeSiteTheme(" slate "), "slate");
assert.equal(normalizeSiteTheme("unknown"), "classic");
assert.equal(normalizeSiteTheme(undefined), "classic");
assert.equal(normalizeSiteTheme(123), "classic");
console.log("  ✓ normalizeSiteTheme safely falls back to classic");

assert.equal(getSiteThemeMeta("monsoon").label, "Monsoon Teal");
assert.equal(getSiteThemeMeta("desert").label, "Desert Sand");
assert.equal(getSiteThemeMeta("nope").id, "classic");
console.log("  ✓ getSiteThemeMeta resolves label and falls back to classic");

console.log("siteTheme self-check: 4/4 groups passed.");
