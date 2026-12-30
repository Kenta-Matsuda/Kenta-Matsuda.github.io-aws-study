import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  STAMP_REWARDS,
  STAMP_CYCLE_LENGTH,
  MAX_STREAK_FREEZES,
  FREEZE_EARN_EVERY,
  DAILY_XP,
  DAILY_XP_REASONS,
  COMEBACK_MIN_DAYS,
  toDayString,
  addDays,
  dayDiff,
  isoWeekKey,
  isoWeekStart,
  msUntilNextLocalDay,
  formatCountdown,
  getDayPart,
  mulberry32,
  createDailyState,
  activeDaysFromOffsets,
  getStampStatus,
  claimStamp,
  advanceStreak,
  describeStreak,
  buildWeekStrip,
  getQuestionRecord,
  recordQuestionAnswer,
  getRitualStatus,
  markRitualStep,
  detectComeback,
  registerVisit,
  claimComebackBonus,
  getWeeklyRecap,
  dismissWeeklyRecap,
  pickMascotMood,
  normalizeReminderTime,
  escapeIcsText,
  foldIcsLine,
  buildDailyReminderIcs,
  buildGoogleCalendarUrl,
} from '../js/dailyRitual.js';
import {
  QUESTION_LEVELS,
  examIdOfQuestionSource,
  getExamQuestionOfTheDay,
  getQuestionOfTheDay,
  getQuestionPool,
  normalizeQuestionLocale,
} from '../js/dailyQuestion.js';
import { loadLessonItems } from '../js/caseLessons.js';
import { getPublicExams } from '../js/exams.js';

// Daily hub (the "today" area at the top of the page).
//
// Part 1 is pure logic: every date is passed in, so nothing here reads the wall clock.
// Part 2 boots the real page with a frozen clock and a fixed time zone.

const __dirname = dirname(fileURLToPath(import.meta.url));
const readLocale = (code) => JSON.parse(readFileSync(join(__dirname, '..', 'js', 'locales', `${code}.json`), 'utf8'));

const D1 = '2026-12-01'; // Tuesday

/** Run `days` consecutive study days starting at `start`, the way the app feeds the streak. */
function studyEveryDay(start, days) {
  let streak = null;
  const active = [];
  let last = null;
  for (let i = 0; i < days; i += 1) {
    const today = addDays(start, i);
    active.push(today);
    last = advanceStreak(streak, { today, activeDays: active.slice(-7) });
    streak = last.streak;
  }
  return { streak, info: last.info, active };
}

test.describe('daily hub – local dates (no wall clock)', () => {
  test('day arithmetic, ISO weeks, countdown and day parts', () => {
    expect(toDayString(new Date(2026, 11, 24, 23, 59, 59))).toBe('2026-12-24');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayDiff('2026-12-24', '2027-01-03')).toBe(10);
    expect(isoWeekKey('2026-12-24')).toBe('2026-W52');
    expect(isoWeekKey('2026-12-28')).toBe('2026-W53');
    expect(isoWeekKey('2027-01-04')).toBe('2027-W01');
    expect(isoWeekStart('2026-12-24')).toBe('2026-12-21');
    expect(msUntilNextLocalDay(new Date(2026, 11, 24, 23, 59, 30))).toBe(30000);
    expect(formatCountdown(3661000)).toBe('01:01:01');
    expect(formatCountdown(-5)).toBe('00:00:00');
    expect([3, 5, 10, 11, 17, 18, 23].map((h) => getDayPart(new Date(2026, 11, 24, h)))).toEqual([
      'night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening',
    ]);
  });
});

test.describe('daily hub – login stamp card', () => {
  test('first claim gives day 1, and the same day cannot be claimed twice', () => {
    const fresh = createDailyState();
    expect(getStampStatus(fresh, D1)).toMatchObject({ claimable: true, claimedToday: false, filled: 0, nextDay: 1, reward: 5 });

    const first = claimStamp(fresh, D1);
    expect(first).toMatchObject({ claimed: true, day: 1, xp: 5, cycleCompleted: false });
    expect(getStampStatus(first.state, D1)).toMatchObject({ claimable: false, claimedToday: true, filled: 1 });

    const again = claimStamp(first.state, D1);
    expect(again.claimed).toBe(false);
    expect(again.xp).toBe(0);
    expect(again.state.stamp).toEqual(first.state.stamp);
  });

  test('a full week pays 5, 5, 10, 10, 15, 15, 30 and then starts over', () => {
    expect([...STAMP_REWARDS]).toEqual([5, 5, 10, 10, 15, 15, 30]);
    let state = createDailyState();
    const seen = [];
    for (let i = 0; i < STAMP_CYCLE_LENGTH + 1; i += 1) {
      const res = claimStamp(state, addDays(D1, i));
      state = res.state;
      seen.push([res.day, res.xp, res.cycleCompleted]);
    }
    expect(seen).toEqual([
      [1, 5, false], [2, 5, false], [3, 10, false], [4, 10, false], [5, 15, false], [6, 15, false], [7, 30, true],
      [1, 5, false],
    ]);
  });

  test('missing a day restarts the card at day 1', () => {
    let state = claimStamp(createDailyState(), D1).state;
    state = claimStamp(state, addDays(D1, 1)).state; // day 2
    const afterGap = addDays(D1, 3); // skipped one day
    expect(getStampStatus(state, afterGap)).toMatchObject({ claimable: true, filled: 0, nextDay: 1, reward: 5, restarted: true });
    expect(claimStamp(state, afterGap)).toMatchObject({ claimed: true, day: 1, xp: 5 });
  });

  test('stamp XP is logged as a bonus, so a stamp alone never counts as a study day', () => {
    const { state } = claimStamp(createDailyState(), D1);
    expect(state.log[D1]).toEqual({ xp: 0, bonus: 5 });
    // The XP ring only knows "5 XP today"; the log says all of it was the stamp.
    expect(activeDaysFromOffsets({ today: D1, offsets: [5, 0, 0, 0, 0, 0, 0], log: state.log })).toEqual([]);
    // Once real study XP is added on top, the day counts.
    expect(activeDaysFromOffsets({ today: D1, offsets: [15, 0, 0, 0, 0, 0, 0], log: state.log })).toEqual([D1]);
  });
});

test.describe('daily hub – streak and rest tickets (streak freeze)', () => {
  test('a ticket is earned every 7 streak days, up to the maximum', () => {
    expect(FREEZE_EARN_EVERY).toBe(7);
    expect(MAX_STREAK_FREEZES).toBe(2);

    const six = studyEveryDay('2026-11-01', 6);
    expect(six.streak).toMatchObject({ count: 6, freezes: 0 });
    expect(six.info.nextFreezeIn).toBe(1);

    const seven = studyEveryDay('2026-11-01', 7);
    expect(seven.streak).toMatchObject({ count: 7, freezes: 1 });
    expect(seven.info.earnedFreezeToday).toBe(true);

    const thirty = studyEveryDay('2026-10-01', 30);
    expect(thirty.streak.count).toBe(30);
    expect(thirty.streak.freezes).toBe(MAX_STREAK_FREEZES);
  });

  test('before studying today the streak is kept but marked at risk', () => {
    const { streak, active } = studyEveryDay('2026-11-01', 7);
    const next = advanceStreak(streak, { today: '2026-11-08', activeDays: active });
    expect(next.info).toMatchObject({ current: 7, hadActivityToday: false, atRisk: true });
    expect(describeStreak(next.streak, '2026-11-08')).toMatchObject({ current: 7, atRisk: true });
  });

  test('one missed day is bridged by a ticket, and the missed day is not counted', () => {
    const { streak, active } = studyEveryDay('2026-11-01', 7); // 7 days, 1 ticket
    const back = advanceStreak(streak, { today: '2026-11-09', activeDays: [...active, '2026-11-09'] });
    expect(back.streak.count).toBe(8); // 7 studied days + today, NOT 9
    expect(back.streak.freezes).toBe(0);
    expect(back.info.frozenDays).toEqual(['2026-11-08']);
    expect(back.info.protectedYesterday).toBe(true);
  });

  test('without a ticket a missed day resets the streak', () => {
    const days = ['2026-11-01', '2026-11-02', '2026-11-03'];
    const three = advanceStreak(null, { today: '2026-11-03', activeDays: days });
    expect(three.streak).toMatchObject({ count: 3, freezes: 0 });
    const back = advanceStreak(three.streak, { today: '2026-11-05', activeDays: [...days, '2026-11-05'] });
    expect(back.streak.count).toBe(1);
    expect(back.streak.best).toBe(3);
    expect(back.info.frozenDays).toEqual([]);
  });

  test('a gap longer than the tickets on hand resets, and does not waste the ticket', () => {
    const { streak, active } = studyEveryDay('2026-11-01', 7); // 1 ticket
    const back = advanceStreak(streak, { today: '2026-11-10', activeDays: [...active, '2026-11-10'] }); // missed 2 days
    expect(back.streak.count).toBe(1);
    expect(back.streak.freezes).toBe(1);
    expect(back.info.frozenDays).toEqual([]);
  });

  test('two tickets cover two missed days, one day each', () => {
    const twoTickets = { count: 19, through: '2026-11-20', freezes: 2, frozen: [], best: 19, lastActive: '2026-11-20', earnedDay: '2026-11-15' };
    const back = advanceStreak(twoTickets, { today: '2026-11-23', activeDays: ['2026-11-20', '2026-11-23'] });
    expect(back.streak.count).toBe(20);
    expect(back.streak.freezes).toBe(0);
    expect(back.info.frozenDays).toEqual(['2026-11-21', '2026-11-22']);
  });

  test('advancing twice on the same day changes nothing', () => {
    const { streak, active } = studyEveryDay('2026-11-01', 7);
    const once = advanceStreak(streak, { today: '2026-11-09', activeDays: [...active, '2026-11-09'] });
    const twice = advanceStreak(once.streak, { today: '2026-11-09', activeDays: [...active, '2026-11-09'] });
    expect(twice.streak).toEqual(once.streak);
  });

  test('never overstates: over a random year the count never exceeds real study days', () => {
    const random = mulberry32(20261224);
    let streak = null;
    let previous = 0;
    let chain = 0; // studied days since the streak last restarted (reference value)
    const active = [];
    for (let i = 0; i < 365; i += 1) {
      const today = addDays('2026-01-01', i);
      const studied = random() < 0.72;
      if (studied) active.push(today);
      const res = advanceStreak(streak, { today, activeDays: active.filter((d) => dayDiff(d, today) <= 6) });
      streak = res.streak;

      expect(res.info.current).toBe(streak.count);
      expect(streak.freezes).toBeGreaterThanOrEqual(0);
      expect(streak.freezes).toBeLessThanOrEqual(MAX_STREAK_FREEZES);
      // A day adds at most 1, and only when the learner really studied that day.
      expect(streak.count).toBeLessThanOrEqual(previous + (studied ? 1 : 0));
      // Days covered by a ticket are never study days.
      for (const frozen of res.info.frozenDays) expect(active).not.toContain(frozen);
      // Reference: the count can never be larger than the studied days in the current chain.
      if (streak.count < previous || (studied && streak.count === 1)) chain = streak.count;
      else if (studied) chain += 1;
      expect(streak.count).toBeLessThanOrEqual(chain);
      expect(streak.count).toBeLessThanOrEqual(active.length);
      if (studied) expect(streak.count).toBeGreaterThanOrEqual(1);
      previous = streak.count;
    }
  });

  test('week strip marks studied, protected, missed and today', () => {
    const strip = buildWeekStrip({ today: '2026-11-09', activeDays: ['2026-11-07'], frozenDays: ['2026-11-08'] });
    expect(strip.map((d) => d.day)).toEqual([
      '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09',
    ]);
    expect(strip.map((d) => d.status)).toEqual(['missed', 'missed', 'missed', 'missed', 'done', 'frozen', 'today']);
    expect(strip[6].isToday).toBe(true);
  });
});

test.describe("daily hub – today's question", () => {
  test('the same day, level and language always give the same question', () => {
    const a = getQuestionOfTheDay({ day: '2026-12-24', level: 'Foundational', locale: 'ja' });
    const b = getQuestionOfTheDay({ day: '2026-12-24', level: 'Foundational', locale: 'ja' });
    expect(a).toEqual(b);
    expect(a.choices).toHaveLength(4);
    expect(a.correctIndex).toBeGreaterThanOrEqual(0);
    expect(a.correctIndex).toBeLessThan(4);
    expect(a.explanation.length).toBeGreaterThan(0);
  });

  test('language tags are normalised, and both languages show the same question in the same order', () => {
    expect(normalizeQuestionLocale('ja-JP')).toBe('ja');
    expect(normalizeQuestionLocale('JA_jp')).toBe('ja');
    expect(normalizeQuestionLocale('en-US')).toBe('en');
    expect(normalizeQuestionLocale('fr')).toBe('en');

    const ja = getQuestionOfTheDay({ day: '2026-12-24', level: 'Foundational', locale: 'ja-JP' });
    const en = getQuestionOfTheDay({ day: '2026-12-24', level: 'Foundational', locale: 'en-US' });
    expect(ja.locale).toBe('ja');
    expect(en.locale).toBe('en');
    expect(en.id).toBe(ja.id);
    expect(en.correctIndex).toBe(ja.correctIndex);
    expect(ja.question).toMatch(/[ぁ-んァ-ヶ一-龯]/);
    expect(en.question).not.toMatch(/[ぁ-んァ-ヶ一-龯]/);
  });

  test('every level has a pool, questions rotate, and the answer position is shuffled', () => {
    for (const level of QUESTION_LEVELS) {
      expect(getQuestionPool(level).length).toBeGreaterThan(20);
      const q = getQuestionOfTheDay({ day: '2026-12-24', level, locale: 'en' });
      expect(q, `level ${level}`).toBeTruthy();
      expect(new Set(q.choices).size).toBe(4);
    }
    const ids = new Set();
    const positions = new Set();
    for (let i = 0; i < 60; i += 1) {
      const q = getQuestionOfTheDay({ day: addDays('2026-01-01', i), level: 'Foundational', locale: 'en' });
      ids.add(q.id);
      positions.add(q.correctIndex);
    }
    expect(ids.size).toBeGreaterThan(40);
    expect(positions.size).toBe(4);
  });

  test('an invalid day gives no question instead of a wrong one', () => {
    expect(getQuestionOfTheDay({ day: 'not-a-day', level: 'Foundational', locale: 'en' })).toBeNull();
    expect(getExamQuestionOfTheDay({ day: 'not-a-day', examId: 'aib-c01', items: [] })).toBeNull();
    expect(getExamQuestionOfTheDay({ day: '2026-12-24', examId: 'aib-c01', items: [] })).toBeNull();
  });

  // #328: the question used to come from a pool shared by exams of a similar level.
  test('every exam has its own question of the day, from its own cards', async () => {
    for (const { id: examId } of getPublicExams()) {
      const items = await loadLessonItems(examId);
      const byId = new Map(items.map((item) => [item.id, item]));
      const seen = new Set();
      const positions = new Set();
      for (let i = 0; i < 60; i += 1) {
        const day = addDays('2026-12-24', i);
        const q = getExamQuestionOfTheDay({ day, examId, items });
        expect(getExamQuestionOfTheDay({ day, examId, items })).toEqual(q);
        const item = byId.get(q.id);
        expect(item, `${examId} ${day}`).toBeTruthy();
        expect([...q.choices].sort()).toEqual(item.options.map((o) => o.text).sort());
        expect(q.choices[q.correctIndex]).toBe(item.options.find((o) => o.correct).text);
        expect(q.question).toBe(item.prompt);
        expect(q.explanation.length).toBeGreaterThan(0);
        expect(q.reference).toMatch(/^https:\/\//);
        expect(q.sourceLevel).toBe(examId.toUpperCase());
        expect(examIdOfQuestionSource(q.level)).toBe(examId);
        seen.add(q.id);
        positions.add(q.correctIndex);
      }
      expect(seen.size, `${examId}: no early repeats`).toBeGreaterThan(50);
      expect(positions.size, `${examId}: the answer moves`).toBeGreaterThan(1);
    }
    expect(examIdOfQuestionSource('Foundational')).toBe('');
    expect(examIdOfQuestionSource(undefined)).toBe('');
  });

  test('the answer is recorded once per day; a second answer earns nothing', () => {
    const right = recordQuestionAnswer(createDailyState(), { today: D1, level: 'Associate', choice: 2, correct: true });
    expect(right).toMatchObject({ recorded: true, xp: DAILY_XP.questionCorrect });
    expect(getQuestionRecord(right.state, D1)).toEqual({ answered: true, level: 'Associate', choice: 2, correct: true, xp: 10 });

    const again = recordQuestionAnswer(right.state, { today: D1, level: 'Associate', choice: 1, correct: false });
    expect(again).toMatchObject({ recorded: false, xp: 0 });
    expect(getQuestionRecord(again.state, D1)).toEqual(getQuestionRecord(right.state, D1));

    const wrong = recordQuestionAnswer(createDailyState(), { today: D1, level: 'Associate', choice: 1, correct: false });
    expect(wrong).toMatchObject({ recorded: true, xp: DAILY_XP.questionWrong });
    expect(DAILY_XP.questionWrong).toBeLessThan(DAILY_XP.questionCorrect);

    expect(getQuestionRecord(right.state, addDays(D1, 1)).answered).toBe(false);
  });
});

test.describe("daily hub – today's routine", () => {
  test('three steps complete the routine and the bonus is due exactly once', () => {
    let state = createDailyState();
    expect(getRitualStatus(state, D1)).toMatchObject({ doneCount: 0, total: 3, complete: false, bonusClaimed: false });

    let res = markRitualStep(state, 'question', D1);
    expect(res).toMatchObject({ changed: true, bonusDue: false });
    expect(markRitualStep(res.state, 'question', D1)).toMatchObject({ changed: false, bonusDue: false });

    res = markRitualStep(res.state, 'practice', D1);
    expect(res).toMatchObject({ changed: true, bonusDue: false });
    expect(getRitualStatus(res.state, D1)).toMatchObject({ doneCount: 2, complete: false });

    res = markRitualStep(res.state, 'explore', D1);
    expect(res).toMatchObject({ changed: true, bonusDue: true });
    expect(getRitualStatus(res.state, D1)).toMatchObject({ doneCount: 3, complete: true, bonusClaimed: true });

    // Nothing more to earn today, whatever is repeated.
    for (const step of ['question', 'practice', 'explore']) {
      expect(markRitualStep(res.state, step, D1)).toMatchObject({ changed: false, bonusDue: false });
    }
    state = res.state;
    expect(markRitualStep(state, 'unknown-step', D1)).toMatchObject({ changed: false, bonusDue: false });
    // A new day starts from zero.
    expect(getRitualStatus(state, addDays(D1, 1))).toMatchObject({ doneCount: 0, complete: false, bonusClaimed: false });
  });
});

test.describe('daily hub – welcome back', () => {
  test('three or more days away counts as a comeback; a first visit does not', () => {
    expect(COMEBACK_MIN_DAYS).toBe(3);
    expect(detectComeback({ lastSeenDay: '2026-12-01', today: '2026-12-03' })).toEqual({ isComeback: false, daysAway: 2 });
    expect(detectComeback({ lastSeenDay: '2026-12-01', today: '2026-12-04' })).toEqual({ isComeback: true, daysAway: 3 });
    expect(detectComeback({ lastSeenDay: '', today: '2026-12-04' }).isComeback).toBe(false);

    const first = registerVisit(createDailyState(), D1, {});
    expect(first).toMatchObject({ firstVisitToday: true, firstVisitEver: true });
    expect(first.comeback.active).toBe(false);

    const sameDay = registerVisit(first.state, D1, {});
    expect(sameDay).toMatchObject({ firstVisitToday: false, firstVisitEver: false });

    const soon = registerVisit(first.state, addDays(D1, 2), { lastStudyDay: D1, hasHistory: true });
    expect(soon.comeback.active).toBe(false);
  });

  test('the welcome-back bonus can be taken once', () => {
    const first = registerVisit(createDailyState(), D1, {});
    const back = registerVisit(first.state, addDays(D1, 4), { lastStudyDay: D1, hasHistory: true });
    expect(back.comeback).toEqual({ active: true, daysAway: 4, bonusClaimed: false });

    const claim = claimComebackBonus(back.state, addDays(D1, 4));
    expect(claim).toMatchObject({ claimed: true, xp: DAILY_XP.comeback });
    expect(claimComebackBonus(claim.state, addDays(D1, 4))).toMatchObject({ claimed: false, xp: 0 });
    // Not a comeback day: nothing to claim.
    expect(claimComebackBonus(first.state, D1)).toMatchObject({ claimed: false, xp: 0 });
  });
});

test.describe('daily hub – weekly recap', () => {
  const MONDAY = '2026-12-28';
  const lastWeekLog = {
    '2026-12-21': { xp: 55, bonus: 5 },
    '2026-12-23': { xp: 30, bonus: 5 },
    '2026-12-27': { xp: 60, bonus: 15 },
  };
  const answers = [
    { day: '2026-12-21', isCorrect: true },
    { day: '2026-12-21', isCorrect: false },
    { day: '2026-12-27', isCorrect: true },
    { day: '2026-12-28', isCorrect: true }, // this week: not part of the recap
    { day: '2026-12-20', isCorrect: true }, // the week before: not part of the recap
  ];
  const learner = (over = {}) => ({
    ...createDailyState(),
    visit: { lastDay: '2026-12-27', prevDay: '2026-12-25', firstDay: '2026-11-01', count: 9 },
    log: lastWeekLog,
    ...over,
  });

  test('shown on the first visit of a new ISO week, with last week only', () => {
    const { state } = registerVisit(learner(), MONDAY, { lastStudyDay: '2026-12-27', hasHistory: true });
    const recap = getWeeklyRecap(state, { today: MONDAY, answers });
    expect(recap.show).toBe(true);
    expect(recap.summary).toMatchObject({
      weekStart: '2026-12-21', weekEnd: '2026-12-27', xp: 145, activeDays: 3, questions: 3, correct: 2,
    });
    expect(recap.summary.accuracy).toBeCloseTo(2 / 3, 5);
  });

  test('not repeated on later days of the week, but shown if the first visit is mid-week', () => {
    const monday = registerVisit(learner(), MONDAY, { hasHistory: true }).state;
    const tuesday = registerVisit(monday, '2026-12-29', { hasHistory: true }).state;
    expect(getWeeklyRecap(tuesday, { today: '2026-12-29', answers }).show).toBe(false);

    const wednesdayFirst = registerVisit(learner(), '2026-12-30', { hasHistory: true }).state;
    expect(getWeeklyRecap(wednesdayFirst, { today: '2026-12-30', answers }).show).toBe(true);
  });

  test('dismissed, empty or incomplete weeks are not shown', () => {
    const monday = registerVisit(learner(), MONDAY, { hasHistory: true }).state;
    expect(getWeeklyRecap(dismissWeeklyRecap(monday, MONDAY), { today: MONDAY, answers }).show).toBe(false);

    const idle = registerVisit(learner({ log: {} }), MONDAY, {}).state;
    expect(getWeeklyRecap(idle, { today: MONDAY, answers: [] }).show).toBe(false);

    // The hub was first opened this Monday: the log cannot cover all of last week,
    // so no (possibly undercounted) numbers are shown.
    const newHere = registerVisit({ ...createDailyState(), log: lastWeekLog }, MONDAY, { hasHistory: true }).state;
    expect(getWeeklyRecap(newHere, { today: MONDAY, answers }).show).toBe(false);
  });
});

test.describe('daily hub – mascot mood', () => {
  test('mood follows the state of the day', () => {
    expect(pickMascotMood({ ritualComplete: true, lastAnswer: 'wrong' })).toBe('cheer');
    expect(pickMascotMood({ lastAnswer: 'correct' })).toBe('happy');
    expect(pickMascotMood({ lastAnswer: 'wrong' })).toBe('oops');
    expect(pickMascotMood({ streakAtRisk: true, dayPart: 'evening' })).toBe('sleepy');
    expect(pickMascotMood({ streakAtRisk: true, dayPart: 'morning' })).toBe('idle');
    expect(pickMascotMood({ firstVisitToday: true })).toBe('wave');
    expect(pickMascotMood({ doneCount: 1 })).toBe('happy');
    expect(pickMascotMood({})).toBe('idle');
  });
});

test.describe('daily hub – calendar reminder (.ics / Google Calendar)', () => {
  const details = {
    title: 'AWS学習: 今日の1問, ルーティン',
    description: '毎日2〜3分。今日の1問と3ステップのルーティンで学習を続けましょう; 無理なく。\n2行目',
    url: 'https://example.com/app/?utm_source=calendar&utm_medium=reminder',
    time: '21:30',
    startDay: '2026-12-24',
  };
  const build = (over = {}) => buildDailyReminderIcs({
    ...details,
    now: new Date(Date.UTC(2026, 11, 24, 3, 4, 5)),
    language: 'ja',
    uid: 'test-uid@example.com',
    ...over,
  });
  const unfold = (ics) => ics.replace(/\r\n /g, '');

  test('reminder time is normalised to HH:MM with a safe default', () => {
    expect(normalizeReminderTime('07:05')).toBe('07:05');
    expect(normalizeReminderTime('23:59')).toBe('23:59');
    expect(normalizeReminderTime('25:00')).toBe('21:00');
    expect(normalizeReminderTime('')).toBe('21:00');
    expect(normalizeReminderTime(undefined)).toBe('21:00');
  });

  test('text values are escaped', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  test('long lines are folded at 75 octets without splitting a character', () => {
    const line = `DESCRIPTION:${'あ'.repeat(60)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(75);
      expect(part).not.toContain('\uFFFD');
    }
    for (const part of parts.slice(1)) expect(part.startsWith(' ')).toBe(true);
    expect(unfold(folded)).toBe(line);
    expect(foldIcsLine('SUMMARY:short')).toBe('SUMMARY:short');
  });

  test('builds a daily recurring event in floating local time with an alarm', () => {
    const ics = build();
    // CRLF only.
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const physical = ics.split('\r\n');
    for (const line of physical) expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);

    const lines = unfold(ics).split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines).toContain('BEGIN:VEVENT');
    expect(lines).toContain('UID:test-uid@example.com');
    expect(lines).toContain('DTSTAMP:20261224T030405Z');
    // Floating time: no "Z" and no TZID, so it rings at 21:30 wherever the learner is.
    expect(lines).toContain('DTSTART:20261224T213000');
    expect(lines).toContain('DTEND:20261224T214500');
    expect(lines).toContain('RRULE:FREQ=DAILY');
    expect(lines).toContain('SUMMARY:AWS学習: 今日の1問\\, ルーティン');
    expect(lines).toContain(`URL:${details.url}`);
    expect(lines).toContain('BEGIN:VALARM');
    expect(lines).toContain('ACTION:DISPLAY');
    expect(lines).toContain('TRIGGER:PT0M');
    expect(lines).toContain('END:VALARM');
    expect(lines).toContain('END:VEVENT');
    expect(lines[lines.length - 2]).toBe('END:VCALENDAR');

    const description = lines.find((l) => l.startsWith('DESCRIPTION:毎日'));
    expect(description).toContain('続けましょう\\; 無理なく。\\n2行目');
    expect(description).toContain(details.url);
  });

  test('an event that crosses midnight ends on the next day', () => {
    const lines = unfold(build({ time: '23:55' })).split('\r\n');
    expect(lines).toContain('DTSTART:20261224T235500');
    expect(lines).toContain('DTEND:20261225T001000');
  });

  test('Google Calendar link carries the same event', () => {
    const url = new URL(buildGoogleCalendarUrl({ ...details, durationMinutes: 15 }));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe(details.title);
    expect(url.searchParams.get('dates')).toBe('20261224T213000/20261224T214500');
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=DAILY');
    expect(url.searchParams.get('details')).toContain(details.url);
  });
});

test.describe('daily hub – locale strings', () => {
  const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => (
    v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, String(v)]]
  ));
  const placeholders = (text) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

  test('ja and en have the same keys and the same placeholders under "daily"', () => {
    const ja = new Map(flatten(readLocale('ja').daily));
    const en = new Map(flatten(readLocale('en').daily));
    expect([...ja.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [key, text] of ja) {
      expect(text.trim().length, `ja daily.${key}`).toBeGreaterThan(0);
      expect(en.get(key).trim().length, `en daily.${key}`).toBeGreaterThan(0);
      expect(placeholders(en.get(key)), `placeholders of daily.${key}`).toEqual(placeholders(text));
    }
  });

  test('the neutral display name is ゲスト / Guest', () => {
    expect(readLocale('ja').daily.guestName).toBe('ゲスト');
    expect(readLocale('en').daily.guestName).toBe('Guest');
  });
});

// ─── Browser ──────────────────────────────────────────────────────────────

const NOON_THURSDAY = new Date('2026-12-24T03:00:00Z'); // Thu 12:00 in Asia/Tokyo
const MONDAY_MORNING = new Date('2026-12-28T00:30:00Z'); // Mon 09:30 in Asia/Tokyo

async function openHub(page, { lang = 'ja', theme = '', storage = {}, time = NOON_THURSDAY, viewport = null, hash = 'clf' } = {}) {
  if (viewport) await page.setViewportSize(viewport);
  await page.clock.setFixedTime(time);
  await page.addInitScript(({ lang: lg, theme: th, storage: seed }) => {
    // Seed once per tab, so a reload keeps what the page itself saved.
    if (sessionStorage.getItem('dh_seeded')) return;
    sessionStorage.setItem('dh_seeded', '1');
    localStorage.setItem('asn_locale', lg);
    if (th) localStorage.setItem('asn_theme', th);
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, JSON.stringify(value));
  }, { lang, theme, storage });
  await page.goto(`/#${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#dailyHub[data-ready="true"]', { timeout: 60000 });
}

async function reloadHub(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#dailyHub[data-ready="true"]', { timeout: 60000 });
}

const readStorage = (page) => page.evaluate(() => ({
  study: JSON.parse(localStorage.getItem('asn_study_state_v1') || 'null'),
  daily: JSON.parse(localStorage.getItem('asn_daily_v1') || 'null'),
}));

/** XP awards recorded for one reason (mission rewards etc. have their own reasons). */
const awards = (stored, reason) => (stored.study?.xp?.recentActions || [])
  .filter((a) => a.reason === reason)
  .map((a) => a.appliedXp);

/** Today's question: the exam's own in Japanese, the shared Foundational pool in English. */
const todaysQuestion = (page, locale, examId = 'clf-c02') => page.evaluate(async ({ lc, exam }) => {
  const { getExamQuestionOfTheDay, getQuestionOfTheDay } = await import('./js/dailyQuestion.js');
  const { loadLessonItems } = await import('./js/caseLessons.js');
  const { toDayString } = await import('./js/dailyRitual.js');
  const day = toDayString(new Date());
  return lc === 'ja'
    ? getExamQuestionOfTheDay({ day, examId: exam, items: await loadLessonItems(exam) })
    : getQuestionOfTheDay({ day, level: 'Foundational', locale: lc });
}, { lc: locale, exam: examId });

test.describe('daily hub – in the page [browser]', () => {
  test.use({ timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

  test('first visit: no blocking name modal, guest name, bonus / question / routine pay once', async ({ page }) => {
    test.setTimeout(180000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    await openHub(page);

    // 1. A first-time visitor sees the hub, not a locked name dialog.
    await expect(page.locator('#userModal')).toBeHidden();
    expect(await page.evaluate(() => document.getElementById('userModal').style.display)).not.toBe('block');
    await expect(page.locator('#dhGreeting')).toContainText('ゲスト');
    await expect(page.locator('#dhNameInvite')).toBeVisible();
    const hubText = await page.locator('#dailyHub').innerText();
    expect(hubText).not.toMatch(/daily\.[a-z]/i);
    expect(hubText).not.toContain('{{');

    // 2. Login stamp: one tap, XP once.
    await expect(page.locator('#dhStampBtn')).toBeVisible();
    await page.click('#dhStampBtn');
    await expect(page.locator('#dhStampBtn')).toBeHidden();
    await expect(page.locator('#dhStamps .dh-stamp-slot[data-state="done"]')).toHaveCount(1);
    let stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.stamp)).toEqual([5]);
    expect(stored.daily.stamp.day).toBe(1);
    // A stamp alone is not study: the streak has not started.
    await expect(page.locator('#dhStreakCount')).toHaveText('0');

    // 3. Today's question: immediate feedback, explanation, XP once.
    const { correctIndex, choices } = await todaysQuestion(page, 'ja');
    await page.click(`#dhChoices .dh-choice[data-choice="${correctIndex}"]`);
    await expect(page.locator('#dhFeedback')).toBeVisible();
    await expect(page.locator('#dhResult')).toHaveAttribute('data-result', 'correct');
    await expect(page.locator('#dhExplanation')).not.toBeEmpty();
    await expect(page.locator('#dhChoices .dh-choice:disabled')).toHaveCount(choices.length);
    await expect(page.locator(`#dhChoices .dh-choice[data-choice="${correctIndex}"]`)).toHaveAttribute('data-result', 'correct');
    await expect(page.locator('#dhSteps li[data-step="question"]')).toHaveAttribute('data-done', 'true');
    await expect(page.locator('#dhStreakCount')).toHaveText('1');
    stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.question)).toEqual([DAILY_XP.questionCorrect]);

    // Even if a choice is re-enabled by hand, a second answer is not recorded.
    await page.evaluate(() => {
      const other = document.querySelector('#dhChoices .dh-choice[data-result="dim"]');
      other.disabled = false;
      other.click();
    });
    stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.question)).toHaveLength(1);
    expect(stored.daily.qotd.choice).toBe(correctIndex);

    // 4. After a reload the day is still "claimed" and "answered".
    await reloadHub(page);
    await expect(page.locator('#dhStampBtn')).toBeHidden();
    await expect(page.locator('#dhFeedback')).toBeVisible();
    await expect(page.locator('#dhChoices .dh-choice:disabled')).toHaveCount(choices.length);
    stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.stamp)).toHaveLength(1);
    expect(awards(stored, DAILY_XP_REASONS.question)).toHaveLength(1);

    // 5. Routine: a finished practice set, then one study resource → complete, bonus once.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('asn:quiz-session-complete', { detail: { mode: 'quick5' } })));
    await expect(page.locator('#dhSteps li[data-step="practice"]')).toHaveAttribute('data-done', 'true');
    await expect(page.locator('#dhComplete')).toBeHidden();
    await page.evaluate(() => {
      // A study-resource link like the ones in the resource lists; the navigation itself is cancelled.
      document.addEventListener('click', (e) => {
        if (e.target instanceof Element && e.target.closest('a[data-xp-link]')) e.preventDefault();
      }, true);
      const link = document.createElement('a');
      link.id = 'dhTestResourceLink';
      link.href = 'https://docs.aws.amazon.com/';
      link.setAttribute('data-xp-link', 'resource');
      document.body.appendChild(link);
      link.click();
    });
    await expect(page.locator('#dhRitual')).toHaveAttribute('data-complete', 'true');
    await expect(page.locator('#dhComplete')).toBeVisible();
    await expect(page.locator('#dhRingDone')).toHaveText('3');
    stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.ritual)).toEqual([DAILY_XP.ritualComplete]);

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('asn:quiz-session-complete', { detail: {} }));
      document.getElementById('dhTestResourceLink').click();
    });
    stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.ritual)).toHaveLength(1);

    // 6. "Share today's log" only asks the share feature to open (event contract).
    const detail = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('asn:share-request', (e) => resolve(e.detail), { once: true });
      document.querySelector('#dhComplete [data-dh-action="share-today"]').click();
    }));
    expect(detail.type).toBe('today');
    expect(detail.data).toMatchObject({ streak: 1, ritualDone: 3, ritualTotal: 3, ritualComplete: true, questionCorrect: true });

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('360px, dark theme, English: no horizontal overflow, dark colours, wrong-answer feedback', async ({ page }) => {
    test.setTimeout(150000);
    await openHub(page, { lang: 'en', theme: 'dark', viewport: { width: 360, height: 740 } });
    await expect(page.locator('#dhGreeting')).toContainText('Guest');

    const measure = () => page.evaluate(() => {
      const hub = document.getElementById('dailyHub');
      const rect = hub.getBoundingClientRect();
      const overflowing = [];
      const smallTargets = [];
      for (const el of hub.querySelectorAll('*')) {
        if (el.closest('.dh-sr') || el.closest('[hidden]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const name = `${el.tagName.toLowerCase()}#${el.id}.${typeof el.className === 'string' ? el.className : ''}`;
        if (r.right > rect.right + 1 || r.left < rect.left - 1) overflowing.push(name);
        if (el.matches('button, a[href], input') && r.height < 39.5) smallTargets.push(`${name} ${Math.round(r.height)}px`);
      }
      const style = getComputedStyle(hub);
      return {
        left: rect.left,
        right: rect.right,
        viewport: document.documentElement.clientWidth,
        scrollWidth: hub.scrollWidth,
        clientWidth: hub.clientWidth,
        overflowing,
        smallTargets,
        dark: document.documentElement.classList.contains('dark'),
        background: style.backgroundColor,
        color: style.color,
      };
    });

    let layout = await measure();
    expect(layout.overflowing).toEqual([]);
    expect(layout.smallTargets).toEqual([]);
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(layout.viewport + 0.5);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.dark).toBe(true);
    expect(layout.background).toBe('rgb(37, 37, 38)');
    expect(layout.color).toBe('rgb(224, 224, 224)');

    const hubText = await page.locator('#dailyHub').innerText();
    expect(hubText).not.toMatch(/daily\.[a-z]/i);
    expect(hubText).not.toContain('{{');
    expect(hubText).not.toMatch(/[ぁ-んァ-ヶ]/);

    const { correctIndex } = await todaysQuestion(page, 'en');
    const wrongIndex = (correctIndex + 1) % 4;
    await page.click(`#dhChoices .dh-choice[data-choice="${wrongIndex}"]`);
    await expect(page.locator('#dhResult')).toHaveAttribute('data-result', 'wrong');
    await expect(page.locator(`#dhChoices .dh-choice[data-choice="${wrongIndex}"]`)).toHaveAttribute('data-result', 'wrong');
    await expect(page.locator(`#dhChoices .dh-choice[data-choice="${correctIndex}"]`)).toHaveAttribute('data-result', 'correct');
    await expect(page.locator('#dhExplanation')).not.toBeEmpty();
    const stored = await readStorage(page);
    expect(awards(stored, DAILY_XP_REASONS.question)).toEqual([DAILY_XP.questionWrong]);

    // The feedback block must fit as well.
    layout = await measure();
    expect(layout.overflowing).toEqual([]);
    expect(layout.smallTargets).toEqual([]);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  });

  test("today's question belongs to the selected exam, and an answered one stays (#328)", async ({ page }) => {
    test.setTimeout(120000);
    await openHub(page, { hash: 'aib' });
    const aib = await todaysQuestion(page, 'ja', 'aib-c01');
    await expect(page.locator('#dhQuestionLevel')).toHaveText('AIB-C01');
    await expect(page.locator('#dhQuestionText')).toHaveText(aib.question);
    await expect(page.locator('#dhQuestionLead')).toBeVisible();

    // Another exam, another question: here a decision, with its situation.
    await page.evaluate(() => { location.hash = 'saa'; });
    const saa = await todaysQuestion(page, 'ja', 'saa-c03');
    await expect(page.locator('#dhQuestionLevel')).toHaveText('SAA-C03');
    await expect(page.locator('#dhQuestionText')).toHaveText(saa.question);
    await expect(page.locator('#dhQuestionSituation')).toHaveText(saa.situation);
    await expect(page.locator('#dhQuestionLead')).toBeHidden();

    // One question a day: after the answer, the other exams show the answered one.
    await page.click(`#dhChoices .dh-choice[data-choice="${saa.correctIndex}"]`);
    await expect(page.locator('#dhResult')).toHaveAttribute('data-result', 'correct');
    await page.evaluate(() => { location.hash = 'aib'; });
    await expect(page.locator('#examCodeBadge')).toHaveText('AIB-C01');
    await expect(page.locator('#dhQuestionText')).toHaveText(saa.question);
    await expect(page.locator('#dhQuestionLevel')).toHaveText('SAA-C03');
    const stored = await readStorage(page);
    expect(stored.daily.qotd.level).toBe('exam:saa-c03');
  });

  test("without the exam's cards, today's question falls back to the shared pool", async ({ page }) => {
    await page.route('**/js/data/cards/clf-c02.js*', (route) => route.abort());
    await openHub(page);
    await expect(page.locator('#dhQuestionLevel')).toHaveText('Foundational');
    await expect(page.locator('#dhChoices .dh-choice')).toHaveCount(4);
  });

  test('returning learner on a Monday: name, weekly recap + share event, dismiss, calendar file', async ({ page }) => {
    test.setTimeout(180000);
    const answer = (day, isCorrect, i) => ({
      examId: 'clf-c02', domainId: 1, taskId: '', isCorrect, xpEarned: 10,
      answeredAt: `${day}T03:0${i % 10}:00.000Z`, question: `Q${i}`, choices: ['A. a', 'B. b', 'C. c', 'D. d'],
      correctIndex: 0, explanation: 'x', userAnswer: isCorrect ? 0 : 1, sessionId: `s_${day}`, mode: 'quick5', elapsedMs: 1000,
    });
    await openHub(page, {
      time: MONDAY_MORNING,
      storage: {
        asn_study_state_v1: {
          schemaVersion: 2,
          profile: { name: 'ナビ太郎' },
          xp: {
            total: 1240,
            // Sun 12-27 = 60 XP, Fri 80, Thu 45, Wed 30, Mon 55.
            week: { baseDay: '2026-12-27', baseIndex: 0, buckets: [60, 55, 0, 30, 45, 80, 0] },
            milestonesUnlocked: {}, lastUrlAwardedDay: {}, lastDailyFirstBonusDayByReason: {}, recentActions: [],
          },
        },
        asn_daily_v1: {
          v: 1,
          stamp: { lastDay: '2026-12-27', day: 6, total: 30 },
          qotd: { day: '', level: '', choice: -1, correct: false, xp: 0 },
          ritual: { day: '', question: false, practice: false, explore: false, bonus: false },
          streak: { count: 4, through: '2026-12-27', freezes: 1, frozen: ['2026-12-26'], best: 14, lastActive: '2026-12-27', earnedDay: '' },
          visit: { lastDay: '2026-12-27', prevDay: '2026-12-25', firstDay: '2026-11-01', count: 44 },
          comeback: { day: '', daysAway: 0, bonus: false },
          recap: { week: '2026-W52', day: '2026-12-21', dismissedWeek: '' },
          reminder: { time: '21:00' },
          log: {
            '2026-12-21': { xp: 55, bonus: 5 }, '2026-12-23': { xp: 30, bonus: 5 }, '2026-12-24': { xp: 45, bonus: 10 },
            '2026-12-25': { xp: 80, bonus: 10 }, '2026-12-27': { xp: 60, bonus: 15 },
          },
        },
        asn_quiz_history_v1: [
          ...[0, 1, 2, 3, 4].map((i) => answer('2026-12-21', i !== 2, i)),
          ...[0, 1, 2, 3, 4, 5, 6].map((i) => answer('2026-12-25', i % 3 !== 0, i)),
          ...[0, 1, 2, 3].map((i) => answer('2026-12-27', true, i)),
        ],
      },
    });

    await expect(page.locator('#userModal')).toBeHidden();
    await expect(page.locator('#dhGreeting')).toContainText('ナビ太郎');
    await expect(page.locator('#dhNameInvite')).toBeHidden();
    await expect(page.locator('#dhStreakCount')).toHaveText('4');
    // Day 7 of the stamp card is waiting.
    await expect(page.locator('#dhStampBtn')).toBeVisible();
    await expect(page.locator('#dhStampBtnXp')).toContainText('30');

    // Weekly recap: last week's real numbers.
    await expect(page.locator('#dhRecap')).toBeVisible();
    await expect(page.locator('#dhRecapXp')).toHaveText('270');
    await expect(page.locator('#dhRecapQuestions')).toHaveText('16');
    await expect(page.locator('#dhRecapAccuracy')).toHaveText('75%');
    await expect(page.locator('#dhRecapDays')).toContainText('5');

    const detail = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('asn:share-request', (e) => resolve(e.detail), { once: true });
      document.querySelector('#dhRecap [data-dh-action="share-week"]').click();
    }));
    expect(detail.type).toBe('weekly');
    expect(detail.data).toMatchObject({
      weekStart: '2026-12-21', weekEnd: '2026-12-27', xp: 270, questions: 16, correct: 12, activeDays: 5,
    });
    // The share card draws from per-day rows: Monday → Sunday of the same week, same totals.
    expect(detail.data.days.map((d) => d.date)).toEqual([
      '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27',
    ]);
    expect(detail.data.days.reduce((sum, d) => sum + d.xp, 0)).toBe(270);
    expect(detail.data.days.reduce((sum, d) => sum + d.answered, 0)).toBe(16);
    expect(detail.data.days.reduce((sum, d) => sum + d.correct, 0)).toBe(12);

    // The request opens the share dialog on the 7-day card. Close it before going on.
    const shareDialog = page.locator('#shareModal');
    await expect(shareDialog).toBeVisible();
    await expect(page.locator('#shareTab-weekly')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(shareDialog).toBeHidden();

    await page.click('#dhRecap [data-dh-action="recap-dismiss"]');
    await expect(page.locator('#dhRecap')).toBeHidden();

    // Calendar reminder: a daily .ics at the chosen time.
    await page.click('#dhCalendarToggle');
    await expect(page.locator('#dhCalendarPanel')).toBeVisible();
    await page.fill('#dhCalendarPanel [data-dh-cal-time]', '07:30');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#dhCalendarPanel [data-dh-cal-action="ics"]'),
    ]);
    expect(download.suggestedFilename()).toBe('aws-study-daily-reminder.ics');
    const ics = readFileSync(await download.path(), 'utf8').replace(/\r\n /g, '');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('DTSTART:20261228T073000');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('utm_source=calendar');
    const stored = await readStorage(page);
    expect(stored.daily.reminder.time).toBe('07:30');

    // The recap stays dismissed after a reload.
    await reloadHub(page);
    await expect(page.locator('#dhRecap')).toBeHidden();
    await expect(page.locator('#dhGreeting')).toContainText('ナビ太郎');
  });
});
