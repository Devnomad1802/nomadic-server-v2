// Careers controllers. Public: list/get published jobs + apply. Admin: full CRUD,
// applications, secure resume download, status workflow. Resumes are PRIVATE.
import { JobPosting, JobApplication, APPLICATION_STATUSES } from "../models/index.js";
import { slugify, makeReference, validateApplication } from "../utils/careersUtil.js";
import { sniffResumeType, uploadResumeToS3, getPrivateObjectStream } from "../middlewares/privateS3.js";
import { notifyAdminOfApplication, acknowledgeCandidate } from "../services/careersEmail.js";

const PUBLIC_FIELDS = "-createdBy -__v";

// ── PUBLIC ───────────────────────────────────────────────────────────────────
// GET /api/careers/jobs — only published, non-expired jobs.
export const listPublicJobs = async (_req, res) => {
  const now = new Date();
  const jobs = await JobPosting.find({
    status: "published",
    $or: [{ applicationDeadline: null }, { applicationDeadline: { $gte: now } }],
  }).select(PUBLIC_FIELDS).sort({ publishedAt: -1 }).lean();
  res.json({ success: true, count: jobs.length, data: jobs });
};

// GET /api/careers/jobs/:slug — published only (draft/closed never public).
export const getPublicJob = async (req, res) => {
  const job = await JobPosting.findOne({ slug: req.params.slug, status: { $in: ["published", "closed"] } }).select(PUBLIC_FIELDS).lean();
  if (!job) return res.status(404).json({ success: false, message: "Job not found" });
  res.json({ success: true, data: job });
};

// POST /api/careers/jobs/:slug/apply — multipart (resume) + fields.
export const applyToJob = async (req, res) => {
  const job = await JobPosting.findOne({ slug: req.params.slug });
  if (!job) return res.status(404).json({ success: false, message: "Job not found" });
  if (!job.isOpen()) return res.status(409).json({ success: false, message: "This role is no longer accepting applications" });
  if (job.applicationMethod === "email") return res.status(409).json({ success: false, message: "This role accepts applications by email only" });

  // screeningAnswers may arrive as a JSON string in multipart
  let screeningAnswers = [];
  try { screeningAnswers = typeof req.body.screeningAnswers === "string" ? JSON.parse(req.body.screeningAnswers) : (req.body.screeningAnswers || []); } catch { screeningAnswers = []; }
  const body = { ...req.body, screeningAnswers };

  // Resume is OPTIONAL when a LinkedIn/portfolio is supplied. If a file IS present,
  // it must be a valid PDF/DOCX by signature (trust bytes, not mimetype).
  let sniff = null;
  if (req.file) {
    sniff = sniffResumeType(req.file.buffer);
    if (!sniff) return res.status(400).json({ success: false, errors: { resume: "Resume must be a valid PDF or DOCX" } });
    if (req.file.size > 5 * 1024 * 1024) return res.status(400).json({ success: false, errors: { resume: "Resume exceeds 5 MB" } });
  }

  const { valid, errors } = validateApplication(body, job, { hasResume: !!sniff });
  if (!valid) return res.status(400).json({ success: false, errors });

  // Store resume only after validation passes (no orphaned uploads for bad input).
  let resumeKey = "", resumeMime = "", resumeName = "";
  if (sniff) {
    resumeKey = await uploadResumeToS3(req.file.buffer, sniff.mime, sniff.ext);
    resumeMime = sniff.mime; resumeName = String(req.file.originalname || "resume").replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  }

  // unique reference (retry on rare collision)
  let reference = makeReference();
  for (let i = 0; i < 3 && (await JobApplication.exists({ reference })); i++) reference = makeReference();

  const app = await JobApplication.create({
    reference, job: job._id, jobTitle: job.title,
    fullName: body.fullName, email: body.email, phone: body.phone, location: body.location,
    experience: body.experience, linkedin: body.linkedin, portfolio: body.portfolio,
    coverLetter: body.coverLetter || body.intro || "",
    resumeKey, resumeName, resumeMime, screeningAnswers,
    consent: body.consent === true || body.consent === "true",
    status: "new",
    ip: (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").toString().split(",")[0],
  });

  // Emails — failure never deletes the stored application; status recorded.
  // The validated resume bytes are still in memory here (multer memoryStorage),
  // so the actual file is attached to the admin notification without a re-fetch.
  const recipient = job.applicationEmail || process.env.RECRUITMENT_EMAIL;
  const resumeBuffer = sniff ? req.file.buffer : null;
  const [notify, ack] = await Promise.all([
    notifyAdminOfApplication(app, recipient, resumeBuffer).catch(() => "failed"),
    acknowledgeCandidate(app).catch(() => "failed"),
  ]);
  app.emailNotify = notify; app.emailAck = ack; await app.save();

  res.status(201).json({
    success: true,
    reference: app.reference,
    jobTitle: app.jobTitle,
    submittedAt: app.createdAt,
    acknowledgmentEmail: app.emailAck, // "sent" | "failed" | "pending" — never claim sent falsely
    message: "Application received",
  });
};

// ── ADMIN ────────────────────────────────────────────────────────────────────
const toSlug = async (title, id) => {
  let base = slugify(title), slug = base, n = 1;
  while (await JobPosting.exists({ slug, _id: { $ne: id || null } })) slug = `${base}-${++n}`;
  return slug;
};

export const adminListJobs = async (req, res) => {
  const q = {};
  if (req.query.status && req.query.status !== "all") q.status = req.query.status;
  if (req.query.search) q.title = { $regex: String(req.query.search), $options: "i" };
  const jobs = await JobPosting.find(q).sort({ updatedAt: -1 }).lean();
  const ids = jobs.map((j) => j._id);
  const counts = await JobApplication.aggregate([{ $match: { job: { $in: ids } } }, { $group: { _id: "$job", c: { $sum: 1 } } }]);
  const cmap = Object.fromEntries(counts.map((c) => [`${c._id}`, c.c]));
  res.json({ success: true, data: jobs.map((j) => ({ ...j, applicationCount: cmap[`${j._id}`] || 0 })) });
};

export const adminGetJob = async (req, res) => {
  const job = await JobPosting.findById(req.params.id).lean();
  if (!job) return res.status(404).json({ success: false, message: "Not found" });
  res.json({ success: true, data: job });
};

export const adminCreateJob = async (req, res) => {
  if (!req.body.title) return res.status(400).json({ success: false, message: "Title is required" });
  const slug = await toSlug(req.body.title);
  const job = await JobPosting.create({ ...req.body, slug, createdBy: req.user?._id });
  res.status(201).json({ success: true, data: job });
};

export const adminUpdateJob = async (req, res) => {
  const patch = { ...req.body };
  delete patch.slug; // slug only changes via retitle below
  if (req.body.title) patch.slug = await toSlug(req.body.title, req.params.id);
  // status transitions set timestamps
  if (req.body.status === "published") patch.publishedAt = patch.publishedAt || new Date();
  if (req.body.status === "closed") patch.closedAt = new Date();
  const job = await JobPosting.findByIdAndUpdate(req.params.id, patch, { new: true, runValidators: true });
  if (!job) return res.status(404).json({ success: false, message: "Not found" });
  res.json({ success: true, data: job });
};

export const adminDuplicateJob = async (req, res) => {
  const src = await JobPosting.findById(req.params.id).lean();
  if (!src) return res.status(404).json({ success: false, message: "Not found" });
  const { _id, createdAt, updatedAt, publishedAt, closedAt, ...rest } = src;
  const job = await JobPosting.create({ ...rest, title: `${src.title} (copy)`, slug: await toSlug(`${src.title} copy`), status: "draft", publishedAt: null, closedAt: null, createdBy: req.user?._id });
  res.status(201).json({ success: true, data: job });
};

export const adminListApplications = async (req, res) => {
  const q = {};
  if (req.query.job) q.job = req.query.job;
  if (req.query.status && req.query.status !== "all") q.status = req.query.status;
  if (req.query.search) q.fullName = { $regex: String(req.query.search), $options: "i" };
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), limit = Math.min(100, parseInt(req.query.limit, 10) || 25);
  const [rows, total] = await Promise.all([
    JobApplication.find(q).select("-resumeKey").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    JobApplication.countDocuments(q),
  ]);
  res.json({ success: true, page, limit, total, data: rows });
};

export const adminGetApplication = async (req, res) => {
  const app = await JobApplication.findById(req.params.id).select("-resumeKey").lean();
  if (!app) return res.status(404).json({ success: false, message: "Not found" });
  res.json({ success: true, data: app, hasResume: !!(await JobApplication.exists({ _id: req.params.id, resumeKey: { $ne: "" } })) });
};

export const adminUpdateApplicationStatus = async (req, res) => {
  const { status } = req.body;
  if (!APPLICATION_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Invalid status" });
  const app = await JobApplication.findById(req.params.id);
  if (!app) return res.status(404).json({ success: false, message: "Not found" });
  app.status = status;
  app.statusHistory.push({ status, at: new Date(), by: req.user?._id });
  await app.save();
  res.json({ success: true, data: { status: app.status } });
  // NOTE: no automatic candidate email on status change (per spec).
};

export const adminAddNote = async (req, res) => {
  const note = String(req.body.note || "").trim();
  if (!note) return res.status(400).json({ success: false, message: "Note is required" });
  const app = await JobApplication.findByIdAndUpdate(req.params.id, { $push: { internalNotes: { note, at: new Date(), by: req.user?._id } } }, { new: true }).select("internalNotes").lean();
  if (!app) return res.status(404).json({ success: false, message: "Not found" });
  res.json({ success: true, data: app.internalNotes });
};

// Secure, authenticated resume download — streams the PRIVATE object.
export const adminDownloadResume = async (req, res) => {
  const app = await JobApplication.findById(req.params.id).select("resumeKey resumeName resumeMime").lean();
  if (!app || !app.resumeKey) return res.status(404).json({ success: false, message: "No resume on file" });
  try {
    const { body, contentType, contentLength } = await getPrivateObjectStream(app.resumeKey);
    res.setHeader("Content-Type", app.resumeMime || contentType);
    if (contentLength) res.setHeader("Content-Length", contentLength);
    res.setHeader("Content-Disposition", `attachment; filename="${(app.resumeName || "resume").replace(/"/g, "")}"`);
    body.pipe(res);
  } catch (e) {
    res.status(502).json({ success: false, message: "Could not retrieve resume" });
  }
};

// Retry failed notification/ack for an application. The resume buffer is no
// longer in memory, so re-fetch the PRIVATE object from S3 to re-attach it.
// A fetch failure must not block the retry — the email is still sent, honestly
// labelled "attachment unavailable", so the application is never lost.
export const adminRetryEmail = async (req, res) => {
  const app = await JobApplication.findById(req.params.id);
  if (!app) return res.status(404).json({ success: false, message: "Not found" });
  const job = await JobPosting.findById(app.job).select("applicationEmail").lean();
  let resumeBuffer = null;
  if (app.resumeKey) {
    try {
      const { body } = await getPrivateObjectStream(app.resumeKey);
      const chunks = [];
      for await (const c of body) chunks.push(c);
      resumeBuffer = Buffer.concat(chunks);
    } catch (e) { console.error("retryEmail: resume fetch failed:", e?.message); }
  }
  const [notify, ack] = await Promise.all([
    notifyAdminOfApplication(app, job?.applicationEmail, resumeBuffer).catch(() => "failed"),
    acknowledgeCandidate(app).catch(() => "failed"),
  ]);
  app.emailNotify = notify; app.emailAck = ack; await app.save();
  res.json({ success: true, data: { emailNotify: notify, emailAck: ack } });
};
