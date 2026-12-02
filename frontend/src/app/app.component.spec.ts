import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';

describe('AppComponent (shell)', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  function flushBootstrap(): void {
    httpMock.expectOne('/api/auth/status').flush({ authRequired: false, authenticated: true });
    // Answer the remaining workspace requests with minimal, well-formed payloads.
    const replies: Array<[RegExp, object | null]> = [
      [/\/api\/ideas/, { ideas: [], total: 0, starredTotal: 0, page: 1, hasMore: false }],
      [/\/api\/one-liners/, { oneLiners: [] }],
      [/\/api\/tavily-results/, { results: [] }],
      [/\/api\/preferences/, null],
      [/.*/, {}],
    ];
    for (const req of httpMock.match(() => true)) {
      const body = replies.find(([re]) => re.test(req.request.url))![1];
      req.flush(body);
    }
  }

  it('renders the sidebar navigation once access is confirmed', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    flushBootstrap();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.sidebar-brand strong')?.textContent).toContain('PainPoint Radar');
    const labels = Array.from(el.querySelectorAll('.sidebar .nav-label')).map((n) => n.textContent?.trim());
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Starred');
    expect(labels).toContain('Insights');
  });

  it('shows the passcode screen when the workspace is locked', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/auth/status').flush({ authRequired: true, authenticated: false });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.login-card')).toBeTruthy();
    expect(el.querySelector('.sidebar')).toBeNull();
  });
});
