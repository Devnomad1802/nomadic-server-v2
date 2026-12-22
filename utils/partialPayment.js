// ─────────────────────────────────────────────────────────────
// Single source of truth for the partial-payment system.
// Balance is due N days before the trip departs, where N is the
// trip's balanceDueDays (admin-configurable) or the platform default.
// ─────────────────────────────────────────────────────────────
export const BALANCE_DUE_DAYS_BEFORE = 15; // platform default when a trip has none

// Normalise a trip's balanceDueDays to a positive integer, else the default.
export const resolveBalanceDueDays = (balanceDueDays) => {
  const n = Math.floor(Number(balanceDueDays));
  return Number.isFinite(n) && n > 0 ? n : BALANCE_DUE_DAYS_BEFORE;
};

// Balance due date = departure − N days. Returns a Date or null.
export const balanceDueDate = (departure, balanceDueDays) => {
  if (!departure) return null;
  const d = new Date(departure);
  if (isNaN(d)) return null;
  d.setDate(d.getDate() - resolveBalanceDueDays(balanceDueDays));
  return d;
};

export const fmtBalanceDueDate = (departure, balanceDueDays) => {
  const d = balanceDueDate(departure, balanceDueDays);
  return d
    ? d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    : "";
};

// Is partial payment allowed for THIS trip on THIS batch, right now?
// Rules:
//  - trip.partialPaymentEnabled === false  → never (explicit admin off)
//  - otherwise derive from a positive firstBookingPrice (back-compat)
//  - AND the batch must depart more than N days out (else full only)
export const isPartialAllowed = ({ partialPaymentEnabled, firstBookingPrice, departure, balanceDueDays }) => {
  if (partialPaymentEnabled === false) return false;
  const price = Math.round(Number(firstBookingPrice) || 0);
  if (price <= 0) return false;
  const due = balanceDueDate(departure, balanceDueDays);
  if (!due) return false;
  return due.getTime() > Date.now();
};
