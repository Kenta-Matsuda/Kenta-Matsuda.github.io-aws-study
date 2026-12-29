/**
 * dailyStore.js — デイリーハブの状態（localStorage `asn_daily_v1`）の読み書き。
 *
 * ロジックは `js/dailyRitual.js`（ピュア関数）にあり、ここは「読む → 関数で次の状態を作る →
 * 書く」だけを担当する。`js/storage.js` の getStreakInfo() からも使うため、このモジュールは
 * storage.js を import しない（循環参照を作らない）。
 *
 * 書き込みは必ず updateDailyState() 経由にする: 直前に読み直した最新の状態へ変更を適用して
 * 保存するので、同じページ内の別の処理（XP 付与のリスナーなど）が挟まっても上書きで
 * 取りこぼさない。読み込んだ状態を保持したまま addXp などを呼ばないこと。
 */

import {
  activeDaysFromOffsets,
  advanceStreak,
  buildWeekStrip,
  createDailyState,
  normalizeDailyState,
} from './dailyRitual.js';

export const DAILY_STORAGE_KEY = 'asn_daily_v1';

/**
 * 保存されている状態を読む（壊れていれば初期状態）。例外は投げない。
 * @returns {ReturnType<typeof createDailyState>}
 */
export function loadDailyState() {
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return createDailyState();
    return normalizeDailyState(JSON.parse(raw));
  } catch {
    return createDailyState();
  }
}

/**
 * @param {object} state
 * @returns {boolean} 保存できたか（容量超過やプライベートモードでは false）
 */
export function saveDailyState(state) {
  try {
    localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(normalizeDailyState(state)));
    return true;
  } catch {
    return false;
  }
}

/**
 * 最新の状態を読み、mutator が返した次の状態を保存する。
 * @param {(state: object) => object|void} mutator 次の状態を返す（返さなければ変更なし）
 * @returns {object} 保存後の状態
 */
export function updateDailyState(mutator) {
  const current = loadDailyState();
  let next = current;
  try {
    const result = mutator(current);
    if (result && typeof result === 'object') next = result;
  } catch (err) {
    console.warn('[daily] state update failed:', err);
    return current;
  }
  const normalized = normalizeDailyState(next);
  saveDailyState(normalized);
  return normalized;
}

/**
 * 直近 7 日の XP（offsets[0] = 今日）から、ストリークを今日時点まで進めて保存し、表示用の
 * 情報を返す。`js/storage.js` の getStreakInfo() の実体。
 *
 * 戻り値は従来の `{ current, hadActivityToday }` を含み、おやすみチケットの枚数や
 * 直近 7 日の帯（week）などを加えたもの。
 *
 * @param {{ today: string, offsets: number[] }} input
 */
export function resolveStreak({ today, offsets }) {
  const state = loadDailyState();
  const activeDays = activeDaysFromOffsets({ today, offsets, log: state.log });
  const { streak, info } = advanceStreak(state.streak, { today, activeDays });
  if (JSON.stringify(streak) !== JSON.stringify(state.streak)) {
    updateDailyState((latest) => ({ ...latest, streak }));
  }
  return {
    ...info,
    week: buildWeekStrip({ today, activeDays, frozenDays: info.frozenDays }),
  };
}
