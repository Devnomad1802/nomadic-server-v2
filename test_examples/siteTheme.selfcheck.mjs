import assert from "node:assert/strict";
import {
  SITE_THEMES,
  isValidSiteTheme,
  normalizeSiteTheme,
  getSiteThemeMeta,
} from "../services/siteThemes.js";

console.log("siteTheme self-check:");

const expectedIds = ["classic", "charcoal", "ivory", "navy"];
assert.deepEqual(
  SITE_THEMES.map((t) => t.id),
  expectedIds,
  "must expose exactly classic, charcoal, ivory, and navy in order"
);
for (const theme of SITE_THEMES) {
  assert.ok(theme.label && theme.description, `${theme.id} needs label and description`);
  assert.ok(Array.isArray(theme.swatches) && theme.swatches.length === 4, `${theme.id} needs 4 swatches`);
}
console.log("  ✓ registry includes classic, charcoal, ivory, and navy with metadata and swatches");

for (const id of expectedIds) {
  assert.equal(isValidSiteTheme(id), true);
  assert.equal(isValidSiteTheme(` ${id} `), true);
}
for (const removed of ["sage", "peach", "coastal", "desert", "midnight", "monsoon", "slate", "neon", "off", ""]) {
  assert.equal(isValidSiteTheme(removed), false, `${removed} must be rejected`);
}
assert.equal(isValidSiteTheme(null), false);
assert.equal(isValidSiteTheme({}), false);
console.log("  ✓ isValidSiteTheme accepts allow-listed IDs only");

assert.equal(normalizeSiteTheme("ivory"), "ivory");
assert.equal(normalizeSiteTheme(" navy "), "navy");
for (const removed of ["sage", "peach", "coastal", "desert", "midnight", "monsoon", "slate", "unknown"]) {
  assert.equal(normalizeSiteTheme(removed), "classic", `${removed} must fall back to classic`);
}
assert.equal(normalizeSiteTheme(undefined), "classic");
assert.equal(normalizeSiteTheme(123), "classic");
console.log("  ✓ normalizeSiteTheme safely falls back unknown/removed IDs to classic");

assert.equal(getSiteThemeMeta("ivory").label, "Ivory & Stone");
assert.equal(getSiteThemeMeta("navy").label, "Navy & White");
assert.equal(getSiteThemeMeta("sage").id, "classic");
console.log("  ✓ getSiteThemeMeta resolves labels and falls back to classic");

console.log("siteTheme self-check: 4/4 groups passed.");
