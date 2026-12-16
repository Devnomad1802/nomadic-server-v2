// Careers recruitment-email self-check — offline, deterministic. No network.
// Asserts the admin notification payload: real attachment bytes, safe filename,
// Reply-To, subject format, IST timestamp, and honest resume labelling.
import assert from "node:assert";
import { buildAdminEmailPayload } from "../services/careersEmail.js";

let pass = 0;
const t = (n, fn) => { try { fn(); console.log("  ok -", n); pass++; } catch (e) { console.error("  FAIL -", n, "\n   ", e.message); process.exit(1); } };

console.log("careersEmail.selfcheck");

const baseApp = {
  _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
  reference: "NTC-2026-82790",
  jobTitle: "Travel Experience Curator",
  fullName: "Ada Lovelace",
  email: "ada@example.com",
  phone: "9000000000",
  location: "Pune, MH",
  experience: "3–5 years",
  linkedin: "https://linkedin.com/in/ada",
  portfolio: "",
  coverLetter: "I love curating journeys.",
  resumeKey: "careers/resumes/abc.pdf",
  resumeName: "ada_cv.pdf",
  resumeMime: "application/pdf",
  screeningAnswers: [{ question: "Why us?", answer: "Mission fit." }],
  createdAt: new Date("2026-12-16T09:30:00Z"),
};

t("PDF resume → real bytes attached, safe filename, correct meta", () => {
  const buf = Buffer.from("%PDF-1.7\nhello-resume-bytes");
  const p = buildAdminEmailPayload(baseApp, "hello@nomadictownies.com", buf);
  assert.equal(p.subject, "New Application — Travel Experience Curator | NTC-2026-82790");
  assert.equal(p.to, "hello@nomadictownies.com");
  assert.equal(p.replyTo, "ada@example.com");           // reply goes to candidate
  assert.ok(Array.isArray(p.attachments) && p.attachments.length === 1);
  assert.equal(p.attachments[0].filename, "Ada_Lovelace_Resume.pdf"); // safe, readable
  assert.ok(Buffer.isBuffer(p.attachments[0].content));
  assert.ok(p.attachments[0].content.equals(buf));       // the ACTUAL uploaded bytes
  assert.equal(p.attachments[0].contentType, "application/pdf");
  assert.match(p.html, /Attached/);
  assert.match(p.html, /IST/);                           // submission time in IST
  assert.match(p.html, /3–5 years/);                     // experience shown, not a dash
  assert.match(p.html, /Mission fit\./);                 // screening answer included
});

t("DOCX resume → .docx filename + correct contentType", () => {
  const buf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x01]);
  const app = { ...baseApp, resumeName: "cv.docx", resumeMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", resumeKey: "careers/resumes/x.docx" };
  const p = buildAdminEmailPayload(app, "r@x.com", buf);
  assert.equal(p.attachments[0].filename, "Ada_Lovelace_Resume.docx");
  assert.equal(p.attachments[0].contentType, app.resumeMime);
});

t("No resume but profile supplied → NO attachment + honest label", () => {
  const app = { ...baseApp, resumeKey: "", resumeName: "", resumeMime: "" };
  const p = buildAdminEmailPayload(app, "r@x.com", null);
  assert.equal(p.attachments, undefined);                // never a fake attachment
  assert.match(p.html, /Not provided/);
  assert.match(p.html, /professional profile supplied/); // honest, matches spec
});

t("Resume on file but bytes missing (retry fetch failed) → honest, no false 'Attached'", () => {
  const p = buildAdminEmailPayload(baseApp, "r@x.com", null); // resumeKey set, buffer null
  assert.equal(p.attachments, undefined);
  assert.doesNotMatch(p.html, /Attached —/);
  assert.match(p.html, /attachment unavailable/);
});

t("Header-injection safety: CR/LF stripped from subject + Reply-To", () => {
  const app = { ...baseApp, jobTitle: "Curator\r\nBcc: evil@x.com", email: "ada@example.com\r\nCc: evil@x.com" };
  const p = buildAdminEmailPayload(app, "r@x.com", null);
  assert.ok(!/[\r\n]/.test(p.subject));
  assert.ok(!/[\r\n]/.test(p.replyTo));
});

console.log(`careersEmail.selfcheck: ${pass} checks passed`);
