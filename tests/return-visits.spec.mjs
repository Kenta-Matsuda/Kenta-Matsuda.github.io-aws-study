import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test, expect } from '@playwright/test';

/** localStorage の代わり。limit を超える書き込みは、容量不足と同じように例外にする。 */
function installStorage(limit = Infinity) {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new DOMException('full', 'QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem: (k) => { map.delete(k); },
  };
  return map;
}

const answer = (n) => ({ examId: 'saa-c03', isCorrect: true, question: `Q${n} ${'x'.repeat(100)}`, choices: ['A', 'B'], correctIndex: 0, userAnswer: 0 });

test.describe('saving study records', () => {
  test('a full storage keeps the newest answers instead of failing', async () => {
    installStorage(4000);
    const storage = await import('../js/storage.js');
    for (let i = 0; i < 60; i += 1) storage.addQuizResult(answer(i));
    const kept = storage.getQuizHistory();
    expect(kept.length).toBeGreaterThan(3);
    expect(kept.length).toBeLessThan(60);
    expect(kept[0].question).toContain('Q59');
  });

  test('a blocked storage does not stop the quiz', async () => {
    installStorage(-1);
    const storage = await import('../js/storage.js');
    expect(() => storage.addQuizResult(answer(1))).not.toThrow();
    expect(() => storage.addXp({ amount: 10, reason: 'quiz' })).not.toThrow();
    expect(() => storage.recordMissionEvent('quiz')).not.toThrow();
  });

  test('the study reminder is claimed once a day', async () => {
    const map = installStorage();
    const storage = await import('../js/storage.js');
    expect(storage.claimStudyReminderToday()).toBe(true);
    expect(storage.claimStudyReminderToday()).toBe(false);
    map.set('asn_study_reminder_day', '2020-01-01');
    expect(storage.claimStudyReminderToday()).toBe(true);
  });
});

test.describe('service worker', () => {
  /** sw.js を Node で動かし、fetch イベントを 1 件処理させる。 */
  async function handleFetch({ cached, network }) {
    const handlers = {};
    const puts = [];
    const requests = [];
    const waits = [];
    const cache = { match: async () => cached, put: async (req, res) => { puts.push(res); } };
    const self = { location: { origin: 'https://example.com' }, addEventListener: (type, fn) => { handlers[type] = fn; } };
    vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), {
      self, URL, Request, Response, console, Promise,
      caches: { open: async () => cache },
      fetch: async (req, init) => { requests.push(init); return network; },
    });
    let answered;
    handlers.fetch({
      request: { method: 'GET', url: 'https://example.com/js/ui.js', mode: 'cors' },
      respondWith: (p) => { answered = p; },
      waitUntil: (p) => { waits.push(p); },
    });
    const response = await answered;
    for (let i = 0; i < waits.length; i += 1) await waits[i];
    return { response, puts, requests, waits };
  }
  const reply = (body) => ({ ok: true, type: 'basic', body, clone() { return this; } });

  test('a cached file is returned at once, and the update bypasses the HTTP cache and is waited for', async () => {
    const { response, puts, requests, waits } = await handleFetch({ cached: reply('old'), network: reply('new') });
    expect(response.body).toBe('old');
    expect(requests).toEqual([{ cache: 'no-cache' }]);
    expect(waits.length).toBeGreaterThan(0);
    expect(puts.map((r) => r.body)).toEqual(['new']);
  });

  test('a file that is not cached comes from the network and is stored', async () => {
    const { response, puts } = await handleFetch({ cached: undefined, network: reply('new') });
    expect(response.body).toBe('new');
    expect(puts).toHaveLength(1);
  });
});

test.describe('coming back to the app (browser)', () => {
  test('the exam opened last is offered first when the URL names none', async ({ page }) => {
    await page.goto('/#saa');
    await expect(page).toHaveURL(/#saa$/);
    await page.goto('about:blank');
    await page.goto('/');
    const again = page.locator('#homeStart a[data-home-exam]');
    await expect(again).toHaveAttribute('data-home-exam', 'saa-c03');
    await again.click();
    await expect(page).toHaveURL(/#saa$/);
    // The daily reminder in a calendar and an unknown hash go straight to that exam.
    for (const url of ['/?utm_source=calendar&utm_medium=reminder', '/#no-such-exam']) {
      await page.goto('about:blank');
      await page.goto(url);
      await expect(page).toHaveURL(/#saa$/);
    }
    // A link to an exam still wins, and an unknown saved value falls back to the default.
    await page.goto('about:blank');
    await page.goto('/#clf');
    await expect(page).toHaveURL(/#clf$/);
    await page.evaluate(() => localStorage.setItem('asn_last_exam', 'another-unknown-exam'));
    await page.goto('about:blank');
    await page.goto('/#no-such-exam');
    await expect(page).toHaveURL(/#clf$/);
  });

  test('a quiz goes on, with a notice, when nothing can be saved', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('asn_locale', 'en');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] }));
    });
    await page.goto('/#clf');
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await page.locator('#dailyChallengeBtn').click();
    await page.locator('#quizChoices button').first().click();
    await expect(page.locator('#quizNextBtn')).toBeVisible();
    await expect(page.locator('#storageErrorNotice')).toContainText('could not be saved');
    await expect(page.locator('#storageErrorNotice')).toHaveCount(1);
  });
});
