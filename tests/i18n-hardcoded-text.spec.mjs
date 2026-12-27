import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;

/** index.html の画面部分だけ（検索エンジン向けの記述・スクリプト・コメントを除く）。 */
function uiMarkup() {
  const html = read('index.html');
  return html.slice(html.indexOf('<body'))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/g, '');
}

function installGlobals(locale) {
  const store = new Map([['asn_locale', locale]]);
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  globalThis.document = { documentElement: {}, querySelectorAll: () => [], getElementById: () => null };
}

const LOCALES = { ja: JSON.parse(read('js/locales/ja.json')), en: JSON.parse(read('js/locales/en.json')) };

test.describe('no Japanese is left outside the dictionaries (#300)', () => {
  test('index.html: Japanese labels and texts are tied to a translation key', () => {
    const leftovers = [];
    for (const [tag] of uiMarkup().matchAll(/<[a-z][^>]*>/g)) {
      for (const [attr, key] of [['aria-label', 'data-i18n-aria'], ['title', 'data-i18n-title'], ['placeholder', 'data-i18n-placeholder']]) {
        const value = tag.match(new RegExp(`\\s${attr}="([^"]*)"`))?.[1] || '';
        if (JAPANESE.test(value) && !tag.includes(`${key}="`)) leftovers.push(`${attr}: ${value}`);
      }
    }
    for (const [, tag, text] of uiMarkup().matchAll(/(<[^>]*>)([^<]+)/g)) {
      if (JAPANESE.test(text) && !/\sdata-i18n(-tmpl)?="/.test(tag)) leftovers.push(text.trim());
    }
    // Shown in Japanese on purpose: the language's own name, the author's Japanese book,
    // and footer links that carry both languages ("運営方針 / Editorial policy").
    const allowed = (s) => s === '日本語' || /全冠攻略本/.test(s) || /^(技術|書典)$/.test(s) || /^[^/]+ \/ [A-Z][A-Za-z ]+$/.test(s);
    expect(leftovers.filter((s) => !allowed(s))).toEqual([]);
  });

  for (const file of ['js/storage.js', 'js/geminiBatch.js']) {
    test(`${file}: messages come from the dictionaries`, () => {
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
      expect(code.split('\n').filter((line) => JAPANESE.test(line))).toEqual([]);
    });
  }
});

test.describe('texts produced by the code follow the display language', () => {
  for (const locale of ['ja', 'en']) {
    test(`${locale}: the streaming fallback recognises its own message`, async () => {
      installGlobals(locale);
      const { initI18n, includesMessage, t } = await import('../js/i18n.js');
      initI18n(LOCALES, new Map());
      const key = 'errors.streamingUnsupported';
      // Providers wrap the failure before the caller sees it.
      expect(includesMessage(t('errors.generic', { msg: t(key) }), key)).toBe(true);
      expect(includesMessage('Amazon S3 is an object store.', key)).toBe(false);
      expect(includesMessage(undefined, key)).toBe(false);
    });

    test(`${locale}: the exported history uses that language and prints each choice letter once`, async () => {
      installGlobals(locale);
      const { initI18n } = await import('../js/i18n.js');
      initI18n(LOCALES, new Map());
      const storage = await import('../js/storage.js');
      storage.addQuizResult({
        examId: 'saa-c03', domainId: 1, isCorrect: false, question: 'Which service?', choices: ['A. S3', 'EBS'],
        correctIndex: 0, userAnswer: 1, mode: 'mock', elapsedMs: 12000, explanation: 'Because.',
      });
      const md = storage.exportQuizHistory('saa-c03');
      expect(md).toContain('\nA. S3\nB. EBS\n');
      expect(md).toContain(locale === 'ja' ? 'あなたの回答: B / 正解: A' : 'Your answer: B / Correct: A');
      expect(md).not.toContain('quizHistory.');
      expect(JAPANESE.test(md)).toBe(locale === 'ja');
    });
  }
});

test.describe('English display (browser)', () => {
  test('past questions, their results and the API key messages are in English', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('asn_locale', 'en');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({
        schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [],
      }));
      const base = {
        examId: 'saa-c03', domainId: 2, taskId: '', isCorrect: false, xpEarned: 2, choices: ['A. S3', 'B. EBS'], correctIndex: 0,
        explanation: 'because', sessionId: 's1', mode: 'quick5', elapsedMs: 61000,
      };
      localStorage.setItem('asn_quiz_history_v1', JSON.stringify([
        { ...base, question: 'Wrong one', userAnswer: 1, answeredAt: '2026-12-01T00:00:00.000Z' },
        { ...base, question: 'Skipped one', userAnswer: null, answeredAt: '2026-12-01T00:01:00.000Z' },
      ]));
    });
    await page.goto('/#saa');

    await page.locator('#settingsBtn').click();
    await page.locator('#apiKeySaveBtn').click();
    await expect(page.locator('#settingsMessage')).toHaveText(LOCALES.en.storage.apiKeyEmpty);
    await page.locator('#settingsModal [data-close-modal="settingsModal"]').first().click();

    await page.locator('#dashboardReviewBtn').click();
    await page.locator('[data-exam-tab=""]').click();
    const modal = page.locator('#quizHistoryModal');
    await expect(modal.locator('[data-action="retry-wrong"]')).toHaveText('Retry incorrect questions (2)');
    expect(await modal.innerText()).not.toMatch(JAPANESE);

    await modal.locator('[data-session-id="s1"]').click();
    const wrong = modal.locator('details', { hasText: 'Wrong one' });
    await wrong.locator('summary').click();
    await expect(wrong).toContainText('Your answer: B');
    await expect(wrong).toContainText('1m 1s');
    await expect(modal.locator('details', { hasText: 'Skipped one' })).toContainText('Unanswered');
    expect(await modal.innerText()).not.toMatch(JAPANESE);
  });
});
