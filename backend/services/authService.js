import crypto from 'node:crypto';

const API_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Stream tokens travel in a URL query string (EventSource cannot send headers),
// so they are short-lived and only accepted on GET .../stream endpoints.
const STREAM_TOKEN_TTL_MS = 10 * 60 * 1000;

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();

let ephemeralSecret = null;
let warnedEphemeral = false;

function getPasscode() {
  return (process.env.APP_PASSCODE || '').trim();
}

/**
 * The signing secret must be independent of the passcode. Without AUTH_SECRET we
 * use a random per-process secret (sessions reset on restart) and warn once.
 */
function getSigningSecret() {
  const configured = (process.env.AUTH_SECRET || '').trim();
  if (configured) return configured;
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  if (!warnedEphemeral && isAuthEnabled()) {
    warnedEphemeral = true;
    console.warn(
      '[auth] AUTH_SECRET is not set: using a random secret, so logins reset whenever the server restarts. ' +
        'Set AUTH_SECRET in backend/.env (e.g. output of: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))").'
    );
  }
  return ephemeralSecret;
}

export function isAuthEnabled() {
  return getPasscode().length > 0;
}

export function verifyPasscode(candidate) {
  const expected = getPasscode();
  if (!expected) return true;
  if (typeof candidate !== 'string') return false;

  // Compare fixed-length digests so neither length nor content leaks via timing.
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
}

export function createAuthToken({ scope = 'api', ttlMs } = {}) {
  const ttl = ttlMs ?? (scope === 'stream' ? STREAM_TOKEN_TTL_MS : API_TOKEN_TTL_MS);
  const payload = Buffer.from(
    JSON.stringify({ sub: 'owner', scope, exp: Date.now() + ttl })
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/**
 * @param {string} token
 * @param {{ scope?: 'api' | 'stream' }} [options]
 */
export function verifyAuthToken(token, { scope = 'api' } = {}) {
  if (!isAuthEnabled()) return true;
  if (typeof token !== 'string' || !token.includes('.')) return false;

  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) return false;

  const a = Buffer.from(sigB64);
  const b = Buffer.from(sign(payloadB64));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    // Tokens issued before scopes existed are API tokens.
    const tokenScope = parsed.scope || 'api';
    return Number(parsed.exp) > Date.now() && tokenScope === scope;
  } catch {
    return false;
  }
}

export function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function isStreamRequest(req) {
  return req.method === 'GET' && /\/stream\/?$/.test(req.path);
}

export function requirePasscodeAuth(req, res, next) {
  if (!isAuthEnabled()) {
    return next();
  }

  if (verifyAuthToken(extractBearerToken(req), { scope: 'api' })) {
    return next();
  }

  const queryToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
  if (queryToken && isStreamRequest(req) && verifyAuthToken(queryToken, { scope: 'stream' })) {
    return next();
  }

  return res.status(401).json({
    error: 'Authentication required. Unlock PainPoint Radar with your APP_PASSCODE.',
  });
}

// ---------------------------------------------------------------------------
// Login brute-force protection (in-memory, per client IP)
// ---------------------------------------------------------------------------

function pruneLoginFailures(now) {
  for (const [key, entry] of loginFailures) {
    if (now - entry.firstAt > LOGIN_WINDOW_MS) loginFailures.delete(key);
  }
}

/** @returns {number} seconds until retry is allowed, or 0 if allowed now */
export function loginRetryAfterSeconds(clientKey, now = Date.now()) {
  pruneLoginFailures(now);
  const entry = loginFailures.get(clientKey);
  if (!entry || entry.count < LOGIN_MAX_FAILURES) return 0;
  return Math.max(1, Math.ceil((entry.firstAt + LOGIN_WINDOW_MS - now) / 1000));
}

export function recordLoginFailure(clientKey, now = Date.now()) {
  const entry = loginFailures.get(clientKey);
  if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(clientKey, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(clientKey) {
  loginFailures.delete(clientKey);
}
