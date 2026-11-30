// ─────────────────────────────────────────────────────────────
// Host classification (Phase 1 — Nomadic Crew integration).
//
// Two categories share ONE host entity. The difference is only what is
// REQUIRED to create/publish a profile:
//   • INDEPENDENT (default)  — the existing commercial host. Full KYC: contact,
//     bank details and the four documents (PAN, GST, bank passbook, licence).
//     Behaviour is UNCHANGED — never weaken this path.
//   • NOMADIC_CREW           — a personality-first community host. Commercial
//     KYC is NOT required to create/publish the public profile. Identity/safety
//     verification is handled separately at OPERATIONAL ASSIGNMENT time, not here.
//
// Pure + dependency-free so it can be unit-tested and reused by create/update.
// ─────────────────────────────────────────────────────────────

export const HOST_TYPES = ["INDEPENDENT", "NOMADIC_CREW"];
export const DEFAULT_HOST_TYPE = "INDEPENDENT";

// Any legacy/blank/unknown value → INDEPENDENT, so every existing record keeps
// its current behaviour with no migration.
export const normalizeHostType = (t) =>
  String(t || "").trim().toUpperCase() === "NOMADIC_CREW" ? "NOMADIC_CREW" : "INDEPENDENT";

export const isCrewHost = (t) => normalizeHostType(t) === "NOMADIC_CREW";

// Field-level messages for the INDEPENDENT commercial path (unchanged set).
const INDEPENDENT_REQUIRED = {
  hostName: "Please enter the host's name.",
  emailAddress: "Please enter the host's email address.",
  phoneNumber: "Please enter the host's phone number.",
  bankName: "Please enter the bank name.",
  accountHolderName: "Please enter the account holder's name.",
  accountNumber: "Please enter the account number.",
  ifscCode: "Please enter the IFSC code.",
};

// Nomadic Crew needs only a name to exist as a profile. Email/phone are captured
// "where applicable" and are not gated here; commercial/bank fields are not required.
const CREW_REQUIRED = {
  hostName: "Please enter the host's name.",
};

// The required-fields map for a host type.
export const requiredHostFields = (hostType) =>
  isCrewHost(hostType) ? { ...CREW_REQUIRED } : { ...INDEPENDENT_REQUIRED };

// Missing required text fields as a { field: message } map (empty when all present).
export const missingHostFields = (hostType, src) => {
  const out = {};
  for (const [k, msg] of Object.entries(requiredHostFields(hostType))) {
    if (!src?.[k] || !String(src[k]).trim()) out[k] = msg;
  }
  return out;
};

// Documents mandatory for profile creation, by type. Crew: none (commercial KYC
// is decoupled from profile publish). Independent: the existing four.
export const requiredHostDocs = (hostType) =>
  isCrewHost(hostType) ? [] : ["panCard", "gstCertificate", "bankPassbook", "businessLicense"];

const DOC_LABEL = {
  panCard: "PAN Card document is required",
  gstCertificate: "GST Certificate document is required",
  bankPassbook: "Bank Passbook document is required",
  businessLicense: "Business License document is required",
};

// First missing document's error message, or null when all present/required-none.
export const firstMissingDocError = (hostType, documents) => {
  for (const key of requiredHostDocs(hostType)) {
    if (!documents?.[key]) return DOC_LABEL[key];
  }
  return null;
};
