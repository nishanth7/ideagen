import mongoose from 'mongoose';

const DEFAULT_NICHES = [
  'Overdue invoices',
  'Missed appointments',
  'Lead follow-up',
  'Google reviews',
  'Client onboarding',
];

const autoRadarConfigSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'global',
  },
  enabled: {
    type: Boolean,
    default: false,
  },
  discoveryMode: {
    type: String,
    enum: ['ai-dynamic', 'watchlist'],
    default: 'ai-dynamic',
  },
  useAi: {
    type: Boolean,
    default: true,
  },
  intervalMinutes: {
    type: Number,
    default: 60,
    min: 5,
    max: 10080,
  },
  niches: {
    type: [String],
    default: DEFAULT_NICHES,
  },
  recentAutoNiches: {
    type: [String],
    default: [],
  },
  recentIndustries: {
    type: [String],
    default: [],
  },
  nextNicheIndex: {
    type: Number,
    default: 0,
  },
  provider: {
    type: String,
    enum: ['auto', 'gemini', 'antigravity-cli'],
    default: 'auto',
  },
  searchEngine: {
    type: String,
    enum: ['free', 'tavily', 'hybrid', 'vc'],
    default: 'free',
  },
  lastRunAt: {
    type: Date,
    default: null,
  },
  nextRunAt: {
    type: Date,
    default: null,
  },
  lastNiche: {
    type: String,
    default: null,
  },
  lastIndustry: {
    type: String,
    default: null,
  },
  lastAiRationale: {
    type: String,
    default: null,
  },
  lastStatus: {
    type: String,
    default: 'idle',
  },
  lastError: {
    type: String,
    default: null,
  },
  runsCompleted: {
    type: Number,
    default: 0,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

export const AutoRadarConfig = mongoose.model('AutoRadarConfig', autoRadarConfigSchema);
export { DEFAULT_NICHES };
