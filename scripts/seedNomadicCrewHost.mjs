// Idempotent seed of the "Nomadic Crew Host" job posting — created as PUBLISHED.
// Run on the server: `node scripts/seedNomadicCrewHost.mjs` (uses the app's MONGO env).
// Re-running updates the same slug rather than creating duplicates.
import "dotenv/config";
import mongoose from "mongoose";
import { JobPosting } from "../models/index.js";

const SLUG = "nomadic-crew-host";

// EXACT content from the supplied job description — nothing invented.
const job = {
  title: "Nomadic Crew Host",
  slug: SLUG,
  department: "Nomadic Crew",
  location: "India | Opportunities Across Destinations",
  workMode: "",
  employmentType: "Freelance / Experience-Based Collaboration",
  experience: "Freshers & Experienced",
  workSchedule: "Flexible | Based on Experience Departures",
  salary: "Discussed during the selection process",
  summary:
    "Passionate, engaging and responsible people to bring our curated travel experiences to life as Crew Hosts — welcoming travellers, sparking connections, and turning a group of strangers into a community. Multiple openings.",
  description:
    "Some people travel to discover places. Others make the journey unforgettable. At Nomadic Townies, we believe the people you travel with can be just as important as the places you visit. We're introducing Nomadic Crew, a community of passionate, engaging and responsible individuals who bring our curated travel experiences to life.\n\nWe're looking for people who love travelling, enjoy meaningful conversations, connect naturally with others and know how to create a welcoming atmosphere wherever they go. You don't need to own a travel company or have an established travel business. If you're someone who can turn a group of strangers into a community, we'd love to discover what you can bring to Nomadic Crew.\n\nHow Nomadic Crew works: Crew Hosts are selected for suitable experiences organized or coordinated by Nomadic Townies. Each experience has its own itinerary, responsibilities, dates and arrangements, which are discussed before an assignment is confirmed. Selected applicants go through an introductory conversation, suitability assessment, verification and orientation process. This is an independent, experience-based freelance opportunity rather than a fixed-salary position. Compensation, travel expenses and other commercial arrangements are discussed and agreed upon before any assignment. Travel opportunities are subject to availability, suitability and applicable legal requirements.",
  responsibilities: [
    "Accompany selected Nomadic Townies travel experiences as a designated Crew Host.",
    "Welcome travellers and help create a friendly, inclusive group atmosphere.",
    "Encourage meaningful interactions and connections among participants.",
    "Facilitate group engagement and participation throughout the journey.",
    "Coordinate with the Nomadic Townies operations team and designated local partners.",
    "Help maintain clear communication regarding schedules and planned activities.",
    "Support travellers with routine questions and escalate concerns appropriately.",
    "Represent the Nomadic Townies experience philosophy through responsible and professional conduct.",
    "Gather traveller feedback and help improve future experiences.",
  ],
  requirements: [
    "Excellent communicators who genuinely enjoy talking and connecting with people.",
    "Friendly, approachable and naturally engaging.",
    "Confident interacting with people from different backgrounds and cultures.",
    "Responsible, dependable and capable of handling unexpected situations calmly.",
    "Comfortable travelling with small groups and adapting to different environments.",
    "Empathetic, patient and attentive to people's needs.",
    "Enthusiastic about discovering new places, cultures and experiences.",
    "Creative, proactive and positive in their approach.",
    "Good at teamwork, coordination and problem-solving.",
  ],
  goodToHave: [
    "Experience in group travel, hospitality, events or community activities.",
    "Strong storytelling or public-speaking skills.",
    "Familiarity with travel photography, videography or content creation.",
    "Knowledge of destinations, cultures or local experiences.",
    "Ability to communicate in multiple languages.",
    "Basic understanding of group safety and emergency procedures.",
  ],
  benefits: [
    "Be part of curated travel experiences across different destinations.",
    "Meet interesting people and build meaningful connections.",
    "Develop your communication, hosting and group-facilitation skills.",
    "Collaborate with experienced local guides and activity specialists.",
    "Represent a growing travel-experience platform.",
    "Explore opportunities for recurring experience-based assignments.",
    "Grow your personal identity as a host within the Nomadic Townies community.",
  ],
  applicationMethod: "both",
  applicationEmail: "hello@nomadictownies.com",
  applicationDeadline: null,
  status: "published",
  seoTitle: "Nomadic Crew Host — Careers | Nomadic Townies",
  seoDescription:
    "Freelance Nomadic Crew Host (India, opportunities across destinations). Accompany curated travel experiences, welcome travellers, and turn groups into a community. Open for applications. Freshers welcome.",
};

async function run() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("No Mongo connection string in env (MONGO_URI/MONGODB_URI/DATABASE_URL)");
  await mongoose.connect(uri);
  const existing = await JobPosting.findOne({ slug: SLUG });
  if (existing) {
    // Refresh content, but never override a status an admin has since changed
    // (e.g. closed/archived). Only re-apply "published" when still draft/published.
    const keepStatus = existing.status === "closed" || existing.status === "archived";
    const patch = keepStatus ? { ...job, status: existing.status } : job;
    await JobPosting.updateOne({ slug: SLUG }, { $set: patch });
    console.log(`Updated job ${SLUG} (status: "${patch.status}").`);
  } else {
    await JobPosting.create(job);
    console.log("Created PUBLISHED job:", SLUG);
  }
  await mongoose.disconnect();
}
// Run only when executed directly (not when imported by tests).
import { fileURLToPath } from "url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().catch((e) => { console.error("seed failed:", e.message); process.exit(1); });
}

export { job, SLUG, run };
