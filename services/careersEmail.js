// Careers email: admin recruitment notification + candidate acknowledgment.
// Sent via Resend (HTTPS API) — the droplet blocks outbound SMTP (25/465/587),
// so raw nodemailer/Gmail can never connect. Resend is the same transport the
// host-portal flows use. The verified company address is the sender; the
// candidate's email is Reply-To only (never spoofed as From). An email failure
// never deletes a stored application — status is recorded on the application.
//
// Email-first recruitment: when a candidate supplied a valid resume, the actual
// PDF/DOCX is ATTACHED to the admin notification (Resend supports attachments),
// so the role can be reviewed without logging into the admin panel.
import "dotenv/config";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = process.env.MAIL_FROM || "Nomadic Townies <noreply@nomadictownies.com>";

const esc = (s = "") => String(s).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
// Strip CR/LF from header-bound values → email header-injection protection.
const header = (s = "") => String(s).replace(/[\r\n]+/g, " ").trim();
// Linkify a validated http(s) URL only (validated upstream); otherwise plain text.
const linkify = (url = "") => (/^https?:\/\//i.test(url) ? `<a href="${esc(url)}" style="color:#CF4A2C">${esc(url)}</a>` : esc(url || "—"));
// IST submission timestamp.
const istStamp = (d) => {
  try {
    return new Date(d || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST";
  } catch { return "—"; }
};
// Safe, readable attachment filename: Candidate_Name_Resume.ext (no path chars).
const resumeFilename = (fullName = "Candidate", resumeName = "", resumeMime = "") => {
  const ext = /\.docx$/i.test(resumeName) || /wordprocessingml/i.test(resumeMime) ? "docx" : "pdf";
  const base = String(fullName || "Candidate").replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 60) || "Candidate";
  return `${base}_Resume.${ext}`;
};

// Send via Resend; return "sent" | "failed" (never throws). Resend v1+ returns
// { data, error } instead of throwing, so both shapes are handled.
async function send(opts) {
  try {
    if (!process.env.RESEND_API_KEY) { console.error("careersEmail: RESEND_API_KEY missing"); return "failed"; }
    const res = await resend.emails.send(opts);
    if (res?.error) { console.error("careersEmail send failed:", res.error?.message || res.error); return "failed"; }
    return "sent";
  } catch (e) {
    console.error("careersEmail send failed:", e?.message);
    return "failed";
  }
}

function row(label, valueHtml) {
  return `<tr>
    <td style="padding:8px 14px;border-bottom:1px solid #F1EADD;color:#726A5E;font-size:13px;white-space:nowrap;vertical-align:top;width:160px">${esc(label)}</td>
    <td style="padding:8px 14px;border-bottom:1px solid #F1EADD;color:#3C3228;font-size:14px;font-weight:600;vertical-align:top">${valueHtml}</td>
  </tr>`;
}

/**
 * Admin recruitment notification.
 * @param {object} app      the saved JobApplication document
 * @param {string} recipient configured recruitment mailbox
 * @param {Buffer} [resumeBuffer] validated resume bytes to attach (optional).
 *        When present AND the application has a resume on file, the actual file
 *        is attached; the "Resume" line then reads "Attached". When absent, the
 *        email honestly states the resume was not provided / a profile was given
 *        — never a misleading "attached" label.
 */
// Build the admin notification payload (pure — no I/O). Separated from the send
// so the attachment/Reply-To/subject/body can be asserted offline in tests.
export function buildAdminEmailPayload(app, recipient, resumeBuffer = null) {
  const to = header(recipient || process.env.RECRUITMENT_EMAIL || "hello@nomadictownies.com");

  const hasResumeOnFile = !!app.resumeKey;
  const attachReady = hasResumeOnFile && Buffer.isBuffer(resumeBuffer) && resumeBuffer.length > 0;
  const fname = resumeFilename(app.fullName, app.resumeName, app.resumeMime);

  let resumeLine;
  if (attachReady) resumeLine = `Attached — <b>${esc(fname)}</b>`;
  else if (hasResumeOnFile) resumeLine = `On file (attachment unavailable — retry from admin if needed)`;
  else if (app.linkedin || app.portfolio) resumeLine = `<b>Not provided</b> — professional profile supplied (see below)`;
  else resumeLine = `<b>Not provided</b>`;

  const screening = Array.isArray(app.screeningAnswers) && app.screeningAnswers.length
    ? `<tr><td colspan="2" style="padding:14px 14px 4px;color:#726A5E;font-size:12px;letter-spacing:.06em;text-transform:uppercase">Screening answers</td></tr>` +
      app.screeningAnswers.map((qa) => row(qa.question || "—", esc(qa.answer || "—").replace(/\n/g, "<br/>"))).join("")
    : "";

  const html = `<!doctype html><html><body style="margin:0;background:#FBF6EE;padding:24px 0;font-family:Inter,Arial,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:#FFFDF9;border:1px solid #F1EADD;border-radius:16px;overflow:hidden">
      <tr><td style="background:#CF4A2C;padding:20px 24px">
        <div style="color:#fff;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;opacity:.9">Nomadic Townies · Recruitment</div>
        <div style="color:#fff;font-size:22px;font-weight:700;margin-top:4px">New application — ${esc(app.jobTitle)}</div>
      </td></tr>
      <tr><td style="padding:18px 24px 6px">
        <div style="display:inline-block;background:#F4EEE4;border-radius:999px;padding:6px 14px;font-size:13px;color:#3C3228;font-weight:700">Ref: ${esc(app.reference)}</div>
        <div style="color:#726A5E;font-size:13px;margin-top:8px">Submitted ${esc(istStamp(app.createdAt))}</div>
      </td></tr>
      <tr><td style="padding:10px 24px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #F1EADD;border-radius:12px;overflow:hidden">
          ${row("Job title", esc(app.jobTitle))}
          ${row("Candidate", esc(app.fullName))}
          ${row("Email", `<a href="mailto:${esc(app.email)}" style="color:#CF4A2C">${esc(app.email)}</a>`)}
          ${row("Phone", esc(app.phone || "—"))}
          ${row("Location", esc(app.location || "—"))}
          ${row("Relevant experience", esc(app.experience || "—"))}
          ${row("LinkedIn", linkify(app.linkedin))}
          ${row("Portfolio", linkify(app.portfolio))}
          ${row("Resume", resumeLine)}
          ${screening}
        </table>
      </td></tr>
      <tr><td style="padding:16px 24px 4px">
        <div style="color:#726A5E;font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:6px">Introduction / motivation</div>
        <div style="color:#3C3228;font-size:14px;line-height:1.6;white-space:pre-line;background:#FBF6EE;border:1px solid #F1EADD;border-radius:12px;padding:14px">${esc(app.coverLetter || "—")}</div>
      </td></tr>
      <tr><td style="padding:16px 24px 24px">
        <div style="color:#8A8073;font-size:12px;line-height:1.5">Reply directly to this email to reach ${esc(app.fullName)} (Reply-To is their address).${attachReady ? " The candidate's resume is attached to this email." : ""}</div>
      </td></tr>
    </table>
  </body></html>`;

  const opts = {
    from: FROM,
    to,
    replyTo: header(app.email),
    subject: `New Application — ${header(app.jobTitle)} | ${header(app.reference)}`,
    html,
  };
  if (attachReady) {
    opts.attachments = [{ filename: fname, content: resumeBuffer, contentType: app.resumeMime || "application/octet-stream" }];
  }
  return opts;
}

export async function notifyAdminOfApplication(app, recipient, resumeBuffer = null) {
  return send(buildAdminEmailPayload(app, recipient, resumeBuffer));
}

export async function acknowledgeCandidate(app) {
  const html = `
    <p>Hi ${esc(app.fullName)},</p>
    <p>Thank you for applying for <b>${esc(app.jobTitle)}</b> at Nomadic Townies.</p>
    <p>Your application reference is <b>${esc(app.reference)}</b>. We've received your details and will be in touch if there's a fit.</p>
    <p>— Nomadic Townies<br/><i>The Way to Experience the World.</i></p>`;
  return send({
    from: FROM,
    to: header(app.email),
    subject: `Application received — ${header(app.jobTitle)} | Nomadic Townies`,
    html,
  });
}
