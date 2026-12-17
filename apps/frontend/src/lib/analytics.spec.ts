import { afterEach, describe, expect, it } from 'vitest';
import {
  initAnalytics,
  resetAnalyticsForTests,
  setAnalyticsOptOut,
  trackPageView,
} from './analytics';

const paq = () => (window as Window & { _paq?: unknown[][] })._paq;
const scripts = () => document.head.querySelectorAll('script[src$="matomo.js"]');
const config = { url: 'https://matomo.example/', siteId: '7', enabled: true };

afterEach(() => {
  resetAnalyticsForTests();
  setAnalyticsOptOut(false);
  scripts().forEach((s) => s.remove());
});

describe('analytics', () => {
  it('loads nothing without a site id', () => {
    initAnalytics({ ...config, siteId: null });
    trackPageView('/impressum', 'Impressum');

    expect(paq()).toBeUndefined();
    expect(scripts()).toHaveLength(0);
  });

  it('disables cookies before the first page view and loads the script once', () => {
    initAnalytics(config);
    initAnalytics(config);
    trackPageView('/impressum', 'Impressum');

    const commands = paq()!.map((c) => c[0]);
    expect(commands.indexOf('disableCookies')).toBeLessThan(commands.indexOf('trackPageView'));
    expect(paq()).toContainEqual(['setSiteId', '7']);
    expect(paq()).toContainEqual(['setCustomUrl', '/impressum']);
    expect(scripts()).toHaveLength(1);
  });

  it('sends no page view after opt-out', () => {
    initAnalytics(config);
    setAnalyticsOptOut(true);
    trackPageView('/impressum', 'Impressum');

    expect(paq()!.some((c) => c[0] === 'trackPageView')).toBe(false);
  });
});
