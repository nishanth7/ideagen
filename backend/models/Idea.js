import mongoose from 'mongoose';

const evidenceQuoteSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true },
    quote: { type: String, trim: true },
  },
  { _id: false }
);

const similarProductSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    pricing: { type: String, trim: true, default: 'Unknown pricing' },
    estimatedRevenue: { type: String, trim: true, default: 'Not disclosed' },
    weakness: { type: String, trim: true, default: '' },
    ourAdvantage: { type: String, trim: true, default: '' },
    url: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const validationScorecardSchema = new mongoose.Schema(
  {
    painFrequency: { type: Number, min: 1, max: 10 },
    workaroundProof: { type: Number, min: 1, max: 10 },
    competitorWeakness: { type: Number, min: 1, max: 10 },
    soloBuildability: { type: Number, min: 1, max: 10 },
    totalScore: { type: Number, min: 5, max: 50 },
  },
  { _id: false }
);

const ideaSchema = new mongoose.Schema({
  niche: {
    type: String,
    required: true,
    trim: true,
  },
  industry: {
    type: String,
    trim: true,
    default: '',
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
  incumbentTools: {
    type: [String],
    default: [],
  },
  similarProducts: {
    type: [similarProductSchema],
    default: [],
  },
  ourAdvantageSummary: {
    type: String,
    trim: true,
    default: '',
  },
  revenuePotential: {
    type: String,
    trim: true,
    default: '',
  },
  competitorsResearchedAt: {
    type: Date,
    default: null,
  },
  evidenceQuotes: {
    type: [evidenceQuoteSchema],
    default: [],
  },
  validationScorecard: {
    type: validationScorecardSchema,
    default: undefined,
  },
  sourceUrls: {
    type: [String],
    default: [],
  },
  sourcePlatforms: {
    type: [String],
    default: [],
  },
  researchDepth: {
    type: String,
    enum: ['deep', 'standard'],
    default: 'deep',
  },
  signalsAnalyzedCount: {
    type: Number,
    default: 0,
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
ideaSchema.index({ willingnessToPayScore: -1, createdAt: -1 });
ideaSchema.index({ niche: 1, isBookmarked: 1 });

export const Idea = mongoose.model('Idea', ideaSchema);
