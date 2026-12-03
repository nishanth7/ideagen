import mongoose from 'mongoose';

// Every outward-facing or costly factory action waits for an approved record of its kind.
export const APPROVAL_KINDS = ['design', 'publish', 'index', 'broadcast', 'submission', 'spend', 'kill', 'graduate'];
export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

const approvalSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  kind: { type: String, enum: APPROVAL_KINDS, required: true },
  status: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
  summary: { type: String, trim: true, maxlength: 300, default: '' },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  requestedAt: { type: Date, default: Date.now },
  decidedAt: { type: Date, default: null },
  decidedBy: { type: String, default: '' },
  note: { type: String, trim: true, maxlength: 1000, default: '' },
});

approvalSchema.index({ status: 1, requestedAt: -1 });
approvalSchema.index({ projectId: 1, kind: 1, status: 1 });

export const Approval = mongoose.model('Approval', approvalSchema);
