import mongoose from 'mongoose';

export const JOB_STATUSES = ['queued', 'running', 'done', 'failed'];

// Background job for factory-worker. `uniqueKey` dedupes active jobs and is cleared when the job ends.
const jobSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: JOB_STATUSES, default: 'queued' },
    runAt: { type: Date, default: Date.now },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    lockedUntil: { type: Date, default: null },
    lockedBy: { type: String, default: '' },
    lastError: { type: String, default: '' },
    uniqueKey: { type: String, default: undefined },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

jobSchema.index({ status: 1, runAt: 1 });
jobSchema.index({ uniqueKey: 1 }, { unique: true, sparse: true });
// Finished jobs are kept 30 days for debugging, then removed by MongoDB.
jobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const Job = mongoose.model('Job', jobSchema);
