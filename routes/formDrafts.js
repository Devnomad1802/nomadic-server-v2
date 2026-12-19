import { Router } from "express";
import multer from "multer";
import { catchAsync, authRole } from "../middlewares/index.js";
import {
  saveDraft,
  listDrafts,
  getDraft,
  deleteDraft,
  uploadDraftMedia,
  getDraftMedia,
  deleteDraftMedia,
} from "../controllers/formDrafts.js";

const formDraftRoutes = Router();
const adminOnly = authRole("Admin");

// Draft-media upload buffer. 64MB cap covers large images and host reels; real
// type validation (magic-byte sniff) happens in the controller, not here.
const draftMediaMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 64 * 1024 * 1024, files: 1 },
}).single("file");

// Admin-only, owner-scoped saved form drafts.
formDraftRoutes.post("/", ...adminOnly, catchAsync(saveDraft));
formDraftRoutes.get("/", ...adminOnly, catchAsync(listDrafts));
formDraftRoutes.get("/:id", ...adminOnly, catchAsync(getDraft));
formDraftRoutes.delete("/:id", ...adminOnly, catchAsync(deleteDraft));

// Draft-scoped media (durable upload references that survive reload).
formDraftRoutes.post("/:id/media", ...adminOnly, draftMediaMulter, catchAsync(uploadDraftMedia));
formDraftRoutes.get("/:id/media/:mediaId", ...adminOnly, catchAsync(getDraftMedia));
formDraftRoutes.delete("/:id/media/:mediaId", ...adminOnly, catchAsync(deleteDraftMedia));

export default formDraftRoutes;
