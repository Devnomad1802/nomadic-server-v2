import {
  SITE_THEMES,
  isValidSiteTheme,
  normalizeSiteTheme,
  getSiteThemeMeta,
  getSiteThemeSettings,
  invalidateSiteThemeSettingsCache,
  triggerWebsiteThemeRevalidate,
} from "../services/siteThemes.js";

// GET /api/site-theme — PUBLIC. Minimal payload for the website.
// Fails safe to "classic" so a DB blip never breaks the live website.
export const getPublicSiteTheme = async (req, res) => {
  try {
    const s = await getSiteThemeSettings();
    const siteTheme = normalizeSiteTheme(s.siteTheme);
    return res.json({
      siteTheme,
      updatedAt: s.updatedAt || null,
    });
  } catch (e) {
    console.error("getPublicSiteTheme failed:", e?.message || e);
    return res.json({ siteTheme: "classic", updatedAt: null });
  }
};

// GET /api/admin/site-theme-settings — ADMIN. Full settings + available themes + audit.
export const getAdminSiteThemeSettings = async (req, res) => {
  const s = await getSiteThemeSettings({ fresh: true });
  return res.json({
    siteTheme: normalizeSiteTheme(s.siteTheme),
    themes: SITE_THEMES,
    updatedAt: s.updatedAt || null,
    updatedByEmail: s.updatedByEmail || "",
    auditLog: (s.auditLog || []).slice(-20).reverse(),
  });
};

// PUT /api/admin/site-theme-settings — ADMIN. Switch site-wide colour theme (audited).
export const updateSiteThemeSettings = async (req, res) => {
  const { siteTheme } = req.body || {};
  if (!isValidSiteTheme(siteTheme)) {
    return res.status(400).json({
      error: "Invalid website theme selected.",
      allowed: SITE_THEMES.map((t) => t.id),
    });
  }

  const nextTheme = siteTheme.trim();
  const s = await getSiteThemeSettings({ fresh: true });
  const prevTheme = normalizeSiteTheme(s.siteTheme);

  if (nextTheme !== prevTheme) {
    const prevLabel = getSiteThemeMeta(prevTheme).label;
    const nextLabel = getSiteThemeMeta(nextTheme).label;
    const by = req.user?._id ? `${req.user._id}` : "";
    const byEmail = req.user?.email || "";

    s.siteTheme = nextTheme;
    s.updatedById = by;
    s.updatedByEmail = byEmail;
    s.auditLog.push({
      action: "site_theme_changed",
      detail: `Website theme changed from "${prevLabel}" to "${nextLabel}"`,
      by,
      byEmail,
      at: new Date(),
    });
    if (s.auditLog.length > 100) s.auditLog = s.auditLog.slice(-100);
    await s.save();
    invalidateSiteThemeSettingsCache();
  }

  const nextNormalized = normalizeSiteTheme(s.siteTheme);
  const revalidation = await triggerWebsiteThemeRevalidate(nextNormalized);

  return res.json({
    ok: true,
    siteTheme: nextNormalized,
    themes: SITE_THEMES,
    revalidated: !!revalidation.ok,
    updatedAt: s.updatedAt || null,
    updatedByEmail: s.updatedByEmail || "",
    auditLog: (s.auditLog || []).slice(-20).reverse(),
  });
};
