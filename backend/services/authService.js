import crypto from 'node:crypto';

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getPasscode() {
  return (process.env.APP_PASSCODE || '').trim();
}

function getSigningSecret() {
  return (process.env.AUTH_SECRET || getPasscode() || 'painpoint-radar-local-secret').trim();
}

export function isAuthEnabled() {
  return getPasscode().length > 0;
}

export function verifyPasscode(candidate) {
  const expected = getPasscode();
  if (!expected) return true;
  if (typeof candidate !== 'string') return false;

  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createAuthToken() {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'owner',
      exp: Date.now() + TOKEN_TTL_MS,
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifyAuthToken(token) {
  if (!isAuthEnabled()) return true;
  if (typeof token !== 'string' || !token.includes('.')) return false;

  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    return Number(parsed.exp) > Date.now();
  } catch {
    return false;
  }
}

export function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function requirePasscodeAuth(req, res, next) {
  if (!isAuthEnabled()) {
    return next();
  }

  const token = extractBearerToken(req);
  if (!verifyAuthToken(token)) {
    return res.status(401).json({
      error: 'Authentication required. Unlock PainPoint Radar with your APP_PASSCODE.',
    });
  }

  return next();
}
