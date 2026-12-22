import { Reviews } from "../models/index.js";
import { uploadFilesToS3, deleteMultipleFromS3 } from "../middlewares/index.js";

// Helper to clean up any files uploaded during the current request
const cleanupUploadedFiles = async (req) => {
  if (!req.uploadedFiles) return;
  const filesToDelete = [];
  Object.values(req.uploadedFiles)
    .flat()
    .forEach((file) => file?.key && filesToDelete.push(file.key));

  if (filesToDelete.length > 0) {
    try {
      await deleteMultipleFromS3(filesToDelete);
    } catch (err) {
      console.error("Error cleaning up uploaded files:", err?.message || err);
    }
  }
};

export const addReview = async (req, res) => {
  const fields = [{ name: "Profile_Image", maxCount: 1 }];
  uploadFilesToS3(fields)(req, res, async (err) => {
    if (err) {
      await cleanupUploadedFiles(req);
      return res.status(500).json({ error: "Failed to upload files" });
    }

    const {
      Title, Name, Review, rating, status, userId, Job,
      source, location, tripName, externalId, googleAuthorUrl,
    } = req.body;

    try {
      // Process uploaded files from S3
      let Profile_Image = null;
      if (req?.uploadedFiles?.Profile_Image && req?.uploadedFiles?.Profile_Image[0]) {
        Profile_Image = req.uploadedFiles.Profile_Image[0].url;
      }
      const addReview = new Reviews({
        Title,
        Name,
        Review,
        Job,
        rating,
        status,
        Profile_Image,
        userId,
        // Brand-review provenance (manual by default; "google" for cached
        // Google reviews added by an admin).
        source: ["manual", "google"].includes(source) ? source : "manual",
        location: location || "",
        tripName: tripName || "",
        externalId: externalId || null,
        googleAuthorUrl: googleAuthorUrl || null,
        Date: new Date(new Date().toUTCString()),
      });

      await addReview.save();

      return res
        .status(200)
        .json({ message: "Review added successfully", data: addReview });
    } catch (error) {
      console.error("Error adding review:", error);
      
      // Clean up uploaded files if there's an error
      await cleanupUploadedFiles(req);
      
      return res.status(500).json({ error: "Internal server error" });
    }
  });
};
export const updateReview = async (req, res) => {
  // Accept an optional new Profile_Image upload, same as addReview. For a
  // JSON (non-multipart) request this passes through with no uploaded file.
  const fields = [{ name: "Profile_Image", maxCount: 1 }];
  uploadFilesToS3(fields)(req, res, async (err) => {
    if (err) {
      await cleanupUploadedFiles(req);
      return res.status(500).json({ error: "Failed to upload files" });
    }

    const {
      _id, Title, Name, Review, rating, status, userId, Job,
      source, location, tripName,
    } = req.body;

    try {
      if (!_id) {
        await cleanupUploadedFiles(req);
        return res
          .status(400)
          .json({ error: "Review _id is required for updating" });
      }

      const existingReview = await Reviews.findOne({ _id });
      if (!existingReview) {
        await cleanupUploadedFiles(req);
        return res.status(404).json({ error: "Review not found" });
      }

      // Only overwrite fields that were sent, so a partial payload never wipes
      // values (e.g. status/userId) that the caller did not include.
      if (Title !== undefined) existingReview.Title = Title;
      if (Name !== undefined) existingReview.Name = Name;
      if (Review !== undefined) existingReview.Review = Review;
      if (rating !== undefined) existingReview.rating = rating;
      if (status !== undefined) existingReview.status = status;
      if (userId !== undefined) existingReview.userId = userId;
      if (Job !== undefined) existingReview.Job = Job;
      if (source !== undefined) existingReview.source = source;
      if (location !== undefined) existingReview.location = location;
      if (tripName !== undefined) existingReview.tripName = tripName;

      // Replace the profile image only when a new one was uploaded.
      let oldImageToDelete = null;
      if (req?.uploadedFiles?.Profile_Image && req.uploadedFiles.Profile_Image[0]) {
        oldImageToDelete = existingReview.Profile_Image || null;
        existingReview.Profile_Image = req.uploadedFiles.Profile_Image[0].url;
      }

      await existingReview.save();

      if (oldImageToDelete) {
        try {
          await deleteMultipleFromS3([oldImageToDelete]);
        } catch (delErr) {
          console.error("Error deleting old review image:", delErr?.message || delErr);
        }
      }

      return res
        .status(200)
        .json({ message: "Review updated successfully", data: existingReview });
    } catch (error) {
      await cleanupUploadedFiles(req);
      console.error("Error updating review:", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
};
export const getAllReviews = async (req, res) => {
  try {
    let query = {};
    const { range } = req.query;

    if (range === "7days") {
      query.Date = { $gte: moment().subtract(7, "days").toDate() };
    } else if (range === "30days") {
      query.Date = { $gte: moment().subtract(30, "days").toDate() };
    }
    const Review = await Reviews.find(query).sort({ Date: -1 });

    // Respond with the list of reviews
    return res
      .status(200)
      .json({ message: "All reviews retrieved successfully", data: Review });
  } catch (error) {
    // Handle errors
    console.error("Error retrieving reviews:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
};
export const deleteReview = async (req, res) => {
  try {
    // First find the review to get the file URLs
    const review = await Reviews.findById(req.body._id);
    
    if (!review) {
      return res.status(404).json({ error: "Review not found" });
    }

    // Collect file URL for deletion
    const filesToDelete = [];
    
    // Add profile image to deletion list if it exists
    if (review.Profile_Image) {
      filesToDelete.push(review.Profile_Image);
    }
    
    // Delete the review from database
    const dReview = await Reviews.findByIdAndDelete({ _id: req.body._id });

    // Delete files from S3 after successful database deletion
    if (filesToDelete.length > 0) {
      await deleteMultipleFromS3(filesToDelete);
    }
    
    return res.status(200).json({ message: "Review deleted successfully" });
  } catch (error) {
    console.error("Error deleting review:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
};
