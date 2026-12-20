export function createAbortError(message = 'Scan stopped by user.') {
  const error = new Error(message);
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

export function createTimeoutError(label = 'Request', timeoutMs = 0) {
  const error = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`);
  error.name = 'TimeoutError';
  error.statusCode = 504;
  return error;
}

export function stripHtml(input) {
  return String(input || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&#x200B;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Returns a signal that aborts when the parent aborts OR when timeoutMs elapses,
 * plus a `didTimeout()` helper so callers can tell the two apart.
 */
export function withTimeoutSignal(parentSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;
  const onParentAbort = () => controller.abort();
  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

/**
 * True for transient failures worth retrying (rate limits, 5xx, network resets, timeouts).
 */
export function isRetryableError(err) {
  if (!err || err.name === 'AbortError') return false;
  const status = Number(err.status ?? err.statusCode ?? err.code);
  if (status === 408 || status === 429 || (status >= 500 && status <= 599 && status !== 501)) {
    return true;
  }
  if (err.name === 'TimeoutError') return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('socket hang up') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded')
  );
}

/**
 * Run `fn` with exponential backoff + jitter for transient errors.
 */
export async function withRetry(fn, { retries = 2, baseDelayMs = 800, signal, shouldRetry = isRetryableError } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (signal?.aborted) throw createAbortError();
      if (attempt >= retries || !shouldRetry(err)) throw err;
      const delay = baseDelayMs * 2 ** attempt + Math.floor(Math.random() * 250);
      attempt += 1;
      await sleep(delay, signal);
    }
  }
}

// ---------------------------------------------------------------------------
// Small in-memory TTL cache so repeated scans of the same niche don't hammer
// rate-limited free APIs (GitHub: 10 req/min anonymous, StackExchange: 300/day).
// ---------------------------------------------------------------------------
const FETCH_CACHE = new Map();
const FETCH_CACHE_MAX_ENTRIES = 500;

function getCacheTtlMs() {
  const raw = Number(process.env.FETCH_CACHE_TTL_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 3 * 60 * 60 * 1000;
}

function readCache(key) {
  const hit = FETCH_CACHE.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    FETCH_CACHE.delete(key);
    return undefined;
  }
  return hit.value;
}

function writeCache(key, value) {
  const ttl = getCacheTtlMs();
  if (ttl <= 0) return;
  if (FETCH_CACHE.size >= FETCH_CACHE_MAX_ENTRIES) {
    const oldestKey = FETCH_CACHE.keys().next().value;
    FETCH_CACHE.delete(oldestKey);
  }
  FETCH_CACHE.set(key, { value, expiresAt: Date.now() + ttl });
}

export function clearFetchCache() {
  FETCH_CACHE.clear();
}

function hostAuthHeaders(url) {
  try {
    const host = new URL(url).hostname;
    if (host === 'api.github.com' && process.env.GITHUB_TOKEN?.trim()) {
      return { Authorization: `Bearer ${process.env.GITHUB_TOKEN.trim()}` };
    }
  } catch {
    // ignore malformed URL; fetch will fail below
  }
  return {};
}

/**
 * Appends the optional StackExchange API key (raises the quota from 300 to 10,000 req/day).
 */
export function withStackExchangeKey(url) {
  const key = process.env.STACKEXCHANGE_KEY?.trim();
  return key ? `${url}&key=${encodeURIComponent(key)}` : url;
}

/**
 * GET a JSON URL with timeout, retry on 429/5xx, and TTL caching.
 */
export async function fetchJsonSafe(url, { signal, timeoutMs = 8500, headers = {}, retries = 1, cache = true } = {}) {
  if (cache) {
    const cached = readCache(url);
    if (cached !== undefined) return cached;
  }

  const data = await withRetry(
    async () => {
      const t = withTimeoutSignal(signal, timeoutMs);
      try {
        const response = await fetch(url, {
          signal: t.signal,
          headers: {
            'User-Agent': 'PainPointRadar/1.0 (personal market research app)',
            Accept: 'application/json',
            ...hostAuthHeaders(url),
            ...headers,
          },
        });
        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}`);
          error.status = response.status;
          throw error;
        }
        return await response.json();
      } catch (err) {
        if (signal?.aborted) throw createAbortError();
        if (t.didTimeout()) throw createTimeoutError(new URL(url).hostname, timeoutMs);
        throw err;
      } finally {
        t.cleanup();
      }
    },
    { retries, baseDelayMs: 700, signal }
  );

  if (cache) writeCache(url, data);
  return data;
}

/**
 * Lightweight existence check for a URL (used to verify competitor homepages).
 */
export async function urlLooksAlive(url, { signal, timeoutMs = 5000 } = {}) {
  if (!/^https?:\/\//i.test(String(url || ''))) return false;
  const cacheKey = `alive:${url}`;
  const cached = readCache(cacheKey);
  if (cached !== undefined) return cached;

  const t = withTimeoutSignal(signal, timeoutMs);
  let alive = false;
  try {
    let response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: t.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (PainPointRadar link check)' },
    });
    // Some sites reject HEAD; retry with GET before giving up.
    if (response.status === 405 || response.status === 403) {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: t.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (PainPointRadar link check)' },
      });
    }
    // 401/403 still prove the site exists (bot protection), 404/410/5xx do not.
    alive = response.ok || response.status === 401 || response.status === 403;
  } catch {
    alive = false;
  } finally {
    t.cleanup();
  }

  writeCache(cacheKey, alive);
  return alive;
}

export function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function inferPlatformFromUrl(url, fallbackQuery = '') {
  const lower = String(url || '').toLowerCase();
  const qLower = String(fallbackQuery || '').toLowerCase();

  if (lower.includes('reddit.com') || qLower.includes('reddit') || qLower.startsWith('r/')) {
    return 'Reddit';
  }
  if (lower.includes('news.ycombinator.com') || qLower.includes('hacker news')) {
    return 'Hacker News';
  }
  if (lower.includes('apps.apple.com') || qLower.includes('app store')) {
    return 'App Store';
  }
  if (lower.includes('wordpress.org') || qLower.includes('wordpress')) {
    return 'WordPress';
  }
  if (lower.includes('softwarerecs.stackexchange.com') || qLower.includes('softwarerecs')) {
    return 'SoftwareRecs SE';
  }
  if (lower.includes('webapps.stackexchange.com') || qLower.includes('webapps')) {
    return 'WebApps SE';
  }
  if (lower.includes('freelancing.stackexchange.com') || qLower.includes('freelancing')) {
    return 'Freelancing SE';
  }
  if (lower.includes('workplace.stackexchange.com') || qLower.includes('workplace')) {
    return 'Workplace SE';
  }
  if (lower.includes('stackoverflow.com') || lower.includes('stackexchange.com')) {
    return 'StackExchange';
  }
  if (lower.includes('github.com') || qLower.includes('github')) {
    return 'GitHub';
  }
  if (lower.includes('dev.to') || qLower.includes('dev.to')) {
    return 'Dev.to';
  }
  if (lower.includes('npmjs.com') || qLower.includes('npm')) {
    return 'npm Registry';
  }
  if (lower.includes('ycombinator.com/rfs') || qLower.includes('yc rfs')) return 'YC RFS';
  if (lower.includes('ycombinator.com/companies') || qLower.includes('yc startup')) return 'YC Startups';
  if (lower.includes('techcrunch.com') || qLower.includes('techcrunch')) return 'TechCrunch Venture';
  if (lower.includes('crunchbase.com') || qLower.includes('crunchbase')) return 'Crunchbase News';
  if (lower.includes('sec.gov') || qLower.includes('form d')) return 'SEC Form D';
  if (lower.includes('a16z.com') || lower.includes('nfx.com') || qLower.includes('vc thesis')) return 'VC Thesis';
  if (lower.includes('g2.com')) return 'G2 Reviews';
  if (lower.includes('capterra.com')) return 'Capterra';
  return 'Web Search';
}
