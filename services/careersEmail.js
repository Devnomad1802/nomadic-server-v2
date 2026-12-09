// Careers email: admin notification + candidate acknowledgment.
// Reuses the existing nodemailer Gmail SMTP (NODE_MAILER_USER/PASSWORD). The
// verified company address is the sender; the candidate's email is Reply-To only
// (never spoofed as the From). An email failure never deletes a stored application.
import "dotenv/config";
import nodemailer from "nodemailer";

const { NODE_MAILER_USER, NODE_MAILER_PASSWORD } = process.env;
const FROM = NODE_MAILER_USER || "hello@nomadictownies.com";
const ADMIN_LINK = process.env.ADMIN_URL || "https://admin.nomadictownies.com";

const transporter = nodemailer.createTransport({
  service: "gmail", host: "smtp.gmail.com", port: 587, secure: false,
  auth: { user: NODE_MAILER_USER, pass: NODE_MAILER_PASSWORD },
});

const esc = (s = "") => String(s).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
// Strip CR/LF from header-bound values → email header-injection protection.
const header = (s = "") => String(s).replace(/[\r\n]+/g, " ").trim();

async function send(opts) {
  try { await transporter.sendMail(opts); return "sent"; }
  catch (e) { console.error("careersEmail send failed:", e?.message); return "failed"; }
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
    from: FROM, to, replyTo: header(app.email),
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
    from: FROM, to: header(app.email),
    subject: `Application received — ${header(app.jobTitle)} | Nomadic Townies`,
    html,
  });
}
