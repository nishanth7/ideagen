import { HttpClient } from '@angular/common/http';
import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import {
  StreamConnectionState,
  SystemMetricsSnapshot,
} from '../models/system-metrics.model';
import { getStoredAuthToken } from './auth.interceptor';

const MAX_HISTORY_POINTS = 30;

@Injectable({
  providedIn: 'root',
})
export class SystemStatusService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly ngZone = inject(NgZone);
  private readonly apiUrl = '/api/system';

  readonly metrics = signal<SystemMetricsSnapshot | null>(null);
  readonly history = signal<SystemMetricsSnapshot[]>([]);
  readonly connectionState = signal<StreamConnectionState>('connecting');
  readonly isPaused = signal(false);

  private eventSource: EventSource | null = null;

  connect(): void {
    if (this.eventSource || this.isPaused()) return;
    if (typeof EventSource === 'undefined') {
      this.refreshOnce();
      return;
    }

    this.connectionState.set('connecting');
    const token = getStoredAuthToken();
    const streamUrl = token
      ? `${this.apiUrl}/stream?token=${encodeURIComponent(token)}`
      : `${this.apiUrl}/stream`;
    const source = new EventSource(streamUrl);
    this.eventSource = source;

    source.onopen = () => {
      this.ngZone.run(() => {
        if (!this.isPaused()) {
          this.connectionState.set('live');
        }
      });
    };

    source.addEventListener('metrics', (event: MessageEvent) => {
      try {
        const snapshot = JSON.parse(event.data) as SystemMetricsSnapshot;
        this.ngZone.run(() => {
          this.connectionState.set('live');
          this.pushSnapshot(snapshot);
        });
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.onerror = () => {
      this.ngZone.run(() => {
        if (this.isPaused()) return;
        this.connectionState.set(
          source.readyState === EventSource.CLOSED ? 'offline' : 'connecting'
        );
      });
    };
  }

  disconnect(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  pause(): void {
    this.isPaused.set(true);
    this.disconnect();
    this.connectionState.set('paused');
  }

  resume(): void {
    this.isPaused.set(false);
    this.connect();
  }

  refreshOnce(): void {
    this.http.get<SystemMetricsSnapshot>(this.apiUrl).subscribe({
      next: (snapshot) => {
        this.pushSnapshot(snapshot);
        if (!this.isPaused() && !this.eventSource) {
          this.connectionState.set('live');
        }
      },
      error: () => {
        if (!this.isPaused()) {
          this.connectionState.set('offline');
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.disconnect();
  }

  private pushSnapshot(snapshot: SystemMetricsSnapshot): void {
    this.metrics.set(snapshot);
    this.history.update((prev) => {
      const next = [...prev, snapshot];
      return next.length > MAX_HISTORY_POINTS
        ? next.slice(next.length - MAX_HISTORY_POINTS)
        : next;
    });
  }
}
