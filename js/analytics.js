/**
 * Privacy-conscious GA4 events for the acquisition → learning funnel.
 *
 * Only the production GitHub Pages hostname sends events. Parameters are
 * allowlisted per event so question text, answers, names, API keys and
 * free-form input can never be forwarded to Google Analytics.
 */

export const PRODUCTION_HOSTNAME = 'kenta-matsuda.github.io';
export const SITE_ORIGIN = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study';
const ATTRIBUTION_STORAGE_KEY = 'asn_attribution_v1';

export const ANALYTICS_EVENTS = Object.freeze({
  exam_view: ['exam_id', 'locale'],
  resource_open: ['exam_id', 'resource_host'],
  quiz_start: ['exam_id', 'mode'],
  question_answered: ['exam_id', 'mode', 'is_correct'],
  quiz_complete: ['exam_id', 'mode', 'total', 'accuracy_pct'],
  share_click: ['method', 'exam_id', 'score_pct'],
  // ケースで学ぶ (js/caseLessonsUi.js)
  lesson_open: ['exam_id'],
  lesson_item_answered: ['exam_id', 'is_correct'],
  lesson_session_complete: ['exam_id', 'total', 'accuracy_pct'],
  // Share cards (docs/issues/share-cards.md): dialog opened → a share action finished.
  // card_type / source / method / action are fixed, low-cardinality identifiers.
  share_open: ['card_type', 'source'],
  share_complete: ['card_type', 'method'],
  share_prompt: ['card_type', 'action'],
  // Daily hub (js/dailyHub.js): the return-visit loop. Counts and booleans only.
  daily_bonus_claim: ['day', 'streak'],
  daily_question_answered: ['is_correct', 'exam_id'],
  daily_ritual_complete: ['streak'],
  calendar_reminder_add: ['method'],
  // Feedback pulse (docs/issues/feedback-pulse.md): ids and buckets only. What a
  // visitor writes is never an analytics parameter.
  pulse_rating: ['context', 'rating', 'exam_id', 'mode'],
  question_report: ['reason', 'exam_id', 'context'],
  feature_vote: ['feature_id'],
  nps_submit: ['score_bucket'],
  pulse_prompt: ['kind', 'action'],
  feedback_sent: ['source', 'category'],
  dojo_open: [],
  dojo_run: ['scenario_id'],
  dojo_complete: ['scenario_id', 'stars'],
});

const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
const CHANNEL_MEDIUM = Object.freeze({
  qiita: 'referral',
  zenn: 'referral',
  devto: 'referral',
  github: 'referral',
  x: 'social',
  twitter: 'social',
  newsletter: 'email',
  site: 'internal',
  // Link inside the daily calendar reminder a learner adds to their own calendar.
  calendar: 'reminder',
});

function cleanString(value, maxLength = 120) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLength);
}

function cleanParam(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  return cleanString(value);
}

/**
 * Keep only documented parameters for a known event.
 * Unknown events and unsupported values return null.
 */
export function sanitizeEventParams(eventName, params = {}) {
  const allowed = ANALYTICS_EVENTS[eventName];
  if (!allowed || !params || typeof params !== 'object') return null;
  const result = {};
  for (const key of allowed) {
    const value = cleanParam(params[key]);
    if (value !== undefined && value !== '') result[key] = value;
  }
  return result;
}

export function isAnalyticsEnabled({
  hostname = globalThis.location?.hostname,
  gtag = globalThis.gtag,
  force = globalThis.__ASN_ANALYTICS_TEST__ === true,
} = {}) {
  return (force || hostname === PRODUCTION_HOSTNAME) && typeof gtag === 'function';
}

/**
 * Build a campaign URL for an owned channel. The path is always confined to
 * this GitHub Pages site, even when a caller passes an absolute URL.
 */
export function buildCampaignUrl(pathname, { channel, campaign, content } = {}) {
  const source = cleanString(channel, 30).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(CHANNEL_MEDIUM, source)) {
    throw new Error(`Unsupported campaign channel: ${channel}`);
  }
  const campaignValue = cleanString(campaign, 80);
  const contentValue = cleanString(content, 80);
  if (!campaignValue || !contentValue) {
    throw new Error('campaign and content are required');
  }

  const base = new URL(`${SITE_ORIGIN}/`);
  let url;
  if (/^https?:\/\//i.test(String(pathname || ''))) {
    url = new URL(pathname);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) {
      throw new Error('Campaign URL must stay on this site');
    }
  } else {
    url = new URL(String(pathname || '/').replace(/^\/+/, ''), base);
  }
  url.searchParams.set('utm_source', source);
  url.searchParams.set('utm_medium', CHANNEL_MEDIUM[source]);
  url.searchParams.set('utm_campaign', campaignValue);
  url.searchParams.set('utm_content', contentValue);
  return url.toString();
}

/**
 * Keep only first-touch campaign fields and the referrer hostname. Full URLs,
 * query strings, email addresses and unknown fields are deliberately dropped.
 */
export function sanitizeAttribution(input = {}) {
  if (!input || typeof input !== 'object') return {};
  const result = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = cleanString(input[key], 100);
    if (value) result[key] = value;
  }

  let referrer = typeof input.referrer === 'string' ? input.referrer : '';
  if (!referrer && typeof input.referrer_host === 'string') {
    referrer = `https://${cleanString(input.referrer_host, 100)}/`;
  }
  if (referrer) {
    try {
      const url = new URL(referrer);
      if (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        url.hostname &&
        url.hostname !== PRODUCTION_HOSTNAME
      ) {
        result.referrer_host = url.hostname;
      }
    } catch {
      // Ignore malformed or non-URL referrers.
    }
  }
  return result;
}

function defaultStorage() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

/**
 * Create an isolated analytics instance. Tests can inject host, gtag and
 * storage; production uses the singleton returned by initGrowthAnalytics().
 */
export function createAnalytics({
  hostname = globalThis.location?.hostname,
  gtag = globalThis.gtag,
  storage = defaultStorage(),
  location = globalThis.location,
  referrer = globalThis.document?.referrer || '',
} = {}) {
  let attribution = null;

  function readStoredAttribution() {
    if (!storage) return null;
    try {
      const raw = storage.getItem(ATTRIBUTION_STORAGE_KEY);
      if (!raw) return null;
      return sanitizeAttribution(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  function captureAttribution() {
    if (attribution) return attribution;
    const stored = readStoredAttribution();
    if (stored) {
      attribution = stored;
      return attribution;
    }

    const params = new URLSearchParams(location?.search || '');
    const input = Object.fromEntries(params.entries());
    input.referrer = referrer;
    attribution = sanitizeAttribution(input);
    if (storage) {
      try {
        storage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      }
    }
    return attribution;
  }

  return {
    init() {
      captureAttribution();
    },
    getAttribution() {
      return { ...captureAttribution() };
    },
    track(eventName, params = {}) {
      const clean = sanitizeEventParams(eventName, params);
      if (!clean) return false;
      if (!isAnalyticsEnabled({ hostname, gtag })) return false;
      const payload = { ...captureAttribution(), ...clean };
      gtag('event', eventName, payload);
      return true;
    },
  };
}

let defaultAnalytics = null;

export function initGrowthAnalytics() {
  defaultAnalytics = createAnalytics();
  defaultAnalytics.init();
  return defaultAnalytics;
}

export function trackEvent(eventName, params = {}) {
  if (!defaultAnalytics) {
    defaultAnalytics = createAnalytics();
    defaultAnalytics.init();
  }
  return defaultAnalytics.track(eventName, params);
}