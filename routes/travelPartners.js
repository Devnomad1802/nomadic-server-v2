// Travel Essentials routes. Public read + click attribution; admin CRUD behind
// isAdmin (server-side authorization — not frontend-only). Mirrors careers.js.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { isAdmin } from "../middlewares/isAdmin.js";
import { catchAsync } from "../middlewares/index.js";
import {
  listPublicPartners,
  trackClick,
  adminListPartners,
  adminGetPartner,
  adminCreatePartner,
  adminUpdatePartner,
  adminDeletePartner,
  adminReorderPartners,
  adminListCategories,
  adminCreateCategory,
  adminUpdateCategory,
  adminDeleteCategory,
  adminReorderCategories,
} from "../controllers/travelPartners.js";

// ── Public ──
export const travelPartnersPublicRoutes = Router();
const clickLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests" },
});
travelPartnersPublicRoutes.get("/", catchAsync(listPublicPartners));
travelPartnersPublicRoutes.post("/:id/click", clickLimiter, catchAsync(trackClick));

// ── Admin ──
export const travelPartnersAdminRoutes = Router();
travelPartnersAdminRoutes.get("/", isAdmin, catchAsync(adminListPartners));
travelPartnersAdminRoutes.post("/", isAdmin, catchAsync(adminCreatePartner));
travelPartnersAdminRoutes.post("/reorder", isAdmin, catchAsync(adminReorderPartners));
// Category management routes MUST be mounted before /:id.
travelPartnersAdminRoutes.get("/categories", isAdmin, catchAsync(adminListCategories));
travelPartnersAdminRoutes.post("/categories", isAdmin, catchAsync(adminCreateCategory));
travelPartnersAdminRoutes.post("/categories/reorder", isAdmin, catchAsync(adminReorderCategories));
travelPartnersAdminRoutes.patch("/categories/:id", isAdmin, catchAsync(adminUpdateCategory));
travelPartnersAdminRoutes.delete("/categories/:id", isAdmin, catchAsync(adminDeleteCategory));
travelPartnersAdminRoutes.get("/:id", isAdmin, catchAsync(adminGetPartner));
travelPartnersAdminRoutes.patch("/:id", isAdmin, catchAsync(adminUpdatePartner));
travelPartnersAdminRoutes.delete("/:id", isAdmin, catchAsync(adminDeletePartner));

export default travelPartnersPublicRoutes;
