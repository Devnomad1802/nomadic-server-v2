import { Router } from "express";
import { catchAsync } from "../middlewares/index.js";
import { isAdmin } from "../middlewares/isAdmin.js";
import {
  getPublicSiteTheme,
  getAdminSiteThemeSettings,
  updateSiteThemeSettings,
} from "../controllers/siteThemeSettings.js";

export const SiteThemeSettingsRoute = Router();

// Public: website reads this server-side to set <html data-theme="..."> without flash.
SiteThemeSettingsRoute.get("/site-theme", catchAsync(getPublicSiteTheme));

// Admin only (role === "Admin"): read + update the active website colour theme.
SiteThemeSettingsRoute.get("/admin/site-theme-settings", isAdmin, catchAsync(getAdminSiteThemeSettings));
SiteThemeSettingsRoute.put("/admin/site-theme-settings", isAdmin, catchAsync(updateSiteThemeSettings));

export default SiteThemeSettingsRoute;
