// Waitlist signups: validation, consent record, double opt-in, unsubscribe and suppression.
import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { Lead } from '../models/Lead.js';
import { Suppression } from '../models/Suppression.js';
import { checkEmailSyntax, domainAcceptsMail, emailDomain } from './emailValidation.js';
import { getStudioProfile, projectBaseUrl } from './factoryConfig.js';
import { CONSENT_VERSION, consentText } from './factorySiteService.js';
import { enqueueJob } from './jobQueueService.js';
import { parseAttribution, referrerHost } from './trafficService.js';
import { verifyTurnstile } from './turnstileService.js';

// Same response whether the address is new, pending, confirmed or suppressed (no account enumeration).
export const SIGNUP_ACCEPTED_MESSAGE = 'Almost done: check your inbox for a confirmation link.';
const RESEND_CONFIRM_AFTER_MS = 10 * 60 * 1000;
const MAX_CONFIRM_EMAILS = 3;

/**
 * Pure: validates the JSON body of POST /api/public/leads.
 * → { ok: true, email, attribution, referrer, isBotTrap } | { ok: false, status, error }
 */
export function parseLeadSubmission(body) {
  const input = body && typeof body === 'object' ? body : {};
  const isBotTrap = typeof input.website === 'string' && input.website.trim().length > 0;
  const syntax = checkEmailSyntax(input.email);
  if (!syntax.ok) {
    return {
      ok: false,
      status: 400,
      error:
        syntax.reason === 'disposable'
          ? 'Please use a permanent email address, not a disposable one.'
          : 'Enter a valid email address.',
      isBotTrap,
    };
  }
  if (input.consent !== true) {
    return { ok: false, status: 400, error: 'Tick the box to agree to receive emails.', isBotTrap };
  }
  return {
    ok: true,
    email: syntax.email,
    attribution: parseAttribution(typeof input.query === 'string' ? input.query.slice(0, 1000) : ''),
    referrer: typeof input.referrer === 'string' ? input.referrer.slice(0, 500) : '',
    turnstileToken: typeof input.turnstileToken === 'string' ? input.turnstileToken : '',
    isBotTrap,
  };
}

/** Pure: whether a pending lead should get another confirmation email now. */
export function shouldResendConfirmation(lead, now = Date.now()) {
  if (lead.status !== 'pending') return false;
  if ((lead.confirmEmailCount || 0) >= MAX_CONFIRM_EMAILS) return false;
  const last = lead.lastConfirmEmailAt ? new Date(lead.lastConfirmEmailAt).getTime() : 0;
  return now - last >= RESEND_CONFIRM_AFTER_MS;
}

function fail(status, error) {
  return { ok: false, status, error };
}

/**
 * Handles a signup for a live project. `context` carries request facts already derived by the route:
 * { ip, ipHash, isInternal, country }. Dependencies are injectable for tests.
 */
export async function submitLead(project, body, context, deps = {}) {
  const { verify = verifyTurnstile, acceptsMail = domainAcceptsMail, enqueue = enqueueJob } = deps;
  const parsed = parseLeadSubmission(body);
  // Honeypot: pretend success so bots learn nothing, store nothing.
  if (parsed.isBotTrap) return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };
  if (!parsed.ok) return fail(parsed.status, parsed.error);

  const bot = await verify(parsed.turnstileToken, context.ip);
  if (!bot.ok) return fail(400, 'The spam check did not pass. Please reload the page and try again.');
  if (!(await acceptsMail(emailDomain(parsed.email)))) {
    return fail(400, 'That email domain does not seem to accept mail. Please check for typos.');
  }

  const projectId = project._id;
  const globallySuppressed = await Suppression.exists({ email: parsed.email, projectId: null });
  if (globallySuppressed) return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };

  const now = new Date();
  const studio = getStudioProfile();
  const text = consentText(project.name, studio.name);
  let lead = await Lead.findOne({ projectId, email: parsed.email });

  if (lead && ['confirmed'].includes(lead.status)) return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };
  if (lead && ['bounced', 'complained'].includes(lead.status)) return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };

  if (lead && lead.status === 'unsubscribed') {
    // Submitting the form again is fresh, explicit consent: re-open double opt-in.
    await Suppression.deleteOne({ email: parsed.email, projectId });
    lead.status = 'pending';
    lead.unsubscribedAt = null;
    lead.doubleOptInAt = null;
    lead.confirmEmailCount = 0;
    lead.lastConfirmEmailAt = null;
  }

  if (!lead) {
    lead = new Lead({
      projectId,
      email: parsed.email,
      consent: {
        text,
        version: CONSENT_VERSION,
        givenAt: now,
        ipHash: context.ipHash || '',
        pageUrl: projectBaseUrl(project.slug),
      },
      attribution: parsed.attribution,
      referrerHost: referrerHost(parsed.referrer),
      country: context.country || '',
      isInternal: Boolean(context.isInternal),
    });
  } else {
    lead.consent = { ...lead.consent, text, version: CONSENT_VERSION, givenAt: now, ipHash: context.ipHash || '' };
  }
  lead.consentLog.push({ type: 'given', at: now, detail: CONSENT_VERSION });

  if (!lead.isNew && !shouldResendConfirmation(lead, now.getTime())) {
    await lead.save();
    return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };
  }

  try {
    await lead.save();
  } catch (err) {
    // Two concurrent submits for the same address: the other one wins; same answer either way.
    if (err?.code === 11000) return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };
    throw err;
  }

  await Event.create({
    projectId,
    type: 'signup',
    attribution: lead.attribution,
    referrerHost: lead.referrerHost,
    country: lead.country,
    ipHash: context.ipHash || '',
    isInternal: lead.isInternal,
  });
  await enqueue(
    'send-confirmation',
    { leadId: String(lead._id) },
    { uniqueKey: `confirm:${lead._id}:${lead.confirmEmailCount}` }
  );
  return { ok: true, message: SIGNUP_ACCEPTED_MESSAGE };
}

export async function confirmLead(leadId) {
  if (!mongoose.isValidObjectId(leadId)) return null;
  const lead = await Lead.findById(leadId);
  if (!lead) return null;
  if (lead.status === 'pending') {
    const now = new Date();
    lead.status = 'confirmed';
    lead.doubleOptInAt = now;
    lead.consentLog.push({ type: 'confirmed', at: now, detail: 'double opt-in link' });
    await lead.save();
    await Event.create({ projectId: lead.projectId, type: 'signup_confirmed', isInternal: lead.isInternal });
  }
  return lead;
}

export async function unsubscribeLead(leadId, { detail = 'unsubscribe link' } = {}) {
  if (!mongoose.isValidObjectId(leadId)) return null;
  const lead = await Lead.findById(leadId);
  if (!lead) return null;
  if (lead.status !== 'unsubscribed') {
    const now = new Date();
    lead.status = 'unsubscribed';
    lead.unsubscribedAt = now;
    lead.consentLog.push({ type: 'withdrawn', at: now, detail });
    await lead.save();
    await Suppression.updateOne(
      { email: lead.email, projectId: lead.projectId },
      { $setOnInsert: { reason: 'unsubscribe', createdAt: now } },
      { upsert: true }
    );
    await Event.create({ projectId: lead.projectId, type: 'unsubscribe', isInternal: lead.isInternal });
  }
  return lead;
}

/** Applies a hard bounce or complaint from the email provider: suppress everywhere. */
export async function suppressAddress(email, reason) {
  const now = new Date();
  await Suppression.updateOne(
    { email, projectId: null },
    { $setOnInsert: { reason, createdAt: now } },
    { upsert: true }
  );
  const status = reason === 'complaint' ? 'complained' : 'bounced';
  await Lead.updateMany(
    { email, status: { $in: ['pending', 'confirmed'] } },
    { $set: { status }, $push: { consentLog: { type: 'suppressed', at: now, detail: reason } } }
  );
}

export async function isSuppressed(email, projectId) {
  return Boolean(await Suppression.exists({ email, projectId: { $in: [null, projectId] } }));
}
