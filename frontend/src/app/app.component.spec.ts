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

    const ideasReq = httpMock.expectOne('http://localhost:5000/api/ideas');
    expect(ideasReq.request.method).toBe('GET');
    ideasReq.flush({ ideas: [] });

    const tavilyReq = httpMock.expectOne('http://localhost:5000/api/tavily-results');
    expect(tavilyReq.request.method).toBe('GET');
    tavilyReq.flush({ results: [] });

    const usageReq = httpMock.expectOne('http://localhost:5000/api/usage');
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

    const autoReq = httpMock.expectOne('http://localhost:5000/api/auto-radar');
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

    httpMock.expectOne('http://localhost:5000/api/ideas').flush({ ideas: [] });
    httpMock.expectOne('http://localhost:5000/api/tavily-results').flush({ results: [] });
    httpMock.expectOne('http://localhost:5000/api/usage').flush({
      tracked: {
        tavilyCreditsTotal: 0,
        geminiPromptTokensTotal: 0,
        geminiOutputTokensTotal: 0,
        geminiTotalTokensTotal: 0,
        totalScans: 0,
      },
      tavilyAccount: null,
    });
    httpMock.expectOne('http://localhost:5000/api/auto-radar').flush({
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
