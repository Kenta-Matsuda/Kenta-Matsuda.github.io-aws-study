/**
 * Wording of the daily reminder (js/push.js). It shows what studying today is worth to this
 * learner: the streak, the XP, the rest ticket, the next title.
 *
 * The server knows none of that and sends the same push to everyone. The page writes the
 * texts of the next days here, on the device, and sw.js shows the one of the day it arrives.
 * A reminder only comes on a day without study, so the streak is worked out for each day as
 * if nothing had been studied since now.
 *
 * Pure functions: no DOM, storage or clock.
 */

import { DAILY_XP, addDays, advanceStreak, dayToNumber, getStampStatus } from './dailyRitual.js';

/** The server pauses the reminders after 14 days without a visit (PAUSE_AFTER_DAYS). */
export const REMINDER_DAYS = 15;
/** From this many XP on, the next title is close enough to be a reason to study. */
const NEAR_TITLE_XP = 100;

/**
 * @param {{ daily: object, activeDays: string[], today: string, day: string,
 *   remainingXp?: number, nextTitle?: ?string, t: (key: string, vars?: object) => string }} input
 *   daily = the state of js/dailyStore.js, activeDays = days studied up to now
 * @returns {{ title: string, body: string }}
 */
export function reminderFor({ daily, activeDays, today, day, remainingXp = 0, nextTitle = null, t }) {
  const { streak } = advanceStreak(daily.streak, { today, activeDays });
  const { info } = advanceStreak(streak, { today: day });
  const stamp = getStampStatus(daily, day);
  const total = DAILY_XP.questionCorrect + (stamp.claimable ? stamp.reward : 0);

  const title = info.current > 0
    ? t('push.message.streakTitle', { days: info.current + 1 })
    : t('push.message.freshTitle', { xp: DAILY_XP.questionCorrect });
  if (info.current > 0 && info.nextFreezeIn === 1) return { title, body: t('push.message.ticketToday', { total }) };

  const bodies = [t('push.message.xp', { total }), t('push.message.memory', { total })];
  if (info.current > 0 && info.nextFreezeIn > 1) bodies.push(t('push.message.ticket', { days: info.nextFreezeIn, total }));
  if (nextTitle && remainingXp > 0 && remainingXp <= NEAR_TITLE_XP) bodies.push(t('push.message.rank', { xp: remainingXp, title: nextTitle, total }));
  return { title, body: bodies[dayToNumber(day) % bodies.length] };
}

/** @returns {Record<string, { title: string, body: string }>} one text for each of the next days */
export function buildReminders(input) {
  const days = Array.from({ length: REMINDER_DAYS }, (_, i) => addDays(input.today, i));
  return Object.fromEntries(days.map((day) => [day, reminderFor({ ...input, day })]));
}
