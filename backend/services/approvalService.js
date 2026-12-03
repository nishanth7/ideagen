// Human approval gate: outward-facing factory actions only take effect through an approved Approval.
import mongoose from 'mongoose';
import { Approval, APPROVAL_KINDS } from '../models/Approval.js';
import { Project } from '../models/Project.js';

const DECISIONS = ['approve', 'reject'];

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

/**
 * Pure: the project update an approval decision causes, or null for none.
 * Throws when the project is not in a state the decision can apply to.
 */
export function projectUpdateForDecision(kind, decision, project, now = new Date()) {
  if (kind === 'publish') {
    if (project.status !== 'pending_publish') {
      throw httpError(409, `Project is ${project.status}, not waiting for publish approval.`);
    }
    return decision === 'approve' ? { status: 'live', publishedAt: now } : { status: 'draft' };
  }
  if (kind === 'kill') {
    if (decision !== 'approve') return null;
    if (project.status === 'killed') throw httpError(409, 'Project is already killed.');
    return { status: 'killed', killedAt: now };
  }
  // Other kinds (index, broadcast, spend, …) are recorded now and acted on by later phases.
  return null;
}

/** Creates a pending approval unless one of the same kind is already pending for the project. */
export async function requestApproval({ projectId, kind, summary = '', payload = {} }) {
  if (!APPROVAL_KINDS.includes(kind)) throw httpError(400, 'Unknown approval kind.');
  const existing = await Approval.findOne({ projectId, kind, status: 'pending' }).lean();
  if (existing) return existing;
  return (await Approval.create({ projectId, kind, summary, payload })).toObject();
}

/** Asks for publish approval and moves the project to pending_publish. */
export async function requestPublish(projectId) {
  const project = await Project.findById(projectId);
  if (!project) throw httpError(404, 'Project not found.');
  if (!['draft', 'paused'].includes(project.status)) {
    throw httpError(409, `A ${project.status} project cannot be submitted for publishing.`);
  }
  if (!project.page?.headline) throw httpError(400, 'Add a headline before requesting publish.');
  project.status = 'pending_publish';
  await project.save();
  return requestApproval({
    projectId: project._id,
    kind: 'publish',
    summary: `Publish ${project.slug} (noindex) with headline "${project.page.headline}"`,
    payload: { slug: project.slug, page: project.page.toObject?.() ?? project.page },
  });
}

export async function decideApproval(approvalId, { decision, note = '', decidedBy = 'owner' }) {
  if (!mongoose.isValidObjectId(approvalId)) throw httpError(400, 'Invalid approval id.');
  if (!DECISIONS.includes(decision)) throw httpError(400, 'Decision must be "approve" or "reject".');

  const approval = await Approval.findById(approvalId);
  if (!approval) throw httpError(404, 'Approval not found.');
  if (approval.status !== 'pending') throw httpError(409, `Approval is already ${approval.status}.`);

  const project = await Project.findById(approval.projectId);
  if (!project) throw httpError(404, 'Project for this approval no longer exists.');

  const now = new Date();
  const update = projectUpdateForDecision(approval.kind, decision, project, now);
  if (update) {
    Object.assign(project, update);
    if (approval.kind === 'publish' && decision === 'approve') project.publishApprovalId = approval._id;
    await project.save();
  }

  approval.status = decision === 'approve' ? 'approved' : 'rejected';
  approval.decidedAt = now;
  approval.decidedBy = decidedBy;
  approval.note = String(note || '').slice(0, 1000);
  await approval.save();
  return { approval: approval.toObject(), project: project.toObject() };
}
