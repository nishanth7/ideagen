import { createAbortError, fetchJsonSafe, withTimeoutSignal } from './webFetchUtils.js';

/**
 * Reddit access for the free radar.
 *
 * Reddit blocks anonymous JSON requests (403), and the PullPush mirror is often
 * down or times out. So:
 *  1. When REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET are set, use the official API
 *     (app-only OAuth, read-only search; never posts, comments or votes).
 *  2. Otherwise use PullPush, behind a circuit breaker so a dead mirror is
 *     skipped for a while instead of costing a timeout on every request.
 *
 * Every function returns PullPush-shaped objects (title, selftext, body,
 * permalink, subreddit, created_utc, score, num_comments, id) so callers
 * don't care which backend answered.
 */

const PULLPUSH_TIMEOUT_MS = 7000;
const TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const OAUTH_BASE = 'https://oauth.reddit.com';

function getRedditCredentials() {
  const id = process.env.REDDIT_CLIENT_ID?.trim();
  const secret = process.env.REDDIT_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

function getRedditUserAgent() {
  return process.env.REDDIT_USER_AGENT?.trim() || 'server:painpoint-radar:1.0 (read-only market research)';
}

function getPullPushCooldownMs() {
  const raw = Number(process.env.PULLPUSH_COOLDOWN_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 15 * 60 * 1000;
}

export function redditOAuthConfigured() {
  return getRedditCredentials() !== null;
}

/**
 * Tiny circuit breaker: after a failure that looks like an outage, `isOpen()`
 * stays true for `cooldownMs` so callers can skip the service fast.
 */
export function createCircuitBreaker({ cooldownMs, now = () => Date.now() }) {
  let openUntil = 0;
  let lastReason = '';
  return {
    isOpen: () => now() < openUntil,
    reason: () => lastReason,
    trip(reason = 'unavailable') {
      openUntil = now() + (typeof cooldownMs === 'function' ? cooldownMs() : cooldownMs);
      lastReason = reason;
    },
    reset() {
      openUntil = 0;
      lastReason = '';
    },
  };
}

const pullPushBreaker = createCircuitBreaker({ cooldownMs: getPullPushCooldownMs });

/** Outage-like failures (timeouts, 5xx, network) trip the breaker; 4xx do not. */
export function isOutageError(err) {
  if (!err || err.name === 'AbortError') return false;
  if (err.name === 'TimeoutError') return true;
  const status = Number(err.status ?? err.statusCode);
  if (status >= 500 || status === 429) return true;
  const msg = String(err.message || '').toLowerCase();
  return msg.includes('fetch failed') || msg.includes('econn') || msg.includes('socket hang up');
}

async function pullPushGet(url, signal) {
  if (pullPushBreaker.isOpen()) {
    const error = new Error(`PullPush skipped (down: ${pullPushBreaker.reason()})`);
    error.name = 'SourceUnavailableError';
    throw error;
  }
  try {
    return await fetchJsonSafe(url, { signal, timeoutMs: PULLPUSH_TIMEOUT_MS, retries: 0 });
  } catch (err) {
    if (isOutageError(err)) pullPushBreaker.trip(err.message);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Official API (app-only OAuth)
// ---------------------------------------------------------------------------

let cachedToken = null; // { value, expiresAt }

async function getAccessToken(signal) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const creds = getRedditCredentials();
  if (!creds) throw new Error('Reddit API credentials are not configured.');

  const t = withTimeoutSignal(signal, 10_000);
  try {
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      signal: t.signal,
      headers: {
        Authorization: `Basic ${Buffer.from(`${creds.id}:${creds.secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': getRedditUserAgent(),
      },
      body: 'grant_type=client_credentials',
    });
    if (!response.ok) {
      const error = new Error(`Reddit auth failed: HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    if (!data?.access_token) throw new Error('Reddit auth returned no token.');
    cachedToken = {
      value: data.access_token,
      expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    };
    return cachedToken.value;
  } catch (err) {
    if (signal?.aborted) throw createAbortError();
    throw err;
  } finally {
    t.cleanup();
  }
}

async function oauthGet(path, signal) {
  const token = await getAccessToken(signal);
  try {
    return await fetchJsonSafe(`${OAUTH_BASE}${path}`, {
      signal,
      timeoutMs: 10_000,
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': getRedditUserAgent() },
    });
  } catch (err) {
    if (Number(err?.status) === 401) cachedToken = null;
    throw err;
  }
}

/** Reddit "t" filter covering the requested recency window. */
export function redditTimeFilter(afterEpochSeconds, now = Date.now()) {
  if (!afterEpochSeconds) return 'all';
  const days = (now / 1000 - afterEpochSeconds) / 86400;
  if (days <= 31) return 'month';
  if (days <= 366) return 'year';
  return 'all';
}

/** Flatten a Reddit Listing into PullPush-shaped post objects. */
export function listingToPosts(listing) {
  const children = Array.isArray(listing?.data?.children) ? listing.data.children : [];
  return children.filter((c) => c?.kind === 't3' && c.data).map((c) => c.data);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Search Reddit submissions, optionally inside one subreddit.
 * @returns {Promise<Array>} PullPush-shaped posts
 */
export async function searchRedditPosts({ query, subreddit = '', size = 25, afterEpoch = 0, signal }) {
  if (redditOAuthConfigured()) {
    const params = new URLSearchParams({
      q: query,
      sort: subreddit ? 'new' : 'relevance',
      t: redditTimeFilter(afterEpoch),
      limit: String(Math.min(100, size)),
      type: 'link',
      raw_json: '1',
    });
    if (subreddit) params.set('restrict_sr', '1');
    const path = subreddit ? `/r/${encodeURIComponent(subreddit)}/search` : '/search';
    const listing = await oauthGet(`${path}?${params}`, signal);
    return listingToPosts(listing).filter((p) => !afterEpoch || Number(p.created_utc) >= afterEpoch);
  }

  const params = new URLSearchParams({ q: query, size: String(size) });
  if (afterEpoch) params.set('after', String(afterEpoch));
  if (subreddit) params.set('subreddit', subreddit);
  const data = await pullPushGet(`https://api.pullpush.io/reddit/search/submission/?${params}`, signal);
  return Array.isArray(data?.data) ? data.data : [];
}

/**
 * Search Reddit comments. The official API has no comment search, so with
 * OAuth this returns [] (posts + thread drill-down cover it instead).
 */
export async function searchRedditComments({ query, size = 25, afterEpoch = 0, signal }) {
  if (redditOAuthConfigured()) return [];
  const params = new URLSearchParams({ q: query, size: String(size) });
  if (afterEpoch) params.set('after', String(afterEpoch));
  const data = await pullPushGet(`https://api.pullpush.io/reddit/search/comment/?${params}`, signal);
  return Array.isArray(data?.data) ? data.data : [];
}

/**
 * Top-level replies of one thread (for drill-down).
 * @returns {Promise<Array<{ body: string }>>}
 */
export async function fetchRedditThreadComments(postId, { size = 8, signal } = {}) {
  if (redditOAuthConfigured()) {
    const data = await oauthGet(
      `/comments/${encodeURIComponent(postId)}?limit=${size}&depth=1&sort=top&raw_json=1`,
      signal
    );
    const listing = Array.isArray(data) ? data[1] : null;
    const children = Array.isArray(listing?.data?.children) ? listing.data.children : [];
    return children.filter((c) => c?.kind === 't1' && c.data?.body).map((c) => ({ body: c.data.body }));
  }
  const data = await pullPushGet(
    `https://api.pullpush.io/reddit/search/comment/?link_id=${encodeURIComponent(postId)}&size=${size}`,
    signal
  );
  return Array.isArray(data?.data) ? data.data : [];
}

/** Label for source-status lines in the UI. */
export function redditSourceLabel() {
  return redditOAuthConfigured() ? 'Reddit (official API)' : 'Reddit (PullPush)';
}
