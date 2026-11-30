import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';

const DEFAULT_SAMPLE_INTERVAL_MS = 2000;

let prevCpuSnapshot = readCpuTotals();
let prevProcCpuSnapshot = process.cpuUsage();
let prevProcTimestampMs = Date.now();
let lastSnapshot = null;

const subscribers = new Set();
let pollTimer = null;

function round1(value) {
  return Math.round(value * 10) / 10;
}

function clampPercent(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, round1(value)));
}

function readCpuTotals() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;

  for (const cpu of cpus) {
    const times = cpu.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }

  return { idle, total };
}

function computeCpuPercent(prev, curr) {
  const totalDelta = curr.total - prev.total;
  const idleDelta = curr.idle - prev.idle;
  if (totalDelta <= 0) return 0;
  return clampPercent(((totalDelta - idleDelta) / totalDelta) * 100);
}

async function readDiskMetrics(targetPath = process.cwd()) {
  try {
    const stats = await fs.statfs(targetPath);
    const blockSize = Number(stats.bsize) || 4096;
    const totalBytes = Number(stats.blocks) * blockSize;
    const freeBytes = Number(stats.bavail) * blockSize;
    const usedBytes = Math.max(0, (Number(stats.blocks) - Number(stats.bfree)) * blockSize);
    const usagePercent = totalBytes > 0 ? clampPercent((usedBytes / totalBytes) * 100) : 0;

    return {
      mount: path.parse(targetPath).root || targetPath,
      totalBytes,
      usedBytes,
      freeBytes,
      usagePercent,
    };
  } catch {
    return null;
  }
}

function getMongoStateLabel() {
  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

/**
 * Collects a real-time snapshot of host CPU, RAM, disk, Node runtime, and MongoDB health.
 */
export async function collectSystemMetrics() {
  const cpus = os.cpus();
  const cores = cpus.length || 1;
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';

  const currCpuSnapshot = readCpuTotals();
  const cpuUsagePercent = computeCpuPercent(prevCpuSnapshot, currCpuSnapshot);
  prevCpuSnapshot = currCpuSnapshot;

  const nowMs = Date.now();
  const elapsedMs = Math.max(1, nowMs - prevProcTimestampMs);
  const procDelta = process.cpuUsage(prevProcCpuSnapshot);
  prevProcCpuSnapshot = process.cpuUsage();
  prevProcTimestampMs = nowMs;

  const procCpuPercent = clampPercent(
    ((procDelta.user + procDelta.system) / 1000 / (elapsedMs * cores)) * 100
  );

  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
  const memUsagePercent =
    totalMemBytes > 0 ? clampPercent((usedMemBytes / totalMemBytes) * 100) : 0;

  const procMem = process.memoryUsage();
  const disk = await readDiskMetrics();
  const loadAvg = os.loadavg().map((v) => round1(v));

  const snapshot = {
    timestamp: new Date(nowMs).toISOString(),
    cpu: {
      usagePercent: cpuUsagePercent,
      processPercent: procCpuPercent,
      cores,
      model: cpuModel,
      loadAvg,
    },
    memory: {
      totalBytes: totalMemBytes,
      usedBytes: usedMemBytes,
      freeBytes: freeMemBytes,
      usagePercent: memUsagePercent,
      processRssBytes: procMem.rss,
      processHeapUsedBytes: procMem.heapUsed,
      processHeapTotalBytes: procMem.heapTotal,
    },
    disk,
    system: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      release: os.release(),
      uptimeSeconds: Math.floor(os.uptime()),
      processUptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
    },
    services: {
      mongoState: getMongoStateLabel(),
    },
  };

  lastSnapshot = snapshot;
  return snapshot;
}

async function broadcastSample() {
  if (subscribers.size === 0) return;
  try {
    const snapshot = await collectSystemMetrics();
    for (const listener of subscribers) {
      try {
        listener(snapshot);
      } catch {
        // Ignore individual listener errors; stream cleanup removes closed clients.
      }
    }
  } catch (err) {
    console.error('[SystemMetrics] Failed to collect metrics:', err.message);
  }
}

/**
 * Subscribes a listener to shared periodic system metric updates and returns an unsubscribe function.
 */
export function subscribeToSystemMetrics(
  listener,
  intervalMs = DEFAULT_SAMPLE_INTERVAL_MS
) {
  subscribers.add(listener);

  if (!pollTimer) {
    pollTimer = setInterval(broadcastSample, intervalMs);
    pollTimer.unref?.();
  }

  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };
}

export function getLastSystemSnapshot() {
  return lastSnapshot;
}
