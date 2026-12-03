// Public factory site (factory-public process): idea pages on <slug>.<FACTORY_DOMAIN>, the studio page on
// the apex, and the signup/event/unsubscribe/webhook endpoints. Never exposes admin data.
import express from 'express';
import { Event } from '../models/Event.js';
import { Project } from '../models/Project.js';
import { getEmailConfig, getFactoryDomain, getStudioProfile, getTurnstileConfig } from '../services/factoryConfig.js';
import {
  createNonce,
  renderMessagePage,
  renderPrivacyPage,
  renderProjectPage,
  renderStudioPage,
  renderTermsPage,
  renderUnsubscribePage,
  resolveHost,
  robotsDirective,
  robotsTxt,
  securityHeaders,
} from '../services/factorySiteService.js';
import { verifyFactoryToken, signFactoryToken } from '../services/factoryTokenService.js';
import { incrementEmailCounter } from '../services/emailHealthService.js';
import { confirmLead, submitLead, suppressAddress, unsubscribeLead } from '../services/leadService.js';
import { createRateLimiter } from '../services/rateLimiter.js';
import { classifyResendEvent, verifyResendWebhook } from '../services/resendService.js';
import {
  countryFromHeaders,
  hashIp,
  isInternalTraffic,
  isLikelyBot,
  parseAttribution,
  referrerHost,
} from '../services/trafficService.js';

const INTERNAL_COOKIE = 'nl_internal';
const PROJECT_CACHE_MS = 30 * 1000;

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function sendHtml(res, status, html, { nonce, robots = 'noindex, nofollow' } = {}) {
  res.status(status);
  res.set(securityHeaders(nonce));
  res.set('X-Robots-Tag', robots);
  res.set('Cache-Control', 'no-store');
  res.type('html').send(html);
}

export function createPublicApp({ log = console } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // X-Forwarded-For is trusted only from nginx on the same host (nginx restores the visitor IP from Cloudflare).
  app.set('trust proxy', 'loopback');

  const leadLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 5 });
  const eventLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });
  const linkLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
  const projectCache = new Map();

  const studioCtx = () => ({ studio: getStudioProfile(), postalAddress: getEmailConfig().postalAddress });

  async function loadProject(slug) {
    const hit = projectCache.get(slug);
    if (hit && hit.expiresAt > Date.now()) return hit.project;
    const project = await Project.findOne({ slug }).select('name slug status page indexable').lean();
    projectCache.set(slug, { project, expiresAt: Date.now() + PROJECT_CACHE_MS });
    if (projectCache.size > 1000) projectCache.delete(projectCache.keys().next().value);
    return project;
  }

  function limited(limiter, req, res) {
    const result = limiter.hit(req.ip || 'unknown');
    if (result.allowed) return false;
    res.set('Retry-After', String(result.retryAfterSeconds));
    res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
    return true;
  }

  function requestFacts(req) {
    const attribution = parseAttribution(req.query);
    const hasInternalCookie = parseCookies(req.headers.cookie)[INTERNAL_COOKIE] === '1';
    return {
      ip: req.ip,
      ipHash: hashIp(req.ip),
      country: countryFromHeaders(req.headers),
      attribution,
      hasInternalCookie,
    };
  }

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));

  // Resend webhooks need the raw body for signature verification, so this runs before any body parser.
  app.post('/webhooks/resend', express.raw({ type: '*/*', limit: '256kb' }), async (req, res, next) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      if (!verifyResendWebhook(rawBody, req.headers, getEmailConfig().webhookSecret)) {
        return res.status(401).json({ error: 'Invalid signature.' });
      }
      const action = classifyResendEvent(JSON.parse(rawBody));
      if (action?.kind === 'hard_bounce' || action?.kind === 'complaint') {
        for (const email of action.recipients) {
          await suppressAddress(email, action.kind === 'complaint' ? 'complaint' : 'hard_bounce');
        }
        await incrementEmailCounter(action.kind === 'complaint' ? 'complaints' : 'bounces');
      } else if (action?.kind === 'soft_bounce') {
        await incrementEmailCounter('softBounces');
      } else if (action?.kind === 'delivered') {
        await incrementEmailCounter('delivered');
      }
      res.json({ received: true });
    } catch (err) {
      next(err);
    }
  });

  // Resolve which site this request is for.
  app.use(async (req, res, next) => {
    try {
      const site = resolveHost(req.headers.host, getFactoryDomain());
      if (site.kind === 'unknown' || site.kind === 'reserved') return res.status(404).type('text').send('Not found');
      req.site = site;
      if (site.kind === 'project') req.project = await loadProject(site.slug);
      next();
    } catch (err) {
      next(err);
    }
  });

  app.get('/robots.txt', (req, res) => {
    res.type('text').send(robotsTxt({ indexable: req.site.kind === 'studio' || req.project?.indexable === true }));
  });

  app.get('/privacy', (_req, res) => {
    const nonce = createNonce();
    sendHtml(res, 200, renderPrivacyPage({ ...studioCtx(), nonce }), { nonce, robots: 'noindex, follow' });
  });

  app.get('/terms', (_req, res) => {
    const nonce = createNonce();
    sendHtml(res, 200, renderTermsPage({ ...studioCtx(), nonce }), { nonce, robots: 'noindex, follow' });
  });

  // Founder-only link (generated in the admin app) that marks this browser's visits as internal.
  app.get('/__internal', (req, res) => {
    const nonce = createNonce();
    const ok = verifyFactoryToken(String(req.query.token || ''), 'internal') !== null;
    if (ok) {
      const domain = getFactoryDomain();
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
      const domainAttr = domain && domain !== 'localhost' ? `; Domain=.${domain}` : '';
      res.set(
        'Set-Cookie',
        `${INTERNAL_COOKIE}=1; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax${secure}${domainAttr}`
      );
    }
    sendHtml(
      res,
      ok ? 200 : 400,
      renderMessagePage({
        ...studioCtx(),
        nonce,
        title: ok ? 'This browser is now excluded' : 'Link expired',
        message: ok
          ? 'Your visits and signups from this browser are marked internal and left out of validation numbers.'
          : 'Generate a new internal-traffic link from the admin app.',
      }),
      { nonce }
    );
  });

  // Project-only routes below require a live project.
  function requireLiveProject(req, res, next) {
    const nonce = createNonce();
    const project = req.project;
    if (req.site.kind !== 'project' || !project) {
      return sendHtml(
        res,
        404,
        renderMessagePage({ ...studioCtx(), nonce, title: 'Page not found', message: 'There is nothing here.' }),
        { nonce }
      );
    }
    if (project.status === 'killed') {
      return sendHtml(
        res,
        410,
        renderMessagePage({
          ...studioCtx(),
          nonce,
          title: 'This experiment has ended',
          message: `${project.name} will not be built. Thank you for your interest.`,
        }),
        { nonce }
      );
    }
    if (project.status !== 'live') {
      return sendHtml(
        res,
        404,
        renderMessagePage({ ...studioCtx(), nonce, title: 'Not available', message: 'This page is not available.' }),
        { nonce }
      );
    }
    next();
  }

  app.get('/', (req, res, next) => {
    if (req.site.kind !== 'studio') return next();
    const nonce = createNonce();
    sendHtml(res, 200, renderStudioPage({ ...studioCtx(), nonce }), {
      nonce,
      robots: robotsDirective({ studio: true }),
    });
  });

  app.get('/', requireLiveProject, (req, res) => {
    const nonce = createNonce();
    const html = renderProjectPage({
      ...studioCtx(),
      project: req.project,
      nonce,
      turnstileSiteKey: getTurnstileConfig().siteKey,
    });
    sendHtml(res, 200, html, { nonce, robots: robotsDirective({ project: req.project }) });
  });

  app.post('/api/public/events', express.json({ limit: '4kb', type: '*/*' }), requireLiveProject, async (req, res) => {
    if (limited(eventLimiter, req, res)) return;
    if (req.body?.type !== 'pageview' || isLikelyBot(req.headers['user-agent'])) return res.status(204).end();
    const facts = requestFacts(req);
    const attribution = parseAttribution(typeof req.body.query === 'string' ? req.body.query.slice(0, 1000) : '');
    try {
      await Event.create({
        projectId: req.project._id,
        type: 'pageview',
        path: typeof req.body.path === 'string' ? req.body.path.slice(0, 200) : '/',
        attribution,
        referrerHost: referrerHost(req.body.referrer, req.hostname),
        country: facts.country,
        ipHash: facts.ipHash,
        isInternal: isInternalTraffic({ ip: facts.ip, attribution, hasInternalCookie: facts.hasInternalCookie }),
      });
    } catch (err) {
      log.error('[Public] Could not record pageview:', err.message);
    }
    res.status(204).end();
  });

  app.post('/api/public/leads', express.json({ limit: '10kb' }), requireLiveProject, async (req, res, next) => {
    if (limited(leadLimiter, req, res)) return;
    try {
      const facts = requestFacts(req);
      const attribution = parseAttribution(typeof req.body?.query === 'string' ? req.body.query.slice(0, 1000) : '');
      const result = await submitLead(req.project, req.body, {
        ip: facts.ip,
        ipHash: facts.ipHash,
        country: facts.country,
        isInternal: isInternalTraffic({ ip: facts.ip, attribution, hasInternalCookie: facts.hasInternalCookie }),
      });
      if (!result.ok) return res.status(result.status).json({ error: result.error });
      res.json({ message: result.message });
    } catch (err) {
      next(err);
    }
  });

  app.get('/confirm', requireLiveProject, async (req, res, next) => {
    if (limited(linkLimiter, req, res)) return;
    const nonce = createNonce();
    try {
      const leadId = verifyFactoryToken(String(req.query.token || ''), 'confirm');
      const lead = leadId ? await confirmLead(leadId) : null;
      const valid = lead && String(lead.projectId) === String(req.project._id);
      sendHtml(
        res,
        valid ? 200 : 400,
        renderMessagePage({
          ...studioCtx(),
          nonce,
          title: valid ? 'You are on the list' : 'This link has expired',
          message: valid
            ? `Thanks for confirming. We will email you as ${req.project.name} takes shape.`
            : 'Sign up again on the page to get a fresh confirmation link.',
        }),
        { nonce }
      );
    } catch (err) {
      next(err);
    }
  });

  app.get('/unsubscribe', requireLiveOrKilledProject, (req, res) => {
    const nonce = createNonce();
    const token = String(req.query.token || '');
    if (!verifyFactoryToken(token, 'unsubscribe')) {
      return sendHtml(
        res,
        400,
        renderMessagePage({
          ...studioCtx(),
          nonce,
          title: 'Link not valid',
          message: 'Reply to any of our emails and we will remove you.',
        }),
        { nonce }
      );
    }
    sendHtml(res, 200, renderUnsubscribePage({ ...studioCtx(), nonce, token, projectName: req.project.name }), {
      nonce,
    });
  });

  // RFC 8058 one-click (mail clients POST "List-Unsubscribe=One-Click") and the page's button both land here.
  app.post(
    '/unsubscribe',
    express.urlencoded({ extended: false, limit: '1kb' }),
    requireLiveOrKilledProject,
    async (req, res, next) => {
      if (limited(linkLimiter, req, res)) return;
      const nonce = createNonce();
      try {
        const leadId = verifyFactoryToken(String(req.query.token || ''), 'unsubscribe');
        const lead = leadId ? await unsubscribeLead(leadId) : null;
        const valid = lead && String(lead.projectId) === String(req.project._id);
        sendHtml(
          res,
          valid ? 200 : 400,
          renderMessagePage({
            ...studioCtx(),
            nonce,
            title: valid ? 'You are unsubscribed' : 'Link not valid',
            message: valid
              ? `You will not get any more emails about ${req.project.name}.`
              : 'Reply to any of our emails and we will remove you.',
          }),
          { nonce }
        );
      } catch (err) {
        next(err);
      }
    }
  );

  // Unsubscribe must keep working after a project is killed.
  function requireLiveOrKilledProject(req, res, next) {
    if (req.site.kind === 'project' && req.project && ['live', 'killed', 'paused'].includes(req.project.status)) {
      return next();
    }
    return requireLiveProject(req, res, next);
  }

  app.use((req, res) => {
    const nonce = createNonce();
    sendHtml(
      res,
      404,
      renderMessagePage({ ...studioCtx(), nonce, title: 'Page not found', message: 'There is nothing here.' }),
      { nonce }
    );
  });

  app.use((err, req, res, _next) => {
    log.error('[Public] Error:', err.message);
    if (req.path.startsWith('/api/') || req.path.startsWith('/webhooks/')) {
      return res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
    const nonce = createNonce();
    sendHtml(
      res,
      500,
      renderMessagePage({ ...studioCtx(), nonce, title: 'Something went wrong', message: 'Please try again later.' }),
      { nonce }
    );
  });

  return app;
}

/** Signed link the founder opens once per browser to exclude their own traffic. */
export function internalTrafficLink(baseUrl) {
  return `${baseUrl}/__internal?token=${encodeURIComponent(signFactoryToken('internal', 'owner'))}`;
}
