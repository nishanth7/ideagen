import mongoose from 'mongoose';

const autoRadarRunLogSchema = new mongoose.Schema({
  industry: {
    type: String,
    trim: true,
    default: '',
  },
  niche: {
    type: String,
    trim: true,
    default: '',
  },
  searchEngine: {
    type: String,
    default: 'free',
  },
  provider: {
    type: String,
    default: 'auto',
  },
  snippetsFound: {
    type: Number,
    default: 0,
  },
  ideasSaved: {
    type: Number,
    default: 0,
  },
  duplicatesFiltered: {
    type: Number,
    default: 0,
  },
  tokensUsed: {
    type: Number,
    default: 0,
  },
  tavilyCredits: {
    type: Number,
    default: 0,
  },
  status: {
    type: String,
    enum: ['success', 'skipped', 'error', 'stopped'],
    default: 'success',
  },
  rationale: {
    type: String,
    default: null,
  },
  error: {
    type: String,
    default: null,
  },
  // Why candidate ideas were dropped, e.g. "1 low-score, 2 duplicate"
  filterNote: {
    type: String,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

autoRadarRunLogSchema.index({ createdAt: -1 });

export const AutoRadarRunLog = mongoose.model('AutoRadarRunLog', autoRadarRunLogSchema);
