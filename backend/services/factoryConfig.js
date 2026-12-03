// Configuration for the micro-SaaS factory (public pages, worker, email).
// Every value comes from process.env with a safe default; documented in .env.example.
import crypto from 'node:crypto';

let ephemeralSecret = null;

function str(name, fallback = '') {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/** Studio apex domain, e.g. "nanolinks.app". Empty means the factory is disabled. */
export function getFactoryDomain() {
  return str('FACTORY_DOMAIN').toLowerCase();
}

export function isFactoryEnabled() {
  return getFactoryDomain().length > 0;
}

export function getPublicPort() {
  return int('FACTORY_PUBLIC_PORT', 5100);
}

/** Base URL for a project page; dev uses http://<slug>.localhost:<port>. */
export function projectBaseUrl(slug) {
  const override = str('FACTORY_PUBLIC_BASE_URL');
  if (override) return override.replace('{slug}', slug).replace(/\/+$/, '');
  return `https://${slug}.${getFactoryDomain()}`;
}

export function studioBaseUrl() {
  const override = str('FACTORY_STUDIO_BASE_URL');
  return override ? override.replace(/\/+$/, '') : `https://${getFactoryDomain()}`;
}

/**
 * Secret for signing confirm/unsubscribe/internal tokens and the daily IP-hash salt.
 * Falls back to AUTH_SECRET, then to a random per-process value (tokens then die on restart).
 */
export function getFactorySecret() {
  const configured = str('FACTORY_SECRET') || str('AUTH_SECRET');
  if (configured) return configured;
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[Factory] FACTORY_SECRET is not set: confirmation and unsubscribe links break on restart.');
  }
  return ephemeralSecret;
}

export function getEmailConfig() {
  const domain = getFactoryDomain();
  return {
    resendApiKey: str('RESEND_API_KEY'),
    webhookSecret: str('RESEND_WEBHOOK_SECRET'),
    fromAddress: str('FACTORY_FROM_EMAIL', domain ? `hello@mail.${domain}` : ''),
    replyTo: str('FACTORY_REPLY_TO'),
    postalAddress: str('FACTORY_POSTAL_ADDRESS'),
    // Day the sending domain started warming up (YYYY-MM-DD); defaults to the first send.
    warmupStart: str('FACTORY_WARMUP_START'),
    maxDailyAfterWarmup: int('FACTORY_MAX_DAILY_EMAILS', 2000),
  };
}

export function getTurnstileConfig() {
  return { siteKey: str('TURNSTILE_SITE_KEY'), secretKey: str('TURNSTILE_SECRET_KEY') };
}

/** Raw client IPs (founder, office) whose traffic is flagged internal. Compared in memory, never stored. */
export function getInternalIps() {
  return str('FACTORY_INTERNAL_IPS')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
}

/** Studio "about" text shown on the apex domain (a real founder page, not a placeholder). */
export function getStudioProfile() {
  return {
    name: str('FACTORY_STUDIO_NAME', 'nanolinks'),
    founder: str('FACTORY_FOUNDER_NAME'),
    about: str(
      'FACTORY_STUDIO_ABOUT',
      'A one-person studio testing small, focused software tools with real users before building them.'
    ),
    contactEmail: str('FACTORY_CONTACT_EMAIL'),
  };
}
