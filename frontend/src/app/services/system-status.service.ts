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
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connecting = false;

  connect(): void {
    if (this.eventSource || this.connecting || this.isPaused()) return;
    if (typeof EventSource === 'undefined') {
      this.refreshOnce();
      return;
    }

    this.connectionState.set('connecting');
    this.connecting = true;
    void this.openStream().finally(() => {
      this.connecting = false;
    });
  }

  /**
   * EventSource cannot send an Authorization header, so we exchange the long-lived
   * login token for a short-lived, stream-only token and put that in the URL.
   */
  private async fetchStreamToken(): Promise<string | null> {
    const token = getStoredAuthToken();
    if (!token) return null;
    try {
      const res = await fetch('/api/auth/stream-token', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { token?: string | null };
      return body?.token ?? null;
    } catch {
      return null;
    }
  }

  private scheduleReconnect(delayMs = 5000): void {
    if (this.reconnectTimer || this.isPaused()) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private async openStream(): Promise<void> {
    const streamToken = await this.fetchStreamToken();
    if (this.isPaused() || this.eventSource) return;

    const streamUrl = streamToken
      ? `${this.apiUrl}/stream?token=${encodeURIComponent(streamToken)}`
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
        const closed = source.readyState === EventSource.CLOSED;
        this.connectionState.set(closed ? 'offline' : 'connecting');
        if (closed) {
          // Browser gave up (e.g. stream token expired after a server restart):
          // reconnect with a fresh token.
          if (this.eventSource === source) this.eventSource = null;
          this.scheduleReconnect();
        }
      });
    };
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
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
