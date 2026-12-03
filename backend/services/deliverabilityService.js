// Sending-reputation guardrails for the studio mail domain: warm-up caps and complaint/bounce alarms.
// Pure functions; the worker feeds them counters from EmailHealth.

// Daily caps for the first week of a new sending domain (≤150 on day 1 → ≤2,000 on day 7).
export const WARMUP_SCHEDULE = [150, 300, 500, 800, 1200, 1600, 2000];

export const THRESHOLDS = {
  complaintAlarm: 0.001, // 0.1% → alarm, founder notified
  complaintStop: 0.003, // 0.3% → hard stop (Gmail/Yahoo bulk-sender limit)
  bounceAlarm: 0.02,
  bounceStop: 0.05,
  minVolumeForRates: 100, // below this, rates are noise; use absolute counts instead
};

export function utcDayString(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** Whole UTC days between two YYYY-MM-DD strings (b - a). */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** Daily send cap given how many days the domain has been warming up (0 = first day). */
export function dailyCap(dayIndex, maxAfterWarmup = 2000) {
  if (!Number.isFinite(dayIndex) || dayIndex < 0) return WARMUP_SCHEDULE[0];
  if (dayIndex < WARMUP_SCHEDULE.length) return Math.min(WARMUP_SCHEDULE[dayIndex], maxAfterWarmup);
  return maxAfterWarmup;
}

/**
 * Health over a trailing window (the worker uses 7 days). Returns state 'ok' | 'alarm' | 'stopped'
 * plus rates and human-readable reasons for the admin email-health page.
 */
export function evaluateHealth({ sent = 0, bounces = 0, complaints = 0 }, thresholds = THRESHOLDS) {
  const complaintRate = sent > 0 ? complaints / sent : 0;
  const bounceRate = sent > 0 ? bounces / sent : 0;
  const reasons = [];
  let state = 'ok';
  const raise = (level, reason) => {
    reasons.push(reason);
    if (level === 'stopped' || state === 'ok') state = level;
  };

  if (sent >= thresholds.minVolumeForRates) {
    if (complaintRate >= thresholds.complaintStop) raise('stopped', 'Spam complaint rate is at or above 0.3%.');
    else if (complaintRate >= thresholds.complaintAlarm) raise('alarm', 'Spam complaint rate is at or above 0.1%.');
    if (bounceRate >= thresholds.bounceStop) raise('stopped', 'Bounce rate is at or above 5%.');
    else if (bounceRate >= thresholds.bounceAlarm) raise('alarm', 'Bounce rate is at or above 2%.');
  } else {
    if (complaints >= 3) raise('stopped', `${complaints} spam complaints on low volume.`);
    else if (complaints >= 1) raise('alarm', `${complaints} spam complaint(s) on low volume.`);
    if (bounces >= 10) raise('stopped', `${bounces} bounces on low volume.`);
    else if (bounces >= 5) raise('alarm', `${bounces} bounces on low volume.`);
  }
  return { state, complaintRate, bounceRate, reasons };
}

/** Decides whether one more email may go out now. */
export function canSend({ healthState, sentToday, cap, manualPause = false }) {
  if (manualPause) return { allowed: false, reason: 'paused' };
  if (healthState === 'stopped') return { allowed: false, reason: 'health_stop' };
  if (sentToday >= cap) return { allowed: false, reason: 'daily_cap' };
  return { allowed: true, reason: null };
}

/** Start of the next UTC day plus a small jitter, for deferring capped sends. */
export function nextUtcDayStart(now = new Date(), jitterMs = 0) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return new Date(next.getTime() + jitterMs);
}
