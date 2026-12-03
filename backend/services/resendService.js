// Resend email API (plain fetch, no SDK) and Svix-style webhook signature verification.
import crypto from 'node:crypto';
import { withRetry } from './webFetchUtils.js';

const RESEND_URL = 'https://api.resend.com/emails';
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

/**
 * Sends one email. `idempotencyKey` makes retries safe (Resend dedupes for 24h).
 * Returns { id }. Throws with err.status on API errors.
 */
export async function sendViaResend(message, { apiKey, idempotencyKey, fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error('RESEND_API_KEY is not configured.');
  return withRetry(async () => {
    const res = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(`Resend API error ${res.status}: ${data?.message || data?.name || 'unknown'}`);
      err.status = res.status;
      throw err;
    }
    return { id: data.id };
  });
}

function decodeSecret(secret) {
  const raw = String(secret || '');
  return Buffer.from(raw.startsWith('whsec_') ? raw.slice(6) : raw, 'base64');
}

/**
 * Verifies a Resend (Svix) webhook. `headers` must include svix-id, svix-timestamp, svix-signature;
 * `rawBody` is the exact request body string. Returns true only for a valid, fresh signature.
 */
export function verifyResendWebhook(rawBody, headers, secret, { nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  const id = headers['svix-id'];
  const timestamp = headers['svix-timestamp'];
  const signatures = headers['svix-signature'];
  if (!secret || !id || !timestamp || !signatures || typeof rawBody !== 'string') return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const expected = crypto
    .createHmac('sha256', decodeSecret(secret))
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64');
  const expectedBuf = Buffer.from(expected);
  return String(signatures)
    .split(' ')
    .some((entry) => {
      const [version, sig] = entry.split(',');
      if (version !== 'v1' || !sig) return false;
      const sigBuf = Buffer.from(sig);
      return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
    });
}

/**
 * Maps a Resend webhook event to the factory action, or null to ignore it.
 * Hard bounces and complaints suppress the address; soft bounces are only counted.
 */
export function classifyResendEvent(event) {
  const type = event?.type;
  const data = event?.data || {};
  const to = Array.isArray(data.to) ? data.to : data.to ? [data.to] : [];
  const recipients = to.map((addr) => String(addr).trim().toLowerCase()).filter(Boolean);
  if (type === 'email.bounced') {
    const transient = /transient|soft/i.test(String(data.bounce?.type || ''));
    return { kind: transient ? 'soft_bounce' : 'hard_bounce', recipients, emailId: data.email_id || '' };
  }
  if (type === 'email.complained') return { kind: 'complaint', recipients, emailId: data.email_id || '' };
  if (type === 'email.delivered') return { kind: 'delivered', recipients, emailId: data.email_id || '' };
  return null;
}
