import { Router } from 'express';
import {
  collectSystemMetrics,
  getLastSystemSnapshot,
  subscribeToSystemMetrics,
} from '../services/systemMetricsService.js';

const router = Router();

function sendSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * GET /api/system
 * Returns a point-in-time snapshot of host CPU, RAM, disk, and service status.
 */
router.get('/', async (_req, res, next) => {
  try {
    const snapshot = await collectSystemMetrics();
    return res.json(snapshot);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/system/stream
 * Streams real-time server status metrics every 2 seconds via Server-Sent Events (SSE).
 */
router.get('/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;

  const unsubscribe = subscribeToSystemMetrics((snapshot) => {
    if (!closed) {
      sendSse(res, 'metrics', snapshot);
    }
  });

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded && !res.destroyed) {
      res.write(': keep-alive\n\n');
    }
  }, 15000);
  heartbeat.unref?.();

  req.on('close', () => {
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
  });

  try {
    const initial = getLastSystemSnapshot() ?? (await collectSystemMetrics());
    if (!closed) {
      sendSse(res, 'metrics', initial);
    }
  } catch (err) {
    if (!closed) {
      sendSse(res, 'error', { error: err.message || 'Failed to read server metrics.' });
    }
  }
});

export default router;
