// Small in-memory fixed-window rate limiter for public endpoints (single factory-public process).
// Keys are kept in memory only; nothing is persisted.

export function createRateLimiter({ windowMs, max, maxKeys = 20000 }) {
  const hits = new Map();

  function prune(now) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }

  /** Records a hit; returns { allowed, retryAfterSeconds }. */
  function hit(key, now = Date.now()) {
    if (hits.size >= maxKeys) prune(now);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return { hit, size: () => hits.size, reset: () => hits.clear() };
}
