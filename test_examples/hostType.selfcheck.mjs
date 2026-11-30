// DB-free self-check for host classification (Nomadic Crew, Phase 1).
// Guarantees: Independent validation is UNCHANGED (full commercial KYC), while
// Nomadic Crew needs only a name and no documents — and unknown/legacy values
// always fall back to Independent so existing hosts are never weakened.
//
// Run: node test_examples/hostType.selfcheck.mjs
import assert from "node:assert/strict";
import {
  normalizeHostType, isCrewHost, requiredHostFields,
  missingHostFields, requiredHostDocs, firstMissingDocError,
} from "../utils/hostType.js";

let pass = 0;
const ok = (label, cond) => { assert.ok(cond, label); console.log("  ✓ " + label); pass++; };

// ── normalize: legacy/blank/unknown → INDEPENDENT (never weaken existing) ──
ok("blank → INDEPENDENT", normalizeHostType("") === "INDEPENDENT");
ok("undefined → INDEPENDENT", normalizeHostType(undefined) === "INDEPENDENT");
ok("garbage → INDEPENDENT", normalizeHostType("employee") === "INDEPENDENT");
ok("case-insensitive crew", normalizeHostType("nomadic_crew") === "NOMADIC_CREW");
ok("isCrewHost", isCrewHost("NOMADIC_CREW") && !isCrewHost("INDEPENDENT"));

// ── Independent required set is the full commercial set (UNCHANGED) ──
const indReq = Object.keys(requiredHostFields("INDEPENDENT")).sort();
ok("Independent requires the 7 commercial fields", JSON.stringify(indReq) ===
  JSON.stringify(["accountHolderName","accountNumber","bankName","emailAddress","hostName","ifscCode","phoneNumber"]));
ok("Independent: missing bank → flagged", "bankName" in missingHostFields("INDEPENDENT", { hostName:"A", emailAddress:"a@b.c", phoneNumber:"9" }));
ok("Independent: all present → ok", Object.keys(missingHostFields("INDEPENDENT", {
  hostName:"A", emailAddress:"a@b.c", phoneNumber:"9", bankName:"X", accountHolderName:"A", accountNumber:"1", ifscCode:"I" })).length === 0);

// ── Nomadic Crew: only a name; NO bank/commercial fields required ──
ok("Crew requires only hostName", JSON.stringify(Object.keys(requiredHostFields("NOMADIC_CREW"))) === JSON.stringify(["hostName"]));
ok("Crew: name only → ok (no bank)", Object.keys(missingHostFields("NOMADIC_CREW", { hostName:"Meera" })).length === 0);
ok("Crew: no name → flagged", "hostName" in missingHostFields("NOMADIC_CREW", {}));
ok("Crew: bank blank is fine", !("bankName" in missingHostFields("NOMADIC_CREW", { hostName:"Meera", bankName:"" })));

// ── Documents: Independent needs 4, Crew needs none ──
ok("Independent requires 4 docs", requiredHostDocs("INDEPENDENT").length === 4);
ok("Crew requires 0 docs", requiredHostDocs("NOMADIC_CREW").length === 0);
ok("Independent: missing PAN → error", firstMissingDocError("INDEPENDENT", {}) === "PAN Card document is required");
ok("Independent: all docs → no error", firstMissingDocError("INDEPENDENT", { panCard:"a", gstCertificate:"b", bankPassbook:"c", businessLicense:"d" }) === null);
ok("Crew: no docs → no error (decoupled from publish)", firstMissingDocError("NOMADIC_CREW", {}) === null);

console.log(`\nhostType.selfcheck: ${pass} checks passed`);
