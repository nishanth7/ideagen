import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AiProviderChoice,
  AuthLoginResponse,
  AuthStatusResponse,
  AutoRadarHistoryResponse,
  AutoRadarStatus,
  DeleteIdeaResponse,
  DeleteReason,
  PreferenceSummary,
  VaultSortChoice,
  DiscoveryModeChoice,
  GenerateOneLinersResponse,
  IdeasResponse,
  OneLinerIdea,
  OneLinersResponse,
  ResearchCompetitorsResponse,
  ResearchDepthChoice,
  ResearchResponse,
  ScanProgressEvent,
  SearchEngineChoice,
  TavilyResult,
  TavilyResultsResponse,
  ToggleBookmarkResponse,
  UsageSummary,
} from '../models/idea.model';
import { AUTH_TOKEN_STORAGE_KEY, getStoredAuthToken } from './auth.interceptor';

export interface StreamResearchCallbacks {
  onProgress: (event: ScanProgressEvent) => void;
  onTavilyResults?: (results: TavilyResult[]) => void;
  onComplete: (result: ResearchResponse) => void;
  onError: (message: string) => void;
  onAbort: () => void;
}

export interface IdeaQueryOptions {
  niche?: string;
  bookmarked?: boolean;
  q?: string;
  minScore?: number;
  minTotalScore?: number;
  minReach?: number;
  verified?: boolean;
  hasPaymentProof?: boolean;
  minSources?: number;
  sort?: VaultSortChoice;
  page?: number;
  limit?: number;
}

@Injectable({
  providedIn: 'root',
})
export class IdeaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api';

  getAuthStatus(): Observable<AuthStatusResponse> {
    return this.http.get<AuthStatusResponse>(`${this.apiUrl}/auth/status`);
  }

  loginWithPasscode(passcode: string): Observable<AuthLoginResponse> {
    return this.http.post<AuthLoginResponse>(`${this.apiUrl}/auth/login`, {
      passcode,
    });
  }

  saveAuthToken(token: string | null): void {
    try {
      if (token) {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  getIdeas(options?: IdeaQueryOptions): Observable<IdeasResponse> {
    let params = new HttpParams();
    if (options?.niche?.trim()) {
      params = params.set('niche', options.niche.trim());
    }
    if (options?.bookmarked) {
      params = params.set('bookmarked', 'true');
    }
    if (options?.q?.trim()) {
      params = params.set('q', options.q.trim());
    }
    if (options?.minScore && options.minScore > 0) {
      params = params.set('minScore', String(options.minScore));
    }
    if (options?.minTotalScore && options.minTotalScore >= 5) {
      params = params.set('minTotalScore', String(options.minTotalScore));
    }
    if (options?.minReach && options.minReach > 0) {
      params = params.set('minReach', String(options.minReach));
    }
    if (options?.verified) {
      params = params.set('verified', 'true');
    }
    if (options?.hasPaymentProof) {
      params = params.set('hasPaymentProof', 'true');
    }
    if (options?.minSources && options.minSources >= 2) {
      params = params.set('minSources', String(options.minSources));
    }
    if (options?.sort) {
      params = params.set('sort', options.sort);
    }
    if (options?.page) {
      params = params.set('page', String(options.page));
    }
    if (options?.limit) {
      params = params.set('limit', String(options.limit));
    }
    return this.http.get<IdeasResponse>(`${this.apiUrl}/ideas`, { params });
  }

  deleteLowScoreIdeas(maxScore = 6): Observable<{ deletedCount: number }> {
    const params = new HttpParams().set('maxScore', String(maxScore));
    return this.http.delete<{ deletedCount: number }>(`${this.apiUrl}/ideas/bulk/low-score`, { params });
  }

  deleteUnstarredIdeas(): Observable<{ deletedCount: number }> {
    return this.http.delete<{ deletedCount: number }>(`${this.apiUrl}/ideas/bulk/unstarred`);
  }

  getUsage(): Observable<UsageSummary> {
    return this.http.get<UsageSummary>(`${this.apiUrl}/usage`);
  }

  getTavilyResults(niche?: string, q?: string): Observable<TavilyResultsResponse> {
    let params = new HttpParams();
    if (niche?.trim()) {
      params = params.set('niche', niche.trim());
    }
    if (q?.trim()) {
      params = params.set('q', q.trim());
    }
    return this.http.get<TavilyResultsResponse>(`${this.apiUrl}/tavily-results`, {
      params,
    });
  }

  deleteTavilyResult(id: string): Observable<DeleteIdeaResponse> {
    return this.http.delete<DeleteIdeaResponse>(`${this.apiUrl}/tavily-results/${id}`);
  }

  getAutoRadarStatus(): Observable<AutoRadarStatus> {
    return this.http.get<AutoRadarStatus>(`${this.apiUrl}/auto-radar`);
  }

  getAutoRadarHistory(limit = 20): Observable<AutoRadarHistoryResponse> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http.get<AutoRadarHistoryResponse>(`${this.apiUrl}/auto-radar/history`, { params });
  }

  updateAutoRadarConfig(payload: {
    enabled?: boolean;
    discoveryMode?: DiscoveryModeChoice;
    useAi?: boolean;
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
    searchEngine: SearchEngineChoice = 'free',
    researchDepth: ResearchDepthChoice = 'deep'
  ): Observable<ResearchResponse> {
    return this.http.post<ResearchResponse>(`${this.apiUrl}/research`, {
      niche: niche.trim(),
      provider,
      searchEngine,
      researchDepth,
    });
  }

  /**
   * Streams real-time scan progress via SSE and returns an abort/stop callback.
   */
  streamResearch(
    niche: string,
    callbacks: StreamResearchCallbacks,
    provider: AiProviderChoice = 'auto',
    searchEngine: SearchEngineChoice = 'free',
    researchDepth: ResearchDepthChoice = 'deep'
  ): () => void {
    const controller = new AbortController();
    let aborted = false;

    const run = async () => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        };
        const token = getStoredAuthToken();
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const response = await fetch(`${this.apiUrl}/research/stream`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ niche: niche.trim(), provider, searchEngine, researchDepth }),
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
            : 'Market scan failed. Verify your backend server, MongoDB, and AI provider settings.';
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
    return this.http.patch<ToggleBookmarkResponse>(`${this.apiUrl}/ideas/${id}/bookmark`, {});
  }

  deleteIdea(id: string, reason: DeleteReason | null = null): Observable<DeleteIdeaResponse> {
    const params = reason ? new HttpParams().set('reason', reason) : undefined;
    return this.http.delete<DeleteIdeaResponse>(`${this.apiUrl}/ideas/${id}`, { params });
  }

  /** Fire-and-forget UI signal used for preference learning. */
  recordFeedback(type: 'details_open' | 'source_click', ideaId: string, url?: string): void {
    this.http.post(`${this.apiUrl}/feedback`, { type, ideaId, url }).subscribe({ error: () => {} });
  }

  getPreferences(): Observable<PreferenceSummary> {
    return this.http.get<PreferenceSummary>(`${this.apiUrl}/preferences`);
  }

  recomputePreferences(): Observable<PreferenceSummary> {
    return this.http.post<PreferenceSummary>(`${this.apiUrl}/preferences/recompute`, {});
  }

  resetPreferences(): Observable<PreferenceSummary> {
    return this.http.delete<PreferenceSummary>(`${this.apiUrl}/preferences`);
  }

  researchIdeaCompetitors(
    id: string,
    provider: AiProviderChoice = 'auto',
    searchEngine: SearchEngineChoice = 'free'
  ): Observable<ResearchCompetitorsResponse> {
    return this.http.post<ResearchCompetitorsResponse>(`${this.apiUrl}/ideas/${id}/competitors`, {
      provider,
      searchEngine,
    });
  }

  getOneLiners(options?: { q?: string; bookmarked?: boolean }): Observable<OneLinersResponse> {
    let params = new HttpParams();
    if (options?.q?.trim()) {
      params = params.set('q', options.q.trim());
    }
    if (options?.bookmarked) {
      params = params.set('bookmarked', 'true');
    }
    return this.http.get<OneLinersResponse>(`${this.apiUrl}/one-liners`, { params });
  }

  generateOneLiners(payload: {
    focus?: string;
    starredOnly?: boolean;
    provider?: AiProviderChoice;
  }): Observable<GenerateOneLinersResponse> {
    return this.http.post<GenerateOneLinersResponse>(`${this.apiUrl}/one-liners/generate`, payload);
  }

  toggleOneLinerBookmark(id: string): Observable<{ oneLiner: OneLinerIdea }> {
    return this.http.patch<{ oneLiner: OneLinerIdea }>(`${this.apiUrl}/one-liners/${id}/bookmark`, {});
  }

  deleteOneLiner(id: string): Observable<DeleteIdeaResponse> {
    return this.http.delete<DeleteIdeaResponse>(`${this.apiUrl}/one-liners/${id}`);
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
