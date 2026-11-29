import mongoose from 'mongoose';

const usageStatSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'global',
  },
  tavilyCreditsTotal: {
    type: Number,
    default: 0,
  },
  geminiPromptTokensTotal: {
    type: Number,
    default: 0,
  },
  geminiOutputTokensTotal: {
    type: Number,
    default: 0,
  },
  geminiTotalTokensTotal: {
    type: Number,
    default: 0,
  },
  totalScans: {
    type: Number,
    default: 0,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

export const UsageStat = mongoose.model('UsageStat', usageStatSchema);
