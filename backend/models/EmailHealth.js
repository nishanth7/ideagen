import mongoose from 'mongoose';

// One document per UTC day for the studio sending domain.
const emailHealthSchema = new mongoose.Schema({
  day: { type: String, required: true, unique: true }, // YYYY-MM-DD
  sent: { type: Number, default: 0 },
  delivered: { type: Number, default: 0 },
  bounces: { type: Number, default: 0 },
  softBounces: { type: Number, default: 0 },
  complaints: { type: Number, default: 0 },
  deferred: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
});

export const EmailHealth = mongoose.model('EmailHealth', emailHealthSchema);
