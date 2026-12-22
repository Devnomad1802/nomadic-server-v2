// Offline self-check for host duplicate-detection query building (no DB/network).
//   node test_examples/hostDuplicate.selfcheck.mjs
//
// Regression guard for the "A host with these details already exists" bug when
// EDITING a host that has no PAN: the old code queried
//   { panNumber: updateData.panNumber || existingHost.panNumber }
// which became { panNumber: undefined } and matched every other PAN-less host.
// buildHostDuplicateOr must emit a clause ONLY for fields that have a value.
import assert from "node:assert/strict";
import { buildHostDuplicateOr } from "../controllers/hosts.js";

let n = 0;
const ok = (m, fn) => { fn(); n++; console.log("  ✓", m); };

ok("both present → two clauses", () => {
  assert.deepEqual(
    buildHostDuplicateOr({ emailAddress: "a@b.com", panNumber: "ABCDE1234F" }),
    [{ emailAddress: "a@b.com" }, { panNumber: "ABCDE1234F" }]
  );
});

ok("email only (PAN undefined) → email clause only — the edit-bug case", () => {
  assert.deepEqual(
    buildHostDuplicateOr({ emailAddress: "hello@nomadictownies.com", panNumber: undefined }),
    [{ emailAddress: "hello@nomadictownies.com" }]
  );
});

ok("empty-string PAN is not queryable → excluded", () => {
  assert.deepEqual(
    buildHostDuplicateOr({ emailAddress: "a@b.com", panNumber: "" }),
    [{ emailAddress: "a@b.com" }]
  );
});

ok("empty-string email → excluded", () => {
  assert.deepEqual(
    buildHostDuplicateOr({ emailAddress: "", panNumber: "ABCDE1234F" }),
    [{ panNumber: "ABCDE1234F" }]
  );
});

ok("nothing provided → empty array (caller must skip the query)", () => {
  assert.deepEqual(buildHostDuplicateOr({}), []);
  assert.deepEqual(buildHostDuplicateOr({ emailAddress: "", panNumber: "" }), []);
  assert.deepEqual(buildHostDuplicateOr(), []);
});

ok("never emits a { field: undefined } clause (would match null/missing docs)", () => {
  for (const args of [{}, { emailAddress: "a@b.com" }, { panNumber: "P" }]) {
    for (const clause of buildHostDuplicateOr(args)) {
      for (const v of Object.values(clause)) {
        assert.ok(v !== undefined && v !== "", `clause value must be truthy, got ${JSON.stringify(clause)}`);
      }
    }
  }
});

console.log(`\nhostDuplicate.selfcheck: ${n}/${n} PASS`);
