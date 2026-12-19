// Migrate FormDraft indexes + backfill for multi-draft support.
//
// WHY: the original schema had a PLAIN unique index on (user, formType, refId).
// Because new-record drafts store refId=null, that index allowed only ONE new
// draft per admin per form — a second new draft collided and overwrote the
// first. Multi-draft support replaces it with a PARTIAL unique index that only
// applies when refId is a real string (EDIT drafts), so new-record drafts
// (refId null) can coexist, keyed by their own _id.
//
// Safe: never deletes or rewrites a draft's data. It only (1) drops the old
// index, (2) ensures the new indexes, (3) backfills missing metadata fields.
//
// Dry-run by default — prints what it WOULD do. Apply with --confirm:
//   node scripts/migrateFormDrafts.mjs            (dry run)
//   node scripts/migrateFormDrafts.mjs --confirm  (apply)
import "dotenv/config";
import mongoose from "mongoose";

const APPLY = process.argv.includes("--confirm");
const OLD_INDEX = "user_1_formType_1_refId_1";

async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
  if (!uri) throw new Error("No Mongo connection string in env (MONGO_URI/MONGODB_URI/DATABASE_URL)");
  await mongoose.connect(uri);
  const col = mongoose.connection.collection("formdrafts");

  console.log(`\nFormDraft migration — ${APPLY ? "APPLY" : "DRY RUN (no writes)"}\n`);

  // 1) Inspect existing indexes.
  const indexes = await col.indexes();
  const old = indexes.find((i) => i.name === OLD_INDEX);
  const isPartial = old && old.partialFilterExpression;
  if (old && !isPartial) {
    console.log(`• Found legacy NON-partial unique index "${OLD_INDEX}" → will DROP (blocks multiple new-record drafts).`);
    if (APPLY) {
      await col.dropIndex(OLD_INDEX);
      console.log("  dropped.");
    }
  } else if (isPartial) {
    console.log(`• Index "${OLD_INDEX}" already partial — OK, nothing to drop.`);
  } else {
    console.log(`• No legacy "${OLD_INDEX}" index present — nothing to drop.`);
  }

  // 2) Ensure the new indexes (partial unique for EDIT drafts + listing index).
  console.log("• Ensuring partial-unique index (user, formType, refId | refId is string)…");
  console.log("• Ensuring listing index (user, formType, status, updatedAt desc)…");
  if (APPLY) {
    await col.createIndex(
      { user: 1, formType: 1, refId: 1 },
      { unique: true, partialFilterExpression: { refId: { $type: "string" } }, name: "edit_draft_unique" }
    );
    await col.createIndex({ user: 1, formType: 1, status: 1, updatedAt: -1 }, { name: "drafts_listing" });
    console.log("  indexes ensured.");
  }

  // 3) Backfill missing metadata on existing drafts (data is never touched).
  const missing = await col.countDocuments({ $or: [{ status: { $exists: false } }, { schemaVersion: { $exists: false } }, { media: { $exists: false } }, { revision: { $exists: false } }] });
  console.log(`• Drafts needing metadata backfill: ${missing}`);
  if (APPLY && missing) {
    const r = await col.updateMany(
      { $or: [{ status: { $exists: false } }, { schemaVersion: { $exists: false } }, { media: { $exists: false } }, { revision: { $exists: false } }] },
      [
        {
          $set: {
            status: { $ifNull: ["$status", "draft"] },
            schemaVersion: { $ifNull: ["$schemaVersion", 1] },
            revision: { $ifNull: ["$revision", 0] },
            media: { $ifNull: ["$media", []] },
            lastSection: { $ifNull: ["$lastSection", ""] },
          },
        },
      ]
    );
    console.log(`  backfilled ${r.modifiedCount} draft(s).`);
  }

  console.log(`\n${APPLY ? "Migration applied." : "Dry run complete — re-run with --confirm to apply."}\n`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error("Migration failed:", e?.message || e);
  process.exit(1);
});
