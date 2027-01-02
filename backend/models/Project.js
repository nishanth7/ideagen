import mongoose from 'mongoose';
import { RECOMMENDATIONS } from '../services/nicheScoreService.js';

export const PROJECT_TYPES = ['standalone', 'marketplace', 'free-tool-first'];
// draft → pending_publish (Approval requested) → live → paused | killed
export const PROJECT_STATUSES = ['draft', 'pending_publish', 'live', 'paused', 'killed'];
export const RESERVED_SLUGS = ['www', 'admin', 'mail', 'api', 'app', 'studio', 'status', 'blog', 'help', 'webhooks'];

// Phase 0 test-page content. Phase 1 replaces this with PageVersion specs.
const pageSchema = new mongoose.Schema(
  {
    headline: { type: String, trim: true, maxlength: 120, default: '' },
    subheadline: { type: String, trim: true, maxlength: 280, default: '' },
    bullets: { type: [String], default: [] },
    ctaLabel: { type: String, trim: true, maxlength: 40, default: 'Join the waitlist' },
  },
  { _id: false }
);

// What Gate 0 said when the project was created. Never updated, so thresholds can be retuned
// against real outcomes. See services/nicheScoreService.js.
const nicheScoreSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    score: { type: Number, min: 0, max: 100, default: null },
    coverage: { type: Number, min: 0, max: 1, default: 0 },
    recommendation: { type: String, enum: RECOMMENDATIONS, required: true },
    // Points per criterion key; null when the criterion had no data
    points: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    scoredAt: { type: Date, required: true },
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    ideaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Idea', default: null },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    type: { type: String, enum: PROJECT_TYPES, default: 'standalone' },
    status: { type: String, enum: PROJECT_STATUSES, default: 'draft' },
    page: { type: pageSchema, default: () => ({}) },
    nicheScore: { type: nicheScoreSchema, default: null },
    // Idea pages stay noindex until a project passes the index gate (Phase 3). Never set directly.
    indexable: { type: Boolean, default: false },
    publishApprovalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Approval', default: null },
    publishedAt: { type: Date, default: null },
    killedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

projectSchema.index({ status: 1, updatedAt: -1 });
projectSchema.index({ ideaId: 1 });

export const Project = mongoose.model('Project', projectSchema);
