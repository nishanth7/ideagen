import mongoose from 'mongoose';

const oneLinerIdeaSchema = new mongoose.Schema({
  oneLiner: {
    type: String,
    required: true,
    trim: true,
  },
  niche: {
    type: String,
    trim: true,
    default: '',
  },
  industry: {
    type: String,
    trim: true,
    default: '',
  },
  targetBuyer: {
    type: String,
    trim: true,
    default: '',
  },
  monetizationHook: {
    type: String,
    trim: true,
    default: '',
  },
  viabilityScore: {
    type: Number,
    min: 1,
    max: 10,
    default: 7,
  },
  whyNow: {
    type: String,
    trim: true,
    default: '',
  },
  sourceIdeaCount: {
    type: Number,
    default: 1,
    min: 1,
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

oneLinerIdeaSchema.index({ createdAt: -1 });
oneLinerIdeaSchema.index({ viabilityScore: -1, createdAt: -1 });

export const OneLinerIdea = mongoose.model('OneLinerIdea', oneLinerIdeaSchema);
