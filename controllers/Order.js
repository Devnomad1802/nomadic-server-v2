import "dotenv/config";
import Razorpay from "razorpay";
import crypto from "crypto";
import { BadRequest, CustomError } from "../middlewares/index.js";
import { Bookings, Trips, User } from "../models/index.js";
import { isPartialAllowed, fmtBalanceDueDate, resolveBalanceDueDays } from "../utils/partialPayment.js";
import { secretForMode, keysForMode, AUTHORIZED_TEST_EMAIL } from "../services/paymentAvailability.js";

// Sandbox isolation: a test (mode:"test") booking must never notify a real
// customer. Only the authorized tester can create one, so a confirmation email
// is allowed only when it is addressed to that tester; otherwise it is
// suppressed (logged). Live bookings are unaffected.
const mayEmailBooking = (booking, recipient) =>
  booking?.mode !== "test" ||
  `${recipient || ""}`.trim().toLowerCase() === AUTHORIZED_TEST_EMAIL;
import { getBatchOccupancy } from "../services/seatAvailability.js";
import { requireValidApproval, consumeApprovalForBooking } from "../services/approvalGate.js";

const { RAZORPAY_KEY_SECRET, RAZORPAY_KEY_ID } = process.env;

// Razorpay credentials for this request: set by paymentGate (live or isolated
// test), falling back to live env for any path the gate did not run on.
const rzpKeysFor = (req) =>
  req?.rzpKeys || { key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET };

// Best-effort invoice PDF for email attachment; never breaks the flow.
const invoiceAttachment = async (booking, user) => {
  try {
    if (!booking?.invoiceNumber) return [];
    const { buildInvoicePdf } = await import("../services/invoicePdf.js");
    const { invoiceFileName } = await import("../utils/invoiceNumber.js");
    const pdf = await buildInvoicePdf(booking, user);
    return [{ filename: invoiceFileName(booking.invoiceNumber), content: pdf.toString("base64") }];
  } catch (e) {
    console.error("invoice attachment failed:", e?.message || e);
    return [];
  }
};

// ─────────────────────────────────────────────────────────────
// C1/C2 — Secure payment flow
// The server, never the browser, decides the price and confirms payment.
// ─────────────────────────────────────────────────────────────

// Flatten a Trip.discount field (array of strings, sometimes JSON like '["CODE"]')
// into a flat list of coupon codes.
export const couponCodes = (trip) => {
  const out = [];
  (Array.isArray(trip?.discount) ? trip.discount : []).forEach((d) => {
    try {
      const p = JSON.parse(d);
      if (Array.isArray(p)) out.push(...p);
      else out.push(d);
    } catch {
      out.push(d);
    }
  });
  return out.map((c) => `${c}`.trim()).filter(Boolean);
};

// Recompute the price from the DB trip + the user's selections.
// Mirrors the client math but is the single source of truth.
export const computeTripAmount = (trip, quantities, couponCode) => {
  let sections = [];
  try { sections = JSON.parse(trip?.addsection || "[]"); } catch { sections = []; }
  const q = quantities && typeof quantities === "object" ? quantities : {};

  let base = 0;
  let travellers = 0;
  const lineItems = [];
  Object.entries(q).forEach(([key, qtyRaw]) => {
    const qty = Number(qtyRaw) || 0;
    if (qty <= 0) return;
    const [si, ii] = key.split("-");
    const item = sections?.[si]?.array?.[ii];
    if (!item) return;
    const price = parseInt(item.TitlePrice, 10) || 0;
    base += qty * price;
    if (si === "0") travellers += qty; // first section = travellers
    lineItems.push({ ...item, quantity: qty });
  });

  const codes = couponCodes(trip);
  const valid = !!couponCode && codes.some((c) => c.toLowerCase() === `${couponCode}`.trim().toLowerCase());
  const discount = valid ? base * 0.1 : 0;
  const gst = (base - discount) * 0.05;
  const total = Math.round(base - discount + gst);
  return { base, discount: Math.round(discount), gst: Math.round(gst), total, travellers, validCoupon: valid, lineItems };
};

// Build the TWO denormalized snapshots every booking must carry. Admin list,
// booking detail, Host V2 and the invoice PDF ALL read these — never the live
// trip ref — so an imported / admin-assisted booking that omits them renders
// blank (trip name, travellers, days, batch date) and invoices with zeroed line
// items. This is the SINGLE source of truth; website checkout, import and
// assisted-link all call it so the three paths stay identical (directive §3).
//   trip   : trip doc, host POPULATED (object) for the host block
//   calc   : computeTripAmount() result (lineItems, gst, travellers)
//   opts   : { batchIndex, partialAllowed } — partialAllowed is the server's
//            per-batch verdict; defaults to the trip flag when not supplied.
export const buildBookingSnapshots = (trip, calc, { batchIndex = 0, partialAllowed } = {}) => {
  let batchDate;
  let endSelectDate;
  let numberOfDays;
  try {
    const i = Number(batchIndex) || 0;
    const sd = JSON.parse(trip?.selectDate || "[]");
    const ed = JSON.parse(trip?.endSelectDate || "[]");
    const nd = JSON.parse(trip?.numberOfDays || "[]");
    batchDate = sd?.[i]?.BatchDate;
    endSelectDate = ed?.[i]?.EndBatchDate;
    numberOfDays = nd?.[i]?.selectDays;
  } catch { /* noop */ }

  const cardData = {
    numberOfTravelers: calc.travellers,
    cardDate: { batchDate, endSelectDate, numberOfDays },
    gstTax: calc.gst,
    cardSectionData: calc.lineItems,
  };
  const h = trip?.host && typeof trip.host === "object" ? trip.host : null;
  const paymentDetail = {
    _id: `${trip._id}`,
    title: trip.title,
    location: trip.location,
    price: trip.price,
    days: trip.days,
    nights: trip.nights,
    pickUp: trip.pickUp,
    dropOff: trip.dropOff,
    firstBookingPrice: trip.firstBookingPrice,
    partialPaymentEnabled: partialAllowed === undefined ? !!trip.partialPaymentEnabled : !!partialAllowed,
    // Snapshot so a later trip edit never changes a past invoice's due date.
    balanceDueDays: resolveBalanceDueDays(trip.balanceDueDays),
    bannerImage: trip.bannerImage || trip.cardImage || null,
    seoSlug: trip.seoSlug || "",
    host: h
      ? {
          _id: `${h._id}`,
          name: h.hostTitle || h.hostName || "",
          bio: h.shortBio || h.tagline || "",
          location: h.hqLocation || h.location || "",
          verified: !!h.isVerified,
          logo: h.brandingLogo || null,
        }
      : null,
  };
  return { paymentDetail, cardData, batchDate, endSelectDate, numberOfDays };
};

// Invoice issuance gate (directive §4: "Block invoice issuance on mismatch,
// missing required fields"). PURE — parses the saved snapshot and checks the
// line items reconcile with the grand total. A booking with no line items (the
// import incident) or a subtotal that does not add up must NOT consume an FY
// invoice number. Returns { ok, reason }.
export const isInvoiceIssuable = (booking) => {
  let cd;
  try { cd = JSON.parse(booking?.cardData || "{}"); } catch { cd = {}; }
  const items = Array.isArray(cd.cardSectionData) ? cd.cardSectionData : [];
  if (items.length === 0) return { ok: false, reason: "no line items in booking snapshot" };
  const base = items.reduce((s, it) => s + Number(it.TitlePrice || 0) * Number(it.quantity || 0), 0);
  if (base <= 0) return { ok: false, reason: "zero taxable base" };
  const discount = Number(booking.coupenDiscount || 0);
  const gst = Number(cd.gstTax || 0);
  const reconstructed = Math.round(base - discount + gst);
  const grand = Math.round(Number(booking.fullTripAmount || 0));
  if (grand <= 0) return { ok: false, reason: "no grand total" };
  if (reconstructed !== grand) {
    return { ok: false, reason: `line items (${reconstructed}) do not reconcile with grand total (${grand})` };
  }
  return { ok: true };
};

// Step 1 — create a Razorpay order for a server-computed amount, and store a
// PENDING booking keyed by the order id. Browser sends WHAT they want, not how
// much it costs.
export const createSecureOrder = async (req, res) => {
  try {
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return res.status(500).json({ error: "Razorpay credentials not configured" });
    }
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { tripId, quantities, couponCode, batchIndex, paymentType } = req.body || {};
    if (!tripId) return res.status(400).json({ error: "tripId is required" });

    const trip = await Trips.findById(tripId).populate("host");
    if (!trip) return res.status(404).json({ error: "Trip not found" });
    if (trip.enableBooking === false) return res.status(400).json({ error: "Booking is disabled for this trip" });

    const calc = computeTripAmount(trip, quantities, couponCode);
    if (calc.total <= 0 || calc.travellers <= 0) {
      return res.status(400).json({ error: "Invalid selection — choose at least one traveller." });
    }

    // ── Host-approval gate ──────────────────────────────────────────────
    // Approval-mode trips require a valid, in-scope, unexpired, account-bound
    // approval before any payment order is created. Identity is the JWT user,
    // never the body. Instant trips skip this entirely (default path unchanged).
    if (trip.bookingMode === "approval") {
      const gate = await requireValidApproval({
        userId,
        tripId,
        batchIndex: Number(batchIndex) || 0,
        partySize: calc.travellers,
      });
      if (!gate.ok) {
        return res.status(gate.status).json({ error: gate.message, code: gate.code });
      }
    }

    // Server-authoritative seat check (client display is not trusted). Capacity
    // is the configured batch size; occupied is derived from paid bookings.
    try {
      const seatsArr = JSON.parse(trip.numberOfSeats || "[]");
      const bIdx = Number(batchIndex) || 0;
      const capacity = parseInt(seatsArr?.[bIdx]?.batchSeats, 10) || 0;
      const occ = await getBatchOccupancy(tripId);
      const remaining = Math.max(0, capacity - (Number(occ[bIdx]) || 0));
      if (capacity > 0 && calc.travellers > remaining) {
        return res.status(409).json({ error: `Only ${remaining} seat(s) left for this batch.`, code: "SEATS_UNAVAILABLE", remaining });
      }
    } catch (e) {
      console.error("seat check failed:", e?.message || e);
    }

    // Date snapshot for the success page (mirrors old cardData shape).
    // Parsed BEFORE the partial decision — the batch departure gates the
    // 15-day rule server-side (never trust the client's paymentType alone).
    let batchDate;
    let endSelectDate;
    let numberOfDays;
    try {
      const sd = JSON.parse(trip.selectDate || "[]");
      const ed = JSON.parse(trip.endSelectDate || "[]");
      const nd = JSON.parse(trip.numberOfDays || "[]");
      batchDate = sd?.[batchIndex]?.BatchDate;
      endSelectDate = ed?.[batchIndex]?.EndBatchDate;
      numberOfDays = nd?.[batchIndex]?.selectDays;
    } catch { /* noop */ }

    // Partial payment (book-now-pay-later) charges firstBookingPrice; else full.
    // Server is the source of truth: honours the admin toggle AND the 15-day
    // cutoff, so a crafted "firstPayment" on a disabled/too-soon trip falls back
    // to full instead of under-charging.
    const wantPartial = paymentType === "firstPayment";
    const firstPrice = Math.round(Number(trip.firstBookingPrice) || 0);
    const partialAllowed = isPartialAllowed({
      partialPaymentEnabled: trip.partialPaymentEnabled,
      firstBookingPrice: trip.firstBookingPrice,
      departure: batchDate,
      balanceDueDays: trip.balanceDueDays,
    });
    const chargeNow = wantPartial && partialAllowed && firstPrice > 0 && firstPrice < calc.total ? firstPrice : calc.total;
    const finalType = chargeNow === calc.total ? "full" : "firstPayment";

    const keys = rzpKeysFor(req);
    const mode = req.paymentMode || "live";
    const razorpay = new Razorpay({ key_id: keys.key_id, key_secret: keys.key_secret });
    const order = await razorpay.orders.create({
      amount: chargeNow * 100, // paise
      currency: "INR",
      receipt: `rcpt_${Date.now()}`, // Razorpay limit: <= 40 chars
      notes: { tripId: `${tripId}`, userId: `${userId}`, mode },
    });
    if (!order?.id) return res.status(502).json({ error: "Could not create payment order" });

    // Snapshot via the shared builder so website / import / assisted stay identical.
    const { paymentDetail, cardData } = buildBookingSnapshots(trip, calc, {
      batchIndex: Number(batchIndex) || 0,
      partialAllowed, // server's verdict for this batch
    });

    await Bookings.create({
      userId: `${userId}`,
      bookingId: order.id,
      razorpayOrderId: order.id,
      tripId: `${tripId}`,
      paymentStatus: "created", // pending until confirmed
      mode, // "live" | "test" — isolates sandbox bookings from real revenue
      orderAmount: chargeNow,
      fullTripAmount: calc.total,
      total: chargeNow,
      coupenDiscount: `${calc.discount}`,
      couponCode: calc.validCoupon ? couponCode : "",
      batchIndex: Number(batchIndex) || 0,
      travellersCount: calc.travellers,
      paymentType: finalType,
      batchDate: batchDate ? `${batchDate}` : undefined,
      paymentDetail: JSON.stringify(paymentDetail),
      cardData: JSON.stringify(cardData),
      DateOfBooking: new Date(),
    });

    return res.json({
      orderId: order.id,
      amount: chargeNow, // rupees (server-decided)
      currency: "INR",
      key: keys.key_id,
      mode, // client shows a TEST-MODE banner when "test"
      breakdown: { base: calc.base, discount: calc.discount, gst: calc.gst, total: calc.total, chargeNow, paymentType: finalType },
    });
  } catch (error) {
    console.error("createSecureOrder error:", error?.message || error);
    return res.status(500).json({ error: "Could not start payment" });
  }
};

// Finalize a PAID booking exactly once: decrement seats, mark paid, backfill
// contact, assign invoice, send email. Idempotent — a second call (e.g. confirm
// AND reconcile both firing) is a no-op. Shared by confirmBooking + reconcile so
// the two paths can never diverge. Caller is responsible for having VERIFIED the
// payment (signature or an authoritative Razorpay fetch) before calling.
export const finalizeBookingPaid = async (booking, opts = {}) => {
  const { paymentId, travellers, emergencyContact, dietary, roomType } = opts;

  // Idempotency: already finalized → return as-is, no double seat decrement.
  if (booking.paymentStatus && booking.paymentStatus !== "created") return booking;

  // Inventory is NO LONGER mutated here: numberOfSeats[].batchSeats is the fixed
  // CAPACITY. Occupied/remaining are derived from paid bookings (see
  // services/seatAvailability.js), so a second confirm or duplicate webhook can
  // never double-decrement. We only FLAG an overbooking for ops (payment already
  // taken) by comparing occupancy (incl. this booking) against capacity.
  try {
    const trip = await Trips.findById(booking.tripId).lean();
    if (trip) {
      const seats = JSON.parse(trip.numberOfSeats || "[]");
      const idx = Number(booking.batchIndex) || 0;
      const capacity = parseInt(seats?.[idx]?.batchSeats, 10) || 0;
      const occ = await getBatchOccupancy(booking.tripId); // includes bookings already paid
      const occupiedNow = (Number(occ[idx]) || 0) + (Number(booking.travellersCount) || 1);
      if (capacity > 0 && occupiedNow > capacity) booking.status = "SEATS_OVERBOOKED";
    }
  } catch (e) {
    console.error("seat occupancy flag failed:", e?.message || e);
  }

  // Mark PAID with the SERVER amount (never the client's).
  booking.paymentStatus = booking.paymentType === "firstPayment" ? "firstPayment" : "fullPayment";
  if (paymentId) booking.razorpayPaymentId = paymentId;
  if (Array.isArray(travellers)) booking.travellers = travellers;
  if (emergencyContact) booking.emergencyContact = emergencyContact;
  if (dietary !== undefined) booking.dietary = dietary;
  if (roomType !== undefined) booking.roomType = roomType;
  booking.DateOfBooking = new Date();

  // Backfill the top-level contact fields the Admin list/search/detail read.
  try {
    const lead = Array.isArray(booking.travellers)
      ? booking.travellers.find((t) => t?.isLead) || booking.travellers[0]
      : null;
    let acct = null;
    if ((!lead || !lead.email || !lead.name || !lead.phone) && booking.userId) {
      acct = await User.findById(booking.userId).select("name email phone");
    }
    booking.userName = booking.userName || lead?.name || acct?.name || "";
    booking.email = booking.email || lead?.email || acct?.email || "";
    booking.phone = booking.phone || lead?.phone || acct?.phone || "";
  } catch (e) {
    console.error("booking contact backfill failed:", e?.message || e);
  }

  // Invoice number: assigned exactly once, only after a VERIFIED payment AND only
  // when the booking snapshot reconciles. A blank/zeroed snapshot (the import
  // incident) must NOT burn an FY invoice number — issuance is blocked and the
  // row is flagged for ops. The captured payment still stands; the booking is
  // confirmed; only the tax document waits for a complete snapshot.
  if (!booking.invoiceNumber) {
    const gate = isInvoiceIssuable(booking);
    if (!gate.ok) {
      booking.invoiceBlockedReason = gate.reason;
      console.warn(`invoice issuance BLOCKED for booking ${booking.bookingId || booking._id}: ${gate.reason}`);
    } else {
      booking.invoiceBlockedReason = undefined;
      try {
        const { nextInvoiceNumber } = await import("../utils/invoiceNumber.js");
        booking.invoiceNumber = await nextInvoiceNumber();
        booking.invoiceDate = new Date();
      } catch (invErr) {
        console.error("invoice number assignment failed:", invErr?.message || invErr);
      }
    }
  }
  await booking.save();

  // Approval-mode: atomically consume the traveller's approval so it can never
  // be spent on a second booking. Best-effort + idempotent — instant-mode
  // bookings have no approval row, so this is a harmless no-op for them. A late
  // capture whose approval expired meanwhile is NOT rejected here: the payment
  // is already verified and the booking stands; the consume simply finds no live
  // row and is flagged for ops rather than orphaning funds.
  try {
    const consumed = await consumeApprovalForBooking({
      userId: booking.userId,
      tripId: booking.tripId,
      bookingId: booking.bookingId || String(booking._id),
    });
    if (!consumed.ok && consumed.code === "NO_LIVE_APPROVAL") {
      const t = await Trips.findById(booking.tripId).select("bookingMode").lean();
      if (t?.bookingMode === "approval") {
        console.warn(`approval consume: no live approval for paid booking ${booking.bookingId} (late capture / already consumed) — flag for ops`);
      }
    }
  } catch (e) {
    console.error("approval consume failed:", e?.message || e);
  }

  // Confirmation email (best-effort — never blocks or breaks the flow).
  try {
    const { sendBookingConfirmationEmail, SUPPORT_EMAIL } = await import("../services/bookingEmailService.js");
    const tripDoc = await Trips.findById(booking.tripId).populate("host").lean();
    const lead = Array.isArray(booking.travellers)
      ? booking.travellers.find((t) => t?.isLead) || booking.travellers[0]
      : null;
    const buyer = await User.findById(booking.userId).select("name email").lean();
    const recipient = lead?.email || booking.email || buyer?.email;
    const paidNow = Number(booking.orderAmount) || 0;
    const fullAmt = Number(booking.fullTripAmount) || 0;
    const remaining = booking.paymentType === "firstPayment" ? Math.max(0, fullAmt - paidNow) : 0;
    let balanceDue = "";
    try {
      const cdSnap = JSON.parse(booking.cardData || "{}");
      const dep = cdSnap?.cardDate?.batchDate || booking.batchDate;
      if (remaining > 0) balanceDue = fmtBalanceDueDate(dep, tripDoc?.balanceDueDays);
    } catch { /* noop */ }
    if (mayEmailBooking(booking, recipient)) await sendBookingConfirmationEmail(recipient, {
      customer_name: lead?.name || booking.userName || buyer?.name || "",
      booking_id: booking.bookingId || String(booking._id),
      trip_name: tripDoc?.title || "",
      host_name: tripDoc?.host?.hostTitle || tripDoc?.host?.hostName || "",
      batch_date: booking.batchDate || "",
      traveller_count: booking.travellersCount || (Array.isArray(booking.travellers) ? booking.travellers.length : 1),
      booking_date: booking.DateOfBooking
        ? new Date(booking.DateOfBooking).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "",
      booking_status: remaining > 0 ? "Confirmed (deposit paid)" : "Confirmed",
      amount_paid: paidNow,
      remaining_amount: remaining,
      balance_due_date: balanceDue,
      payment_status: booking.paymentType === "firstPayment" ? "Partially paid" : "Fully paid",
      transaction_id: booking.razorpayPaymentId || "",
      support_email: SUPPORT_EMAIL,
      view_booking_url: `${process.env.CLIENT_URL || "https://nomadictownies.com"}/profile`,
    }, await invoiceAttachment(booking, buyer));
  } catch (mailErr) {
    console.error("booking confirmation email error:", mailErr?.message || mailErr);
  }

  return booking;
};

// Step 2 — verify Razorpay's signature, then mark PAID + decrement seats, once.
// Browser sends only the 3 receipt codes; it cannot lie about price or status.
export const confirmBooking = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, travellers, emergencyContact, dietary, roomType } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: "Missing payment verification fields" });
    }

    // Load the booking first so we verify with the SAME key mode its order was
    // created in (live bookings → live secret; test-sandbox bookings → test
    // secret). This also means confirm only ever acts on an order the server
    // already created — it can never start a new payment.
    const booking = await Bookings.findOne({ razorpayOrderId: razorpay_order_id });
    if (!booking) return res.status(404).json({ error: "Order not found" });
    if (`${booking.userId}` !== `${userId}`) return res.status(403).json({ error: "Forbidden" });

    const secret = secretForMode(booking.mode);
    if (!secret) return res.status(500).json({ error: "Razorpay credentials not configured" });

    // Verify the tamper-proof signature.
    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    const ok = expected.length === `${razorpay_signature}`.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(`${razorpay_signature}`));
    if (!ok) return res.status(400).json({ error: "Payment signature verification failed" });

    // Idempotency: already finalized → return it (no double seat decrement).
    if (booking.paymentStatus && booking.paymentStatus !== "created") {
      return res.status(200).json({ message: "Already confirmed", data: booking });
    }

    await finalizeBookingPaid(booking, {
      paymentId: razorpay_payment_id, travellers, emergencyContact, dietary, roomType,
    });

    return res.status(200).json({ message: "Booking confirmed", data: booking });
  } catch (error) {
    console.error("confirmBooking error:", error?.message || error);
    return res.status(500).json({ error: "Could not confirm booking" });
  }
};

// Recompute the full trip amount from the SERVER-stored booking snapshot
// (never the client). Prefers fullTripAmount; else rebuilds from cardData.
const fullAmountFromBooking = (booking) => {
  if (Number(booking.fullTripAmount) > 0) return Math.round(Number(booking.fullTripAmount));
  let card = {};
  try { card = JSON.parse(booking.cardData || "{}"); } catch { card = {}; }
  const items = Array.isArray(card?.cardSectionData) ? card.cardSectionData : [];
  const base = items.reduce((s, it) => s + (parseInt(it.TitlePrice, 10) || 0) * (Number(it.quantity) || 0), 0);
  const gst = Number(card?.gstTax) || 0;
  const discount = Number(booking.coupenDiscount) || 0;
  return Math.round(base - discount + gst);
};

// Balance step 1 — create a Razorpay order for the REMAINING balance of a
// firstPayment booking. Server computes the remaining; client sends only the
// booking id.
export const createBalanceOrder = async (req, res) => {
  try {
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return res.status(500).json({ error: "Razorpay credentials not configured" });
    }
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { bookingId } = req.body || {};
    if (!bookingId) return res.status(400).json({ error: "bookingId is required" });

    const booking = await Bookings.findById(bookingId);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    if (`${booking.userId}` !== `${userId}`) return res.status(403).json({ error: "Forbidden" });

    const fullTotal = fullAmountFromBooking(booking);
    const paid = Math.round(Number(booking.total) || 0);
    const remaining = fullTotal - paid;
    if (remaining <= 0) return res.status(400).json({ error: "No balance due on this booking" });

    // A balance top-up reuses the SAME Razorpay mode its parent booking was
    // created in (so signatures verify with the matching secret). The gate above
    // already authorised that a payment may start at all.
    const mode = booking.mode === "test" ? "test" : "live";
    const keys = keysForMode(mode);
    if (!keys.key_id || !keys.key_secret) {
      return res.status(500).json({ error: "Razorpay credentials not configured" });
    }
    const razorpay = new Razorpay({ key_id: keys.key_id, key_secret: keys.key_secret });
    const order = await razorpay.orders.create({
      amount: remaining * 100, // paise
      currency: "INR",
      receipt: `bal_${Date.now()}`, // <= 40 chars
      notes: { bookingId: `${booking._id}`, userId: `${userId}`, mode },
    });
    if (!order?.id) return res.status(502).json({ error: "Could not create payment order" });

    booking.balanceOrderId = order.id;
    booking.balanceAmount = remaining;
    await booking.save();

    return res.json({
      orderId: order.id,
      amount: remaining, // rupees (server-decided)
      currency: "INR",
      key: keys.key_id,
      mode,
      breakdown: { fullTotal, paid, remaining },
    });
  } catch (error) {
    console.error("createBalanceOrder error:", error?.message || error);
    return res.status(500).json({ error: "Could not start payment" });
  }
};

// Balance step 2 — verify signature, then mark the booking fully paid + add the
// balance to total. Idempotent on replay.
export const confirmBalancePayment = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: "Missing payment verification fields" });
    }

    // Load first, then verify with the booking's own mode secret (see confirmBooking).
    const booking = await Bookings.findOne({ balanceOrderId: razorpay_order_id });
    if (!booking) return res.status(404).json({ error: "Order not found" });
    if (`${booking.userId}` !== `${userId}`) return res.status(403).json({ error: "Forbidden" });

    const secret = secretForMode(booking.mode);
    if (!secret) return res.status(500).json({ error: "Razorpay credentials not configured" });

    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    const okSig = expected.length === `${razorpay_signature}`.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(`${razorpay_signature}`));
    if (!okSig) return res.status(400).json({ error: "Payment signature verification failed" });

    // Idempotency: already settled → return as-is, no double credit.
    if (booking.paymentStatus === "fullPayment") {
      return res.status(200).json({ message: "Already confirmed", data: booking });
    }

    const balance = Math.round(Number(booking.balanceAmount) || 0);
    booking.total = Math.round(Number(booking.total) || 0) + balance;
    booking.paymentStatus = "fullPayment";
    booking.paymentType = "full";
    booking.razorpayPaymentId = razorpay_payment_id;
    booking.balanceOrderId = undefined;
    booking.balanceAmount = undefined;
    booking.DateOfBooking = new Date();

    // Refresh the success-page snapshot from the current trip so even an OLD
    // booking (made before host/banner existed) shows the full new page.
    try {
      const trip = await Trips.findById(booking.tripId).populate("host");
      if (trip) {
        let pd = {};
        try { pd = JSON.parse(booking.paymentDetail || "{}"); } catch { pd = {}; }
        const h = trip.host && typeof trip.host === "object" ? trip.host : null;
        booking.paymentDetail = JSON.stringify({
          ...pd,
          _id: `${trip._id}`,
          title: pd.title || trip.title,
          location: pd.location || trip.location,
          days: pd.days || trip.days,
          nights: pd.nights || trip.nights,
          price: pd.price || trip.price,
          bannerImage: trip.bannerImage || trip.cardImage || pd.bannerImage || null,
          seoSlug: trip.seoSlug || pd.seoSlug || "",
          host: h
            ? { _id: `${h._id}`, name: h.hostTitle || h.hostName || "", bio: h.shortBio || h.tagline || "", location: h.hqLocation || h.location || "", verified: !!h.isVerified, logo: h.brandingLogo || null }
            : (pd.host || null),
        });
      }
    } catch (e) {
      console.error("balance snapshot refresh failed:", e?.message || e);
    }

    await booking.save();

    // Send a "fully paid" booking confirmation (best-effort — never blocks).
    try {
      const { sendBookingConfirmationEmail, SUPPORT_EMAIL } = await import("../services/bookingEmailService.js");
      const tripDoc = await Trips.findById(booking.tripId).populate("host").lean();
      const lead = Array.isArray(booking.travellers)
        ? booking.travellers.find((t) => t?.isLead) || booking.travellers[0]
        : null;
      // The secure confirm flow doesn't post traveller details and the booking
      // has no stored email, so fall back to the buyer's account email — this is
      // why confirmations were never delivered.
      const buyer = await User.findById(booking.userId).select("name email").lean();
      const recipient = lead?.email || booking.email || buyer?.email;
      if (mayEmailBooking(booking, recipient)) await sendBookingConfirmationEmail(recipient, {
        customer_name: lead?.name || booking.userName || buyer?.name || "",
        booking_id: booking.bookingId || String(booking._id),
        trip_name: tripDoc?.title || "",
        host_name: tripDoc?.host?.hostTitle || tripDoc?.host?.hostName || "",
        batch_date: booking.batchDate || "",
        traveller_count: booking.travellersCount || (Array.isArray(booking.travellers) ? booking.travellers.length : 1),
        booking_date: new Date(booking.DateOfBooking).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
        booking_status: "Confirmed",
        amount_paid: Math.round(Number(booking.total) || 0),
        remaining_amount: 0,
        payment_status: "Fully paid",
        transaction_id: booking.razorpayPaymentId || "",
        support_email: SUPPORT_EMAIL,
        view_booking_url: `${process.env.CLIENT_URL || "https://nomadictownies.com"}/profile`,
      }, await invoiceAttachment(booking, buyer));
    } catch (mailErr) {
      console.error("balance confirmation email error:", mailErr?.message || mailErr);
    }

    return res.status(200).json({ message: "Balance paid — booking fully confirmed", data: booking });
  } catch (error) {
    console.error("confirmBalancePayment error:", error?.message || error);
    return res.status(500).json({ error: "Could not confirm payment" });
  }
};

export const order = async (req, res) => {
  try {
    // Validate Razorpay credentials
    // Keys come from paymentGate (live, or isolated test for the authorized
    // account). Gate already blocked this route if a payment may not start.
    const keys = rzpKeysFor(req);
    if (!keys.key_id || !keys.key_secret) {
      throw new CustomError("Razorpay credentials not configured", 500);
    }

    const razorpay = new Razorpay({
      key_id: keys.key_id,
      key_secret: keys.key_secret,
    });

    if (!req.body) {
      throw new CustomError("Bad Request", 400);
    }

    // Validate required fields for Razorpay order
    const { amount, currency, receipt } = req.body;
    if (!amount || !currency || !receipt) {
      throw new CustomError(
        "Missing required fields: amount, currency, receipt",
        400
      );
    }

    // Defense-in-depth: this legacy endpoint is UNAUTHENTICATED, so it can never
    // bind a payment to an approved account. Approval-mode trips must go through
    // the authenticated secure flow. If a tripId is present and resolves to an
    // approval-mode trip, refuse — approval cannot be enforced here.
    try {
      const legacyTripId = req.body?.tripId || req.body?.notes?.tripId;
      if (legacyTripId) {
        const t = await Trips.findById(legacyTripId).select("bookingMode").lean();
        if (t?.bookingMode === "approval") {
          return res.status(403).json({ error: "This trip requires host approval. Please book from the website.", code: "APPROVAL_REQUIRED_LEGACY" });
        }
      }
    } catch { /* if tripId unresolvable, fall through — amount path unchanged */ }

    const options = req.body;

    const order = await razorpay.orders.create(options);

    if (!order) {
      throw new CustomError("Bad Request", 400);
    }

    res.json(order);
  } catch (error) {
    console.log("Final error message:", error);
    throw new BadRequest(error);
  }
};

export const validate = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body;

    // Validate required fields
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new CustomError(
        "Missing required payment verification fields",
        400
      );
    }

    // Validate Razorpay credentials
    if (!RAZORPAY_KEY_SECRET) {
      throw new CustomError("Razorpay credentials not configured", 500);
    }

    const sha = crypto.createHmac("sha256", RAZORPAY_KEY_SECRET);
    // order_id + " | " + razorpay_payment_id

    sha.update(`${razorpay_order_id}|${razorpay_payment_id}`);

    const digest = sha.digest("hex");

    if (digest !== razorpay_signature) {
      return res.status(400).json({ msg: " Transaction is not legit!" });
    }

    res.json({
      msg: " Transaction is legit!",
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
    });
  } catch (error) {
    console.log("Validation error:", error);
    throw new BadRequest(error?.message || "Payment validation failed");
  }
};

// ── Invoice download: owner or Admin only; always renders the LATEST saved
// booking (so a partial→full transition automatically reflects). ──
export const downloadInvoice = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = await Bookings.findById(bookingId);
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    const isOwner = `${booking.userId}` === `${req.user?._id}`;
    const isAdmin = String(req.user?.role || "").toLowerCase() === "admin";
    if (!isOwner && !isAdmin) return res.status(403).json({ error: "Not allowed" });
    if (!["firstPayment", "fullPayment"].includes(booking.paymentStatus)) {
      return res.status(400).json({ error: "No invoice — booking is not paid" });
    }
    // Legacy paid bookings predating the invoice system: assign a number now —
    // but ONLY if the snapshot reconciles. A blank/zeroed booking (import
    // incident) must not burn an FY number on download either.
    const { nextInvoiceNumber, invoiceFileName } = await import("../utils/invoiceNumber.js");
    if (!booking.invoiceNumber) {
      const gate = isInvoiceIssuable(booking);
      if (!gate.ok) {
        return res.status(409).json({ error: `Invoice cannot be issued: ${gate.reason}`, code: "INVOICE_NOT_RECONCILED" });
      }
      booking.invoiceNumber = await nextInvoiceNumber();
      booking.invoiceDate = new Date();
      await booking.save();
    }
    const buyer = await User.findById(booking.userId).select("name email phone").lean();
    const { buildInvoicePdf } = await import("../services/invoicePdf.js");
    const pdf = await buildInvoicePdf(booking, buyer);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${invoiceFileName(booking.invoiceNumber)}"`);
    return res.send(pdf);
  } catch (e) {
    console.error("downloadInvoice error:", e?.message || e);
    return res.status(500).json({ error: "Could not generate invoice" });
  }
};

// ─────────────────────────────────────────────────────────────
// A1 — Reconciliation (fail-safe for lost/slow payment callbacks)
// Query Razorpay's AUTHORITATIVE state for an order so a dropped client
// callback never loses a paid booking or shows a false failure.
// ─────────────────────────────────────────────────────────────

// Pure: map an order's Razorpay payments to a settlement state.
// CAPTURED = money taken (finalize). FAILED = all attempts failed, none taken.
// PENDING = created/authorized but not captured yet (retry/reconcile later).
export const mapPaymentsToState = (payments = []) => {
  const list = Array.isArray(payments) ? payments : [];
  const captured = list.find((p) => p?.status === "captured");
  if (captured) return { state: "CAPTURED", payment: captured };
  const authorized = list.find((p) => p?.status === "authorized");
  if (authorized) return { state: "PENDING", payment: authorized }; // held, not yet captured
  if (list.length > 0 && list.every((p) => p?.status === "failed")) {
    return { state: "FAILED", payment: list[list.length - 1] };
  }
  return { state: "PENDING", payment: null };
};

// GET /api/payment/reconcile/:orderId — auth, owner-only. Returns one of
// PAYMENT_CONFIRMED | PAYMENT_FAILED | PAYMENT_PENDING | STATUS_UNKNOWN.
// Never fabricates a failure; on Razorpay-unreachable returns STATUS_UNKNOWN.
export const reconcilePayment = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    const { orderId } = req.params || {};
    if (!orderId) return res.status(400).json({ error: "orderId is required" });

    const booking = await Bookings.findOne({
      $or: [{ razorpayOrderId: orderId }, { balanceOrderId: orderId }],
    });
    if (!booking) return res.status(404).json({ error: "Order not found" });
    if (`${booking.userId}` !== `${userId}`) return res.status(403).json({ error: "Forbidden" });

    // Already finalized (confirm callback or an earlier reconcile won the race).
    if (booking.paymentStatus && booking.paymentStatus !== "created") {
      return res.status(200).json({ state: "PAYMENT_CONFIRMED", bookingId: `${booking._id}`, data: booking });
    }

    // Phase A reconciles the MAIN booking order only; a balance top-up uses its
    // own confirm path.
    const isMainOrder = booking.razorpayOrderId === orderId;

    const keys = keysForMode(booking.mode);
    if (!keys.key_id || !keys.key_secret) {
      return res.status(200).json({ state: "STATUS_UNKNOWN", reason: "credentials_unavailable" });
    }

    let payments = [];
    try {
      const rzp = new Razorpay({ key_id: keys.key_id, key_secret: keys.key_secret });
      const resp = await rzp.orders.fetchPayments(orderId);
      payments = Array.isArray(resp?.items) ? resp.items : [];
    } catch (e) {
      console.error("reconcile fetchPayments failed:", e?.message || e);
      return res.status(200).json({ state: "STATUS_UNKNOWN", reason: "provider_unreachable" });
    }

    const { state, payment } = mapPaymentsToState(payments);
    if (state === "CAPTURED" && isMainOrder) {
      await finalizeBookingPaid(booking, { paymentId: payment?.id });
      return res.status(200).json({ state: "PAYMENT_CONFIRMED", bookingId: `${booking._id}`, data: booking });
    }
    if (state === "CAPTURED") {
      // Balance order captured — leave for the balance confirm path; report paid.
      return res.status(200).json({ state: "PAYMENT_CONFIRMED", bookingId: `${booking._id}` });
    }
    if (state === "FAILED") return res.status(200).json({ state: "PAYMENT_FAILED" });
    return res.status(200).json({ state: "PAYMENT_PENDING", bookingId: `${booking._id}` });
  } catch (error) {
    console.error("reconcilePayment error:", error?.message || error);
    return res.status(200).json({ state: "STATUS_UNKNOWN", reason: "server_error" });
  }
};
