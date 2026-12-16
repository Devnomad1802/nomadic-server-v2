// Idempotent seed of the first GENUINE job posting — created as DRAFT.
// Publishing requires admin approval (do not publish from this script).
// Run on the server: `node scripts/seedCareersJob.mjs` (uses the app's MONGO env).
// Re-running updates the same slug rather than creating duplicates.
import "dotenv/config";
import mongoose from "mongoose";
import { JobPosting } from "../models/index.js";

const SLUG = "travel-experience-curator";

// EXACT content from the supplied job description — nothing invented.
const job = {
  title: "Travel Experience Curator",
  slug: SLUG,
  department: "Experience Development & Partnerships",
  location: "Remote – India",
  workMode: "Remote",
  employmentType: "Freelance / Independent Collaboration",
  experience: "Freshers & Experienced Professionals",
  workSchedule: "Flexible",
  salary: "Discussed during the selection process",
  summary:
    "Passionate, creative and resourceful curators to discover unique travel experiences, connect with local experts, and turn ideas into thoughtfully curated trips. Multiple openings.",
  description:
    "At Nomadic Townies, we believe great travel experiences begin with great people, meaningful connections, and stories worth sharing. We're looking for passionate, creative, and resourceful individuals who can discover unique opportunities, connect with interesting people, and help turn ideas into thoughtfully curated travel experiences. If you enjoy exploring destinations, interacting with people, researching unique activities, and creating something beyond conventional travel packages, this opportunity could be for you.\n\nOpenings: Multiple. This is an independent freelance collaboration, not a fixed-salary employment position. The scope of work, commercial arrangement, and compensation structure will be discussed with shortlisted applicants before an engagement is agreed.",
  responsibilities: [
    "Discover and research unique travel experiences across India and international destinations.",
    "Identify and connect with local experts, creators, and experience providers.",
    "Build meaningful professional relationships and explore collaboration opportunities.",
    "Develop creative travel concepts and structured itineraries.",
    "Coordinate pricing, inclusions, schedules, and experience details.",
    "Evaluate experience quality, feasibility, and customer appeal.",
    "Maintain professional communication, documentation, and follow-ups.",
    "Help prepare curated experiences for publication on Nomadic Townies.",
  ],
  requirements: [
    "Excellent communication and interpersonal skills.",
    "Strong negotiation and relationship-building abilities.",
    "Creative thinking and a genuine passion for travel.",
    "Good destination research and itinerary-planning skills.",
    "Strong organizational and problem-solving abilities.",
    "Attention to detail and the ability to work independently.",
    "An entrepreneurial mindset and willingness to take initiative.",
  ],
  goodToHave: [
    "Background in travel, tourism, hospitality, or community development.",
    "Experience in itinerary creation, destination research, or partnership coordination.",
    "Familiarity with Google Workspace and other digital tools.",
    "Knowledge of regional languages or international destinations.",
  ],
  benefits: [
    "Work remotely with a flexible schedule.",
    "Explore opportunities across domestic and international travel.",
    "Contribute to unique, meaningful travel experiences.",
    "Build professional connections with people across destinations.",
    "Work independently while collaborating with an emerging travel-experience platform.",
    "Explore opportunities for ongoing project-based collaboration.",
  ],
  requireExperience: true, // Relevant Experience is mandatory for this role.
  applicationMethod: "both",
  applicationEmail: "hello@nomadictownies.com",
  applicationDeadline: null,
  status: "draft", // ← DRAFT. Admin publishes after approval.
  seoTitle: "Travel Experience Curator — Careers | Nomadic Townies",
  seoDescription:
    "Freelance Travel Experience Curator (Remote – India). Discover unique experiences, connect with local experts, and help curate meaningful trips. Open for applications.",
};

async function run() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("No Mongo connection string in env (MONGO_URI/MONGODB_URI/DATABASE_URL)");
  await mongoose.connect(uri);
  const existing = await JobPosting.findOne({ slug: SLUG });
  if (existing) {
    // keep whatever status the admin has set; only refresh content if still draft
    if (existing.status === "draft") { await JobPosting.updateOne({ slug: SLUG }, { $set: job }); console.log("Updated existing DRAFT job:", SLUG); }
    else {
      // Published/closed: do not rewrite admin-managed content, but ensure the
      // single additive validation flag is set (safe, non-destructive).
      if (existing.requireExperience !== true) {
        await JobPosting.updateOne({ slug: SLUG }, { $set: { requireExperience: true } });
        console.log(`Job ${SLUG} is "${existing.status}" — set requireExperience=true (content left unchanged).`);
      } else console.log(`Job ${SLUG} exists with status "${existing.status}" — left unchanged.`);
    }
  } else {
    await JobPosting.create(job);
    console.log("Created DRAFT job:", SLUG);
  }
  await mongoose.disconnect();
}
// Run only when executed directly (not when imported by tests).
import { fileURLToPath } from "url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().catch((e) => { console.error("seed failed:", e.message); process.exit(1); });
}

export { job, SLUG, run };
