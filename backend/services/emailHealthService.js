// Sending-domain health: daily counters, warm-up cap, pause switch and the send gate used by the worker.
import { EmailHealth } from '../models/EmailHealth.js';
import { FactorySetting } from '../models/FactorySetting.js';
import { getEmailConfig } from './factoryConfig.js';
import { canSend, dailyCap, daysBetween, evaluateHealth, utcDayString } from './deliverabilityService.js';

const KEYS = { paused: 'email.paused', warmupStart: 'email.warmupStart', health: 'email.health' };
const HEALTH_WINDOW_DAYS = 7;

async function getSetting(key, fallback = null) {
  const doc = await FactorySetting.findOne({ key }).lean();
  return doc ? doc.value : fallback;
}

async function setSetting(key, value) {
  await FactorySetting.updateOne({ key }, { $set: { value } }, { upsert: true });
}

export async function incrementEmailCounter(field, by = 1, day = utcDayString()) {
  await EmailHealth.updateOne({ day }, { $inc: { [field]: by } }, { upsert: true });
}

async function warmupStartDay(today) {
  const configured = getEmailConfig().warmupStart;
  if (/^\d{4}-\d{2}-\d{2}$/.test(configured)) return configured;
  const stored = await getSetting(KEYS.warmupStart);
  if (stored) return stored;
  await setSetting(KEYS.warmupStart, today);
  return today;
}

function windowStartDay(today, days) {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return utcDayString(d);
}

/** Full status for the admin email-health page and the worker's send gate. */
export async function getEmailStatus(now = new Date()) {
  const today = utcDayString(now);
  const [paused, startDay, history] = await Promise.all([
    getSetting(KEYS.paused, false),
    warmupStartDay(today),
    EmailHealth.find({ day: { $gte: windowStartDay(today, 30) } })
      .sort({ day: 1 })
      .lean(),
  ]);
  const windowStart = windowStartDay(today, HEALTH_WINDOW_DAYS);
  const totals = history
    .filter((d) => d.day >= windowStart)
    .reduce(
      (acc, d) => ({
        sent: acc.sent + (d.sent || 0),
        bounces: acc.bounces + (d.bounces || 0),
        complaints: acc.complaints + (d.complaints || 0),
      }),
      { sent: 0, bounces: 0, complaints: 0 }
    );
  const health = evaluateHealth(totals);
  const todayDoc = history.find((d) => d.day === today);
  const warmupDay = daysBetween(startDay, today);
  const cap = dailyCap(warmupDay, getEmailConfig().maxDailyAfterWarmup);
  const sentToday = todayDoc?.sent || 0;
  return {
    today,
    paused: Boolean(paused),
    warmup: { startDay, day: warmupDay + 1, cap, sentToday },
    window: { days: HEALTH_WINDOW_DAYS, ...totals },
    health,
    gate: canSend({ healthState: health.state, sentToday, cap, manualPause: Boolean(paused) }),
    configured: Boolean(getEmailConfig().resendApiKey),
    history,
  };
}

export async function setEmailPaused(paused) {
  await setSetting(KEYS.paused, Boolean(paused));
}

/** Recurring job: persist the health state and log transitions so they are visible and alertable. */
export async function runHealthCheck({ log = console } = {}) {
  const status = await getEmailStatus();
  const previous = await getSetting(KEYS.health, { state: 'ok' });
  if (previous?.state !== status.health.state) {
    const line = `[Email] Health changed ${previous?.state || 'ok'} → ${status.health.state}: ${status.health.reasons.join(' ')}`;
    if (status.health.state === 'ok') log.log(line);
    else log.error(line);
  }
  await setSetting(KEYS.health, { state: status.health.state, reasons: status.health.reasons, at: new Date() });
  return status;
}
