import mongoose from 'mongoose';

export const FEEDBACK_EVENT_TYPES = [
  'star',
  'unstar',
  'delete',
  'scan',
  'competitor_research',
  'details_open',
  'source_click',
  'oneliner_star',
  'oneliner_unstar',
  'oneliner_delete',
];

export const DELETE_REASONS = [
  'too_complex',
  'not_my_market',
  'already_solved',
  'weak_evidence',
  'too_small',
  'duplicate',
];

const ideaSnapshotSchema = new mongoose.Schema(
  {
    niche: { type: String, default: '' },
    industry: { type: String, default: '' },
    problemSummary: { type: String, default: '' },
    proposedMicroSaaS: { type: String, default: '' },
    targetCustomer: { type: String, default: '' },
    sourcePlatforms: { type: [String], default: [] },
    scores: {
      painFrequency: Number,
      workaroundProof: Number,
      competitorWeakness: Number,
      willingnessToPayScore: Number,
      soloBuildability: Number,
      evidenceScore: Number,
      totalScore: Number,
    },
  },
  { _id: false }
);

/**
 * Append-only log of what the user does in the app. The preference profile is
 * derived from these events plus the current starred ideas and rejected ideas.
 */
const feedbackEventSchema = new mongoose.Schema({
  type: { type: String, enum: FEEDBACK_EVENT_TYPES, required: true },
  ideaId: { type: mongoose.Schema.Types.ObjectId, default: null },
  oneLinerId: { type: mongoose.Schema.Types.ObjectId, default: null },
  idea: { type: ideaSnapshotSchema, default: undefined },
  niche: { type: String, trim: true, default: '' },
  industry: { type: String, trim: true, default: '' },
  reason: { type: String, enum: [...DELETE_REASONS, null], default: null },
  url: { type: String, trim: true, default: '' },
  createdAt: { type: Date, default: Date.now },
});

feedbackEventSchema.index({ createdAt: -1 });
feedbackEventSchema.index({ type: 1, createdAt: -1 });

export const FeedbackEvent = mongoose.model('FeedbackEvent', feedbackEventSchema);
