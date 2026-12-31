import { test, expect } from '@playwright/test';
import {
  FOUNDATIONAL_QUESTIONS,
  ASSOCIATE_QUESTIONS,
  PROFESSIONAL_QUESTIONS,
  SPECIALTY_QUESTIONS,
  BUSINESS_QUESTIONS,
  getOfflineExamPlan,
  getOfflineExamQuestions,
} from '../js/data/offline-exam-bank.js';
import { DAILY_CHALLENGE_QUESTIONS, getDailyChallengeQuestions } from '../js/data/daily-challenge.js';
import { EXAM_MOCK_CONFIG } from '../js/quiz.js';

const BANK = [
  ...FOUNDATIONAL_QUESTIONS,
  ...ASSOCIATE_QUESTIONS,
  ...PROFESSIONAL_QUESTIONS,
  ...SPECIALTY_QUESTIONS,
  ...BUSINESS_QUESTIONS,
];
const strip = (s) => s.replace(/^[A-D]\. /, '');

/** 出題された問題が、バンクの同じ問題と同じ選択肢・同じ正解を持つことを確かめる。 */
function expectSameAsBank(served, bank, locale) {
  const q = locale === 'en' ? 'questionEn' : 'question';
  const c = locale === 'en' ? 'choicesEn' : 'choices';
  const raw = bank.find((x) => x[q] === served.question);
  expect(raw, served.question).toBeTruthy();
  expect(served.choices.map((s) => s.slice(0, 3))).toEqual(['A. ', 'B. ', 'C. ', 'D. ']);
  expect(served.choices.map(strip).sort()).toEqual(raw[c].map(strip).sort());
  expect(strip(served.choices[served.correctIndex])).toBe(strip(raw[c][raw.correctIndex]));
}

test.describe('built-in question banks (no API key)', () => {
  test('shuffling keeps the choices and the right answer, in ja and en', () => {
    for (const examId of Object.keys(EXAM_MOCK_CONFIG)) {
      for (const locale of ['ja', 'en']) {
        const questions = getOfflineExamQuestions(examId, 65, { locale, seed: 'attempt-1' });
        for (const q of questions) expectSameAsBank(q, BANK, locale);
      }
    }
    for (const locale of ['ja', 'en']) {
      for (const q of getDailyChallengeQuestions(24, new Date(2027, 0, 5), locale)) {
        expectSameAsBank(q, DAILY_CHALLENGE_QUESTIONS, locale);
      }
    }
  });

  test('the position of the right answer does not give it away', () => {
    // 1 つの記号だけを選び続けても、合格点には遠く届かない。
    const share = (questions) => {
      const counts = [0, 0, 0, 0];
      for (const q of questions) counts[q.correctIndex] += 1;
      return Math.max(...counts) / questions.length;
    };
    for (const examId of ['clf-c02', 'saa-c03']) {
      for (const seed of ['a', 'b', 'c', 'd', 'e']) {
        expect(share(getOfflineExamQuestions(examId, 65, { seed })), `${examId} ${seed}`).toBeLessThan(0.5);
      }
    }
    const year = [];
    for (let i = 0; i < 365; i += 1) year.push(...getDailyChallengeQuestions(5, new Date(2027, 0, 1 + i)));
    expect(share(year)).toBeLessThan(0.35);
  });

  test('the same seed or day gives the same order in both languages; another attempt differs', () => {
    const positions = (locale, seed) => getOfflineExamQuestions('saa-c03', 65, { locale, seed }).map((q) => q.correctIndex);
    expect(positions('ja', 'x')).toEqual(positions('en', 'x'));
    expect(positions('ja', 'x')).not.toEqual(positions('ja', 'y'));
    const day = new Date(2027, 0, 5);
    expect(getDailyChallengeQuestions(5, day, 'ja')).toEqual(getDailyChallengeQuestions(5, day, 'ja'));
    expect(getDailyChallengeQuestions(5, day, 'ja').map((q) => q.correctIndex))
      .toEqual(getDailyChallengeQuestions(5, day, 'en').map((q) => q.correctIndex));
  });

  test('no explanation refers to a choice by its letter', () => {
    const byLetter = /選択肢\s*[A-D]|[「(（][A-D][」)）]\s*(は|が)|\b(option|choice|answer) [A-D]\b/i;
    for (const q of [...BANK, ...DAILY_CHALLENGE_QUESTIONS]) {
      expect(q.explanation).not.toMatch(byLetter);
      expect(q.explanationEn).not.toMatch(byLetter);
    }
  });

  test('the plan states the real size, with the official time per question', () => {
    expect(getOfflineExamPlan('saa-c03')).toEqual({ questionCount: 65, timeLimitMin: 130, isFullLength: true });
    for (const [examId, official] of Object.entries(EXAM_MOCK_CONFIG)) {
      const plan = getOfflineExamPlan(examId);
      expect(getOfflineExamQuestions(examId, plan.questionCount)).toHaveLength(plan.questionCount);
      expect(plan.isFullLength).toBe(plan.questionCount === official.questionCount);
      const perQuestion = official.timeLimitMin / official.questionCount;
      expect(plan.timeLimitMin).toBeGreaterThanOrEqual(plan.questionCount * perQuestion);
      expect(plan.timeLimitMin).toBeLessThan(plan.questionCount * perQuestion + 1);
    }
  });
});

test.describe('practice exam entry on the dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const state = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      localStorage.setItem('asn_locale', 'en');
    });
  });

  test('a full-length exam is announced with its size and starts with the full time', async ({ page }) => {
    await page.goto('/#saa');
    await expect(page.locator('#offlineExamLabel')).toHaveText('Practice Exam (no API key)');
    await expect(page.locator('#offlineExamHint')).toContainText('65 questions in 130 minutes');
    await page.locator('#offlineExamBtn').click();
    await expect(page.locator('#quizTimerValue')).toHaveText(/^(130:00|129:\d\d|2:10:00|2:09:\d\d)$/);
  });

  test('a small bank is called a mini exam and gets a matching time limit', async ({ page }) => {
    await page.goto('/#scs');
    const plan = getOfflineExamPlan('scs-c03');
    expect(plan.isFullLength).toBe(false);
    await expect(page.locator('#offlineExamLabel')).toHaveText('Mini Exam (no API key)');
    await expect(page.locator('#offlineExamHint')).toContainText(`${plan.questionCount} questions in`);
    await page.locator('#offlineExamBtn').click();
    await expect(page.locator('#modalTitle')).toContainText('Mini Exam');
    await expect(page.locator('#quizTimerValue')).toHaveText(new RegExp(`^(${plan.timeLimitMin}:00|${plan.timeLimitMin - 1}:\\d\\d)$`));
  });

  test('on a phone the explanation shows its source link once, inside the dialog', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/#saa');
    await page.locator('#offlineExamBtn').click();
    await page.locator('.quiz-choice-btn').first().click();
    const box = page.locator('#quizExplanation');
    await expect(box.locator('[data-quiz-sources] a')).toHaveCount(1);
    expect((await box.innerText()).match(/https:\/\//g)).toHaveLength(1);
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
