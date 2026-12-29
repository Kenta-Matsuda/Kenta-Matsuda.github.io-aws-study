import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test, expect } from '@playwright/test';
import { PUBLIC_EXAM_IDS } from '../js/config.js';
import { getExamById, getPublicExams, resolveExamFromHash } from '../js/exams.js';
import { LIFECYCLE_STATUSES } from '../js/examLifecycle.js';
import {
  FIRST_EXAM_IDS, buildHomeModel, daysToExam, examHref, examProgressPercent, examStatus, isHomeHash, shortExamName, startsAtHome,
} from '../js/home.js';

// The home view: every exam on one page, shown for no hash and #home (docs/issues/exam-home.md).

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const LOCALES = { ja: JSON.parse(read('js/locales/ja.json')), en: JSON.parse(read('js/locales/en.json')) };
const NOW = new Date(2026, 11, 28, 12);
const answers = (examId, n) => Array.from({ length: n }, (_, i) => ({
  examId, domainId: 1, taskId: '1.1', isCorrect: true, question: `${examId} Q${i}`, choices: ['A', 'B'], correctIndex: 0, userAnswer: 0,
  explanation: '', sessionId: 's1', mode: 'quick5', elapsedMs: 1000, xpEarned: 10, answeredAt: '2026-12-01T00:00:00.000Z',
}));

test.describe('which view a URL opens', () => {
  test('no hash and #home are the home view; anything else is not', () => {
    for (const hash of ['', '#', '#home', '#HOME', undefined]) expect(isHomeHash(hash), String(hash)).toBe(true);
    for (const hash of ['#clf', '#saa-c03', '#beginner', '#nope', '#homes']) expect(isHomeHash(hash), hash).toBe(false);
    // No exam may ever take the name.
    expect(resolveExamFromHash('home')).toBeNull();
  });

  const CASES = [
    { hash: '', search: '', home: true },
    { hash: '#home', search: '', home: true },
    { hash: '#home', search: '?utm_medium=reminder', home: true },
    { hash: '', search: '?lang=en', home: true },
    { hash: '', search: '?utm_source=x&utm_medium=social', home: true },
    { hash: '', search: '?utm_source=calendar&utm_medium=reminder&utm_campaign=daily-reminder', home: false },
    { hash: '#saa', search: '?lang=en&utm_medium=internal', home: false },
    { hash: '#beginner', search: '', home: false },
    { hash: '#no-such-exam', search: '', home: false },
  ];

  test('the start view, also as decided before the app has loaded', () => {
    const html = read('index.html');
    const script = html.match(/<\/main>\s*<script>([\s\S]*?)<\/script>/)[1];
    for (const { home, ...location } of CASES) {
      expect(startsAtHome(location), JSON.stringify(location)).toBe(home);
      const attributes = {};
      const elements = { homeMain: { hidden: true }, homeBrand: { hidden: true } };
      vm.runInNewContext(script, {
        location,
        document: {
          documentElement: { setAttribute: (name, value) => { attributes[name] = value; } },
          getElementById: (id) => elements[id],
        },
      });
      expect(attributes['data-view'] === 'home', `inline: ${JSON.stringify(location)}`).toBe(home);
      expect(elements.homeMain.hidden).toBe(!home);
      expect(elements.homeBrand.hidden).toBe(!home);
    }
  });

  test('the installed app starts at the home view', () => {
    const manifest = JSON.parse(read('manifest.json'));
    const url = new URL(manifest.start_url, 'https://example.com/app/');
    expect(startsAtHome({ hash: url.hash, search: url.search })).toBe(true);
  });
});

test.describe('what the home view shows', () => {
  test('every public exam is listed once, and its link opens that exam', () => {
    const { groups, current } = buildHomeModel({ exams: getPublicExams(), now: NOW });
    const listed = groups.flatMap((group) => group.exams);
    expect(listed.map((exam) => exam.id).sort()).toEqual([...PUBLIC_EXAM_IDS].sort());
    for (const exam of listed) expect(resolveExamFromHash(exam.href), exam.href).toBe(exam.id);
    expect(groups.map((group) => group.id)).toEqual(['foundational', 'associate', 'professional', 'specialty', 'business']);
    expect(groups.at(-1).exams.map((exam) => exam.id)).toEqual(['aib-c01']);
    // A newcomer has nothing to continue, and no exam shows progress.
    expect(current).toBeNull();
    expect(listed.filter((exam) => exam.started)).toEqual([]);
    for (const id of FIRST_EXAM_IDS) expect(PUBLIC_EXAM_IDS).toContain(id);
  });

  test('names are short, and both MLA versions keep their own link', () => {
    expect(shortExamName(getExamById('saa-c03'))).toBe('Solutions Architect – Associate');
    expect(shortExamName(getExamById('aib-c01'))).toBe('AI Business Strategist');
    expect(examHref('saa-c03')).toBe('#saa');
    expect(examHref('mla-c01')).toBe('#mla-c01');
    expect(examHref('mla-c02')).toBe('#mla');
  });

  test('progress is the number of the learning status panel', async () => {
    expect([0, 1, 40, 100, 250].map(examProgressPercent)).toEqual([0, 1, 40, 100, 100]);
    expect([undefined, null, -3, 'x'].map(examProgressPercent)).toEqual([0, 0, 0, 0]);
    expect(read('js/ui.js')).toContain('examProgressPercent(analytics.total)');

    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    };
    const storage = await import('../js/storage.js');
    for (let i = 0; i < 7; i += 1) storage.addQuizResult({ examId: 'saa-c03', isCorrect: i % 2 === 0, question: `Q${i}`, choices: ['A', 'B'], correctIndex: 0, userAnswer: 0 });
    storage.addQuizResult({ examId: 'clf-c02', isCorrect: true, question: 'C', choices: ['A', 'B'], correctIndex: 0, userAnswer: 0 });
    const { groups } = buildHomeModel({ exams: getPublicExams(), history: storage.getQuizHistory(), now: NOW });
    const byId = new Map(groups.flatMap((group) => group.exams).map((exam) => [exam.id, exam]));
    for (const id of ['saa-c03', 'clf-c02', 'dva-c03']) {
      expect(byId.get(id).progress, id).toBe(examProgressPercent(storage.getQuizAnalytics(id).total));
    }
    expect(byId.get('saa-c03')).toMatchObject({ started: true, progress: 7 });
    expect(byId.get('dva-c03')).toMatchObject({ started: false, progress: 0 });
  });

  test('the exam to continue: opened last, else answered last, never an unknown one', () => {
    const exams = getPublicExams();
    const history = [...answers('dea-c01', 3), ...answers('saa-c03', 40)];
    const current = (extra) => buildHomeModel({ exams, now: NOW, ...extra }).current;
    expect(current({ history, lastExamId: 'saa-c03' })).toMatchObject({ id: 'saa-c03', href: '#saa', progress: 40, days: null });
    expect(current({ history })).toMatchObject({ id: 'dea-c01', progress: 3 });
    expect(current({ history, lastExamId: 'no-such-exam' })).toMatchObject({ id: 'dea-c01' });
    expect(current({ lastExamId: 'sap-c02' })).toMatchObject({ id: 'sap-c03', progress: 0 });
    expect(current({ lastExamId: 'no-such-exam' })).toBeNull();
    const examDateOf = (id) => (id === 'saa-c03' ? { date: '2027-01-10', passed: false } : null);
    expect(current({ lastExamId: 'saa-c03', examDateOf }).days).toBe(13);
  });

  test('days to the exam: today and later only, and not after passing', () => {
    expect(daysToExam({ date: '2026-12-28' }, NOW)).toBe(0);
    expect(daysToExam({ date: '2026-12-29' }, NOW)).toBe(1);
    expect(daysToExam({ date: '2026-12-27' }, NOW)).toBeNull();
    expect(daysToExam({ date: '2027-01-10', passed: true }, NOW)).toBeNull();
    expect(daysToExam({ date: 'soon' }, NOW)).toBeNull();
    expect(daysToExam(null, NOW)).toBeNull();
  });

  test('version status and its date come from the lifecycle data', () => {
    const ymd = (date) => date && [date.getFullYear(), date.getMonth() + 1, date.getDate()];
    const status = (id, now) => { const s = examStatus(id, now); return s && [s.status, s.kind, ymd(s.date)]; };
    expect(status('ans-c01', NOW)).toEqual(['retiring', 'until', [2026, 12, 31]]);
    expect(status('ans-c01', new Date(2027, 0, 1))).toEqual(['retired', null, null]);
    expect(status('mla-c01', NOW)).toEqual(['updating', 'replaced', [2027, 1, 14]]);
    expect(examStatus('mla-c01', NOW).successor).toBe('MLA-C02');
    // General availability starts the day after the "upcoming" phase ends.
    expect(status('mla-c02', NOW)).toEqual(['upcoming', 'from', [2027, 1, 14]]);
    expect(status('mla-c02', new Date(2027, 0, 14))).toBeNull();
    expect(status('clf-c02', NOW)).toBeNull();
    for (const locale of Object.values(LOCALES)) {
      for (const name of Object.values(LIFECYCLE_STATUSES)) expect(locale.examLifecycle.badge[name], name).toBeTruthy();
      for (const id of FIRST_EXAM_IDS) expect(locale.home.firstExam[id], id).toBeTruthy();
    }
  });
});

test.describe('the page around it', () => {
  test('one main per view, a skip link, and no mascot name in the texts', () => {
    const html = read('index.html');
    const body = html.slice(html.indexOf('<body'));
    expect(body.match(/<main\b/g)).toHaveLength(2);
    expect(body).toMatch(/<main id="homeMain"[^>]* hidden>/);
    expect(body).toContain('<main id="examMain"');
    // First thing in the tab order.
    expect(body.indexOf('id="skipLink"')).toBeLessThan(body.indexOf('<button'));
    expect(JSON.stringify([LOCALES.ja.home, LOCALES.en.home])).not.toMatch(/ナビ丸|ナビ助|ナビスケ|Navi ?maru|Navi ?suke/i);
  });

  test('colours reach 4.5:1 for text in both themes', () => {
    const css = read('assets/home.css');
    const tokens = (selector) => {
      const block = css.slice(css.indexOf(`${selector} {`)).match(/\{([\s\S]*?)\}/)[1];
      return Object.fromEntries([...block.matchAll(/--home-([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
    };
    const luminance = (hex) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const light = tokens('\n:root');
    const dark = tokens('\nhtml.dark');
    expect(Object.keys(dark)).toEqual(Object.keys(light));
    for (const [theme, c] of Object.entries({ light, dark })) {
      for (const [text, background] of [
        ['text', 'surface'], ['text', 'page'], ['muted', 'surface'], ['muted', 'page'],
        ['accent', 'surface'], ['accent', 'page'], ['badge-text', 'badge-bg'], ['cta-text', 'cta-bg'],
      ]) {
        expect(ratio(c[text], c[background]), `${theme}: ${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

test.describe('home view (browser)', () => {
  test.describe.configure({ timeout: 90000 });

  async function open(page, { url = '/', locale = 'ja', theme = 'light', history = [], lastExamId = '', examDates = null } = {}) {
    await page.addInitScript((seed) => {
      if (sessionStorage.getItem('home_seeded')) return;
      sessionStorage.setItem('home_seeded', '1');
      localStorage.setItem('asn_locale', seed.locale);
      localStorage.setItem('asn_theme', seed.theme);
      if (seed.history.length) localStorage.setItem('asn_quiz_history_v1', JSON.stringify(seed.history));
      if (seed.lastExamId) localStorage.setItem('asn_last_exam', seed.lastExamId);
      if (seed.examDates) localStorage.setItem('asn_exam_date_v1', JSON.stringify(seed.examDates));
    }, { locale, theme, history, lastExamId, examDates });
    await page.goto(url);
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
  }

  const card = (page, id) => page.locator(`#homeExams a[data-home-exam="${id}"]`);

  test('without a hash, all exams are shown and no exam page is built', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);

    await expect(page.locator('#homeTitle')).toHaveText(LOCALES.ja.home.title);
    await expect(page).toHaveTitle(LOCALES.ja.home.docTitle);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('#examMain')).toBeHidden();
    await expect(page.locator('#contentArea > *')).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('');
    // Nothing takes the focus on the first view.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

    const hrefs = await page.locator('#homeExams ul a').evaluateAll((els) => els.map((el) => [el.dataset.homeExam, el.getAttribute('href')]));
    expect(hrefs.map(([id]) => id).sort()).toEqual([...PUBLIC_EXAM_IDS].sort());
    for (const [id, href] of hrefs) expect(resolveExamFromHash(href)).toBe(id);
    await expect(page.locator('#homeExams h2')).toHaveText(['Foundational', 'Associate', 'Professional', 'Specialty', 'Business']);

    // A newcomer gets a suggestion instead of "continue".
    await expect(page.locator('#homeStart h2')).toHaveText(LOCALES.ja.home.firstTitle);
    await expect(page.locator('#homeStart a')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('after studying, the exam opened last comes first with its progress and exam date', async ({ page }) => {
    const examDate = await page.evaluate(() => {
      const d = new Date();
      d.setDate(d.getDate() + 12);
      return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    });
    await open(page, {
      history: [...answers('clf-c02', 5), ...answers('saa-c03', 40)],
      lastExamId: 'saa-c03',
      examDates: { 'saa-c03': { date: examDate, passed: false, celebrated: false } },
    });
    const link = page.locator('#homeStart a');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName('SAA-C03 Solutions Architect – Associate 進み 40% 受験予定日まであと12日');
    await expect(card(page, 'clf-c02')).toHaveAccessibleName('CLF-C02 Cloud Practitioner 進み 5%');
    await expect(card(page, 'dva-c03')).toHaveAccessibleName('DVA-C03 Developer – Associate');

    await link.click();
    await expect(page).toHaveURL(/#saa$/);
    await expect(page.locator('#homeMain')).toBeHidden();
    await expect(page.locator('#statusProgress')).toHaveText('40%');
    await expect(page.locator('#examWeightChart')).toBeVisible();
    await expect(page.locator('#dailyHub')).toBeVisible();
    await expect(page.locator('#contentArea > *').first()).toBeAttached();
  });

  test('home, an exam and back with the keyboard alone', async ({ page }) => {
    await open(page, { lastExamId: 'saa-c03' });
    await page.keyboard.press('Tab');
    await expect(page.locator('#skipLink')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#homeMain')).toBeFocused();
    expect(new URL(page.url()).hash).toBe('');
    await page.keyboard.press('Tab');
    await expect(page.locator('#homeStart a')).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/#saa$/);
    await expect(page.locator('#siteTitle')).toBeFocused();
    await expect(page).toHaveTitle(/Solutions Architect/);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('#skipLink')).toHaveAttribute('href', '#examMain');

    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#homeLink')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#home$/);
    await expect(page.locator('#homeTitle')).toBeFocused();
    await expect(page).toHaveTitle(LOCALES.ja.home.docTitle);

    await page.goBack();
    await expect(page.locator('#siteTitle')).toBeFocused();
    await expect(page.locator('#homeMain')).toBeHidden();
    await page.goBack();
    expect(new URL(page.url()).hash).toBe('');
    await expect(page.locator('#homeTitle')).toBeFocused();
    await page.goForward();
    await expect(page.locator('#siteTitle')).toBeVisible();
  });

  test('the exam menu starts with the home view, and Back returns from the exam it opens', async ({ page }) => {
    await open(page, { url: '/#clf' });
    await expect(page.locator('#homeMain')).toBeHidden();
    await page.locator('#sidebarToggleBtn').click();
    const first = page.locator('#examSidebarContent').locator('a, button').first();
    await expect(first).toHaveText(LOCALES.ja.home.navLabel);
    await first.click();
    await expect(page).toHaveURL(/#home$/);
    await expect(page.locator('#homeTitle')).toBeFocused();
    await expect(page.locator('#sidebarToggleBtn')).toHaveAttribute('aria-expanded', 'false');

    await page.locator('#sidebarToggleBtn').click();
    await expect(page.locator('.exam-sidebar-item[aria-current="true"]')).toHaveCount(1);
    await expect(first).toBeFocused();
    await page.locator('.exam-sidebar-item[data-exam-id="dva-c03"]').click();
    await expect(page).toHaveURL(/#dva$/);
    await expect(page.locator('#siteTitle')).toContainText('Developer');
    await page.goBack();
    await expect(page).toHaveURL(/#home$/);
    await expect(page.locator('#homeTitle')).toBeVisible();
    await page.locator('#homeMore a').click();
    await expect(page).toHaveURL(/#beginner$/);
    await expect(page).toHaveTitle('初めてAWS認定を受験する');
  });

  test('an unknown hash leaves the home view where it is', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { location.hash = 'no-such-exam'; });
    await page.waitForTimeout(300);
    await expect(page.locator('#homeTitle')).toBeVisible();
    await expect(page.locator('#examMain')).toBeHidden();
  });

  for (const locale of ['ja', 'en']) {
    test(`texts and version badges (${locale})`, async ({ page }) => {
      await page.clock.setFixedTime(NOW);
      await open(page, { locale });
      const texts = LOCALES[locale].home;
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('#homeTitle')).toHaveText(texts.title);
      await expect(page.locator('#homeMain')).not.toContainText(/home\.|examLifecycle\.|\{\{/);
      const badge = (id) => card(page, id).locator('.home-badge');
      await expect(badge('ans-c01')).toHaveText(locale === 'ja' ? '廃止予定（2026年12月31日まで受験可）' : 'Retiring (last exam day Dec 31, 2026)');
      await expect(badge('mla-c01')).toHaveText(locale === 'ja' ? '改定予定（2027年1月14日に MLA-C02 へ）' : 'Updating (MLA-C02 replaces it on Jan 14, 2027)');
      await expect(badge('mla-c02')).toHaveText(locale === 'ja' ? '新版（2027年1月14日から一般提供）' : 'New (generally available from Jan 14, 2027)');
      await expect(page.locator('.home-badge')).toHaveCount(3);

      // Switching the language redraws the list in place.
      const other = locale === 'ja' ? 'en' : 'ja';
      await page.locator('#settingsBtn').click();
      // Two buttons now, a <select> once the site has more languages (#197).
      const select = page.locator('#langSelect');
      if (await select.count()) await select.selectOption(other);
      else await page.locator(`#langSwitch button[data-lang="${other}"]`).click();
      await expect(page.locator('#homeStart h2')).toHaveText(LOCALES[other].home.firstTitle);
      await expect(page).toHaveTitle(LOCALES[other].home.docTitle);
      await expect(page.locator('#examMain')).toBeHidden();
    });
  }

  for (const theme of ['light', 'dark']) {
    test(`fits a 320 px phone, with large targets (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page, { theme, history: answers('saa-c03', 12), lastExamId: 'saa-c03' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const small = await page.locator('#homeMain a').evaluateAll((els) => els
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.height < 43.5 || box.width < 43.5).length);
      expect(small).toBe(0);
      // "Continue" is on the first screen.
      const box = await page.locator('#homeStart a').boundingBox();
      expect(box.y + box.height).toBeLessThan(640);

      await page.locator('#homeStart a').click();
      await expect(page.locator('#homeLink')).toBeVisible(); // the view changes on hashchange, after the click
      const home = await page.locator('#homeLink').boundingBox();
      expect(home.height).toBeGreaterThanOrEqual(43.5);
      expect(home.width).toBeGreaterThanOrEqual(43.5);
      expect(home.y + home.height).toBeLessThan(200);
      await page.locator('#homeLink').click();
      await expect(page.locator('#homeTitle')).toBeVisible();
    });
  }

  test('a start failure is reported on the home view too', async ({ page }) => {
    await page.route('**/js/chat.js', (route) => route.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#appBootError')).toBeVisible({ timeout: 10000 });
  });
});
