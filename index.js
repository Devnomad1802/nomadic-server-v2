import express from "express";
import bodyParser from "body-parser";
import cors from "cors";
import helmet from "helmet";
import mongoSanitize from "express-mongo-sanitize";
import rateLimit from "express-rate-limit";
import authRoutes from "./routes/users.js";
import passport from "passport";
import "./config/passport.js";
import "dotenv/config";
import { connectDB } from "./database/db.js";
import { serverError, passportMiddleware } from "./middlewares/index.js";
import TipsRouts from "./routes/trips.js";
import BlogRouts from "./routes/blogs.js";
import VendorRouts from "./routes/vendors.js";
import BannerRouts from "./routes/banners.js";
import TeamMemberRouts from "./routes/teamMembers.js";
import ReviewRouts from "./routes/reviews.js";
import CategoryRouts from "./routes/categories.js";
import CouponRouts from "./routes/coupons.js";
import EnquireRouts from "./routes/enquire.js";
import OrderRoute from "./routes/Order.js";
import PaymentSettingsRoute from "./routes/paymentSettings.js";
import FestiveSettingsRoute from "./routes/festiveSettings.js";
import SiteThemeSettingsRoute from "./routes/siteThemeSettings.js";
import BookingRoute from "./routes/bookings.js";
import CoverImageRoute from "./routes/coverImages.js";
import HostRoutes from "./routes/hosts.js";
import HostPortalRoutes from "./routes/hostPortal.js";
import JoinRequestRoutes from "./routes/joinRequests.js";
import HostChatRoutes from "./routes/hostChat.js";
import PayoutRoutes from "./routes/payouts.js";
import PaymentWebhookRoute from "./routes/paymentWebhook.js";
import UserReviewsRoutes from "./routes/UserReviews.js";
import SeoRoutes from "./routes/Seo.js";
import analyticsRoutes from "./routes/analytics.js";
import formDraftRoutes from "./routes/formDrafts.js";
import growthRoutes from "./routes/growth.js";
import { careersPublicRoutes, careersAdminRoutes } from "./routes/careers.js";
import { travelPartnersPublicRoutes, travelPartnersAdminRoutes } from "./routes/travelPartners.js";

const app = express();
// Behind nginx (single proxy hop): trust the first X-Forwarded-For entry so
// express-rate-limit sees the real client IP and stops throwing
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
app.set("trust proxy", 1);
const { PORT } = process.env;

// ── Security headers ──
app.use(helmet({ crossOriginResourcePolicy: false }));

// ── CORS allow-list (prod domains + Vercel previews + local dev) ──
const corsAllow = (origin, cb) => {
  if (!origin) return cb(null, true); // server-to-server / curl
  const ok =
    /(^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$)/.test(origin) ||
    /\.nomadictownies\.com$/.test(origin) ||
    /^https:\/\/nomadictownies\.com$/.test(origin) ||
    /\.vercel\.app$/.test(origin);
  return ok ? cb(null, true) : cb(new Error("Not allowed by CORS"));
};
app.use(cors({ origin: corsAllow, credentials: true }));

// ── Razorpay PAYMENT webhook — MUST precede the JSON parser & sanitiser ──
// This route needs the RAW request body to verify the HMAC signature over the
// exact bytes Razorpay signed. Mounting it here keeps express.json() and
// mongoSanitize() from mutating the body first. It handles only
// POST /api/razorpay/payment-webhook; all other /api/razorpay/* paths fall
// through to the JSON-parsed PayoutRoutes mounted later.
app.use("/api/razorpay", PaymentWebhookRoute);

// Body limits: generous for base64/image JSON, but not the old 500MB DoS surface.
// Large binary uploads go through multer (multipart), unaffected by this limit.
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));
app.use(express.static("public"));

// ── NoSQL-injection sanitiser (strips $ and . from req body/params/query) ──
app.use(mongoSanitize());

app.use(passport.initialize());
passportMiddleware(passport);

//---------------serverFolder----------
app.use("/uploads", express.static("uploads"));

// ── Rate limiters on sensitive endpoints ──
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });
// Booking-enquiry fallback: cap per IP to curb spam without blocking real users.
const enquiryLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
app.use("/api/auth", authLimiter);
app.use(["/api/order", "/api/validate"], orderLimiter);
app.use("/api/booking-enquiry", enquiryLimiter);

//---------------- API ROUTES --------------------
app.use("/api/auth", authRoutes);

// ---------------- Trip Routs -------------------
app.use("/api", TipsRouts);
app.use("/api", BlogRouts);
app.use("/api", VendorRouts);
app.use("/api", BannerRouts);
app.use("/api", TeamMemberRouts);
app.use("/api", ReviewRouts);
app.use("/api", CategoryRouts);
app.use("/api", CouponRouts);
app.use("/api", EnquireRouts);
app.use("/api", OrderRoute);
app.use("/api", PaymentSettingsRoute);
app.use("/api", FestiveSettingsRoute);
app.use("/api", SiteThemeSettingsRoute);
app.use("/api", BookingRoute);
app.use("/api", CoverImageRoute);
app.use("/api/host", HostRoutes);
app.use("/api/host-portal", HostPortalRoutes);
app.use("/api", JoinRequestRoutes);
app.use("/api/host-chat", HostChatRoutes);
app.use("/api/razorpay", PayoutRoutes);
app.use("/api", UserReviewsRoutes);
app.use("/api", SeoRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/form-drafts", formDraftRoutes);
app.use("/api/admin/growth", growthRoutes);
app.use("/api/careers", careersPublicRoutes);
app.use("/api/admin/careers", careersAdminRoutes);
app.use("/api/travel-essentials", travelPartnersPublicRoutes);
app.use("/api/admin/travel-essentials", travelPartnersAdminRoutes);


app.get("/", (req, res) => {
  res.status(404).json({ message: "No Such Route Exists!" });
});

// Error handling middleware must be registered before starting the server
app.use(serverError);

// Start server
app.listen(PORT, async () => {
  console.log(`Server Running On Port ${PORT}`);

  // Verify database connection on startup
  try {
    await connectDB();
    console.log("✅ Database connection established");
  } catch (error) {
    console.error("❌ Database connection failed:", error.message);
  }
});
