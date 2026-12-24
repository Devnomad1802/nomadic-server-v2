import assert from "node:assert/strict";
import {
  FESTIVE_THEMES,
  isValidFestiveTheme,
  normalizeThemeId,
  getThemeMeta,
} from "../services/festiveThemes.js";

console.log("festiveTheme self-check:");

assert.ok(FESTIVE_THEMES.length >= 2, "must include off and at least one festival");
assert.equal(FESTIVE_THEMES[0].id, "off", "first theme should be off");
console.log("  ✓ registry includes off + festival");

assert.equal(isValidFestiveTheme("off"), true);
assert.equal(isValidFestiveTheme("christmas_new_year"), true);
assert.equal(isValidFestiveTheme(" christmas_new_year "), true);
assert.equal(isValidFestiveTheme("diwali"), false);
assert.equal(isValidFestiveTheme(""), false);
assert.equal(isValidFestiveTheme(null), false);
assert.equal(isValidFestiveTheme({}), false);
console.log("  ✓ isValidFestiveTheme accepts allow-listed IDs only");

assert.equal(normalizeThemeId("christmas_new_year"), "christmas_new_year");
assert.equal(normalizeThemeId("unknown_theme"), "off");
assert.equal(normalizeThemeId(undefined), "off");
assert.equal(normalizeThemeId(123), "off");
console.log("  ✓ normalizeThemeId safely falls back to off");

assert.equal(getThemeMeta("christmas_new_year").label, "Christmas & New Year");
assert.equal(getThemeMeta("nope").id, "off");
console.log("  ✓ getThemeMeta resolves label and falls back to off");

console.log("festiveTheme self-check: 4/4 groups passed.");
