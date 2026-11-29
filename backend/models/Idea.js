import mongoose from 'mongoose';

const ideaSchema = new mongoose.Schema({
  niche: {
    type: String,
    required: true,
    trim: true,
  },
  problemSummary: {
    type: String,
    required: true,
    trim: true,
  },
  targetCustomer: {
    type: String,
    required: true,
    trim: true,
  },
  proposedMicroSaaS: {
    type: String,
    required: true,
    trim: true,
  },
  monetizationModel: {
    type: String,
    trim: true,
    default: 'Subscription ($19–$49/mo)',
  },
  willingnessToPayScore: {
    type: Number,
    min: 1,
    max: 10,
    required: true,
  },
  sourceUrls: {
    type: [String],
    default: [],
  },
  isBookmarked: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

ideaSchema.index({ createdAt: -1 });
ideaSchema.index({ niche: 1, isBookmarked: 1 });

export const Idea = mongoose.model('Idea', ideaSchema);
