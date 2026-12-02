// Minimal in-process TTL cache + request de-duplication for Growth reporting.
// No Redis / external infra — reuses the Node process memory. Suitable for the
// PM2 fork-mode single process; documented in the runbook if clustering later.
const store = new Map();   // key -> { value, expires }
const inflight = new Map(); // key -> Promise (de-dupe concurrent identical calls)

export const cacheKey = (section, params = {}) =>
  `${section}:${Object.entries(params).sort().map(([k, v]) => `${k}=${v}`).join("&")}`;

export function getCached(key) {
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expires && Date.now() > hit.expires) { store.delete(key); return { ...hit, stale: true, value: hit.value }; }
  return { value: hit.value, at: hit.at, stale: false };
}

export function setCached(key, value, ttlMs) {
  store.set(key, { value, at: new Date().toISOString(), expires: ttlMs ? Date.now() + ttlMs : 0 });
}

// Run `fn` with caching + dedupe. On failure, preserve and return the last
// successful (stale) value with a stale flag instead of throwing, when present.
export async function withCache(key, ttlMs, fn) {
  const cached = getCached(key);
  if (cached && !cached.stale) return { ...cached.value, cacheStatus: "hit", lastUpdated: cached.at };

  if (inflight.has(key)) return inflight.get(key);

  const p = (async () => {
    try {
      const fresh = await fn();
      setCached(key, fresh, ttlMs);
      return { ...fresh, cacheStatus: "miss", lastUpdated: new Date().toISOString() };
    } catch (err) {
      const prev = store.get(key);
      if (prev) {
        // Preserve last successful result with its real timestamp + stale flag.
        return { ...prev.value, cacheStatus: "stale", stale: true, lastUpdated: prev.at, error: err.message };
      }
      throw err;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

// Suggested TTLs (ms) — application-level, not Google-mandated.
export const TTL = {
  ga4Historical: 45 * 60 * 1000,
  ga4Realtime: 2 * 60 * 1000,
  searchConsole: 8 * 60 * 60 * 1000,
  sitemaps: 24 * 60 * 60 * 1000,
  urlInspection: 48 * 60 * 60 * 1000,
  pageSpeed: 0,          // manual / controlled only
  seoAudit: 0,           // manual / scheduled only
};
