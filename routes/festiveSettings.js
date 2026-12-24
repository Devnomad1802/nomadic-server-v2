import { Router } from "express";
import { catchAsync } from "../middlewares/index.js";
import { isAdmin } from "../middlewares/isAdmin.js";
import {
  getPublicFestiveTheme,
  getAdminFestiveSettings,
  updateFestiveSettings,
} from "../controllers/festiveSettings.js";

export const FestiveSettingsRoute = Router();

// Public: website reads this to know which subtle seasonal layer to render.
FestiveSettingsRoute.get("/festive-theme", catchAsync(getPublicFestiveTheme));

// Admin only (role === "Admin"): read + update the active festive theme.
FestiveSettingsRoute.get("/admin/festive-settings", isAdmin, catchAsync(getAdminFestiveSettings));
FestiveSettingsRoute.put("/admin/festive-settings", isAdmin, catchAsync(updateFestiveSettings));

export default FestiveSettingsRoute;
