import { SiteThemeSettings } from "../models/siteThemeSettings.js";

/**
 * Registry of supported site-wide colour themes.
 * Brand orange stays across every theme (Midnight lifts main to #E9622F for AA contrast).
 */
export const SITE_THEMES = [
  {
    id: "classic",
    label: "Terracotta Classic",
    description: "Warm cream surfaces, deep espresso ink, and brand terracotta orange.",
    swatches: ["#FFFDF9", "#FBF6EE", "#221C17", "#CF4A2C"],
  },
  {
    id: "monsoon",
    label: "Monsoon Teal",
    description: "Crisp mist-tinted backgrounds with deep teal headings and brand orange accents.",
    swatches: ["#F7FBFA", "#EAF4F2", "#12302E", "#1F6F6B", "#CF4A2C"],
  },
  {
    id: "desert",
    label: "Desert Sand",
    description: "Sun-warmed sand surfaces, umber headings, gold accent, and brand orange.",
    swatches: ["#FBF5EA", "#F3E6D0", "#3B2A1E", "#C8941E", "#CF4A2C"],
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Rich warm dark mode with high-contrast cream ink and lifted brand orange.",
    swatches: ["#16130F", "#221C17", "#F4EEE4", "#E9622F"],
  },
  {
    id: "slate",
    label: "Himalayan Slate",
    description: "Clean cool-stone neutrals with slate headings, steel-blue accent, and brand orange.",
    swatches: ["#F6F8FA", "#EAEFF4", "#1E2A36", "#3D6B8A", "#CF4A2C"],
  },
  {
    id: "charcoal",
    label: "Charcoal & White",
    description: "Minimal pure white and neutral charcoal greys with brand orange highlights.",
    swatches: ["#FFFFFF", "#F5F5F4", "#1F1F1F", "#CF4A2C"],
  },
];

export const VALID_SITE_THEME_IDS = new Set(SITE_THEMES.map((t) => t.id));

export const isValidSiteTheme = (themeId) =>
  typeof themeId === "string" && VALID_SITE_THEME_IDS.has(themeId.trim());

export const normalizeSiteTheme = (themeId) => {
  const cleaned = typeof themeId === "string" ? themeId.trim() : "";
  return VALID_SITE_THEME_IDS.has(cleaned) ? cleaned : "classic";
};

export const getSiteThemeMeta = (themeId) =>
  SITE_THEMES.find((t) => t.id === normalizeSiteTheme(themeId)) || SITE_THEMES[0];

// Short in-process cache so public page loads don't hit Mongo every request.
// Cleared immediately on admin update so changes show up promptly.
let _cache = { at: 0, doc: null };
const CACHE_TTL_MS = 30 * 1000;

export const invalidateSiteThemeSettingsCache = () => {
  _cache = { at: 0, doc: null };
};

export const getSiteThemeSettings = async ({ fresh = false } = {}) => {
  const now = Date.now();
  if (!fresh && _cache.doc && now - _cache.at < CACHE_TTL_MS) return _cache.doc;
  let doc = await SiteThemeSettings.findOne({ key: "site-theme" });
  if (!doc) {
    doc = await SiteThemeSettings.create({ key: "site-theme", siteTheme: "classic" });
  }
  _cache = { at: now, doc };
  return doc;
};
