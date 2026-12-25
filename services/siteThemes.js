import { SiteThemeSettings } from "../models/siteThemeSettings.js";

/**
 * Registry of supported site-wide colour themes.
 * Brand orange (#CF4A2C / hover #B83F23) and warm charcoal ink (#221C17 / #4A423B)
 * stay identical across both themes. Any removed or unknown ID falls back to "classic".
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
    id: "ivory",
    label: "Ivory & Stone",
    description: "Soft ivory pages, warm stone bands and footer, charcoal ink, and orange accents.",
    swatches: ["#FFFDF8", "#F3F0EA", "#E7E2D9", "#CF4A2C"],
  },
  {
    id: "navy",
    label: "Navy & White",
    description: "Pure white pages, cool mist bands and footer, deep navy ink, and orange accents.",
    swatches: ["#FFFFFF", "#F2F5F8", "#1E2A3A", "#CF4A2C"],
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
