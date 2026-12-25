import { SiteThemeSettings } from "../models/siteThemeSettings.js";

/**
 * Registry of supported site-wide colour themes.
 * All 6 themes are light, calm, and share brand orange (#CF4A2C / hover #B83F23)
 * with warm charcoal ink (#221C17 / #4A423B). Any legacy/unknown ID falls back to "classic".
 */
export const SITE_THEMES = [
  {
    id: "classic",
    label: "Terracotta Classic",
    description: "Warm cream canvas, deep cream footer, and brand terracotta orange.",
    swatches: ["#FFFDF9", "#FBF6EE", "#F2E9DB", "#CF4A2C"],
  },
  {
    id: "charcoal",
    label: "Charcoal & White",
    description: "Crisp white pages, stone-grey bands, warm charcoal ink, and orange accents.",
    swatches: ["#FFFFFF", "#F5F5F3", "#EFEEEB", "#CF4A2C"],
  },
  {
    id: "sage",
    label: "Sage Linen",
    description: "Soft botanical linen with calm sage-tinted bands and brand orange.",
    swatches: ["#F6F8F3", "#E8EFE3", "#E1EADB", "#CF4A2C"],
  },
  {
    id: "peach",
    label: "Peach Cream",
    description: "Light sun-washed peach neutrals with warm blush footer and orange CTAs.",
    swatches: ["#FFF7F2", "#FCEADF", "#F8E3D6", "#CF4A2C"],
  },
  {
    id: "coastal",
    label: "Coastal Mist",
    description: "Airy sea-mist whites, cool aqua-tinted bands, and crisp terracotta orange.",
    swatches: ["#F5F9F9", "#E3EFEF", "#DCEBEB", "#CF4A2C"],
  },
  {
    id: "desert",
    label: "Desert Sand",
    description: "Warm sandstone surfaces, parchment footer, decorative gold, and brand orange.",
    swatches: ["#FBF6EC", "#F4E9D4", "#F0E4CC", "#CF4A2C"],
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

/**
 * Notify the Next.js website to purge cached `site-theme` tag and root layout
 * immediately after an admin update. Safe no-op when env vars are unset.
 */
export const triggerWebsiteThemeRevalidate = async (siteTheme) => {
  const url = process.env.WEBSITE_REVALIDATE_URL || "";
  const secret = process.env.REVALIDATE_SECRET || "";
  if (!url || !secret) return { ok: false, skipped: true };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": secret,
      },
      body: JSON.stringify({ tag: "site-theme", siteTheme }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { ok: res.ok, status: res.status };
  } catch (err) {
    clearTimeout(timer);
    console.warn("triggerWebsiteThemeRevalidate failed:", err?.message || err);
    return { ok: false, error: err?.message || "network_error" };
  }
};
