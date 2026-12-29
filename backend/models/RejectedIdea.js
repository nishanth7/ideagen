import mongoose from 'mongoose';
import { DELETE_REASONS } from './FeedbackEvent.js';

/**
 * Memory of deleted ideas. Used for two things:
 *  1. never re-generating the same (or a semantically similar) idea, and
 *  2. learning what the user dislikes (only when `weight` > 0; bulk clean-ups use 0).
 */
const rejectedIdeaSchema = new mongoose.Schema({
  originalIdeaId: { type: mongoose.Schema.Types.ObjectId, default: null },
  niche: { type: String, trim: true, default: '' },
  industry: { type: String, trim: true, default: '' },
  problemSummary: { type: String, trim: true, default: '' },
  proposedMicroSaaS: { type: String, trim: true, default: '' },
  targetCustomer: { type: String, trim: true, default: '' },
  sourceUrls: { type: [String], default: [] },
  scores: {
    painFrequency: Number,
    workaroundProof: Number,
    competitorWeakness: Number,
    willingnessToPayScore: Number,
    soloBuildability: Number,
    evidenceScore: Number,
    totalScore: Number,
  },
  reason: { type: String, enum: [...DELETE_REASONS, 'bulk_cleanup', null], default: null },
  // 1 = explicit single delete (a "dislike"), 0 = bulk clean-up (dedupe memory only)
  weight: { type: Number, default: 1 },
  embedding: { type: [Number], default: undefined, select: false },
  embeddingVersion: { type: Number, default: undefined },
  createdAt: { type: Date, default: Date.now },
});

rejectedIdeaSchema.index({ createdAt: -1 });
rejectedIdeaSchema.index({ weight: 1, createdAt: -1 });

export const RejectedIdea = mongoose.model('RejectedIdea', rejectedIdeaSchema);
