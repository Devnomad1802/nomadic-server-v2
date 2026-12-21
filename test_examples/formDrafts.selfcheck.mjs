// Offline self-check for form-drafts pure logic (no DB / no network).
//   node test_examples/formDrafts.selfcheck.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateCore, cleanLabel, sniffMedia, ALLOWED_TYPES } from "../controllers/formDrafts.js";

let n = 0;
const ok = (m) => { n++; console.log(`  ✓ ${m}`); };

// Slice the controller source into per-handler bodies so we can assert which
// handlers touch the optimistic-concurrency counter `revision`.
const controllerSrc = readFileSync(
  fileURLToPath(new URL("../controllers/formDrafts.js", import.meta.url)), "utf8");
const bodyOf = (name) => {
  const start = controllerSrc.indexOf(`export const ${name} =`);
  assert.ok(start !== -1, `handler ${name} not found in controller`);
  const next = controllerSrc.indexOf("\nexport const ", start + 1);
  return controllerSrc.slice(start, next === -1 ? undefined : next);
};
const bumpsRevision = (src) => /revision\s*(\+=|:\s*1|\$inc)/.test(src) || /\$inc:\s*\{\s*revision/.test(src);

// 1) validateCore — formType allowlist
assert.strictEqual(validateCore("host", {}), null);
assert.strictEqual(validateCore("trip", {}), null);
assert.ok(validateCore("blog", {}));          // not allowed
assert.ok(validateCore(undefined, {}));       // missing
ok("validateCore enforces formType allowlist (host, trip)");
assert.deepStrictEqual(ALLOWED_TYPES, ["host", "trip"]);
ok("ALLOWED_TYPES is exactly host, trip");

// 2) validateCore — data must be a plain object, and size-capped
assert.ok(validateCore("host", []));          // array rejected
assert.ok(validateCore("host", "x"));         // string rejected
assert.strictEqual(validateCore("host", { a: 1, nested: { b: [1, 2, 3] } }), null);
ok("validateCore accepts plain objects, rejects arrays/strings");
const huge = { big: "x".repeat(3 * 1024 * 1024) };
assert.ok(validateCore("host", huge));        // >2MB rejected
ok("validateCore rejects oversized (>2MB) payloads");

// 3) cleanLabel — strips CR/LF (header-injection-safe) + trims + caps length
assert.strictEqual(cleanLabel("  Hello  "), "Hello");
assert.strictEqual(cleanLabel("a\r\nb"), "a b");
assert.strictEqual(cleanLabel(null), "");
assert.strictEqual(cleanLabel("x".repeat(500)).length, 200);
ok("cleanLabel trims, strips CR/LF, caps at 200 chars");

// 4) sniffMedia — trust bytes, not the declared mime
const pdf = Buffer.from("%PDF-1.7\n...");
assert.strictEqual(sniffMedia(pdf), "application/pdf");
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
assert.strictEqual(sniffMedia(jpg), "image/jpeg");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
assert.strictEqual(sniffMedia(png), "image/png");
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]);
assert.strictEqual(sniffMedia(webp), "image/webp");
ok("sniffMedia detects pdf/jpeg/png/webp by magic bytes");

// 5) sniffMedia — unverifiable bytes rejected; a lying mime cannot fake a type
assert.strictEqual(sniffMedia(Buffer.from("not a real file")), null);
assert.strictEqual(sniffMedia(Buffer.from([0x00, 0x01, 0x02, 0x03]), "image/png"), null);
ok("sniffMedia rejects unverifiable bytes regardless of declared mime");

// 6) sniffMedia — mp4/mov 'ftyp' only honoured for declared video
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42")]);
assert.strictEqual(sniffMedia(mp4, "video/mp4"), "video/mp4");
assert.strictEqual(sniffMedia(mp4, "image/png"), "video/mp4"); // falls back to mp4, never image
ok("sniffMedia handles video container (ftyp)");

// 7) Concurrency guard — ONLY form-data saves advance `revision`. Media
//    upload/delete are append-only parts of the same Save action; if they bump
//    `revision` too, one logical save advances the counter several times and a
//    stale re-read wedges every later save into a false DRAFT_CONFLICT (the
//    "draft changed elsewhere" bug). Lock the contract so it can't regress.
assert.ok(bumpsRevision(bodyOf("saveDraft")), "saveDraft must still bump revision on a form save");
ok("saveDraft advances the revision counter (optimistic concurrency intact)");
assert.ok(!bumpsRevision(bodyOf("uploadDraftMedia")), "uploadDraftMedia must NOT bump revision");
assert.ok(!bumpsRevision(bodyOf("deleteDraftMedia")), "deleteDraftMedia must NOT bump revision");
ok("media upload/delete do NOT touch the revision counter (no self-inflicted conflict)");

console.log(`\nformDrafts.selfcheck: ${n}/${n} PASS`);
