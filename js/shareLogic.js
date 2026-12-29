/**
 * shareLogic.js — シェアカード機能のピュアなロジック。
 *
 * DOM / ネットワークには触れない（localStorage に触れるのは末尾の load / save だけで、
 * どちらも storage を引数で差し替えられる）。「現在時刻」は必ず引数 `now` で受け取るので、
 * ブラウザ無しで単体テストできる（tests/share-card.spec.mjs）。
 *
 * 担当範囲:
 *  - X の重み付き文字数（CJK は 2、URL は 23）と投稿テキスト / intent URL の組み立て
 *  - シェア回数・シェアボーナス（1 日 1 回 +10 XP）の状態遷移（`asn_share_v1`）
 *  - 「シェアしませんか？」の提案を出してよいかの判定（1 日 1 回まで / 閉じたら間隔を空ける）
 *  - 学習記録（XP の 7 日リング + クイズ履歴）からカード用の集計値を作る
 *  - 端末ごとの共有方法の選択（Web Share / クリップボード + intent / 保存 + intent）
 */

import { SITE_ORIGIN, buildCampaignUrl } from './analytics.js';

export const SHARE_STORAGE_KEY = 'asn_share_v1';
export const SHARE_BONUS_XP = 10;
export const X_POST_LIMIT = 280;
export const X_URL_WEIGHT = 23;
export const X_INTENT_BASE = 'https://x.com/intent/post';
export const SHARE_CAMPAIGN = 'share-card';
export const SHARE_CARD_TYPE_IDS = Object.freeze(['today', 'weekly', 'result', 'title', 'streak', 'passed']);

/** 提案（moment prompt）の優先度。大きいほど優先して 1 件だけ出す。 */
export const SHARE_MOMENT_PRIORITY = Object.freeze({ today: 1, result: 2, streak: 3, title: 4, passed: 5 });

/** 初回の模擬試験を「自己ベスト」として提案する下限（%）。2 回目以降は更新すれば対象。 */
export const FIRST_BEST_MIN_PCT = 70;
/** 自己ベストの対象にする最小問題数（数問だけの中断セッションを除外する）。 */
export const BEST_MIN_QUESTIONS = 20;
/** 提案を無視（操作なしで自動的に消える）した回数がこの値に達したら「閉じた」と同じ扱いにする。 */
export const PROMPT_IGNORE_LIMIT = 3;
/** 提案を閉じたあとに空ける日数の上限。 */
export const PROMPT_SNOOZE_MAX_DAYS = 30;
/** 連続学習の節目（日数）。この日数に到達した日に、連続学習カードのシェアを提案する。 */
export const SHARE_STREAK_MILESTONES = Object.freeze([3, 7, 14, 30, 50, 100]);

// ─── 日付ヘルパー（ローカル暦日） ─────────────────────────────

function toDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/** ローカル暦日の 'YYYY-MM-DD'。storage.js の getLocalDayString と同じ形式。 */
export function localDayKey(value = new Date()) {
  const d = toDate(value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** ローカル暦月の 'YYYY-MM'。 */
export function localMonthKey(value = new Date()) {
  return localDayKey(value).slice(0, 7);
}

/** `days` 日ずらしたローカル暦日（時刻は正午に固定して DST の影響を避ける）。 */
export function addLocalDays(value, days) {
  const d = toDate(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + Number(days || 0), 12, 0, 0);
}

function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

/** `fromKey` から `toKey` までの暦日数（同じ日は 0、翌日は 1）。解釈できなければ null。 */
export function dayKeyDiff(fromKey, toKey) {
  const from = parseDayKey(fromKey);
  const to = parseDayKey(toKey);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

// ─── テキスト整形 ────────────────────────────────────────────

/** 制御文字を除き、空白を 1 つにまとめる（改行は残さない）。 */
export function cleanInline(value) {
  if (value == null) return '';
  return String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 見かけの幅（全角 = 2、半角 = 1）で数えた長さ。 */
export function displayWidth(value) {
  let width = 0;
  for (const ch of String(value ?? '')) width += ch.codePointAt(0) > 0x2e7f ? 2 : 1;
  return width;
}

/** 見かけの幅が `maxWidth` を超える文字列を「…」付きで切り詰める（絵文字などの途中では切らない）。 */
export function clampText(value, maxWidth) {
  const text = cleanInline(value);
  const limit = Math.max(1, Math.floor(Number(maxWidth) || 0));
  if (displayWidth(text) <= limit) return text;
  let out = '';
  let width = 0;
  for (const ch of splitGraphemes(text)) {
    const w = displayWidth(ch);
    if (width + w > limit - 1) break;
    out += ch;
    width += w;
  }
  return `${out.trimEnd()}…`;
}

/** 書記素（見た目の 1 文字）単位に分割する。Intl.Segmenter が無ければコードポイント単位。 */
export function splitGraphemes(value) {
  const text = String(value ?? '');
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      return Array.from(seg.segment(text), (s) => s.segment);
    } catch {
      // fall through
    }
  }
  return Array.from(text);
}

// ─── X の重み付き文字数 ──────────────────────────────────────
//
// twitter-text (v3) の設定に合わせる: 下の範囲のコードポイントは 1、それ以外（かな・漢字・
// 全角記号など）は 2。URL は長さに関係なく 23。絵文字は 1 つ（ZWJ 連結を含む）で 2。
// 上限は 280。スキーム無しの URL（example.com）は検出しないので、目安として使う。

const LIGHT_RANGES = [[0x0000, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];
const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;
const URL_TAIL_PATTERN = /[^A-Za-z0-9=_#/&+-]+$/;
const EMOJI_PATTERN = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

function codePointWeight(cp) {
  for (const [lo, hi] of LIGHT_RANGES) {
    if (cp >= lo && cp <= hi) return 1;
  }
  return 2;
}

function plainWeightedLength(text) {
  let total = 0;
  for (const cluster of splitGraphemes(text)) {
    if (EMOJI_PATTERN.test(cluster)) {
      total += 2;
      continue;
    }
    for (const ch of cluster) total += codePointWeight(ch.codePointAt(0));
  }
  return total;
}

/**
 * X の投稿欄と同じ数え方での文字数（上限 280）。
 * @param {string} value
 * @returns {number}
 */
export function weightedLength(value) {
  const text = String(value ?? '').normalize('NFC');
  let total = 0;
  let cursor = 0;
  URL_PATTERN.lastIndex = 0;
  let match;
  while ((match = URL_PATTERN.exec(text))) {
    const url = match[0].replace(URL_TAIL_PATTERN, '');
    if (url.length <= 'https://'.length) continue;
    total += plainWeightedLength(text.slice(cursor, match.index));
    total += X_URL_WEIGHT;
    cursor = match.index + url.length;
    URL_PATTERN.lastIndex = cursor;
  }
  total += plainWeightedLength(text.slice(cursor));
  return total;
}

/** 残り文字数（負なら超過）。 */
export function remainingPostLength(value) {
  return X_POST_LIMIT - weightedLength(value);
}

// ─── URL ────────────────────────────────────────────────────

/** 投稿に載せるサイト URL（計測用の UTM 付き）。組み立てに失敗したら素のトップ URL。 */
export function buildShareUrl(type) {
  const content = SHARE_CARD_TYPE_IDS.includes(type) ? type : 'card';
  try {
    return buildCampaignUrl('/', { channel: 'x', campaign: SHARE_CAMPAIGN, content });
  } catch {
    return `${SITE_ORIGIN}/`;
  }
}

/** カードのフッターに描く、スキーム無しの短い表記。 */
export function getSiteDisplayUrl() {
  return SITE_ORIGIN.replace(/^https?:\/\//, '');
}

/** X の投稿画面（web intent）の URL。URL とハッシュタグは text に含める。 */
export function buildIntentUrl(text) {
  const params = new URLSearchParams();
  params.set('text', String(text ?? '').slice(0, 1000));
  return `${X_INTENT_BASE}?${params.toString()}`;
}

// ─── 投稿テキスト ────────────────────────────────────────────

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function pct(correct, total) {
  const tot = num(total);
  if (tot <= 0) return 0;
  return Math.round((Math.max(0, num(correct)) / tot) * 100);
}

function formatInt(value, locale) {
  const n = Math.max(0, Math.round(num(value)));
  try {
    return new Intl.NumberFormat(locale === 'ja' ? 'ja-JP' : 'en-US').format(n);
  } catch {
    return String(n);
  }
}

/**
 * カード種別ごとの投稿テキスト（本文 → ハッシュタグ → URL の順）を組み立てる。
 * 既定文は必ず X の上限（280）に収まるよう短く保つ。ユーザーはダイアログで自由に編集できる。
 *
 * @param {string} type
 * @param {object} data - buildShareCardModel と同じ入力。
 * @param {{ locale?: string, t: (key: string, params?: object) => string, url?: string }} options
 * @returns {string}
 */
export function buildSharePostText(type, data = {}, { locale = 'ja', t = (key) => key, url } = {}) {
  const code = clampText(data.examCode, 16);
  const lines = [];
  const fmt = (v) => formatInt(v, locale);

  if (type === 'weekly') {
    const days = Array.isArray(data.days) ? data.days : [];
    const xp = days.reduce((acc, d) => acc + Math.max(0, num(d?.xp)), 0);
    const answered = days.reduce((acc, d) => acc + Math.max(0, num(d?.answered)), 0);
    const correct = days.reduce((acc, d) => acc + Math.max(0, num(d?.correct)), 0);
    const active = days.filter((d) => num(d?.xp) > 0 || num(d?.answered) > 0).length;
    lines.push(t('share.post.weeklyHead', { code }));
    lines.push(t('share.post.lineXp', { xp: fmt(xp) }));
    if (answered > 0) lines.push(t('share.post.lineAnswered', { answered: fmt(answered), accuracy: pct(correct, answered) }));
    lines.push(t('share.post.lineActiveDays', { days: active }));
  } else if (type === 'result' && data.kind === 'dojo') {
    // アーキテクチャ道場の結果（js/dojoUi.js）。星は 1〜3。
    const stars = Math.max(1, Math.min(3, Math.round(num(data.stars)) || 1));
    lines.push(t('share.post.dojo', {
      scenario: clampText(data.scenarioTitle, 60),
      stars: '★'.repeat(stars) + '☆'.repeat(3 - stars),
    }));
  } else if (type === 'result') {
    const total = Math.max(0, Math.round(num(data.total)));
    const correct = Math.min(total, Math.max(0, Math.round(num(data.correct))));
    const params = {
      code,
      mode: clampText(data.modeLabel, 40) || resultModeLabelForPost(data.mode, t),
      accuracy: pct(correct, total),
      correct: fmt(correct),
      total: fmt(total),
    };
    lines.push(code ? t('share.post.result', params) : t('share.post.resultNoCode', params));
  } else if (type === 'title') {
    const params = { title: clampText(data.titleLabel, 48), xp: fmt(data.totalXp) };
    lines.push(data.fresh ? t('share.post.titleFresh', params) : t('share.post.titleCurrent', params));
  } else if (type === 'streak') {
    const params = { days: fmt(data.days) };
    lines.push(data.fresh ? t('share.post.streakFresh', params) : t('share.post.streakOngoing', params));
  } else if (type === 'passed') {
    const exam = clampText(data.examTitle, 90);
    lines.push(exam ? t('share.post.passed', { code, exam }) : t('share.post.passedCodeOnly', { code }));
  } else {
    const xp = Math.max(0, num(data.xpToday));
    const answered = Math.max(0, num(data.answeredToday));
    const streak = Math.max(0, Math.round(num(data.streakDays)));
    if (xp <= 0 && answered <= 0) {
      lines.push(t('share.post.todayStart', { code }));
    } else {
      lines.push(t('share.post.todayHead', { code }));
      lines.push(t('share.post.lineXp', { xp: fmt(xp) }));
      if (answered > 0) {
        lines.push(t('share.post.lineAnswered', { answered: fmt(answered), accuracy: pct(data.correctToday, answered) }));
      }
    }
    if (streak >= 2) lines.push(t('share.post.lineStreak', { streak: fmt(streak) }));
  }

  const body = lines.map((line) => String(line || '').replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  const tail = [t('tweet.hashtag'), url === undefined ? buildShareUrl(type) : url].filter(Boolean);
  return [...body, ...tail].join('\n');
}

function resultModeLabelForPost(mode, t) {
  if (mode === 'mock') return t('share.mode.mock');
  if (mode === 'daily') return t('share.mode.daily');
  if (mode === 'quick5') return t('share.mode.quick5');
  if (mode === 'speed') return t('share.mode.speed');
  return t('share.mode.quiz');
}

// ─── 学習記録の集計 ──────────────────────────────────────────

/**
 * storage.js の 7 日リング（`xp.week`）を、古い日 → 今日の順の配列に展開する。
 * リングは `baseDay` 時点のもので、今日までに日付が進んでいればその分ずらし、
 * 7 日以上前のものは捨てる（storage.js の ensureWeekRing と同じ結果になる。書き戻しはしない）。
 *
 * @param {{ baseDay?: string, baseIndex?: number, buckets?: number[] } | null} week
 * @param {string} todayKey - 'YYYY-MM-DD'
 * @returns {number[]} 長さ 7。[6] が今日、[0] が 6 日前。
 */
export function weekRingToSeries(week, todayKey) {
  const out = [0, 0, 0, 0, 0, 0, 0];
  if (!week || typeof week !== 'object' || !Array.isArray(week.buckets) || week.buckets.length !== 7) return out;
  const baseIndex = (((Math.trunc(num(week.baseIndex)) % 7) + 7) % 7);
  const baseDay = typeof week.baseDay === 'string' ? week.baseDay : todayKey;
  const delta = dayKeyDiff(baseDay, todayKey);
  const shift = delta == null ? 0 : Math.max(0, delta);
  if (shift >= 7) return out;
  for (let offset = 0; offset < 7; offset += 1) {
    const daysAgo = offset + shift;
    if (daysAgo >= 7) break;
    const idx = (baseIndex - offset + 70) % 7;
    out[6 - daysAgo] = Math.max(0, num(week.buckets[idx]));
  }
  return out;
}

/**
 * カードに載せる集計値を、保存済みの学習記録から作る。
 *
 * @param {{ studyState?: object, quizHistory?: Array<{ answeredAt?: string, isCorrect?: boolean }>, now?: Date }} input
 * @returns {{
 *   todayKey: string,
 *   days: Array<{ date: string, xp: number, answered: number, correct: number }>,
 *   today: { date: string, xp: number, answered: number, correct: number },
 *   week: { xp: number, answered: number, correct: number, activeDays: number, bestIndex: number },
 * }}
 */
export function computeShareStats({ studyState, quizHistory, now = new Date() } = {}) {
  const today = toDate(now);
  const todayKey = localDayKey(today);
  const xpSeries = weekRingToSeries(studyState?.xp?.week, todayKey);

  const days = [];
  const byKey = new Map();
  for (let i = 0; i < 7; i += 1) {
    const date = localDayKey(addLocalDays(today, i - 6));
    const entry = { date, xp: xpSeries[i], answered: 0, correct: 0 };
    days.push(entry);
    byKey.set(date, entry);
  }

  for (const h of Array.isArray(quizHistory) ? quizHistory : []) {
    const at = h?.answeredAt ? new Date(h.answeredAt) : null;
    if (!at || Number.isNaN(at.getTime())) continue;
    const entry = byKey.get(localDayKey(at));
    if (!entry) continue;
    entry.answered += 1;
    if (h.isCorrect) entry.correct += 1;
  }

  const week = { xp: 0, answered: 0, correct: 0, activeDays: 0, bestIndex: -1 };
  days.forEach((d, i) => {
    week.xp += d.xp;
    week.answered += d.answered;
    week.correct += d.correct;
    if (d.xp > 0 || d.answered > 0) week.activeDays += 1;
    if (d.xp > 0 && (week.bestIndex === -1 || d.xp > days[week.bestIndex].xp)) week.bestIndex = i;
  });

  return { todayKey, days, today: days[6], week };
}

// ─── カードの入力データ ──────────────────────────────────────

/** 分野別の内訳をカードに載せる最小の問題数（数問のクイズでは内訳に意味が無い）。 */
export const RESULT_DOMAIN_MIN_QUESTIONS = 10;

/**
 * クイズのセッション（js/quiz.js の createQuizSession の形）から `result` カードの入力を作る。
 * 合格ラインの目安（passPct）は、渡されたときだけ載せる（試験設定に値が無ければ出さない）。
 *
 * @param {{ session?: object, exam?: { code?: string, domains?: Array<{ id: unknown, title?: string, jpTitle?: string }> }, locale?: string, passPct?: number }} input
 * @returns {object} buildShareCardModel('result', …) / buildSharePostText('result', …) の data
 */
export function buildResultShareData({ session, exam, locale = 'ja', passPct } = {}) {
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const answers = Array.isArray(session?.answers) ? session.answers : [];
  const total = answers.length;
  let correct = 0;
  const byDomain = new Map();

  answers.forEach((answer, i) => {
    const q = questions[i];
    const ok = Boolean(q) && answer === q.correctIndex;
    if (ok) correct += 1;
    const id = q?.domainId;
    if (id === undefined || id === null || id === '') return;
    const key = String(id);
    const entry = byDomain.get(key) || { correct: 0, total: 0 };
    entry.total += 1;
    if (ok) entry.correct += 1;
    byDomain.set(key, entry);
  });

  const domains = [];
  for (const d of Array.isArray(exam?.domains) ? exam.domains : []) {
    const entry = byDomain.get(String(d?.id));
    if (!entry) continue;
    const label = locale === 'ja' ? (d.jpTitle || d.title) : (d.title || d.jpTitle);
    if (label) domains.push({ label: String(label), correct: entry.correct, total: entry.total });
  }

  const started = num(session?.startedAt);
  const finished = num(session?.finishedAt);
  const pass = num(passPct);
  const data = {
    examCode: String(exam?.code || ''),
    mode: session?._isDailyChallenge ? 'daily' : String(session?.mode || 'single'),
    correct,
    total,
    domains: total >= RESULT_DOMAIN_MIN_QUESTIONS && domains.length >= 2 ? domains : [],
    maxCombo: Math.max(0, Math.round(num(session?.maxCombo))),
    xpEarned: Math.max(0, Math.round(num(session?.totalXpEarned))),
    elapsedSec: started > 0 && finished > started ? Math.round((finished - started) / 1000) : 0,
  };
  if (pass > 0 && pass <= 100) data.passPct = pass;
  return data;
}

/**
 * 保存済みの学習記録から、結果以外のカード（today / weekly / title / streak / passed）の入力を作る。
 * 表示用の文字列（称号名など）は呼び出し側が現在の言語で渡す。
 *
 * @param {{
 *   name?: string,
 *   exam?: { code?: string, title?: string },
 *   xpSummary?: { totalXp?: number, remainingXp?: number, progress01?: number },
 *   streak?: { current?: number },
 *   stats?: ReturnType<typeof computeShareStats>,
 *   titleLabel?: string,
 *   nextTitleLabel?: string,
 *   examTotals?: { answered?: number, correct?: number },
 * }} input
 */
export function buildShareDataSet({
  name = '', exam = null, xpSummary = null, streak = null, stats = null,
  titleLabel = '', nextTitleLabel = '', examTotals = null,
} = {}) {
  const base = { name: String(name || ''), examCode: String(exam?.code || '') };
  const totalXp = Math.max(0, num(xpSummary?.totalXp));
  const streakDays = Math.max(0, Math.round(num(streak?.current)));
  const days = Array.isArray(stats?.days) ? stats.days : [];
  const today = stats?.today || { xp: 0, answered: 0, correct: 0 };
  return {
    today: {
      ...base,
      xpToday: num(today.xp),
      answeredToday: num(today.answered),
      correctToday: num(today.correct),
      streakDays,
      titleLabel,
      totalXp,
    },
    weekly: { ...base, days },
    title: {
      ...base,
      titleLabel,
      totalXp,
      fresh: false,
      nextTitleLabel,
      remainingXp: Math.max(0, num(xpSummary?.remainingXp)),
      progress01: Math.max(0, Math.min(1, num(xpSummary?.progress01))),
    },
    streak: {
      ...base,
      days: streakDays,
      fresh: false,
      ...(days.length === 7 ? { activeDays: days.map((d) => num(d?.xp) > 0 || num(d?.answered) > 0) } : {}),
    },
    passed: {
      ...base,
      examTitle: String(exam?.title || ''),
      totalXp,
      answered: Math.max(0, num(examTotals?.answered)),
      correct: Math.max(0, num(examTotals?.correct)),
    },
  };
}

/**
 * ダイアログに並べるカード種別（タブ）を決める。
 * today / weekly / title は常に出す。result は結果データがあるとき、streak は 2 日以上続いているとき、
 * passed は合格を記録済みのときだけ。明示的に要求された種別は必ず含める。
 *
 * @param {{ requested?: string, hasResult?: boolean, streakDays?: number, passed?: boolean }} input
 * @returns {string[]} SHARE_CARD_TYPE_IDS の順
 */
export function listShareCardTypes({ requested = '', hasResult = false, streakDays = 0, passed = false } = {}) {
  const on = new Set(['today', 'weekly', 'title']);
  if (hasResult) on.add('result');
  if (num(streakDays) >= 2) on.add('streak');
  if (passed) on.add('passed');
  if (SHARE_CARD_TYPE_IDS.includes(requested) && (requested !== 'result' || hasResult)) on.add(requested);
  return SHARE_CARD_TYPE_IDS.filter((id) => on.has(id));
}

/**
 * 最初に開くタブ。要求された種別が基本だが、「今日」を要求されて今日の記録がまだ無いときは、
 * 0 だらけのカードを避けて 7 日間 → 称号 の順に切り替える（「今日」タブ自体は残る）。
 */
export function pickInitialCardType({ requested = 'today', types = [], stats = null } = {}) {
  const list = Array.isArray(types) && types.length ? types : ['today'];
  const want = list.includes(requested) ? requested : list[0];
  if (want !== 'today') return want;
  const today = stats?.today;
  if (today && (num(today.xp) > 0 || num(today.answered) > 0)) return 'today';
  if (stats?.week && num(stats.week.activeDays) > 0 && list.includes('weekly')) return 'weekly';
  if (stats && list.includes('title')) return 'title';
  return 'today';
}

// ─── 共有方法の選択 ──────────────────────────────────────────

/**
 * 「X で投稿する」を押したときの経路を決める。
 *  - `web_share`        : スマホ・タブレット。共有シートに画像ファイルを渡す（X アプリが受け取る）。
 *  - `clipboard_intent` : PC。画像をクリップボードに入れて投稿画面を開き、貼り付けてもらう。
 *  - `download_intent`  : 画像のコピーができない環境。画像を保存して投稿画面を開く。
 *
 * PC でも `navigator.canShare({ files })` が true になる（Windows / macOS の共有シート）が、
 * そこに X は並ばないことが多いので、PC では使わない（別ボタン「ほかのアプリで共有」で提供）。
 *
 * @param {{ canShareFiles?: boolean, isMobile?: boolean, canCopyImage?: boolean }} env
 * @returns {'web_share' | 'clipboard_intent' | 'download_intent'}
 */
export function pickShareMethod({ canShareFiles = false, isMobile = false, canCopyImage = false } = {}) {
  if (canShareFiles && isMobile) return 'web_share';
  if (canCopyImage) return 'clipboard_intent';
  return 'download_intent';
}

/** UA などから「スマホ・タブレットらしい」かを判定する（iPadOS は Macintosh を名乗るのでタッチ点数も見る）。 */
export function detectMobile({ userAgent = '', platform = '', maxTouchPoints = 0, uaDataMobile } = {}) {
  if (typeof uaDataMobile === 'boolean' && uaDataMobile) return true;
  const ua = String(userAgent || '');
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return /Mac/i.test(String(platform || ua)) && Number(maxTouchPoints || 0) > 1;
}

// ─── シェア状態（asn_share_v1） ───────────────────────────────

/**
 * @typedef {Object} ShareState
 * @property {1} v
 * @property {number} total                     これまでのシェア回数
 * @property {Record<string, number>} byType    カード種別ごとの回数
 * @property {Record<string, number>} byMonth   'YYYY-MM' ごとの回数（直近 6 か月分だけ保持）
 * @property {string} lastShareDay              最後にシェアした日
 * @property {number} shareStreak               連続してシェアした日数
 * @property {string} lastBonusDay              最後にシェアボーナスを受け取った日
 * @property {number} bonusCount                シェアボーナスを受け取った回数
 * @property {{ lastShownDay: string, snoozeUntilDay: string, dismissStreak: number, ignoreStreak: number }} prompt
 * @property {Record<string, number>} bestMockPct  試験ごとの模擬試験の自己ベスト（%）
 * @property {{ days: number, day: string }} streakMoment  最後に提案した連続学習の節目と、その日
 */

/** @returns {ShareState} */
export function defaultShareState() {
  return {
    v: 1,
    total: 0,
    byType: {},
    byMonth: {},
    lastShareDay: '',
    shareStreak: 0,
    lastBonusDay: '',
    bonusCount: 0,
    prompt: { lastShownDay: '', snoozeUntilDay: '', dismissStreak: 0, ignoreStreak: 0 },
    bestMockPct: {},
    streakMoment: { days: 0, day: '' },
  };
}

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_PATTERN = /^\d{4}-\d{2}$/;

function dayKeyOrEmpty(value) {
  return typeof value === 'string' && DAY_KEY_PATTERN.test(value) ? value : '';
}

function countOf(value) {
  const n = Math.floor(num(value));
  return n > 0 ? n : 0;
}

function countMap(raw, keyTest) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const n = countOf(value);
    if (n > 0 && keyTest(key)) out[key] = n;
  }
  return out;
}

/** 壊れた値や古い形を、安全な既定値に寄せる（入力は変更しない）。 */
export function normalizeShareState(raw) {
  const out = defaultShareState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  out.total = countOf(raw.total);
  out.byType = countMap(raw.byType, (key) => SHARE_CARD_TYPE_IDS.includes(key));
  out.byMonth = countMap(raw.byMonth, (key) => MONTH_KEY_PATTERN.test(key));
  out.lastShareDay = dayKeyOrEmpty(raw.lastShareDay);
  out.shareStreak = countOf(raw.shareStreak);
  out.lastBonusDay = dayKeyOrEmpty(raw.lastBonusDay);
  out.bonusCount = countOf(raw.bonusCount);
  const prompt = raw.prompt && typeof raw.prompt === 'object' ? raw.prompt : {};
  out.prompt = {
    lastShownDay: dayKeyOrEmpty(prompt.lastShownDay),
    snoozeUntilDay: dayKeyOrEmpty(prompt.snoozeUntilDay),
    dismissStreak: countOf(prompt.dismissStreak),
    ignoreStreak: countOf(prompt.ignoreStreak),
  };
  if (raw.bestMockPct && typeof raw.bestMockPct === 'object' && !Array.isArray(raw.bestMockPct)) {
    for (const [examId, value] of Object.entries(raw.bestMockPct)) {
      const n = Math.round(num(value));
      if (/^[a-z0-9-]{1,24}$/.test(examId) && n >= 0 && n <= 100) out.bestMockPct[examId] = n;
    }
  }
  const streakMoment = raw.streakMoment && typeof raw.streakMoment === 'object' ? raw.streakMoment : {};
  out.streakMoment = { days: countOf(streakMoment.days), day: dayKeyOrEmpty(streakMoment.day) };
  if (!out.streakMoment.day) out.streakMoment.days = 0;
  return out;
}

/**
 * シェア（投稿・共有・画像の保存 / コピー）を 1 回記録する。
 * @param {ShareState} state
 * @param {{ type?: string, now?: Date }} info
 * @returns {ShareState}
 */
export function recordShare(state, { type, now = new Date() } = {}) {
  const next = normalizeShareState(state);
  const today = localDayKey(now);
  const month = today.slice(0, 7);

  next.total += 1;
  if (SHARE_CARD_TYPE_IDS.includes(type)) next.byType[type] = (next.byType[type] || 0) + 1;
  next.byMonth[month] = (next.byMonth[month] || 0) + 1;
  // 直近 6 か月分だけ残す。
  const months = Object.keys(next.byMonth).sort();
  for (const key of months.slice(0, Math.max(0, months.length - 6))) delete next.byMonth[key];

  if (next.lastShareDay !== today) {
    const gap = next.lastShareDay ? dayKeyDiff(next.lastShareDay, today) : null;
    next.shareStreak = gap === 1 ? next.shareStreak + 1 : 1;
    next.lastShareDay = today;
  } else if (next.shareStreak < 1) {
    next.shareStreak = 1;
  }
  return next;
}

/** 今日のシェアボーナスをまだ受け取っていないか。 */
export function isShareBonusAvailable(state, now = new Date()) {
  return normalizeShareState(state).lastBonusDay !== localDayKey(now);
}

/**
 * シェアボーナス（1 日 1 回）を受け取る。XP の付与そのものは呼び出し側が addXp で行う。
 * @returns {{ state: ShareState, awarded: boolean, amount: number }}
 */
export function claimShareBonus(state, now = new Date()) {
  const next = normalizeShareState(state);
  const today = localDayKey(now);
  if (next.lastBonusDay === today) return { state: next, awarded: false, amount: 0 };
  next.lastBonusDay = today;
  next.bonusCount += 1;
  return { state: next, awarded: true, amount: SHARE_BONUS_XP };
}

/** ダイアログに控えめに出す数字（今月の回数など）。 */
export function getShareSummary(state, now = new Date()) {
  const s = normalizeShareState(state);
  const today = localDayKey(now);
  const gap = s.lastShareDay ? dayKeyDiff(s.lastShareDay, today) : null;
  return {
    total: s.total,
    monthCount: s.byMonth[today.slice(0, 7)] || 0,
    // 昨日か今日にシェアしていれば連続は続いている。
    shareStreak: gap === 0 || gap === 1 ? s.shareStreak : 0,
    bonusAvailable: s.lastBonusDay !== today,
  };
}

// ─── 提案（moment prompt）の出し分け ──────────────────────────

/**
 * こちらから出す「シェアしませんか？」を今出してよいか。
 *  - クイズ中・ほかのダイアログ表示中（busy）は出さない
 *  - 1 日 1 回まで
 *  - 閉じられたら、回数に応じて 2 → 4 → 8 → 16 → 30 日空ける
 * @returns {{ show: boolean, reason: 'ok' | 'busy' | 'daily_limit' | 'snoozed' }}
 */
export function evaluateSharePrompt(state, { now = new Date(), busy = false } = {}) {
  if (busy) return { show: false, reason: 'busy' };
  const s = normalizeShareState(state);
  const today = localDayKey(now);
  if (s.prompt.lastShownDay === today) return { show: false, reason: 'daily_limit' };
  if (s.prompt.snoozeUntilDay && today < s.prompt.snoozeUntilDay) return { show: false, reason: 'snoozed' };
  return { show: true, reason: 'ok' };
}

export function markPromptShown(state, now = new Date()) {
  const next = normalizeShareState(state);
  next.prompt.lastShownDay = localDayKey(now);
  return next;
}

function snooze(next, now) {
  next.prompt.dismissStreak += 1;
  next.prompt.ignoreStreak = 0;
  const days = Math.min(PROMPT_SNOOZE_MAX_DAYS, 2 ** Math.min(next.prompt.dismissStreak, 10));
  next.prompt.snoozeUntilDay = localDayKey(addLocalDays(now, days));
  return next;
}

/** × で閉じた。次の提案までの間隔を広げる。 */
export function markPromptDismissed(state, now = new Date()) {
  return snooze(normalizeShareState(state), now);
}

/** 操作されないまま自動的に消えた。続けて 3 回なら「閉じた」と同じ扱いにする。 */
export function markPromptIgnored(state, now = new Date()) {
  const next = normalizeShareState(state);
  next.prompt.ignoreStreak += 1;
  return next.prompt.ignoreStreak >= PROMPT_IGNORE_LIMIT ? snooze(next, now) : next;
}

/** 提案からシェアを開いた。間隔を元に戻す。 */
export function markPromptAccepted(state) {
  const next = normalizeShareState(state);
  next.prompt.dismissStreak = 0;
  next.prompt.ignoreStreak = 0;
  next.prompt.snoozeUntilDay = '';
  return next;
}

/** たまっている出来事から、いちばん優先度の高い 1 件を選ぶ（同じ優先度なら新しいもの）。 */
export function pickShareMoment(moments) {
  let best = null;
  for (const m of Array.isArray(moments) ? moments : []) {
    if (!m || !Object.prototype.hasOwnProperty.call(SHARE_MOMENT_PRIORITY, m.type)) continue;
    if (!best || SHARE_MOMENT_PRIORITY[m.type] >= SHARE_MOMENT_PRIORITY[best.type]) best = m;
  }
  return best;
}

/**
 * 模擬試験の結果を記録し、自己ベストかどうかを返す。
 * @param {ShareState} state
 * @param {{ examId?: string, pct?: number, total?: number }} result
 * @returns {{ state: ShareState, personalBest: boolean, previousBest: number | null }}
 */
export function registerMockResult(state, { examId, pct: score, total } = {}) {
  const next = normalizeShareState(state);
  const id = String(examId || '');
  const value = Math.round(num(score));
  if (!/^[a-z0-9-]{1,24}$/.test(id) || num(total) < BEST_MIN_QUESTIONS || value < 0 || value > 100) {
    return { state: next, personalBest: false, previousBest: null };
  }
  const previous = Object.prototype.hasOwnProperty.call(next.bestMockPct, id) ? next.bestMockPct[id] : null;
  if (previous == null) {
    next.bestMockPct[id] = value;
    return { state: next, personalBest: value >= FIRST_BEST_MIN_PCT, previousBest: null };
  }
  if (value > previous) {
    next.bestMockPct[id] = value;
    return { state: next, personalBest: true, previousBest: previous };
  }
  return { state: next, personalBest: false, previousBest: previous };
}

/**
 * 連続学習が節目（3 / 7 / 14 / 30 / 50 / 100 日）に届いたかを調べ、届いていれば記録する。
 * 同じ連続記録の中で同じ節目を 2 度は提案しない（途切れてやり直した場合は、また提案する）。
 *
 * @param {ShareState} state
 * @param {{ days?: number, hadActivityToday?: boolean, now?: Date }} info
 * @returns {{ state: ShareState, reached: boolean, days: number }}
 */
export function checkStreakMoment(state, { days, hadActivityToday = true, now = new Date() } = {}) {
  const next = normalizeShareState(state);
  const n = Math.round(num(days));
  if (!hadActivityToday || !SHARE_STREAK_MILESTONES.includes(n)) return { state: next, reached: false, days: n };
  const today = localDayKey(now);
  const gap = next.streakMoment.day ? dayKeyDiff(next.streakMoment.day, today) : null;
  if (next.streakMoment.days === n && gap != null && gap >= 0 && gap < n) return { state: next, reached: false, days: n };
  next.streakMoment = { days: n, day: today };
  return { state: next, reached: true, days: n };
}

// ─── 永続化 ──────────────────────────────────────────────────

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** @returns {ShareState} */
export function loadShareState(storage = defaultStorage()) {
  if (!storage) return defaultShareState();
  try {
    const raw = storage.getItem(SHARE_STORAGE_KEY);
    return raw ? normalizeShareState(JSON.parse(raw)) : defaultShareState();
  } catch {
    return defaultShareState();
  }
}

/** 保存できなくても（プライベートブラウズなど）UI は止めない。 */
export function saveShareState(state, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(SHARE_STORAGE_KEY, JSON.stringify(normalizeShareState(state)));
    return true;
  } catch {
    return false;
  }
}
