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

t("makeReference format NT-CAR-YEAR-XXXXXX", () => {
  const r = makeReference(new Date("2026-01-01"));
  assert.match(r, /^NT-CAR-2026-[A-Z0-9]{6}$/);
  assert.notEqual(makeReference(), makeReference()); // random
});

t("validateApplication requires name/email/consent", () => {
  assert.equal(validateApplication({}).valid, false);
  const r = validateApplication({ fullName: "A", email: "bad", consent: true });
  assert.ok(r.errors.email);
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true }).valid, true);
  assert.ok(validateApplication({ fullName: "A", email: "a@b.com", consent: false }).errors.consent);
});

t("validateApplication enforces required screening questions", () => {
  const jobWithQ = { screeningQuestions: [{ question: "Why?", required: true }] };
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true }, jobWithQ).valid, false);
  assert.equal(validateApplication({ fullName: "A", email: "a@b.com", consent: true, screeningAnswers: [{ question: "Why?", answer: "x" }] }, jobWithQ).valid, true);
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
});

console.log(`careers.selfcheck: ${pass} checks passed`);
