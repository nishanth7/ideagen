export type StreamConnectionState = 'connecting' | 'live' | 'paused' | 'offline';

export interface CpuMetrics {
  usagePercent: number;
  processPercent: number;
  cores: number;
  model: string;
  loadAvg: number[];
}

export interface MemoryMetrics {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usagePercent: number;
  processRssBytes: number;
  processHeapUsedBytes: number;
  processHeapTotalBytes: number;
}

export interface DiskMetrics {
  mount: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usagePercent: number;
}

export interface SystemRuntimeInfo {
  hostname: string;
  platform: string;
  arch: string;
  release: string;
  uptimeSeconds: number;
  processUptimeSeconds: number;
  nodeVersion: string;
}

export interface ServiceHealthInfo {
  mongoState: 'connected' | 'connecting' | 'disconnecting' | 'disconnected';
}

export interface SystemMetricsSnapshot {
  timestamp: string;
  cpu: CpuMetrics;
  memory: MemoryMetrics;
  disk: DiskMetrics | null;
  system: SystemRuntimeInfo;
  services: ServiceHealthInfo;
}
