import { t } from './i18n.js';

/**
 * Titles, by cumulative XP (`xp.total`, which only ever grows). The pace they are set for:
 * a day with the daily question, the stamp, the missions and one 10-question quiz is about
 * 160 XP, and preparing for one exam (500 to 1,000 questions) is about 5,000 to 10,000 XP.
 * So the first titles come within days, 上級アーキテクト after about a month, and 大賢者 is
 * roughly the study it takes to hold every certification.
 */
export const MILESTONES = [
  { id: 'beginner', xp: 0, title: 'ビギナー' },
  { id: 'rookie', xp: 30, title: 'ルーキー' },
  { id: 'traveler', xp: 100, title: 'クラウドの旅人' },
  { id: 'architect', xp: 300, title: '見習いアーキテクト' },
  { id: 'builder', xp: 700, title: 'クラウドビルダー' },
  { id: 'solution_architect', xp: 1500, title: 'ソリューションアーキテクト' },
  { id: 'guide', xp: 3000, title: 'クラウドの案内人' },
  { id: 'senior_architect', xp: 5000, title: '上級アーキテクト' },
  { id: 'artisan', xp: 8000, title: '設計の匠' },
  { id: 'specialist', xp: 12000, title: 'AWSスペシャリスト' },
  { id: 'navigator', xp: 18000, title: '合格ナビゲーター' },
  { id: 'strategist', xp: 26000, title: 'クラウドの軍師' },
  { id: 'master', xp: 36000, title: 'AWSマスター' },
  { id: 'grandmaster', xp: 50000, title: 'AWSグランドマスター' },
  { id: 'king', xp: 70000, title: 'AWSキング' },
  { id: 'emperor', xp: 95000, title: 'クラウドの皇帝' },
  { id: 'wise', xp: 125000, title: 'クラウドの賢者' },
  { id: 'sage', xp: 160000, title: 'AWS大賢者' },
  { id: 'legend', xp: 220000, title: '生ける伝説' },
  { id: 'beyond', xp: 300000, title: '雲の上の存在' },
];

/** The scale used until 2026-12. A title earned on it is never taken away (see `legacyTitleId`). */
const LEGACY_SCALE = [
  ['beginner', 0], ['rookie', 10], ['architect', 100], ['solution_architect', 200], ['senior_architect', 500],
  ['specialist', 1000], ['master', 5000], ['king', 10000], ['sage', 100000],
];

const rankOf = (id) => MILESTONES.findIndex((m) => m.id === id);

function rankForXp(xp) {
  let rank = 0;
  MILESTONES.forEach((m, i) => { if (xp >= m.xp) rank = i; });
  return rank;
}

/**
 * The title held on the old scale, when the current scale would give a lower one ('' otherwise).
 * @param {number} totalXp cumulative XP at the time of the change
 * @returns {string}
 */
export function legacyTitleId(totalXp) {
  const xp = Number(totalXp || 0);
  const [id] = LEGACY_SCALE.filter(([, min]) => xp >= min).pop() || LEGACY_SCALE[0];
  return rankOf(id) > rankForXp(xp) ? id : '';
}

/**
 * Get the localized title for a milestone.
 * @param {{ id: string, title: string }} milestone
 * @returns {string}
 */
export function getMilestoneTitle(milestone) {
  if (!milestone) return '';
  const key = `milestones.${milestone.id}`;
  const localized = t(key);
  return localized !== key ? localized : milestone.title;
}

/**
 * @param {number} totalXp cumulative XP
 * @param {string} [heldId] a title to keep even if the XP is below its threshold
 */
export function getMilestoneStatus(totalXp, heldId = '') {
  const xp = Number(totalXp || 0);
  const rank = Math.max(rankForXp(xp), rankOf(heldId));
  const current = MILESTONES[rank];
  const next = MILESTONES[rank + 1];

  if (!next) {
    return {
      current,
      next: null,
      progress01: 1,
      remainingXp: 0,
    };
  }

  // With a kept title the bar runs from 0 XP, so it still moves with every answer.
  const from = xp >= current.xp ? current.xp : 0;
  const span = Math.max(1, next.xp - from);
  const within = Math.min(span, Math.max(0, xp - from));

  return {
    current,
    next,
    progress01: within / span,
    remainingXp: Math.max(0, next.xp - xp),
  };
}

export function getNewlyUnlockedMilestones(prevXp, nextXp, heldId = '') {
  const before = Number(prevXp || 0);
  const after = Number(nextXp || 0);
  if (after <= before) return [];

  const held = rankOf(heldId);
  return MILESTONES.filter((m, i) => m.xp > before && m.xp <= after && i > held);
}
