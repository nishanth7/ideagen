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

  function flushBootstrapRequests() {
    httpMock.expectOne('/api/auth/status').flush({
      authRequired: false,
      authenticated: true,
    });
    httpMock.expectOne('/api/ideas?sort=newest&page=1&limit=24').flush({
      ideas: [],
      total: 0,
      starredTotal: 0,
      page: 1,
      totalPages: 1,
      hasMore: false,
    });
    httpMock.expectOne('/api/one-liners').flush({ oneLiners: [] });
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
      nextNiche: 'Next Distinct Industry (AI)',
      provider: 'auto',
      isRunningNow: false,
      currentRunningNiche: null,
      lastRunAt: null,
      nextRunAt: null,
      lastNiche: null,
      lastIndustry: null,
      lastAiRationale: null,
      lastStatus: 'idle',
      lastError: null,
      runsCompleted: 0,
      searchEngine: 'free',
    });
  }

  it('should create the app and load initial ideas and usage', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    flushBootstrapRequests();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the PainPoint Radar header', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    flushBootstrapRequests();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('PainPoint Radar');
  });
});
