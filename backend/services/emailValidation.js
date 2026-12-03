// Email address checks for public signups: syntax, disposable domains, and (optionally) MX records.
import dns from 'node:dns/promises';

// Common disposable / throwaway providers. Not exhaustive; it only needs to stop the obvious ones.
const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  'anonaddy.me',
  'burnermail.io',
  'byom.de',
  'discard.email',
  'dispostable.com',
  'dropmail.me',
  'emailondeck.com',
  'fakeinbox.com',
  'fakemail.net',
  'getairmail.com',
  'getnada.com',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxbear.com',
  'inboxkitten.com',
  'mail-temp.com',
  'mail.tm',
  'mailcatch.com',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailnesia.com',
  'mailpoof.com',
  'mintemail.com',
  'moakt.com',
  'mohmal.com',
  'mytemp.email',
  'nada.email',
  'sharklasers.com',
  'spam4.me',
  'spamgourmet.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.dev',
  'tempmail.net',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.de',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function emailDomain(email) {
  const at = email.lastIndexOf('@');
  return at === -1 ? '' : email.slice(at + 1);
}

export function isDisposableDomain(domain) {
  if (!domain) return false;
  const parts = domain.split('.');
  // Match the domain and any parent domain (e.g. x.mailinator.com).
  for (let i = 0; i < parts.length - 1; i++) {
    if (DISPOSABLE_DOMAINS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

/**
 * Synchronous checks. Returns { ok, email, reason } where reason is a short code:
 * 'invalid' | 'disposable'.
 */
export function checkEmailSyntax(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return { ok: false, email, reason: 'invalid' };
  const [local] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { ok: false, email, reason: 'invalid' };
  }
  if (isDisposableDomain(emailDomain(email))) return { ok: false, email, reason: 'disposable' };
  return { ok: true, email, reason: null };
}

/**
 * True when the domain has MX (or A) records. Fails open on timeouts or DNS errors other
 * than "no such domain", so a flaky resolver never blocks a real signup.
 */
export async function domainAcceptsMail(domain, { resolveMx = dns.resolveMx, timeoutMs = 3000 } = {}) {
  let timer;
  try {
    const records = await Promise.race([
      resolveMx(domain),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), timeoutMs);
      }),
    ]);
    return Array.isArray(records) && records.length > 0;
  } catch (err) {
    return !['ENOTFOUND', 'ENODATA'].includes(err?.code);
  } finally {
    clearTimeout(timer);
  }
}
