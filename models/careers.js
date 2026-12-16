// Careers & Recruitment models: JobPosting + JobApplication.
// New, isolated collections — no change to bookings/customers/payments/hosts.
import mongoose from "mongoose";

const screeningQuestionSchema = new mongoose.Schema(
  { question: { type: String, required: true, trim: true }, required: { type: Boolean, default: false } },
  { _id: false }
);

const jobPostingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
    department: { type: String, default: "", trim: true },
    location: { type: String, default: "", trim: true },
    workMode: { type: String, enum: ["Remote", "On-site", "Hybrid", ""], default: "" },
    employmentType: { type: String, default: "", trim: true }, // Full-time / Freelance / Contract…
    experience: { type: String, default: "", trim: true },
    // When true, the public apply form requires a Relevant Experience selection
    // (server-enforced). Default false keeps every existing role unchanged.
    requireExperience: { type: Boolean, default: false },
    openings: { type: Number, default: 1, min: 1 },
    workSchedule: { type: String, default: "", trim: true },
    salary: { type: String, default: "" }, // optional, free text; never fabricated
    summary: { type: String, default: "", trim: true },
    description: { type: String, default: "" },
    responsibilities: { type: [String], default: [] },
    requirements: { type: [String], default: [] },
    goodToHave: { type: [String], default: [] },
    benefits: { type: [String], default: [] },
    applicationDeadline: { type: Date, default: null },
    // application method: form / email / both
    applicationMethod: { type: String, enum: ["form", "email", "both"], default: "both" },
    applicationEmail: { type: String, default: "" },
    screeningQuestions: { type: [screeningQuestionSchema], default: [] },
    status: { type: String, enum: ["draft", "published", "closed", "archived"], default: "draft", index: true },
    // SEO
    seoTitle: { type: String, default: "" },
    seoDescription: { type: String, default: "" },
    publishedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// Publicly eligible = published AND not past deadline.
jobPostingSchema.methods.isOpen = function () {
  if (this.status !== "published") return false;
  if (this.applicationDeadline && new Date() > this.applicationDeadline) return false;
  return true;
};

const applicationStatuses = ["new", "under_review", "shortlisted", "interview_scheduled", "selected", "rejected", "withdrawn", "archived"];

const jobApplicationSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, index: true }, // e.g. NT-CAR-2026-000123
    job: { type: mongoose.Schema.Types.ObjectId, ref: "JobPosting", required: true, index: true },
    jobTitle: { type: String, default: "" }, // denormalized snapshot
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, default: "", trim: true },
    location: { type: String, default: "", trim: true },
    experience: { type: String, default: "" },
    linkedin: { type: String, default: "" },
    portfolio: { type: String, default: "" },
    coverLetter: { type: String, default: "" },
    resumeKey: { type: String, default: "" },   // PRIVATE S3 key — never a public URL
    resumeName: { type: String, default: "" },
    resumeMime: { type: String, default: "" },
    screeningAnswers: { type: [{ question: String, answer: String }], default: [] },
    consent: { type: Boolean, required: true },  // recruitment privacy consent
    consentAt: { type: Date, default: Date.now },
    status: { type: String, enum: applicationStatuses, default: "new", index: true },
    statusHistory: { type: [{ status: String, at: Date, by: { type: mongoose.Schema.Types.ObjectId, ref: "User" } }], default: [] },
    internalNotes: { type: [{ note: String, at: Date, by: { type: mongoose.Schema.Types.ObjectId, ref: "User" } }], default: [] },
    emailNotify: { type: String, enum: ["pending", "sent", "failed"], default: "pending" }, // admin notification
    emailAck: { type: String, enum: ["pending", "sent", "failed"], default: "pending" },    // candidate acknowledgment
    ip: { type: String, default: "" }, // for rate-limit/abuse audit only
  },
  { timestamps: true }
);

export const APPLICATION_STATUSES = applicationStatuses;
export const JobPosting = mongoose.model("JobPosting", jobPostingSchema);
export const JobApplication = mongoose.model("JobApplication", jobApplicationSchema);
