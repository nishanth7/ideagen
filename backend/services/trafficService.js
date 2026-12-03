// Cookie-less, privacy-preserving traffic helpers: daily-rotating IP hashes, UTM parsing,
// and internal-traffic detection (founder visits and friends must not pollute validation data).
import crypto from 'node:crypto';
import { getFactorySecret, getInternalIps } from './factoryConfig.js';

export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const INTERNAL_UTM_SOURCES = new Set(['friends', 'internal', 'test']);
const MAX_UTM_LENGTH = 100;

function utcDay(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Hash of the IP salted with a secret that changes every UTC day, so visits can be
 * de-duplicated within a day but never linked across days or reversed to the IP.
 */
export function hashIp(ip, { now = new Date(), secret = getFactorySecret() } = {}) {
  if (!ip) return '';
  const daySalt = crypto
    .createHmac('sha256', secret)
    .update(`ip-salt:${utcDay(now)}`)
    .digest();
  return crypto.createHmac('sha256', daySalt).update(String(ip)).digest('hex').slice(0, 32);
}

function cleanParam(value) {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._\-+ ]/g, '')
    .slice(0, MAX_UTM_LENGTH);
}

/** Extracts sanitized UTM params (+ `ref`) from a query object or a query string. */
export function parseAttribution(input) {
  let params;
  if (typeof input === 'string') {
    params = Object.fromEntries(new URLSearchParams(input.replace(/^\?/, '')));
  } else {
    params = input && typeof input === 'object' ? input : {};
  }
  const out = {};
  for (const key of UTM_KEYS) {
    const value = cleanParam(params[key]);
    if (value) out[key.replace('utm_', '')] = value;
  }
  const ref = cleanParam(params.ref);
  if (ref) out.ref = ref;
  return out;
}

/** Referrer host only (no path/query, which can carry personal data). */
export function referrerHost(referrer, ownHost = '') {
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return host && host !== ownHost ? host.slice(0, 120) : '';
  } catch {
    return '';
  }
}

/** True when the visit should be excluded from validation metrics. */
export function isInternalTraffic({ ip, attribution = {}, hasInternalCookie = false, internalIps = getInternalIps() }) {
  if (hasInternalCookie) return true;
  if (attribution.source && INTERNAL_UTM_SOURCES.has(attribution.source)) return true;
  return Boolean(ip) && internalIps.includes(ip);
}

const BOT_UA =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor|curl|wget|python-requests/i;

export function isLikelyBot(userAgent) {
  return !userAgent || BOT_UA.test(userAgent);
}

export function countryFromHeaders(headers = {}) {
  const value = String(headers['cf-ipcountry'] || '').toUpperCase();
  return /^[A-Z]{2}$/.test(value) && value !== 'XX' && value !== 'T1' ? value : '';
}
