import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { NAV_GROUPS } from './app.routes';
import { IconComponent } from './components/icon/icon.component';
import { ServerStatusComponent } from './components/server-status/server-status.component';
import { WorkspaceStore } from './services/workspace.store';
import { ThemeService } from './services/theme.service';

interface PageMeta {
  title: string;
  subtitle: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    ServerStatusComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  readonly ws = inject(WorkspaceStore);
  readonly themeService = inject(ThemeService);
  readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly navGroups = NAV_GROUPS;
  readonly navOpen = signal(false);
  readonly passcode = signal('');

  readonly bottomNav = [
    { path: '/dashboard', label: 'Home', icon: 'dashboard' },
    { path: '/discover', label: 'Discover', icon: 'search' },
    { path: '/ideas', label: 'Ideas', icon: 'bulb' },
    { path: '/starred', label: 'Starred', icon: 'star' },
  ];

  readonly page = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => this.readPageMeta())
    ),
    { initialValue: { title: '', subtitle: '' } as PageMeta }
  );

  /** Small numeric badges shown next to nav items. */
  readonly navBadges = computed<Record<string, number | null>>(() => ({
    '/ideas': this.ws.allIdeasCount() || null,
    '/starred': this.ws.starredTotalCount() || null,
    '/one-liners': this.ws.oneLiners().length || null,
    '/signals': this.ws.tavilyResults().length || null,
  }));

  ngOnInit(): void {
    this.ws.checkAuthAndBootstrap();
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.navOpen.set(false));
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.ws.pendingDeleteId()) this.ws.cancelDelete();
    else this.navOpen.set(false);
  }

  toggleNav(): void {
    this.navOpen.update((v) => !v);
  }

  unlock(): void {
    this.ws.unlock(this.passcode(), () => this.passcode.set(''));
  }

  navStatus(path: string): 'live' | 'on' | null {
    if (path === '/discover' && this.ws.isScanning()) return 'live';
    if (path === '/auto-radar') {
      const ar = this.ws.autoRadar();
      if (ar?.isRunningNow) return 'live';
      if (ar?.enabled) return 'on';
    }
    return null;
  }

  private readPageMeta(): PageMeta {
    let r = this.route;
    while (r.firstChild) r = r.firstChild;
    const data = r.snapshot.data ?? {};
    return { title: data['title'] ?? '', subtitle: data['subtitle'] ?? '' };
  }
}
