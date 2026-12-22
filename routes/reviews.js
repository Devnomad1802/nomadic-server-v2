import { Router } from "express";
import { catchAsync, isAdmin } from "../middlewares/index.js";
import {
  addReview,
  getAllReviews,
  deleteReview,
  updateReview,
} from "../controllers/reviews.js";
import passport from "passport";

export const ReviewRouts = Router();
// Admin-only: creating, editing and deleting brand reviews (the last two can
// replace/remove the S3 profile image). getAllReviews stays public.
ReviewRouts.post("/addReview", isAdmin, catchAsync(addReview));
ReviewRouts.delete("/deleteReview", isAdmin, catchAsync(deleteReview));
ReviewRouts.get("/getAllReviews", catchAsync(getAllReviews));
ReviewRouts.post("/updateReview", isAdmin, catchAsync(updateReview));

export default ReviewRouts;
