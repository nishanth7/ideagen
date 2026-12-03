// Signed, purpose-bound tokens for public factory links (confirm, unsubscribe, internal-traffic cookie).
// Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256). No personal data inside the payload.
import crypto from 'node:crypto';
import { getFactorySecret } from './factoryConfig.js';

export const TOKEN_PURPOSES = ['confirm', 'unsubscribe', 'internal'];
const DEFAULT_TTL_MS = {
  confirm: 7 * 24 * 60 * 60 * 1000,
  unsubscribe: 400 * 24 * 60 * 60 * 1000,
  internal: 365 * 24 * 60 * 60 * 1000,
};

function hmac(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

export function signFactoryToken(purpose, subject, { ttlMs, now = Date.now(), secret = getFactorySecret() } = {}) {
  if (!TOKEN_PURPOSES.includes(purpose)) throw new Error(`Unknown token purpose: ${purpose}`);
  const payload = { p: purpose, s: String(subject), e: now + (ttlMs ?? DEFAULT_TTL_MS[purpose]) };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(`${purpose}.${body}`, secret)}`;
}

/** Returns the subject string when the token is valid for this purpose and unexpired, else null. */
export function verifyFactoryToken(token, purpose, { now = Date.now(), secret = getFactorySecret() } = {}) {
  if (typeof token !== 'string' || token.length > 600 || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = hmac(`${purpose}.${body}`, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.p !== purpose || typeof payload.s !== 'string' || !(payload.e > now)) return null;
    return payload.s;
  } catch {
    return null;
  }
}
