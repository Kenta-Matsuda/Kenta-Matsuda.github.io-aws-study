import { test, expect } from '@playwright/test';
import { getDojoScenario } from '../js/data/dojo-scenarios.js';
import { simulate } from '../js/dojoEngine.js';

/** 1 つの設計と出来事について、道場が見せる説明（日本語）をつなげて返す。 */
function explanations(scenarioId, eventId, pick) {
  const scenario = getDojoScenario(scenarioId);
  const result = simulate(scenario, { ...scenario.solution, ...pick });
  expect(result.complete).toBe(true);
  return result.findings.filter((f) => f.eventId === eventId).map((f) => f.why?.ja || '').join('\n');
}

test.describe('architecture dojo: explanations match how the services behave', () => {
  test('SNS deliveries are retried before a message is discarded', () => {
    const crash = explanations('async-orders', 'crash', { link: 'sns', workers: 'asg' });
    expect(crash).toContain('再試行を使い切ったメッセージは破棄');
    expect(crash).not.toContain('そのまま失われます');
    // A direct call has no such retry.
    expect(explanations('async-orders', 'crash', { link: 'sync', workers: 'asg' })).toContain('そのまま失われます');
    // Only 5xx and 429 are retried.
    expect(explanations('async-orders', 'poison', { link: 'sns' })).toMatch(/5xx か 429 .*再試行/);
  });

  test('an SQS message without a dead-letter queue is retried until its retention period ends', () => {
    expect(explanations('async-orders', 'poison', { failure: 'retry-forever' })).toContain('保持期間（最長 14 日）');
  });

  test('a site nobody can open is not praised for showing updates right away', () => {
    const edges = getDojoScenario('static-global').slots.find((s) => s.id === 'edge').options.map((o) => o.id).filter((id) => id !== 'cloudfront');
    expect(edges.length).toBeGreaterThan(0);
    for (const edge of edges) {
      expect(explanations('static-global', 'update', { edge, origin: 'public' })).toContain('次のリクエストから新しい内容');
      for (const origin of ['oac', 'private-only']) {
        expect(explanations('static-global', 'update', { edge, origin }), `${edge} / ${origin}`).not.toContain('新しい内容');
      }
    }
  });
});

test.describe("quizzes on the beginner's guide [browser]", () => {
  test('answering the daily challenge shows the result and goes on to the next question', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.addInitScript(() => localStorage.setItem('asn_locale', 'en'));
    await page.goto('/#beginner');
    await expect(page.locator('#dailyHub')).toBeVisible();
    // The button sits on the exam dashboard, which this page hides; the daily hub presses it.
    await page.locator('#dailyChallengeBtn').dispatchEvent('click');
    for (let i = 0; i < 2; i += 1) {
      await page.locator('#quizChoices button').first().click();
      await expect(page.locator('#quizResult')).toBeVisible();
      await expect(page.locator('#quizNextBtn')).toBeVisible();
      await page.locator('#quizNextBtn').click();
    }
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('asn_quiz_history_v1') || '[]'));
    expect(stored).toHaveLength(2);
    expect(stored.every((h) => h.examId === 'clf-c02')).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('a link that names the language (?lang=) [browser]', () => {
  test('a language picked in the app is kept after a reload', async ({ page }) => {
    await page.goto('/?lang=en#saa');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.click('#settingsBtn');
    await page.click('#langSwitch button[data-lang="ja"]');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page).toHaveURL(/\/#saa$/);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  });
});

test.describe('reviews waiting in the daily hub [browser]', () => {
  test('the list that opens includes the exam the reviews belong to', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('asn_locale', 'en');
      localStorage.setItem('asn_quiz_history_v1', JSON.stringify([{
        examId: 'dea-c01', domainId: 1, isCorrect: false, question: 'DEA question', choices: ['A. a', 'B. b'], correctIndex: 0, userAnswer: 1,
        sessionId: 's1', mode: 'quick5', answeredAt: '2026-12-01T00:00:00.000Z',
      }]));
      localStorage.setItem('asn_review_schedule_v1', JSON.stringify([
        { id: 'r1', examId: 'dea-c01', questionKeys: ['DEA question'], scheduledFor: '2026-12-02T00:00:00.000Z', completed: false },
      ]));
    });
    await page.goto('/#clf');
    await page.locator('[data-dh-action="waiting-reviews"]').click();
    await expect(page.locator('#quizHistoryList [data-session-id="s1"]')).toBeVisible();
  });
});
