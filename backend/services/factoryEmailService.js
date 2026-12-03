// Composes and sends factory emails (confirmation for now) through the send gate.
import { Lead } from '../models/Lead.js';
import { Project } from '../models/Project.js';
import { getEmailConfig, getStudioProfile, projectBaseUrl } from './factoryConfig.js';
import { escapeHtml } from './factorySiteService.js';
import { signFactoryToken } from './factoryTokenService.js';
import { nextUtcDayStart } from './deliverabilityService.js';
import { getEmailStatus, incrementEmailCounter } from './emailHealthService.js';
import { DeferJobError } from './jobQueueService.js';
import { isSuppressed } from './leadService.js';
import { sendViaResend } from './resendService.js';

/** Display names must not be able to inject header syntax. */
export function safeDisplayName(name) {
  return (
    String(name || '')
      .replace(/["<>\r\n\\,;]/g, '')
      .trim()
      .slice(0, 60) || 'Updates'
  );
}

/** Pure: the Resend message for a double opt-in confirmation. */
export function buildConfirmationEmail({
  projectName,
  to,
  confirmUrl,
  unsubscribeUrl,
  fromAddress,
  replyTo,
  postalAddress,
  studioName,
}) {
  const name = escapeHtml(projectName);
  const footerText = [`You are receiving this because this address was entered on the ${projectName} waitlist page.`]
    .concat(postalAddress ? [`${studioName}, ${postalAddress}`] : [studioName])
    .join('\n');
  const text = `Confirm your spot on the ${projectName} waitlist:
${confirmUrl}

If you did not sign up, ignore this email and you will not hear from us again.

Unsubscribe: ${unsubscribeUrl}
${footerText}`;
  const html = `<!doctype html><html lang="en"><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#111827;max-width:560px;margin:0 auto;padding:24px">
<p>Thanks for your interest in <strong>${name}</strong>.</p>
<p>Please confirm your email address so we can send you progress updates and early access:</p>
<p><a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Confirm my email</a></p>
<p style="color:#4b5563;font-size:14px">If you did not sign up, ignore this email and you will not hear from us again.</p>
<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0">
<p style="color:#6b7280;font-size:12px">${escapeHtml(footerText).replace(/\n/g, '<br>')}<br><a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280">Unsubscribe</a></p>
</body></html>`;
  return {
    from: `${safeDisplayName(projectName)} <${fromAddress}>`,
    to: [to],
    subject: `Confirm your spot on the ${projectName} waitlist`,
    text,
    html,
    ...(replyTo ? { reply_to: replyTo } : {}),
    headers: {
      // RFC 8058 one-click unsubscribe (required by Gmail/Yahoo for bulk senders).
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    tags: [{ name: 'kind', value: 'confirmation' }],
  };
}

/** Throws DeferJobError when the send gate is closed; returns the gate status otherwise. */
async function passSendGate() {
  const status = await getEmailStatus();
  if (status.gate.allowed) return status;
  await incrementEmailCounter('deferred');
  const now = new Date();
  const runAt =
    status.gate.reason === 'daily_cap'
      ? nextUtcDayStart(now, Math.floor(Math.random() * 30 * 60 * 1000))
      : new Date(now.getTime() + 60 * 60 * 1000);
  throw new DeferJobError(runAt, status.gate.reason);
}

/** Job handler: send-confirmation { leadId }. Idempotent: skips leads that no longer need it. */
export async function sendConfirmationJob(job, { send = sendViaResend, log = console } = {}) {
  const lead = await Lead.findById(job.data?.leadId);
  if (!lead || lead.status !== 'pending') return;
  const project = await Project.findById(lead.projectId).lean();
  if (!project || project.status !== 'live') return;
  if (await isSuppressed(lead.email, lead.projectId)) return;

  const config = getEmailConfig();
  const studio = getStudioProfile();
  const base = projectBaseUrl(project.slug);
  const confirmUrl = `${base}/confirm?token=${encodeURIComponent(signFactoryToken('confirm', String(lead._id)))}`;
  const unsubscribeUrl = `${base}/unsubscribe?token=${encodeURIComponent(signFactoryToken('unsubscribe', String(lead._id)))}`;

  if (!config.resendApiKey) {
    if (process.env.NODE_ENV === 'production') throw new Error('RESEND_API_KEY is not configured.');
    // Local development: no email provider; print the link (contains no personal data).
    log.log(`[Email] Dev mode, not sent. Confirm link for lead ${lead._id}: ${confirmUrl}`);
  } else {
    await passSendGate();
    const message = buildConfirmationEmail({
      projectName: project.name,
      to: lead.email,
      confirmUrl,
      unsubscribeUrl,
      fromAddress: config.fromAddress,
      replyTo: config.replyTo,
      postalAddress: config.postalAddress,
      studioName: studio.name,
    });
    try {
      await send(message, { apiKey: config.resendApiKey, idempotencyKey: `confirm-${job._id}` });
    } catch (err) {
      await incrementEmailCounter('failed');
      throw err;
    }
    await incrementEmailCounter('sent');
  }

  lead.confirmEmailCount = (lead.confirmEmailCount || 0) + 1;
  lead.lastConfirmEmailAt = new Date();
  await lead.save();
}
