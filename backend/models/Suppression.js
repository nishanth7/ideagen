import mongoose from 'mongoose';

export const SUPPRESSION_REASONS = ['unsubscribe', 'hard_bounce', 'complaint', 'manual'];

// Addresses that must never be emailed again. projectId null = every project (bounces, complaints);
// a projectId = unsubscribed from that project's list only.
const suppressionSchema = new mongoose.Schema({
  email: { type: String, required: true, trim: true, lowercase: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  reason: { type: String, enum: SUPPRESSION_REASONS, required: true },
  createdAt: { type: Date, default: Date.now },
});

suppressionSchema.index({ email: 1, projectId: 1 }, { unique: true });

export const Suppression = mongoose.model('Suppression', suppressionSchema);
