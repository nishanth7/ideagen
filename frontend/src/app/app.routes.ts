import { Routes } from '@angular/router';

export interface NavItem {
  path: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  { label: 'Overview', items: [{ path: '/dashboard', label: 'Dashboard', icon: 'dashboard' }] },
  {
    label: 'Research',
    items: [
      { path: '/discover', label: 'Discover', icon: 'search' },
      { path: '/auto-radar', label: 'Auto-Radar', icon: 'radar' },
      { path: '/signals', label: 'Signals', icon: 'signals' },
    ],
  },
  {
    label: 'Vault',
    items: [
      { path: '/ideas', label: 'All ideas', icon: 'bulb' },
      { path: '/starred', label: 'Starred', icon: 'star' },
      { path: '/one-liners', label: 'One-liners', icon: 'lines' },
    ],
  },
  {
    label: 'Intelligence',
    items: [{ path: '/insights', label: 'Insights', icon: 'sparkles' }],
  },
  { label: 'System', items: [{ path: '/settings', label: 'Settings', icon: 'settings' }] },
];

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard · PainPoint Radar',
    data: { title: 'Dashboard', subtitle: 'Your opportunity pipeline at a glance' },
    loadComponent: () => import('./pages/dashboard.page').then((m) => m.DashboardPage),
  },
  {
    path: 'discover',
    title: 'Discover · PainPoint Radar',
    data: { title: 'Discover', subtitle: 'Scan a niche for evidence-backed pain points' },
    loadComponent: () => import('./pages/discover.page').then((m) => m.DiscoverPage),
  },
  {
    path: 'auto-radar',
    title: 'Auto-Radar · PainPoint Radar',
    data: { title: 'Auto-Radar', subtitle: 'Scheduled, hands-off discovery' },
    loadComponent: () => import('./pages/auto-radar.page').then((m) => m.AutoRadarPage),
  },
  {
    path: 'signals',
    title: 'Signals · PainPoint Radar',
    data: { title: 'Signals', subtitle: 'Raw threads and reviews captured by scans' },
    loadComponent: () => import('./pages/signals.page').then((m) => m.SignalsPage),
  },
  {
    path: 'ideas',
    title: 'All ideas · PainPoint Radar',
    data: { title: 'All ideas', subtitle: 'Every opportunity in your vault', scope: 'all' },
    loadComponent: () => import('./pages/ideas.page').then((m) => m.IdeasPage),
  },
  {
    path: 'starred',
    title: 'Starred · PainPoint Radar',
    data: { title: 'Starred', subtitle: 'Your shortlist', scope: 'starred' },
    loadComponent: () => import('./pages/ideas.page').then((m) => m.IdeasPage),
  },
  {
    path: 'one-liners',
    title: 'One-liners · PainPoint Radar',
    data: { title: 'One-liners', subtitle: 'Vault ideas distilled into single-line pitches' },
    loadComponent: () => import('./pages/one-liners.page').then((m) => m.OneLinersPage),
  },
  {
    path: 'insights',
    title: 'Insights · PainPoint Radar',
    data: { title: 'Insights', subtitle: 'What the radar learned from your actions' },
    loadComponent: () => import('./pages/insights.page').then((m) => m.InsightsPage),
  },
  {
    path: 'settings',
    title: 'Settings · PainPoint Radar',
    data: { title: 'Settings', subtitle: 'Providers, usage and server health' },
    loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage),
  },
  { path: '**', redirectTo: 'dashboard' },
];
