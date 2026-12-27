import { test, expect } from '@playwright/test';
import {
  FOUNDATIONAL_QUESTIONS,
  ASSOCIATE_QUESTIONS,
  PROFESSIONAL_QUESTIONS,
  SPECIALTY_QUESTIONS,
  BUSINESS_QUESTIONS,
} from '../js/data/offline-exam-bank.js';
import { DAILY_CHALLENGE_QUESTIONS } from '../js/data/daily-challenge.js';

const BANK = [
  ...FOUNDATIONAL_QUESTIONS,
  ...ASSOCIATE_QUESTIONS,
  ...PROFESSIONAL_QUESTIONS,
  ...SPECIALTY_QUESTIONS,
  ...BUSINESS_QUESTIONS,
];

/** 提供終了・新規受付終了のため、選択肢に出さないもの（2026-12 に AWS の公式ページで確認）。 */
const WITHDRAWN = [
  'デベロッパーサポート', 'Developer Support',
  'B. ビジネスサポート', 'C. ビジネスサポート', 'B. Business Support', 'C. Business Support',
  'AWS OpsWorks', 'Amazon Forecast',
];

test('every question has four distinct, labelled choices in both languages', () => {
  for (const q of [...BANK, ...DAILY_CHALLENGE_QUESTIONS]) {
    for (const choices of [q.choices, q.choicesEn]) {
      expect(choices.map((c) => c.slice(0, 3)), q.question).toEqual(['A. ', 'B. ', 'C. ', 'D. ']);
      expect(new Set(choices.map((c) => c.slice(3))).size, q.question).toBe(4);
    }
    expect(q.correctIndex, q.question).toBeGreaterThanOrEqual(0);
    expect(q.correctIndex, q.question).toBeLessThan(4);
    for (const field of ['question', 'questionEn', 'explanation', 'explanationEn']) expect(q[field], q.question).toBeTruthy();
  }
});

test('every exam question cites an AWS page', () => {
  for (const q of BANK) {
    expect(q.reference, q.question).toMatch(/^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com)\/\S+$/);
  }
});

test('withdrawn plans and services are not offered as choices', () => {
  for (const q of [...BANK, ...DAILY_CHALLENGE_QUESTIONS]) {
    for (const choice of [...q.choices, ...q.choicesEn]) {
      for (const name of WITHDRAWN) expect(choice.endsWith(name), `${q.question}: ${choice}`).toBe(false);
    }
  }
});
