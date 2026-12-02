// SSRF-safe URL validation for the Technical SEO auditor and URL inspection.
// Only authorized public Nomadic Townies HTTPS URLs may be fetched. Private,
// loopback, link-local and cloud-metadata destinations are blocked, including
// after DNS resolution and across redirects.
import dns from "dns/promises";
import net from "net";
import { growthConfig } from "../../config/growth.js";

// Allowlisted hostnames (the public site only).
const ALLOW_HOSTS = new Set([
  "www.nomadictownies.com",
  "nomadictownies.com",
]);

export class SsrfError extends Error {
  constructor(message) { super(message); this.name = "SsrfError"; }
}

const isPrivateIp = (ip) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10) return true;                       // 10.0.0.0/8
    if (a === 127) return true;                      // loopback
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;         // link-local + 169.254.169.254 metadata
    if (a === 172 && b >= 16 && b <= 31) return true;// 172.16.0.0/12
    if (a === 192 && b === 168) return true;         // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true;// CGNAT
    return false;
  }
  // IPv6: block loopback, link-local, unique-local, and v4-mapped private.
  const low = ip.toLowerCase();
  if (low === "::1" || low === "::") return true;
  if (low.startsWith("fe80") || low.startsWith("fc") || low.startsWith("fd")) return true;
  if (low.startsWith("::ffff:")) return isPrivateIp(low.split(":").pop());
  return false;
};

// Validate a URL string. Returns the parsed URL or throws SsrfError.
// `allowCustomPath` lets an admin audit any path on the allowlisted site.
export async function assertSafePublicUrl(raw, { allowExtra = [] } = {}) {
  let u;
  try { u = new URL(raw); } catch { throw new SsrfError("Invalid URL."); }

  if (u.protocol !== "https:") throw new SsrfError("Only HTTPS URLs are allowed.");
  if (u.username || u.password) throw new SsrfError("Credentials in URL are not allowed.");

  const allow = new Set([...ALLOW_HOSTS, ...allowExtra]);
  // also accept the configured site origin host
  try { allow.add(new URL(growthConfig.siteOrigin).hostname); } catch {}
  if (!allow.has(u.hostname)) throw new SsrfError(`Host not allowlisted: ${u.hostname}`);

  // Resolve and ensure every resolved address is public.
  let addrs = [];
  try {
    const recs = await dns.lookup(u.hostname, { all: true });
    addrs = recs.map((r) => r.address);
  } catch {
    throw new SsrfError("DNS resolution failed.");
  }
  if (!addrs.length) throw new SsrfError("No addresses resolved.");
  for (const ip of addrs) {
    if (isPrivateIp(ip)) throw new SsrfError(`Resolved to a non-public address: ${ip}`);
  }
  return u;
}

// Guard a redirect target mid-crawl (same rules, must stay on-allowlist).
export async function assertSafeRedirect(location, base) {
  const next = new URL(location, base).toString();
  return assertSafePublicUrl(next);
}

export const SSRF_LIMITS = {
  maxBytes: 2 * 1024 * 1024, // 2 MB response cap
  timeoutMs: 10000,          // 10s per request
  maxRedirects: 3,
  maxConcurrency: 3,
  maxDepth: 1,               // crawl boundary for the audit
};
