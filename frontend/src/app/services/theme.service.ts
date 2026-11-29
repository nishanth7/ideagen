import { Injectable, effect, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly storageKey = 'painpoint-radar-theme';
  readonly isDark = signal<boolean>(this.resolveInitialTheme());

  constructor() {
    effect(() => {
      const dark = this.isDark();
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      try {
        localStorage.setItem(this.storageKey, dark ? 'dark' : 'light');
      } catch {
        // Ignore storage errors in restricted environments
      }
    });
  }

  toggle(): void {
    this.isDark.update((current) => !current);
  }

  private resolveInitialTheme(): boolean {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage access errors
    }
    return typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }
}
