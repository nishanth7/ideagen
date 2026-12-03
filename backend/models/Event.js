import mongoose from 'mongoose';

export const EVENT_TYPES = ['pageview', 'cta_click', 'signup', 'signup_confirmed', 'unsubscribe'];

// Cookie-less analytics: no IPs or user ids, only a daily-rotating IP hash.
const eventSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  type: { type: String, enum: EVENT_TYPES, required: true },
  variant: { type: String, default: '' },
  path: { type: String, default: '' },
  attribution: {
    source: String,
    medium: String,
    campaign: String,
    term: String,
    content: String,
    ref: String,
  },
  referrerHost: { type: String, default: '' },
  country: { type: String, default: '' },
  ipHash: { type: String, default: '' },
  isInternal: { type: Boolean, default: false },
  ts: { type: Date, default: Date.now },
});

eventSchema.index({ projectId: 1, type: 1, ts: -1 });
eventSchema.index({ projectId: 1, isInternal: 1, ts: -1 });

export const Event = mongoose.model('Event', eventSchema);
