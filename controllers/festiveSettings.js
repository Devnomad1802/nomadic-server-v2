import {
  FESTIVE_THEMES,
  isValidFestiveTheme,
  normalizeThemeId,
  getThemeMeta,
  getFestiveSettings,
  invalidateFestiveSettingsCache,
} from "../services/festiveThemes.js";

// GET /api/festive-theme — PUBLIC. Minimal payload for the website.
// Fails safe to "off" so a DB blip never breaks the live website.
export const getPublicFestiveTheme = async (req, res) => {
  try {
    const s = await getFestiveSettings();
    const activeTheme = normalizeThemeId(s.activeTheme);
    return res.json({
      activeTheme,
      updatedAt: s.updatedAt || null,
    });
  } catch (e) {
    console.error("getPublicFestiveTheme failed:", e?.message || e);
    return res.json({ activeTheme: "off", updatedAt: null });
  }
};

// GET /api/admin/festive-settings — ADMIN. Full settings + available themes + audit.
export const getAdminFestiveSettings = async (req, res) => {
  const s = await getFestiveSettings({ fresh: true });
  return res.json({
    activeTheme: normalizeThemeId(s.activeTheme),
    themes: FESTIVE_THEMES,
    updatedAt: s.updatedAt || null,
    updatedByEmail: s.updatedByEmail || "",
    auditLog: (s.auditLog || []).slice(-20).reverse(),
  });
};

// PUT /api/admin/festive-settings — ADMIN. Switch festive theme (audited).
export const updateFestiveSettings = async (req, res) => {
  const { activeTheme } = req.body || {};
  if (!isValidFestiveTheme(activeTheme)) {
    return res.status(400).json({
      error: "Invalid festive theme selected.",
      allowed: FESTIVE_THEMES.map((t) => t.id),
    });
  }

  const nextTheme = activeTheme.trim();
  const s = await getFestiveSettings({ fresh: true });
  const prevTheme = normalizeThemeId(s.activeTheme);

  if (nextTheme !== prevTheme) {
    const prevLabel = getThemeMeta(prevTheme).label;
    const nextLabel = getThemeMeta(nextTheme).label;
    const by = req.user?._id ? `${req.user._id}` : "";
    const byEmail = req.user?.email || "";

    s.activeTheme = nextTheme;
    s.updatedById = by;
    s.updatedByEmail = byEmail;
    s.auditLog.push({
      action: "theme_changed",
      detail: `Festive theme changed from "${prevLabel}" to "${nextLabel}"`,
      by,
      byEmail,
      at: new Date(),
    });
    if (s.auditLog.length > 100) s.auditLog = s.auditLog.slice(-100);
    await s.save();
    invalidateFestiveSettingsCache();
  }

  return res.json({
    ok: true,
    activeTheme: normalizeThemeId(s.activeTheme),
    themes: FESTIVE_THEMES,
    updatedAt: s.updatedAt || null,
    updatedByEmail: s.updatedByEmail || "",
    auditLog: (s.auditLog || []).slice(-20).reverse(),
  });
};
