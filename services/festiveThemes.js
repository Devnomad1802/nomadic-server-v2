import { FestiveSettings } from "../models/festiveSettings.js";

/**
 * Registry of supported festive themes.
 * Adding a future festival (e.g. Diwali, Holi) requires adding an entry here
 * and the matching graphic component in the website repo.
 */
export const FESTIVE_THEMES = [
  {
    id: "off",
    label: "Off",
    description: "Standard Nomadic Townies design with no seasonal overlay.",
  },
  {
    id: "christmas_new_year",
    label: "Christmas & New Year",
    description: "Gentle drifting snowfall, subtle warm sparkles, and a slim holiday strip in the footer.",
  },
];

export const VALID_THEME_IDS = new Set(FESTIVE_THEMES.map((t) => t.id));

export const isValidFestiveTheme = (themeId) =>
  typeof themeId === "string" && VALID_THEME_IDS.has(themeId.trim());

export const normalizeThemeId = (themeId) => {
  const cleaned = typeof themeId === "string" ? themeId.trim() : "";
  return VALID_THEME_IDS.has(cleaned) ? cleaned : "off";
};

export const getThemeMeta = (themeId) =>
  FESTIVE_THEMES.find((t) => t.id === normalizeThemeId(themeId)) || FESTIVE_THEMES[0];

// Short in-process cache so public page loads don't hit Mongo every request.
// Cleared immediately on admin update so changes show up promptly.
let _cache = { at: 0, doc: null };
const CACHE_TTL_MS = 30 * 1000;

export const invalidateFestiveSettingsCache = () => {
  _cache = { at: 0, doc: null };
};

export const getFestiveSettings = async ({ fresh = false } = {}) => {
  const now = Date.now();
  if (!fresh && _cache.doc && now - _cache.at < CACHE_TTL_MS) return _cache.doc;
  let doc = await FestiveSettings.findOne({ key: "festive" });
  if (!doc) {
    doc = await FestiveSettings.create({ key: "festive", activeTheme: "off" });
  }
  _cache = { at: now, doc };
  return doc;
};
