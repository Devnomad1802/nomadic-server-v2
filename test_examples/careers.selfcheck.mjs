// Careers self-check — offline, deterministic. No DB, no S3, no email.
import assert from "node:assert";
import { slugify, makeReference, validateApplication } from "../utils/careersUtil.js";
import { sniffResumeType } from "../middlewares/privateS3.js";
import { job, SLUG } from "../scripts/seedCareersJob.mjs";

let pass = 0;
const t = (n, fn) => { try { fn(); console.log("  ok -", n); pass++; } catch (e) { console.error("  FAIL -", n, "\n   ", e.message); process.exit(1); } };

console.log("careers.selfcheck");

t("slugify", () => {
  assert.equal(slugify("Travel Experience Curator"), "travel-experience-curator");
  assert.equal(slugify("  Sr. Dev / Lead!! "), "sr-dev-lead");
});

t("makeReference format NTC-YEAR-#####", () => {
  const r = makeReference(new Date("2026-01-01"));
  assert.match(r, /^NTC-2026-\d{5}$/);
});

t("validateApplication: name/email/consent + at least one of CV/LinkedIn/portfolio", () => {
  assert.equal(validateApplication({}).valid, false);
  assert.ok(validateApplication({ fullName: "A", email: "bad", consent: true }).errors.email);
  // no CV, no profile → profile error
  assert.ok(validateApplication({ fullName: "A", email: "a@b.com", consent: true }).errors.profile);
  // LinkedIn only → valid (CV optional)
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true, linkedin: "https://linkedin.com/in/x" }).valid, true);
  // portfolio only → valid
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true, portfolio: "https://x.com" }).valid, true);
  // CV only (hasResume flag) → valid
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true }, null, { hasResume: true }).valid, true);
  assert.ok(validateApplication({ fullName: "A", email: "a@b.com", consent: false }, null, { hasResume: true }).errors.consent);
});

t("validateApplication enforces required screening questions", () => {
  const jobWithQ = { screeningQuestions: [{ question: "Why?", required: true }] };
  const base = { fullName: "A", email: "a@b.com", consent: true, portfolio: "https://x.com" }; // profile satisfied
  assert.equal(validateApplication(base, jobWithQ).valid, false); // missing required screening answer
  assert.equal(validateApplication({ ...base, screeningAnswers: [{ question: "Why?", answer: "x" }] }, jobWithQ).valid, true);
});

t("sniffResumeType: PDF + DOCX accepted, others rejected", () => {
  assert.equal(sniffResumeType(Buffer.from("%PDF-1.7\n")).mime, "application/pdf");
  assert.equal(sniffResumeType(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])).ext, ".docx");
  assert.equal(sniffResumeType(Buffer.from("plain text resume")), null); // no exe/txt masquerade
  assert.equal(sniffResumeType(Buffer.from([0x4d, 0x5a])), null);          // MZ (exe) rejected
});

t("seed job is genuine + DRAFT + no fabricated salary number", () => {
  assert.equal(SLUG, "travel-experience-curator");
  assert.equal(job.status, "draft");                              // never auto-published
  assert.equal(job.salary, "Discussed during the selection process"); // verbatim, not a number
  assert.equal(job.applicationEmail, "hello@nomadictownies.com");
  assert.ok(job.responsibilities.length === 8 && job.requirements.length === 7);
  assert.equal(job.applicationDeadline, null);                    // none supplied → not invented
  assert.equal(job.requireExperience, true);                      // curator requires experience
});

t("validateApplication: experience required only when job.requireExperience", () => {
  const base = { fullName: "A", email: "a@b.com", consent: true, portfolio: "https://x.com" }; // profile satisfied
  const reqJob = { requireExperience: true };
  // missing experience on a role that requires it → error
  assert.ok(validateApplication(base, reqJob).errors.experience);
  // Fresher is a valid, accepted choice (inexperienced candidate passes)
  assert.equal(validateApplication({ ...base, experience: "Fresher — No prior experience" }, reqJob).valid, true);
  // unknown/garbage experience rejected
  assert.ok(validateApplication({ ...base, experience: "lol" }, reqJob).errors.experience);
  // role that does NOT require it: empty experience is fine
  assert.equal(validateApplication(base, { requireExperience: false }).valid, true);
  // but a provided-yet-invalid value is still rejected even when optional
  assert.ok(validateApplication({ ...base, experience: "garbage" }, { requireExperience: false }).errors.experience);
});

console.log(`careers.selfcheck: ${pass} checks passed`);
