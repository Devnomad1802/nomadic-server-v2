import assert from "node:assert/strict";
import { formatAdminJoinRequest } from "../controllers/joinRequests.js";

console.log("joinRequests self-check:");

const row = {
  _id: "app1",
  tripId: "t1",
  userId: "u1",
  hostId: "h1",
  batchIndex: 0,
  partySize: 2,
  status: "pending",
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
  hostById: new Map([["h1", { hostTitle: "Nomadic Crew", hostName: "Nomadic Crew" }]]),
});

assert.equal(enriched.tripTitle, "Discover China");
assert.equal(enriched.tripSlug, "discover-china");
assert.equal(enriched.hostName, "Nomadic Crew");
assert.deepEqual(enriched.traveller, {
  name: "Aarav",
  email: "aarav@example.com",
  phone: "9876543210",
});
assert.equal(enriched.answers.motivation, "Always wanted to visit Chongqing.");
console.log("  ✓ formatAdminJoinRequest enriches trip title, host name, traveller contact, and answers");

const missing = formatAdminJoinRequest(row, {
  tripById: new Map(),
  userById: new Map(),
  hostById: new Map(),
});
assert.equal(missing.tripTitle, "");
assert.equal(missing.hostName, "");
assert.deepEqual(missing.traveller, { name: "", email: "", phone: "" });
console.log("  ✓ formatAdminJoinRequest handles missing linked records safely");

console.log("joinRequests self-check: 2/2 groups passed.");
