// Google service-account authentication for read-only Growth reporting.
// Uses the existing `jsonwebtoken` + `axios` dependencies (no new SDK) to mint a
// signed JWT assertion and exchange it for a short-lived OAuth2 access token.
//
// SAFETY:
//  - the service-account JSON is read from disk ONLY here, ONLY when the
//    integration is enabled, and ONLY at call time (never at import).
//  - tokens are cached in memory and never logged. Request URLs that carry a
//    key are never logged. The private key never leaves this module.
import fs from "fs/promises";
import jwt from "jsonwebtoken";
import axios from "axios";
import { growthConfig, isGrowthEnabled } from "../../config/growth.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
let cachedKey = null;      // parsed SA JSON (client_email, private_key)
let cachedToken = null;    // { access_token, exp }

async function loadServiceAccount() {
  if (cachedKey) return cachedKey;
  if (!growthConfig.saCredentialsPath) throw new Error("GOOGLE_APPLICATION_CREDENTIALS not set");
  const raw = await fs.readFile(growthConfig.saCredentialsPath, "utf8");
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) throw new Error("Service account JSON missing client_email/private_key");
  cachedKey = { client_email: sa.client_email, private_key: sa.private_key };
  return cachedKey;
}

export async function getAccessToken() {
  if (!isGrowthEnabled()) throw new Error("Growth integration disabled");
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.access_token;

  const sa = await loadServiceAccount();
  const claims = {
    iss: sa.client_email,
    scope: growthConfig.scopes.join(" "),
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  };
  const assertion = jwt.sign(claims, sa.private_key, { algorithm: "RS256" });

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });
  const { data } = await axios.post(TOKEN_URL, body.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    timeout: 10000,
  });
  cachedToken = { access_token: data.access_token, exp: now + (data.expires_in || 3600) };
  return cachedToken.access_token;
}

// Authorized axios instance for Google REST endpoints (Bearer token).
export async function googleClient() {
  const token = await getAccessToken();
  return axios.create({
    timeout: 15000,
    headers: { Authorization: `Bearer ${token}` },
    maxContentLength: 8 * 1024 * 1024,
  });
}

// Read the PageSpeed key lazily from its file (proposed PAGESPEED_API_KEY_FILE).
// This is an application-specific mechanism, not an automatic Google SDK one.
let cachedPsKey = null;
export async function getPageSpeedKey() {
  if (cachedPsKey) return cachedPsKey;
  if (!growthConfig.pageSpeedKeyPath) throw new Error("PAGESPEED_API_KEY_FILE not set");
  cachedPsKey = (await fs.readFile(growthConfig.pageSpeedKeyPath, "utf8")).trim();
  return cachedPsKey;
}

// For tests: clear memoized state.
export function __resetAuthCache() { cachedKey = null; cachedToken = null; cachedPsKey = null; }
