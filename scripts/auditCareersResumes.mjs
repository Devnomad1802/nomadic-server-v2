// READ-ONLY audit of Careers applications + their resume storage references.
// Makes NO writes, sends NO email, deletes nothing. Safe to run on prod.
//
//   node scripts/auditCareersResumes.mjs                 # audit all applications
//   node scripts/auditCareersResumes.mjs NTC-2026-82790  # audit one reference
//
// For each application it reports: resume reference present? S3 object actually
// retrievable (HeadObject)? email notification status? and whether a resume was
// genuinely uploaded vs. a profile-only application. It never fabricates: a file
// that was never uploaded or is missing from S3 is reported as such.
import "dotenv/config";
import mongoose from "mongoose";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { JobApplication } from "../models/index.js";
import { s3Client, aws_config } from "../config/aws.config.js";

async function headObject(key) {
  try {
    const out = await s3Client.send(new HeadObjectCommand({ Bucket: aws_config.bucketName, Key: key }));
    return { ok: true, size: out.ContentLength, mime: out.ContentType };
  } catch (e) {
    return { ok: false, error: e?.name || e?.message || "not found" };
  }
}

async function run() {
  const ref = process.argv[2];
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("No Mongo connection string in env (MONGO_URI/MONGODB_URI/DATABASE_URL)");
  await mongoose.connect(uri);

  const q = ref ? { reference: ref } : {};
  const apps = await JobApplication.find(q).sort({ createdAt: 1 }).lean();
  if (!apps.length) { console.log(ref ? `No application with reference ${ref}` : "No applications found."); await mongoose.disconnect(); return; }

  let withResume = 0, retrievable = 0, missing = 0, profileOnly = 0;
  console.log(`\nAuditing ${apps.length} application(s)${ref ? ` for ${ref}` : ""}:\n`);
  for (const a of apps) {
    const hasKey = !!a.resumeKey;
    let s3 = null;
    if (hasKey) { withResume++; s3 = await headObject(a.resumeKey); if (s3.ok) retrievable++; else missing++; }
    else if (a.linkedin || a.portfolio) profileOnly++;
    console.log(`• ${a.reference} — ${a.fullName} <${a.email}> — ${a.jobTitle}`);
    console.log(`    submitted: ${new Date(a.createdAt).toISOString()}  emailNotify: ${a.emailNotify}  emailAck: ${a.emailAck}`);
    if (hasKey) console.log(`    resume: key=${a.resumeKey} name=${a.resumeName || "?"} → S3 ${s3.ok ? `OK (${s3.size} bytes, ${s3.mime})` : `MISSING (${s3.error})`}`);
    else console.log(`    resume: NONE uploaded${a.linkedin ? `  linkedin=${a.linkedin}` : ""}${a.portfolio ? `  portfolio=${a.portfolio}` : ""}`);
  }
  console.log(`\nSummary: total=${apps.length}  withResumeRef=${withResume}  retrievableFromS3=${retrievable}  missingFromS3=${missing}  profileOnly=${profileOnly}\n`);
  await mongoose.disconnect();
}

run().catch((e) => { console.error("audit failed:", e.message); process.exit(1); });
