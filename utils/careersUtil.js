// Pure helpers for Careers — slug + application reference + validation.
export function slugify(s = "") {
  return String(s).toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

// NTC-<year>-<5 digits>. Collision-checked by the caller (unique index).
export function makeReference(date = new Date()) {
  const y = date.getFullYear();
  const n = String(Math.floor(10000 + Math.random() * 90000)); // 5 digits
  return `NTC-${y}-${n}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Validate a public application payload. Returns { valid, errors }.
// `opts.hasResume` = a valid resume file was attached (checked in the controller).
// Rule: the candidate must supply at least ONE of resume / LinkedIn / portfolio.
export function validateApplication(body = {}, job = null, opts = {}) {
  const e = {};
  if (!body.fullName || !String(body.fullName).trim()) e.fullName = "Full name is required";
  if (!body.email || !EMAIL_RE.test(String(body.email))) e.email = "A valid email is required";
  if (body.consent !== true && body.consent !== "true") e.consent = "Recruitment privacy consent is required";
  if (body.linkedin && !/^https?:\/\//i.test(body.linkedin)) e.linkedin = "LinkedIn must be a valid URL";
  if (body.portfolio && !/^https?:\/\//i.test(body.portfolio)) e.portfolio = "Portfolio must be a valid URL";
  const hasProfile = opts.hasResume || (body.linkedin && String(body.linkedin).trim()) || (body.portfolio && String(body.portfolio).trim());
  if (!hasProfile) e.profile = "Provide a CV, a LinkedIn profile, or a portfolio/website";
  if (body.intro && String(body.intro).length > 2000) e.intro = "Introduction must be 2000 characters or fewer";
  // required screening questions
  if (job && Array.isArray(job.screeningQuestions)) {
    const answers = body.screeningAnswers || [];
    job.screeningQuestions.forEach((q) => {
      if (q.required) {
        const a = answers.find((x) => x.question === q.question);
        if (!a || !String(a.answer || "").trim()) e[`screening:${q.question}`] = "This question is required";
      }
    });
  }
  return { valid: Object.keys(e).length === 0, errors: e };
}
