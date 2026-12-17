// Selbst gehostetes Matomo, cookielos (kein Consent-Banner). Konstanten statt VITE_-Env,
// weil das Frontend-Image ohne Build-Args gebaut wird (vgl. external-links.ts).
export const MATOMO_URL = 'https://matomo.swuniverse.net/';
export const MATOMO_SITE_ID: string | null = '1';

const OPT_OUT_KEY = 'swu-analytics-opt-out';

type MatomoCommand = unknown[];
type MatomoWindow = Window & { _paq?: MatomoCommand[] };

export interface AnalyticsConfig {
  url: string;
  siteId: string | null;
  enabled: boolean;
}

const defaultConfig: AnalyticsConfig = {
  url: MATOMO_URL,
  siteId: MATOMO_SITE_ID,
  enabled: import.meta.env.PROD,
};

let active = false;

export function isAnalyticsOptedOut(): boolean {
  try {
    return localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAnalyticsOptOut(optOut: boolean): void {
  try {
    if (optOut) localStorage.setItem(OPT_OUT_KEY, '1');
    else localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    // Ohne localStorage bleibt der Opt-out nur für diese Sitzung unwirksam.
  }
}

export function initAnalytics(config: AnalyticsConfig = defaultConfig): void {
  if (active || !config.enabled || !config.siteId) return;
  active = true;
  const w = window as MatomoWindow;
  const paq = (w._paq = w._paq ?? []);
  paq.push(['disableCookies']);
  paq.push(['setDoNotTrack', true]);
  paq.push(['enableLinkTracking']);
  paq.push(['setTrackerUrl', `${config.url}matomo.php`]);
  paq.push(['setSiteId', config.siteId]);
  const script = document.createElement('script');
  script.async = true;
  script.src = `${config.url}matomo.js`;
  document.head.appendChild(script);
}

export function trackPageView(path: string, title: string): void {
  if (!active || isAnalyticsOptedOut()) return;
  const paq = (window as MatomoWindow)._paq;
  paq?.push(['setCustomUrl', path]);
  paq?.push(['setDocumentTitle', title]);
  paq?.push(['trackPageView']);
}

export function resetAnalyticsForTests(): void {
  active = false;
  delete (window as MatomoWindow)._paq;
}
