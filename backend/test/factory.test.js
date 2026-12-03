import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { projectUpdateForDecision } from '../services/approvalService.js';
import {
  canSend,
  dailyCap,
  daysBetween,
  evaluateHealth,
  nextUtcDayStart,
  WARMUP_SCHEDULE,
} from '../services/deliverabilityService.js';
import { checkEmailSyntax, domainAcceptsMail, isDisposableDomain } from '../services/emailValidation.js';
import { buildConfirmationEmail, safeDisplayName } from '../services/factoryEmailService.js';
import { computeFunnel } from '../services/factoryMetricsService.js';
import {
  escapeHtml,
  renderProjectPage,
  resolveHost,
  robotsDirective,
  securityHeaders,
  slugify,
  validateSlug,
} from '../services/factorySiteService.js';
import { signFactoryToken, verifyFactoryToken } from '../services/factoryTokenService.js';
import { computeBackoffMs, decideFailure } from '../services/jobQueueService.js';
import { parseLeadSubmission, shouldResendConfirmation } from '../services/leadService.js';
import { createRateLimiter } from '../services/rateLimiter.js';
import { classifyResendEvent, verifyResendWebhook } from '../services/resendService.js';
import { hashIp, isInternalTraffic, parseAttribution, referrerHost } from '../services/trafficService.js';

const SECRET = 'test-secret';
const studio = { name: 'nanolinks', about: 'A studio.', founder: '', contactEmail: 'hi@example.com' };

describe('factory tokens', () => {
  it('round-trips a token for its purpose only', () => {
    const token = signFactoryToken('confirm', 'lead123', { secret: SECRET });
    assert.equal(verifyFactoryToken(token, 'confirm', { secret: SECRET }), 'lead123');
    assert.equal(verifyFactoryToken(token, 'unsubscribe', { secret: SECRET }), null);
    assert.equal(verifyFactoryToken(token, 'confirm', { secret: 'other' }), null);
  });

  it('rejects expired, tampered and malformed tokens', () => {
    const token = signFactoryToken('confirm', 'x', { secret: SECRET, ttlMs: 1000, now: 0 });
    assert.equal(verifyFactoryToken(token, 'confirm', { secret: SECRET, now: 5000 }), null);
    const valid = signFactoryToken('confirm', 'x', { secret: SECRET });
    const [body, sig] = valid.split('.');
    const forged = Buffer.from(JSON.stringify({ p: 'confirm', s: 'y', e: Date.now() + 1e6 })).toString('base64url');
    assert.equal(verifyFactoryToken(`${forged}.${sig}`, 'confirm', { secret: SECRET }), null);
    assert.equal(verifyFactoryToken(`${body}`, 'confirm', { secret: SECRET }), null);
    assert.equal(verifyFactoryToken(undefined, 'confirm', { secret: SECRET }), null);
  });
});

describe('traffic', () => {
  it('hashes IPs with a salt that rotates daily', () => {
    const day1 = new Date('2026-12-01T10:00:00Z');
    const sameDay = new Date('2026-12-01T23:00:00Z');
    const day2 = new Date('2026-12-02T01:00:00Z');
    const a = hashIp('1.2.3.4', { now: day1, secret: SECRET });
    assert.equal(a, hashIp('1.2.3.4', { now: sameDay, secret: SECRET }));
    assert.notEqual(a, hashIp('1.2.3.4', { now: day2, secret: SECRET }));
    assert.ok(!a.includes('1.2.3.4'));
    assert.equal(hashIp('', { secret: SECRET }), '');
  });

  it('parses and sanitizes attribution', () => {
    assert.deepEqual(parseAttribution('?utm_source=Reddit&utm_medium=post&utm_campaign=<script>&ref=hn&x=1'), {
      source: 'reddit',
      medium: 'post',
      campaign: 'script',
      ref: 'hn',
    });
    assert.deepEqual(parseAttribution({ utm_source: ['a', 'b'] }), {});
    assert.equal(parseAttribution(`utm_source=${'a'.repeat(500)}`).source.length, 100);
  });

  it('keeps only the referrer host', () => {
    assert.equal(referrerHost('https://www.reddit.com/r/saas/comments/abc?u=me'), 'www.reddit.com');
    assert.equal(referrerHost('https://idea.nanolinks.app/x', 'idea.nanolinks.app'), '');
    assert.equal(referrerHost('not a url'), '');
  });

  it('flags internal traffic', () => {
    assert.equal(isInternalTraffic({ ip: '9.9.9.9', hasInternalCookie: true, internalIps: [] }), true);
    assert.equal(isInternalTraffic({ ip: '9.9.9.9', attribution: { source: 'friends' }, internalIps: [] }), true);
    assert.equal(isInternalTraffic({ ip: '9.9.9.9', internalIps: ['9.9.9.9'] }), true);
    assert.equal(isInternalTraffic({ ip: '1.1.1.1', attribution: { source: 'reddit' }, internalIps: [] }), false);
  });
});

describe('email validation', () => {
  it('accepts normal addresses and normalizes case', () => {
    assert.deepEqual(checkEmailSyntax('  Jane.Doe+saas@Example.co.uk '), {
      ok: true,
      email: 'jane.doe+saas@example.co.uk',
      reason: null,
    });
  });

  it('rejects invalid and disposable addresses', () => {
    for (const bad of ['', 'no-at', 'a@b', 'a..b@example.com', '.a@example.com', 'a@-x.com', 42]) {
      assert.equal(checkEmailSyntax(bad).reason, 'invalid', String(bad));
    }
    assert.equal(checkEmailSyntax('x@mailinator.com').reason, 'disposable');
    assert.equal(isDisposableDomain('inbox.yopmail.com'), true);
    assert.equal(isDisposableDomain('gmail.com'), false);
  });

  it('checks MX records and fails open on resolver errors', async () => {
    assert.equal(await domainAcceptsMail('x.com', { resolveMx: async () => [{ exchange: 'mx' }] }), true);
    const notFound = async () => {
      throw Object.assign(new Error('nf'), { code: 'ENOTFOUND' });
    };
    assert.equal(await domainAcceptsMail('x.invalid', { resolveMx: notFound }), false);
    const servfail = async () => {
      throw Object.assign(new Error('sf'), { code: 'ESERVFAIL' });
    };
    assert.equal(await domainAcceptsMail('x.com', { resolveMx: servfail }), true);
    const hang = () => new Promise(() => {});
    assert.equal(await domainAcceptsMail('x.com', { resolveMx: hang, timeoutMs: 20 }), true);
  });
});

describe('lead submissions', () => {
  it('validates email and explicit consent', () => {
    assert.equal(parseLeadSubmission({ email: 'a@example.com', consent: 'yes' }).ok, false);
    assert.equal(parseLeadSubmission({ email: 'bad', consent: true }).error, 'Enter a valid email address.');
    assert.match(parseLeadSubmission({ email: 'a@yopmail.com', consent: true }).error, /permanent/);
    const ok = parseLeadSubmission({ email: 'A@Example.com', consent: true, query: '?utm_source=hn', referrer: 'x' });
    assert.equal(ok.ok, true);
    assert.equal(ok.email, 'a@example.com');
    assert.deepEqual(ok.attribution, { source: 'hn' });
  });

  it('detects the honeypot even when the rest is valid', () => {
    assert.equal(parseLeadSubmission({ email: 'a@example.com', consent: true, website: 'spam.com' }).isBotTrap, true);
    assert.equal(parseLeadSubmission({ email: 'a@example.com', consent: true, website: '  ' }).isBotTrap, false);
  });

  it('limits confirmation re-sends', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    const lead = { status: 'pending', confirmEmailCount: 1, lastConfirmEmailAt: new Date(now - 5 * 60 * 1000) };
    assert.equal(shouldResendConfirmation(lead, now), false);
    assert.equal(shouldResendConfirmation({ ...lead, lastConfirmEmailAt: new Date(now - 11 * 60 * 1000) }, now), true);
    assert.equal(shouldResendConfirmation({ ...lead, confirmEmailCount: 3, lastConfirmEmailAt: null }, now), false);
    assert.equal(shouldResendConfirmation({ ...lead, status: 'confirmed', lastConfirmEmailAt: null }, now), false);
  });
});

describe('deliverability', () => {
  it('ramps the daily cap over the first week', () => {
    assert.equal(dailyCap(0), 150);
    assert.equal(dailyCap(6), 2000);
    assert.equal(dailyCap(30, 5000), 5000);
    assert.equal(dailyCap(2, 400), 400);
    assert.equal(dailyCap(-1), WARMUP_SCHEDULE[0]);
    assert.equal(daysBetween('2026-12-01', '2026-12-08'), 7);
  });

  it('raises alarms and stops on complaint and bounce rates', () => {
    assert.equal(evaluateHealth({ sent: 1000, complaints: 0, bounces: 5 }).state, 'ok');
    assert.equal(evaluateHealth({ sent: 1000, complaints: 1 }).state, 'alarm');
    assert.equal(evaluateHealth({ sent: 1000, complaints: 3 }).state, 'stopped');
    assert.equal(evaluateHealth({ sent: 1000, bounces: 20 }).state, 'alarm');
    assert.equal(evaluateHealth({ sent: 1000, bounces: 50 }).state, 'stopped');
    // A stop is never downgraded by a later alarm.
    assert.equal(evaluateHealth({ sent: 1000, complaints: 3, bounces: 20 }).state, 'stopped');
  });

  it('uses absolute counts on low volume', () => {
    assert.equal(evaluateHealth({ sent: 20, complaints: 0 }).state, 'ok');
    assert.equal(evaluateHealth({ sent: 20, complaints: 1 }).state, 'alarm');
    assert.equal(evaluateHealth({ sent: 20, complaints: 3 }).state, 'stopped');
  });

  it('gates sending', () => {
    assert.deepEqual(canSend({ healthState: 'ok', sentToday: 10, cap: 150 }), { allowed: true, reason: null });
    assert.equal(canSend({ healthState: 'alarm', sentToday: 10, cap: 150 }).allowed, true);
    assert.equal(canSend({ healthState: 'stopped', sentToday: 0, cap: 150 }).reason, 'health_stop');
    assert.equal(canSend({ healthState: 'ok', sentToday: 150, cap: 150 }).reason, 'daily_cap');
    assert.equal(canSend({ healthState: 'ok', sentToday: 0, cap: 150, manualPause: true }).reason, 'paused');
    assert.equal(nextUtcDayStart(new Date('2026-12-31T22:00:00Z')).toISOString(), '2027-01-01T00:00:00.000Z');
  });
});

describe('resend', () => {
  const secretBytes = crypto.randomBytes(24);
  const secret = `whsec_${secretBytes.toString('base64')}`;
  const sign = (id, ts, body) =>
    crypto.createHmac('sha256', secretBytes).update(`${id}.${ts}.${body}`).digest('base64');

  it('verifies webhook signatures and freshness', () => {
    const body = JSON.stringify({ type: 'email.bounced' });
    const ts = 1_800_000_000;
    const headers = {
      'svix-id': 'msg_1',
      'svix-timestamp': String(ts),
      'svix-signature': `v1,${sign('msg_1', ts, body)}`,
    };
    assert.equal(verifyResendWebhook(body, headers, secret, { nowSeconds: ts + 10 }), true);
    assert.equal(verifyResendWebhook(`${body} `, headers, secret, { nowSeconds: ts + 10 }), false);
    assert.equal(verifyResendWebhook(body, headers, secret, { nowSeconds: ts + 3600 }), false);
    assert.equal(
      verifyResendWebhook(body, { ...headers, 'svix-signature': 'v1,abc v1,def' }, secret, { nowSeconds: ts }),
      false
    );
    const multi = { ...headers, 'svix-signature': `v1,old v1,${sign('msg_1', ts, body)}` };
    assert.equal(verifyResendWebhook(body, multi, secret, { nowSeconds: ts }), true);
    assert.equal(verifyResendWebhook(body, headers, '', { nowSeconds: ts }), false);
  });

  it('classifies bounces and complaints', () => {
    assert.deepEqual(
      classifyResendEvent({
        type: 'email.bounced',
        data: { to: ['A@x.com'], email_id: 'e1', bounce: { type: 'Permanent' } },
      }),
      { kind: 'hard_bounce', recipients: ['a@x.com'], emailId: 'e1' }
    );
    assert.equal(
      classifyResendEvent({ type: 'email.bounced', data: { to: 'a@x.com', bounce: { type: 'Transient' } } }).kind,
      'soft_bounce'
    );
    assert.equal(classifyResendEvent({ type: 'email.complained', data: { to: ['a@x.com'] } }).kind, 'complaint');
    assert.equal(classifyResendEvent({ type: 'email.opened', data: {} }), null);
  });
});

describe('confirmation email', () => {
  const message = buildConfirmationEmail({
    projectName: 'Invoice "Bot" <x>',
    to: 'a@example.com',
    confirmUrl: 'https://invoice.nanolinks.app/confirm?token=abc',
    unsubscribeUrl: 'https://invoice.nanolinks.app/unsubscribe?token=def',
    fromAddress: 'hello@mail.nanolinks.app',
    postalAddress: '1 Main St, Chennai',
    studioName: 'nanolinks',
  });

  it('has one-click unsubscribe headers and a safe From name', () => {
    assert.equal(message.headers['List-Unsubscribe'], '<https://invoice.nanolinks.app/unsubscribe?token=def>');
    assert.equal(message.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.equal(message.from, 'Invoice Bot x <hello@mail.nanolinks.app>');
    assert.equal(safeDisplayName('\r\n'), 'Updates');
  });

  it('escapes HTML and includes the postal address', () => {
    assert.ok(!message.html.includes('<x>'));
    assert.ok(message.html.includes('Invoice &quot;Bot&quot; &lt;x&gt;'));
    assert.ok(message.text.includes('1 Main St, Chennai'));
    assert.ok(message.text.includes('https://invoice.nanolinks.app/confirm?token=abc'));
  });
});

describe('factory site', () => {
  it('validates slugs', () => {
    assert.equal(validateSlug('invoice-bot'), null);
    for (const bad of ['ab', '-abc', 'abc-', 'ABC', 'a_b_c', 'a--b', 'admin', 'x'.repeat(41)]) {
      assert.notEqual(validateSlug(bad), null, bad);
    }
    assert.equal(slugify('  Invoice Bot for Shopify!! '), 'invoice-bot-for-shopify');
  });

  it('resolves hosts against the studio domain', () => {
    const d = 'nanolinks.app';
    assert.deepEqual(resolveHost('nanolinks.app', d), { kind: 'studio' });
    assert.deepEqual(resolveHost('WWW.nanolinks.app:443', d), { kind: 'studio' });
    assert.deepEqual(resolveHost('invoice-bot.nanolinks.app', d), { kind: 'project', slug: 'invoice-bot' });
    assert.deepEqual(resolveHost('admin.nanolinks.app', d), { kind: 'reserved', slug: 'admin' });
    assert.deepEqual(resolveHost('a.b.nanolinks.app', d), { kind: 'unknown' });
    assert.deepEqual(resolveHost('evilnanolinks.app', d), { kind: 'unknown' });
    assert.deepEqual(resolveHost('foo.localhost:5100', 'localhost'), { kind: 'project', slug: 'foo' });
  });

  it('keeps project pages noindex until the index gate', () => {
    assert.equal(robotsDirective({ project: { indexable: false } }), 'noindex, nofollow');
    assert.equal(robotsDirective({ project: {} }), 'noindex, nofollow');
    assert.equal(robotsDirective({ project: { indexable: true } }), 'index, follow');
    assert.equal(robotsDirective({ studio: true }), 'index, follow');
  });

  it('renders an escaped, noindex page with consent and no fake proof', () => {
    const html = renderProjectPage({
      project: {
        name: 'Invoice Bot',
        slug: 'invoice-bot',
        indexable: false,
        page: { headline: '<img src=x onerror=alert(1)>', subheadline: 'Fast', bullets: ['One'], ctaLabel: 'Join' },
      },
      studio,
      nonce: 'n0nce',
      turnstileSiteKey: 'site-key',
      postalAddress: '1 Main St',
    });
    assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(html.includes('id="consent" name="consent" type="checkbox" required>'));
    assert.ok(!/checked/.test(html.split('id="consent"')[1].split('>')[0]));
    assert.ok(html.includes('Not yet.'));
    assert.ok(html.includes('data-sitekey="site-key"'));
    assert.ok(html.includes('1 Main St'));
    assert.ok(!/\b\d+ (people|users) (joined|signed up)/i.test(html));
    assert.equal(escapeHtml(`"'&`), '&quot;&#39;&amp;');
  });

  it('sends a strict CSP bound to the nonce', () => {
    const csp = securityHeaders('abc')['Content-Security-Policy'];
    assert.match(csp, /script-src 'self' 'nonce-abc' https:\/\/challenges\.cloudflare\.com/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.ok(!csp.includes('unsafe-inline'));
  });
});

describe('approvals', () => {
  const now = new Date('2026-12-03T00:00:00Z');

  it('publishes only a project waiting for publish approval', () => {
    assert.deepEqual(projectUpdateForDecision('publish', 'approve', { status: 'pending_publish' }, now), {
      status: 'live',
      publishedAt: now,
    });
    assert.deepEqual(projectUpdateForDecision('publish', 'reject', { status: 'pending_publish' }, now), {
      status: 'draft',
    });
    assert.throws(() => projectUpdateForDecision('publish', 'approve', { status: 'draft' }, now), /not waiting/);
  });

  it('kills only on approval and leaves other kinds to later phases', () => {
    assert.deepEqual(projectUpdateForDecision('kill', 'approve', { status: 'live' }, now), {
      status: 'killed',
      killedAt: now,
    });
    assert.equal(projectUpdateForDecision('kill', 'reject', { status: 'live' }, now), null);
    assert.throws(() => projectUpdateForDecision('kill', 'approve', { status: 'killed' }, now), /already/);
    assert.equal(projectUpdateForDecision('index', 'approve', { status: 'live' }, now), null);
  });
});

describe('job queue', () => {
  it('backs off exponentially with a ceiling', () => {
    assert.equal(computeBackoffMs(1), 30000);
    assert.equal(computeBackoffMs(2), 60000);
    assert.equal(computeBackoffMs(30), 6 * 60 * 60 * 1000);
  });

  it('gives up after maxAttempts', () => {
    const now = new Date('2026-12-03T00:00:00Z');
    assert.deepEqual(decideFailure({ attempts: 5, maxAttempts: 5 }, now), { status: 'failed', runAt: null });
    const retry = decideFailure({ attempts: 1, maxAttempts: 5 }, now);
    assert.equal(retry.status, 'queued');
    assert.equal(retry.runAt.getTime(), now.getTime() + 30000);
  });
});

describe('rate limiter', () => {
  it('blocks after max hits within the window and resets after it', () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
    assert.equal(limiter.hit('ip', 0).allowed, true);
    assert.equal(limiter.hit('ip', 10).allowed, true);
    const blocked = limiter.hit('ip', 20);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 1);
    assert.equal(limiter.hit('other', 20).allowed, true);
    assert.equal(limiter.hit('ip', 1001).allowed, true);
  });
});

describe('metrics', () => {
  it('computes funnel rates with null for empty denominators', () => {
    assert.deepEqual(computeFunnel({ pageviews: 10, uniqueVisitors: 0, signups: 0, confirmed: 0 }), {
      pageviews: 10,
      uniqueVisitors: 0,
      signups: 0,
      confirmed: 0,
      signupRate: null,
      confirmRate: null,
    });
    const f = computeFunnel({ pageviews: 400, uniqueVisitors: 300, signups: 30, confirmed: 24 });
    assert.equal(f.signupRate, 0.1);
    assert.equal(f.confirmRate, 0.8);
  });
});
