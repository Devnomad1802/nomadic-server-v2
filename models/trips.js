import mongoose from "mongoose";

const userSchema = mongoose.Schema({
  title: { type: String, required: false },
  price: { type: String, required: false },
  endSelectDate: { type: String, required: false },
  nights: { type: String, required: false },
  Status: { type: String, required: false },
  trendingHeading: { type: String, required: false },
  subTitle: { type: String, required: false },
  days: { type: String, required: false },
  location: { type: String, required: false },
  pickUp: { type: String, required: false },
  dropOff: { type: String, required: false },
  bannerImage: { type: String, default: null },
  cardImage: { type: String, default: null },
  categories: [{ type: String }],
  overview: { type: String, required: false },
  itenarryImg: { type: String, default: null },
  type: { type: String, required: false },
  numberOfDays: { type: String, default: false },
  numberOfSeats: { type: String, default: false },
  selectDate: { type: String, default: false },
  date: { type: Date, required: false },
  firstBookingPrice: { type: String, required: false },
  // Partial payment (book-now-pay-later). Undefined on legacy trips → derive
  // from firstBookingPrice > 0. Explicit false forces full payment.
  partialPaymentEnabled: { type: Boolean, required: false },
  // How many days before departure the partial-payment balance is due.
  // Admin-configurable per trip. Undefined/invalid → platform default (15).
  balanceDueDays: { type: Number, required: false },
  Inclusion: { type: String, default: "" },
  Exclusion: { type: String, default: "" },
  ThingsToCarry: { type: String, default: "" },
  Cancellation: { type: String, default: "" },
  highlights: [{ type: String }],
  discount: [{ type: String }],
  gallaryImages: [{ type: String }],
  reviews: [{ type: String }],
  ratings: [{ type: String }],
  vendors: [{ type: String }],
  enableBooking: { type: Boolean, default: false },
  // Booking workflow mode. "instant" = classic Book Now (default for every
  // existing + new trip). "approval" = traveller must Request to Join and be
  // approved by the host before a payment order can be created. Admin-only
  // write; hosts can never set or change it. Acts as the de-facto feature flag:
  // while every trip is "instant", the entire approval system is inert.
  bookingMode: { type: String, enum: ["instant", "approval"], default: "instant", index: true },
  // Admin website-visibility switch (mirrors Host.showOnWebsite). Default true
  // so every existing/new trip stays visible unless an admin hides it. When
  // false the trip is excluded from all public surfaces + direct detail.
  showOnWebsite: { type: Boolean, default: true },
  Trending: { type: Boolean, default: false },
  enableEnquire: { type: Boolean, default: false },
  addsection: { type: String, default: false },
  addDays: { type: String, default: false },
  strikePrice: { type: String, required: false },
  commissionRate: { type: String, required: false },
  tripOff: { type: Number, default: 0 },
  metaDescription: { type: String, required: false, default: "" },
  seoSlug: { type: String, required: false, default: "" },
  seoTitle: { type: String, required: false, default: "" },
  // The COMMERCIAL operator / payout beneficiary. Commission, payouts, booking
  // ownership and financial reporting all key off this — never a Crew member.
  host: { type: mongoose.Schema.Types.ObjectId, ref: 'Host', required: false },
  // Nomadic Crew members FACILITATING this experience (additive, finance-free).
  // They accompany/coordinate but do NOT own the listing or receive the
  // independent payout. Deliberately SEPARATE from `host` so Crew assignment can
  // never trigger commission, payout or commercial-host permissions. Used only
  // for the Crew profile's "Join me on my next journey" and operational context.
  crewHosts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Host' }],
  // Admin review feedback for host trip proposals (rejection reason / requested changes)
  adminFeedback: { type: String, default: "" },
  // Lightweight analytics: public detail-page views (additive)
  viewCount: { type: Number, default: 0 },
  // --- Trip Detail extras (all optional; hidden on the page when empty) ---
  difficulty: { type: String, default: "" },
  bestSeason: { type: String, default: "" },
  groupSize: { type: String, default: "" },
  importantInfo: { type: String, default: "" },
  termsNotes: { type: String, default: "" },
  faqs: [{ q: { type: String }, a: { type: String } }],
  // addsection: [{ type: String }],
});

export const Trips = mongoose.model("Trips", userSchema);
