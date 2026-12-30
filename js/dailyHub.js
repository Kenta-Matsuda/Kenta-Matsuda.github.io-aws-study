/**
 * dailyHub.js — デイリーハブ（ページ上部の「今日」エリア）の描画とイベント配線。
 *
 * 毎日 2〜3 分で終わる小さな儀式を 1 か所にまとめる:
 *   あいさつ + 連続学習（おやすみチケット付き） / ログインスタンプ / 今日の 1 問 /
 *   今日のルーティン（3 ステップ） / 週次ふりかえり / カレンダー用リマインダー。
 * すべて API キー無し・この端末の中だけで動く。
 *
 * - ロジックは `js/dailyRitual.js`（ピュア）と `js/dailyQuestion.js`、保存は `js/dailyStore.js`。
 *   このファイルは DOM と既存機能（XP・ミッション・クイズ履歴）への橋渡しだけを行う。
 * - 見た目は `assets/daily.css`。動きは CSS 側で `prefers-reduced-motion` を尊重し、JS 側の
 *   カウントアップ / 紙吹雪も同じ設定を見て止める。
 * - `js/ui.js` との結合は initDailyHub() に渡すフックと、次の CustomEvent だけ:
 *     受信: `asn:quiz-session-complete`（クイズの 1 セットが終わった）
 *     送信: `asn:share-request`（detail.type = 'today' | 'weekly'、detail.data = 数字。
 *           シェア画面を開くのは、このイベントを受け取るシェア機能側）
 */

import { t, getLocale, onLocaleChange } from './i18n.js';
import { escapeHtml } from './utils.js';
import { trackEvent, buildCampaignUrl, SITE_ORIGIN } from './analytics.js';
import { EXAM_MOCK_CONFIG } from './quiz.js';
import { describeExamSchedule } from './examSchedule.js';
import { recordLearningEvent } from './learningEvents.js';
import {
  addXp,
  addQuizResult,
  completeReviewSchedule,
  getDueReviewSchedules,
  getExamDateEntry,
  getMissionsSummary,
  getQuizHistory,
  getRecentDailyXp,
  getStreakInfo,
  getUserName,
  getXpSummary,
  onXpAwarded,
  recordMissionEvent,
} from './storage.js';
import { loadDailyState, updateDailyState } from './dailyStore.js';
import {
  DAILY_XP,
  DAILY_XP_REASONS,
  STAMP_CYCLE_LENGTH,
  addDays,
  buildDailyReminderIcs,
  buildGoogleCalendarUrl,
  claimComebackBonus,
  claimStamp,
  dismissWeeklyRecap,
  formatCountdown,
  getDayPart,
  getQuestionRecord,
  getRitualStatus,
  getStampStatus,
  getWeeklyRecap,
  markRitualStep,
  msUntilNextLocalDay,
  normalizeReminderTime,
  pickMascotMood,
  recordQuestionAnswer,
  recordXpInLog,
  registerVisit,
  revertStampBonusLog,
  syncLogFromRing,
  toDayString,
} from './dailyRitual.js';
import {
  DEFAULT_QUESTION_LEVEL,
  examIdOfQuestionSource,
  getExamQuestionOfTheDay,
  getQuestionOfTheDay,
  normalizeQuestionLocale,
} from './dailyQuestion.js';
import { loadLessonItems } from './caseLessons.js';
import { getActiveMascotColor, mascotImageSrc } from './mascot.js';
import { MASCOT_COLOR_EVENT } from './mascotColor.js';

const MASCOT_MOODS = ['idle', 'happy', 'cheer', 'think', 'sleepy', 'wave', 'oops'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const RING_RADIUS = 27;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// アイコンはインライン SVG（Font Awesome の CDN に依存しない）。
const ICON = {
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="dh-flame-body" d="M12 1.5c.7 4.6 6.7 7.4 6.7 13.6a6.7 6.7 0 0 1-13.4 0c0-2.9 1.4-4.7 2.8-6.2.3 1.9 1.1 3 2.2 3.5-.5-4.1.2-7.9 1.7-10.9z"/><path class="dh-flame-core" d="M12 12.4c.5 2.1 3.1 3.2 3.1 5.8a3.1 3.1 0 0 1-6.2 0c0-2.3 2.2-3.3 3.1-5.8z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7z" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 2.2v2.6M12 19.2v2.6M2.2 12h2.6M19.2 12h2.6M5.1 5.1l1.8 1.8M17.1 17.1l1.8 1.8M5.1 18.9l1.8-1.8M17.1 6.9l1.8-1.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  sunset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 16a6.5 6.5 0 0 1 13 0z" fill="currentColor"/><path d="M2.5 16h19M6 20h12M12 4v2.6M4.6 8.2l1.8 1.8M19.4 8.2l-1.8 1.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M11 7H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z" fill="currentColor"/></svg>',
  gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 11h15v9h-15zM3 7.5h18V11H3zM12 7.5V20M12 7.5C10.4 3.6 6.3 4.9 7.6 7.5M12 7.5c1.6-3.9 5.7-2.6 4.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  question: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.4 9.6a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3 1-1.3 1.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.2" fill="currentColor"/></svg>',
  stamp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l-1 7.5 4 3v3H6v-3l4-3zM5 20.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10M4.5 6.5l1 1 2-2M4.5 12l1 1 2-2M4.5 17.5l1 1 2-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  review: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 1 2.4 5.5M4.5 18v-4.5H9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 5h11l-2.5 4 2.5 4H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.2C10.3 4.9 8 4.3 4.5 4.3v13.4c3.5 0 5.8.6 7.5 1.9M12 6.2c1.7-1.3 4-1.9 7.5-1.9v13.4c-3.5 0-5.8.6-7.5 1.9M12 6.2v13.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  diagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="6" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="15" y="3.5" width="6" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="15" y="14.5" width="6" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 12h3M12 6.5h3M12 17.5h3M12 6.5v11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

let root = null;
let hooks = {};
let els = {};
let initialised = false;
let countdownTimer = 0;
let mascotUnavailable = false;

/** このページ表示のあいだだけ持つ UI 状態（保存しない）。 */
const session = {
  day: '',
  firstVisitToday: false,
  firstVisitEver: false,
  lastAnswer: null,
  questionShownAt: 0,
  freezeHintOpen: false,
  calendarOpen: false,
  streakShown: null,
};

/** 直前に描いた内容の署名。同じなら DOM を作り直さない（フォーカスやアニメを保つため）。 */
let rendered = {};
let currentQuestion = null;

function now() {
  return new Date();
}

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function setText(el, text) {
  if (!el) return;
  const value = String(text ?? '');
  if (el.textContent !== value) el.textContent = value;
}

function setHidden(el, hidden) {
  if (!el) return;
  if (el.hidden !== Boolean(hidden)) el.hidden = Boolean(hidden);
}

function currentExamId() {
  try {
    return String(hooks.getExamId?.() || '');
  } catch {
    return '';
  }
}

function isRealExam(examId) {
  return Object.prototype.hasOwnProperty.call(EXAM_MOCK_CONFIG, examId);
}

/** 学習記録を紐づける試験 ID（「初めての方」表示中などは CLF-C02 に寄せる）。 */
function recordExamId() {
  const examId = currentExamId();
  return isRealExam(examId) ? examId : 'clf-c02';
}

function currentLevel() {
  const examId = currentExamId();
  return isRealExam(examId) ? EXAM_MOCK_CONFIG[examId].level : DEFAULT_QUESTION_LEVEL;
}

function displayName() {
  return getUserName() || t('daily.guestName');
}

function formatNumber(n) {
  try {
    return Number(n || 0).toLocaleString(getLocale());
  } catch {
    return String(n || 0);
  }
}

function formatDate(date, options) {
  try {
    return new Intl.DateTimeFormat(getLocale(), options).format(date);
  } catch {
    return toDayString(date);
  }
}

function dayStringToDate(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 曜日の表示名。narrow = 帯に並べる 1 文字（月 / M）、long = 読み上げ用（月曜日 / Monday）。 */
function weekdayName(day, width) {
  return formatDate(dayStringToDate(day), { weekday: width });
}

/**
 * XP 履歴（ダッシュボードの「最近の獲得」）に出す、デイリーハブ由来の reason の表示名。
 * デイリーハブのものでなければ空文字を返す。
 * @param {string} reason
 * @returns {string}
 */
export function dailyXpReasonLabel(reason) {
  switch (reason) {
    case DAILY_XP_REASONS.stamp: return t('daily.xpReasons.stamp');
    case DAILY_XP_REASONS.question: return t('daily.xpReasons.question');
    case DAILY_XP_REASONS.ritual: return t('daily.xpReasons.ritual');
    case DAILY_XP_REASONS.comeback: return t('daily.xpReasons.comeback');
    default: return '';
  }
}

// ─── 演出 ────────────────────────────────────────────────────

function restartAnimation(el, attr, value = 'true') {
  if (!el) return;
  el.removeAttribute(attr);
  // 属性を付け直してアニメーションを最初から再生する。
  void el.offsetWidth;
  el.setAttribute(attr, value);
}

function countUp(el, from, to) {
  if (!el) return;
  const start = Number(from);
  const end = Number(to);
  if (!Number.isFinite(start) || start === end || prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
    setText(el, String(end));
    return;
  }
  // 時刻ではなくフレーム数で進める（タブが止まっていても、時計が動かなくても必ず終わる）。
  const frames = 32;
  let frame = 0;
  const step = () => {
    frame += 1;
    const p = Math.min(1, frame / frames);
    const eased = 1 - (1 - p) ** 3;
    setText(el, String(Math.round(start + (end - start) * eased)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** カードの中で「+10 XP」を浮かせる。位置は絶対配置なのでレイアウトは動かない。 */
function floatXp(anchor, xp) {
  if (!anchor || !xp || prefersReducedMotion()) return;
  const card = anchor.closest('.dh-card');
  if (!card) return;
  const cardRect = card.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const chip = document.createElement('span');
  chip.className = 'dh-float';
  chip.setAttribute('aria-hidden', 'true');
  chip.textContent = t('daily.xpGain', { xp });
  chip.style.left = `${Math.max(8, rect.left - cardRect.left + rect.width / 2 - 34)}px`;
  chip.style.top = `${Math.max(4, rect.top - cardRect.top - 14)}px`;
  card.appendChild(chip);
  chip.setAttribute('data-run', 'true');
  window.setTimeout(() => chip.remove(), 1300);
}

function celebrate() {
  if (prefersReducedMotion()) return;
  try {
    hooks.launchConfetti?.();
  } catch {
    /* 演出の失敗は無視 */
  }
}

function announce(text) {
  if (!els.live) return;
  els.live.textContent = '';
  window.setTimeout(() => {
    if (els.live) els.live.textContent = text;
  }, 30);
}

// ─── 骨組み（ロケールごとに 1 回だけ作る） ─────────────────────

function template() {
  const steps = [
    { id: 'question', label: t('daily.ritual.steps.question'), action: t('daily.ritual.actions.question') },
    { id: 'practice', label: t('daily.ritual.steps.practice'), action: t('daily.ritual.actions.practice') },
    { id: 'explore', label: t('daily.ritual.steps.explore'), action: t('daily.ritual.actions.explore') },
  ];
  const stepsHtml = steps.map((s) => `
            <li class="dh-step" data-step="${s.id}" data-done="false">
              <button type="button" class="dh-step-btn" data-dh-action="step" data-step="${s.id}">
                <span class="dh-step-check" aria-hidden="true">${ICON.check}</span>
                <span class="dh-step-label">${escapeHtml(s.label)}<span class="dh-sr" data-step-state></span></span>
                <span class="dh-step-action" aria-hidden="true">${escapeHtml(s.action)}${ICON.chevron}</span>
              </button>
            </li>`).join('');

  return `
    <div class="dh-hero">
      <div class="dh-mascot" id="dhMascot" aria-hidden="true">
        <span class="dh-emblem" id="dhEmblem"></span>
        <img class="dh-mascot-img" id="dhMascotImg" alt="" width="96" height="96" decoding="async">
      </div>
      <div class="dh-hello">
        <p class="dh-eyebrow"><span class="dh-eyebrow-tag">${escapeHtml(t('daily.eyebrow'))}</span><span id="dhDate"></span></p>
        <h2 class="dh-greeting" id="dhGreeting" tabindex="-1"></h2>
        <p class="dh-subline" id="dhSubline"></p>
        <button type="button" class="dh-link dh-name-invite" id="dhNameInvite" data-dh-action="name" hidden>${escapeHtml(t('daily.nameInvite'))}</button>
      </div>
      <div class="dh-streak" id="dhStreak" data-state="off">
        <div class="dh-streak-main" id="dhStreakMain" role="img">
          <span class="dh-flame" aria-hidden="true">${ICON.flame}</span>
          <span class="dh-streak-num" id="dhStreakCount" aria-hidden="true">0</span>
          <span class="dh-streak-unit" aria-hidden="true">${escapeHtml(t('daily.streak.unit'))}</span>
        </div>
        <ol class="dh-week" id="dhWeek" aria-label="${escapeHtml(t('daily.week.label'))}"></ol>
        <div class="dh-streak-foot">
          <button type="button" class="dh-tickets" id="dhTickets" data-dh-action="tickets" aria-expanded="false" aria-controls="dhFreezeHint"></button>
          <span class="dh-streak-status" id="dhStreakStatus"></span>
        </div>
        <p class="dh-freeze-hint" id="dhFreezeHint" hidden></p>
      </div>
    </div>

    <nav class="dh-quick" id="dhQuick" aria-label="${escapeHtml(t('daily.quick.label'))}" hidden>
      <button type="button" class="dh-quick-btn" id="dhQuickLessons" data-dh-action="quick-lessons" hidden>
        <span class="dh-quick-icon" aria-hidden="true">${ICON.book}</span>
        <span class="dh-quick-text"><span class="dh-quick-title">${escapeHtml(t('daily.quick.lessons'))}</span><span class="dh-quick-note">${escapeHtml(t('daily.quick.lessonsNote'))}</span></span>
        <span class="dh-quick-go" aria-hidden="true">${ICON.chevron}</span>
      </button>
      <button type="button" class="dh-quick-btn" id="dhQuickDojo" data-dh-action="quick-dojo" hidden>
        <span class="dh-quick-icon" aria-hidden="true">${ICON.diagram}</span>
        <span class="dh-quick-text"><span class="dh-quick-title">${escapeHtml(t('daily.quick.dojo'))}</span><span class="dh-quick-note">${escapeHtml(t('daily.quick.dojoNote'))}</span></span>
        <span class="dh-quick-go" aria-hidden="true">${ICON.chevron}</span>
      </button>
    </nav>

    <section class="dh-recap" id="dhRecap" aria-labelledby="dhRecapTitle" hidden>
      <div class="dh-recap-head">
        <h3 class="dh-recap-title" id="dhRecapTitle">${escapeHtml(t('daily.recap.title'))}</h3>
        <span class="dh-recap-range" id="dhRecapRange"></span>
      </div>
      <button type="button" class="dh-icon-btn" data-dh-action="recap-dismiss" aria-label="${escapeHtml(t('daily.recap.dismiss'))}">${ICON.close}</button>
      <dl class="dh-recap-stats">
        <div class="dh-stat"><dt class="dh-stat-label">${escapeHtml(t('daily.recap.xp'))}</dt><dd class="dh-stat-value" id="dhRecapXp">0</dd></div>
        <div class="dh-stat"><dt class="dh-stat-label">${escapeHtml(t('daily.recap.questions'))}</dt><dd class="dh-stat-value" id="dhRecapQuestions">0</dd></div>
        <div class="dh-stat"><dt class="dh-stat-label">${escapeHtml(t('daily.recap.accuracy'))}</dt><dd class="dh-stat-value" id="dhRecapAccuracy">-</dd></div>
        <div class="dh-stat"><dt class="dh-stat-label">${escapeHtml(t('daily.recap.activeDays'))}</dt><dd class="dh-stat-value" id="dhRecapDays">0</dd></div>
      </dl>
      <div class="dh-recap-foot">
        <span>${escapeHtml(t('daily.recap.message'))}</span>
        <button type="button" class="dh-link" data-dh-action="share-week">${ICON.share}<span>${escapeHtml(t('daily.recap.share'))}</span></button>
      </div>
    </section>

    <div class="dh-body">
      <article class="dh-card dh-question" id="dhQuestion" aria-labelledby="dhQuestionTitle">
        <header class="dh-card-head">
          <h3 class="dh-card-title" id="dhQuestionTitle">${ICON.question}<span>${escapeHtml(t('daily.question.title'))}</span></h3>
          <span class="dh-chip" id="dhQuestionLevel"></span>
          <span class="dh-xp-pill" id="dhComebackChip" hidden>${escapeHtml(t('daily.question.comebackBonus', { xp: DAILY_XP.comeback }))}</span>
          <span class="dh-countdown">${ICON.clock}<span>${escapeHtml(t('daily.question.countdownLabel'))}</span><span class="dh-mono" id="dhCountdown">--:--:--</span></span>
        </header>
        <p class="dh-q-situation" id="dhQuestionSituation" hidden></p>
        <p class="dh-q-lead" id="dhQuestionLead" hidden></p>
        <p class="dh-q-text" id="dhQuestionText"></p>
        <div class="dh-choices" id="dhChoices" role="group" aria-labelledby="dhQuestionLead dhQuestionText"></div>
        <div class="dh-feedback" id="dhFeedback" hidden>
          <p class="dh-result" id="dhResult" role="status" tabindex="-1"></p>
          <p class="dh-explain"><span class="dh-explain-label">${escapeHtml(t('daily.question.explanation'))}</span><span id="dhExplanation"></span></p>
          <div class="dh-feedback-actions">
            <a class="dh-link" id="dhSource" target="_blank" rel="noopener noreferrer" data-xp-link="resource">${ICON.external}<span>${escapeHtml(t('daily.question.source'))}</span></a>
            <button type="button" class="dh-btn dh-btn-primary" id="dhNextStep" data-dh-action="next-step"><span>${escapeHtml(t('daily.question.next'))}</span>${ICON.arrow}</button>
          </div>
          <p class="dh-note">${escapeHtml(t('daily.question.answeredNote'))}</p>
        </div>
      </article>

      <div class="dh-side">
        <article class="dh-card dh-stamp" id="dhStamp" aria-labelledby="dhStampTitle">
          <header class="dh-card-head">
            <h3 class="dh-card-title" id="dhStampTitle">${ICON.stamp}<span>${escapeHtml(t('daily.stamp.title'))}</span></h3>
            <span class="dh-card-note" id="dhStampCount"></span>
          </header>
          <ol class="dh-stamps" id="dhStamps"></ol>
          <div class="dh-stamp-action">
            <button type="button" class="dh-btn dh-btn-primary dh-btn-block" id="dhStampBtn" data-dh-action="stamp" hidden>
              <span>${escapeHtml(t('daily.stamp.claim'))}</span><span class="dh-btn-xp" id="dhStampBtnXp"></span>
            </button>
          </div>
          <p class="dh-stamp-msg" id="dhStampMsg"></p>
        </article>

        <article class="dh-card dh-ritual" id="dhRitual" aria-labelledby="dhRitualTitle" data-complete="false" tabindex="-1">
          <header class="dh-ritual-head">
            <div class="dh-ring" id="dhRing" role="img">
              <svg viewBox="0 0 68 68" aria-hidden="true">
                <circle class="dh-ring-track" cx="34" cy="34" r="${RING_RADIUS}"></circle>
                <circle class="dh-ring-bar" id="dhRingBar" cx="34" cy="34" r="${RING_RADIUS}" stroke-dasharray="${RING_LENGTH.toFixed(2)}" stroke-dashoffset="${RING_LENGTH.toFixed(2)}"></circle>
              </svg>
              <span class="dh-ring-text" aria-hidden="true"><b id="dhRingDone">0</b>/<span id="dhRingTotal">3</span></span>
            </div>
            <div class="dh-ritual-heading">
              <h3 class="dh-card-title" id="dhRitualTitle">${escapeHtml(t('daily.ritual.title'))}</h3>
              <p class="dh-card-note">${escapeHtml(t('daily.ritual.bonusHint', { xp: DAILY_XP.ritualComplete }))}</p>
            </div>
          </header>
          <ul class="dh-steps" id="dhSteps">${stepsHtml}
          </ul>
          <div class="dh-complete" id="dhComplete" hidden>
            <p class="dh-complete-title"><span>${escapeHtml(t('daily.ritual.completeTitle'))}</span><span class="dh-xp-pill">${escapeHtml(t('daily.xpGain', { xp: DAILY_XP.ritualComplete }))}</span></p>
            <p class="dh-complete-body">${escapeHtml(t('daily.ritual.completeBody'))}</p>
            <button type="button" class="dh-link" data-dh-action="share-today">${ICON.share}<span>${escapeHtml(t('daily.share.today'))}</span></button>
          </div>
        </article>
      </div>
    </div>

    <footer class="dh-foot">
      <div class="dh-waiting" id="dhWaiting" hidden>
        <span class="dh-waiting-label">${escapeHtml(t('daily.waiting.label'))}</span>
        <span class="dh-waiting-items" id="dhWaitingItems"></span>
      </div>
      <div data-push-slot="hub" hidden></div>
      <div class="dh-secondary">
        <button type="button" class="dh-link" id="dhCalendarToggle" data-dh-action="calendar-toggle" aria-expanded="false" aria-controls="dhCalendarPanel">${ICON.calendar}<span>${escapeHtml(t('daily.calendar.open'))}</span></button>
      </div>
      <div class="dh-calendar" id="dhCalendarPanel" hidden></div>
    </footer>
    <p class="dh-sr" id="dhLive" role="status" aria-live="polite"></p>`;
}

function build() {
  if (!root) return;
  root.innerHTML = template();
  root.setAttribute('aria-labelledby', 'dhGreeting');
  const byId = (id) => root.querySelector(`#${id}`);
  els = {
    mascot: byId('dhMascot'),
    emblem: byId('dhEmblem'),
    mascotImg: byId('dhMascotImg'),
    date: byId('dhDate'),
    greeting: byId('dhGreeting'),
    subline: byId('dhSubline'),
    nameInvite: byId('dhNameInvite'),
    streak: byId('dhStreak'),
    streakMain: byId('dhStreakMain'),
    streakCount: byId('dhStreakCount'),
    week: byId('dhWeek'),
    tickets: byId('dhTickets'),
    streakStatus: byId('dhStreakStatus'),
    freezeHint: byId('dhFreezeHint'),
    quick: byId('dhQuick'),
    quickLessons: byId('dhQuickLessons'),
    quickDojo: byId('dhQuickDojo'),
    recap: byId('dhRecap'),
    recapRange: byId('dhRecapRange'),
    recapXp: byId('dhRecapXp'),
    recapQuestions: byId('dhRecapQuestions'),
    recapAccuracy: byId('dhRecapAccuracy'),
    recapDays: byId('dhRecapDays'),
    question: byId('dhQuestion'),
    questionLevel: byId('dhQuestionLevel'),
    comebackChip: byId('dhComebackChip'),
    countdown: byId('dhCountdown'),
    questionSituation: byId('dhQuestionSituation'),
    questionLead: byId('dhQuestionLead'),
    questionText: byId('dhQuestionText'),
    choices: byId('dhChoices'),
    feedback: byId('dhFeedback'),
    result: byId('dhResult'),
    explanation: byId('dhExplanation'),
    source: byId('dhSource'),
    nextStep: byId('dhNextStep'),
    stamp: byId('dhStamp'),
    stampCount: byId('dhStampCount'),
    stamps: byId('dhStamps'),
    stampBtn: byId('dhStampBtn'),
    stampBtnXp: byId('dhStampBtnXp'),
    stampMsg: byId('dhStampMsg'),
    ritual: byId('dhRitual'),
    ring: byId('dhRing'),
    ringBar: byId('dhRingBar'),
    ringDone: byId('dhRingDone'),
    ringTotal: byId('dhRingTotal'),
    steps: byId('dhSteps'),
    complete: byId('dhComplete'),
    waiting: byId('dhWaiting'),
    waitingItems: byId('dhWaitingItems'),
    calendarToggle: byId('dhCalendarToggle'),
    calendarPanel: byId('dhCalendarPanel'),
    live: byId('dhLive'),
  };
  rendered = {};
  session.streakShown = null;

  if (els.mascotImg) {
    els.mascotImg.addEventListener('load', () => els.mascot?.setAttribute('data-loaded', 'true'));
    // マスコット画像が無い / 読めないときは、時間帯のエンブレムをそのまま見せる。
    els.mascotImg.addEventListener('error', () => {
      mascotUnavailable = true;
      els.mascot?.setAttribute('data-loaded', 'false');
    });
  }

  renderCalendarControl(els.calendarPanel, 'hub');
  setHidden(els.calendarPanel, !session.calendarOpen);
  els.calendarToggle?.setAttribute('aria-expanded', session.calendarOpen ? 'true' : 'false');
  renderCalendarControl(document.getElementById('dailyCalendarSettings'), 'settings');
  syncQuickLinks();
}

// ─── 近道（ケースで学ぶ / アーキテクチャ道場） ───────────────────
// どちらもページの下のほうにあるので、「今日」のすぐ下から 1 タップで開けるようにする。
// それぞれの機能のカード（#lessonsEntry / #dojoEntry）があるときだけ出す。

function lessonsEntryButton() {
  const entry = document.getElementById('lessonsEntry');
  if (!entry || entry.hidden) return null;
  return entry.querySelector('[data-lessons-open="today"]') || entry.querySelector('[data-lessons-open="home"]');
}

function syncQuickLinks() {
  if (!els.quick) return;
  const lessons = document.getElementById('lessonsEntry');
  const hasLessons = Boolean(lessons && !lessons.hidden);
  const hasDojo = Boolean(document.getElementById('dojoEntry'));
  setHidden(els.quickLessons, !hasLessons);
  setHidden(els.quickDojo, !hasDojo);
  setHidden(els.quick, !hasLessons && !hasDojo);
}

function openLessonsFromHub() {
  const button = lessonsEntryButton();
  if (button) {
    button.click();
    return;
  }
  scrollToElement(document.getElementById('lessonsEntry'));
}

function openDojoFromHub() {
  window.dispatchEvent(new CustomEvent('asn:open-dojo', { detail: {} }));
}

// ─── 来訪の記録 ──────────────────────────────────────────────

function beginDay(today) {
  const { offsets } = getRecentDailyXp();
  const lastStudyIndex = offsets.findIndex((xp) => Number(xp) > 0);
  const lastStudyDay = lastStudyIndex >= 0 ? addDays(today, -lastStudyIndex) : '';
  const hasHistory = Number(getXpSummary().totalXp || 0) > 0;
  let visit = null;
  updateDailyState((state) => {
    visit = registerVisit(syncLogFromRing(state, { today, offsets }), today, { lastStudyDay, hasHistory });
    return visit.state;
  });
  session.day = today;
  session.firstVisitToday = Boolean(visit?.firstVisitToday);
  session.firstVisitEver = Boolean(visit?.firstVisitEver);
  session.lastAnswer = null;
  session.questionShownAt = Date.now();
}

// ─── 各ブロックの描画 ────────────────────────────────────────

function greetingText(dayPart, comebackActive, name) {
  if (comebackActive) return t('daily.greeting.comeback', { name });
  switch (dayPart) {
    case 'morning': return t('daily.greeting.morning', { name });
    case 'afternoon': return t('daily.greeting.afternoon', { name });
    case 'evening': return t('daily.greeting.evening', { name });
    default: return t('daily.greeting.night', { name });
  }
}

/**
 * あいさつを描く。「〇〇さん」（名前 + その後ろ）をひとかたまりにして、狭い画面で名前の
 * 途中で改行されないようにする。
 */
function renderGreeting(dayPart, comebackActive) {
  if (!els.greeting) return;
  const name = displayName();
  const sig = `${getLocale()}|${dayPart}|${comebackActive}|${name}`;
  if (rendered.greeting === sig) return;
  rendered.greeting = sig;

  const marker = '\u2063\u2063';
  const [before, after] = greetingText(dayPart, comebackActive, marker).split(marker);
  els.greeting.textContent = '';
  if (after === undefined) {
    els.greeting.textContent = greetingText(dayPart, comebackActive, name);
    return;
  }
  const unit = document.createElement('span');
  unit.className = 'dh-greeting-name';
  unit.textContent = `${name}${after}`;
  els.greeting.append(before, unit);
}

function sublineText({ ritual, comeback, streak, dayPart, questionAnswered }) {
  if (ritual.complete) return t('daily.subline.complete');
  if (comeback.active && !questionAnswered) {
    return comeback.daysAway > 0
      ? t('daily.subline.comebackDays', { days: comeback.daysAway })
      : t('daily.subline.comeback');
  }
  if (session.firstVisitEver && ritual.doneCount === 0) return t('daily.subline.firstEver');
  if (streak.atRisk && (dayPart === 'evening' || dayPart === 'night')) {
    return t('daily.subline.atRisk', { count: streak.current });
  }
  if (ritual.doneCount === 0) return t('daily.subline.start');
  return t('daily.subline.progress', { count: ritual.total - ritual.doneCount });
}

function emblemIcon(dayPart) {
  if (dayPart === 'night') return ICON.moon;
  if (dayPart === 'evening') return ICON.sunset;
  return ICON.sun;
}

function renderHero({ nowDate, state, streak, ritual, record }) {
  const dayPart = getDayPart(nowDate);
  if (root.getAttribute('data-daypart') !== dayPart) root.setAttribute('data-daypart', dayPart);
  if (rendered.emblem !== dayPart && els.emblem) {
    els.emblem.innerHTML = emblemIcon(dayPart);
    rendered.emblem = dayPart;
  }

  const comeback = {
    active: Boolean(state.comeback.day) && state.comeback.day === session.day,
    daysAway: state.comeback.daysAway,
  };
  setText(els.date, formatDate(nowDate, { month: 'long', day: 'numeric', weekday: 'short' }));
  renderGreeting(dayPart, comeback.active);
  setText(els.subline, sublineText({ ritual, comeback, streak, dayPart, questionAnswered: record.answered }));
  const named = Boolean(getUserName());
  // 名前を設定した直後は、消える「名前を設定する」ボタンの代わりにあいさつへフォーカスを移す。
  if (named && els.nameInvite && !els.nameInvite.hidden && document.activeElement === els.nameInvite) {
    els.greeting?.focus({ preventScroll: true });
  }
  setHidden(els.nameInvite, named);

  const mood = pickMascotMood({
    ritualComplete: ritual.complete,
    lastAnswer: session.lastAnswer,
    streakAtRisk: streak.atRisk,
    dayPart,
    firstVisitToday: session.firstVisitToday && ritual.doneCount === 0,
    doneCount: ritual.doneCount,
  });
  const color = getActiveMascotColor();
  if ((rendered.mood !== mood || rendered.mascotColor !== color) && els.mascot && els.mascotImg && MASCOT_MOODS.includes(mood)) {
    els.mascot.setAttribute('data-mood', mood);
    // 画像が無いと分かったあとは、気分が変わるたびに 404 を増やさない（エンブレムのまま）。
    if (!mascotUnavailable) els.mascotImg.setAttribute('src', mascotImageSrc(mood, color));
    rendered.mood = mood;
    rendered.mascotColor = color;
  }
}

function streakStatusText(streak) {
  if (streak.earnedFreezeToday) return t('daily.streak.statusEarned');
  if (streak.hadActivityToday) {
    return streak.current >= 2 ? t('daily.streak.statusDone') : t('daily.streak.statusStarted');
  }
  if (streak.protectedYesterday) return t('daily.streak.statusProtected');
  if (streak.atRisk) return t('daily.streak.statusAtRisk', { next: streak.current + 1 });
  return t('daily.streak.statusStart');
}

function weekDayAria(entry) {
  const day = weekdayName(entry.day, 'long');
  switch (entry.status) {
    case 'done': return t('daily.week.done', { day });
    case 'frozen': return t('daily.week.frozen', { day });
    case 'today': return t('daily.week.today', { day });
    default: return t('daily.week.missed', { day });
  }
}

function renderStreak(streak) {
  if (!els.streak) return;
  const stateName = streak.current > 0 ? (streak.hadActivityToday ? 'on' : 'risk') : 'off';
  if (els.streak.getAttribute('data-state') !== stateName) els.streak.setAttribute('data-state', stateName);

  const previous = session.streakShown;
  if (previous !== streak.current) {
    if (previous != null && streak.current > previous) {
      countUp(els.streakCount, previous, streak.current);
      restartAnimation(els.streak, 'data-bump');
    } else {
      setText(els.streakCount, String(streak.current));
    }
    session.streakShown = streak.current;
  }
  els.streakMain?.setAttribute('aria-label', t('daily.streak.aria', { count: streak.current }));

  const weekSig = streak.week.map((d) => `${d.day}:${d.status}`).join(',');
  if (rendered.week !== weekSig && els.week) {
    els.week.innerHTML = streak.week.map((entry) => {
      const icon = entry.status === 'done' ? ICON.check : entry.status === 'frozen' ? ICON.moon : '';
      return `<li class="dh-day" data-status="${entry.status}" data-today="${entry.isToday ? 'true' : 'false'}" aria-label="${escapeHtml(weekDayAria(entry))}"><span class="dh-day-dot" aria-hidden="true">${icon}</span><span class="dh-day-label" aria-hidden="true">${escapeHtml(weekdayName(entry.day, 'narrow'))}</span></li>`;
    }).join('');
    rendered.week = weekSig;
  }

  const ticketSig = `${streak.freezes}/${streak.maxFreezes}`;
  if (rendered.tickets !== ticketSig && els.tickets) {
    let html = '';
    for (let i = 0; i < streak.maxFreezes; i += 1) {
      html += `<span class="dh-ticket" data-on="${i < streak.freezes ? 'true' : 'false'}" aria-hidden="true">${ICON.moon}</span>`;
    }
    els.tickets.innerHTML = html;
    els.tickets.setAttribute('aria-label', t('daily.freeze.count', { count: streak.freezes, max: streak.maxFreezes }));
    els.tickets.setAttribute('title', t('daily.freeze.name'));
    rendered.tickets = ticketSig;
  }

  setText(els.streakStatus, streakStatusText(streak));
  const hint = streak.nextFreezeIn > 0
    ? `${t('daily.freeze.hint', { max: streak.maxFreezes })} ${t('daily.freeze.next', { days: streak.nextFreezeIn })}`
    : t('daily.freeze.hint', { max: streak.maxFreezes });
  setText(els.freezeHint, hint);
  setHidden(els.freezeHint, !session.freezeHintOpen);
  els.tickets?.setAttribute('aria-expanded', session.freezeHintOpen ? 'true' : 'false');
}

function renderStamp(state, { pop = false } = {}) {
  if (!els.stamps) return;
  const status = getStampStatus(state, session.day);
  const sig = `${status.filled}|${status.nextDay}|${status.claimable}|${status.claimedToday}`;
  if (rendered.stamp !== sig || pop) {
    els.stamps.innerHTML = status.rewards.map((xp, index) => {
      const day = index + 1;
      const done = day <= status.filled;
      const next = !done && status.claimable && day === status.nextDay;
      const stateName = done ? 'done' : next ? 'next' : 'open';
      const bonus = day === STAMP_CYCLE_LENGTH;
      const aria = done
        ? t('daily.stamp.slotDone', { day })
        : next
          ? t('daily.stamp.slotNext', { day, xp })
          : t('daily.stamp.slotOpen', { day, xp });
      const popAttr = pop && done && day === status.filled ? ' data-pop="true"' : '';
      return `<li class="dh-stamp-slot" data-state="${stateName}" data-day="${day}"${bonus ? ' data-bonus="true"' : ''}${popAttr} aria-label="${escapeHtml(aria)}">
          <span class="dh-stamp-face" aria-hidden="true">${bonus ? ICON.gift : day}<span class="dh-stamp-ink">${bonus ? ICON.gift : ICON.star}</span></span>
          <span class="dh-stamp-xp" aria-hidden="true">+${xp}</span>
        </li>`;
    }).join('');
    rendered.stamp = sig;
  }

  setText(els.stampCount, `${status.filled}/${STAMP_CYCLE_LENGTH}`);
  setHidden(els.stampBtn, !status.claimable);
  if (status.claimable) {
    setText(els.stampBtnXp, t('daily.xpGain', { xp: status.reward }));
    els.stampBtn?.setAttribute('data-attention', 'true');
  }

  let message;
  if (status.claimable) {
    message = status.restarted
      ? t('daily.stamp.restarted')
      : t('daily.stamp.hint', { xp: status.rewards[STAMP_CYCLE_LENGTH - 1] });
  } else if (status.filled >= STAMP_CYCLE_LENGTH) {
    message = t('daily.stamp.cycleDone');
  } else {
    const tomorrow = status.filled + 1;
    message = t('daily.stamp.tomorrow', { day: tomorrow, xp: status.rewards[tomorrow - 1] });
  }
  setText(els.stampMsg, message);
}

/** 試験 ID → その試験の問題。null は読み込み中、空の配列は読み込めなかったとき。 */
const examItems = new Map();

/** その試験の問題。まだ無ければ読み込みを始めて null を返し、届いたら描き直す。 */
function examQuestionItems(examId) {
  if (!examItems.has(examId)) {
    examItems.set(examId, null);
    loadLessonItems(examId).catch(() => []).then((items) => {
      examItems.set(examId, items || []);
      renderQuestion(loadDailyState());
    });
  }
  return examItems.get(examId);
}

/**
 * 今日出す 1 問。回答済みなら、答えたときと同じ問題を返す（あとで試験や言語を変えても変わらない）。
 * @returns {object|null|undefined} undefined は読み込み中
 */
function todaysQuestion(record) {
  const answeredFrom = record.answered ? record.level : '';
  const examId = answeredFrom ? examIdOfQuestionSource(answeredFrom) : currentExamId();
  const useExam = answeredFrom
    ? Boolean(examId)
    : isRealExam(examId) && normalizeQuestionLocale(getLocale()) === 'ja';
  if (useExam) {
    const items = examQuestionItems(examId);
    if (!items) return undefined;
    const q = getExamQuestionOfTheDay({ day: session.day, examId, items });
    if (q || answeredFrom) return q;
  }
  return getQuestionOfTheDay({ day: session.day, level: answeredFrom || currentLevel(), locale: getLocale() });
}

/** 試験ごとの問題で、何を聞いているか。判断の問題は問題文だけで分かるので出さない。 */
function questionLead(q) {
  if (q.variant === 'identify') return t('lessons.player.askIdentify');
  if (q.variant === 'statement') return t('lessons.player.askStatement');
  if (q.variant === 'principle') return t('lessons.player.askPrinciple');
  return '';
}

function renderQuestion(state, { pop = '' } = {}) {
  if (!els.choices) return;
  const record = getQuestionRecord(state, session.day);
  const q = todaysQuestion(record);
  currentQuestion = q || null;
  setHidden(els.questionSituation, !q?.situation);
  setText(els.questionSituation, q?.situation || '');
  const lead = q ? questionLead(q) : '';
  setHidden(els.questionLead, !lead);
  setText(els.questionLead, lead);

  if (!q) {
    setText(els.questionText, t(q === undefined ? 'common.loading' : 'daily.question.unavailable'));
    els.choices.innerHTML = '';
    setHidden(els.feedback, true);
    setHidden(els.questionLevel, true);
    setHidden(els.comebackChip, true);
    rendered.question = 'none';
    return;
  }

  // おかえりなさいボーナスがまだ受け取れるあいだは、問題の見出しに予告を出す。
  setHidden(els.comebackChip, !(state.comeback.day === session.day && !state.comeback.bonus && !record.answered));

  const sig = `${q.day}|${q.level}|${q.id}|${q.locale}|${record.answered ? record.choice : 'open'}`;
  if (rendered.question === sig && !pop) return;
  rendered.question = sig;

  setHidden(els.questionLevel, false);
  setText(els.questionLevel, q.sourceLevel);
  if (examIdOfQuestionSource(q.level)) els.questionLevel?.removeAttribute('title');
  else els.questionLevel?.setAttribute('title', t('daily.question.levelLabel', { level: q.sourceLevel }));
  setText(els.questionText, q.question);

  els.choices.innerHTML = q.choices.map((text, index) => {
    let result = '';
    let mark = '';
    if (record.answered) {
      if (index === q.correctIndex) {
        result = 'correct';
        mark = `${ICON.check}<span>${escapeHtml(t('daily.question.correctAnswer'))}</span>`;
      } else if (index === record.choice) {
        result = 'wrong';
        mark = `${ICON.cross}<span>${escapeHtml(t('daily.question.yourAnswer'))}</span>`;
      } else {
        result = 'dim';
      }
    }
    const popAttr = pop && record.answered && index === record.choice ? ` data-pop="${pop}"` : '';
    return `<button type="button" class="dh-choice" data-dh-action="answer" data-choice="${index}"${result ? ` data-result="${result}"` : ''}${popAttr}${record.answered ? ' disabled' : ''}>
        <span class="dh-choice-letter" aria-hidden="true">${LETTERS[index] || index + 1}</span>
        <span class="dh-choice-text"><span class="dh-sr">${LETTERS[index] || index + 1}. </span>${escapeHtml(text)}</span>
        <span class="dh-choice-mark">${mark}</span>
      </button>`;
  }).join('');

  setHidden(els.feedback, !record.answered);
  if (!record.answered) return;

  els.result?.setAttribute('data-result', record.correct ? 'correct' : 'wrong');
  if (els.result) {
    const headline = record.correct
      ? t('daily.question.correct')
      : t('daily.question.wrong', { letter: LETTERS[q.correctIndex] || '' });
    const comebackClaimed = state.comeback.day === session.day && state.comeback.bonus;
    els.result.innerHTML = `<span>${escapeHtml(headline)}</span><span class="dh-xp-pill">${escapeHtml(t('daily.xpGain', { xp: record.xp }))}</span>${comebackClaimed ? `<span class="dh-xp-pill">${escapeHtml(t('daily.question.comebackBonus', { xp: DAILY_XP.comeback }))}</span>` : ''}`;
  }
  setText(els.explanation, q.explanation);
  if (els.source) {
    if (q.reference) {
      els.source.setAttribute('href', q.reference);
      setHidden(els.source, false);
    } else {
      els.source.removeAttribute('href');
      setHidden(els.source, true);
    }
  }
  if (pop) restartAnimation(els.feedback, 'data-pop');
}

function renderRitual(state, { popStep = '', popComplete = false } = {}) {
  if (!els.steps) return;
  const ritual = getRitualStatus(state, session.day);
  for (const step of ritual.steps) {
    const li = els.steps.querySelector(`[data-step="${step.id}"]`);
    if (!li) continue;
    const done = step.done ? 'true' : 'false';
    if (li.getAttribute('data-done') !== done) li.setAttribute('data-done', done);
    const button = li.querySelector('.dh-step-btn');
    if (button && button.disabled !== step.done) {
      // 済んだステップのボタンは無効にする。フォーカスが乗っていたら見出し側へ逃がす。
      if (step.done && document.activeElement === button) els.ritual?.focus({ preventScroll: true });
      button.disabled = step.done;
    }
    setText(li.querySelector('[data-step-state]'), step.done ? ` (${t('daily.ritual.done')})` : '');
    if (popStep === step.id && step.done) restartAnimation(li, 'data-pop');
  }
  setText(els.ringDone, String(ritual.doneCount));
  setText(els.ringTotal, String(ritual.total));
  els.ring?.setAttribute('aria-label', t('daily.ritual.progressAria', { done: ritual.doneCount, total: ritual.total }));
  if (els.ringBar) {
    const offset = RING_LENGTH * (1 - ritual.doneCount / ritual.total);
    els.ringBar.setAttribute('stroke-dashoffset', offset.toFixed(2));
  }
  els.ritual?.setAttribute('data-complete', ritual.complete ? 'true' : 'false');
  setHidden(els.complete, !ritual.complete);
  if (popComplete && ritual.complete) restartAnimation(els.complete, 'data-pop');
}

function recentAnswers() {
  let history = [];
  try {
    history = getQuizHistory();
  } catch {
    history = [];
  }
  const out = [];
  for (const h of history) {
    const at = new Date(h?.answeredAt || '');
    if (Number.isNaN(at.getTime())) continue;
    out.push({ day: toDayString(at), isCorrect: Boolean(h.isCorrect) });
  }
  return out;
}

function renderRecap(state) {
  if (!els.recap) return;
  const recap = getWeeklyRecap(state, { today: session.day, answers: recentAnswers() });
  setHidden(els.recap, !recap.show);
  rendered.recapSummary = recap.show ? recap.summary : null;
  if (!recap.show) return;
  const { summary } = recap;
  const fmt = { month: 'numeric', day: 'numeric' };
  setText(els.recapRange, t('daily.recap.range', {
    from: formatDate(dayStringToDate(summary.weekStart), fmt),
    to: formatDate(dayStringToDate(summary.weekEnd), fmt),
  }));
  setText(els.recapXp, formatNumber(summary.xp));
  setText(els.recapQuestions, formatNumber(summary.questions));
  setText(els.recapAccuracy, summary.accuracy == null ? '-' : `${Math.round(summary.accuracy * 100)}%`);
  setText(els.recapDays, t('daily.recap.daysValue', { count: summary.activeDays }));
}

function dueReviewCount() {
  try {
    return getDueReviewSchedules().reduce((sum, s) => {
      const keys = Array.isArray(s?.questionKeys) ? s.questionKeys.length : 0;
      return sum + Math.max(1, keys);
    }, 0);
  } catch {
    return 0;
  }
}

function renderWaiting() {
  if (!els.waitingItems) return;
  const items = [];
  const examId = currentExamId();
  const real = isRealExam(examId);

  const reviews = dueReviewCount();
  if (reviews > 0) {
    const label = escapeHtml(t('daily.waiting.reviews', { count: reviews }));
    items.push(real
      ? `<button type="button" class="dh-pill" data-dh-action="waiting-reviews">${ICON.review}<span>${label}</span></button>`
      : `<span class="dh-pill">${ICON.review}<span>${label}</span></span>`);
  }

  let missionsLeft = 0;
  try {
    missionsLeft = getMissionsSummary().missions.filter((m) => m.period === 'daily' && !m.completed).length;
  } catch {
    missionsLeft = 0;
  }
  if (missionsLeft > 0) {
    const label = escapeHtml(t('daily.waiting.missions', { count: missionsLeft }));
    items.push(real
      ? `<button type="button" class="dh-pill" data-dh-action="waiting-missions">${ICON.flag}<span>${label}</span></button>`
      : `<span class="dh-pill">${ICON.flag}<span>${label}</span></span>`);
  }

  if (real) {
    let entry = null;
    try {
      entry = getExamDateEntry(examId);
    } catch {
      entry = null;
    }
    if (entry?.date && !entry.passed) {
      const { daysUntil } = describeExamSchedule(entry.date, now());
      const code = String(hooks.getExamCode?.(examId) || examId).toUpperCase();
      if (daysUntil === 0) {
        items.push(`<span class="dh-pill">${ICON.target}<span>${escapeHtml(t('daily.waiting.examToday', { exam: code }))}</span></span>`);
      } else if (daysUntil != null && daysUntil > 0) {
        items.push(`<span class="dh-pill">${ICON.target}<span>${escapeHtml(t('daily.waiting.exam', { exam: code, days: daysUntil }))}</span></span>`);
      }
    }
  }

  const html = items.join('');
  if (rendered.waiting !== html) {
    els.waitingItems.innerHTML = html;
    rendered.waiting = html;
  }
  setHidden(els.waiting, items.length === 0);
}

function tickCountdown() {
  if (!root) return;
  const nowDate = now();
  if (toDayString(nowDate) !== session.day) {
    refresh();
    return;
  }
  setText(els.countdown, formatCountdown(msUntilNextLocalDay(nowDate)));
}

/**
 * 保存されている状態を読み直して、ハブ全体を最新にする。何度呼んでもよい。
 * @param {{ popStamp?: boolean, popAnswer?: string, popStep?: string, popComplete?: boolean }} [fx]
 */
function refresh(fx = {}) {
  if (!root || !initialised) return;
  const nowDate = now();
  const today = toDayString(nowDate);
  if (today !== session.day) beginDay(today);

  // ストリークの確定（保存を伴う）を先に済ませてから、最新の状態を読む。
  const streak = getStreakInfo();
  const state = loadDailyState();
  const ritual = getRitualStatus(state, today);
  const record = getQuestionRecord(state, today);

  renderHero({ nowDate, state, streak, ritual, record });
  renderStreak(streak);
  renderRecap(state);
  renderQuestion(state, { pop: fx.popAnswer || '' });
  renderStamp(state, { pop: Boolean(fx.popStamp) });
  renderRitual(state, { popStep: fx.popStep || '', popComplete: Boolean(fx.popComplete) });
  renderWaiting();
  setText(els.countdown, formatCountdown(msUntilNextLocalDay(nowDate)));
}

/** `js/ui.js` から呼ぶ再描画（試験の切り替え・XP の変化・名前の変更のあと）。 */
export function refreshDailyHub() {
  try {
    refresh();
  } catch (err) {
    console.warn('[daily] refresh failed:', err);
  }
}

// ─── 操作 ────────────────────────────────────────────────────

function showMilestones(unlocked) {
  if (Array.isArray(unlocked) && unlocked.length) {
    try {
      hooks.onMilestones?.(unlocked);
    } catch {
      /* トーストの失敗は無視 */
    }
  }
}

function notifyProgress() {
  try {
    hooks.onProgress?.();
  } catch (err) {
    console.warn('[daily] progress hook failed:', err);
  }
}

function handleMission(missionRes) {
  try {
    hooks.onMissionResult?.(missionRes);
  } catch {
    /* トーストの失敗は無視 */
  }
}

/**
 * ルーティンのステップを完了にし、3 つそろったらボーナス XP・紙吹雪・マスコットの cheer。
 * @param {'question'|'practice'|'explore'} step
 * @returns {{ changed: boolean, bonusDue: boolean }}
 */
function completeStep(step) {
  const today = toDayString(now());
  let result = null;
  updateDailyState((state) => {
    result = markRitualStep(state, step, today);
    return result.state;
  });
  if (!result?.changed) return { changed: false, bonusDue: false };

  if (result.bonusDue) {
    // 「付与済み」は上の保存で確定済み。ここで失敗しても二重付与にはならない。
    const xpRes = addXp({ amount: DAILY_XP.ritualComplete, reason: DAILY_XP_REASONS.ritual });
    showMilestones(xpRes?.unlocked);
    trackEvent('daily_ritual_complete', { streak: getStreakInfo().current });
    announce(`${t('daily.ritual.completeTitle')} ${t('daily.xpGain', { xp: DAILY_XP.ritualComplete })}`);
    celebrate();
  }
  return { changed: true, bonusDue: Boolean(result.bonusDue) };
}

function markStepAndRefresh(step) {
  const { changed, bonusDue } = completeStep(step);
  if (!changed) return;
  if (bonusDue) notifyProgress();
  refresh({ popStep: step, popComplete: bonusDue });
}

function claimTodayStamp() {
  const today = toDayString(now());
  let result = null;
  updateDailyState((state) => {
    result = claimStamp(state, today);
    return result.state;
  });
  if (!result?.claimed) {
    refresh();
    return;
  }
  // スタンプ分の XP は「学習を伴わない XP」として記録済み（連続学習の判定から除く）。
  const xpRes = addXp({ amount: result.xp, reason: DAILY_XP_REASONS.stamp });
  if (!xpRes?.applied) {
    updateDailyState((state) => revertStampBonusLog(state, today, result.xp));
  }
  showMilestones(xpRes?.unlocked);
  trackEvent('daily_bonus_claim', { day: result.day, streak: getStreakInfo().current });
  announce(t('daily.live.stamp', { day: result.day, xp: result.xp }));
  notifyProgress();
  refresh({ popStamp: true });
  floatXp(els.stamps?.querySelector('[data-pop="true"]') || els.stampBtn, result.xp);
  if (result.cycleCompleted) celebrate();
}

function answerQuestion(choice) {
  const today = toDayString(now());
  const q = currentQuestion;
  if (!q || q.day !== today || !Number.isInteger(choice) || choice < 0 || choice >= q.choices.length) {
    refresh();
    return;
  }
  const correct = choice === q.correctIndex;
  let recorded = null;
  updateDailyState((state) => {
    recorded = recordQuestionAnswer(state, { today, level: q.level, choice, correct });
    return recorded.state;
  });
  if (!recorded?.recorded) {
    refresh();
    return;
  }
  session.lastAnswer = correct ? 'correct' : 'wrong';

  const xpRes = addXp({ amount: recorded.xp, reason: DAILY_XP_REASONS.question });
  showMilestones(xpRes?.unlocked);

  // 既存のミッション（クイズ回答 / 正解）にも数える。
  handleMission(recordMissionEvent('quiz'));
  if (correct) handleMission(recordMissionEvent('correct'));

  // クイズ履歴に残す（復習・「間違えた問題の解き直し」の対象になる）。
  const examId = recordExamId();
  const elapsedMs = session.questionShownAt ? Date.now() - session.questionShownAt : null;
  const sourceLabel = q.locale === 'ja' ? '出典' : 'Reference';
  try {
    addQuizResult({
      examId,
      domainId: null,
      taskId: '',
      isCorrect: correct,
      xpEarned: recorded.xp,
      question: [q.situation, questionLead(q), q.question].filter(Boolean).join('\n\n'),
      choices: q.choices.map((text, index) => `${LETTERS[index]}. ${text}`),
      correctIndex: q.correctIndex,
      explanation: q.reference ? `${q.explanation}\n\n${sourceLabel}: ${q.reference}` : q.explanation,
      userAnswer: choice,
      sessionId: `qotd_${today}`,
      mode: 'single',
      elapsedMs,
    });
  } catch {
    /* 履歴の保存に失敗しても回答自体は成立させる */
  }
  recordLearningEvent({
    type: 'question_answered',
    examId,
    mode: 'daily_question',
    questionId: `qotd:${q.id}`,
    isCorrect: correct,
    userAnswer: choice,
    elapsedMs,
  });
  trackEvent('daily_question_answered', { is_correct: correct, exam_id: examId });

  // おかえりなさいボーナス（3 日以上あいた日の 1 問目に一度だけ）。
  let comeback = null;
  updateDailyState((state) => {
    comeback = claimComebackBonus(state, today);
    return comeback.state;
  });
  if (comeback?.claimed) {
    const bonusRes = addXp({ amount: comeback.xp, reason: DAILY_XP_REASONS.comeback });
    showMilestones(bonusRes?.unlocked);
  }

  const { bonusDue } = completeStep('question');
  notifyProgress();
  refresh({ popAnswer: correct ? 'correct' : 'wrong', popStep: 'question', popComplete: bonusDue });
  floatXp(els.choices?.querySelector(`[data-choice="${choice}"]`), recorded.xp);
  try {
    els.result?.focus({ preventScroll: true });
  } catch {
    /* フォーカス移動の失敗は無視 */
  }
}

function scrollToElement(el) {
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  } catch {
    el.scrollIntoView();
  }
}

function hasReviewableHistory() {
  try {
    return getQuizHistory().some((h) => h && h.question);
  } catch {
    return false;
  }
}

function runStepAction(step) {
  if (step === 'question') {
    const first = els.choices?.querySelector('button:not([disabled])');
    scrollToElement(els.question);
    first?.focus({ preventScroll: true });
    return;
  }
  if (step === 'practice') {
    document.getElementById('dailyChallengeBtn')?.click();
    return;
  }
  // explore: 履歴があれば復習モーダル、無ければ学習リソースの一覧へ。
  if (isRealExam(currentExamId()) && hasReviewableHistory()) {
    document.getElementById('dashboardReviewBtn')?.click();
    return;
  }
  scrollToElement(document.getElementById('domainTabs') || document.getElementById('contentArea'));
}

function goToMissions() {
  const title = document.getElementById('missionsTitle');
  scrollToElement(title?.closest('[data-dash-card]') || document.getElementById('xpDashboard'));
  title?.focus({ preventScroll: true });
}

/**
 * シェア画面を開いてもらう。ここでは `asn:share-request` を送るだけで、画面を出すのは
 * シェア機能側（このイベントを受け取るリスナー）の役目。
 *
 * detail.type : 'today'（今日の学習ログ） | 'weekly'（先週のふりかえり）
 * detail.data : カードに載せられる数字（下の shareToday / shareWeek を参照）。自由入力は含まない。
 */
function requestShare(type, data) {
  window.dispatchEvent(new CustomEvent('asn:share-request', { detail: { type, data } }));
}

function shareToday() {
  const streak = getStreakInfo();
  const state = loadDailyState();
  const record = getQuestionRecord(state, session.day);
  const ritual = getRitualStatus(state, session.day);
  requestShare('today', {
    day: session.day,
    streak: streak.current,
    ritualDone: ritual.doneCount,
    ritualTotal: ritual.total,
    ritualComplete: ritual.complete,
    questionCorrect: record.answered ? record.correct : null,
  });
}

function shareWeek() {
  const summary = rendered.recapSummary;
  if (!summary) return;
  requestShare('weekly', {
    weekStart: summary.weekStart,
    weekEnd: summary.weekEnd,
    xp: summary.xp,
    questions: summary.questions,
    correct: summary.correct,
    accuracy: summary.accuracy,
    activeDays: summary.activeDays,
    // シェアカード（js/shareCard.js の weekly）は日別の配列から描く。同じ週の数字になるように渡す。
    days: Array.isArray(summary.days) ? summary.days.map((d) => ({ ...d })) : undefined,
  });
}

function completeDueReviews() {
  try {
    for (const schedule of getDueReviewSchedules()) completeReviewSchedule(schedule.id);
  } catch {
    /* 復習スケジュールの更新失敗は無視 */
  }
}

function onRootClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-dh-action]') : null;
  if (!target || !root.contains(target)) return;
  const action = target.getAttribute('data-dh-action');
  switch (action) {
    case 'answer':
      if (!target.hasAttribute('disabled')) answerQuestion(Number(target.getAttribute('data-choice')));
      break;
    case 'stamp':
      claimTodayStamp();
      break;
    case 'name':
      hooks.openUserModal?.();
      break;
    case 'step':
      runStepAction(target.getAttribute('data-step'));
      break;
    case 'next-step':
      document.getElementById('dailyChallengeBtn')?.click();
      break;
    case 'quick-lessons':
      openLessonsFromHub();
      break;
    case 'quick-dojo':
      openDojoFromHub();
      break;
    case 'share-today':
      shareToday();
      break;
    case 'share-week':
      shareWeek();
      break;
    case 'recap-dismiss':
      updateDailyState((state) => dismissWeeklyRecap(state, toDayString(now())));
      refresh();
      break;
    case 'tickets':
      session.freezeHintOpen = !session.freezeHintOpen;
      refresh();
      break;
    case 'calendar-toggle':
      session.calendarOpen = !session.calendarOpen;
      setHidden(els.calendarPanel, !session.calendarOpen);
      els.calendarToggle?.setAttribute('aria-expanded', session.calendarOpen ? 'true' : 'false');
      if (session.calendarOpen) els.calendarPanel?.querySelector('input')?.focus({ preventScroll: true });
      break;
    case 'waiting-reviews':
      document.getElementById('dashboardReviewBtn')?.click();
      // The count covers every exam, so show every exam and not only the open one.
      document.querySelector('#quizHistoryTabs [data-exam-tab=""]')?.click();
      break;
    case 'waiting-missions':
      goToMissions();
      break;
    default:
      break;
  }
}

/** 学習リソースを開く / 復習を見る操作を、ルーティンの 3 つ目として数える。 */
function onDocumentActivity(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (target.closest('a[data-xp-link][href]')) {
    markStepAndRefresh('explore');
    return;
  }
  if (target.closest('#quizHistoryList [data-session-id], #quizHistoryActions [data-action="retry-wrong"]')) {
    completeDueReviews();
    markStepAndRefresh('explore');
  }
}

// ─── カレンダー用リマインダー ────────────────────────────────

function reminderEvent(time, method) {
  let url = `${SITE_ORIGIN}/`;
  try {
    // 予定に入れるリンク。どの追加方法から戻ってきたかだけが分かる（個人は特定しない）。
    url = buildCampaignUrl('/', { channel: 'calendar', campaign: 'daily-reminder', content: method });
  } catch {
    url = `${SITE_ORIGIN}/`;
  }
  return {
    title: t('daily.calendar.eventTitle'),
    description: t('daily.calendar.eventDescription'),
    url,
    time: normalizeReminderTime(time),
    startDay: toDayString(now()),
    durationMinutes: 15,
  };
}

/**
 * カレンダーリマインダーの操作部品（時刻 + .ics + Google カレンダー）を container に描く。
 * ハブ内と設定モーダルの 2 か所で同じものを使う。
 * @param {?Element} container
 * @param {'hub'|'settings'} variant
 */
function renderCalendarControl(container, variant) {
  if (!container) return;
  const time = normalizeReminderTime(loadDailyState().reminder.time);
  const inputId = `dhCalTime-${variant}`;
  const title = variant === 'settings'
    ? `<p class="dh-cal-label">${escapeHtml(t('daily.calendar.open'))}</p>`
    : '';
  container.innerHTML = `
    <div class="dh-cal" data-dh-cal="${variant}">
      ${title}
      <div class="dh-cal-row">
        <label class="dh-cal-label" for="${inputId}">${escapeHtml(t('daily.calendar.timeLabel'))}</label>
        <input class="dh-cal-time" id="${inputId}" type="time" value="${time}" step="300" data-dh-cal-time>
      </div>
      <div class="dh-cal-row">
        <button type="button" class="dh-cal-btn" data-dh-cal-action="ics">${ICON.download}<span>${escapeHtml(t('daily.calendar.ics'))}</span></button>
        <button type="button" class="dh-cal-btn" data-dh-cal-action="google">${ICON.external}<span>${escapeHtml(t('daily.calendar.google'))}</span></button>
      </div>
      <p class="dh-cal-hint">${escapeHtml(t('daily.calendar.hint'))}</p>
      <p class="dh-cal-status" role="status"></p>
    </div>`;
}

function saveReminderTime(value) {
  const time = normalizeReminderTime(value);
  updateDailyState((state) => ({ ...state, reminder: { time } }));
  // もう一方（ハブ / 設定）の入力欄にも反映する。
  document.querySelectorAll('[data-dh-cal-time]').forEach((input) => {
    if (input.value !== time) input.value = time;
  });
  return time;
}

function downloadIcs(text) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'aws-study-daily-reminder.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function onCalendarClick(event) {
  const button = event.target instanceof Element ? event.target.closest('[data-dh-cal-action]') : null;
  if (!button) return;
  const control = button.closest('[data-dh-cal]');
  if (!control) return;
  const input = control.querySelector('[data-dh-cal-time]');
  const time = saveReminderTime(input?.value);
  const method = button.getAttribute('data-dh-cal-action');
  const details = reminderEvent(time, method);
  const status = control.querySelector('.dh-cal-status');

  if (method === 'ics') {
    downloadIcs(buildDailyReminderIcs({ ...details, now: now(), language: getLocale() }));
    setText(status, t('daily.calendar.done'));
  } else if (method === 'google') {
    window.open(buildGoogleCalendarUrl(details), '_blank', 'noopener,noreferrer');
    setText(status, t('daily.calendar.googleOpened'));
  } else {
    return;
  }
  trackEvent('calendar_reminder_add', { method });
}

function onCalendarChange(event) {
  const input = event.target instanceof Element ? event.target.closest('[data-dh-cal-time]') : null;
  if (input) saveReminderTime(input.value);
}

// ─── 初期化 ──────────────────────────────────────────────────

/**
 * デイリーハブを初期化する。`#dailyHub` が無ければ何もしない。2 回目以降の呼び出しは無視する。
 *
 * @param {object} [options]
 * @param {() => string} [options.getExamId] 選択中の試験 ID（'__beginner__' を含む）
 * @param {(examId: string) => string} [options.getExamCode] 表示用の試験コード（例: 'CLF-C02'）
 * @param {() => void} [options.onProgress] XP や回答数が変わったあとにダッシュボードを描き直す
 * @param {(unlocked: Array) => void} [options.onMilestones] 称号の解放トーストを出す
 * @param {(missionRes: object) => void} [options.onMissionResult] ミッション達成の反映
 * @param {() => void} [options.launchConfetti] 紙吹雪
 * @param {() => void} [options.openUserModal] ユーザー名の設定モーダルを開く
 */
export function initDailyHub(options = {}) {
  if (initialised) return;
  root = document.getElementById('dailyHub');
  if (!root) return;
  hooks = options && typeof options === 'object' ? options : {};
  initialised = true;

  build();
  root.addEventListener('click', onRootClick);
  document.addEventListener('click', onDocumentActivity);
  document.addEventListener('auxclick', onDocumentActivity);
  document.addEventListener('click', onCalendarClick);
  document.addEventListener('change', onCalendarChange);

  // XP が付与されるたびに日別ログへ記録する（週次ふりかえり用）。
  onXpAwarded(({ amount }) => {
    const today = toDayString(now());
    updateDailyState((state) => recordXpInLog(state, today, amount));
  });

  // クイズの 1 セットを終えた（ui.js が通知）→ ルーティンの 2 つ目。
  // ケースで学ぶの 1 セット、アーキテクチャ道場の 1 回も「演習 1 セット」に数える。
  window.addEventListener('asn:quiz-session-complete', () => markStepAndRefresh('practice'));
  window.addEventListener('asn:lesson-complete', () => markStepAndRefresh('practice'));
  window.addEventListener('asn:dojo-complete', () => markStepAndRefresh('practice'));

  // 近道は、それぞれのカードが出ているときだけ見せる（ケースで学ぶのカードは読み込み後に現れる）。
  const lessonsEntry = document.getElementById('lessonsEntry');
  if (lessonsEntry && typeof MutationObserver === 'function') {
    new MutationObserver(syncQuickLinks).observe(lessonsEntry, { attributes: true, attributeFilter: ['hidden'] });
  }

  onLocaleChange(() => {
    build();
    refresh();
  });

  document.addEventListener(MASCOT_COLOR_EVENT, () => refresh());

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });

  refresh();
  if (!prefersReducedMotion()) {
    root.setAttribute('data-enter', 'true');
    window.setTimeout(() => root?.removeAttribute('data-enter'), 1200);
  }
  root.setAttribute('data-ready', 'true');

  window.clearInterval(countdownTimer);
  countdownTimer = window.setInterval(tickCountdown, 1000);
}
