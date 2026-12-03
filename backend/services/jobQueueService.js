// Minimal MongoDB-backed job queue for factory-worker (no extra dependency).
// At-least-once delivery: handlers must be idempotent. A crashed worker's lock expires and the job is retried.
import os from 'node:os';
import { Job } from '../models/Job.js';

const BASE_BACKOFF_MS = 30 * 1000;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;
const DEFAULT_LOCK_MS = 5 * 60 * 1000;

/** Thrown by a handler to run the job again later without spending an attempt (e.g. daily send cap). */
export class DeferJobError extends Error {
  constructor(runAt, reason = 'deferred') {
    super(reason);
    this.name = 'DeferJobError';
    this.runAt = runAt;
  }
}

export function computeBackoffMs(attempt) {
  const n = Math.max(1, Number(attempt) || 1);
  return Math.min(BASE_BACKOFF_MS * 2 ** (n - 1), MAX_BACKOFF_MS);
}

/** What happens to a job whose handler threw: retry later, or give up. */
export function decideFailure({ attempts, maxAttempts }, now = new Date()) {
  if (attempts >= maxAttempts) return { status: 'failed', runAt: null };
  return { status: 'queued', runAt: new Date(now.getTime() + computeBackoffMs(attempts)) };
}

function isDuplicateKeyError(err) {
  return err?.code === 11000;
}

/**
 * Adds a job. With `uniqueKey`, an already-active job with that key is returned instead of a duplicate.
 */
export async function enqueueJob(name, data = {}, { runAt = new Date(), uniqueKey, maxAttempts = 5 } = {}) {
  try {
    return await Job.create({ name, data, runAt, maxAttempts, ...(uniqueKey ? { uniqueKey } : {}) });
  } catch (err) {
    if (uniqueKey && isDuplicateKeyError(err)) return Job.findOne({ uniqueKey }).lean();
    throw err;
  }
}

export async function claimNextJob(workerId, { lockMs = DEFAULT_LOCK_MS, names } = {}) {
  const now = new Date();
  const nameFilter = names?.length ? { name: { $in: names } } : {};
  return Job.findOneAndUpdate(
    {
      ...nameFilter,
      $or: [
        { status: 'queued', runAt: { $lte: now } },
        { status: 'running', lockedUntil: { $lt: now } }, // abandoned by a crashed worker
      ],
    },
    {
      $set: { status: 'running', lockedBy: workerId, lockedUntil: new Date(now.getTime() + lockMs) },
      $inc: { attempts: 1 },
    },
    { sort: { runAt: 1 }, new: true }
  );
}

async function finish(job, update) {
  await Job.updateOne({ _id: job._id, lockedBy: job.lockedBy }, update);
}

export async function completeJob(job) {
  await finish(job, {
    $set: { status: 'done', finishedAt: new Date(), lockedUntil: null, lastError: '' },
    $unset: { uniqueKey: 1 },
  });
}

export async function failJob(job, err) {
  const message = String(err?.message || err || 'Unknown error').slice(0, 500);
  const decision = decideFailure(job);
  if (decision.status === 'failed') {
    await finish(job, {
      $set: { status: 'failed', finishedAt: new Date(), lockedUntil: null, lastError: message },
      $unset: { uniqueKey: 1 },
    });
  } else {
    await finish(job, { $set: { status: 'queued', runAt: decision.runAt, lockedUntil: null, lastError: message } });
  }
}

export async function deferJob(job, runAt, reason) {
  await finish(job, {
    $set: { status: 'queued', runAt, lockedUntil: null, lastError: `deferred: ${reason}` },
    $inc: { attempts: -1 },
  });
}

/**
 * Runs jobs until `signal` aborts. `handlers` maps job name → async (job) => void.
 * `recurring` is [{ name, everyMs }]: one pending instance of each is kept queued.
 */
export function startWorkerLoop({ handlers, recurring = [], pollMs = 2000, signal, log = console } = {}) {
  const workerId = `${os.hostname()}:${process.pid}`;
  const names = Object.keys(handlers);
  let stopped = false;
  signal?.addEventListener('abort', () => (stopped = true), { once: true });

  const scheduleRecurring = async () => {
    for (const { name, everyMs } of recurring) {
      // One active instance per recurring job, due at the start of the next interval.
      const runAt = new Date((Math.floor(Date.now() / everyMs) + 1) * everyMs);
      await enqueueJob(name, {}, { runAt, uniqueKey: `recurring:${name}`, maxAttempts: 1 }).catch((err) =>
        log.error(`[Worker] Could not schedule ${name}:`, err.message)
      );
    }
  };

  const loop = async () => {
    let lastRecurring = 0;
    while (!stopped) {
      try {
        if (Date.now() - lastRecurring > 30000) {
          lastRecurring = Date.now();
          await scheduleRecurring();
        }
        const job = await claimNextJob(workerId, { names });
        if (!job) {
          await new Promise((resolve) => setTimeout(resolve, pollMs));
          continue;
        }
        try {
          await handlers[job.name](job);
          await completeJob(job);
        } catch (err) {
          if (err instanceof DeferJobError) {
            await deferJob(job, err.runAt, err.message);
          } else {
            log.error(`[Worker] Job ${job.name} (${job._id}) failed:`, err.message);
            await failJob(job, err);
          }
        }
      } catch (err) {
        log.error('[Worker] Queue error:', err.message);
        await new Promise((resolve) => setTimeout(resolve, pollMs * 5));
      }
    }
  };

  return loop();
}
