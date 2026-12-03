// Cloudflare Turnstile server-side verification for public forms.
import { getTurnstileConfig } from './factoryConfig.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Returns { ok, reason }. Without a configured secret, verification is skipped only outside
 * production (local dev); in production a missing secret fails closed.
 */
export async function verifyTurnstile(token, ip, { fetchImpl = fetch, config = getTurnstileConfig() } = {}) {
  if (!config.secretKey) {
    return process.env.NODE_ENV === 'production'
      ? { ok: false, reason: 'not_configured' }
      : { ok: true, reason: 'skipped_dev' };
  }
  if (typeof token !== 'string' || !token || token.length > 2048) return { ok: false, reason: 'missing_token' };

  const body = new URLSearchParams({ secret: config.secretKey, response: token });
  if (ip) body.set('remoteip', ip);
  try {
    const res = await fetchImpl(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    return data?.success === true ? { ok: true, reason: null } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
