// Pure helpers for Careers — slug + application reference + validation.
export function slugify(s = "") {
  return String(s).toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

// NT-CAR-<year>-<6 random alnum>. Collision-checked by the caller (unique index).
export function makeReference(date = new Date()) {
  const y = date.getFullYear();
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6).padEnd(6, "0");
  return `NT-CAR-${y}-${rand}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Validate a public application payload. Returns { valid, errors }.
export function validateApplication(body = {}, job = null) {
  const e = {};
  if (!body.fullName || !String(body.fullName).trim()) e.fullName = "Full name is required";
  if (!body.email || !EMAIL_RE.test(String(body.email))) e.email = "A valid email is required";
  if (body.consent !== true && body.consent !== "true") e.consent = "Recruitment privacy consent is required";
  if (body.linkedin && !/^https?:\/\//i.test(body.linkedin)) e.linkedin = "LinkedIn must be a valid URL";
  if (body.portfolio && !/^https?:\/\//i.test(body.portfolio)) e.portfolio = "Portfolio must be a valid URL";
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
