// Conversion & booking-funnel reporting. Confirmed bookings and all financial
// figures are BACKEND-AUTHORITATIVE (existing booking/payment records + existing
// commission definitions). GA4 supplies only the top-of-funnel event counts.
// Gross booking value and platform commission are reported SEPARATELY.
import { Bookings, Trips } from "../../models/index.js";
import { isEarningBooking, platformCommissionPaise } from "../../utils/bookingRevenue.js";
import { isGrowthEnabled } from "../../config/growth.js";

// Reconstruct a booking's grand total (rupees) — mirrors controllers/analytics.js.
function grandTotalRupees(b) {
  let cd = b?.cardData;
  if (typeof cd === "string") { try { cd = JSON.parse(cd); } catch { cd = {}; } }
  cd = cd || {};
  const base = Array.isArray(cd.cardSectionData)
    ? cd.cardSectionData.reduce((s, it) => s + (Number(it?.TitlePrice) || 0) * (Number(it?.quantity) || 0), 0)
    : 0;
  return base + (Number(cd.gstTax) || 0) - (Number(b?.coupenDiscount) || 0);
}

function inRange(b, from, to) {
  const d = b.DateOfBooking ? new Date(b.DateOfBooking) : b._id.getTimestamp();
  return d >= from && d <= to;
}

// range: "today" | "7d" | "28d" | "90d"
function rangeWindow(range) {
  const to = new Date();
  const days = { today: 1, yesterday: 1, "2d": 2, "3d": 3, "7d": 7, "14d": 14, "28d": 28, "30d": 30, "90d": 90 }[range] || 28;
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
  return { from, to };
}

export async function conversionsReport(range, { ga4 } = {}) {
  const { from, to } = rangeWindow(range);
  const all = await Bookings.find().lean();
  const windowed = all.filter((b) => inRange(b, from, to));
  // Confirmed = earning (paid, non-cancelled/refunded) and not test-sandbox.
  const confirmed = windowed.filter((b) => isEarningBooking(b) && b?.mode !== "test");

  // Commission via existing definitions (per-trip commissionRate, integer paise).
  const tripIds = [...new Set(confirmed.map((b) => b.tripId).filter(Boolean))];
  const trips = await Trips.find({ _id: { $in: tripIds } }).select("commissionRate title destination").lean();
  const tripMap = Object.fromEntries(trips.map((t) => [`${t._id}`, t]));
  const rateFor = (b) => Number(tripMap[`${b.tripId}`]?.commissionRate) || 0;

  const commissionPaise = platformCommissionPaise(confirmed, rateFor);
  const grossRupees = confirmed.reduce((s, b) => s + grandTotalRupees(b), 0);

  // By experience / destination from backend trips (authoritative count).
  const byExpAgg = {}, byDestAgg = {};
  confirmed.forEach((b) => {
    const t = tripMap[`${b.tripId}`] || {};
    const en = t.title || "Unknown";
    byExpAgg[en] = (byExpAgg[en] || 0) + 1;
    const dn = t.destination || "Unknown";
    byDestAgg[dn] = (byDestAgg[dn] || 0) + 1;
  });

  const confirmedCount = confirmed.length;

  // Funnel: top from GA4 events (if available), payment from backend.
  let funnel = null, rates = null, funnelStatus = "tracking_not_configured";
  if (isGrowthEnabled() && ga4) {
    try {
      const ev = await ga4.funnelEvents(range); // { experience_view, batch_select, booking_start, checkout_start }
      const sessions = ev.sessions || null;
      const expView = ev.experience_view || 0;
      const checkout = ev.checkout_start || 0;
      funnel = [
        { stage: "Experience viewed", n: expView, event: "experience_view" },
        { stage: "Batch selected", n: ev.batch_select || 0, event: "batch_select" },
        { stage: "Booking started", n: ev.booking_start || 0, event: "booking_start" },
        { stage: "Checkout started", n: checkout, event: "checkout_start" },
        { stage: "Payment confirmed", n: confirmedCount, event: "payment_confirmed (backend)" },
      ].map((s, i, arr) => ({ ...s, pct: arr[0].n ? Number(((s.n / arr[0].n) * 100).toFixed(1)) : null }));
      rates = {
        experienceView: expView ? confirmedCount / expView : null,
        checkout: checkout ? confirmedCount / checkout : null,
        session: sessions ? confirmedCount / sessions : null,
      };
      funnelStatus = "connected";
    } catch { funnelStatus = "temporarily_unavailable"; }
  }

  return {
    confirmedBookings: confirmedCount,          // backend-authoritative
    grossBookingValueRupees: grossRupees,       // gross, pre-commission
    platformCommissionRupees: commissionPaise / 100, // separate from gross
    currency: "INR",
    funnelStatus,
    funnel,                                      // null when tracking not configured
    rates,                                       // null when tracking not configured
    byExperience: Object.entries(byExpAgg).map(([name, bookings]) => ({ name, bookings })).sort((a, b) => b.bookings - a.bookings).slice(0, 10),
    byDestination: Object.entries(byDestAgg).map(([name, bookings]) => ({ name, bookings })).sort((a, b) => b.bookings - a.bookings).slice(0, 10),
    note: "Confirmed bookings and financials are backend-authoritative. Gross value is reported separately from platform commission. Historical funnel stages cannot be reconstructed for periods before event tracking existed.",
  };
}
