import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AiProviderChoice,
  AutoRadarStatus,
  DeleteIdeaResponse,
  DiscoveryModeChoice,
  IdeasResponse,
  ResearchResponse,
  ScanProgressEvent,
  SearchEngineChoice,
  TavilyResult,
  TavilyResultsResponse,
  ToggleBookmarkResponse,
  UsageSummary,
} from '../models/idea.model';

export interface StreamResearchCallbacks {
  onProgress: (event: ScanProgressEvent) => void;
  onTavilyResults?: (results: TavilyResult[]) => void;
  onComplete: (result: ResearchResponse) => void;
  onError: (message: string) => void;
  onAbort: () => void;
}

@Injectable({
  providedIn: 'root',
})
export class IdeaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5000/api';

  getIdeas(options?: { niche?: string; bookmarked?: boolean }): Observable<IdeasResponse> {
    let params = new HttpParams();
    if (options?.niche?.trim()) {
      params = params.set('niche', options.niche.trim());
    }
    if (options?.bookmarked) {
      params = params.set('bookmarked', 'true');
    }
    return this.http.get<IdeasResponse>(`${this.apiUrl}/ideas`, { params });
  }

  getUsage(): Observable<UsageSummary> {
    return this.http.get<UsageSummary>(`${this.apiUrl}/usage`);
  }

  getTavilyResults(niche?: string): Observable<TavilyResultsResponse> {
    let params = new HttpParams();
    if (niche?.trim()) {
      params = params.set('niche', niche.trim());
    }
    return this.http.get<TavilyResultsResponse>(`${this.apiUrl}/tavily-results`, {
      params,
    });
  }

  deleteTavilyResult(id: string): Observable<DeleteIdeaResponse> {
    return this.http.delete<DeleteIdeaResponse>(
      `${this.apiUrl}/tavily-results/${id}`
    );
  }

  getAutoRadarStatus(): Observable<AutoRadarStatus> {
    return this.http.get<AutoRadarStatus>(`${this.apiUrl}/auto-radar`);
  }

  updateAutoRadarConfig(payload: {
    enabled?: boolean;
    discoveryMode?: DiscoveryModeChoice;
    intervalMinutes?: number;
    niches?: string[];
    provider?: AiProviderChoice;
    searchEngine?: SearchEngineChoice;
    runImmediately?: boolean;
  }): Observable<AutoRadarStatus> {
    return this.http.patch<AutoRadarStatus>(`${this.apiUrl}/auto-radar`, payload);
  }

  runAutoRadarNow(): Observable<AutoRadarStatus> {
    return this.http.post<AutoRadarStatus>(`${this.apiUrl}/auto-radar/run-now`, {});
  }

  researchNiche(
    niche: string,
    provider: AiProviderChoice = 'auto',
    searchEngine: SearchEngineChoice = 'free'
  ): Observable<ResearchResponse> {
    return this.http.post<ResearchResponse>(`${this.apiUrl}/research`, {
      niche: niche.trim(),
      provider,
      searchEngine,
    });
  }

  /**
   * Streams real-time scan progress via SSE and returns an abort/stop callback.
   */
  streamResearch(
    niche: string,
    callbacks: StreamResearchCallbacks,
    provider: AiProviderChoice = 'auto',
    searchEngine: SearchEngineChoice = 'free'
  ): () => void {
    const controller = new AbortController();
    let aborted = false;

    const run = async () => {
      try {
        const response = await fetch(`${this.apiUrl}/research/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({ niche: niche.trim(), provider, searchEngine }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          let errorMsg = `Request failed (${response.status})`;
          try {
            const errJson = await response.json();
            if (errJson?.error) errorMsg = errJson.error;
          } catch {
            // Keep HTTP status fallback
          }
          callbacks.onError(errorMsg);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let completedOrErrored = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const parsed = this.parseSseFrame(frame);
            if (!parsed) continue;

            if (parsed.event === 'progress') {
              callbacks.onProgress(parsed.data as ScanProgressEvent);
            } else if (parsed.event === 'tavily_results') {
              const payload = parsed.data as { results?: TavilyResult[] };
              if (Array.isArray(payload?.results)) {
                callbacks.onTavilyResults?.(payload.results);
              }
            } else if (parsed.event === 'complete') {
              completedOrErrored = true;
              callbacks.onComplete(parsed.data as ResearchResponse);
            } else if (parsed.event === 'error') {
              completedOrErrored = true;
              const errData = parsed.data as { error?: string };
              callbacks.onError(errData?.error || 'Market scan failed.');
            }
          }
        }

        if (!completedOrErrored && !aborted) {
          callbacks.onError('Scan connection closed before completing.');
        }
      } catch (err: unknown) {
        if (aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          callbacks.onAbort();
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Market scan failed. Verify your backend server, MongoDB, Tavily, and Gemini API keys.';
        callbacks.onError(message);
      }
    };

    void run();

    return () => {
      if (!aborted) {
        aborted = true;
        controller.abort();
      }
    };
  }

  toggleBookmark(id: string): Observable<ToggleBookmarkResponse> {
    return this.http.patch<ToggleBookmarkResponse>(
      `${this.apiUrl}/ideas/${id}/bookmark`,
      {}
    );
  }

  deleteIdea(id: string): Observable<DeleteIdeaResponse> {
    return this.http.delete<DeleteIdeaResponse>(`${this.apiUrl}/ideas/${id}`);
  }

  private parseSseFrame(frame: string): { event: string; data: unknown } | null {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return null;

    try {
      return {
        event: eventName,
        data: JSON.parse(dataLines.join('\n')),
      };
    } catch {
      return null;
    }
  }
}
