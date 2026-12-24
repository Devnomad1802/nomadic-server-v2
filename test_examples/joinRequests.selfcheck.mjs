import assert from "node:assert/strict";
import { formatAdminJoinRequest } from "../controllers/joinRequests.js";
import { canTransition } from "../services/approvalGate.js";

console.log("joinRequests self-check:");

const row = {
  _id: "app1",
  tripId: "t1",
  userId: "u1",
  hostId: "h1",
  batchIndex: 0,
  partySize: 2,
  status: "pending",
  contact: { name: "Fallback Name", email: "fallback@example.com", phone: "+91 9999988888" },
  answers: {
    currentCity: "Pune",
    groupType: "friend",
    excites: ["Local culture and food"],
    motivation: "Always wanted to visit Chongqing.",
  },
};

const enriched = formatAdminJoinRequest(row, {
  tripById: new Map([["t1", { title: "Discover China", seoSlug: "discover-china" }]]),
  userById: new Map([["u1", { name: "Aarav", email: "aarav@example.com", phone: "9876543210" }]]),
  hostById: new Map([["h1", { hostTitle: "Nomadic Crew", hostName: "Nomadic Crew", dashboardAccess: false }]]),
});

assert.equal(enriched.tripTitle, "Discover China");
assert.equal(enriched.tripSlug, "discover-china");
assert.equal(enriched.hostName, "Nomadic Crew");
assert.equal(enriched.hostHasDashboardAccess, false);
assert.deepEqual(enriched.traveller, {
  name: "Aarav",
  email: "aarav@example.com",
  phone: "9876543210",
});
assert.equal(enriched.answers.motivation, "Always wanted to visit Chongqing.");
console.log("  ✓ formatAdminJoinRequest enriches trip title, host name, dashboardAccess flag, and answers");

const withFallback = formatAdminJoinRequest(row, {
  tripById: new Map([["t1", { title: "Discover China", seoSlug: "discover-china" }]]),
  userById: new Map([["u1", { name: "", email: "", phone: "" }]]),
  hostById: new Map([["h1", { hostTitle: "Independent Host", dashboardAccess: true }]]),
});
assert.equal(withFallback.hostHasDashboardAccess, true);
assert.deepEqual(withFallback.traveller, {
  name: "Fallback Name",
  email: "fallback@example.com",
  phone: "+91 9999988888",
});
console.log("  ✓ formatAdminJoinRequest falls back to Step 1 contact when profile is incomplete");

const missing = formatAdminJoinRequest(
  { ...row, contact: undefined },
  { tripById: new Map(), userById: new Map(), hostById: new Map() }
);
assert.equal(missing.tripTitle, "");
assert.equal(missing.hostName, "");
assert.equal(missing.hostHasDashboardAccess, false);
assert.deepEqual(missing.traveller, { name: "", email: "", phone: "" });
console.log("  ✓ formatAdminJoinRequest handles missing linked records safely");

console.log("joinRequests self-check: 3/3 groups passed.");

// Admin flow: pending -> call scheduled -> approved (or declined); no going back.
assert.equal(canTransition("pending", "call_scheduled"), true);
assert.equal(canTransition("call_scheduled", "approved"), true);
assert.equal(canTransition("call_scheduled", "declined"), true);
assert.equal(canTransition("pending", "approved"), true);
assert.equal(canTransition("approved", "call_scheduled"), false);
assert.equal(canTransition("revoked", "approved"), false);
console.log("  ✓ admin flow transitions: pending → call scheduled → approved/declined");
