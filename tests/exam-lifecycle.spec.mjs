import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { EXAM_LIFECYCLE } from '../js/data/exam-lifecycle.js';
import {
  LIFECYCLE_STATUSES,
  toLocalDateKey,
  getActiveLifecyclePhase,
  getExamLifecycleNotice,
} from '../js/examLifecycle.js';
import { parseExamDate } from '../js/examSchedule.js';
import { ALL_EXAMS, EXAM_CATEGORIES, getPublicExams, loadAllExams } from '../js/exams.js';
import { EXAM_MOCK_CONFIG, getExamLevel } from '../js/quiz.js';
import { buildExamGroundingPrompt } from '../js/chat.js';

await loadAllExams(); // js/exams.js starts with the outlines only

// Exam version updates and retirements (AWS announcements re-checked on 2026-12-24):
// MLA-C01 → MLA-C02 (both study pages are on the site until MLA-C01 closes) and
// ANS-C01 retiring with no successor. SAP-C02 → SAP-C03 and DVA-C02 → DVA-C03 are
// done: the site switched to the new exam IDs, so they have no notice any more
// (tests/exam-versions.spec.mjs covers the switch). js/data/exam-lifecycle.js holds
// the schedule and js/examLifecycle.js picks the date-dependent notice shown in the
// banner, the sidebar badge and the AI chat.
//
// The first blocks are pure-logic (no browser) with a fixed "now", mirroring
// tests/exam-schedule.spec.mjs. The last block checks the banner in the real page.

const at = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0); // local noon
const STATUSES = Object.values(LIFECYCLE_STATUSES);
const AWS_HOSTS = ['aws.amazon.com', 'docs.aws.amazon.com'];

function nextDayKey(key) {
  const d = parseExamDate(key);
  d.setDate(d.getDate() + 1);
  return toLocalDateKey(d);
}

test.describe('examLifecycle – date logic', () => {
  test('toLocalDateKey formats the local calendar day', () => {
    expect(toLocalDateKey(at(2026, 1, 5))).toBe('2026-01-05');
    expect(toLocalDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(toLocalDateKey(new Date('invalid'))).toBeNull();
    expect(toLocalDateKey('2026-01-05')).toBeNull();
  });

  test('phase boundaries are inclusive on both ends', () => {
    const entry = EXAM_LIFECYCLE['mla-c01'];
    expect(getActiveLifecyclePhase(entry, at(2026, 12, 25)).status).toBe('updating');
    expect(getActiveLifecyclePhase(entry, new Date(2027, 0, 13, 23, 59)).status).toBe('updating');
    expect(getActiveLifecyclePhase(entry, new Date(2027, 0, 14, 0, 0)).status).toBe('superseded');
    expect(getActiveLifecyclePhase(entry, at(2030, 1, 1)).status).toBe('superseded');
  });

  test('missing entry / phases yield null', () => {
    expect(getActiveLifecyclePhase(null, at(2026, 10, 16))).toBeNull();
    expect(getActiveLifecyclePhase({ phases: [{ from: '2027-01-01', status: 'retired' }] }, at(2026, 10, 16))).toBeNull();
  });
});

test.describe('examLifecycle – announced schedule (2026-12-25)', () => {
  test('MLA-C01 is updating, MLA-C02 is upcoming and ANS is retiring', () => {
    const now = at(2026, 12, 25);
    expect(getExamLifecycleNotice('mla-c01', { now })).toMatchObject({
      status: 'updating', successorCode: 'MLA-C02', relatedExam: { id: 'mla-c02', code: 'MLA-C02' },
    });
    expect(getExamLifecycleNotice('mla-c02', { now })).toMatchObject({
      status: 'upcoming', successorCode: null, relatedExam: { id: 'mla-c01', code: 'MLA-C01' },
    });
    expect(getExamLifecycleNotice('ans-c01', { now })).toMatchObject({ status: 'retiring', successorCode: null, relatedExam: null });
  });

  test('switches on the AWS dates', () => {
    expect(getExamLifecycleNotice('mla-c01', { now: at(2027, 1, 13) }).status).toBe('updating');
    expect(getExamLifecycleNotice('mla-c01', { now: at(2027, 1, 14) }).status).toBe('superseded');
    // The "not generally available yet" notice ends on the day MLA-C02 becomes available.
    expect(getExamLifecycleNotice('mla-c02', { now: at(2027, 1, 13) }).status).toBe('upcoming');
    expect(getExamLifecycleNotice('mla-c02', { now: at(2027, 1, 14) })).toBeNull();
    expect(getExamLifecycleNotice('ans-c01', { now: at(2026, 12, 31) }).status).toBe('retiring');
    expect(getExamLifecycleNotice('ans-c01', { now: at(2027, 1, 1) }).status).toBe('retired');
  });

  test('exams without an announced change have no notice (CLF-C02 stays current)', () => {
    // SAP-C03 and DVA-C03 are the current versions; the replaced IDs have no entry either.
    for (const id of ['clf-c02', 'aif-c01', 'saa-c03', 'sap-c03', 'dva-c03', 'soa-c03', 'dea-c01', 'dop-c02', 'aip-c01', 'scs-c03', 'aib-c01', 'sap-c02', 'dva-c02']) {
      expect(getExamLifecycleNotice(id, { now: at(2026, 12, 25) }), id).toBeNull();
    }
    expect(getExamLifecycleNotice('', { now: at(2026, 12, 25) })).toBeNull();
    expect(getExamLifecycleNotice('toString', { now: at(2026, 12, 25) })).toBeNull();
  });

  test('localizes the message and source URLs', () => {
    const now = at(2026, 12, 25);
    const ja = getExamLifecycleNotice('mla-c01', { now, locale: 'ja' });
    const en = getExamLifecycleNotice('mla-c01', { now, locale: 'en' });
    expect(ja.message).toContain('2027年1月13日');
    expect(en.message).toContain('January 13, 2027');
    expect(ja.sources.some((s) => s.url.startsWith('https://aws.amazon.com/jp/'))).toBe(true);
    expect(en.sources.every((s) => !s.url.includes('/jp/') && !s.url.includes('/ja_jp/'))).toBe(true);
  });

  test('AI-translated locales (e.g. ko) fall back to the English message, not Japanese (#197)', () => {
    const now = at(2026, 10, 16);
    const ko = getExamLifecycleNotice('mla-c01', { now, locale: 'ko' });
    const en = getExamLifecycleNotice('mla-c01', { now, locale: 'en' });
    expect(ko.message).toBe(en.message);
    expect(ko.sources).toEqual(en.sources);
  });
});

test.describe('exam-lifecycle.js – data integrity', () => {
  const examIds = new Set(ALL_EXAMS.map((e) => e.id));
  const publicIds = new Set(getPublicExams().map((e) => e.id));

  test('covers exactly the exams with an announced change', () => {
    expect(Object.keys(EXAM_LIFECYCLE).sort()).toEqual(['ans-c01', 'mla-c01', 'mla-c02']);
  });

  for (const [examId, entry] of Object.entries(EXAM_LIFECYCLE)) {
    test(`${examId}: phases, messages and sources are well-formed`, () => {
      expect(examIds.has(examId)).toBe(true);
      const code = ALL_EXAMS.find((e) => e.id === examId).code;

      if (entry.successorCode !== null) expect(entry.successorCode).toMatch(/^[A-Z]{3}-C\d{2}$/);
      expect(parseExamDate(entry.verifiedAt)).not.toBeNull();

      const phases = entry.phases;
      expect(phases.length).toBeGreaterThan(0);
      expect(phases[0].from).toBeUndefined(); // starts open-ended
      const last = phases[phases.length - 1];
      if (last.status === 'upcoming') {
        // The notice of a not-yet-available version ends when it becomes available.
        expect(parseExamDate(last.until)).not.toBeNull();
      } else {
        expect(last.until).toBeUndefined(); // never disappears
      }
      // The other version's study page, when the site has both, must be a public exam.
      for (const [idKey, codeKey] of [['successorExamId', 'successorCode'], ['predecessorExamId', 'predecessorCode']]) {
        if (!entry[idKey]) continue;
        expect(publicIds.has(entry[idKey]), `${examId}.${idKey}`).toBe(true);
        expect(ALL_EXAMS.find((e) => e.id === entry[idKey]).code).toBe(entry[codeKey]);
      }
      phases.forEach((phase, i) => {
        expect(STATUSES).toContain(phase.status);
        const retirement = phase.status === 'retiring' || phase.status === 'retired';
        if (phase.status === 'upcoming') {
          expect(entry.successorCode).toBeNull();
          expect(entry.predecessorCode).toMatch(/^[A-Z]{3}-C\d{2}$/);
        } else {
          expect(retirement).toBe(entry.successorCode === null);
        }
        if (phase.from) expect(parseExamDate(phase.from)).not.toBeNull();
        if (phase.until) expect(parseExamDate(phase.until)).not.toBeNull();
        if (i > 0) expect(phase.from).toBe(nextDayKey(phases[i - 1].until)); // contiguous
        for (const text of [phase.message, phase.messageEn]) {
          expect(typeof text).toBe('string');
          expect(text).toContain(code);
          if (entry.successorCode) expect(text).toContain(entry.successorCode);
          if (entry.predecessorCode) expect(text).toContain(entry.predecessorCode);
        }
      });

      expect(entry.sources.length).toBeGreaterThan(0);
      for (const source of entry.sources) {
        expect(source.title && source.titleEn).toBeTruthy();
        for (const url of [source.url, source.urlEn]) {
          const { protocol, hostname } = new URL(url);
          expect(protocol).toBe('https:');
          expect(AWS_HOSTS).toContain(hostname);
        }
      }
    });
  }

  test('every status has a title and badge string in ja and en', () => {
    for (const lang of ['ja', 'en']) {
      const dict = JSON.parse(readFileSync(`js/locales/${lang}.json`, 'utf8')).examLifecycle;
      expect(typeof dict.sources).toBe('string');
      for (const status of STATUSES) {
        expect(typeof dict.title[status]).toBe('string');
        expect(typeof dict.badge[status]).toBe('string');
      }
    }
  });
});

test.describe('mock exam parameters follow the official exam format', () => {
  test('AIF-C01 is 65 questions / 90 minutes and AIP-C01 is 75 questions / 180 minutes', () => {
    expect(EXAM_MOCK_CONFIG['aif-c01']).toMatchObject({ questionCount: 65, timeLimitMin: 90 });
    expect(EXAM_MOCK_CONFIG['aip-c01']).toMatchObject({ questionCount: 75, timeLimitMin: 180 });
  });

  test('every exam has a mock config whose level matches its sidebar category', () => {
    for (const exam of ALL_EXAMS) {
      const category = EXAM_CATEGORIES.find((c) => c.examIds.includes(exam.id));
      expect(EXAM_MOCK_CONFIG[exam.id], exam.id).toBeTruthy();
      expect(getExamLevel(exam.id), exam.id).toBe(category.labelEn);
    }
  });
});

test.describe('AI chat grounding includes the version schedule', () => {
  const exam = ALL_EXAMS.find((e) => e.id === 'mla-c01');
  const now = at(2026, 12, 25);

  test('Japanese prompt states the schedule and that the successor exists', () => {
    const lifecycleNotice = getExamLifecycleNotice('mla-c01', { now, locale: 'ja' });
    const prompt = buildExamGroundingPrompt(exam, { isJa: true, lifecycleNotice });
    expect(prompt).toContain('【試験バージョンの改定・廃止予定（AWS 公式発表）】');
    expect(prompt).toContain(lifecycleNotice.message);
    expect(prompt).toContain('MLA-C02 は AWS が発表済みの実在する試験バージョンです');
    expect(prompt).toContain('https://aws.amazon.com/jp/blogs/news/september-2026-new-offerings/');
  });

  test('English prompt states the schedule; no block without a notice', () => {
    const lifecycleNotice = getExamLifecycleNotice('mla-c01', { now, locale: 'en' });
    const prompt = buildExamGroundingPrompt(exam, { isJa: false, lifecycleNotice });
    expect(prompt).toContain('[Exam version update / retirement — announced by AWS]');
    expect(prompt).toContain('MLA-C02 is a real, announced exam version');
    expect(buildExamGroundingPrompt(exam, { isJa: false })).not.toContain('announced by AWS]');
    expect(buildExamGroundingPrompt(exam, { isJa: true })).not.toContain('改定・廃止予定');
  });

  test('the upcoming version is grounded with its availability date and no invented successor', () => {
    const mla2 = ALL_EXAMS.find((e) => e.id === 'mla-c02');
    const lifecycleNotice = getExamLifecycleNotice('mla-c02', { now, locale: 'en' });
    const prompt = buildExamGroundingPrompt(mla2, { isJa: false, lifecycleNotice });
    expect(prompt).toContain('January 14, 2027');
    expect(prompt).toContain('ME1-C02');
    expect(prompt).not.toContain('is a real, announced exam version');
  });

  test('retirement notices do not invent a successor', () => {
    const lifecycleNotice = getExamLifecycleNotice('ans-c01', { now, locale: 'en' });
    const ansExam = ALL_EXAMS.find((e) => e.id === 'ans-c01');
    const prompt = buildExamGroundingPrompt(ansExam, { isJa: false, lifecycleNotice });
    expect(prompt).toContain('December 31, 2026');
    expect(prompt).not.toContain('is a real, announced exam version');
  });
});

test.describe('exam lifecycle banner – browser', () => {
  // Page loads can take 10–20 s on a busy local machine (CDN assets, uncached modules).
  test.describe.configure({ timeout: 90000 });

  async function open(page, { hash, locale = 'ja', date }) {
    await page.clock.setFixedTime(date);
    await page.addInitScript((lang) => {
      localStorage.setItem('asn_locale', lang);
      localStorage.setItem(
        'asn_study_state_v1',
        JSON.stringify({ schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] }),
      );
    }, locale);
    await page.goto(`/#${hash}`);
    // Locator waits poll from the test runner, so they are not affected by the fixed clock
    // (an in-page waitForFunction poll stalls under page.clock in Chromium).
    await page.locator('#examSidebarContent .exam-sidebar-item[data-exam-id]').first().waitFor({ state: 'attached' });
  }

  test('MLA-C01 shows the MLA-C02 schedule, a sidebar badge and a link to the MLA-C02 page', async ({ page }) => {
    await open(page, { hash: 'mla-c01', date: at(2026, 12, 25) });
    const box = page.locator('#examLifecycleNotice');
    await expect(box).not.toHaveClass(/(^|\s)hidden(\s|$)/);
    await expect(box).toHaveAttribute('data-lifecycle-status', 'updating');
    await expect(page.locator('#examLifecycleNoticeTitle')).toHaveText('MLA-C02 への改定のお知らせ');
    await expect(page.locator('#examLifecycleNoticeText')).toContainText('2027年1月13日');
    await expect(page.locator('#examLifecycleNoticeSources a').first()).toHaveAttribute('href', /^https:\/\/aws\.amazon\.com\//);
    await expect(page.locator('.exam-sidebar-item[data-exam-id="mla-c01"] .exam-lifecycle-badge')).toHaveText('改定予定');
    await expect(page.locator('.exam-sidebar-item[data-exam-id="mla-c02"] .exam-lifecycle-badge')).toHaveText('新版');
    await expect(page.locator('.exam-sidebar-item[data-exam-id="clf-c02"] .exam-lifecycle-badge')).toHaveCount(0);
    // SAP-C03 / DVA-C03 are the current versions: no badge.
    await expect(page.locator('.exam-sidebar-item[data-exam-id="sap-c03"] .exam-lifecycle-badge')).toHaveCount(0);
    await expect(page.locator('.exam-sidebar-item[data-exam-id="dva-c03"] .exam-lifecycle-badge')).toHaveCount(0);

    // The banner links to the new version's study page, which says it is not available yet
    // and links back.
    const related = page.locator('#examLifecycleNoticeRelated');
    await expect(related).toHaveText('MLA-C02 の学習ページを開く');
    await related.click();
    await expect(page.locator('#examCodeBadge')).toHaveText('MLA-C02');
    await expect(box).toHaveAttribute('data-lifecycle-status', 'upcoming');
    await expect(page.locator('#examLifecycleNoticeTitle')).toHaveText('MLA-C02 は一般提供前の新バージョンです');
    await expect(page.locator('#examLifecycleNoticeText')).toContainText('2027年1月14日');
    await expect(page.locator('#examLifecycleNoticeRelated')).toHaveText('MLA-C01 の学習ページを開く');
  });

  test('after the last day MLA-C01 says it was superseded and MLA-C02 has no notice', async ({ page }) => {
    await open(page, { hash: 'mla-c01', date: at(2027, 1, 20) });
    const box = page.locator('#examLifecycleNotice');
    await expect(box).toHaveAttribute('data-lifecycle-status', 'superseded');
    await expect(page.locator('#examLifecycleNoticeTitle')).toHaveText('MLA-C02 へ改定されました');
    await expect(page.locator('.exam-sidebar-item[data-exam-id="mla-c01"] .exam-lifecycle-badge')).toHaveText('旧版');
    await expect(page.locator('.exam-sidebar-item[data-exam-id="mla-c02"] .exam-lifecycle-badge')).toHaveCount(0);
    await page.locator('#examLifecycleNoticeRelated').click();
    await expect(page.locator('#examCodeBadge')).toHaveText('MLA-C02');
    await expect(box).toHaveClass(/(^|\s)hidden(\s|$)/);
  });

  test('CLF-C02 shows no banner, and switching to the beginner guide hides it', async ({ page }) => {
    const box = page.locator('#examLifecycleNotice');
    const hidden = /(^|\s)hidden(\s|$)/;
    await open(page, { hash: 'clf', date: at(2026, 12, 25) });
    await expect(box).toHaveClass(hidden);
    // Switch via the sidebar (dispatchEvent: the sidebar drawer is off-canvas until opened).
    await page.locator('.exam-sidebar-item[data-exam-id="mla-c01"]').dispatchEvent('click');
    await expect(box).not.toHaveClass(hidden);
    await page.locator('.exam-sidebar-item[data-exam-id="__beginner__"]').dispatchEvent('click');
    await expect(box).toHaveClass(hidden);
  });

  test('English: ANS-C01 retirement notice and badge', async ({ page }) => {
    await open(page, { hash: 'ans', locale: 'en', date: at(2026, 10, 20) });
    await expect(page.locator('#examLifecycleNoticeTitle')).toHaveText('ANS-C01 is being retired');
    await expect(page.locator('#examLifecycleNoticeText')).toContainText('December 31, 2026');
    await expect(page.locator('#examLifecycleNoticeSources')).toContainText('Sources (AWS):');
    await expect(page.locator('.exam-sidebar-item[data-exam-id="ans-c01"] .exam-lifecycle-badge')).toHaveText('Retiring');
  });
});
