// Standard response envelope for every Growth reporting endpoint. The admin
// frontend reads these fields to render honest states (never demo in production).
export const STATUS = {
  OK: "connected",
  PENDING: "verification_pending",
  NOT_CONFIGURED: "not_configured",
  DISABLED: "disabled",
  AUTH_ERROR: "authentication_failed",
  PERMISSION_ERROR: "permission_denied",
  RATE_LIMITED: "rate_limited",
  UNAVAILABLE: "temporarily_unavailable",
  STALE: "stale",
  NO_TRACKING: "tracking_not_configured",
};

export function ok(data, { cacheStatus = "miss", lastUpdated = new Date().toISOString(), partial = false } = {}) {
  return { success: true, available: true, status: STATUS.OK, source: "live", partial, cacheStatus, lastUpdated, data };
}

export function unavailable(status, message, { data = null } = {}) {
  return { success: true, available: false, status, source: "live", message, lastUpdated: null, data };
}

// Map a thrown provider error to the right honest status (no demo fallback).
export function mapError(err) {
  const code = err?.response?.status;
  const msg = err?.message || "Provider error";
  if (code === 401) return unavailable(STATUS.AUTH_ERROR, "Authentication failed.");
  if (code === 403) return unavailable(STATUS.PERMISSION_ERROR, "Permission denied for this property/scope.");
  if (code === 429) return unavailable(STATUS.RATE_LIMITED, "Provider rate limit reached. Try later.");
  if (code >= 500 || err.code === "ECONNABORTED") return unavailable(STATUS.UNAVAILABLE, "Provider temporarily unavailable.");
  return unavailable(STATUS.UNAVAILABLE, msg);
}
