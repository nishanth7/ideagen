import mongoose from 'mongoose';

export const LEAD_STATUSES = ['pending', 'confirmed', 'unsubscribed', 'bounced', 'complained'];
export const CONSENT_EVENT_TYPES = ['given', 'confirmed', 'withdrawn', 'suppressed'];

const attributionSchema = new mongoose.Schema(
  {
    source: String,
    medium: String,
    campaign: String,
    term: String,
    content: String,
    ref: String,
  },
  { _id: false }
);

// Append-only consent history: proof of what was agreed, when, and when it was withdrawn.
const consentEventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: CONSENT_EVENT_TYPES, required: true },
    at: { type: Date, default: Date.now },
    detail: { type: String, default: '' },
  },
  { _id: false }
);

const leadSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    status: { type: String, enum: LEAD_STATUSES, default: 'pending' },
    consent: {
      text: { type: String, required: true },
      version: { type: String, default: 'v1' },
      givenAt: { type: Date, required: true },
      ipHash: { type: String, default: '' },
      pageUrl: { type: String, default: '' },
    },
    consentLog: { type: [consentEventSchema], default: [] },
    doubleOptInAt: { type: Date, default: null },
    unsubscribedAt: { type: Date, default: null },
    attribution: { type: attributionSchema, default: () => ({}) },
    referrerHost: { type: String, default: '' },
    country: { type: String, default: '' },
    isInternal: { type: Boolean, default: false },
    confirmEmailCount: { type: Number, default: 0 },
    lastConfirmEmailAt: { type: Date, default: null },
  },
  { timestamps: true }
);

leadSchema.index({ projectId: 1, email: 1 }, { unique: true });
leadSchema.index({ projectId: 1, status: 1, createdAt: -1 });
leadSchema.index({ email: 1 });
leadSchema.index({ createdAt: -1 });

export const Lead = mongoose.model('Lead', leadSchema);
