import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  initAnalytics,
  isAnalyticsHost,
  PAGE_VIEW_DELAY_MS,
  schedulePageView,
  resetAnalyticsForTests,
  setAnalyticsOptOut,
  trackPageView,
} from './analytics';

const paq = () => (window as Window & { _paq?: unknown[][] })._paq;
const scripts = () => document.head.querySelectorAll('script[src$="matomo.js"]');
const config = { url: 'https://matomo.example/', siteId: '7', enabled: true };

afterEach(() => {
  vi.useRealTimers();
  resetAnalyticsForTests();
  setAnalyticsOptOut(false);
  scripts().forEach((s) => s.remove());
});

describe('analytics', () => {
  it('is limited to the production host', () => {
    expect(isAnalyticsHost('swuniverse.net')).toBe(true);
    expect(isAnalyticsHost('dev.swuniverse.net')).toBe(false);
  });

  it('loads nothing without a site id', () => {
    initAnalytics({ ...config, siteId: null });
    trackPageView('/impressum');

    expect(paq()).toBeUndefined();
    expect(scripts()).toHaveLength(0);
  });

  it('disables cookies before the first page view and loads the script once', () => {
    initAnalytics(config);
    initAnalytics(config);
    trackPageView('/impressum');

    const commands = paq()!.map((c) => c[0]);
    expect(commands.indexOf('disableCookies')).toBeLessThan(commands.indexOf('trackPageView'));
    expect(paq()).toContainEqual(['setSiteId', '7']);
    expect(paq()).toContainEqual(['setCustomUrl', '/impressum']);
    expect(scripts()).toHaveLength(1);
  });

  it('sends no page view after opt-out', () => {
    initAnalytics(config);
    setAnalyticsOptOut(true);
    trackPageView('/impressum');

    expect(paq()!.some((c) => c[0] === 'trackPageView')).toBe(false);
  });

  it('sends the title the page set after navigation, not the previous one', () => {
    vi.useFakeTimers();
    initAnalytics(config);
    document.title = 'Kolonien · Star Wars Universe';
    schedulePageView('/impressum');
    document.title = 'Impressum · Star Wars Universe';
    vi.advanceTimersByTime(PAGE_VIEW_DELAY_MS);

    expect(paq()).toContainEqual(['setDocumentTitle', 'Impressum · Star Wars Universe']);
  });

  it('drops a page view that is left before it is sent', () => {
    vi.useFakeTimers();
    initAnalytics(config);
    const cancel = schedulePageView('/');
    cancel();
    vi.advanceTimersByTime(PAGE_VIEW_DELAY_MS);

    expect(paq()!.some((c) => c[0] === 'trackPageView')).toBe(false);
  });
});
