import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ANALYTICS_EVENTS,
  isAnalyticsEnabled,
  sanitizeEventParams,
  buildCampaignUrl,
  sanitizeAttribution,
  createAnalytics,
} from '../js/analytics.js';

const PRODUCTION = 'kenta-matsuda.github.io';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test.describe('growth analytics contract', () => {
  test('sends only on the production hostname with gtag available', () => {
    expect(isAnalyticsEnabled({ hostname: PRODUCTION, gtag: () => {} })).toBe(true);
    expect(isAnalyticsEnabled({ hostname: 'localhost', gtag: () => {} })).toBe(false);
    expect(isAnalyticsEnabled({ hostname: PRODUCTION, gtag: undefined })).toBe(false);
  });

  test('allows only documented events and primitive, non-PII parameters', () => {
    expect(Object.keys(ANALYTICS_EVENTS).sort()).toEqual([
      'daily_bonus_claim', 'daily_question_answered',
      'dojo_complete', 'dojo_open', 'dojo_run', 'exam_view',
      'feature_vote', 'feedback_sent', 'lesson_item_answered', 'lesson_open',
      'lesson_session_complete', 'nps_submit', 'pulse_prompt', 'pulse_rating',
      'question_answered', 'question_report', 'quiz_complete', 'quiz_start', 'resource_open',
      'share_click', 'share_complete', 'share_open', 'share_prompt',
    ]);
    // Feedback pulse events carry ids and buckets only — never what a visitor wrote.
    expect(sanitizeEventParams('question_report', {
      reason: 'wrong_answer', exam_id: 'saa-c03', context: 'explanation', note: 'free text', question: 'secret text',
    })).toEqual({ reason: 'wrong_answer', exam_id: 'saa-c03', context: 'explanation' });
    expect(sanitizeEventParams('nps_submit', { score_bucket: 'promoter', reason: 'free text' }))
      .toEqual({ score_bucket: 'promoter' });
    expect(sanitizeEventParams('question_answered', {
      exam_id: 'clf-c02', mode: 'single', is_correct: true, question: 'secret text', user_answer: 2,
    })).toEqual({ exam_id: 'clf-c02', mode: 'single', is_correct: true });
    expect(sanitizeEventParams('unknown_event', { exam_id: 'clf-c02' })).toBeNull();
  });

  test('builds safe UTM links and rejects unknown channels', () => {
    const url = new URL(buildCampaignUrl('/exams/saa-c03/', {
      channel: 'qiita', campaign: 'saa-c03-roadmap', content: 'article-a',
    }));
    expect(url.origin + url.pathname).toBe('https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study/exams/saa-c03/');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      utm_source: 'qiita',
      utm_medium: 'referral',
      utm_campaign: 'saa-c03-roadmap',
      utm_content: 'article-a',
    });
    expect(() => buildCampaignUrl('/', { channel: 'unknown', campaign: 'x', content: 'y' })).toThrow();
  });

  test('keeps only allowlisted first-touch attribution values', () => {
    expect(sanitizeAttribution({
      utm_source: 'qiita', utm_medium: 'referral', utm_campaign: 'launch', utm_content: 'a',
      email: 'person@example.com', free_text: 'secret', referrer: 'https://qiita.com/some/path?token=secret',
    })).toEqual({
      utm_source: 'qiita', utm_medium: 'referral', utm_campaign: 'launch', utm_content: 'a', referrer_host: 'qiita.com',
    });
  });

  test('captures first touch once per session and adds it to events', () => {
    const sent = [];
    const values = new Map();
    const storage = {
      getItem: (key) => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
    };
    const analytics = createAnalytics({
      hostname: PRODUCTION,
      gtag: (...args) => sent.push(args),
      storage,
      location: {
        search: '?utm_source=qiita&utm_medium=referral&utm_campaign=launch&utm_content=article-a&email=a@example.com',
        hostname: PRODUCTION,
      },
      referrer: 'https://qiita.com/user/items/abc?token=secret',
    });
    analytics.init();
    analytics.track('exam_view', { exam_id: 'clf-c02', locale: 'ja', email: 'a@example.com' });
    expect(sent[0].slice(0, 2)).toEqual(['event', 'exam_view']);
    expect(sent[0][2]).toMatchObject({
      exam_id: 'clf-c02', locale: 'ja', utm_source: 'qiita', utm_medium: 'referral',
      utm_campaign: 'launch', utm_content: 'article-a', referrer_host: 'qiita.com',
    });
    expect(JSON.stringify(sent)).not.toContain('person@example.com');
    expect(JSON.stringify(sent)).not.toContain('secret');

    const second = createAnalytics({
      hostname: PRODUCTION,
      gtag: (...args) => sent.push(args),
      storage,
      location: { search: '?utm_source=x&utm_medium=social&utm_campaign=other', hostname: PRODUCTION },
      referrer: '',
    });
    second.init();
    second.track('exam_view', { exam_id: 'saa-c03' });
    expect(sent[1][2].utm_source).toBe('qiita');
  });
});

test.describe('growth analytics browser wiring', () => {
  test('exam_view is sent after the page title names the exam', async ({ page }) => {
    await page.addInitScript(() => {
      window.__ASN_ANALYTICS_TEST__ = true;
      window.__examViews = [];
      window.gtag = (type, name, params) => {
        if (name === 'exam_view') window.__examViews.push([params.exam_id, document.title, location.hash]);
      };
      localStorage.setItem('asn_locale', 'en');
    });
    await page.goto('/#clf');
    await expect.poll(() => page.evaluate(() => window.__examViews.length)).toBe(1);
    await page.evaluate(() => { location.hash = '#saa'; });
    await expect.poll(() => page.evaluate(() => window.__examViews.length)).toBe(2);
    await page.evaluate(() => { location.hash = '#beginner'; });
    await expect.poll(() => page.evaluate(() => window.__examViews.length)).toBe(3);

    const [clf, saa, beginner] = await page.evaluate(() => window.__examViews);
    expect(clf).toEqual(['clf-c02', expect.stringContaining('Cloud Practitioner'), '#clf']);
    expect(saa).toEqual(['saa-c03', expect.stringContaining('Solutions Architect'), '#saa']);
    expect(beginner[0]).toBe('__beginner__');
    expect(beginner[1]).not.toContain('Solutions Architect');
  });

  test('emits exam, resource, quiz, answer, completion and share events without content', async ({ page }) => {
    await page.addInitScript(() => {
      window.__ASN_ANALYTICS_TEST__ = true;
      window.__analyticsEvents = [];
      window.gtag = (...args) => window.__analyticsEvents.push(args);
      const state = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      localStorage.setItem('asn_locale', 'en');
    });

    await page.goto('/?utm_source=qiita&utm_medium=referral&utm_campaign=test&utm_content=browser#clf');
    await page.waitForSelector('#siteTitle');
    await expect.poll(() => page.evaluate(() => window.__analyticsEvents.some((e) => e[1] === 'exam_view'))).toBe(true);

    const resource = page.locator('#contentArea a[href^="https://"]').first();
    await resource.evaluate((el) => {
      el.addEventListener('click', (event) => event.preventDefault(), { once: true });
      el.click();
    });
    await expect.poll(() => page.evaluate(() => window.__analyticsEvents.some((e) => e[1] === 'resource_open'))).toBe(true);

    await page.click('#dailyChallengeBtn');
    await page.waitForSelector('#quizQuestion:not(.hidden)', { timeout: 10000 });
    await expect.poll(() => page.evaluate(() => window.__analyticsEvents.some((e) => e[1] === 'quiz_start'))).toBe(true);
    for (let i = 0; i < 5; i += 1) {
      await page.locator('#quizChoices button').first().click();
      await expect(page.locator('#quizNextBtn')).toBeVisible();
      await page.click('#quizNextBtn');
    }
    await expect.poll(() => page.evaluate(() => window.__analyticsEvents.some((e) => e[1] === 'question_answered'))).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__analyticsEvents.some((e) => e[1] === 'quiz_complete'))).toBe(true);

    const events = await page.evaluate(() => window.__analyticsEvents);
    expect(JSON.stringify(events)).not.toContain('testuser');
    for (const event of events.filter((e) => e[0] === 'event')) {
      expect(event[2]).not.toHaveProperty('question');
      expect(event[2]).not.toHaveProperty('user_answer');
    }
  });
});

test.describe('page views on the static pages', () => {
  const MEASUREMENT_ID = /G-[A-Z0-9]{8,}/g;
  const STATIC_PAGES = ['exams/index.html', 'exams/saa-c03/index.html', 'ko/exams/saa-c03/index.html', 'trust/index.html', 'privacy/index.html', 'en/trust/index.html', 'en/privacy/index.html'];

  test('the app and the static pages report to the same property', () => {
    const ids = ['index.html', 'assets/ga.js', 'privacy/index.html', 'en/privacy/index.html']
      .flatMap((file) => fs.readFileSync(path.join(ROOT, file), 'utf8').match(MEASUREMENT_ID) || []);
    expect(new Set(ids).size).toBe(1);
  });

  test('every static page loads the tag', () => {
    for (const file of STATIC_PAGES) {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8').match(/<script src="([^"]*ga\.js)" defer><\/script>/)?.[1];
      expect(src, file).toBeTruthy();
      expect(path.resolve(path.dirname(path.join(ROOT, file)), src), file).toBe(path.join(ROOT, 'assets', 'ga.js'));
    }
  });

  test('exam guides in EU languages do not load the tag', () => {
    for (const locale of ['de', 'es', 'fr', 'it']) {
      for (const file of [`${locale}/exams/index.html`, `${locale}/exams/saa-c03/index.html`]) {
        expect(fs.readFileSync(path.join(ROOT, file), 'utf8'), file).not.toMatch(/ga\.js|googletagmanager/);
      }
    }
  });

  async function countTagRequests(page, url) {
    const requests = [];
    await page.route('https://www.googletagmanager.com/**', (route) => {
      requests.push(route.request().url());
      return route.fulfill({ contentType: 'text/javascript', body: '' });
    });
    await page.goto(url);
    return requests;
  }

  test('sends nothing outside the production host', async ({ page }) => {
    const requests = await countTagRequests(page, '/exams/saa-c03/');
    expect(requests).toEqual([]);
    expect(await page.evaluate(() => typeof window.gtag)).toBe('undefined');
  });

  test('loads the tag once on the production host', async ({ page }) => {
    const base = '/Kenta-Matsuda.github.io-aws-study/';
    await page.route(`https://${PRODUCTION}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      const file = path.join(ROOT, pathname.replace(base, '/').replace(/\/$/, '/index.html'));
      return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
    });
    const requests = await countTagRequests(page, `https://${PRODUCTION}${base}exams/saa-c03/`);
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toMatch(/id=G-[A-Z0-9]{8,}$/);
    expect(await page.evaluate(() => window.dataLayer.map((entry) => entry[0]))).toEqual(['js', 'config']);
  });
});
