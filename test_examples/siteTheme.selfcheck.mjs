import assert from "node:assert/strict";
import {
  SITE_THEMES,
  isValidSiteTheme,
  normalizeSiteTheme,
  getSiteThemeMeta,
} from "../services/siteThemes.js";

console.log("siteTheme self-check:");

const expectedIds = ["classic", "charcoal", "sage", "peach", "coastal", "desert"];
assert.deepEqual(
  SITE_THEMES.map((t) => t.id),
  expectedIds,
  "must expose all 6 light site themes in order with classic first"
);
for (const theme of SITE_THEMES) {
  assert.ok(theme.label && theme.description, `${theme.id} needs label and description`);
  assert.ok(Array.isArray(theme.swatches) && theme.swatches.length === 4, `${theme.id} needs 4 swatches`);
}
console.log("  ✓ registry includes all 6 light themes with metadata and swatches");

for (const id of expectedIds) {
  assert.equal(isValidSiteTheme(id), true);
  assert.equal(isValidSiteTheme(` ${id} `), true);
}
for (const removed of ["midnight", "monsoon", "slate", "neon", "off", ""]) {
  assert.equal(isValidSiteTheme(removed), false, `${removed} must be rejected`);
}
assert.equal(isValidSiteTheme(null), false);
assert.equal(isValidSiteTheme({}), false);
console.log("  ✓ isValidSiteTheme rejects removed (midnight/monsoon/slate) and invalid IDs");

assert.equal(normalizeSiteTheme("sage"), "sage");
assert.equal(normalizeSiteTheme(" coastal "), "coastal");
assert.equal(normalizeSiteTheme("midnight"), "classic");
assert.equal(normalizeSiteTheme("monsoon"), "classic");
assert.equal(normalizeSiteTheme("slate"), "classic");
assert.equal(normalizeSiteTheme(undefined), "classic");
assert.equal(normalizeSiteTheme(123), "classic");
console.log("  ✓ normalizeSiteTheme safely falls back removed/unknown IDs to classic");

assert.equal(getSiteThemeMeta("peach").label, "Peach Cream");
assert.equal(getSiteThemeMeta("desert").label, "Desert Sand");
assert.equal(getSiteThemeMeta("midnight").id, "classic");
console.log("  ✓ getSiteThemeMeta resolves labels and falls back to classic");

console.log("siteTheme self-check: 4/4 groups passed.");
