import mongoose from 'mongoose';

// Small key/value store for factory runtime state (email pause switch, warm-up start day).
const factorySettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

export const FactorySetting = mongoose.model('FactorySetting', factorySettingSchema);
