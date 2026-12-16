// CONTROLLED re-send of the recruitment notification for EXISTING applications,
// WITH the resume re-attached from private S3. Guarded against accidental/dup
// sends: it sends nothing unless you pass --confirm, and it targets a single
// application by reference (or an explicit --all for a backfill).
//
//   node scripts/resendRecruitmentEmail.mjs NTC-2026-82790            # DRY RUN (prints, sends nothing)
//   node scripts/resendRecruitmentEmail.mjs NTC-2026-82790 --confirm  # actually re-sends ONE
//   node scripts/resendRecruitmentEmail.mjs --all --confirm           # backfill all (use with care)
//
// Dedup: with --all it only re-sends where emailNotify !== "sent" (so already-
// delivered notifications are not duplicated). A single-reference run always
// re-sends that one (you asked for it explicitly).
import "dotenv/config";
import mongoose from "mongoose";
import { JobApplication, JobPosting } from "../models/index.js";
import { notifyAdminOfApplication } from "../services/careersEmail.js";
import { getPrivateObjectStream } from "../middlewares/privateS3.js";

async function fetchResume(key) {
  if (!key) return null;
  try {
    const { body } = await getPrivateObjectStream(key);
    const chunks = [];
    for await (const c of body) chunks.push(c);
    return Buffer.concat(chunks);
  } catch (e) { console.error(`  resume fetch failed for ${key}:`, e?.message); return null; }
}

async function run() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirm");
  const all = args.includes("--all");
  const ref = args.find((a) => !a.startsWith("--"));
  if (!all && !ref) throw new Error("Pass a reference (e.g. NTC-2026-82790) or --all");

  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("No Mongo connection string in env");
  await mongoose.connect(uri);

  const q = all ? { emailNotify: { $ne: "sent" } } : { reference: ref };
  const apps = await JobApplication.find(q).sort({ createdAt: 1 });
  if (!apps.length) { console.log("Nothing to resend."); await mongoose.disconnect(); return; }

  console.log(`${confirm ? "RESENDING" : "DRY RUN (no email sent)"} for ${apps.length} application(s):\n`);
  for (const a of apps) {
    const job = await JobPosting.findById(a.job).select("applicationEmail").lean();
    const buf = await fetchResume(a.resumeKey);
    const resumeState = a.resumeKey ? (buf ? `attach ${buf.length}B` : "resume MISSING from S3") : "no resume (profile-only)";
    if (!confirm) { console.log(`• [dry] ${a.reference} — ${a.fullName} — ${resumeState}`); continue; }
    const notify = await notifyAdminOfApplication(a, job?.applicationEmail, buf).catch(() => "failed");
    a.emailNotify = notify; await a.save();
    console.log(`• ${a.reference} — ${a.fullName} — ${resumeState} — notify=${notify}`);
  }
  if (!confirm) console.log("\nNo emails sent. Re-run with --confirm to actually send.");
  await mongoose.disconnect();
}

run().catch((e) => { console.error("resend failed:", e.message); process.exit(1); });
