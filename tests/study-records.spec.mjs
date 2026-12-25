import { test, expect } from '@playwright/test';

/** localStorage の代わりになる最小の実装（Node から js/storage.js を直接呼ぶため）。 */
function installStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
  return map;
}

const entry = (over = {}) => ({
  examId: 'saa-c03', domainId: 1, isCorrect: false, question: 'Q1', choices: ['A. a', 'B. b'], correctIndex: 0, userAnswer: 1, ...over,
});

test.describe('mistakes and reset (js/storage.js)', () => {
  let storage;
  let map;
  test.beforeEach(async () => {
    map = installStorage();
    storage = await import('../js/storage.js');
  });

  test('a mistake leaves the list once the question is answered correctly, and comes back when missed again', () => {
    storage.addQuizResult(entry());
    storage.addQuizResult(entry({ question: 'Q2' }));
    storage.addQuizResult(entry()); // the same question missed twice counts once
    expect(storage.getOpenMistakes('saa-c03').map((h) => h.question)).toEqual(['Q1', 'Q2']);

    storage.addQuizResult(entry({ isCorrect: true, userAnswer: 0 }));
    expect(storage.getOpenMistakes('saa-c03').map((h) => h.question)).toEqual(['Q2']);
    expect(storage.getSmartReviewCombined('saa-c03').map((h) => h.question)).toEqual(['Q2']);

    storage.addQuizResult(entry());
    expect(storage.getOpenMistakes('saa-c03').map((h) => h.question)).toEqual(['Q1', 'Q2']);
  });

  test('smart review puts the most often missed open question first', () => {
    storage.addQuizResult(entry({ question: 'once', domainId: null }));
    for (let i = 0; i < 3; i += 1) storage.addQuizResult(entry({ question: 'often', domainId: null }));
    storage.addQuizResult(entry({ question: 'once-later', domainId: null }));
    expect(storage.getSmartReviewQuestions('saa-c03').weakServices[0].question).toBe('often');
  });

  test('the same question text in another exam is a separate mistake', () => {
    storage.addQuizResult(entry());
    storage.addQuizResult(entry({ examId: 'dea-c01', isCorrect: true }));
    expect(storage.getOpenMistakes().map((h) => h.examId)).toEqual(['saa-c03']);
  });

  test('reset removes the quiz history and everything derived from it', () => {
    storage.addQuizResult(entry());
    storage.addReviewSchedule({ examId: 'saa-c03', questionKeys: ['Q1'], scheduledFor: '2020-01-01T00:00:00.000Z' });
    map.set('asn_votes_v1', '{}');
    map.set('asn_daily_challenge_xp_day', '2026-12-25');
    map.set('asn_locale', 'en');
    storage.resetAppStorage();
    expect(storage.getQuizHistory()).toEqual([]);
    expect(storage.getDueReviewSchedules()).toEqual([]);
    expect([...map.keys()]).toEqual(['asn_locale']); // the display language is not study data
  });
});

test.describe('where answers are recorded (browser)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const state = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      localStorage.setItem('asn_locale', 'en');
      const miss = (question, examId) => ({
        examId, domainId: 2, taskId: '', isCorrect: false, xpEarned: 2, answeredAt: '2026-12-01T00:00:00.000Z',
        question, choices: ['A. right', 'B. wrong', 'C. wrong 2', 'D. wrong 3'], correctIndex: 0, explanation: 'because',
        userAnswer: 1, sessionId: `s-${examId}`, mode: 'quick5', elapsedMs: 1000,
      });
      localStorage.setItem('asn_quiz_history_v1', JSON.stringify([miss('SAA question', 'saa-c03'), miss('SAA question', 'saa-c03'), miss('DEA question', 'dea-c01')]));
    });
  });

  const history = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('asn_quiz_history_v1') || '[]'));

  test('a retry started from another exam page is booked under the exam of the question', async ({ page }) => {
    await page.goto('/#clf');
    await page.locator('#dashboardReviewBtn').click();
    await page.locator('[data-exam-tab=""]').click();
    const retry = page.locator('[data-action="retry-wrong"]');
    await expect(retry).toContainText('2'); // two questions, although one was missed twice
    await expect(page.locator('#quizHistoryList')).not.toContainText('quizHistory.');
    await expect(page.locator('#quizHistoryList')).toContainText('5 Questions');
    await retry.click();
    for (let i = 0; i < 2; i += 1) {
      await page.locator('#quizChoices button').first().click();
      await page.locator('#quizNextBtn').click();
    }
    const added = (await history(page)).slice(0, 2);
    expect(added.map((h) => [h.question, h.examId, h.isCorrect]).sort()).toEqual([
      ['DEA question', 'dea-c01', true],
      ['SAA question', 'saa-c03', true],
    ]);
  });

  test('the daily challenge is not booked under the open domain tab', async ({ page }) => {
    await page.goto('/#clf');
    await page.locator('#domainTabs button', { hasText: 'Domain 3' }).click();
    await page.locator('#dailyChallengeBtn').click();
    await page.locator('#quizChoices button').first().click();
    await expect(page.locator('#quizResult')).toBeVisible();
    expect((await history(page))[0]).toMatchObject({ examId: 'clf-c02', domainId: null });
  });

  test('"review tomorrow" can be used again in the next session', async ({ page }) => {
    await page.goto('/#clf');
    const missAll = async () => {
      await page.locator('#dailyChallengeBtn').click();
      for (let i = 0; i < 5; i += 1) {
        const wrong = await page.evaluate(() => (window.__currentParsedQuiz.correctIndex + 1) % 4);
        await page.locator('#quizChoices button').nth(wrong).click();
        await page.locator('#quizNextBtn').click();
      }
      await expect(page.locator('#scheduleReviewBtn')).toBeVisible();
    };
    await missAll();
    await page.locator('#scheduleReviewBtn').click();
    await expect(page.locator('#scheduleReviewBtn')).toBeDisabled();
    await page.locator('#aiModal [data-close-modal="aiModal"]').first().click();
    await missAll();
    await expect(page.locator('#scheduleReviewBtn')).toBeEnabled();
    await expect(page.locator('#scheduleReviewBtn')).toContainText('Review missed questions tomorrow');
  });

  test('reset empties the history shown on the next load', async ({ page }) => {
    await page.goto('/#clf');
    page.on('dialog', (d) => d.accept());
    await page.locator('#settingsBtn').click();
    await Promise.all([page.waitForEvent('load'), page.locator('#resetLocalBtn').click()]);
    expect(await history(page)).toEqual([]);
  });

  test('the exam clock follows real time while the tab is in the background', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-01-05T09:00:00') });
    await page.goto('/#saa');
    await page.locator('#offlineExamBtn').click();
    await expect(page.locator('#quizTimerValue')).toHaveText(/^(130:00|129:5\d)$/);
    // fastForward はスリープからの復帰と同じで、止まっていた間のタイマーは 1 回しか発火しない。
    await page.clock.fastForward('10:00');
    await expect(page.locator('#quizTimerValue')).toHaveText(/^(120:00|119:5\d)$/);
  });
});
