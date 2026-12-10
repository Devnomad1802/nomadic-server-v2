// Careers email: admin notification + candidate acknowledgment.
// Sent via Resend (HTTPS API) — the droplet blocks outbound SMTP (25/465/587),
// so raw nodemailer/Gmail can never connect. Resend is the same transport the
// host-portal flows use. The verified company address is the sender; the
// candidate's email is Reply-To only (never spoofed as From). An email failure
// never deletes a stored application — status is recorded on the application.
import "dotenv/config";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = process.env.MAIL_FROM || "Nomadic Townies <noreply@nomadictownies.com>";
const ADMIN_LINK = process.env.ADMIN_URL || "https://admin.nomadictownies.com";

const esc = (s = "") => String(s).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
// Strip CR/LF from header-bound values → email header-injection protection.
const header = (s = "") => String(s).replace(/[\r\n]+/g, " ").trim();

// Send via Resend; return "sent" | "failed" (never throws). Resend v1 returns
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

export async function notifyAdminOfApplication(app, recipient) {
  const to = header(recipient || process.env.RECRUITMENT_EMAIL || "hello@nomadictownies.com");
  const link = `${ADMIN_LINK}/careers/applications/${app._id}`;
  const html = `
    <h2>New job application — ${esc(app.jobTitle)}</h2>
    <p><b>Reference:</b> ${esc(app.reference)}</p>
    <p><b>Candidate:</b> ${esc(app.fullName)}<br/>
       <b>Email:</b> ${esc(app.email)}<br/>
       <b>Phone:</b> ${esc(app.phone || "—")}<br/>
       <b>Location:</b> ${esc(app.location || "—")}<br/>
       <b>LinkedIn:</b> ${esc(app.linkedin || "—")}<br/>
       <b>Portfolio:</b> ${esc(app.portfolio || "—")}</p>
    <p><b>Relevant experience:</b><br/>${esc(app.experience || "—")}</p>
    <p><b>Cover letter / motivation:</b><br/>${esc(app.coverLetter || "—")}</p>
    <p><a href="${link}">Review this application in the admin panel</a> (resume via secure download there).</p>`;
  return send({
    from: FROM,
    to,
    replyTo: header(app.email),
    subject: `New application — ${header(app.jobTitle)} [${header(app.reference)}]`,
    html,
  });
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
