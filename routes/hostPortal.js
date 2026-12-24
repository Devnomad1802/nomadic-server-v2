import { Router } from "express";
import passport from "passport";
import { catchAsync } from "../middlewares/index.js";
import {
  getMyHost,
  getMyTrips,
  getMyBookings,
  getMyEnquiries,
  getMyOverview,
  getMyAnalytics,
  getMyNotifications,
  getMyReviews,
  markMyNotificationsRead,
  updateMyHost,
  submitMyVerification,
  replyToEnquiry,
  editMyEnquiryMessage,
  deleteMyEnquiryMessage,
  markEnquiryRead,
  streamMyEvents,
  getPushKey,
  subscribePush,
  unsubscribePush,
  updateMyTrip,
  uploadMyDocuments,
  uploadMyAadhaar,
  streamMyAadhaar,
  activateHost,
} from "../controllers/hostPortal.js";
import {
  submitApplication,
  listApplications,
  updateApplication,
} from "../controllers/hostApplications.js";
import { getOnboarding, submitOnboarding } from "../controllers/hostOnboarding.js";
import {
  hostListJoinRequests,
  hostApproveJoinRequest,
  hostDeclineJoinRequest,
  hostRevokeJoinRequest,
  hostScheduleCallJoinRequest,
} from "../controllers/joinRequests.js";

/* Host Portal routes — JWT required on every endpoint. Mounted at
 * /api/host-portal (separate mount → zero interference with the existing
 * /api/host/:id admin routes). */

const auth = passport.authenticate("jwt", { session: false });

export const HostPortalRoutes = Router();

// Public: "Become a Host" application intake.
HostPortalRoutes.post("/apply", catchAsync(submitApplication));
// Admin: review host applications.
HostPortalRoutes.get("/applications", auth, catchAsync(listApplications));
HostPortalRoutes.patch("/applications/:id", auth, catchAsync(updateApplication));

// Public host-onboarding (token IS the auth). GET = prefill, POST = draft submit.
// No JWT: the applicant isn't a logged-in user yet. submitOnboarding runs its own
// multipart upload middleware internally, so no body parser is applied here.
HostPortalRoutes.get("/onboarding/:token", catchAsync(getOnboarding));
HostPortalRoutes.post("/onboarding/:token", submitOnboarding);

HostPortalRoutes.get("/me", auth, catchAsync(getMyHost));
HostPortalRoutes.get("/me/trips", auth, catchAsync(getMyTrips));
HostPortalRoutes.get("/me/bookings", auth, catchAsync(getMyBookings));
HostPortalRoutes.get("/me/enquiries", auth, catchAsync(getMyEnquiries));
HostPortalRoutes.get("/me/overview", auth, catchAsync(getMyOverview));
HostPortalRoutes.put("/me", auth, catchAsync(updateMyHost));
HostPortalRoutes.post("/me/submit-verification", auth, catchAsync(submitMyVerification));
HostPortalRoutes.put("/me/trips/:id", auth, catchAsync(updateMyTrip));
HostPortalRoutes.post("/me/enquiries/:id/reply", auth, catchAsync(replyToEnquiry));
HostPortalRoutes.put("/me/enquiries/:id/messages/:msgId", auth, catchAsync(editMyEnquiryMessage));
HostPortalRoutes.delete("/me/enquiries/:id/messages/:msgId", auth, catchAsync(deleteMyEnquiryMessage));
HostPortalRoutes.post("/me/enquiries/:id/read", auth, catchAsync(markEnquiryRead));
// SSE stream — self-authenticates via ?token= (EventSource can't set headers).
HostPortalRoutes.get("/me/events", streamMyEvents);
// Web Push subscription management (host JWT).
HostPortalRoutes.get("/me/push/key", auth, catchAsync(getPushKey));
HostPortalRoutes.post("/me/push/subscribe", auth, catchAsync(subscribePush));
HostPortalRoutes.post("/me/push/unsubscribe", auth, catchAsync(unsubscribePush));
HostPortalRoutes.post("/me/documents", auth, catchAsync(uploadMyDocuments));
// Aadhaar (private, paired front/back). Upload own; stream own side back.
HostPortalRoutes.post("/me/documents/aadhaar", auth, catchAsync(uploadMyAadhaar));
HostPortalRoutes.get("/me/documents/aadhaar/:side", auth, catchAsync(streamMyAadhaar));
HostPortalRoutes.get("/me/analytics", auth, catchAsync(getMyAnalytics));
HostPortalRoutes.get("/me/notifications", auth, catchAsync(getMyNotifications));
HostPortalRoutes.get("/me/reviews", auth, catchAsync(getMyReviews));

// ── Join Requests (host-approval booking). Ownership enforced in the controller
// (hostId + live-trip re-check). Traveller phone/email are NEVER returned. ──
HostPortalRoutes.get("/me/join-requests", auth, catchAsync(hostListJoinRequests));
HostPortalRoutes.post("/me/join-requests/:id/approve", auth, catchAsync(hostApproveJoinRequest));
HostPortalRoutes.post("/me/join-requests/:id/decline", auth, catchAsync(hostDeclineJoinRequest));
HostPortalRoutes.post("/me/join-requests/:id/revoke", auth, catchAsync(hostRevokeJoinRequest));
HostPortalRoutes.post("/me/join-requests/:id/call-scheduled", auth, catchAsync(hostScheduleCallJoinRequest));
HostPortalRoutes.post("/me/notifications/read", auth, catchAsync(markMyNotificationsRead));

// Admin-only: approve a host application → create/link login + email credentials.
HostPortalRoutes.post("/activate/:hostId", auth, catchAsync(activateHost));

export default HostPortalRoutes;
