/**
 * pulse.js — フィードバックの「梯子」（ワンタップ評価 → 理由 → ひとこと → 詳細フォーム）の純粋ロジック。
 *
 * 「フィードバックがほとんど集まらない」問題への対応（docs/issues/feedback-pulse.md）。
 * このモジュールは DOM / ネットワーク / i18n に触れず、入力（状態オブジェクト + 基準時刻）
 * だけで動くので、ブラウザ無しで単体テストできる（js/missions.js と同じ方針）。
 * DOM への配線は js/pulseUi.js が受け持つ。
 *
 * 送信先（デプロイ済みバックエンドを再デプロイせずに使う）:
 * - ワンタップの合図（セッション評価・理由チップ・問題の報告・おすすめ度・機能投票）は
 *   `POST /votes` へ。サーバーの validateVotes がそのまま受け付ける形
 *   （targetType 'ai' / value 'good'|'bad' / 許可済み meta キー）に符号化する。
 *   GitHub issue は作られない。
 * - 利用者が文章を書いて送信したときだけ `POST /feedback`（公開 issue になる）。
 *   本文は validateFeedback の制約（1000 文字・URL 3 件まで・作成 2 秒以上）に収める。
 *
 * 符号化の一覧は docs/issues/feedback-pulse.md の「データの流れ」を参照。
 */

export const PULSE_STORAGE_KEY = 'asn_pulse_v1';
export const PULSE_SCHEMA = 1;

// Server limits (infra/feedback/src/index.mjs). The client cannot import Lambda
// code, so they are repeated here; tests/feedback-pulse.spec.mjs asserts that
// they still match the server's exported constants.
export const FEEDBACK_TEXT_MAX = 1000;
export const FEEDBACK_URL_MAX = 3;
export const MIN_COMPOSE_MS = 2000;
export const VOTE_BATCH_MAX = 50;
export const VOTE_FIELD_MAX = 300;
export const PAGE_CONTEXT_MAX = 200;

/** Categories the deployed /feedback route knows (anything else becomes `general`). */
export const FEEDBACK_CATEGORIES = Object.freeze([
  'general', 'resource_request', 'feature_request', 'bug_report', 'ai_quality', 'ui_ux', 'other',
]);

export const DAY_MS = 86400000;

// ─── Scales ────────────────────────────────────────────────

/** Session rating: four faces, 1 (poor) … 4 (great). */
export const SESSION_RATINGS = Object.freeze([
  Object.freeze({ value: 1, id: 'poor', emoji: '😞' }),
  Object.freeze({ value: 2, id: 'meh', emoji: '😐' }),
  Object.freeze({ value: 3, id: 'good', emoji: '🙂' }),
  Object.freeze({ value: 4, id: 'great', emoji: '😍' }),
]);

/** Optional reason chips shown after a rating; which list depends on the rating. */
export const SESSION_CHIPS = Object.freeze({
  low: Object.freeze(['too_easy', 'too_hard', 'thin_explanation', 'unlike_exam', 'has_error']),
  high: Object.freeze(['good_explanation', 'like_exam', 'right_level']),
});

/** Reasons offered by the per-question report flag and after a Bad vote on a question. */
export const REPORT_REASONS = Object.freeze(['wrong_answer', 'unclear_explanation', 'ambiguous', 'outdated', 'typo', 'other']);

export const NPS_MIN = 0;
export const NPS_MAX = 10;

/** Unsolicited prompts, in priority order (session reactions are passive and not listed). */
export const PROMPT_KINDS = Object.freeze(['nps', 'feature', 'nudge']);

export const ASK_RULES = Object.freeze({
  /** Never within the first 2 minutes of a visit. */
  minVisitMs: 2 * 60 * 1000,
  /** At most one prompt per day and never two days in a row: prompt days are ≥ 2 apart. */
  minGapDays: 2,
  npsCooldownDays: 30,
  npsMinActiveDays: 3,
  npsMinAnswered: 20,
  nudgeMinAnswered: 5,
  featureMinAnswered: 5,
});

export const XP_RULES = Object.freeze({
  /** One-tap signals: once per local day. */
  tap: 5,
  /** Written feedback (form, comment, report note): once per ISO week. */
  written: 20,
});

const MAX_VISIT_DAYS = 60;
const MAX_SESSIONS = 20;
const MAX_REPORTS = 40;
const MAX_QUEUE = 100;
// A keepalive request (sent while the page is being hidden) may carry at most
// 64 KiB, so those batches are kept small.
const KEEPALIVE_BATCH_MAX = 15;
const MAX_FEEDBACK_TRIES = 5;
const FEEDBACK_RETRY_MS = 60 * 1000;
export const FEEDBACK_RATE_LIMIT_RETRY_MS = 11 * 60 * 1000;

/** Inline notes (report note, NPS reason, feature idea). */
export const NOTE_MAX = 300;
/** One-line comment under a session rating. */
export const COMMENT_MAX = 200;
/** Note length when the full form is opened with a question attached (the rest is context). */
export const FORM_NOTE_MAX = 600;

// ─── Small helpers ─────────────────────────────────────────

function toDate(now) {
  if (now instanceof Date) return now;
  const d = new Date(now ?? Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/** Local day key "YYYY-MM-DD" (matches js/storage.js getLocalDayString). */
export function localDayKey(now = new Date()) {
  const d = toDate(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** ISO week key "YYYY-Www" in local time (Monday start), same rule as js/missions.js. */
export function isoWeekKey(now = new Date()) {
  const d = toDate(now);
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day + 3);
  const firstThursday = new Date(date.getFullYear(), 0, 4);
  const firstDay = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDay + 3);
  const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
  return `${date.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDayKey(value) {
  return typeof value === 'string' && DAY_KEY_RE.test(value);
}

/** Whole days from day key `a` to day key `b` (b − a). NaN when either is not a day key. */
export function dayDiff(a, b) {
  if (!isDayKey(a) || !isDayKey(b)) return NaN;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

/**
 * Cut a string to at most `max` UTF-16 units without splitting a surrogate
 * pair; appends "…" when something was removed (the result still fits `max`).
 */
export function clipText(value, max) {
  const s = String(value ?? '');
  const limit = Math.max(0, Math.floor(max));
  if (s.length <= limit) return s;
  if (limit === 0) return '';
  let end = limit - 1;
  const code = s.charCodeAt(end - 1);
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${s.slice(0, end).trimEnd()}…`;
}

/** Collapse whitespace/newlines into single spaces (keeps quoted context on one line). */
export function oneLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/** Same counter as the server's countUrls(). */
export function countUrls(text) {
  return (String(text ?? '').match(/https?:\/\//gi) || []).length;
}

/**
 * Remove URL schemes so quoted context (question text, explanations) never
 * counts against the server's "at most 3 links" rule; only what the user
 * typed can.
 */
export function defangUrls(text) {
  return String(text ?? '').replace(/https?:\/\//gi, '');
}

/** Safe id segment for target ids (the segments are joined with "|"). */
export function idSegment(value, fallback = 'na') {
  const s = String(value ?? '').toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || fallback;
}

/**
 * Stable key for a question, derived from its normalised text, so reports on
 * the same static-bank question aggregate across devices (question ids are
 * per device for AI-generated sets). cyrb53, base36.
 */
export function questionKey(text) {
  const s = oneLine(String(text ?? '').normalize('NFKC')).toLowerCase();
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function ratingPolarity(rating) {
  return Number(rating) >= 3 ? 'good' : 'bad';
}

export function chipsForRating(rating) {
  return Number(rating) >= 3 ? SESSION_CHIPS.high : SESSION_CHIPS.low;
}

export function chipPolarity(chipId) {
  return SESSION_CHIPS.high.includes(chipId) ? 'good' : 'bad';
}

export function isKnownChip(chipId) {
  return SESSION_CHIPS.low.includes(chipId) || SESSION_CHIPS.high.includes(chipId);
}

/** NPS bucket: detractor 0–6, passive 7–8, promoter 9–10. */
export function npsBucket(score) {
  const n = Number(score);
  if (n >= 9) return 'promoter';
  if (n >= 7) return 'passive';
  return 'detractor';
}

function isValidRating(rating) {
  return SESSION_RATINGS.some((r) => r.value === rating);
}

function isValidNps(score) {
  return Number.isInteger(score) && score >= NPS_MIN && score <= NPS_MAX;
}

// ─── State ─────────────────────────────────────────────────

export function createPulseState() {
  return {
    v: PULSE_SCHEMA,
    visitDays: [],
    prompt: { day: '', kind: '' },
    nps: { day: '', score: null, dismissed: false },
    nudge: '',
    poll: { id: '', choice: '', day: '', promptDay: '' },
    mood: { day: '', rating: 0 },
    sessions: [],
    reports: [],
    xp: { tapDay: '', writtenWeek: '' },
    seenChangelog: '',
    queue: [],
  };
}

function cleanString(value, max = 120) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function normalizeQueueItem(item) {
  if (!item || typeof item !== 'object') return null;
  const kind = item.kind === 'feedback' ? 'feedback' : item.kind === 'vote' ? 'vote' : '';
  if (!kind || !item.body || typeof item.body !== 'object') return null;
  return {
    id: cleanString(item.id, 60) || nextQueueId(),
    kind,
    body: item.body,
    tries: Math.max(0, Math.floor(Number(item.tries) || 0)),
    notBefore: Math.max(0, Number(item.notBefore) || 0),
    // `sending` is deliberately not restored: nothing is in flight after a reload.
  };
}

/** Coerce anything read from storage into a valid state (never throws). */
export function normalizePulseState(raw) {
  const base = createPulseState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const visitDays = Array.isArray(raw.visitDays)
    ? [...new Set(raw.visitDays.filter(isDayKey))].sort().slice(-MAX_VISIT_DAYS)
    : [];
  const npsScore = Number(raw.nps?.score);
  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions
      .filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && s.id)
      .map((s) => ({
        id: cleanString(s.id, 80),
        day: isDayKey(s.day) ? s.day : '',
        rating: isValidRating(Number(s.rating)) ? Number(s.rating) : 0,
        chips: Array.isArray(s.chips) ? [...new Set(s.chips.filter(isKnownChip))] : [],
        commented: s.commented === true,
      }))
      .slice(-MAX_SESSIONS)
    : [];
  const reports = Array.isArray(raw.reports)
    ? raw.reports
      .filter((r) => r && typeof r === 'object' && typeof r.qKey === 'string' && REPORT_REASONS.includes(r.reason))
      .map((r) => ({
        qKey: cleanString(r.qKey, 40),
        examId: cleanString(r.examId, 40),
        reason: r.reason,
        day: isDayKey(r.day) ? r.day : '',
        noted: r.noted === true,
        excerpt: cleanString(r.excerpt, 120),
      }))
      .slice(-MAX_REPORTS)
    : [];
  const queue = Array.isArray(raw.queue)
    ? raw.queue.map(normalizeQueueItem).filter(Boolean).slice(-MAX_QUEUE)
    : [];

  return {
    v: PULSE_SCHEMA,
    visitDays,
    prompt: {
      day: isDayKey(raw.prompt?.day) ? raw.prompt.day : '',
      kind: PROMPT_KINDS.includes(raw.prompt?.kind) ? raw.prompt.kind : '',
    },
    nps: {
      day: isDayKey(raw.nps?.day) ? raw.nps.day : '',
      score: raw.nps?.score !== null && raw.nps?.score !== undefined && isValidNps(npsScore) ? npsScore : null,
      dismissed: raw.nps?.dismissed === true,
    },
    nudge: ['shown', 'opened', 'dismissed', 'done'].includes(raw.nudge) ? raw.nudge : '',
    poll: {
      id: cleanString(raw.poll?.id, 40),
      choice: cleanString(raw.poll?.choice, 40),
      day: isDayKey(raw.poll?.day) ? raw.poll.day : '',
      promptDay: isDayKey(raw.poll?.promptDay) ? raw.poll.promptDay : '',
    },
    mood: {
      day: isDayKey(raw.mood?.day) ? raw.mood.day : '',
      rating: isValidRating(Number(raw.mood?.rating)) ? Number(raw.mood.rating) : 0,
    },
    sessions,
    reports,
    xp: {
      tapDay: isDayKey(raw.xp?.tapDay) ? raw.xp.tapDay : '',
      writtenWeek: /^\d{4}-W\d{2}$/.test(String(raw.xp?.writtenWeek || '')) ? raw.xp.writtenWeek : '',
    },
    seenChangelog: isDayKey(raw.seenChangelog) ? raw.seenChangelog : '',
    queue,
  };
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Read the state from storage (injected for tests). Never throws. */
export function readPulseState(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(PULSE_STORAGE_KEY);
    return normalizePulseState(raw ? JSON.parse(raw) : null);
  } catch {
    return createPulseState();
  }
}

/** Persist the state. Returns false when storage is unavailable or full. */
export function writePulseState(state, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    const { queue, ...rest } = state;
    // The in-flight marker is runtime-only.
    const persisted = { ...rest, queue: queue.map(({ sending, ...item }) => item) };
    storage.setItem(PULSE_STORAGE_KEY, JSON.stringify(persisted));
    return true;
  } catch {
    return false;
  }
}

/** Record that the site was opened today (distinct local days, newest last). */
export function noteVisit(state, now = new Date()) {
  const today = localDayKey(now);
  if (state.visitDays.includes(today)) return state;
  return { ...state, visitDays: [...state.visitDays, today].sort().slice(-MAX_VISIT_DAYS) };
}

/** Distinct days the learner used the site: pulse visit days ∪ quiz-history days ∪ today. */
export function activeDayCount(state, now = new Date(), ctx = {}) {
  const days = new Set(state.visitDays);
  for (const d of Array.isArray(ctx.historyDays) ? ctx.historyDays : []) if (isDayKey(d)) days.add(d);
  days.add(localDayKey(now));
  return days.size;
}

// ─── Coordinator: when may we ask for feedback? ────────────

/**
 * Decide whether an unsolicited prompt of `kind` may be shown now.
 *
 * Global caps (all kinds): never during a quiz or while a dialog is open,
 * never in the first 2 minutes of a visit, never on the first day the site is
 * used, at most one prompt per day and never on two consecutive days.
 * Kind-specific rules: see ASK_RULES.
 *
 * @param {'nps'|'feature'|'nudge'} kind
 * @param {object} state  pulse state
 * @param {Date|number} now
 * @param {object} ctx  runtime facts: { visitStartedAt, quizInProgress, modalOpen,
 *   answeredCount, historyDays, nudgeStatus, pollId, pollOptionCount }
 * @returns {{ ok: boolean, reason: string }}
 */
export function explainAsk(kind, state, now = new Date(), ctx = {}) {
  const at = toDate(now);
  const today = localDayKey(at);
  if (!PROMPT_KINDS.includes(kind)) return { ok: false, reason: 'unknown_kind' };
  if (ctx.quizInProgress) return { ok: false, reason: 'quiz_in_progress' };
  if (ctx.modalOpen) return { ok: false, reason: 'modal_open' };

  const visitStartedAt = Number(ctx.visitStartedAt);
  if (!Number.isFinite(visitStartedAt) || at.getTime() - visitStartedAt < ASK_RULES.minVisitMs) {
    return { ok: false, reason: 'visit_too_young' };
  }
  if (activeDayCount(state, at, ctx) < 2) return { ok: false, reason: 'first_visit' };

  if (state.prompt.day) {
    const gap = dayDiff(state.prompt.day, today);
    if (gap === 0) return { ok: false, reason: 'already_asked_today' };
    if (gap > 0 && gap < ASK_RULES.minGapDays) return { ok: false, reason: 'asked_yesterday' };
  }

  const answered = Math.max(0, Number(ctx.answeredCount) || 0);

  if (kind === 'nps') {
    if (state.nps.day) {
      const since = dayDiff(state.nps.day, today);
      if (since >= 0 && since < ASK_RULES.npsCooldownDays) return { ok: false, reason: 'nps_cooldown' };
    }
    const engaged = activeDayCount(state, at, ctx) >= ASK_RULES.npsMinActiveDays || answered >= ASK_RULES.npsMinAnswered;
    return engaged ? { ok: true, reason: 'ok' } : { ok: false, reason: 'not_engaged_yet' };
  }

  if (kind === 'feature') {
    const pollId = String(ctx.pollId || '');
    if (!pollId || !(Number(ctx.pollOptionCount) > 0)) return { ok: false, reason: 'no_poll' };
    if (state.poll.id === pollId && (state.poll.choice || state.poll.promptDay)) {
      return { ok: false, reason: state.poll.choice ? 'already_voted' : 'already_prompted' };
    }
    return answered >= ASK_RULES.featureMinAnswered ? { ok: true, reason: 'ok' } : { ok: false, reason: 'not_engaged_yet' };
  }

  // nudge: shown once ever (the legacy asn_feedback_nudge_v1 outcome is honoured
  // through ctx.nudgeStatus).
  if (state.nudge || ctx.nudgeStatus) return { ok: false, reason: 'nudge_done' };
  return answered >= ASK_RULES.nudgeMinAnswered ? { ok: true, reason: 'ok' } : { ok: false, reason: 'not_engaged_yet' };
}

/** Boolean form of explainAsk(): the single gate every unsolicited prompt goes through. */
export function shouldAskNow(kind, state, now = new Date(), ctx = {}) {
  return explainAsk(kind, state, now, ctx).ok;
}

/** The one prompt to show now (priority: nps > feature > nudge), or null. */
export function nextPrompt(state, now = new Date(), ctx = {}) {
  return PROMPT_KINDS.find((kind) => shouldAskNow(kind, state, now, ctx)) || null;
}

/** Record that a prompt was put on screen (this is what the caps count). */
export function notePromptShown(state, kind, now = new Date(), ctx = {}) {
  const today = localDayKey(now);
  const next = { ...state, prompt: { day: today, kind } };
  if (kind === 'nps') next.nps = { day: today, score: null, dismissed: false };
  if (kind === 'feature') {
    const pollId = String(ctx.pollId || state.poll.id || '');
    next.poll = state.poll.id === pollId
      ? { ...state.poll, promptDay: today }
      : { id: pollId, choice: '', day: '', promptDay: today };
  }
  if (kind === 'nudge') next.nudge = state.nudge || 'shown';
  return next;
}

/** Record that the visitor closed a prompt without answering. */
export function notePromptDismissed(state, kind, now = new Date()) {
  const today = localDayKey(now);
  if (kind === 'nps') return { ...state, nps: { day: today, score: state.nps.score, dismissed: true } };
  if (kind === 'nudge') return { ...state, nudge: 'dismissed' };
  return state;
}

// ─── Vote events (deployed POST /votes) ────────────────────

function metaOf(entries) {
  const meta = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined || value === null) continue;
    const s = String(value);
    if (s !== '') meta[key] = s.slice(0, VOTE_FIELD_MAX);
  }
  return meta;
}

function voteEvent({ targetId, action = 'set', value, meta, now }) {
  return {
    targetType: 'ai',
    targetId: String(targetId).slice(0, VOTE_FIELD_MAX),
    action: action === 'clear' ? 'clear' : 'set',
    value: value === 'good' ? 'good' : 'bad',
    at: toDate(now).toISOString(),
    meta: metaOf(meta || {}),
  };
}

/** `k=v;k=v` detail string for the free-form meta slot (values are id-like, never user text). */
export function detailString(fields) {
  return Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `${k}=${String(v).replace(/[;=\s]+/g, '_').slice(0, 60)}`)
    .join(';')
    .slice(0, VOTE_FIELD_MAX);
}

function sourceLabel(ctx = {}) {
  return idSegment(ctx.source, 'unknown');
}

export function sessionTargetId(ctx, rating) {
  return ['pulse', 'session', idSegment(ctx?.examId), idSegment(ctx?.mode), sourceLabel(ctx), `r${rating}`].join('|');
}

function sessionMeta(ctx, kind, extra = {}) {
  return {
    exam_id: idSegment(ctx?.examId, ''),
    ai_kind: kind,
    ai_term: detailString({
      v: PULSE_SCHEMA,
      ...extra,
      mode: ctx?.mode,
      src: ctx?.source,
      n: ctx?.total,
      ok: ctx?.correct,
      p: ctx?.provider,
      m: ctx?.model,
      lang: ctx?.lang,
    }),
    ai_task_id: ctx?.setId,
  };
}

/** Events for a session rating; changing a rating withdraws the old one first. */
export function buildSessionRatingEvents({ prevRating = 0, rating, ctx = {}, now = new Date() }) {
  if (!isValidRating(rating) || prevRating === rating) return [];
  const events = [];
  if (isValidRating(prevRating)) {
    events.push(voteEvent({
      targetId: sessionTargetId(ctx, prevRating),
      action: 'clear',
      value: ratingPolarity(prevRating),
      meta: sessionMeta(ctx, 'pulse_session', { r: prevRating }),
      now,
    }));
  }
  events.push(voteEvent({
    targetId: sessionTargetId(ctx, rating),
    value: ratingPolarity(rating),
    meta: { ...sessionMeta(ctx, 'pulse_session', { r: rating }), ai_task_title: `session rating ${rating}/4` },
    now,
  }));
  return events;
}

export function chipTargetId(ctx, chipId) {
  return ['pulse', 'chip', idSegment(ctx?.examId), idSegment(ctx?.mode), sourceLabel(ctx), idSegment(chipId)].join('|');
}

export function buildChipEvent({ chipId, on, ctx = {}, now = new Date() }) {
  if (!isKnownChip(chipId)) return null;
  return voteEvent({
    targetId: chipTargetId(ctx, chipId),
    action: on ? 'set' : 'clear',
    value: chipPolarity(chipId),
    meta: { ...sessionMeta(ctx, 'pulse_chip', { chip: chipId }), ai_task_title: `session reason: ${chipId}` },
    now,
  });
}

function letterOf(index) {
  const n = Number(index);
  return Number.isInteger(n) && n >= 0 && n < 26 ? String.fromCharCode(65 + n) : '';
}

/** Strip a leading "A." / "A)" label a choice may already carry. */
function choiceBody(choice, index) {
  const text = oneLine(choice);
  const letter = letterOf(index);
  if (letter && new RegExp(`^${letter}[.)．、:：]\\s*`).test(text)) return text.replace(/^.[.)．、:：]\s*/, '');
  return text;
}

export function reportTargetId({ examId, qKey, reason }) {
  return ['pulse', 'report', idSegment(examId), idSegment(qKey), idSegment(reason)].join('|');
}

function reportMeta(question, reason, ctx) {
  const choices = Array.isArray(question?.choices) ? question.choices : [];
  return {
    exam_id: idSegment(ctx?.examId, ''),
    domain_id: ctx?.domainId,
    task_id: ctx?.taskId,
    ai_kind: 'pulse_report',
    ai_term: detailString({
      v: PULSE_SCHEMA,
      reason,
      view: ctx?.view,
      mode: ctx?.mode,
      src: ctx?.source,
      p: ctx?.provider,
      m: ctx?.model,
      ans: letterOf(question?.correctIndex),
      pick: letterOf(question?.userAnswer),
      lang: ctx?.lang,
    }),
    ai_task_id: [ctx?.setId, ctx?.questionId].filter(Boolean).join('#'),
    ai_task_title: clipText(defangUrls(oneLine(question?.question)), VOTE_FIELD_MAX),
    task_title: clipText(
      defangUrls(choices.map((c, i) => `${letterOf(i)}. ${choiceBody(c, i)}`).join(' / ')),
      VOTE_FIELD_MAX,
    ),
  };
}

/**
 * Events for a one-tap question report. The report carries the exam, mode,
 * source/provider/model, ids and an excerpt of the question and its choices —
 * stored privately by the backend, never as a public issue.
 */
export function buildReportEvents({ prevReason = '', reason = '', question = {}, ctx = {}, now = new Date() }) {
  const qKey = questionKey(question?.question);
  const events = [];
  if (prevReason && REPORT_REASONS.includes(prevReason) && prevReason !== reason) {
    events.push(voteEvent({
      targetId: reportTargetId({ examId: ctx.examId, qKey, reason: prevReason }),
      action: 'clear',
      value: 'bad',
      meta: reportMeta(question, prevReason, ctx),
      now,
    }));
  }
  if (reason && REPORT_REASONS.includes(reason) && prevReason !== reason) {
    events.push(voteEvent({
      targetId: reportTargetId({ examId: ctx.examId, qKey, reason }),
      value: 'bad',
      meta: reportMeta(question, reason, ctx),
      now,
    }));
  }
  return events;
}

/** Events for the 0–10 answer; correcting it withdraws the previous score first. */
export function buildNpsEvents({ prevScore = null, score, ctx = {}, now = new Date() }) {
  if (!isValidNps(score) || prevScore === score) return [];
  const event = (value, action) => voteEvent({
    targetId: `pulse|nps|${value}`,
    action,
    value: value >= 7 ? 'good' : 'bad',
    meta: {
      ai_kind: 'pulse_nps',
      ai_term: detailString({ v: PULSE_SCHEMA, score: value, bucket: npsBucket(value), days: ctx.activeDays, answered: ctx.answeredCount, lang: ctx.lang }),
      ai_task_title: `nps ${value}/10`,
    },
    now,
  });
  const events = [];
  if (isValidNps(prevScore)) events.push(event(prevScore, 'clear'));
  events.push(event(score, 'set'));
  return events;
}

export function featureTargetId(pollId, featureId) {
  return ['pulse', 'feature', idSegment(pollId), idSegment(featureId)].join('|');
}

export function buildFeatureVoteEvents({ pollId, prev = '', next = '', ctx = {}, now = new Date() }) {
  if (!pollId || prev === next) return [];
  const meta = (featureId) => ({
    ai_kind: 'pulse_feature',
    ai_term: detailString({ v: PULSE_SCHEMA, poll: pollId, feature: featureId, lang: ctx.lang }),
    ai_task_title: `feature vote: ${featureId}`,
  });
  const events = [];
  if (prev) events.push(voteEvent({ targetId: featureTargetId(pollId, prev), action: 'clear', value: 'good', meta: meta(prev), now }));
  if (next) events.push(voteEvent({ targetId: featureTargetId(pollId, next), value: 'good', meta: meta(next), now }));
  return events;
}

export function buildMoodEvents({ prevRating = 0, rating = 0, ctx = {}, now = new Date() }) {
  if (prevRating === rating) return [];
  const event = (r, action) => voteEvent({
    targetId: `pulse|mood|form|r${r}`,
    action,
    value: ratingPolarity(r),
    meta: { ai_kind: 'pulse_mood', ai_term: detailString({ v: PULSE_SCHEMA, r, lang: ctx.lang }), ai_task_title: `form mood ${r}/4` },
    now,
  });
  const events = [];
  if (isValidRating(prevRating)) events.push(event(prevRating, 'clear'));
  if (isValidRating(rating)) events.push(event(rating, 'set'));
  return events;
}

// ─── Queue (offline-safe, never loses a tap) ───────────────

let queueCounter = 0;

function nextQueueId() {
  queueCounter += 1;
  return `pq_${Date.now().toString(36)}_${queueCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function trimQueue(queue) {
  if (queue.length <= MAX_QUEUE) return queue;
  // Drop the oldest vote signals first; written feedback is kept as long as possible.
  const overflow = queue.length - MAX_QUEUE;
  let dropped = 0;
  const kept = queue.filter((item) => {
    if (dropped < overflow && item.kind === 'vote' && !item.sending) {
      dropped += 1;
      return false;
    }
    return true;
  });
  return kept.slice(-MAX_QUEUE);
}

/**
 * Add vote events to the queue. A pending (not yet sent) opposite action on
 * the same target cancels out instead of being sent, so quickly changing one's
 * mind produces no traffic at all.
 */
export function enqueueVotes(state, events) {
  let queue = state.queue;
  for (const event of events || []) {
    if (!event || !event.targetId) continue;
    const opposite = event.action === 'clear' ? 'set' : 'clear';
    const index = queue.findIndex((item) => item.kind === 'vote' && !item.sending
      && item.body.targetId === event.targetId && item.body.value === event.value && item.body.action === opposite);
    if (index !== -1) {
      queue = [...queue.slice(0, index), ...queue.slice(index + 1)];
      continue;
    }
    queue = [...queue, { id: nextQueueId(), kind: 'vote', body: event, tries: 0, notBefore: 0 }];
  }
  return queue === state.queue ? state : { ...state, queue: trimQueue(queue) };
}

/**
 * Queue a written feedback payload for a later retry (offline / rate limited).
 * `notBefore` (epoch ms) postpones the first retry, e.g. past a rate-limit window.
 */
export function enqueueFeedback(state, payload, { notBefore = 0 } = {}) {
  if (!payload || typeof payload !== 'object' || !String(payload.text || '').trim()) return state;
  const item = { id: nextQueueId(), kind: 'feedback', body: payload, tries: 0, notBefore: Math.max(0, Number(notBefore) || 0) };
  return { ...state, queue: trimQueue([...state.queue, item]) };
}

export function queueCounts(state) {
  let votes = 0;
  let feedback = 0;
  for (const item of state.queue) {
    if (item.kind === 'vote') votes += 1;
    else feedback += 1;
  }
  return { votes, feedback, total: votes + feedback };
}

/**
 * How to treat a transport result `{ ok, status }`:
 * 'done' (accepted), 'drop' (will never be accepted — 4xx other than 408/429),
 * or 'retry' (network error, 5xx, 408, 429, backend not configured).
 */
export function classifyOutcome(result) {
  if (result?.ok) return 'done';
  const status = Number(result?.status) || 0;
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return 'drop';
  return 'retry';
}

function withQueue(state, queue) {
  return { ...state, queue };
}

/**
 * Send everything that is due. `getState` / `setState` are used instead of a
 * snapshot because taps keep arriving while a request is in flight.
 *
 * @param {object} deps
 * @param {() => object} deps.getState
 * @param {(state: object) => void} deps.setState
 * @param {(events: object[], opts: object) => Promise<{ok: boolean, status: number}>} deps.sendVotes
 * @param {(payload: object) => Promise<{ok: boolean, status: number, error?: string}>} deps.sendFeedback
 * @param {() => number} [deps.now]
 * @param {boolean} [deps.keepalive]
 * @param {(payload: object, result: object) => void} [deps.onFeedbackDelivered]
 * @returns {Promise<{sent: number, dropped: number, pending: number}>}
 */
export async function flushPulseQueue({
  getState, setState, sendVotes, sendFeedback, now = () => Date.now(), keepalive = false, onFeedbackDelivered,
}) {
  let sent = 0;
  let dropped = 0;

  // 1) Vote signals, in batches the server accepts.
  for (;;) {
    const batch = getState().queue
      .filter((item) => item.kind === 'vote' && !item.sending)
      .slice(0, keepalive ? KEEPALIVE_BATCH_MAX : VOTE_BATCH_MAX);
    if (!batch.length) break;
    const ids = new Set(batch.map((item) => item.id));
    setState(withQueue(getState(), getState().queue.map((item) => (ids.has(item.id) ? { ...item, sending: true } : item))));
    let result;
    try {
      result = await sendVotes(batch.map((item) => item.body), { keepalive });
    } catch {
      result = { ok: false, status: 0 };
    }
    const outcome = classifyOutcome(result);
    if (outcome === 'retry') {
      setState(withQueue(getState(), getState().queue.map((item) => {
        if (!ids.has(item.id)) return item;
        const { sending, ...rest } = item;
        return { ...rest, tries: item.tries + 1 };
      })));
      break;
    }
    setState(withQueue(getState(), getState().queue.filter((item) => !ids.has(item.id))));
    if (outcome === 'done') sent += batch.length;
    else dropped += batch.length;
    // While the page is being hidden only one small batch is attempted.
    if (keepalive) break;
  }

  // 2) Written feedback queued while offline / rate limited, one at a time.
  if (typeof sendFeedback === 'function' && !keepalive) {
    const due = getState().queue.filter((item) => item.kind === 'feedback' && !item.sending && item.notBefore <= now());
    for (const item of due) {
      setState(withQueue(getState(), getState().queue.map((q) => (q.id === item.id ? { ...q, sending: true } : q))));
      let result;
      try {
        result = await sendFeedback(item.body);
      } catch {
        result = { ok: false, status: 0 };
      }
      const outcome = classifyOutcome(result);
      if (outcome === 'retry' && item.tries + 1 < MAX_FEEDBACK_TRIES) {
        const wait = Number(result?.status) === 429 ? FEEDBACK_RATE_LIMIT_RETRY_MS : FEEDBACK_RETRY_MS;
        setState(withQueue(getState(), getState().queue.map((q) => {
          if (q.id !== item.id) return q;
          const { sending, ...rest } = q;
          return { ...rest, tries: q.tries + 1, notBefore: now() + wait };
        })));
        // A failing backend will fail the next item too: stop until the next flush.
        break;
      }
      setState(withQueue(getState(), getState().queue.filter((q) => q.id !== item.id)));
      if (outcome === 'done') {
        sent += 1;
        try {
          onFeedbackDelivered?.(item.body, result);
        } catch {
          // a reward/UI callback must never break the queue
        }
      } else {
        dropped += 1;
      }
    }
  }

  return { sent, dropped, pending: getState().queue.length };
}

// ─── Reducers: one user action → new state (+ queued events) ─

function sessionRecord(state, sessionId) {
  return state.sessions.find((s) => s.id === sessionId) || null;
}

function upsertSession(state, record) {
  const others = state.sessions.filter((s) => s.id !== record.id);
  return { ...state, sessions: [...others, record].slice(-MAX_SESSIONS) };
}

export function getSessionReaction(state, sessionId) {
  const record = sessionRecord(state, String(sessionId || ''));
  return record ? { rating: record.rating, chips: [...record.chips], commented: record.commented } : { rating: 0, chips: [], commented: false };
}

/**
 * One tap on a face. Stores the rating locally and queues the events; chips
 * that belong to the other end of the scale are withdrawn when the rating
 * changes sides. Tapping the same face again is a no-op (not an undo).
 */
export function rateSession(state, { sessionId, rating, ctx = {} }, now = new Date()) {
  const id = String(sessionId || '');
  if (!id || !isValidRating(rating)) return { state, events: [], changed: false };
  const prev = sessionRecord(state, id) || { id, day: '', rating: 0, chips: [], commented: false };
  if (prev.rating === rating) return { state, events: [], changed: false };

  const events = buildSessionRatingEvents({ prevRating: prev.rating, rating, ctx, now });
  const allowed = chipsForRating(rating);
  const keptChips = prev.chips.filter((chip) => allowed.includes(chip));
  for (const chip of prev.chips) {
    if (!allowed.includes(chip)) events.push(buildChipEvent({ chipId: chip, on: false, ctx, now }));
  }
  const next = upsertSession(state, { ...prev, day: localDayKey(now), rating, chips: keptChips });
  return { state: enqueueVotes(next, events), events, changed: true };
}

/** Toggle one reason chip for an already-rated session. */
export function toggleSessionChip(state, { sessionId, chipId, ctx = {} }, now = new Date()) {
  const prev = sessionRecord(state, String(sessionId || ''));
  if (!prev || !prev.rating || !chipsForRating(prev.rating).includes(chipId)) return { state, events: [], on: false, changed: false };
  const on = !prev.chips.includes(chipId);
  const chips = on ? [...prev.chips, chipId] : prev.chips.filter((c) => c !== chipId);
  const events = [buildChipEvent({ chipId, on, ctx, now })];
  const next = upsertSession(state, { ...prev, chips });
  return { state: enqueueVotes(next, events), events, on, changed: true };
}

export function noteSessionCommented(state, sessionId) {
  const prev = sessionRecord(state, String(sessionId || ''));
  return prev ? upsertSession(state, { ...prev, commented: true }) : state;
}

export function getQuestionReport(state, questionText) {
  const qKey = questionKey(questionText);
  return state.reports.find((r) => r.qKey === qKey) || null;
}

/**
 * One tap on a report reason. Picking another reason replaces the previous
 * one; picking the same reason again withdraws the report.
 */
export function reportQuestion(state, { question = {}, reason, ctx = {} }, now = new Date()) {
  if (!REPORT_REASONS.includes(reason) || !oneLine(question.question)) return { state, events: [], reason: '', changed: false };
  const qKey = questionKey(question.question);
  const prev = state.reports.find((r) => r.qKey === qKey) || null;
  const nextReason = prev?.reason === reason ? '' : reason;
  const events = buildReportEvents({ prevReason: prev?.reason || '', reason: nextReason, question, ctx, now });
  const others = state.reports.filter((r) => r.qKey !== qKey);
  const reports = nextReason
    ? [...others, {
      qKey,
      examId: idSegment(ctx.examId, ''),
      reason: nextReason,
      day: localDayKey(now),
      noted: prev?.noted === true,
      excerpt: clipText(oneLine(question.question), 120),
    }].slice(-MAX_REPORTS)
    : others;
  return { state: enqueueVotes({ ...state, reports }, events), events, reason: nextReason, changed: true };
}

export function noteReportNoted(state, questionText) {
  const qKey = questionKey(questionText);
  return { ...state, reports: state.reports.map((r) => (r.qKey === qKey ? { ...r, noted: true } : r)) };
}

/**
 * One tap on the 0–10 scale. Counts as the answer for the 30-day cooldown.
 * Tapping another number the same day corrects the answer (the earlier score
 * is withdrawn); the same number again is a no-op.
 */
export function answerNps(state, { score, ctx = {} }, now = new Date()) {
  if (!isValidNps(score)) return { state, events: [], changed: false };
  const today = localDayKey(now);
  const prevScore = state.nps.day === today && state.nps.score !== null ? state.nps.score : null;
  if (prevScore === score) return { state, events: [], changed: false };
  const events = buildNpsEvents({ prevScore, score, ctx, now });
  const next = { ...state, nps: { day: today, score, dismissed: false } };
  return { state: enqueueVotes(next, events), events, changed: true };
}

export function currentFeatureVote(state, pollId) {
  return state.poll.id === String(pollId || '') ? state.poll.choice : '';
}

/**
 * One tap on a poll option. Changeable: another option replaces the vote,
 * the same option again withdraws it. `featureId` may be 'other' (the idea
 * itself is only sent when the visitor writes and submits it).
 */
export function voteFeature(state, { pollId, featureId, ctx = {} }, now = new Date()) {
  const id = String(pollId || '');
  const feature = String(featureId || '');
  if (!id || !feature) return { state, events: [], choice: currentFeatureVote(state, id), changed: false };
  const prev = currentFeatureVote(state, id);
  const next = prev === feature ? '' : feature;
  const events = buildFeatureVoteEvents({ pollId: id, prev, next, ctx, now });
  const poll = {
    id,
    choice: next,
    day: next ? localDayKey(now) : '',
    promptDay: state.poll.id === id ? state.poll.promptDay : '',
  };
  return { state: enqueueVotes({ ...state, poll }, events), events, choice: next, changed: true };
}

/** Optional quick mood on the full form (tap again to clear). */
export function setFormMood(state, { rating, ctx = {} }, now = new Date()) {
  const today = localDayKey(now);
  const prev = state.mood.day === today ? state.mood.rating : 0;
  const next = prev === rating ? 0 : rating;
  if (next !== 0 && !isValidRating(next)) return { state, events: [], rating: prev, changed: false };
  const events = buildMoodEvents({ prevRating: prev, rating: next, ctx, now });
  return { state: enqueueVotes({ ...state, mood: { day: next ? today : '', rating: next } }, events), events, rating: next, changed: true };
}

// ─── Written feedback (deployed POST /feedback → public issue) ─

function quote(lines) {
  return lines.filter(Boolean).map((line) => `> ${line}`).join('\n');
}

function providerLabel(ctx = {}) {
  const parts = [ctx.provider, ctx.model].map((p) => oneLine(p)).filter(Boolean);
  return parts.length ? ` (${parts.join(' / ')})` : '';
}

function hardLimit(text) {
  const trimmed = String(text).trim();
  return trimmed.length <= FEEDBACK_TEXT_MAX ? trimmed : clipText(trimmed, FEEDBACK_TEXT_MAX);
}

/**
 * Text for a written question report: the visitor's note first, then a quoted
 * context block (exam, mode, source/provider/model, ids, question, choices,
 * marked answer). The question and choices are shortened to fit the server's
 * 1000-character limit; the note keeps up to `noteMax` characters (NOTE_MAX
 * inline, FORM_NOTE_MAX from the full form).
 */
export function buildQuestionReportText({ note = '', reason = '', question = {}, ctx = {}, noteMax = NOTE_MAX }) {
  const userNote = clipText(String(note || '').trim(), Math.min(Math.max(0, noteMax), FORM_NOTE_MAX));
  const choices = (Array.isArray(question.choices) ? question.choices : []).slice(0, 8);
  const head = [
    `report: ${idSegment(reason, 'other')} | exam: ${idSegment(ctx.examId)} | mode: ${idSegment(ctx.mode)} | source: ${sourceLabel(ctx)}${clipText(providerLabel(ctx), 70)}`,
    [
      ctx.setId ? `set: ${clipText(oneLine(ctx.setId), 40)}` : '',
      ctx.questionId ? `question: ${clipText(oneLine(ctx.questionId), 40)}` : '',
      `key: ${questionKey(question.question)}`,
    ].filter(Boolean).join(' | '),
  ];
  const answerLine = [
    letterOf(question.correctIndex) ? `marked answer: ${letterOf(question.correctIndex)}` : '',
    letterOf(question.userAnswer) ? `my answer: ${letterOf(question.userAnswer)}` : '',
  ].filter(Boolean).join(' | ');

  // "> " prefix + newline per quoted line, plus the blank line after the note.
  const lineCount = head.length + 1 + choices.length + (answerLine ? 1 : 0);
  const fixed = userNote.length + (userNote ? 2 : 0) + head.join('').length + answerLine.length + lineCount * 3 + 'Q: '.length;
  const room = Math.max(0, FEEDBACK_TEXT_MAX - fixed);
  const questionText = defangUrls(oneLine(question.question));
  const choiceTexts = choices.map((c, i) => `${letterOf(i)}. ${defangUrls(choiceBody(c, i))}`);
  const choicesWanted = choiceTexts.reduce((sum, c) => sum + c.length, 0);

  let questionRoom = room;
  let choiceRoom = 0;
  if (choices.length) {
    if (questionText.length + choicesWanted <= room) {
      questionRoom = questionText.length;
      choiceRoom = Math.max(...choiceTexts.map((c) => c.length));
    } else {
      // Give the question up to 55% of the room, the choices share the rest.
      questionRoom = Math.min(questionText.length, Math.max(80, Math.floor(room * 0.55)));
      choiceRoom = Math.max(12, Math.floor((room - questionRoom) / choices.length));
    }
  }

  const context = quote([
    ...head,
    `Q: ${clipText(questionText, questionRoom)}`,
    ...choiceTexts.map((c) => clipText(c, choiceRoom)),
    answerLine,
  ]);
  return hardLimit(userNote ? `${userNote}\n\n${context}` : context);
}

/** Text for the optional one-line comment under a session rating. */
export function buildSessionCommentText({ comment = '', rating = 0, chips = [], ctx = {} }) {
  const userComment = clipText(String(comment || '').trim(), COMMENT_MAX);
  if (!userComment) return '';
  const face = SESSION_RATINGS.find((r) => r.value === rating);
  const total = Number(ctx.total);
  const correct = Number(ctx.correct);
  const context = quote([
    `session rating: ${face ? `${face.value}/4 (${face.id})` : 'none'} | exam: ${idSegment(ctx.examId)} | mode: ${idSegment(ctx.mode)} | source: ${sourceLabel(ctx)}${clipText(providerLabel(ctx), 70)}`,
    [
      Number.isFinite(total) && total > 0 && Number.isFinite(correct) ? `score: ${correct}/${total}` : '',
      chips.length ? `reasons: ${chips.filter(isKnownChip).join(', ')}` : '',
      ctx.setId ? `set: ${clipText(oneLine(ctx.setId), 40)}` : '',
    ].filter(Boolean).join(' | '),
  ]);
  return hardLimit(`${userComment}\n\n${context}`);
}

/** Text for the optional reason after the 0–10 question. */
export function buildNpsReasonText({ reason = '', score }) {
  const userReason = clipText(String(reason || '').trim(), NOTE_MAX);
  if (!userReason) return '';
  return hardLimit(`${userReason}\n\n${quote([`recommend score: ${isValidNps(score) ? `${score}/10 (${npsBucket(score)})` : 'none'}`])}`);
}

/** Text for a free-text feature idea ("other") from the feature vote. */
export function buildFeatureIdeaText({ idea = '', pollId = '' }) {
  const userIdea = clipText(String(idea || '').trim(), NOTE_MAX);
  if (!userIdea) return '';
  return hardLimit(`${userIdea}\n\n${quote([`feature vote: other${pollId ? ` | poll: ${idSegment(pollId)}` : ''}`])}`);
}

/**
 * Category for written feedback about questions, by where they came from:
 * the built-in question banks (daily challenge / no-key practice exam) are
 * repository content, so a problem there is a bug; everything else is
 * AI-generated.
 */
export function categoryForQuestionSource(source) {
  return ['daily', 'offline'].includes(String(source || '')) ? 'bug_report' : 'ai_quality';
}

/**
 * The `page` field of a feedback submission (shown in the issue footer):
 * the location hash first, as before, then where the text was written.
 */
export function buildPageContext({ hash = '', via = '', extra = {} } = {}) {
  const parts = [String(hash || '').slice(0, 120)];
  if (via) parts.push(`via=${idSegment(via)}`);
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${idSegment(key)}=${idSegment(value)}`);
  }
  return parts.filter(Boolean).join(' | ').replace(/[<>]/g, '').slice(0, PAGE_CONTEXT_MAX);
}

/**
 * Check a note before sending, with the same rules as the server, so the
 * visitor gets a precise message instead of a generic failure.
 * @returns {'' | 'empty' | 'too_long' | 'too_many_links'}
 */
export function validateWrittenText(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 'empty';
  if (trimmed.length > FEEDBACK_TEXT_MAX) return 'too_long';
  if (countUrls(trimmed) > FEEDBACK_URL_MAX) return 'too_many_links';
  return '';
}

/**
 * Full /feedback payload. `elapsedMs` is the real time since the visitor
 * started writing (the caller waits until MIN_COMPOSE_MS has passed).
 */
export function buildFeedbackPayload({ category, text, lang, page, elapsedMs, website = '' }) {
  return {
    category: FEEDBACK_CATEGORIES.includes(category) ? category : 'general',
    text: hardLimit(text),
    lang: String(lang || '').slice(0, 10),
    page: String(page || '').slice(0, PAGE_CONTEXT_MAX),
    elapsedMs: Math.max(0, Math.round(Number(elapsedMs) || 0)),
    website: String(website || ''),
  };
}

// ─── XP: thank the giver, without making it farmable ───────

/**
 * Decide the XP for a feedback action and mark the period as used.
 * 'tap' → +5 once per local day (shared by every one-tap signal).
 * 'written' → +20 once per ISO week.
 * @returns {{ amount: number, period: 'day'|'week', state: object }}
 */
export function planPulseXp(state, kind, now = new Date()) {
  if (kind === 'written') {
    const week = isoWeekKey(now);
    if (state.xp.writtenWeek === week) return { amount: 0, period: 'week', state };
    return { amount: XP_RULES.written, period: 'week', state: { ...state, xp: { ...state.xp, writtenWeek: week } } };
  }
  const today = localDayKey(now);
  if (state.xp.tapDay === today) return { amount: 0, period: 'day', state };
  return { amount: XP_RULES.tap, period: 'day', state: { ...state, xp: { ...state.xp, tapDay: today } } };
}

// ─── Changelog: "improved thanks to your voice" ────────────

const CHANGELOG_FRESH_DAYS = 45;

/** Newest first; entries without a valid date are ignored. */
export function sortChangelog(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && isDayKey(e.date))
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * Entries the visitor has not seen yet. Before the panel was ever opened only
 * recent entries (45 days) count, so a first-time visitor is not told that a
 * year of history is "new".
 */
export function unseenChangelog(entries, state, now = new Date()) {
  const today = localDayKey(now);
  return sortChangelog(entries).filter((entry) => {
    if (entry.date > today) return false;
    if (state.seenChangelog) return entry.date > state.seenChangelog;
    return dayDiff(entry.date, today) <= CHANGELOG_FRESH_DAYS;
  });
}

/** Mark everything published up to today as seen. */
export function markChangelogSeen(state, entries, now = new Date()) {
  const today = localDayKey(now);
  const newest = sortChangelog(entries).find((e) => e.date <= today)?.date || today;
  const seen = state.seenChangelog && state.seenChangelog > newest ? state.seenChangelog : newest;
  return seen === state.seenChangelog ? state : { ...state, seenChangelog: seen };
}
