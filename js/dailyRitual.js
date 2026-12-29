/**
 * dailyRitual.js — 「今日」エリア（デイリーハブ）の中核ロジック。
 *
 * 「毎日このサイトに来たくなる仕掛け」を、動画ではなく “目的のある動き” と
 * “毎日の小さな儀式（リチュアル）” で作るためのピュア関数モジュール。
 * `js/missions.js` / `js/examSchedule.js` と同じ方針で、DOM / localStorage / ネットワーク /
 * 現在時刻（`new Date()`）には一切触れない。日付は呼び出し側が `YYYY-MM-DD`（ローカル暦日）
 * 文字列か `Date` を注入するため、ブラウザ無し・時刻非依存で単体テストできる
 * （`tests/daily-hub.spec.mjs`）。
 *
 * 扱うもの:
 * - ログインスタンプ（7 日サイクル。1 日でも空くと 1 日目からやり直し）
 * - 連続学習（ストリーク）と「おやすみチケット」（7 日続けるごとに 1 枚、最大 2 枚。
 *   学習できなかった日を 1 日につき 1 枚で自動的に埋める）
 * - 今日のルーティン（今日の 1 問 / 演習 1 セット / 復習 or 教材 1 つ）
 * - おかえりなさい判定（3 日以上あいたとき）
 * - 週次ふりかえり（先週の XP・回答数・正答率・学習日数）
 * - カレンダー用リマインダー（.ics / Google カレンダーのリンク）
 *
 * 保存形（localStorage `asn_daily_v1`）は `createDailyState()` を参照。読み書きは
 * `js/dailyStore.js`、画面は `js/dailyHub.js` が担当する。
 */

export const DAILY_STATE_VERSION = 1;

/** ログインスタンプ 1〜7 日目の XP。7 日目だけ大きい。 */
export const STAMP_REWARDS = Object.freeze([5, 5, 10, 10, 15, 15, 30]);
export const STAMP_CYCLE_LENGTH = STAMP_REWARDS.length;

/** おやすみチケットの最大所持数と、獲得に必要な連続学習日数。 */
export const MAX_STREAK_FREEZES = 2;
export const FREEZE_EARN_EVERY = 7;

/** 今日のルーティンのステップ（表示順）。 */
export const RITUAL_STEPS = Object.freeze(['question', 'practice', 'explore']);

/** 何日あいたら「おかえりなさい」にするか。 */
export const COMEBACK_MIN_DAYS = 3;

/** デイリーハブが付与する XP（既存の addXp 経由で付与する）。 */
export const DAILY_XP = Object.freeze({
  questionCorrect: 10,
  questionWrong: 3,
  ritualComplete: 20,
  comeback: 10,
});

/** addXp に渡す reason。既存の `quiz` / `link` の「その日の初回 2 倍」を消費しないよう独立させる。 */
export const DAILY_XP_REASONS = Object.freeze({
  stamp: 'daily_bonus',
  question: 'daily_question',
  ritual: 'daily_ritual',
  comeback: 'daily_comeback',
});

/** 日別ログ（週次ふりかえり用）を保持する日数。 */
export const LOG_RETENTION_DAYS = 35;

const DAY_MS = 86400000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
const WEEK_KEY_RE = /^\d{4}-W\d{2}$/;
const DEFAULT_REMINDER_TIME = '21:00';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toInt(v, fallback = 0) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}

// ─── 日付ユーティリティ ──────────────────────────────────────
//
// 暦日どうしの差は「UTC の 0 時」に写して数える。ローカル 0 時どうしの差を 24h で割る方法は
// サマータイムの切り替え日に 23h / 25h となり 1 日ずれるため使わない。

/**
 * Date をローカル暦日 `YYYY-MM-DD` にする（`js/storage.js` の getLocalDayString と同じ形）。
 * @param {Date} date
 * @returns {string} 不正な入力は空文字。
 */
export function toDayString(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * `YYYY-MM-DD` を「1970-01-01 からの日数」にする。存在しない日付（2/30 など）は null。
 * @param {string} day
 * @returns {?number}
 */
export function dayToNumber(day) {
  const m = DAY_RE.exec(String(day || ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return Math.round(ms / DAY_MS);
}

/**
 * `dayToNumber` の逆変換。
 * @param {number} n
 * @returns {string}
 */
export function numberToDay(n) {
  if (!Number.isFinite(n)) return '';
  const d = new Date(Math.round(n) * DAY_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function isValidDay(day) {
  return dayToNumber(day) != null;
}

/**
 * from から to までの暦日数（to が後なら正）。どちらかが不正なら null。
 * @param {string} from
 * @param {string} to
 * @returns {?number}
 */
export function dayDiff(from, to) {
  const a = dayToNumber(from);
  const b = dayToNumber(to);
  if (a == null || b == null) return null;
  return b - a;
}

/**
 * @param {string} day
 * @param {number} n 加える日数（負も可）
 * @returns {string} 不正な入力は空文字。
 */
export function addDays(day, n) {
  const a = dayToNumber(day);
  if (a == null) return '';
  return numberToDay(a + toInt(n));
}

/**
 * 曜日インデックス（月曜 = 0 … 日曜 = 6）。不正な入力は -1。
 * @param {string} day
 * @returns {number}
 */
export function weekdayIndex(day) {
  const n = dayToNumber(day);
  if (n == null) return -1;
  // 1970-01-01 は木曜日（月曜始まりで 3）。
  return (((n + 3) % 7) + 7) % 7;
}

/** その日を含む ISO 週の月曜日。 */
export function isoWeekStart(day) {
  const idx = weekdayIndex(day);
  return idx < 0 ? '' : addDays(day, -idx);
}

/**
 * ISO-8601 の週キー `YYYY-Www`（月曜始まり。木曜日を含む年の週として数える）。
 * `js/missions.js` の週キーと同じ値になる。
 * @param {string} day
 * @returns {string}
 */
export function isoWeekKey(day) {
  const n = dayToNumber(day);
  if (n == null) return '';
  const thursday = n - weekdayIndex(day) + 3;
  const year = new Date(thursday * DAY_MS).getUTCFullYear();
  const jan1 = Math.round(Date.UTC(year, 0, 1) / DAY_MS);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${year}-W${pad2(week)}`;
}

/**
 * 次のローカル 0 時（＝「今日の 1 問」が切り替わる時刻）までのミリ秒。
 * @param {Date} now
 * @returns {number}
 */
export function msUntilNextLocalDay(now) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return 0;
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, next.getTime() - now.getTime());
}

/**
 * ミリ秒を `HH:MM:SS` にする（カウントダウン表示用）。
 * @param {number} ms
 * @returns {string}
 */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

/**
 * あいさつ用の時間帯。ダッシュボードの既存の区切り（5 / 11 / 18 時）に合わせる。
 * @param {Date} now
 * @returns {'night'|'morning'|'afternoon'|'evening'}
 */
export function getDayPart(now) {
  const hour = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getHours() : 12;
  if (hour < 5) return 'night';
  if (hour < 11) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

// ─── 決定的な擬似乱数（今日の 1 問の出題・選択肢の並び用） ─────────

/** FNV-1a（32bit 符号なし）。`js/data/daily-challenge.js` と同じ方式。 */
export function hashString(str) {
  const s = String(str ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: 小さく決定的な擬似乱数生成器。 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * シード文字列から決定的に並べ替えた新しい配列を返す（Fisher–Yates）。入力は破壊しない。
 * @template T
 * @param {T[]} list
 * @param {string} seedText
 * @returns {T[]}
 */
export function seededShuffle(list, seedText) {
  const out = Array.isArray(list) ? list.slice() : [];
  const rand = mulberry32(hashString(seedText));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// ─── 保存する状態 ────────────────────────────────────────────

/**
 * `asn_daily_v1` に保存する状態の初期値。
 *
 * - stamp   : ログインスタンプ。lastDay = 最後に押した日、day = そのとき何日目だったか（1〜7）。
 * - qotd    : 今日の 1 問の回答。day が今日でなければ未回答。level = 出題に使ったレベル
 *             （回答後に試験を切り替えても同じ問題を表示し続けるため）。
 * - ritual  : 今日のルーティン。day が今日でなければ全ステップ未完了。bonus = コンプリート
 *             ボーナスを付与済みか（1 日 1 回だけ）。
 * - streak  : 連続学習。count = 現在の連続日数、through = そこまでが「学習済み or チケットで
 *             保護済み」である最後の日、freezes = おやすみチケットの所持数、frozen = チケットで
 *             保護した日、lastActive = 最後に学習した日、earnedDay = 直近でチケットを獲得した日。
 * - visit   : 来訪。lastDay = 最後に来た日、prevDay = その前に来た日。
 * - comeback: おかえりなさい状態。day が今日のあいだだけ有効。
 * - recap   : 週次ふりかえり。week / day = その ISO 週に最初に来た日（ふりかえりはその日だけ出す）、
 *             dismissedWeek = 閉じた週（ISO 週キー）。
 * - reminder: カレンダーリマインダーで最後に選んだ時刻。
 * - log     : 日別ログ `{ 'YYYY-MM-DD': { xp, bonus } }`。xp = その日に得た XP の合計、
 *             bonus = そのうち「学習を伴わない」XP（ログインスタンプ）。ストリークの判定では
 *             xp − bonus を学習分とみなす（スタンプを押しただけでは連続学習にしない）。
 */
export function createDailyState() {
  return {
    v: DAILY_STATE_VERSION,
    stamp: { lastDay: '', day: 0, total: 0 },
    qotd: { day: '', level: '', choice: -1, correct: false, xp: 0 },
    ritual: { day: '', question: false, practice: false, explore: false, bonus: false },
    streak: { count: 0, through: '', freezes: 0, frozen: [], best: 0, lastActive: '', earnedDay: '' },
    visit: { lastDay: '', prevDay: '', firstDay: '', count: 0 },
    comeback: { day: '', daysAway: 0, bonus: false },
    recap: { week: '', day: '', dismissedWeek: '' },
    reminder: { time: DEFAULT_REMINDER_TIME },
    log: {},
  };
}

function dayOrEmpty(v) {
  return typeof v === 'string' && isValidDay(v) ? v : '';
}

function clampInt(v, min, max) {
  return Math.min(max, Math.max(min, toInt(v, min)));
}

/**
 * ストリーク状態を検証・正規化する（壊れた値は初期値に戻す）。入力は破壊しない。
 * @param {object} raw
 * @returns {{ count: number, through: string, freezes: number, frozen: string[], best: number, lastActive: string, earnedDay: string }}
 */
export function normalizeStreak(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const through = dayOrEmpty(src.through);
  let count = Math.max(0, toInt(src.count));
  if (!through) count = 0;
  const frozen = Array.isArray(src.frozen)
    ? [...new Set(src.frozen.filter((d) => typeof d === 'string' && isValidDay(d)))].sort()
    : [];
  return {
    count,
    through: count > 0 ? through : '',
    freezes: clampInt(src.freezes, 0, MAX_STREAK_FREEZES),
    frozen: count > 0 ? frozen.slice(-14) : [],
    best: Math.max(count, Math.max(0, toInt(src.best))),
    lastActive: dayOrEmpty(src.lastActive),
    earnedDay: dayOrEmpty(src.earnedDay),
  };
}

/**
 * 保存されていた値（壊れている可能性あり）を検証・正規化して新しい状態を返す。例外は投げない。
 * @param {unknown} raw
 * @returns {ReturnType<typeof createDailyState>}
 */
export function normalizeDailyState(raw) {
  const base = createDailyState();
  if (!isPlainObject(raw) || raw.v !== DAILY_STATE_VERSION) return base;

  const stamp = isPlainObject(raw.stamp) ? raw.stamp : {};
  base.stamp.lastDay = dayOrEmpty(stamp.lastDay);
  base.stamp.day = base.stamp.lastDay ? clampInt(stamp.day, 0, STAMP_CYCLE_LENGTH) : 0;
  base.stamp.total = Math.max(0, toInt(stamp.total));

  const qotd = isPlainObject(raw.qotd) ? raw.qotd : {};
  base.qotd.day = dayOrEmpty(qotd.day);
  if (base.qotd.day) {
    base.qotd.level = typeof qotd.level === 'string' ? qotd.level.slice(0, 40) : '';
    base.qotd.choice = clampInt(qotd.choice, -1, 9);
    base.qotd.correct = qotd.correct === true;
    base.qotd.xp = Math.max(0, toInt(qotd.xp));
  }

  const ritual = isPlainObject(raw.ritual) ? raw.ritual : {};
  base.ritual.day = dayOrEmpty(ritual.day);
  if (base.ritual.day) {
    for (const step of RITUAL_STEPS) base.ritual[step] = ritual[step] === true;
    base.ritual.bonus = ritual.bonus === true;
  }

  base.streak = normalizeStreak(raw.streak);

  const visit = isPlainObject(raw.visit) ? raw.visit : {};
  base.visit.lastDay = dayOrEmpty(visit.lastDay);
  base.visit.prevDay = dayOrEmpty(visit.prevDay);
  base.visit.firstDay = dayOrEmpty(visit.firstDay);
  base.visit.count = Math.max(0, toInt(visit.count));

  const comeback = isPlainObject(raw.comeback) ? raw.comeback : {};
  base.comeback.day = dayOrEmpty(comeback.day);
  if (base.comeback.day) {
    base.comeback.daysAway = Math.max(0, toInt(comeback.daysAway));
    base.comeback.bonus = comeback.bonus === true;
  }

  const recap = isPlainObject(raw.recap) ? raw.recap : {};
  const weekKeyOrEmpty = (v) => (typeof v === 'string' && WEEK_KEY_RE.test(v) ? v : '');
  base.recap.dismissedWeek = weekKeyOrEmpty(recap.dismissedWeek);
  base.recap.day = dayOrEmpty(recap.day);
  base.recap.week = base.recap.day ? weekKeyOrEmpty(recap.week) : '';
  if (!base.recap.week) base.recap.day = '';

  const reminder = isPlainObject(raw.reminder) ? raw.reminder : {};
  base.reminder.time = normalizeReminderTime(reminder.time);

  const log = isPlainObject(raw.log) ? raw.log : {};
  for (const [day, entry] of Object.entries(log)) {
    if (!isValidDay(day) || !isPlainObject(entry)) continue;
    const xp = Math.max(0, toInt(entry.xp));
    const bonus = Math.max(0, toInt(entry.bonus));
    if (xp > 0 || bonus > 0) base.log[day] = { xp, bonus };
  }

  return base;
}

function cloneState(state) {
  return normalizeDailyState(state);
}

// ─── 日別ログ ────────────────────────────────────────────────

function ensureLogEntry(log, day) {
  if (!log[day]) log[day] = { xp: 0, bonus: 0 };
  return log[day];
}

/**
 * 保持期間（LOG_RETENTION_DAYS）より古いログ、および未来日のログを捨てる。
 * @param {Record<string, { xp: number, bonus: number }>} log
 * @param {string} today
 * @returns {Record<string, { xp: number, bonus: number }>}
 */
export function pruneLog(log, today) {
  const todayN = dayToNumber(today);
  const out = {};
  if (!isPlainObject(log)) return out;
  for (const [day, entry] of Object.entries(log)) {
    const n = dayToNumber(day);
    if (n == null || !isPlainObject(entry)) continue;
    if (todayN != null && (todayN - n >= LOG_RETENTION_DAYS || n > todayN)) continue;
    out[day] = { xp: Math.max(0, toInt(entry.xp)), bonus: Math.max(0, toInt(entry.bonus)) };
  }
  return out;
}

/**
 * XP 付与を日別ログへ加算する（週次ふりかえり用）。
 * @param {object} state
 * @param {string} day
 * @param {number} amount
 * @returns {object} 新しい状態
 */
export function recordXpInLog(state, day, amount) {
  const next = cloneState(state);
  const xp = Math.max(0, toInt(amount));
  if (!isValidDay(day) || xp <= 0) return next;
  ensureLogEntry(next.log, day).xp += xp;
  next.log = pruneLog(next.log, day);
  return next;
}

/**
 * 既存の「直近 7 日の XP リング」（storage.js）で日別ログを補正する。
 * この機能の導入前から使っている人のログを埋め、かつログの取りこぼしを直すためのもの。
 * リングの値のほうが大きい日だけ引き上げる（下げない）。
 *
 * @param {object} state
 * @param {{ today: string, offsets: number[] }} input offsets[0] = 今日, [1] = 昨日 …
 * @returns {object} 新しい状態
 */
export function syncLogFromRing(state, { today, offsets } = {}) {
  const next = cloneState(state);
  if (!isValidDay(today) || !Array.isArray(offsets)) return next;
  for (let i = 0; i < Math.min(7, offsets.length); i += 1) {
    const xp = Math.max(0, toInt(offsets[i]));
    if (xp <= 0) continue;
    const entry = ensureLogEntry(next.log, addDays(today, -i));
    if (xp > entry.xp) entry.xp = xp;
  }
  next.log = pruneLog(next.log, today);
  return next;
}

/**
 * XP リングと日別ログから「学習した日」（スタンプ分を除いて XP > 0 の日）を古い順に返す。
 * @param {{ today: string, offsets: number[], log?: object }} input
 * @returns {string[]}
 */
export function activeDaysFromOffsets({ today, offsets, log } = {}) {
  if (!isValidDay(today) || !Array.isArray(offsets)) return [];
  const safeLog = isPlainObject(log) ? log : {};
  const days = [];
  for (let i = Math.min(7, offsets.length) - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    const bonus = Math.max(0, toInt(safeLog[day]?.bonus));
    if (Math.max(0, toInt(offsets[i])) - bonus > 0) days.push(day);
  }
  return days;
}

// ─── ログインスタンプ ────────────────────────────────────────

/**
 * 今日のスタンプカードの状態。
 *
 * - 昨日押していて 7 日目未満 → 続きの日が押せる。
 * - 1 日でも空いた / 7 日目まで押し終えた / まだ一度も押していない → 1 日目から。
 * - 端末の時計が巻き戻って「最後に押した日」が未来になっている場合は、押し直しを防ぐため
 *   押せない扱いにする。
 *
 * @param {object} state
 * @param {string} today
 * @returns {{ claimable: boolean, claimedToday: boolean, filled: number, nextDay: number, reward: number, restarted: boolean, rewards: readonly number[] }}
 *   filled = カード上で押印済みのマス数、nextDay = 次に押す（または今日押した）マス（1〜7）、
 *   reward = そのマスの XP、restarted = 空いたせいで 1 日目に戻ったか。
 */
export function getStampStatus(state, today) {
  const { stamp } = cloneState(state);
  const gap = stamp.lastDay ? dayDiff(stamp.lastDay, today) : null;
  const rewards = STAMP_REWARDS;

  if (!isValidDay(today)) {
    return { claimable: false, claimedToday: false, filled: 0, nextDay: 1, reward: rewards[0], restarted: false, rewards };
  }

  if (gap != null && gap <= 0) {
    const day = Math.max(1, stamp.day);
    return { claimable: false, claimedToday: true, filled: day, nextDay: day, reward: rewards[day - 1], restarted: false, rewards };
  }

  if (gap === 1 && stamp.day >= 1 && stamp.day < STAMP_CYCLE_LENGTH) {
    const nextDay = stamp.day + 1;
    return { claimable: true, claimedToday: false, filled: stamp.day, nextDay, reward: rewards[nextDay - 1], restarted: false, rewards };
  }

  const restarted = gap != null && gap > 1 && stamp.day > 0 && stamp.day < STAMP_CYCLE_LENGTH;
  return { claimable: true, claimedToday: false, filled: 0, nextDay: 1, reward: rewards[0], restarted, rewards };
}

/**
 * 今日のスタンプを押す。同じ日に 2 回呼んでも 2 回目は何も起きない（冪等）。
 * 付与する XP はここでは加算せず、戻り値の xp を呼び出し側が addXp する。
 * スタンプ分の XP は「学習を伴わない XP」として日別ログの bonus に記録する。
 *
 * @param {object} state
 * @param {string} today
 * @returns {{ state: object, claimed: boolean, day: number, xp: number, cycleCompleted: boolean }}
 */
export function claimStamp(state, today) {
  const next = cloneState(state);
  const status = getStampStatus(next, today);
  if (!status.claimable) {
    return { state: next, claimed: false, day: status.filled, xp: 0, cycleCompleted: false };
  }
  const day = status.nextDay;
  const xp = STAMP_REWARDS[day - 1];
  next.stamp = { lastDay: today, day, total: next.stamp.total + 1 };
  ensureLogEntry(next.log, today).bonus += xp;
  return { state: next, claimed: true, day, xp, cycleCompleted: day === STAMP_CYCLE_LENGTH };
}

/**
 * スタンプの XP 付与が失敗したとき（addXp が適用されなかったとき）に、bonus の記録だけを戻す。
 * @param {object} state
 * @param {string} today
 * @param {number} xp
 * @returns {object}
 */
export function revertStampBonusLog(state, today, xp) {
  const next = cloneState(state);
  const entry = next.log[today];
  if (entry) entry.bonus = Math.max(0, entry.bonus - Math.max(0, toInt(xp)));
  return next;
}

// ─── ストリーク + おやすみチケット ───────────────────────────

function recordActiveDay(s, day) {
  const dn = dayToNumber(day);
  const tn = dayToNumber(s.through);
  if (dn == null) return;

  if (s.count <= 0 || tn == null) {
    s.count = 1;
    s.frozen = [];
  } else {
    const gap = dn - tn;
    if (gap <= 0) return; // すでに数えた日
    if (gap === 1) {
      s.count += 1;
    } else {
      const missed = gap - 1;
      if (missed <= s.freezes) {
        // チケットで空いた日を埋める。保護した日は連続日数に数えない。
        s.freezes -= missed;
        for (let i = 1; i <= missed; i += 1) s.frozen.push(numberToDay(tn + i));
        s.count += 1;
      } else {
        // 埋めきれない → チケットは使わず、新しい連続を 1 日目から始める。
        s.count = 1;
        s.frozen = [];
      }
    }
  }

  s.through = day;
  s.lastActive = day;
  if (s.count > s.best) s.best = s.count;
  if (s.count % FREEZE_EARN_EVERY === 0 && s.freezes < MAX_STREAK_FREEZES) {
    s.freezes += 1;
    s.earnedDay = day;
  }
}

function settleStreak(s, todayN) {
  const tn = dayToNumber(s.through);
  if (s.count <= 0 || tn == null) {
    s.count = 0;
    s.through = '';
    s.frozen = [];
    return;
  }
  const gap = todayN - tn;
  if (gap <= 1) return; // 今日か昨日まで続いている（時計が巻き戻った場合も何もしない）

  const missed = gap - 1; // 昨日までに完全に過ぎた「学習なしの日」
  if (missed <= s.freezes) {
    s.freezes -= missed;
    for (let i = 1; i <= missed; i += 1) s.frozen.push(numberToDay(tn + i));
    s.through = numberToDay(todayN - 1);
  } else {
    s.count = 0;
    s.through = '';
    s.frozen = [];
  }
}

/**
 * ストリークを「今日」時点まで進める。
 *
 * 入力の activeDays は「学習した日」（XP リングが覚えている直近 7 日ぶん）。保存済みの
 * through より後の日だけを古い順に取り込み、最後に今日時点の状態へ確定させる。
 *
 * ルール:
 * - 前回から 1 日後に学習 → +1。
 * - あいだに学習しなかった日がある → その日数ぶんのチケットがあれば自動で消費して継続
 *   （保護した日は日数に数えない）。足りなければチケットは減らさずに 1 日目からやり直す。
 * - 連続日数が 7 の倍数になるたびにチケットを 1 枚獲得（最大 MAX_STREAK_FREEZES 枚）。
 * - 学習した日しか数えないので、実際より多く表示することはない。
 *
 * @param {object} rawStreak 保存されているストリーク状態
 * @param {{ today: string, activeDays?: string[] }} input
 * @returns {{ streak: ReturnType<typeof normalizeStreak>, info: ReturnType<typeof describeStreak> }}
 */
export function advanceStreak(rawStreak, { today, activeDays = [] } = {}) {
  const s = normalizeStreak(rawStreak);
  const todayN = dayToNumber(today);
  if (todayN == null) return { streak: s, info: describeStreak(s, today) };

  const days = [...new Set((Array.isArray(activeDays) ? activeDays : []).filter((d) => {
    const n = dayToNumber(d);
    return n != null && n <= todayN;
  }))].sort();

  for (const day of days) recordActiveDay(s, day);
  settleStreak(s, todayN);

  // 表示に使う直近 2 週間ぶんだけ残す。
  s.frozen = [...new Set(s.frozen)].sort().filter((d) => todayN - dayToNumber(d) < 14);
  if (s.count > s.best) s.best = s.count;

  return { streak: s, info: describeStreak(s, today) };
}

/**
 * 確定済みのストリーク状態から、表示用の情報を作る。
 * `current` / `hadActivityToday` は従来の getStreakInfo() と同じ意味。
 *
 * @param {object} rawStreak
 * @param {string} today
 */
export function describeStreak(rawStreak, today) {
  const s = normalizeStreak(rawStreak);
  const todayN = dayToNumber(today);
  const tn = dayToNumber(s.through);
  const alive = s.count > 0 && tn != null && todayN != null && todayN - tn <= 1;
  const current = alive ? s.count : 0;
  const hadActivityToday = alive && tn >= todayN;
  const yesterday = todayN != null ? numberToDay(todayN - 1) : '';
  return {
    current,
    hadActivityToday,
    atRisk: current > 0 && !hadActivityToday,
    freezes: s.freezes,
    maxFreezes: MAX_STREAK_FREEZES,
    best: Math.max(s.best, current),
    frozenDays: alive ? s.frozen.slice() : [],
    protectedYesterday: alive && s.frozen.includes(yesterday),
    earnedFreezeToday: Boolean(today) && s.earnedDay === today,
    nextFreezeIn: s.freezes >= MAX_STREAK_FREEZES ? 0 : FREEZE_EARN_EVERY - (current % FREEZE_EARN_EVERY),
    lastActive: s.lastActive,
  };
}

/**
 * 直近 7 日（今日が最後）の帯。各日の状態:
 * `done` = 学習した / `frozen` = おやすみチケットで保護 / `missed` = 学習なし /
 * `today` = 今日（まだ学習していない）。
 *
 * @param {{ today: string, activeDays?: string[], frozenDays?: string[] }} input
 * @returns {Array<{ day: string, weekday: number, status: 'done'|'frozen'|'missed'|'today', isToday: boolean }>}
 */
export function buildWeekStrip({ today, activeDays = [], frozenDays = [] } = {}) {
  if (!isValidDay(today)) return [];
  const active = new Set(activeDays);
  const frozen = new Set(frozenDays);
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    const isToday = i === 0;
    let status = 'missed';
    if (active.has(day)) status = 'done';
    else if (frozen.has(day)) status = 'frozen';
    else if (isToday) status = 'today';
    out.push({ day, weekday: weekdayIndex(day), status, isToday });
  }
  return out;
}

// ─── 今日の 1 問の回答記録 ───────────────────────────────────

/**
 * @param {object} state
 * @param {string} today
 * @returns {{ answered: boolean, level: string, choice: number, correct: boolean, xp: number }}
 */
export function getQuestionRecord(state, today) {
  const { qotd } = cloneState(state);
  if (!qotd.day || qotd.day !== today || qotd.choice < 0) {
    return { answered: false, level: '', choice: -1, correct: false, xp: 0 };
  }
  return { answered: true, level: qotd.level, choice: qotd.choice, correct: qotd.correct, xp: qotd.xp };
}

/**
 * 今日の 1 問の回答を記録する。1 日 1 回だけ（2 回目以降は recorded: false で何も変えない）。
 * XP はここでは加算せず、戻り値の xp を呼び出し側が addXp する。
 *
 * @param {object} state
 * @param {{ today: string, level: string, choice: number, correct: boolean }} answer
 * @returns {{ state: object, recorded: boolean, xp: number }}
 */
export function recordQuestionAnswer(state, { today, level, choice, correct } = {}) {
  const next = cloneState(state);
  if (!isValidDay(today) || !Number.isInteger(choice) || choice < 0) {
    return { state: next, recorded: false, xp: 0 };
  }
  if (getQuestionRecord(next, today).answered) return { state: next, recorded: false, xp: 0 };
  const xp = correct ? DAILY_XP.questionCorrect : DAILY_XP.questionWrong;
  next.qotd = { day: today, level: String(level || ''), choice, correct: Boolean(correct), xp };
  return { state: next, recorded: true, xp };
}

// ─── 今日のルーティン ────────────────────────────────────────

/**
 * @param {object} state
 * @param {string} today
 * @returns {{ steps: Array<{ id: string, done: boolean }>, doneCount: number, total: number, complete: boolean, bonusClaimed: boolean }}
 */
export function getRitualStatus(state, today) {
  const { ritual } = cloneState(state);
  const isToday = Boolean(ritual.day) && ritual.day === today;
  const steps = RITUAL_STEPS.map((id) => ({ id, done: isToday && ritual[id] === true }));
  const doneCount = steps.filter((s) => s.done).length;
  return {
    steps,
    doneCount,
    total: steps.length,
    complete: doneCount === steps.length,
    bonusClaimed: isToday && ritual.bonus === true,
  };
}

/**
 * ルーティンのステップを完了にする。日付が変わっていれば前日の進捗は捨てる。
 * 3 つそろった瞬間の呼び出しだけ bonusDue: true を返し、同時に「ボーナス付与済み」を
 * 状態に立てる（＝この状態を保存してから XP を付与すれば、二重付与は起きない）。
 *
 * @param {object} state
 * @param {'question'|'practice'|'explore'} step
 * @param {string} today
 * @returns {{ state: object, changed: boolean, bonusDue: boolean }}
 */
export function markRitualStep(state, step, today) {
  const next = cloneState(state);
  if (!isValidDay(today) || !RITUAL_STEPS.includes(step)) {
    return { state: next, changed: false, bonusDue: false };
  }
  if (next.ritual.day !== today) {
    next.ritual = { day: today, question: false, practice: false, explore: false, bonus: false };
  }
  const changed = next.ritual[step] !== true;
  next.ritual[step] = true;

  const complete = RITUAL_STEPS.every((id) => next.ritual[id] === true);
  const bonusDue = complete && next.ritual.bonus !== true;
  if (bonusDue) next.ritual.bonus = true;
  return { state: next, changed, bonusDue };
}

// ─── 来訪 / おかえりなさい ───────────────────────────────────

/**
 * @param {{ lastSeenDay: string, today: string }} input
 * @returns {{ isComeback: boolean, daysAway: number }}
 */
export function detectComeback({ lastSeenDay, today } = {}) {
  const gap = dayDiff(lastSeenDay, today);
  if (gap == null || gap < COMEBACK_MIN_DAYS) return { isComeback: false, daysAway: Math.max(0, gap || 0) };
  return { isComeback: true, daysAway: gap };
}

/**
 * その日の最初の来訪を記録する。同じ日に何度呼んでも 2 回目以降は何も変えない。
 *
 * 「最後に活動した日」は、前回の来訪日と最後に学習した日（lastStudyDay）の新しいほう。
 * それが COMEBACK_MIN_DAYS 日以上前なら、今日 1 日だけ「おかえりなさい」状態にする。
 * この機能の導入前から使っていて来訪記録が無い人は、hasHistory（XP を持っている）かつ
 * 直近の学習日が分からない場合に「おかえりなさい」とする（daysAway = 0 = 日数不明）。
 *
 * @param {object} state
 * @param {string} today
 * @param {{ lastStudyDay?: string, hasHistory?: boolean }} [context]
 * @returns {{ state: object, firstVisitToday: boolean, firstVisitEver: boolean, comeback: { active: boolean, daysAway: number, bonusClaimed: boolean } }}
 */
export function registerVisit(state, today, { lastStudyDay = '', hasHistory = false } = {}) {
  const next = cloneState(state);
  const describe = () => ({
    active: Boolean(next.comeback.day) && next.comeback.day === today,
    daysAway: next.comeback.day === today ? next.comeback.daysAway : 0,
    bonusClaimed: next.comeback.day === today && next.comeback.bonus === true,
  });

  if (!isValidDay(today)) {
    return { state: next, firstVisitToday: false, firstVisitEver: false, comeback: describe() };
  }
  if (next.visit.lastDay === today) {
    return { state: next, firstVisitToday: false, firstVisitEver: false, comeback: describe() };
  }
  // 時計が巻き戻っている（最後の来訪が未来）場合は、来訪日を動かさない。
  const sinceLast = next.visit.lastDay ? dayDiff(next.visit.lastDay, today) : null;
  if (sinceLast != null && sinceLast < 0) {
    return { state: next, firstVisitToday: false, firstVisitEver: false, comeback: describe() };
  }

  const firstVisitEver = !next.visit.lastDay && !hasHistory;
  const candidates = [next.visit.lastDay, dayOrEmpty(lastStudyDay)]
    .filter((d) => d && dayDiff(d, today) >= 0)
    .sort();
  const lastSeenDay = candidates.length ? candidates[candidates.length - 1] : '';

  if (lastSeenDay) {
    const { isComeback, daysAway } = detectComeback({ lastSeenDay, today });
    next.comeback = isComeback ? { day: today, daysAway, bonus: false } : { day: '', daysAway: 0, bonus: false };
  } else if (hasHistory) {
    next.comeback = { day: today, daysAway: 0, bonus: false };
  } else {
    next.comeback = { day: '', daysAway: 0, bonus: false };
  }

  next.visit.prevDay = next.visit.lastDay;
  next.visit.lastDay = today;
  next.visit.count += 1;
  if (!next.visit.firstDay) next.visit.firstDay = today;

  // その ISO 週に最初に来た日を覚える（週次ふりかえりは、その日だけ表示する）。
  const weekKey = isoWeekKey(today);
  if (next.recap.week !== weekKey) {
    next.recap.week = weekKey;
    next.recap.day = today;
  }

  return { state: next, firstVisitToday: true, firstVisitEver, comeback: describe() };
}

/**
 * おかえりなさいボーナスを受け取る（その日 1 回だけ）。
 * @param {object} state
 * @param {string} today
 * @returns {{ state: object, claimed: boolean, xp: number }}
 */
export function claimComebackBonus(state, today) {
  const next = cloneState(state);
  if (!next.comeback.day || next.comeback.day !== today || next.comeback.bonus) {
    return { state: next, claimed: false, xp: 0 };
  }
  next.comeback.bonus = true;
  return { state: next, claimed: true, xp: DAILY_XP.comeback };
}

// ─── 週次ふりかえり ──────────────────────────────────────────

/**
 * 月曜始まりの 1 週間を集計する。分かっている数字だけを返す（推測で水増ししない）。
 *
 * @param {{ weekStart: string, log?: object, answers?: Array<{ day: string, isCorrect: boolean }> }} input
 *   answers = クイズ履歴（回答日のローカル暦日と正誤）。
 * @returns {{ weekStart: string, weekEnd: string, weekKey: string, xp: number, activeDays: number, questions: number, correct: number, accuracy: ?number, hasData: boolean, days: Array<{ date: string, xp: number, answered: number, correct: number }> }}
 *   days = 月曜 → 日曜の 7 日分。合計は xp / questions / correct と一致する（シェアカードがそのまま使う）。
 */
export function summarizeWeek({ weekStart, log, answers } = {}) {
  const start = isoWeekStart(weekStart);
  const empty = { weekStart: start, weekEnd: start ? addDays(start, 6) : '', weekKey: isoWeekKey(start), xp: 0, activeDays: 0, questions: 0, correct: 0, accuracy: null, hasData: false, days: [] };
  if (!start) return empty;

  const safeLog = isPlainObject(log) ? log : {};
  const days = new Set();
  for (let i = 0; i < 7; i += 1) days.add(addDays(start, i));

  let xp = 0;
  const studied = new Set();
  const perDay = new Map([...days].map((day) => [day, { date: day, xp: 0, answered: 0, correct: 0 }]));
  for (const day of days) {
    const entry = safeLog[day];
    if (!isPlainObject(entry)) continue;
    const dayXp = Math.max(0, toInt(entry.xp));
    xp += dayXp;
    perDay.get(day).xp = dayXp;
    if (dayXp - Math.max(0, toInt(entry.bonus)) > 0) studied.add(day);
  }

  let questions = 0;
  let correct = 0;
  for (const a of Array.isArray(answers) ? answers : []) {
    if (!a || !days.has(a.day)) continue;
    questions += 1;
    if (a.isCorrect) correct += 1;
    studied.add(a.day);
    const row = perDay.get(a.day);
    row.answered += 1;
    if (a.isCorrect) row.correct += 1;
  }

  return {
    ...empty,
    xp,
    activeDays: studied.size,
    questions,
    correct,
    accuracy: questions > 0 ? correct / questions : null,
    hasData: xp > 0 || questions > 0,
    days: [...perDay.values()],
  };
}

/**
 * 「先週のふりかえり」を出すかどうか。
 * その ISO 週に最初に来た日（registerVisit が記録する）のあいだだけ、先週に何かしらの記録が
 * あり、まだ閉じていなければ出す。翌日以降は出さない（毎日 上に居座らせないため）。
 *
 * 先週ぶんの日別ログがそろっていない場合（この機能を先週の途中から使い始めた場合）は、
 * 実際より少ない数字を「先週の記録」として見せてしまうので出さない。日別ログは、初めて
 * 来た日（visit.firstDay）の 6 日前までは XP リングから補えるので、そこを境に判定する。
 *
 * @param {object} state
 * @param {{ today: string, answers?: Array<{ day: string, isCorrect: boolean }> }} input
 * @returns {{ show: boolean, weekKey: string, summary: ReturnType<typeof summarizeWeek> }}
 */
export function getWeeklyRecap(state, { today, answers } = {}) {
  const s = cloneState(state);
  const weekKey = isoWeekKey(today);
  const lastWeekStart = addDays(isoWeekStart(today), -7);
  const summary = summarizeWeek({ weekStart: lastWeekStart, log: s.log, answers });
  const firstDayOfWeekVisit = Boolean(weekKey) && s.recap.week === weekKey && s.recap.day === today;
  const trackedFrom = s.visit.firstDay ? addDays(s.visit.firstDay, -6) : '';
  const sinceTracked = trackedFrom ? dayDiff(trackedFrom, lastWeekStart) : null;
  const logComplete = sinceTracked != null && sinceTracked >= 0;
  const show = firstDayOfWeekVisit && logComplete && summary.hasData && s.recap.dismissedWeek !== weekKey;
  return { show, weekKey, summary };
}

/**
 * 週次ふりかえりを閉じる（その週のあいだは再表示しない）。
 * @param {object} state
 * @param {string} today
 * @returns {object}
 */
export function dismissWeeklyRecap(state, today) {
  const next = cloneState(state);
  const weekKey = isoWeekKey(today);
  if (weekKey) next.recap.dismissedWeek = weekKey;
  return next;
}

// ─── マスコットの気分 ────────────────────────────────────────

/**
 * 状況からマスコットの気分（`assets/mascot/mascot-<mood>.svg`）を選ぶ。
 * - ルーティン完了 → cheer
 * - いま正解した → happy / いま不正解だった → oops（いっしょに「しまった」の顔をする。この画面で答えた直後だけ）
 * - 連続学習が途切れそうな夕方〜夜 → sleepy
 * - その日の最初の来訪（まだ何もしていない） → wave
 * - 今日なにか 1 つでも済ませている → happy
 * - それ以外 → idle
 *
 * @param {{ ritualComplete?: boolean, lastAnswer?: 'correct'|'wrong'|null, streakAtRisk?: boolean, dayPart?: string, firstVisitToday?: boolean, doneCount?: number }} ctx
 * @returns {'idle'|'happy'|'cheer'|'oops'|'sleepy'|'wave'}
 */
export function pickMascotMood(ctx = {}) {
  if (ctx.ritualComplete) return 'cheer';
  if (ctx.lastAnswer === 'correct') return 'happy';
  if (ctx.lastAnswer === 'wrong') return 'oops';
  if (ctx.streakAtRisk && (ctx.dayPart === 'evening' || ctx.dayPart === 'night')) return 'sleepy';
  if (ctx.firstVisitToday) return 'wave';
  if (Number(ctx.doneCount || 0) > 0) return 'happy';
  return 'idle';
}

// ─── カレンダー用リマインダー（.ics / Google カレンダー） ─────
//
// プッシュ通知はサーバが必要（docs/action-required/streak-push-notifications.md）なので、
// 代わりに「毎日くり返す予定」をユーザー自身のカレンダーに入れてもらう。予定の通知は
// カレンダーアプリが出すため、このサイトを閉じていても届く。

/**
 * `H:MM` / `HH:MM` を `HH:MM` に正規化する。不正な値は 21:00。
 * @param {string} value
 * @returns {string}
 */
export function normalizeReminderTime(value) {
  const m = TIME_RE.exec(String(value || '').trim());
  if (!m) return DEFAULT_REMINDER_TIME;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return DEFAULT_REMINDER_TIME;
  return `${pad2(h)}:${pad2(min)}`;
}

/**
 * iCalendar（RFC 5545 §3.3.11）の TEXT 値として安全になるようエスケープする。
 * @param {string} text
 * @returns {string}
 */
export function escapeIcsText(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function utf8Length(ch) {
  const cp = ch.codePointAt(0);
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/**
 * 1 行を 75 オクテット以内に折り返す（RFC 5545 §3.1）。継続行は半角スペース 1 つで始める。
 * マルチバイト文字（日本語など）の途中では切らない。
 * @param {string} line
 * @returns {string} CRLF で連結した文字列（末尾の CRLF は付けない）
 */
export function foldIcsLine(line) {
  const chars = Array.from(String(line ?? ''));
  const parts = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of chars) {
    const len = utf8Length(ch);
    if (bytes + len > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
      limit = 74; // 継続行は先頭のスペース 1 オクテットぶん短くする
    }
    current += ch;
    bytes += len;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function compactDay(day) {
  return String(day).replace(/-/g, '');
}

function compactTime(time) {
  return `${normalizeReminderTime(time).replace(':', '')}00`;
}

function endOfReminder(startDay, time, durationMinutes) {
  const [h, m] = normalizeReminderTime(time).split(':').map(Number);
  const total = h * 60 + m + Math.max(1, toInt(durationMinutes, 15));
  const dayShift = Math.floor(total / 1440);
  const rest = total % 1440;
  return {
    day: dayShift > 0 ? addDays(startDay, dayShift) : startDay,
    time: `${pad2(Math.floor(rest / 60))}:${pad2(rest % 60)}`,
  };
}

function utcStamp(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(0);
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

/**
 * 毎日くり返すリマインダー予定の .ics（iCalendar）を作る。
 *
 * - DTSTART / DTEND は TZID も Z も付けない「フローティング時刻」（端末のローカル時刻として
 *   解釈される）。旅行などでタイムゾーンが変わっても「その土地の HH:MM」に鳴る。
 * - `RRULE:FREQ=DAILY` で毎日くり返す。
 * - VALARM（DISPLAY）で予定の時刻に通知する。
 * - UID は固定。時刻を変えて入れ直したときに、対応しているカレンダーでは予定が重複せず
 *   更新される（SEQUENCE は作成時刻から単調増加させる）。
 * - 行末は CRLF、75 オクテットで折り返し、TEXT 値はエスケープ済み。
 *
 * @param {{ title: string, description?: string, url?: string, time?: string, startDay: string, durationMinutes?: number, alarmMinutesBefore?: number, uid?: string, now: Date, language?: string }} input
 * @returns {string}
 */
export function buildDailyReminderIcs({
  title,
  description = '',
  url = '',
  time = DEFAULT_REMINDER_TIME,
  startDay,
  durationMinutes = 15,
  alarmMinutesBefore = 0,
  uid = 'daily-study-reminder@aws-study-navigator',
  now,
  language = 'ja',
} = {}) {
  const day = isValidDay(startDay) ? startDay : '1970-01-01';
  const end = endOfReminder(day, time, durationMinutes);
  const stamp = utcStamp(now);
  const stampMs = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getTime() : 0;
  const before = Math.max(0, toInt(alarmMinutesBefore));
  const details = [description, url].filter(Boolean).join('\n');
  const lang = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(language)) ? String(language).toUpperCase() : 'JA';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//AWS Study Navigator//Daily Study Reminder//${lang}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${stamp}`,
    `LAST-MODIFIED:${stamp}`,
    `SEQUENCE:${Math.max(0, Math.floor(stampMs / 60000))}`,
    `DTSTART:${compactDay(day)}T${compactTime(time)}`,
    `DTEND:${compactDay(end.day)}T${compactTime(end.time)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeIcsText(title)}`,
  ];
  if (details) lines.push(`DESCRIPTION:${escapeIcsText(details)}`);
  if (url) lines.push(`URL:${String(url).replace(/[\r\n]/g, '')}`);
  lines.push(
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(title)}`,
    `TRIGGER:${before > 0 ? `-PT${before}M` : 'PT0M'}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  );
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * Google カレンダーの「予定を作成」画面を、毎日くり返す予定として事前入力して開く URL。
 * dates はタイムゾーン無しのローカル時刻（＝ユーザーのカレンダーのタイムゾーンで解釈される）。
 *
 * @param {{ title: string, description?: string, url?: string, time?: string, startDay: string, durationMinutes?: number }} input
 * @returns {string}
 */
export function buildGoogleCalendarUrl({
  title,
  description = '',
  url = '',
  time = DEFAULT_REMINDER_TIME,
  startDay,
  durationMinutes = 15,
} = {}) {
  const day = isValidDay(startDay) ? startDay : '1970-01-01';
  const end = endOfReminder(day, time, durationMinutes);
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', String(title || ''));
  params.set('dates', `${compactDay(day)}T${compactTime(time)}/${compactDay(end.day)}T${compactTime(end.time)}`);
  params.set('recur', 'RRULE:FREQ=DAILY');
  const details = [description, url].filter(Boolean).join('\n');
  if (details) params.set('details', details);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
