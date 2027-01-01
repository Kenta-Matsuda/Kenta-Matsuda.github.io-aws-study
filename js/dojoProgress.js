/**
 * Architecture Dojo — progress, rewards and the scenario of the day.
 *
 * Pure functions plus a thin localStorage wrapper (key `asn_dojo_v1`). Nothing
 * here touches the DOM, so other modules (for example a daily hub) can import
 * `getDojoOfTheDay` / `getDojoSummary` without loading the dojo UI.
 */

import { DOJO_CATALOG } from './data/dojo-catalog.js';
import { mixGenres, pickDailyScenario } from './dojoEngine.js';

/** The scenarios of the day, in turn: one from each genre, then the next from each. */
const DAILY_ORDER = mixGenres(DOJO_CATALOG);

export const DOJO_STORAGE_KEY = 'asn_dojo_v1';

/**
 * XP rules. A scenario pays once for the first completed run and once for each
 * star gained; the scenario of the day adds a bonus once per local day; any
 * other completed run pays a small amount, a few times per day at most.
 */
export const DOJO_XP = Object.freeze({
  firstClear: 20,
  perStar: 10,
  daily: 10,
  replay: 3,
  replayRunsPerDay: 3,
});

export function localDayString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function emptyDojoProgress() {
  return { version: 1, scenarios: {}, day: { date: '', featuredDone: false, replayRuns: 0 } };
}

const clampInt = (value, lo, hi) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

/** Coerce anything read from storage into a well-formed progress object. */
export function normalizeDojoProgress(raw) {
  const out = emptyDojoProgress();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const scenarios = raw.scenarios && typeof raw.scenarios === 'object' && !Array.isArray(raw.scenarios) ? raw.scenarios : {};
  for (const [id, entry] of Object.entries(scenarios)) {
    if (!entry || typeof entry !== 'object') continue;
    const runs = clampInt(entry.runs, 0, 1e6);
    if (!runs) continue;
    const last = {};
    if (entry.last && typeof entry.last === 'object' && !Array.isArray(entry.last)) {
      for (const [slot, option] of Object.entries(entry.last)) {
        if (typeof option === 'string') last[String(slot)] = option;
      }
    }
    out.scenarios[String(id)] = {
      stars: clampInt(entry.stars, 1, 3),
      score: clampInt(entry.score, 0, 100),
      runs,
      firstAt: typeof entry.firstAt === 'string' ? entry.firstAt : '',
      bestAt: typeof entry.bestAt === 'string' ? entry.bestAt : '',
      last,
    };
  }
  const day = raw.day && typeof raw.day === 'object' ? raw.day : {};
  out.day = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(day.date || '')) ? String(day.date) : '',
    featuredDone: day.featuredDone === true,
    replayRuns: clampInt(day.replayRuns, 0, 1e6),
  };
  return out;
}

/**
 * Apply one completed run. Returns the next progress object (the input is not
 * mutated) and the reward to pay.
 *
 * @param {object} progress
 * @param {{ scenarioId: string, stars: number, score?: number, selections?: object, featuredId?: string|null, now?: Date }} run
 */
export function applyDojoRun(progress, { scenarioId, stars, score = 0, selections = {}, featuredId = null, now = new Date() }) {
  const next = normalizeDojoProgress(progress);
  const today = localDayString(now);
  if (next.day.date !== today) next.day = { date: today, featuredDone: false, replayRuns: 0 };

  const earned = clampInt(stars, 1, 3);
  const prev = next.scenarios[scenarioId] || null;
  const previousStars = prev?.stars || 0;
  const firstClear = !prev;
  const newStars = Math.max(0, earned - previousStars);

  let xp = 0;
  if (firstClear) xp += DOJO_XP.firstClear;
  xp += newStars * DOJO_XP.perStar;

  let daily = false;
  if (featuredId && scenarioId === featuredId && !next.day.featuredDone) {
    daily = true;
    next.day.featuredDone = true;
    xp += DOJO_XP.daily;
  }

  let replay = false;
  if (xp === 0 && next.day.replayRuns < DOJO_XP.replayRunsPerDay) {
    replay = true;
    next.day.replayRuns += 1;
    xp += DOJO_XP.replay;
  }

  const iso = now.toISOString();
  const improved = earned > previousStars;
  next.scenarios[scenarioId] = {
    stars: Math.max(previousStars, earned),
    score: Math.max(prev?.score || 0, clampInt(score, 0, 100)),
    runs: (prev?.runs || 0) + 1,
    firstAt: prev?.firstAt || iso,
    bestAt: improved || !prev ? iso : prev.bestAt,
    last: { ...selections },
  };

  return {
    progress: next,
    reward: { xp, firstClear, newStars, daily, replay, previousStars, bestStars: next.scenarios[scenarioId].stars },
  };
}

/** Totals for the entry card and the picker. */
export function summarizeDojo(progress, scenarios = DOJO_CATALOG) {
  const p = normalizeDojoProgress(progress);
  let played = 0;
  let mastered = 0;
  let stars = 0;
  for (const scenario of scenarios) {
    const entry = p.scenarios[scenario.id];
    if (!entry) continue;
    played += 1;
    stars += entry.stars;
    if (entry.stars === 3) mastered += 1;
  }
  return { total: scenarios.length, played, mastered, stars, maxStars: scenarios.length * 3 };
}

/**
 * The featured scenario for the local calendar day of `now`.
 * Deterministic, so every visitor (and every module) sees the same one. The
 * genres take turns, so neighbouring days bring different subjects.
 */
export function getDojoOfTheDay(now = new Date(), scenarios = DAILY_ORDER) {
  return pickDailyScenario(scenarios, now);
}

// ─── localStorage wrapper ────────────────────────────────────

function storageOrNull() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function loadDojoProgress(storage = storageOrNull()) {
  if (!storage) return emptyDojoProgress();
  try {
    return normalizeDojoProgress(JSON.parse(storage.getItem(DOJO_STORAGE_KEY) || 'null'));
  } catch {
    return emptyDojoProgress();
  }
}

export function saveDojoProgress(progress, storage = storageOrNull()) {
  if (!storage) return false;
  try {
    storage.setItem(DOJO_STORAGE_KEY, JSON.stringify(normalizeDojoProgress(progress)));
    return true;
  } catch {
    return false;
  }
}

/** Load, apply one run, save. Returns the reward (see applyDojoRun). */
export function recordDojoRun(run, storage = storageOrNull()) {
  const { progress, reward } = applyDojoRun(loadDojoProgress(storage), run);
  saveDojoProgress(progress, storage);
  return { progress, reward };
}

/** Summary for other modules: stars so far and whether today's featured scenario is done. */
export function getDojoSummary(now = new Date(), storage = storageOrNull()) {
  const progress = loadDojoProgress(storage);
  const featured = getDojoOfTheDay(now);
  const summary = summarizeDojo(progress);
  const doneToday = progress.day.date === localDayString(now) && progress.day.featuredDone;
  return { ...summary, featuredId: featured?.id || null, featuredDoneToday: doneToday };
}
