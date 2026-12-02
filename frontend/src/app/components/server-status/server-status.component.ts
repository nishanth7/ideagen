import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  computed,
  inject,
} from '@angular/core';
import { SystemStatusService } from '../../services/system-status.service';

export type ServerStatusViewMode = 'pill' | 'panel';

@Component({
  selector: 'app-server-status',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './server-status.component.html',
  styleUrl: './server-status.component.scss',
})
export class ServerStatusComponent implements OnInit {
  readonly systemStatus = inject(SystemStatusService);

  @Input() mode: ServerStatusViewMode = 'panel';
  @Input() expanded = false;
  /** Show the Hide button (off when the panel is the page content). */
  @Input() collapsible = true;
  @Output() toggleExpand = new EventEmitter<void>();

  readonly metrics = this.systemStatus.metrics;
  readonly history = this.systemStatus.history;
  readonly connectionState = this.systemStatus.connectionState;
  readonly isPaused = this.systemStatus.isPaused;

  readonly cpuSparkline = computed(() =>
    this.buildSparklinePoints(this.history().map((item) => item.cpu.usagePercent))
  );

  readonly ramSparkline = computed(() =>
    this.buildSparklinePoints(this.history().map((item) => item.memory.usagePercent))
  );

  readonly statusLabel = computed(() => {
    switch (this.connectionState()) {
      case 'live':
        return 'Live';
      case 'paused':
        return 'Paused';
      case 'offline':
        return 'Offline';
      default:
        return 'Connecting';
    }
  });

  ngOnInit(): void {
    this.systemStatus.connect();
  }

  onToggleStream(): void {
    if (this.isPaused()) {
      this.systemStatus.resume();
    } else {
      this.systemStatus.pause();
    }
  }

  onRefreshNow(): void {
    this.systemStatus.refreshOnce();
  }

  getSeverity(percent: number | null | undefined): 'healthy' | 'warn' | 'critical' {
    const value = percent ?? 0;
    if (value >= 90) return 'critical';
    if (value >= 70) return 'warn';
    return 'healthy';
  }

  formatBytes(bytes: number | null | undefined): string {
    if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
      return '—';
    }
    const gb = bytes / 1024 ** 3;
    if (gb >= 1) {
      return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
    }
    const mb = bytes / 1024 ** 2;
    return `${mb.toFixed(0)} MB`;
  }

  formatUptime(totalSeconds: number | null | undefined): string {
    if (totalSeconds === null || totalSeconds === undefined || totalSeconds < 0) {
      return '—';
    }
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);

    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  }

  private buildSparklinePoints(values: number[]): string {
    if (values.length === 0) return '';
    const width = 120;
    const height = 28;
    const padY = 3;
    const usableHeight = height - padY * 2;

    if (values.length === 1) {
      const y = height - padY - (Math.min(100, Math.max(0, values[0])) / 100) * usableHeight;
      return `0,${y.toFixed(1)} ${width},${y.toFixed(1)}`;
    }

    return values
      .map((val, idx) => {
        const x = (idx / (values.length - 1)) * width;
        const clamped = Math.min(100, Math.max(0, val));
        const y = height - padY - (clamped / 100) * usableHeight;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }
}
