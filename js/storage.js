import { getLocale, t } from './i18n.js';
import { getMilestoneStatus, getNewlyUnlockedMilestones, getMilestoneTitle, legacyTitleId } from './milestones.js';
import {
  computeMissionState,
  recordMissionMetric,
  claimMissions,
} from './missions.js';
import { DAILY_STORAGE_KEY, resolveStreak } from './dailyStore.js';

const API_KEY_STORAGE_KEY = 'gemini_api_key';
const OPENAI_KEY_STORAGE_KEY = 'openai_api_key';
const AI_PROVIDER_STORAGE_KEY = 'ai_provider'; // 'gemini' | 'openai'
const THEME_STORAGE_KEY = 'asn_theme'; // 'light' | 'dark' | 'system'
const STUDY_REMINDER_STORAGE_KEY = 'asn_study_reminder'; // 'on' | 'off'
const STUDY_REMINDER_DAY_STORAGE_KEY = 'asn_study_reminder_day'; // local day of the last OS notification
const LAST_EXAM_STORAGE_KEY = 'asn_last_exam';
const STREAK_CELEBRATION_STORAGE_KEY = 'asn_streak_celebrated_v1'; // last celebrated milestone (number)
const EXAM_DATE_STORAGE_KEY = 'asn_exam_date_v1'; // map examId -> { date: 'YYYY-MM-DD', passed: bool, celebrated: bool }

const STUDY_STATE_STORAGE_KEY = 'asn_study_state_v1';
const MISSIONS_STORAGE_KEY = 'asn_missions_v1'; // local daily/weekly/monthly mission progress (issue #193)
const LESSONS_STORAGE_KEY = 'asn_lessons_v1'; // ケースで学ぶ progress (js/caseLessons.js LESSON_STORAGE_KEY)

export function resetAppStorage() {
  // Avoid localStorage.clear() to not wipe unrelated data.
  localStorage.removeItem(QUIZ_HISTORY_STORAGE_KEY);
  localStorage.removeItem(REVIEW_SCHEDULE_KEY);
  localStorage.removeItem('asn_votes_v1'); // Good/Bad votes (js/votes.js)
  localStorage.removeItem('asn_daily_challenge_xp_day'); // once-a-day XP claim (js/ui.js)
  // The leaderboard entry (asn_leaderboard_v1) stays: it holds the only token that
  // can remove this learner's row from the server, and leaving is a separate switch.
  // asn_push_v1 is handled by resetPush() (js/push.js), which also tells the server.
  localStorage.removeItem(API_KEY_STORAGE_KEY);
  localStorage.removeItem(OPENAI_KEY_STORAGE_KEY);
  localStorage.removeItem(AI_PROVIDER_STORAGE_KEY);
  localStorage.removeItem(THEME_STORAGE_KEY);
  localStorage.removeItem(STUDY_REMINDER_STORAGE_KEY);
  localStorage.removeItem(STREAK_CELEBRATION_STORAGE_KEY);
  // Feedback pulse (js/pulse.js): reactions, reports, votes, prompt caps and the
  // unsent queue; plus the two older feedback flags it took over.
  localStorage.removeItem('asn_pulse_v1');
  localStorage.removeItem('asn_feedback_nudge_v1');
  localStorage.removeItem('asn_feedback_xp_day');
  localStorage.removeItem(EXAM_DATE_STORAGE_KEY);
  localStorage.removeItem(STUDY_STATE_STORAGE_KEY);
  localStorage.removeItem(MISSIONS_STORAGE_KEY);
  localStorage.removeItem(LESSONS_STORAGE_KEY);
  localStorage.removeItem('asn_mascot_look_v1'); // what the mascot wears (js/mascotColor.js)
  localStorage.removeItem('asn_share_v1'); // share counts / daily share bonus (js/shareLogic.js)
  localStorage.removeItem(DAILY_STORAGE_KEY);
  localStorage.removeItem('asn_dojo_v1'); // Architecture Dojo progress (js/dojoProgress.js)
  try { localStorage.removeItem('gemini_batch_unavailable'); } catch { /* ignore */ }
}

export function getApiKey() {
  return localStorage.getItem(API_KEY_STORAGE_KEY);
}

export function saveApiKeyFromInput({ inputEl, messageEl, onSuccess }) {
  const key = (inputEl.value || '').trim();

  if (!key) {
    showMessage(messageEl, t('storage.apiKeyEmpty'), 'text-red-500');
    return;
  }

  localStorage.setItem(API_KEY_STORAGE_KEY, key);
  // Reset "batch unavailable" cache since the new key may be on a higher tier.
  try { localStorage.removeItem('gemini_batch_unavailable'); } catch { /* ignore */ }
  showMessage(messageEl, t('storage.apiKeySaved'), 'text-green-500');
  onSuccess?.();
}

export function clearApiKey({ inputEl, messageEl }) {
  localStorage.removeItem(API_KEY_STORAGE_KEY);
  try { localStorage.removeItem('gemini_batch_unavailable'); } catch { /* ignore */ }
  inputEl.value = '';
  showMessage(messageEl, t('storage.apiKeyDeleted'), 'text-gray-500');
}

// --- OpenAI API Key ---

export function getOpenAiApiKey() {
  return localStorage.getItem(OPENAI_KEY_STORAGE_KEY);
}

export function saveOpenAiApiKey({ inputEl, messageEl, onSuccess }) {
  const key = (inputEl.value || '').trim();

  if (!key) {
    showMessage(messageEl, t('storage.openaiKeyEmpty'), 'text-red-500');
    return;
  }

  localStorage.setItem(OPENAI_KEY_STORAGE_KEY, key);
  showMessage(messageEl, t('storage.openaiKeySaved'), 'text-green-500');
  onSuccess?.();
}

export function clearOpenAiApiKey({ inputEl, messageEl }) {
  localStorage.removeItem(OPENAI_KEY_STORAGE_KEY);
  inputEl.value = '';
  showMessage(messageEl, t('storage.openaiKeyDeleted'), 'text-gray-500');
}

// --- AI Provider preference ---

export function getAiProvider() {
  const v = localStorage.getItem(AI_PROVIDER_STORAGE_KEY);
  return v === 'openai' ? 'openai' : 'gemini';
}

export function setAiProvider(provider) {
  const v = provider === 'openai' ? 'openai' : 'gemini';
  localStorage.setItem(AI_PROVIDER_STORAGE_KEY, v);
  return v;
}

function getLocalDayString(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayDiff(fromDayString, toDayString) {
  // from/to are YYYY-MM-DD in local time
  const [fy, fm, fd] = String(fromDayString || '').split('-').map((v) => Number(v));
  const [ty, tm, td] = String(toDayString || '').split('-').map((v) => Number(v));
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;

  const from = new Date(fy, fm - 1, fd);
  const to = new Date(ty, tm - 1, td);
  const ms = to.getTime() - from.getTime();
  // round, not floor: a local day is 23 or 25 hours long when daylight saving changes.
  return Math.round(ms / 86400000);
}

function ensureWeekRing(week, todayDay) {
  const defaultWeek = {
    baseDay: todayDay,
    baseIndex: 0,
    buckets: [0, 0, 0, 0, 0, 0, 0],
  };

  if (!week || typeof week !== 'object') return { ...defaultWeek };
  const baseDay = typeof week.baseDay === 'string' ? week.baseDay : todayDay;
  const baseIndex = Number.isFinite(week.baseIndex) ? week.baseIndex : 0;
  const buckets = Array.isArray(week.buckets) ? week.buckets.map((n) => Number(n || 0)) : null;
  if (!buckets || buckets.length !== 7) return { ...defaultWeek };

  const out = { baseDay, baseIndex: ((baseIndex % 7) + 7) % 7, buckets };
  const delta = dayDiff(out.baseDay, todayDay);
  if (delta <= 0) return out;

  if (delta >= 7) {
    out.baseDay = todayDay;
    out.baseIndex = 0;
    out.buckets = [0, 0, 0, 0, 0, 0, 0];
    return out;
  }

  for (let i = 0; i < delta; i += 1) {
    out.baseIndex = (out.baseIndex + 1) % 7;
    out.buckets[out.baseIndex] = 0;
  }
  out.baseDay = todayDay;
  return out;
}

function defaultStudyState() {
  return {
    schemaVersion: 2,
    profile: {
      name: '',
    },
    xp: {
      total: 0,
      week: null,
      milestonesUnlocked: {},
      lastUrlAwardedDay: {},
      lastDailyFirstBonusDayByReason: {},
      recentActions: [],
    },
  };
}

function weekRingToOffsets(week, todayDay) {
  const normalized = ensureWeekRing(week, todayDay);
  const offsets = new Array(7).fill(0);
  // offsets[0] = today, offsets[1] = yesterday, ...
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const idx = (normalized.baseIndex - dayOffset + 7 * 10) % 7;
    offsets[dayOffset] = Number(normalized.buckets[idx] || 0);
  }
  return offsets;
}

function weekRingFromOffsets(offsets, todayDay) {
  const off = Array.isArray(offsets) ? offsets : [];
  const week = ensureWeekRing(null, todayDay);
  week.baseDay = todayDay;
  week.baseIndex = 0; // today is index 0
  week.buckets = [0, 0, 0, 0, 0, 0, 0];
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const value = Number(off[dayOffset] || 0);
    // If baseIndex=0 is today, then yesterday should be index 6, two days ago index 5...
    const idx = (0 - dayOffset + 7 * 10) % 7;
    week.buckets[idx] = value;
  }
  return week;
}

function migrateV1ToV2(parsedV1, todayDay) {
  const out = defaultStudyState();
  out.profile.name = String(parsedV1?.profile?.name || '');

  const byExam = parsedV1?.xp?.byExam && typeof parsedV1.xp.byExam === 'object' ? parsedV1.xp.byExam : {};
  const totals = [];
  const weekOffsetsSum = new Array(7).fill(0);
  const lastUrlAwardedDay = {};

  for (const examId of Object.keys(byExam)) {
    const ex = byExam[examId];
    const total = Number(ex?.total || 0);
    totals.push(total);

    const offsets = weekRingToOffsets(ex?.week, todayDay);
    for (let i = 0; i < 7; i += 1) {
      weekOffsetsSum[i] += Number(offsets[i] || 0);
    }

    const urlDays = ex?.lastUrlAwardedDay && typeof ex.lastUrlAwardedDay === 'object' ? ex.lastUrlAwardedDay : {};
    for (const [k, v] of Object.entries(urlDays)) {
      // Keep the latest day string for each URL
      const prev = String(lastUrlAwardedDay[k] || '');
      const next = String(v || '');
      if (!prev || next > prev) lastUrlAwardedDay[k] = next;
    }
  }

  out.xp.total = totals.reduce((acc, v) => acc + Number(v || 0), 0);
  out.xp.week = weekRingFromOffsets(weekOffsetsSum, todayDay);
  out.xp.lastUrlAwardedDay = lastUrlAwardedDay;
  out.xp.milestonesUnlocked = {};
  out.xp.lastDailyFirstBonusDayByReason = {};
  out.xp.recentActions = [];
  return out;
}

export function loadStudyState() {
  try {
    const today = getLocalDayString();
    const raw = localStorage.getItem(STUDY_STATE_STORAGE_KEY);
    if (!raw) return defaultStudyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaultStudyState();

    // Minimal migration/validation
    if (parsed.schemaVersion === 1) {
      const migrated = migrateV1ToV2(parsed, today);
      saveStudyState(migrated);
      return migrated;
    }

    if (parsed.schemaVersion !== 2) return defaultStudyState();

    if (!parsed.profile || typeof parsed.profile !== 'object') parsed.profile = { name: '' };
    if (!parsed.xp || typeof parsed.xp !== 'object') {
      parsed.xp = {
        total: 0,
        week: null,
        milestonesUnlocked: {},
        lastUrlAwardedDay: {},
        lastDailyFirstBonusDayByReason: {},
      };
    }
    if (!Number.isFinite(Number(parsed.xp.total))) parsed.xp.total = 0;
    // week normalized later in ensureXpState
    if (!parsed.xp.milestonesUnlocked || typeof parsed.xp.milestonesUnlocked !== 'object') parsed.xp.milestonesUnlocked = {};
    if (!parsed.xp.lastUrlAwardedDay || typeof parsed.xp.lastUrlAwardedDay !== 'object') parsed.xp.lastUrlAwardedDay = {};
    if (!parsed.xp.lastDailyFirstBonusDayByReason || typeof parsed.xp.lastDailyFirstBonusDayByReason !== 'object') {
      parsed.xp.lastDailyFirstBonusDayByReason = {};
    }
    if (!Array.isArray(parsed.xp.recentActions)) parsed.xp.recentActions = [];
    return parsed;
  } catch {
    return defaultStudyState();
  }
}

/**
 * Write to localStorage without throwing: when storage is full or blocked, a quiz
 * must go on (the answer handler saves before it shows the next button). The page
 * is told through an event, so the learner knows that the record is not kept.
 * @returns {boolean} whether the value was saved
 */
function persist(key, value, { report = true } = {}) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (report) {
      console.warn('[storage] could not save', key, err);
      globalThis.dispatchEvent?.(new CustomEvent('asn:storage-error', { detail: { key } }));
    }
    return false;
  }
}

export function saveStudyState(state) {
  const safe = state && typeof state === 'object' ? state : defaultStudyState();
  return persist(STUDY_STATE_STORAGE_KEY, JSON.stringify(safe));
}

export function getUserName() {
  const s = loadStudyState();
  return String(s?.profile?.name || '');
}

export function setUserName(name) {
  const trimmed = String(name || '').trim();
  const s = loadStudyState();
  s.profile = s.profile && typeof s.profile === 'object' ? s.profile : {};
  s.profile.name = trimmed;
  saveStudyState(s);
  return trimmed;
}

function normalizeExternalUrl(href) {
  try {
    const u = new URL(String(href || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

function ensureXpState(studyState, todayDay) {
  const state = studyState;
  if (!state.xp || typeof state.xp !== 'object') {
    state.xp = {
      total: 0,
      week: ensureWeekRing(null, todayDay),
      milestonesUnlocked: {},
      lastUrlAwardedDay: {},
      lastDailyFirstBonusDayByReason: {},
      recentActions: [],
    };
  }

  state.xp.total = Number(state.xp.total || 0);
  // The titles got harder in 2026-12: what was earned before stays (js/milestones.js).
  if (typeof state.xp.keptTitleId !== 'string') state.xp.keptTitleId = legacyTitleId(state.xp.total);
  state.xp.week = ensureWeekRing(state.xp.week, todayDay);
  state.xp.milestonesUnlocked = state.xp.milestonesUnlocked && typeof state.xp.milestonesUnlocked === 'object' ? state.xp.milestonesUnlocked : {};
  state.xp.lastUrlAwardedDay = state.xp.lastUrlAwardedDay && typeof state.xp.lastUrlAwardedDay === 'object' ? state.xp.lastUrlAwardedDay : {};
  state.xp.lastDailyFirstBonusDayByReason =
    state.xp.lastDailyFirstBonusDayByReason && typeof state.xp.lastDailyFirstBonusDayByReason === 'object'
      ? state.xp.lastDailyFirstBonusDayByReason
      : {};
  state.xp.recentActions = Array.isArray(state.xp.recentActions) ? state.xp.recentActions : [];
  state.xp.items = state.xp.items && typeof state.xp.items === 'object' && !Array.isArray(state.xp.items) ? state.xp.items : {};
  return state.xp;
}

function sumWeekBuckets(week) {
  if (!week || !Array.isArray(week.buckets)) return 0;
  return week.buckets.reduce((acc, v) => acc + Number(v || 0), 0);
}

// Observers of every XP award (e.g. the opt-in global leaderboard, issue #32,
// which forwards the applied amount to the backend). Kept as a listener list so
// this module does not depend on network code.
const xpAwardListeners = new Set();

/**
 * Subscribe to applied XP awards.
 * @param {(award: { amount: number, reason: string }) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onXpAwarded(fn) {
  if (typeof fn !== 'function') return () => {};
  xpAwardListeners.add(fn);
  return () => xpAwardListeners.delete(fn);
}

function notifyXpAwarded(award) {
  for (const fn of xpAwardListeners) {
    try { fn(award); } catch (err) { console.warn('[storage] xp listener failed:', err); }
  }
}

export function addXp({ examId, amount, reason, url } = {}) {
  const xp = Math.max(0, Math.floor(Number(amount || 0)));
  if (!xp) return { applied: false, amountApplied: 0, bonusApplied: 0, unlocked: [], summary: getXpSummary() };

  const today = getLocalDayString();
  const state = loadStudyState();
  const ex = ensureXpState(state, today);

  // Enforce: same URL once per day
  let normalizedUrl = null;
  if (reason === 'link') {
    normalizedUrl = normalizeExternalUrl(url);
    if (!normalizedUrl) {
      return { applied: false, amountApplied: 0, unlocked: [], summary: getXpSummary() };
    }
    const already = String(ex.lastUrlAwardedDay[normalizedUrl] || '');
    if (already === today) {
      return { applied: false, amountApplied: 0, unlocked: [], summary: getXpSummary() };
    }
    ex.lastUrlAwardedDay[normalizedUrl] = today;

    // Soft cap: prevent unbounded growth
    const keys = Object.keys(ex.lastUrlAwardedDay);
    if (keys.length > 400) {
      // Delete older entries not from today (best-effort)
      for (const k of keys) {
        if (ex.lastUrlAwardedDay[k] !== today) {
          delete ex.lastUrlAwardedDay[k];
        }
        if (Object.keys(ex.lastUrlAwardedDay).length <= 250) break;
      }
    }
  }

  // Daily first bonus: first action per reason per day gets 2x (i.e., +xp bonus)
  const dailyBonusReasons = new Set(['link', 'explain', 'quiz']);
  let bonus = 0;
  if (dailyBonusReasons.has(String(reason || ''))) {
    const lastDay = String(ex.lastDailyFirstBonusDayByReason[String(reason)] || '');
    if (lastDay !== today) {
      bonus = xp;
      ex.lastDailyFirstBonusDayByReason[String(reason)] = today;
    }
  }

  const prevTotal = ex.total;
  const applied = xp + bonus;
  ex.total += applied;
  ex.week.buckets[ex.week.baseIndex] = Number(ex.week.buckets[ex.week.baseIndex] || 0) + applied;

  // Keep recent actions (most recent first)
  const nowIso = new Date().toISOString();
  ex.recentActions.unshift({
    at: nowIso,
    day: today,
    reason: String(reason || ''),
    baseXp: xp,
    bonusXp: bonus,
    appliedXp: applied,
    url: normalizedUrl,
  });
  if (ex.recentActions.length > 30) ex.recentActions.length = 30;

  const unlocked = getNewlyUnlockedMilestones(prevTotal, ex.total, ex.keptTitleId);
  for (const m of unlocked) {
    if (!ex.milestonesUnlocked[m.id]) {
      ex.milestonesUnlocked[m.id] = {
        unlockedAt: nowIso,
        xpAtUnlock: ex.total,
      };
    }
  }

  saveStudyState(state);
  notifyXpAwarded({ amount: applied, reason: String(reason || '') });
  return {
    applied: true,
    amountApplied: applied,
    bonusApplied: bonus,
    unlocked,
    summary: getXpSummary(),
  };
}

/** XP left to exchange: the cumulative XP minus what the items cost. The cumulative XP itself never goes down. */
function balanceOf(xpState) {
  const spent = Object.values(xpState.items).reduce((sum, price) => sum + Math.max(0, Number(price) || 0), 0);
  return Math.max(0, Number(xpState.total || 0) - spent);
}

/**
 * Exchange XP for an item (js/mascotItems.js). Items are kept with the price paid.
 * @param {string} id
 * @param {number} price
 * @returns {{ bought: boolean, balanceXp: number }}
 */
export function exchangeXpForItem(id, price) {
  const state = loadStudyState();
  const ex = ensureXpState(state, getLocalDayString());
  const cost = Math.max(0, Math.floor(Number(price) || 0));
  const balanceXp = balanceOf(ex);
  if (Object.hasOwn(ex.items, id) || cost > balanceXp) return { bought: false, balanceXp };
  ex.items[id] = cost;
  if (!saveStudyState(state)) return { bought: false, balanceXp };
  return { bought: true, balanceXp: balanceOf(ex) };
}

/** Ids of the items the learner has. */
export function getOwnedItemIds() {
  return Object.keys(ensureXpState(loadStudyState(), getLocalDayString()).items);
}

export function getXpSummary(examId) {
  const today = getLocalDayString();
  const state = loadStudyState();
  const ex = ensureXpState(state, today);
  // Save back normalized week ring if needed
  saveStudyState(state);

  const weekXp = sumWeekBuckets(ex.week);
  const totalXp = Number(ex.total || 0);
  const ms = getMilestoneStatus(totalXp, ex.keptTitleId);

  return {
    totalXp,
    balanceXp: balanceOf(ex),
    weekXp,
    milestoneId: ms.current?.id || null,
    title: getMilestoneTitle(ms.current),
    nextMilestoneId: ms.next?.id || null,
    nextTitle: ms.next ? getMilestoneTitle(ms.next) : null,
    remainingXp: ms.remainingXp,
    progress01: ms.progress01,
    recentActions: Array.isArray(ex.recentActions) ? ex.recentActions.slice(0, 3) : [],
  };
}

// ─── Local Missions (daily/weekly/monthly) ──────────────────
// issue #193: 端末内で完結するデイリー/ウィークリー/マンスリーのミッション。
// クリアすると既存の XP 機構（addXp）経由で XP を付与する。ユーザー横断の
// ランキングは backend が必要なため対象外（クライアント完結のみ）。

/**
 * ミッション進捗を localStorage から読み込む（safe-parse。壊れていれば null）。
 * 正規化・期間ロールオーバーは missions.js 側が行うため、ここでは生の値を返す。
 * @returns {object|null}
 */
function loadMissionsProgress() {
  try {
    const raw = localStorage.getItem(MISSIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveMissionsProgress(progress) {
  const safe = progress && typeof progress === 'object' ? progress : {};
  persist(MISSIONS_STORAGE_KEY, JSON.stringify(safe));
}

/**
 * 現在のミッション一覧と状態を返す（期間ロールオーバー込み）。
 * 読み込み時に正規化した進捗を書き戻すので、日付が変わった直後も表示が最新になる。
 * @returns {{ missions: Array, newlyCompleted: Array }}
 */
export function getMissionsSummary() {
  const stored = loadMissionsProgress();
  const { missions, newlyCompleted, normalized } = computeMissionState(stored, new Date());
  // 正規化（期間リセット）を永続化しておく。
  saveMissionsProgress(normalized);
  return { missions, newlyCompleted };
}

/**
 * ミッション用のメトリクスイベントを記録し、その結果クリアされたミッションに対して
 * 既存の XP 機構（addXp, reason='mission'）で報酬 XP を付与する。
 *
 * XP を二重管理しないよう、報酬 XP の付与は addXp 経由で行い、付与済みのミッションは
 * claimed フラグで再付与を防ぐ。
 *
 * @param {'quiz'|'correct'|'link'|'xp'} metric
 * @param {number} [amount=1]
 * @returns {{ completed: Array, unlocked: Array, xpAwarded: number }}
 *   completed: 今回クリアして報酬付与したミッション（xpReward 含む）
 *   unlocked : 報酬 XP により新たに解放されたマイルストーン
 *   xpAwarded: 付与した報酬 XP 合計
 */
export function recordMissionEvent(metric, amount = 1) {
  const stored = loadMissionsProgress();
  const updated = recordMissionMetric(stored, metric, amount, new Date());

  const { newlyCompleted } = computeMissionState(updated, new Date());
  if (!newlyCompleted.length) {
    saveMissionsProgress(updated);
    return { completed: [], unlocked: [], xpAwarded: 0 };
  }

  // 二重付与を防ぐため、先に claimed フラグを永続化してから報酬 XP を付与する。
  // こうすると、XP 付与（addXp）と claimed 保存の間で 2 度目の書き込みが失敗しても、
  // 既に claimed 済みなので次回 recordMissionEvent / getMissionsSummary で再検出・再付与
  // されない（付与の冪等性を claimed 永続化で担保する）。
  const claimed = claimMissions(updated, newlyCompleted.map((m) => m.id), new Date());
  saveMissionsProgress(claimed);

  const unlocked = [];
  let xpAwarded = 0;
  for (const m of newlyCompleted) {
    const res = addXp({ amount: m.xpReward, reason: 'mission' });
    if (res?.applied) {
      xpAwarded += Number(res.amountApplied || 0);
      if (Array.isArray(res.unlocked)) unlocked.push(...res.unlocked);
    }
  }

  return { completed: newlyCompleted, unlocked, xpAwarded };
}

// ─── Quiz History ───────────────────────────────────────────

const QUIZ_HISTORY_STORAGE_KEY = 'asn_quiz_history_v1';
const MAX_QUIZ_HISTORY = 500;

function loadQuizHistory() {
  try {
    const raw = localStorage.getItem(QUIZ_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQuizHistory(history) {
  // Keep only the most recent entries
  let trimmed = Array.isArray(history) ? history.slice(0, MAX_QUIZ_HISTORY) : [];
  // When the browser's storage is full, give up the oldest answers rather than the new one.
  while (!persist(QUIZ_HISTORY_STORAGE_KEY, JSON.stringify(trimmed), { report: trimmed.length <= 1 }) && trimmed.length > 1) {
    trimmed = trimmed.slice(0, Math.ceil(trimmed.length / 2));
  }
}

/**
 * Record a quiz answer with full question content for later review.
 * @param {{ examId: string, domainId?: number, taskId?: string, isCorrect: boolean, xpEarned: number, question?: string, choices?: string[], correctIndex?: number, explanation?: string, userAnswer?: number, sessionId?: string, mode?: string, elapsedMs?: number }} entry
 */
export function addQuizResult(entry) {
  const history = loadQuizHistory();
  history.unshift({
    examId: String(entry.examId || ''),
    domainId: entry.domainId ?? null,
    taskId: String(entry.taskId || ''),
    isCorrect: Boolean(entry.isCorrect),
    xpEarned: Number(entry.xpEarned || 0),
    answeredAt: new Date().toISOString(),
    question: String(entry.question || ''),
    choices: Array.isArray(entry.choices) ? entry.choices.map(c => String(c || '')) : [],
    correctIndex: Number.isFinite(entry.correctIndex) ? entry.correctIndex : null,
    explanation: String(entry.explanation || ''),
    userAnswer: Number.isFinite(entry.userAnswer) ? entry.userAnswer : null,
    sessionId: String(entry.sessionId || ''),
    mode: String(entry.mode || ''),
    elapsedMs: Number.isFinite(entry.elapsedMs) ? entry.elapsedMs : null,
  });
  saveQuizHistory(history);
}

/**
 * Get all quiz history entries for review.
 * @param {string} [examId] - Optional filter by exam ID.
 * @returns {Array<{examId: string, domainId: number|null, taskId: string, isCorrect: boolean, xpEarned: number, answeredAt: string, question: string, choices: string[], correctIndex: number, explanation: string, userAnswer: number}>}
 */
export function getQuizHistory(examId) {
  const history = loadQuizHistory();
  if (examId) return history.filter(h => h.examId === examId);
  return history;
}

/**
 * Questions whose latest answer is wrong, newest first, one entry per question.
 * Answering a question correctly again takes it off this list.
 * @param {string} [examId] - Optional filter by exam ID.
 */
export function getOpenMistakes(examId) {
  return openMistakesIn(getQuizHistory(examId));
}

function openMistakesIn(history) {
  // History is stored newest first, so the first entry of a question is the latest answer.
  const latest = new Map();
  for (const h of history) {
    const key = String(h.question || '').trim();
    if (key && !latest.has(`${h.examId}|${key}`)) latest.set(`${h.examId}|${key}`, h);
  }
  return [...latest.values()].filter(h => !h.isCorrect);
}

/**
 * Export quiz history as markdown text for external tools (NotebookLM etc.).
 * @param {string} [examId] - Optional filter by exam ID.
 * @returns {string}
 */
export function exportQuizHistory(examId) {
  const history = getQuizHistory(examId || undefined);
  const reviewable = history.filter(h => h.question);
  if (reviewable.length === 0) return '';

  const dateLocale = getLocale() === 'ja' ? 'ja-JP' : 'en-US';
  const lines = [];
  lines.push(`# ${t('quizHistory.export.title')}\n`);
  lines.push(`${t('quizHistory.export.exportedAt')}: ${new Date().toLocaleString(dateLocale)}`);
  if (examId) lines.push(`${t('quizHistory.export.exam')}: ${examId}`);
  const correctCount = reviewable.filter(h => h.isCorrect).length;
  lines.push(`${t('quizHistory.export.totals', {
    total: reviewable.length,
    correct: correctCount,
    accuracy: Math.round((correctCount / reviewable.length) * 100),
  })}\n`);

  // Group by sessionId (legacy entries without sessionId: group by date)
  const sessions = new Map();
  for (const h of reviewable) {
    const key = h.sessionId || `date_${(h.answeredAt || '').slice(0, 10)}_${h.examId}`;
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key).push(h);
  }

  let sessionNum = 0;
  for (const [, questions] of sessions) {
    sessionNum++;
    const sorted = [...questions].sort((a, b) => (a.answeredAt || '').localeCompare(b.answeredAt || ''));
    const first = sorted[0];
    const modeKey = ['quick5', 'speed', 'mock'].includes(first.mode) ? first.mode : 'single';
    const modeLabel = t(`quizHistory.reviewModeLabels.${modeKey}`);
    const dateStr = first.answeredAt ? new Date(first.answeredAt).toLocaleString(dateLocale) : '';
    const correct = sorted.filter(q => q.isCorrect).length;

    lines.push('---\n');
    lines.push(`## ${t('quizHistory.export.session')} ${sessionNum}: ${modeLabel} (${dateStr})`);
    lines.push(`${t('quizHistory.export.result')}: ${correct}/${sorted.length} ${t('quizHistory.correct')}\n`);

    sorted.forEach((q, qi) => {
      lines.push(`### ${t('quizHistory.export.question')} ${qi + 1}`);
      lines.push(q.question);
      if (Array.isArray(q.choices)) {
        q.choices.forEach((c, ci) => {
          const letter = String.fromCharCode(65 + ci);
          // Most choices already carry their letter ("A. ..."): don't print it twice.
          lines.push(String(c).startsWith(`${letter}.`) ? String(c) : `${letter}. ${c}`);
        });
      }
      const userLetter = q.userAnswer != null ? String.fromCharCode(65 + q.userAnswer) : t('quizHistory.unanswered');
      const correctLetter = q.correctIndex != null ? String.fromCharCode(65 + q.correctIndex) : '?';
      lines.push(`\n${t('quizHistory.yourAnswer')} ${userLetter} / ${t('quizHistory.correctAnswer')} ${correctLetter} / ${q.isCorrect ? `✅ ${t('quiz.correct')}` : `❌ ${t('quiz.incorrect')}`}`);
      if (q.elapsedMs != null) lines.push(`${t('quiz.elapsed')}: ${t('quizHistory.seconds', { s: Math.round(q.elapsedMs / 1000) })}`);
      if (q.explanation) lines.push(`\n${t('quizHistory.export.explanation')}: ${q.explanation}`);
      lines.push('');
    });
  }

  return lines.join('\n');
}

/**
 * Get quiz performance analytics for a specific exam.
 * @param {string} examId
 * @returns {{ total: number, correct: number, accuracy: number, byDomain: Record<number, {total:number, correct:number, accuracy:number}>, recentTrend: boolean[] }}
 */
export function getQuizAnalytics(examId) {
  const history = loadQuizHistory().filter((h) => h.examId === examId);
  const total = history.length;
  const correct = history.filter((h) => h.isCorrect).length;

  // By domain
  const byDomain = {};
  for (const h of history) {
    const did = h.domainId;
    if (did == null) continue;
    if (!byDomain[did]) byDomain[did] = { total: 0, correct: 0, accuracy: 0 };
    byDomain[did].total += 1;
    if (h.isCorrect) byDomain[did].correct += 1;
  }
  for (const d of Object.values(byDomain)) {
    d.accuracy = d.total > 0 ? d.correct / d.total : 0;
  }

  // Recent 30 trend (newest first → reverse so [0] is oldest)
  const recent30 = history.slice(0, 30).map((h) => h.isCorrect).reverse();

  return {
    total,
    correct,
    accuracy: total > 0 ? correct / total : 0,
    byDomain,
    recentTrend: recent30,
  };
}

// ─── Streak Tracking ────────────────────────────────────────

/**
 * Recent daily XP from the week ring buffer (offsets[0] = today, [1] = yesterday, ...).
 * Read-only helper for the daily hub (js/dailyHub.js).
 * @returns {{ today: string, offsets: number[] }}
 */
export function getRecentDailyXp() {
  const today = getLocalDayString();
  const state = loadStudyState();
  const ex = ensureXpState(state, today);
  return { today, offsets: weekRingToOffsets(ex.week, today) };
}

/**
 * Calculate the current learning streak (consecutive days with study activity).
 *
 * The week ring buffer only remembers 7 days, so on its own a streak could never
 * exceed 7. The ring is therefore folded into a persisted record (`asn_daily_v1`,
 * see js/dailyStore.js / js/dailyRitual.js): days the ring reports as studied are
 * appended once, so the count keeps growing past a week and never counts a day
 * that was not studied. A "rest ticket" (streak freeze) earned every 7 days
 * bridges one missed day automatically. XP from the login stamp alone does not
 * count as a study day.
 *
 * `current` / `hadActivityToday` keep their previous meaning.
 * @returns {{ current: number, hadActivityToday: boolean, atRisk: boolean, freezes: number, maxFreezes: number, best: number, frozenDays: string[], protectedYesterday: boolean, earnedFreezeToday: boolean, nextFreezeIn: number, lastActive: string, week: Array<{ day: string, weekday: number, status: string, isToday: boolean }> }}
 */
export function getStreakInfo() {
  const { today, offsets } = getRecentDailyXp();
  return resolveStreak({ today, offsets });
}

// ─── Study Reminder (opt-in local notification) ─────────────

/**
 * Whether the user has opted in to a local study reminder.
 * Purely client-side: gates the Web Notifications API and in-app nudge.
 * @returns {boolean}
 */
export function getStudyReminderEnabled() {
  return localStorage.getItem(STUDY_REMINDER_STORAGE_KEY) === 'on';
}

/**
 * Save the study reminder opt-in preference.
 * @param {boolean} enabled
 * @returns {boolean} the stored value
 */
export function setStudyReminderEnabled(enabled) {
  const on = Boolean(enabled);
  localStorage.setItem(STUDY_REMINDER_STORAGE_KEY, on ? 'on' : 'off');
  return on;
}

/**
 * Claim today's OS notification of the study reminder: true for the first call of
 * the day only. The dashboard is rendered many times a day; the learner should be
 * notified once.
 * @returns {boolean}
 */
export function claimStudyReminderToday() {
  const today = getLocalDayString();
  try {
    if (localStorage.getItem(STUDY_REMINDER_DAY_STORAGE_KEY) === today) return false;
    localStorage.setItem(STUDY_REMINDER_DAY_STORAGE_KEY, today);
    return true;
  } catch {
    return false; // cannot tell whether it was already sent: stay quiet
  }
}

/** The exam opened last, or '' (js/app.js opens it again when the URL names none). */
export function getLastExamId() {
  try { return localStorage.getItem(LAST_EXAM_STORAGE_KEY) || ''; } catch { return ''; }
}

export function setLastExamId(examId) {
  try { localStorage.setItem(LAST_EXAM_STORAGE_KEY, String(examId || '')); } catch { /* a convenience only */ }
}

/**
 * Milestone (in days) that has already been celebrated, so the same
 * streak-milestone celebration does not fire repeatedly.
 * @returns {number}
 */
export function getCelebratedStreakMilestone() {
  const v = Number(localStorage.getItem(STREAK_CELEBRATION_STORAGE_KEY) || 0);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Record the highest streak milestone (in days) that has been celebrated.
 * @param {number} milestone
 * @returns {number}
 */
export function setCelebratedStreakMilestone(milestone) {
  const m = Math.max(0, Math.floor(Number(milestone || 0)));
  localStorage.setItem(STREAK_CELEBRATION_STORAGE_KEY, String(m));
  return m;
}

// ─── Planned Exam Date (受験予定日) ─────────────────────────
//
// 受験予定日をユーザーが登録し、日が近づくにつれてダッシュボードの表示メッセージが
// 変わる（issue #200）。純粋に端末内（localStorage）で完結する単一ユーザー向け機能で、
// バックエンドや OS プッシュ通知は使わない。試験ごと（examId ごと）に予定日と
// 「合格済み」フラグ、「お祝い表示済み」フラグを保持する。

/** 予定日マップ全体を安全に読み出す（壊れていれば {} を返す）。 */
function loadExamDates() {
  try {
    const raw = localStorage.getItem(EXAM_DATE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveExamDates(map) {
  const safe = map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  localStorage.setItem(EXAM_DATE_STORAGE_KEY, JSON.stringify(safe));
}

/**
 * 指定試験の受験予定日エントリを取得する。
 * @param {string} examId
 * @returns {{ date: string, passed: boolean, celebrated: boolean } | null}
 */
export function getExamDateEntry(examId) {
  const id = String(examId || '');
  if (!id) return null;
  const map = loadExamDates();
  const entry = map[id];
  if (!entry || typeof entry !== 'object') return null;
  const date = typeof entry.date === 'string' ? entry.date : '';
  if (!date) return null;
  return {
    date,
    passed: entry.passed === true,
    celebrated: entry.celebrated === true,
  };
}

/**
 * 受験予定日を登録／更新する。日付は 'YYYY-MM-DD' 文字列。
 * 日付を変更すると passed / celebrated はリセットする（新しい受験のため）。
 * @param {string} examId
 * @param {string} date - 'YYYY-MM-DD'
 * @returns {{ date: string, passed: boolean, celebrated: boolean } | null}
 */
export function setExamDate(examId, date) {
  const id = String(examId || '');
  const d = String(date || '').trim();
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return getExamDateEntry(id);
  const map = loadExamDates();
  map[id] = { date: d, passed: false, celebrated: false };
  saveExamDates(map);
  return getExamDateEntry(id);
}

/**
 * 指定試験の受験予定日エントリを削除する。
 * @param {string} examId
 */
export function clearExamDate(examId) {
  const id = String(examId || '');
  if (!id) return;
  const map = loadExamDates();
  if (Object.prototype.hasOwnProperty.call(map, id)) {
    delete map[id];
    saveExamDates(map);
  }
}

/**
 * 指定試験を「合格済み」としてマークする（お祝い表示前の状態）。
 * @param {string} examId
 * @returns {{ date: string, passed: boolean, celebrated: boolean } | null}
 */
export function markExamPassed(examId) {
  const id = String(examId || '');
  if (!id) return null;
  const map = loadExamDates();
  const entry = map[id] && typeof map[id] === 'object' ? map[id] : null;
  // 予定日が未登録でも合格マークは可能にする（日付は空のまま）。
  map[id] = {
    date: entry && typeof entry.date === 'string' ? entry.date : '',
    passed: true,
    celebrated: entry ? entry.celebrated === true : false,
  };
  saveExamDates(map);
  return {
    date: map[id].date,
    passed: true,
    celebrated: map[id].celebrated === true,
  };
}

/**
 * 合格お祝いを表示済みとして記録する（同じお祝いを繰り返さないため）。
 * @param {string} examId
 */
export function markExamCelebrated(examId) {
  const id = String(examId || '');
  if (!id) return;
  const map = loadExamDates();
  const entry = map[id] && typeof map[id] === 'object' ? map[id] : null;
  if (!entry) return;
  entry.celebrated = true;
  map[id] = entry;
  saveExamDates(map);
}

// ─── Theme (Dark Mode) ──────────────────────────────────────

/**
 * Get stored theme preference.
 * @returns {'light' | 'dark' | 'system'}
 */
export function getTheme() {
  const v = localStorage.getItem(THEME_STORAGE_KEY);
  if (v === 'dark' || v === 'light') return v;
  return 'system';
}

/**
 * Save theme preference.
 * @param {'light' | 'dark' | 'system'} theme
 */
export function setTheme(theme) {
  const v = theme === 'dark' || theme === 'light' ? theme : 'system';
  localStorage.setItem(THEME_STORAGE_KEY, v);
  return v;
}

/**
 * Resolve the effective theme (accounting for system preference).
 * @returns {'light' | 'dark'}
 */
export function getEffectiveTheme() {
  const pref = getTheme();
  if (pref === 'dark' || pref === 'light') return pref;
  // 'system' → check OS preference
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function showMessage(messageEl, text, colorClass) {
  messageEl.textContent = text;
  messageEl.className = `text-sm mb-4 ${colorClass}`;
  messageEl.classList.remove('hidden');
}


// ─── Smart Review (復習の自動化) ────────────────────────────

const REVIEW_SCHEDULE_KEY = 'asn_review_schedule_v1';

/**
 * Get questions the user got wrong, grouped by how recently they were missed.
 * @param {string} examId
 * @returns {{ weakServices: Array, oldMistakes: Array, weakDomainQuestions: Array }}
 */
export function getSmartReviewQuestions(examId) {
  const history = loadQuizHistory().filter(h => h.examId === examId && h.question);
  const now = Date.now();
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  // Questions still open: the latest answer is wrong
  const uniqueWrong = openMistakesIn(history);
  const openKeys = new Set(uniqueWrong.map(h => h.question.trim()));
  // Every wrong answer to those questions (for "most frequently wrong" below)
  const wrongEntries = history.filter(h => !h.isCorrect && openKeys.has(h.question.trim()));

  // 1. Old mistakes: questions answered wrong 7+ days ago (spaced repetition)
  const oldMistakes = uniqueWrong.filter(h => {
    const answeredTime = new Date(h.answeredAt).getTime();
    return (now - answeredTime) >= SEVEN_DAYS_MS;
  }).slice(0, 10);

  // 2. Weak domains: find domains with worst accuracy, get wrong questions from those
  const domainStats = {};
  for (const h of history) {
    if (h.domainId == null) continue;
    if (!domainStats[h.domainId]) domainStats[h.domainId] = { total: 0, wrong: 0 };
    domainStats[h.domainId].total += 1;
    if (!h.isCorrect) domainStats[h.domainId].wrong += 1;
  }
  const weakDomains = Object.entries(domainStats)
    .filter(([, s]) => s.total >= 3)
    .sort((a, b) => (b[1].wrong / b[1].total) - (a[1].wrong / a[1].total))
    .slice(0, 3)
    .map(([id]) => Number(id));

  const weakDomainQuestions = uniqueWrong
    .filter(h => h.domainId != null && weakDomains.includes(h.domainId))
    .slice(0, 10);

  // 3. Weak services: most frequently wrong question topics
  const wrongCounts = {};
  for (const h of wrongEntries) {
    const key = h.question.trim();
    wrongCounts[key] = (wrongCounts[key] || 0) + 1;
  }
  const weakServices = [...uniqueWrong]
    .sort((a, b) => (wrongCounts[b.question.trim()] || 0) - (wrongCounts[a.question.trim()] || 0))
    .slice(0, 10);

  return { weakServices, oldMistakes, weakDomainQuestions };
}

/**
 * Get combined smart review questions (merged and deduplicated).
 * @param {string} examId
 * @returns {Array}
 */
export function getSmartReviewCombined(examId) {
  const { weakServices, oldMistakes, weakDomainQuestions } = getSmartReviewQuestions(examId);
  const seen = new Set();
  const combined = [];

  for (const list of [oldMistakes, weakDomainQuestions, weakServices]) {
    for (const h of list) {
      const key = h.question.trim();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(h);
    }
  }
  return combined.slice(0, 15);
}

/**
 * Schedule a review reminder (stored in localStorage).
 * @param {{ examId: string, questionKeys: string[], scheduledFor: string }} entry
 */
export function addReviewSchedule(entry) {
  const schedules = loadReviewSchedules();
  schedules.push({
    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    examId: entry.examId,
    questionKeys: entry.questionKeys || [],
    scheduledFor: entry.scheduledFor,
    createdAt: new Date().toISOString(),
    completed: false,
  });
  // Keep max 50 schedules
  if (schedules.length > 50) schedules.splice(0, schedules.length - 50);
  localStorage.setItem(REVIEW_SCHEDULE_KEY, JSON.stringify(schedules));
}

/**
 * Get pending review schedules that are due.
 * @param {string} [examId]
 * @returns {Array}
 */
export function getDueReviewSchedules(examId) {
  const schedules = loadReviewSchedules();
  const now = new Date().toISOString();
  return schedules.filter(s =>
    !s.completed &&
    s.scheduledFor <= now &&
    (!examId || s.examId === examId)
  );
}

/**
 * Mark a review schedule as completed.
 * @param {string} scheduleId
 */
export function completeReviewSchedule(scheduleId) {
  const schedules = loadReviewSchedules();
  const found = schedules.find(s => s.id === scheduleId);
  if (found) {
    found.completed = true;
    localStorage.setItem(REVIEW_SCHEDULE_KEY, JSON.stringify(schedules));
  }
}

function loadReviewSchedules() {
  try {
    const raw = localStorage.getItem(REVIEW_SCHEDULE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
