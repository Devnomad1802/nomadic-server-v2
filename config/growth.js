// Growth & Marketing integration configuration.
//
// SAFETY: this module never reads or prints credential file CONTENTS at import
// time. It only records the configured paths. Secrets are read lazily, inside
// the service that needs them, and only when the integration is ENABLED.
//
// The whole integration is gated by GROWTH_INTEGRATION_ENABLED (default false).
// While disabled, no Google API call is ever made and reporting endpoints return
// honest "verification pending" states instead of demo data.
import "dotenv/config";

const bool = (v, d = false) => {
  if (v === undefined || v === null || v === "") return d;
  return String(v).toLowerCase() === "true" || v === "1";
};

export const growthConfig = {
  enabled: bool(process.env.GROWTH_INTEGRATION_ENABLED, false),
  cloudProject: process.env.GOOGLE_CLOUD_PROJECT || "",
  ga4PropertyId: process.env.GA4_PROPERTY_ID || "",
  gscSiteUrl: process.env.GSC_SITE_URL || "",
  // Paths only — contents are read lazily by the services, never here.
  saCredentialsPath: process.env.GOOGLE_APPLICATION_CREDENTIALS || "",
  pageSpeedKeyPath: process.env.PAGESPEED_API_KEY_FILE || "",
  timezone: process.env.GROWTH_REPORTING_TIMEZONE || "Asia/Kolkata",
  currency: process.env.GROWTH_REPORTING_CURRENCY || "INR",
  // Public site, used for SEO-audit / URL-inspection allowlisting.
  siteOrigin: process.env.GROWTH_SITE_ORIGIN || "https://www.nomadictownies.com",
  // read-only Google scopes
  scopes: [
    "https://www.googleapis.com/auth/analytics.readonly",
    "https://www.googleapis.com/auth/webmasters.readonly",
  ],
};

export const isGrowthEnabled = () => growthConfig.enabled === true;

// Which capabilities are *configured* (paths/ids present) — without reading
// secret contents. Used by the integration-health endpoint for honest states.
export const growthCapabilities = () => ({
  ga4: Boolean(growthConfig.ga4PropertyId && growthConfig.saCredentialsPath),
  searchConsole: Boolean(growthConfig.gscSiteUrl && growthConfig.saCredentialsPath),
  pageSpeed: Boolean(growthConfig.pageSpeedKeyPath),
  crux: false, // not configured in this phase
  booking: true, // existing backend booking DB always present
});
