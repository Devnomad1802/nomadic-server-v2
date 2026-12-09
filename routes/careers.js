// Careers routes. Public read + rate-limited apply; admin CRUD + applications
// behind isAdmin (server-side authorization — not frontend-only).
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { isAdmin } from "../middlewares/isAdmin.js";
import { catchAsync } from "../middlewares/index.js";
import { resumeMulter } from "../middlewares/privateS3.js";
import {
  listPublicJobs, getPublicJob, applyToJob,
  adminListJobs, adminGetJob, adminCreateJob, adminUpdateJob, adminDuplicateJob,
  adminListApplications, adminGetApplication, adminUpdateApplicationStatus, adminAddNote,
  adminDownloadResume, adminRetryEmail,
} from "../controllers/careers.js";

// ── Public ──
export const careersPublicRoutes = Router();
const applyLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many applications, try again later" } });
careersPublicRoutes.get("/jobs", catchAsync(listPublicJobs));
careersPublicRoutes.get("/jobs/:slug", catchAsync(getPublicJob));
careersPublicRoutes.post("/jobs/:slug/apply", applyLimiter, resumeMulter.single("resume"), catchAsync(applyToJob));

// ── Admin ──
export const careersAdminRoutes = Router();
careersAdminRoutes.get("/jobs", isAdmin, catchAsync(adminListJobs));
careersAdminRoutes.post("/jobs", isAdmin, catchAsync(adminCreateJob));
careersAdminRoutes.get("/jobs/:id", isAdmin, catchAsync(adminGetJob));
careersAdminRoutes.patch("/jobs/:id", isAdmin, catchAsync(adminUpdateJob));
careersAdminRoutes.post("/jobs/:id/duplicate", isAdmin, catchAsync(adminDuplicateJob));
careersAdminRoutes.get("/applications", isAdmin, catchAsync(adminListApplications));
careersAdminRoutes.get("/applications/:id", isAdmin, catchAsync(adminGetApplication));
careersAdminRoutes.patch("/applications/:id/status", isAdmin, catchAsync(adminUpdateApplicationStatus));
careersAdminRoutes.post("/applications/:id/notes", isAdmin, catchAsync(adminAddNote));
careersAdminRoutes.get("/applications/:id/resume", isAdmin, catchAsync(adminDownloadResume));
careersAdminRoutes.post("/applications/:id/retry-email", isAdmin, catchAsync(adminRetryEmail));

export default careersPublicRoutes;
