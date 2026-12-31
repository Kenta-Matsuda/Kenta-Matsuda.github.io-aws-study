/**
 * A practice exam left halfway can be picked up again (js/resumeExam.js, #314).
 */
import { test, expect } from '@playwright/test';
import { createQuizSession, recordAnswer } from '../js/quiz.js';
import { RESUME_EXAM_MAX_AGE_MS, clearExam, loadSavedExam, restoreSession, saveExam, snapshotExam } from '../js/resumeExam.js';

const NOW = Date.UTC(2026, 11, 31);
const question = (n) => ({ question: `Q${n}`, choices: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: '' });

function halfway({ mode = 'mock', answered = 2, total = 4 } = {}) {
  const session = createQuizSession({ examId: 'saa-c03', mode });
  Object.assign(session, { sessionId: 'qs_1', questions: Array.from({ length: total }, (_, i) => question(i)), questionCount: total, startedAt: NOW - 60000 });
  for (let i = 0; i < answered; i += 1) {
    recordAnswer(session, 0);
    session.currentIndex += 1;
  }
  return session;
}

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test.describe('what is kept', () => {
  test('the answers, the position, the combo and the time left come back', () => {
    const storage = memoryStorage();
    saveExam(snapshotExam(halfway(), { remainingSec: 4321.4, title: 'Practice', now: NOW }), storage);
    const saved = loadSavedExam({ storage, now: NOW + 86400000 });
    expect([saved.remainingSec, saved.title]).toEqual([4321, 'Practice']);
    const session = restoreSession(saved, NOW + 86400000);
    expect(session).toMatchObject({ examId: 'saa-c03', mode: 'mock', currentIndex: 2, answers: [0, 0], combo: 2, sessionId: 'qs_1', questionCount: 4 });
    // The day in between is not counted as time spent.
    expect(session.startedAt).toBe(NOW + 86400000 - 60000);
    clearExam(storage);
    expect(loadSavedExam({ storage, now: NOW })).toBeNull();
  });

  test('nothing is kept without an answer, after the last one, or for short quizzes', () => {
    expect(snapshotExam(halfway({ answered: 0 }), { remainingSec: 1 })).toBeNull();
    expect(snapshotExam(halfway({ answered: 4 }), { remainingSec: 1 })).toBeNull();
    expect(snapshotExam(halfway({ mode: 'quick5' }), { remainingSec: 1 })).toBeNull();
    expect(snapshotExam(null, { remainingSec: 1 })).toBeNull();
  });

  test('an exam whose questions were still being written goes on with those that exist', () => {
    const session = { ...halfway({ total: 3 }), questionCount: 65, generation: { running: true } };
    const saved = snapshotExam(session, { remainingSec: 10, now: NOW });
    expect(saved.session.questionCount).toBe(3);
    expect(saved.session.generation).toBeUndefined();
  });

  test('old or broken records are ignored', () => {
    const storage = memoryStorage();
    saveExam(snapshotExam(halfway(), { remainingSec: 10, now: NOW }), storage);
    expect(loadSavedExam({ storage, now: NOW + RESUME_EXAM_MAX_AGE_MS })).toBeNull();
    for (const broken of ['{', '{}', '{"v":1,"savedAt":1,"session":{}}']) {
      storage.setItem('asn_resume_exam_v1', broken);
      expect(loadSavedExam({ storage, now: 2 }), broken).toBeNull();
    }
  });
});

test('close a practice exam, reload, and go on at the same question', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('asn_locale', 'ja'));
  await page.goto('/#saa');
  await page.waitForFunction(() => window.__APP_READY__ === true);
  const resume = page.locator('#resumeExamBtn');
  await expect(resume).toBeHidden();

  await page.locator('#offlineExamBtn').click();
  await page.locator('.quiz-choice-btn').first().click();
  await page.locator('#quizNextBtn').click();
  const second = await page.locator('#quizQuestion').textContent();
  await page.keyboard.press('Escape');
  await expect(resume).toHaveText('模擬試験の続き（2 / 65問目）');

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('asn_resume_exam_v1'));
    localStorage.setItem('asn_resume_exam_v1', JSON.stringify({ ...saved, remainingSec: 3000 }));
  });
  await page.reload();
  await page.waitForFunction(() => window.__APP_READY__ === true);
  await page.locator('#resumeExamBtn').click();
  await expect(page.locator('#quizQuestion')).toHaveText(second);
  await expect(page.locator('#quizTimerValue')).toHaveText(/^(50:00|49:5\d)$/);
  await expect(page.locator('#quizSessionProgress')).toHaveText('2 / 65');
  await expect(page.locator('#modalTitle')).toContainText('SAA-C03');

  // The answers go on in the same session.
  await page.locator('.quiz-choice-btn').first().click();
  await page.locator('#aiModal [data-close-modal="aiModal"]').first().click();
  await expect(resume).toHaveText('模擬試験の続き（3 / 65問目）');
  const sessions = await page.evaluate(() => new Set(JSON.parse(localStorage.getItem('asn_quiz_history_v1')).map((h) => h.sessionId)).size);
  expect(sessions).toBe(1);

  // Another exam does not offer it.
  await page.goto('/#clf');
  await expect(page.locator('#offlineExamBtn')).toBeVisible();
  await expect(resume).toBeHidden();
});

test('the resume button goes away once the exam is finished', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#aib');
  await page.waitForFunction(() => window.__APP_READY__ === true);
  await page.locator('#offlineExamBtn').click();
  await page.locator('.quiz-choice-btn').first().click();
  await page.keyboard.press('Escape');
  await page.locator('#resumeExamBtn').click();
  await page.locator('.quiz-choice-btn').first().click();
  await page.locator('#quizNextBtn').click();
  await page.locator('.quiz-choice-btn').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#resumeExamBtn')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('asn_resume_exam_v1'))).toBeNull();
});
