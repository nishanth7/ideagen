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
    // 'live-signal' = found in live search results, 'site-checked' = homepage responded,
    // 'unverified' = from model memory only (shown with a warning in the UI)
    verification: {
      type: String,
      enum: ['live-signal', 'site-checked', 'unverified'],
      default: 'unverified',
    },
  },
  { _id: false }
);

const verificationSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['supported', 'unsupported', 'unchecked'],
      default: 'unchecked',
    },
    confidence: { type: Number, min: 1, max: 10, default: null },
    reason: { type: String, trim: true, default: '' },
    // Second-pass judge: would the stated buyer pay for this? (null on older ideas)
    sellable: { type: Boolean, default: null },
    sellableReason: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const validationScorecardSchema = new mongoose.Schema(
  {
    painFrequency: { type: Number, min: 1, max: 10 },
    workaroundProof: { type: Number, min: 1, max: 10 },
    competitorWeakness: { type: Number, min: 1, max: 10 },
    soloBuildability: { type: Number, min: 1, max: 10 },
    // Sum of the five model-assessed scores (5-50)
    modelScore: { type: Number, min: 5, max: 50 },
    // Measured from cited snippets: sources, platforms, engagement, recency (1-10)
    evidenceScore: { type: Number, min: 1, max: 10 },
    // Size of the paying audience (1-10, null on older ideas)
    reachScore: { type: Number, min: 1, max: 10, default: null },
    // 60% modelScore + 20% evidenceScore + 20% reachScore, on a 50-point scale
    // (70/30 without reach on older ideas)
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
  // Sellability classification from extraction (null on older ideas)
  problemType: {
    type: String,
    enum: ['workflow_gap', 'underserved_segment', 'vendor_bug', 'consumer_annoyance', null],
    default: null,
  },
  buyerType: {
    type: String,
    enum: ['business', 'professional', 'consumer', 'hobbyist', null],
    default: null,
  },
  // How many people share this problem (null on older ideas)
  audienceReach: {
    type: String,
    enum: ['mass', 'industry', 'narrow', null],
    default: null,
  },
  // Other buyer groups with the same problem, e.g. "cleaning companies"
  audienceExamples: {
    type: [String],
    default: [],
  },
  // Quote from the evidence showing money or paid time already spent
  paymentEvidence: {
    type: String,
    trim: true,
    default: '',
  },
  // Specific channel where the solo founder can reach the first 10 paying customers
  firstCustomerChannel: {
    type: String,
    trim: true,
    default: '',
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
  latestEvidenceAt: {
    type: Date,
    default: null,
  },
  // 0-100 match with what the user stars/deletes/searches (null until enough feedback)
  personalFit: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  personalFitReasons: {
    type: [String],
    default: [],
  },
  // Last "find more evidence" run; null when never run
  evidenceSearch: {
    type: new mongoose.Schema({ at: Date, checked: Number, added: Number }, { _id: false }),
    default: null,
  },
  verification: {
    type: verificationSchema,
    default: () => ({ status: 'unchecked' }),
  },
  // Semantic embedding of problem + pitch for vault-wide dedupe (not sent to clients)
  embedding: {
    type: [Number],
    default: undefined,
    select: false,
  },
  // Which text format `embedding` was built from (see EMBEDDING_TEXT_VERSION)
  embeddingVersion: {
    type: Number,
    default: undefined,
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
ideaSchema.index({ 'validationScorecard.totalScore': -1, willingnessToPayScore: -1, createdAt: -1 });
ideaSchema.index({ 'validationScorecard.reachScore': -1, 'validationScorecard.totalScore': -1, createdAt: -1 });
ideaSchema.index({ embeddingVersion: 1 });
ideaSchema.index({ personalFit: -1, 'validationScorecard.totalScore': -1, createdAt: -1 });

export const Idea = mongoose.model('Idea', ideaSchema);
