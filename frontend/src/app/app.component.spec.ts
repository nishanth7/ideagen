import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create the app and load initial ideas and usage', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const ideasReq = httpMock.expectOne('/api/ideas');
    expect(ideasReq.request.method).toBe('GET');
    ideasReq.flush({ ideas: [] });

    const tavilyReq = httpMock.expectOne('/api/tavily-results');
    expect(tavilyReq.request.method).toBe('GET');
    tavilyReq.flush({ results: [] });

    const usageReq = httpMock.expectOne('/api/usage');
    expect(usageReq.request.method).toBe('GET');
    usageReq.flush({
      tracked: {
        tavilyCreditsTotal: 0,
        geminiPromptTokensTotal: 0,
        geminiOutputTokensTotal: 0,
        geminiTotalTokensTotal: 0,
        totalScans: 0,
      },
      tavilyAccount: null,
    });

    const autoReq = httpMock.expectOne('/api/auto-radar');
    expect(autoReq.request.method).toBe('GET');
    autoReq.flush({
      enabled: false,
      discoveryMode: 'ai-dynamic',
      intervalMinutes: 60,
      niches: ['Embedded / IoT'],
      recentAutoNiches: [],
      nextNiche: 'AI Dynamic Niche',
      provider: 'auto',
      isRunningNow: false,
      currentRunningNiche: null,
      lastRunAt: null,
      nextRunAt: null,
      lastNiche: null,
      lastAiRationale: null,
      lastStatus: 'idle',
      lastError: null,
      runsCompleted: 0,
      searchEngine: 'free',
    });

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the PainPoint Radar header', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/ideas').flush({ ideas: [] });
    httpMock.expectOne('/api/tavily-results').flush({ results: [] });
    httpMock.expectOne('/api/usage').flush({
      tracked: {
        tavilyCreditsTotal: 0,
        geminiPromptTokensTotal: 0,
        geminiOutputTokensTotal: 0,
        geminiTotalTokensTotal: 0,
        totalScans: 0,
      },
      tavilyAccount: null,
    });
    httpMock.expectOne('/api/auto-radar').flush({
      enabled: false,
      discoveryMode: 'ai-dynamic',
      intervalMinutes: 60,
      niches: ['Embedded / IoT'],
      recentAutoNiches: [],
      nextNiche: 'AI Dynamic Niche',
      provider: 'auto',
      isRunningNow: false,
      currentRunningNiche: null,
      lastRunAt: null,
      nextRunAt: null,
      lastNiche: null,
      lastAiRationale: null,
      lastStatus: 'idle',
      lastError: null,
      runsCompleted: 0,
      searchEngine: 'free',
    });

    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('PainPoint Radar');
  });
});
