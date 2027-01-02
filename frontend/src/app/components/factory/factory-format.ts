// Shared formatting + status mapping for the factory screens (UI_STANDARDS §9).
import type { NicheScore } from '../../models/factory.model';

export type BadgeTone = '' | 'info' | 'success' | 'warn' | 'danger';

/** Single status → badge mapping used across every factory screen. */
const STATUS_TONES: Record<string, BadgeTone> = {
  // Gate 0 suggestions
  pursue: 'success',
  needs_evidence: 'warn',
  park: '',
  // Projects
  draft: '',
  scoring: '',
  parked: '',
  paused: '',
  pending_publish: 'warn',
  in_review: 'warn',
  awaiting_approval: 'warn',
  live: 'info',
  validating: 'info',
  build: 'success',
  graduated: 'success',
  winner: 'success',
  killed: 'danger',
  sunset: 'danger',
  failed: 'danger',
  // Approvals
  pending: 'warn',
  approved: 'success',
  rejected: 'danger',
  cancelled: '',
  // Leads
  confirmed: 'success',
  unsubscribed: '',
  bounced: 'danger',
  complained: 'danger',
  // Email health
  ok: 'success',
  alarm: 'warn',
  stopped: 'danger',
};

const STATUS_LABELS: Record<string, string> = {
  pending_publish: 'Awaiting approval',
  in_review: 'In review',
  awaiting_approval: 'Awaiting approval',
  live: 'Live (noindex)',
  ok: 'Healthy',
  pending: 'Pending',
};

export function statusTone(status: string | null | undefined): BadgeTone {
  return STATUS_TONES[status ?? ''] ?? '';
}

export function statusLabel(status: string | null | undefined): string {
  if (!status) return 'Unknown';
  if (STATUS_LABELS[status]) return STATUS_LABELS[status];
  const text = status.replace(/[_-]+/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const numberFormat = new Intl.NumberFormat('en');

export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : numberFormat.format(value);
}

/**
 * Fraction (0-1) → percentage. One decimal below 10%, whole numbers above; `precise` keeps two
 * decimals below 1% for tiny rates such as spam complaints.
 */
export function formatPercent(rate: number | null | undefined, precise = false): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—';
  const pct = rate * 100;
  const digits = precise && pct < 1 ? 2 : pct < 10 ? 1 : 0;
  return `${pct.toFixed(digits)}%`;
}

/** "3 days ago" style text; pair with the absolute date in a title attribute. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '—';
  const seconds = Math.round((then - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(seconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), 'day');
  if (abs < 86400 * 365) return rtf.format(Math.round(seconds / (86400 * 30)), 'month');
  return rtf.format(Math.round(seconds / (86400 * 365)), 'year');
}

export function absoluteTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : '';
}

/** "Needs evidence · 52/100", the short form of a Gate 0 score. */
export function nicheScoreLabel(score: NicheScore): string {
  const label = statusLabel(score.recommendation);
  return score.score === null ? label : `${label} · ${score.score}/100`;
}

/** Server errors arrive as `{ error: string }`. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const message = (err as { error?: { error?: unknown } })?.error?.error;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

/** Minimum unique visitors before conversion rates are treated as meaningful. */
export const MIN_VISITORS_FOR_SIGNAL = 200;
