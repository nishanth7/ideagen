// Admin API for the micro-SaaS factory (mounted under /api/factory behind requirePasscodeAuth).
import express from 'express';
import mongoose from 'mongoose';
import { Approval, APPROVAL_STATUSES } from '../models/Approval.js';
import { Idea } from '../models/Idea.js';
import { Lead, LEAD_STATUSES } from '../models/Lead.js';
import { Project, PROJECT_STATUSES, PROJECT_TYPES } from '../models/Project.js';
import { decideApproval, requestApproval, requestPublish } from '../services/approvalService.js';
import { getEmailStatus, setEmailPaused } from '../services/emailHealthService.js';
import { getFactoryDomain, isFactoryEnabled, projectBaseUrl, studioBaseUrl } from '../services/factoryConfig.js';
import { getProjectFunnels } from '../services/factoryMetricsService.js';
import { slugify, validateSlug } from '../services/factorySiteService.js';
import { computeNicheScore, snapshotNicheScore } from '../services/nicheScoreService.js';
import { internalTrafficLink } from './factoryPublic.js';

const router = express.Router();
const EDITABLE_STATUSES = ['draft', 'paused'];

function badRequest(res, error) {
  return res.status(400).json({ error });
}

function clampInt(value, fallback, min, max) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Validates the editable page fields; returns { page } or { error }. */
function parsePage(input = {}) {
  const page = {
    headline: cleanText(input.headline, 120),
    subheadline: cleanText(input.subheadline, 280),
    bullets: Array.isArray(input.bullets)
      ? input.bullets
          .map((b) => cleanText(b, 140))
          .filter(Boolean)
          .slice(0, 5)
      : [],
    ctaLabel: cleanText(input.ctaLabel, 40) || 'Join the waitlist',
  };
  return { page };
}

function withUrls(project) {
  return { ...project, pageUrl: isFactoryEnabled() ? projectBaseUrl(project.slug) : '' };
}

router.get('/status', (_req, res) => {
  res.json({
    enabled: isFactoryEnabled(),
    domain: getFactoryDomain(),
    studioUrl: isFactoryEnabled() ? studioBaseUrl() : '',
  });
});

router.get('/overview', async (_req, res, next) => {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [byStatus, pendingApprovals, leadsTotal, confirmedThisWeek] = await Promise.all([
      Project.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Approval.countDocuments({ status: 'pending' }),
      Lead.countDocuments({ isInternal: false }),
      Lead.countDocuments({ isInternal: false, doubleOptInAt: { $gte: since } }),
    ]);
    const projects = Object.fromEntries(PROJECT_STATUSES.map((s) => [s, 0]));
    for (const row of byStatus) projects[row._id] = row.count;
    res.json({ projects, pendingApprovals, leadsTotal, confirmedThisWeek });
  } catch (err) {
    next(err);
  }
});

router.get('/starred-ideas', async (_req, res, next) => {
  try {
    const [ideas, used] = await Promise.all([
      Idea.find({ isBookmarked: true }).sort({ createdAt: -1 }).limit(200).lean(),
      Project.distinct('ideaId', { ideaId: { $ne: null } }),
    ]);
    const usedSet = new Set(used.map(String));
    res.json({
      ideas: ideas.map((idea) => ({
        _id: idea._id,
        niche: idea.niche,
        proposedMicroSaaS: idea.proposedMicroSaaS,
        problemSummary: idea.problemSummary,
        targetCustomer: idea.targetCustomer,
        hasProject: usedSet.has(String(idea._id)),
        nicheScore: computeNicheScore(idea),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/projects', async (req, res, next) => {
  try {
    const filter = {};
    if (PROJECT_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    const projects = await Project.find(filter).sort({ updatedAt: -1 }).limit(200).lean();
    const funnels = await getProjectFunnels(projects.map((p) => p._id));
    res.json({ projects: projects.map((p) => ({ ...withUrls(p), funnel: funnels[String(p._id)] })) });
  } catch (err) {
    next(err);
  }
});

router.post('/projects', async (req, res, next) => {
  try {
    const body = req.body || {};
    let idea = null;
    if (body.ideaId) {
      if (!mongoose.isValidObjectId(body.ideaId)) return badRequest(res, 'Invalid idea id.');
      idea = await Idea.findById(body.ideaId).lean();
      if (!idea) return res.status(404).json({ error: 'Idea not found.' });
      if (!idea.isBookmarked) return badRequest(res, 'Only starred ideas can become factory projects.');
    }
    const name = cleanText(body.name, 60);
    if (!name) return badRequest(res, 'Give the project a name.');
    const slug = cleanText(body.slug, 40).toLowerCase() || slugify(name);
    const slugError = validateSlug(slug);
    if (slugError) return badRequest(res, slugError);
    if (await Project.exists({ slug })) return res.status(409).json({ error: `The slug "${slug}" is already taken.` });
    const type = PROJECT_TYPES.includes(body.type) ? body.type : 'standalone';
    const { page } = parsePage(body.page || { headline: idea?.proposedMicroSaaS, subheadline: idea?.problemSummary });

    const nicheScore = idea ? snapshotNicheScore(idea) : null;
    const project = await Project.create({ ideaId: idea?._id || null, name, slug, type, page, nicheScore });
    res.status(201).json({ project: withUrls(project.toObject()) });
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'That slug is already taken.' });
    next(err);
  }
});

async function loadProject(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    badRequest(res, 'Invalid project id.');
    return null;
  }
  const project = await Project.findById(req.params.id);
  if (!project) res.status(404).json({ error: 'Project not found.' });
  return project;
}

router.get('/projects/:id', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    const [funnels, approvals] = await Promise.all([
      getProjectFunnels([project._id]),
      Approval.find({ projectId: project._id }).sort({ requestedAt: -1 }).limit(20).lean(),
    ]);
    res.json({ project: { ...withUrls(project.toObject()), funnel: funnels[String(project._id)] }, approvals });
  } catch (err) {
    next(err);
  }
});

router.patch('/projects/:id', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (!EDITABLE_STATUSES.includes(project.status)) {
      return res.status(409).json({ error: `A ${project.status} project cannot be edited. Pause it first.` });
    }
    const body = req.body || {};
    if (body.name !== undefined) {
      const name = cleanText(body.name, 60);
      if (!name) return badRequest(res, 'Name cannot be empty.');
      project.name = name;
    }
    if (body.type !== undefined) {
      if (!PROJECT_TYPES.includes(body.type)) return badRequest(res, 'Unknown project type.');
      project.type = body.type;
    }
    if (body.page !== undefined) project.page = parsePage(body.page).page;
    await project.save();
    res.json({ project: withUrls(project.toObject()) });
  } catch (err) {
    next(err);
  }
});

router.post('/projects/:id/request-publish', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid project id.');
    const approval = await requestPublish(req.params.id);
    res.status(201).json({ approval });
  } catch (err) {
    next(err);
  }
});

router.post('/projects/:id/pause', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (project.status !== 'live') return res.status(409).json({ error: 'Only live projects can be paused.' });
    project.status = 'paused';
    await project.save();
    res.json({ project: withUrls(project.toObject()) });
  } catch (err) {
    next(err);
  }
});

router.post('/projects/:id/request-kill', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (project.status === 'killed') return res.status(409).json({ error: 'Project is already killed.' });
    const reason = cleanText(req.body?.reason, 300);
    const approval = await requestApproval({
      projectId: project._id,
      kind: 'kill',
      summary: `Kill ${project.slug}${reason ? `: ${reason}` : ''} (page returns 410 Gone)`,
      payload: { reason },
    });
    res.status(201).json({ approval });
  } catch (err) {
    next(err);
  }
});

router.delete('/projects/:id', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (project.status !== 'draft') return res.status(409).json({ error: 'Only draft projects can be deleted.' });
    if (await Lead.exists({ projectId: project._id })) {
      return res.status(409).json({ error: 'This project has signups; request a kill instead.' });
    }
    await Approval.deleteMany({ projectId: project._id });
    await project.deleteOne();
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.get('/projects/:id/internal-link', async (req, res, next) => {
  try {
    const project = await loadProject(req, res);
    if (!project) return;
    if (!isFactoryEnabled()) return res.status(409).json({ error: 'Set FACTORY_DOMAIN to enable the factory.' });
    res.json({ url: internalTrafficLink(projectBaseUrl(project.slug)) });
  } catch (err) {
    next(err);
  }
});

router.get('/approvals', async (req, res, next) => {
  try {
    const status = APPROVAL_STATUSES.includes(req.query.status) ? req.query.status : 'pending';
    const approvals = await Approval.find({ status })
      .sort({ requestedAt: -1 })
      .limit(100)
      .populate('projectId', 'name slug status')
      .lean();
    res.json({
      approvals: approvals.map(({ projectId, ...rest }) => ({
        ...rest,
        projectId: projectId?._id ?? null,
        project: projectId ? withUrls(projectId) : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/approvals/:id/decision', async (req, res, next) => {
  try {
    const result = await decideApproval(req.params.id, {
      decision: req.body?.decision,
      note: cleanText(req.body?.note, 1000),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/leads', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.projectId) {
      if (!mongoose.isValidObjectId(req.query.projectId)) return badRequest(res, 'Invalid project id.');
      filter.projectId = req.query.projectId;
    }
    if (LEAD_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (req.query.internal !== 'true') filter.isInternal = false;
    const limit = clampInt(req.query.limit, 50, 1, 200);
    const page = clampInt(req.query.page, 1, 1, 10000);
    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .select(
          'projectId email status doubleOptInAt unsubscribedAt attribution referrerHost country isInternal createdAt consent.version consent.givenAt'
        )
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('projectId', 'name slug')
        .lean(),
      Lead.countDocuments(filter),
    ]);
    res.json({
      leads: leads.map(({ projectId, ...rest }) => ({
        ...rest,
        projectId: projectId?._id ?? null,
        project: projectId,
      })),
      total,
      page,
      limit,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/email-health', async (_req, res, next) => {
  try {
    res.json(await getEmailStatus());
  } catch (err) {
    next(err);
  }
});

router.post('/email-health/pause', async (req, res, next) => {
  try {
    if (typeof req.body?.paused !== 'boolean') return badRequest(res, '"paused" must be true or false.');
    await setEmailPaused(req.body.paused);
    res.json(await getEmailStatus());
  } catch (err) {
    next(err);
  }
});

export default router;
