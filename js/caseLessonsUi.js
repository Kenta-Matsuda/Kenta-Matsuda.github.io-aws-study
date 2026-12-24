/**
 * ケースで学ぶ (case lessons) — DOM wiring.
 *
 * Renders three things from the logic in ./caseLessons.js:
 *   - the entry card (#lessonsEntry in index.html, above the domain tabs)
 *   - the "このタスクのケースで学ぶ（N）" button inside each roadmap task card
 *     (js/ui.js renders an empty <button data-lessons-task>, this module fills it)
 *   - the lesson modal: home (mastery, today's case, tasks) → player → summary
 *
 * Styles live in assets/lessons.css. Progress is kept in localStorage under
 * LESSON_STORAGE_KEY; nothing here needs an API key or the network beyond the
 * card file of the exam. See docs/issues/case-lessons.md.
 */

import { t, getLocale, onLocaleChange } from './i18n.js';
import { escapeHtml } from './utils.js';
import { addXp, recordMissionEvent } from './storage.js';
import { trackEvent } from './analytics.js';
import { recordLearningEvent } from './learningEvents.js';
import {
  LESSON_STORAGE_KEY,
  LESSON_SESSION_SIZE,
  LESSON_SESSION_MAX,
  TERM_MASK,
  loadLessonItems,
  normalizeLessonState,
  examProgress,
  applyLessonResult,
  masterySummary,
  masteryByTask,
  nextSession,
  optionsForAttempt,
  pickCaseOfTheDay,
  weakestTask,
  lessonDayKey,
} from './caseLessons.js';

const MODAL_ID = 'caseLessonsModal';
const ENTRY_ID = 'lessonsEntry';
const PITFALLS_SHOWN = 2;

const ctx = {
  ready: false,
  getExam: () => null,
  openModal: null,
  closeModal: null,
  onXp: null,
  onMission: null,
};

/** What the page currently shows (entry card and task buttons). */
let current = { examId: '', exam: null, items: [], loaded: false };
/** What the modal currently shows (may be another exam than the page's). */
let view = { token: 0, screen: 'home', examId: '', exam: null, items: [], session: null };
let modal = null;
let fallbackState = null;
let refreshQueued = false;

// ─── small helpers ──────────────────────────────────────────

const ICONS = {
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>',
  alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.5h.01"/>',
  external: '<path d="M14 5h5v5"/><path d="m19 5-8 8"/><path d="M19 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h4"/>',
  play: '<path d="M7 5.5v13l11-6.5z"/>',
  rotate: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4.5v4h4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18"/>',
  map: '<path d="M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5"/><path d="M15 6.5V20"/>',
};

function icon(name) {
  return `<svg class="lsn-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;
}

const esc = (value) => escapeHtml(value ?? '');

function safeCall(fn, ...args) {
  if (typeof fn !== 'function') return undefined;
  try {
    return fn(...args);
  } catch (err) {
    console.warn('[caseLessons] callback failed:', err);
    return undefined;
  }
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function localized(obj) {
  if (!obj) return '';
  if (getLocale() === 'ja') return obj.jpTitle || obj.title || '';
  return obj.title || obj.jpTitle || '';
}

function examFor(examId) {
  const exam = safeCall(ctx.getExam, examId);
  return exam && String(exam.id) === String(examId) ? exam : null;
}

function pageExam() {
  const exam = safeCall(ctx.getExam);
  return exam && exam.id ? exam : null;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

// ─── progress storage ───────────────────────────────────────

function readState() {
  // After a failed write the newest progress only exists in memory.
  if (fallbackState) return fallbackState;
  try {
    const raw = localStorage.getItem(LESSON_STORAGE_KEY);
    if (raw) return normalizeLessonState(JSON.parse(raw));
  } catch {
    // Storage blocked or unreadable: start empty.
  }
  return normalizeLessonState(null);
}

function writeState(state) {
  try {
    localStorage.setItem(LESSON_STORAGE_KEY, JSON.stringify(state));
    fallbackState = null;
  } catch {
    // Storage blocked or full: keep this visit's progress in memory.
    fallbackState = state;
  }
}

function todayInfo(items, examId, progress) {
  const today = pickCaseOfTheDay(items, { examId, now: new Date() });
  if (!today) return null;
  const done = today.itemIds.every((id) => progress[id]?.lastDay === today.dayKey);
  return { ...today, done };
}

// ─── entry card ─────────────────────────────────────────────

function renderEntry() {
  const el = document.getElementById(ENTRY_ID);
  if (!el) return;
  if (!current.examId || (current.loaded && !current.items.length)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const progress = examProgress(readState(), current.examId);
  const hasCases = current.items.some((item) => item.kind === 'case');
  const summary = masterySummary(current.items, progress);
  const today = current.loaded ? todayInfo(current.items, current.examId, progress) : null;
  const isCase = today?.kind === 'case';

  let pitch = '';
  if (current.loaded) pitch = hasCases ? t('lessons.pitch') : t('lessons.pitchCards');

  let todayHtml = `<p class="lsn-entry-today-text">${esc(t('lessons.loading'))}</p>`;
  let primaryLabel = '';
  if (today) {
    const meta = [`<span class="lsn-eyebrow">${esc(isCase ? t('lessons.today.label') : t('lessons.today.labelCard'))}</span>`];
    if (isCase) meta.push(`<span>${esc(t('lessons.today.decisions', { count: today.count }))}</span>`);
    if (today.done) meta.push(`<span class="lsn-done-chip">${icon('check')}${esc(t('lessons.today.done'))}</span>`);
    todayHtml = `
      <div class="lsn-entry-today-meta">${meta.join('')}</div>
      <p class="lsn-entry-today-text" lang="ja">${esc(today.headline)}</p>`;
    if (isCase) primaryLabel = today.done ? t('lessons.entry.reviewToday') : t('lessons.entry.startToday');
    else primaryLabel = today.done ? t('lessons.entry.reviewTodayCard') : t('lessons.entry.startTodayCard');
  }

  const progressHtml = current.loaded
    ? `
      <div class="lsn-entry-progress" role="img" aria-label="${esc(t('lessons.entry.progressAria', { mastered: summary.mastered, total: summary.total }))}">
        <span class="lsn-entry-progress-text">${esc(t('lessons.entry.progress', { mastered: summary.mastered, total: summary.total }))}</span>
        <span class="lsn-meter"><span style="width: ${summary.pct}%"></span></span>
      </div>`
    : '';

  el.innerHTML = `
    <div class="lsn-entry-card">
      <div class="lsn-entry-head">
        <span class="lsn-entry-icon" aria-hidden="true">${icon('book')}</span>
        <div class="lsn-entry-heading">
          <div class="lsn-entry-title-row">
            <h2 class="lsn-entry-title">${esc(t('lessons.title'))}</h2>
            <span class="lsn-badge">${esc(t('lessons.noKeyBadge'))}</span>
          </div>
          <p class="lsn-entry-pitch">${esc(pitch)}</p>
        </div>
        ${progressHtml}
      </div>
      <div class="lsn-entry-body">
        <div class="lsn-entry-today">${todayHtml}</div>
        <div class="lsn-entry-actions">
          ${today ? `<button type="button" class="lsn-btn lsn-btn-primary" data-lessons-open="today">${esc(primaryLabel)}${icon('arrowRight')}</button>` : ''}
          <button type="button" class="lsn-btn lsn-btn-outline" data-lessons-open="home">${esc(t('lessons.entry.openHome'))}</button>
        </div>
      </div>
      ${getLocale() === 'ja' ? '' : `<p class="lsn-entry-note">${esc(t('lessons.jaOnlyNotice'))}</p>`}
    </div>`;
  el.hidden = false;
}

function hydrateTaskButtons() {
  const counts = new Map();
  if (current.loaded) {
    for (const item of current.items) {
      for (const task of item.tasks) counts.set(task, (counts.get(task) || 0) + 1);
    }
  }
  for (const btn of document.querySelectorAll('#contentArea [data-lessons-task]')) {
    const count = counts.get(btn.getAttribute('data-lessons-task')) || 0;
    if (!count) {
      btn.hidden = true;
      continue;
    }
    const label = t('lessons.taskButton', { count });
    if (btn.dataset.lsnLabel !== label) {
      btn.innerHTML = `${icon('book')}<span>${esc(label)}</span>`;
      btn.dataset.lsnLabel = label;
    }
    btn.hidden = false;
  }
}

async function refresh() {
  const exam = pageExam();
  const examId = exam ? String(exam.id) : '';
  if (examId !== current.examId) {
    current = { examId, exam, items: [], loaded: false };
    renderEntry();
    if (!examId) return;
    const items = await loadLessonItems(examId);
    if (current.examId !== examId) return;
    current.items = items;
    current.loaded = true;
  } else {
    current.exam = exam;
  }
  renderEntry();
  hydrateTaskButtons();
}

function scheduleRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  Promise.resolve().then(() => {
    refreshQueued = false;
    refresh();
  });
}

// ─── modal shell ────────────────────────────────────────────

function ensureModal() {
  if (modal) return modal;
  const root = document.createElement('div');
  root.id = MODAL_ID;
  root.className = 'modal';
  root.setAttribute('data-backdrop-close', 'true');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'caseLessonsTitle');
  root.tabIndex = -1;
  root.innerHTML = `
    <div class="modal-content lsn-modal">
      <div class="lsn-modal-head">
        <h3 class="lsn-modal-title" id="caseLessonsTitle">${icon('book')}<span data-lsn-slot="title"></span><span class="lsn-exam-chip" data-lsn-slot="exam"></span></h3>
        <button type="button" class="lsn-icon-btn" data-close-modal="${MODAL_ID}" data-lsn-slot="close">${icon('x')}</button>
      </div>
      <div class="lsn-sr-only" data-lsn-slot="live" aria-live="polite"></div>
      <div class="lsn-modal-body" data-lsn-slot="body" tabindex="-1"></div>
    </div>`;
  document.body.appendChild(root);
  const slot = (name) => root.querySelector(`[data-lsn-slot="${name}"]`);
  modal = { root, title: slot('title'), exam: slot('exam'), close: slot('close'), live: slot('live'), body: slot('body') };
  modal.body.addEventListener('click', onBodyClick);
  return modal;
}

function isModalOpen() {
  return Boolean(modal && modal.root.style.display === 'block');
}

function showModal() {
  if (isModalOpen()) return;
  if (typeof ctx.openModal === 'function') ctx.openModal(modal.root);
  else modal.root.style.display = 'block';
}

function hideModal() {
  if (!modal) return;
  if (typeof ctx.closeModal === 'function') ctx.closeModal(modal.root);
  else modal.root.style.display = 'none';
}

function announce(message) {
  if (!modal) return;
  modal.live.textContent = '';
  window.setTimeout(() => {
    if (modal) modal.live.textContent = message;
  }, 30);
}

/** Paint the modal for the current screen. `fresh` = a new screen or item. */
function renderModal({ fresh = false } = {}) {
  if (!modal) return;
  modal.title.textContent = t('lessons.title');
  modal.exam.textContent = view.exam?.code || view.examId.toUpperCase();
  modal.close.setAttribute('aria-label', t('common.close'));

  let html = '';
  if (view.screen === 'loading') html = `<p class="lsn-state">${esc(t('lessons.loading'))}</p>`;
  else if (view.screen === 'empty') html = `<p class="lsn-state">${esc(t('lessons.empty'))}</p>`;
  else if (view.screen === 'player') html = playerHtml();
  else if (view.screen === 'summary') html = summaryHtml();
  else html = homeHtml();
  modal.body.innerHTML = html;

  if (fresh) {
    modal.root.scrollTop = 0;
    modal.body.focus({ preventScroll: true });
  }
}

function noticeHtml({ withSource = true } = {}) {
  const parts = [];
  if (withSource) parts.push(`<p class="lsn-notice">${icon('info')}<span>${esc(t('lessons.notice'))}</span></p>`);
  if (getLocale() !== 'ja') {
    parts.push(`<p class="lsn-notice lsn-notice-lang">${icon('globe')}<span>${esc(t('lessons.jaOnlyNotice'))}</span></p>`);
  }
  return parts.join('');
}

function ringHtml({ pct, num, unit, label, aria }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.min(100, Math.max(0, pct)) / 100);
  return `
    <div class="lsn-ring" role="img" aria-label="${esc(aria)}">
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle class="lsn-ring-track" cx="60" cy="60" r="${r}"></circle>
        <circle class="lsn-ring-value" cx="60" cy="60" r="${r}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
      </svg>
      <div class="lsn-ring-center" aria-hidden="true">
        <span class="lsn-ring-num">${esc(num)}<small>${esc(unit)}</small></span>
        <span class="lsn-ring-label">${esc(label)}</span>
      </div>
    </div>`;
}

// ─── home ───────────────────────────────────────────────────

function taskRowHtml(taskId, title, summary) {
  return `
    <li>
      <button type="button" class="lsn-task-row" data-lsn-act="task" data-task="${esc(taskId)}" aria-label="${esc(t('lessons.home.taskStartAria', { id: taskId, total: summary.total }))}">
        <span class="lsn-task-id" aria-hidden="true">${esc(taskId)}</span>
        <span class="lsn-task-title">${esc(title || t('lessons.taskLabel', { id: taskId }))}</span>
        <span class="lsn-task-go" aria-hidden="true">${icon('chevronRight')}</span>
        <span class="lsn-task-progress" aria-hidden="true">
          <span class="lsn-meter"><span style="width: ${summary.pct}%"></span></span>
          <span class="lsn-task-count">${esc(t('lessons.home.taskCount', { mastered: summary.mastered, total: summary.total }))}</span>
        </span>
      </button>
    </li>`;
}

function homeHtml() {
  const progress = examProgress(readState(), view.examId);
  const summary = masterySummary(view.items, progress);
  const byTask = masteryByTask(view.items, progress);
  const today = todayInfo(view.items, view.examId, progress);

  const stats = [
    [t('lessons.home.statTotal'), summary.total],
    [t('lessons.home.statSeen'), summary.seen],
    [t('lessons.home.statMastered'), summary.mastered],
    [t('lessons.home.statReview'), summary.review],
  ].map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');

  let todayHtml = '';
  if (today) {
    const isCase = today.kind === 'case';
    const meta = [`<span class="lsn-eyebrow">${esc(isCase ? t('lessons.today.label') : t('lessons.today.labelCard'))}</span>`];
    if (isCase) meta.push(`<span>${esc(t('lessons.today.decisions', { count: today.count }))}</span>`);
    if (today.done) meta.push(`<span class="lsn-done-chip">${icon('check')}${esc(t('lessons.today.done'))}</span>`);
    todayHtml = `
      <section class="lsn-today">
        <div class="lsn-today-main">
          <div class="lsn-today-meta">${meta.join('')}</div>
          <p class="lsn-today-headline" lang="ja">${esc(today.headline)}</p>
        </div>
        <button type="button" class="lsn-btn lsn-btn-outline" data-lsn-act="today">${esc(isCase ? t('lessons.today.start') : t('lessons.today.startCard'))}${icon('arrowRight')}</button>
      </section>`;
  }

  const listed = new Set();
  const domains = [];
  for (const domain of view.exam?.domains || []) {
    const rows = [];
    const domainItems = new Set();
    for (const task of domain.tasks || []) {
      const taskId = String(task.id);
      const taskSummary = byTask.get(taskId);
      if (!taskSummary) continue;
      listed.add(taskId);
      rows.push(taskRowHtml(taskId, localized(task), taskSummary));
      for (const item of view.items) if (item.tasks.includes(taskId)) domainItems.add(item);
    }
    if (!rows.length) continue;
    const domainSummary = masterySummary([...domainItems], progress);
    const color = /^#[0-9a-fA-F]{3,8}$/.test(String(domain.color || '')) ? domain.color : '';
    domains.push(`
      <div class="lsn-domain">
        <div class="lsn-domain-head">
          <span class="lsn-domain-chip"${color ? ` style="--lsn-domain: ${color}"` : ''}>${esc(t('lessons.domainLabel', { id: domain.id }))}</span>
          <h5 class="lsn-domain-title">${esc(localized(domain))}</h5>
          <span class="lsn-domain-count">${esc(t('lessons.home.taskCount', { mastered: domainSummary.mastered, total: domainSummary.total }))}</span>
        </div>
        <ul class="lsn-task-list">${rows.join('')}</ul>
      </div>`);
  }
  const rest = [...byTask.keys()].filter((taskId) => !listed.has(taskId)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (rest.length) {
    domains.push(`
      <div class="lsn-domain">
        ${domains.length ? `<div class="lsn-domain-head"><h5 class="lsn-domain-title">${esc(t('lessons.home.otherTasks'))}</h5></div>` : ''}
        <ul class="lsn-task-list">${rest.map((taskId) => taskRowHtml(taskId, '', byTask.get(taskId))).join('')}</ul>
      </div>`);
  }

  return `
    <div class="lsn-home">
      ${noticeHtml()}
      <section class="lsn-overview">
        ${ringHtml({
          pct: summary.pct,
          num: summary.pct,
          unit: '%',
          label: t('lessons.home.masteryLabel'),
          aria: t('lessons.home.masteryAria', { pct: summary.pct, mastered: summary.mastered, total: summary.total }),
        })}
        <div class="lsn-overview-main">
          <dl class="lsn-stats">${stats}</dl>
          <div class="lsn-overview-actions">
            <button type="button" class="lsn-btn lsn-btn-primary lsn-btn-lg" data-lsn-act="quick">${icon('play')}${esc(t('lessons.home.quickStart'))}</button>
            ${summary.review ? `<button type="button" class="lsn-btn lsn-btn-outline" data-lsn-act="review">${icon('rotate')}${esc(t('lessons.home.review', { count: summary.review }))}</button>` : ''}
          </div>
          <p class="lsn-hint">${esc(t('lessons.home.quickHint'))}</p>
        </div>
      </section>
      ${todayHtml}
      <section class="lsn-tasks">
        <h4 class="lsn-section-title">${esc(t('lessons.home.tasksHeading'))}</h4>
        ${domains.join('')}
      </section>
    </div>`;
}

// ─── player ─────────────────────────────────────────────────

function currentItem() {
  const session = view.session;
  return session ? session.items[session.index] : null;
}

function kindLabel(kind) {
  if (kind === 'case') return t('lessons.kind.case');
  if (kind === 'framework') return t('lessons.kind.framework');
  return t('lessons.kind.concept');
}

function chipsHtml(item) {
  const chips = [`<li class="lsn-chip lsn-chip-kind">${esc(kindLabel(item.kind))}</li>`];
  if (item.topic) chips.push(`<li class="lsn-chip" lang="ja">${esc(item.topic)}</li>`);
  for (const tag of item.tags) chips.push(`<li class="lsn-chip" lang="ja">${esc(tag)}</li>`);
  for (const task of item.tasks) chips.push(`<li class="lsn-chip">${esc(t('lessons.taskLabel', { id: task }))}</li>`);
  return `<ul class="lsn-chips">${chips.join('')}</ul>`;
}

function bulletsHtml(list) {
  return `<ul class="lsn-bullets">${list.map((value) => `<li>${esc(value)}</li>`).join('')}</ul>`;
}

function definitionHtml(item, revealed) {
  if (!item.promptSegments) return esc(item.prompt);
  return item.promptSegments
    .map((segment) => {
      if (!segment.term) return esc(segment.text);
      return revealed
        ? `<span class="lsn-term-reveal">${esc(segment.text)}</span>`
        : `<span class="lsn-mask">${esc(TERM_MASK)}</span>`;
    })
    .join('');
}

function questionHtml(item, step) {
  const answered = step.answered;
  if (item.kind === 'case') {
    const { context, constraints } = item.situation;
    const situation = context || constraints.length
      ? `
        <section class="lsn-situation">
          <h4 class="lsn-label">${esc(t('lessons.player.situation'))}</h4>
          ${context ? `<p class="lsn-prose">${esc(context)}</p>` : ''}
          ${constraints.length ? `<h5 class="lsn-sublabel">${esc(t('lessons.player.constraints'))}</h5>${bulletsHtml(constraints)}` : ''}
        </section>`
      : '';
    return `
      ${situation}
      <section class="lsn-question">
        <h4 class="lsn-label">${esc(t('lessons.player.decision'))}</h4>
        <p class="lsn-question-text" id="lsnQuestion">${esc(item.prompt)}</p>
        ${item.mode === 'reveal' && !answered ? `<p class="lsn-hint">${esc(t('lessons.player.askRevealDecision'))}</p>` : ''}
      </section>`;
  }
  if (item.variant === 'identify') {
    return `
      <section class="lsn-question">
        <p class="lsn-question-lead" id="lsnQuestion">${esc(t('lessons.player.askIdentify'))}</p>
        <p class="lsn-definition">${definitionHtml(item, answered)}</p>
        ${item.promptSegments && !answered ? `<p class="lsn-hint">${esc(t('lessons.player.maskHint', { mask: TERM_MASK }))}</p>` : ''}
      </section>`;
  }
  let lead = t('lessons.player.askRecall');
  if (item.variant === 'statement') lead = t('lessons.player.askStatement');
  else if (item.variant === 'principle') lead = t('lessons.player.askPrinciple');
  return `
    <section class="lsn-question">
      <p class="lsn-question-lead">${esc(lead)}</p>
      <p class="lsn-question-text" id="lsnQuestion">${esc(item.prompt)}</p>
    </section>`;
}

function optionsHtml(item, step) {
  if (!step.answered) {
    const buttons = step.options
      .map((option, index) => `
        <li>
          <button type="button" class="lsn-option" data-lsn-option="${esc(option.key)}">
            <span class="lsn-option-key" aria-hidden="true">${index + 1}</span>
            <span class="lsn-option-main"><span class="lsn-option-text">${esc(option.text)}</span></span>
          </button>
        </li>`)
      .join('');
    return `
      <ol class="lsn-options" aria-labelledby="lsnQuestion">${buttons}</ol>
      <p class="lsn-key-hint">${esc(t('lessons.player.keyHint'))}</p>`;
  }

  const rows = step.options
    .map((option, index) => {
      const picked = option.key === step.pickedKey;
      const tags = [];
      let state = 'is-other';
      let key = String(index + 1);
      if (option.correct) {
        state = 'is-correct';
        key = icon('check');
        let label = t('lessons.feedback.tagAnswer');
        if (option.role === 'chosen') label = t('lessons.feedback.tagChosen');
        else if (option.role === 'definition' || option.role === 'summary') label = t('lessons.feedback.tagCorrect');
        tags.push(`<span class="lsn-tag lsn-tag-ok">${esc(label)}</span>`);
      } else if (picked) {
        state = 'is-wrong';
        key = icon('x');
      }
      if (picked) tags.push(`<span class="lsn-tag lsn-tag-you">${esc(t('lessons.feedback.tagYours'))}</span>`);

      let why = '';
      if (!option.correct) {
        let label = t('lessons.feedback.rejectedWhy');
        if (option.role === 'confusable') label = t('lessons.feedback.confusableWhy');
        else if (option.role === 'misconception') label = t('lessons.feedback.misconception');
        if (option.why) {
          why = `<p class="lsn-option-why"><span class="lsn-why-label">${esc(label)}</span>${esc(option.why)}</p>`;
        } else if (option.role === 'misconception') {
          // Framework cards list misconceptions without a reason: label it, add nothing.
          tags.push(`<span class="lsn-tag lsn-tag-note">${esc(label)}</span>`);
        }
      }
      return `
        <li class="lsn-option ${state}">
          <span class="lsn-option-key" aria-hidden="true">${key}</span>
          <div class="lsn-option-main">
            ${tags.length ? `<div class="lsn-option-tags">${tags.join('')}</div>` : ''}
            <p class="lsn-option-text">${esc(option.correct && option.fullText ? option.fullText : option.text)}</p>
            ${why}
          </div>
        </li>`;
    })
    .join('');
  return `<ol class="lsn-options">${rows}</ol>`;
}

function revealHtml(item, step) {
  if (step.answered) return '';
  if (!step.revealed) {
    return `
      <div class="lsn-reveal">
        <button type="button" class="lsn-btn lsn-btn-primary" data-lsn-act="reveal">${esc(t('lessons.player.showAnswer'))}</button>
      </div>`;
  }
  return `
    <div class="lsn-reveal">
      <h4 class="lsn-label">${esc(t('lessons.feedback.answerLabel'))}</h4>
      <p class="lsn-prose">${esc(item.answer)}</p>
      <p class="lsn-hint">${esc(t('lessons.player.selfRate'))}</p>
      <div class="lsn-reveal-actions">
        <button type="button" class="lsn-btn lsn-btn-outline" data-lsn-act="rate" data-rate="unsure">${esc(t('lessons.player.unsure'))}</button>
        <button type="button" class="lsn-btn lsn-btn-primary" data-lsn-act="rate" data-rate="knew">${esc(t('lessons.player.knew'))}</button>
      </div>
    </div>`;
}

function resultHtml(item, step) {
  if (!step.answered) return '';
  let label = step.correct ? t('lessons.feedback.correct') : t('lessons.feedback.wrong');
  if (item.mode === 'reveal') label = step.correct ? t('lessons.feedback.knew') : t('lessons.feedback.unsure');
  return `
    <p class="lsn-result">
      ${icon(step.correct ? 'check' : 'x')}<span>${esc(label)}</span>
      ${step.xp > 0 ? `<span class="lsn-xp-chip">${esc(t('lessons.feedback.xp', { xp: step.xp }))}</span>` : ''}
    </p>`;
}

function notesHtml(notes, role, heading) {
  const list = notes.filter((note) => note.role === role);
  if (!list.length) return '';
  return `
    <section class="lsn-block">
      <h4 class="lsn-label">${esc(heading)}</h4>
      <ul class="lsn-notes">${list.map((note) => `
        <li>
          <p class="lsn-note-text">${esc(note.text)}</p>
          ${note.why ? `<p class="lsn-note-why">${esc(note.why)}</p>` : ''}
        </li>`).join('')}</ul>
    </section>`;
}

function sourceHtml(source) {
  const meta = [];
  const host = hostOf(source.url);
  if (host) meta.push(`<span>${esc(host)}</span>`);
  if (source.publishedAt) meta.push(`<span>${esc(t('lessons.source.published', { date: source.publishedAt }))}</span>`);
  if (source.verifiedAt) meta.push(`<span>${esc(t('lessons.source.accessed', { date: source.verifiedAt }))}</span>`);
  if (source.archived) meta.push(`<span>${esc(t('lessons.source.archived'))}</span>`);
  const link = (url, label) => `<a class="lsn-source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(t('lessons.source.newTab'))}">${esc(label)}${icon('external')}</a>`;
  const extra = [];
  if (source.urlJa && source.urlJa !== source.url) extra.push(link(source.urlJa, t('lessons.source.ja')));
  if (source.urlEn && source.urlEn !== source.url) extra.push(link(source.urlEn, t('lessons.source.en')));
  return `
    <footer class="lsn-source">
      <h4 class="lsn-label">${esc(t('lessons.source.label'))}</h4>
      <div>${link(source.url, source.title)}</div>
      ${extra.length ? `<div class="lsn-source-meta">${extra.join('')}</div>` : ''}
      ${meta.length ? `<p class="lsn-source-meta">${meta.join('')}</p>` : ''}
      ${source.note ? `<p class="lsn-source-note"><span>${esc(t('lessons.source.note'))}</span>${esc(source.note)}</p>` : ''}
    </footer>`;
}

function afterHtml(item, step) {
  if (!step.answered) return '';
  const blocks = [];

  if (item.kind === 'case') {
    blocks.push(`
      <section class="lsn-block lsn-explain">
        <h4 class="lsn-label">${esc(t('lessons.feedback.whyCase'))}</h4>
        ${item.mode === 'reveal' ? `<p class="lsn-term-line">${esc(item.answer)}</p>` : ''}
        ${item.explanation !== item.answer ? `<p class="lsn-prose">${esc(item.explanation)}</p>` : ''}
      </section>`);
  } else if (item.variant !== 'identify') {
    // The option showed the opening sentence; the block adds the rest. A
    // one-sentence definition would only repeat it.
    const shown = step.options.find((option) => option.correct)?.text || '';
    if (item.explanation.replace(/。$/, '') !== shown) {
      blocks.push(`
        <section class="lsn-block lsn-explain">
          <h4 class="lsn-label">${esc(item.kind === 'framework' ? t('lessons.feedback.whyFramework') : t('lessons.feedback.whyConcept'))}</h4>
          <p class="lsn-term-line">${esc(item.term)}</p>
          <p class="lsn-prose">${esc(item.explanation)}</p>
        </section>`);
    }
  }

  blocks.push(notesHtml(item.notes, 'misconception', t('lessons.feedback.notesMisconception')));
  blocks.push(notesHtml(item.notes, 'confusable', t('lessons.feedback.notesConfusable')));

  if (item.pitfalls.length) {
    const top = step.pitfallsTop;
    const rest = item.pitfalls.map((p) => p.text).filter((value) => !top.includes(value));
    blocks.push(`
      <section class="lsn-block lsn-pitfalls">
        <h4 class="lsn-label">${icon('alert')}${esc(t('lessons.feedback.pitfalls'))}</h4>
        ${top.length ? bulletsHtml(top) : ''}
        ${rest.length ? `<details><summary>${esc(top.length ? t('lessons.feedback.pitfallsMore', { count: rest.length }) : t('lessons.feedback.pitfallsAll', { count: rest.length }))}</summary>${bulletsHtml(rest)}</details>` : ''}
      </section>`);
  }

  if (item.services.length) {
    blocks.push(`
      <section class="lsn-block">
        <h4 class="lsn-label">${esc(t('lessons.feedback.services'))}</h4>
        <ul class="lsn-chips">${item.services.map((service) => `<li class="lsn-chip">${esc(service)}</li>`).join('')}</ul>
      </section>`);
  }

  blocks.push(sourceHtml(item.source));
  return `<div class="lsn-after">${blocks.join('')}</div>`;
}

function playerHtml() {
  const session = view.session;
  const item = currentItem();
  if (!session || !item) return '';
  const step = session.step;
  const total = session.items.length;
  const dots = session.items
    .map((_, index) => {
      const result = session.results[index];
      let state = '';
      if (result) state = result.correct ? ' is-correct' : ' is-wrong';
      else if (index === session.index) state = ' is-current';
      return `<span class="lsn-dot${state}"></span>`;
    })
    .join('');
  const last = session.index === total - 1;

  return `
    <div class="lsn-player" data-lsn-item="${esc(item.id)}" data-lsn-answered="${step.answered ? 'true' : 'false'}">
      <div class="lsn-player-bar">
        <button type="button" class="lsn-btn lsn-btn-ghost" data-lsn-act="home">${icon('arrowLeft')}${esc(t('lessons.player.back'))}</button>
        <div class="lsn-dots" role="img" aria-label="${esc(t('lessons.player.progressAria', { current: session.index + 1, total }))}">${dots}</div>
        <span class="lsn-counter" aria-hidden="true">${esc(t('lessons.player.progress', { current: session.index + 1, total }))}</span>
      </div>
      ${noticeHtml({ withSource: false })}
      <article class="lsn-item" lang="ja">
        ${chipsHtml(item)}
        ${questionHtml(item, step)}
        ${item.mode === 'choice' ? optionsHtml(item, step) : revealHtml(item, step)}
        ${afterHtml(item, step)}
      </article>
      ${step.answered ? `
        <div class="lsn-player-foot ${step.correct ? 'is-correct' : 'is-wrong'}">
          ${resultHtml(item, step)}
          <button type="button" class="lsn-btn lsn-btn-primary lsn-btn-lg" data-lsn-act="next">${esc(last ? t('lessons.player.finish') : t('lessons.player.next'))}${icon('arrowRight')}</button>
        </div>` : ''}
    </div>`;
}

function enterItem() {
  const session = view.session;
  const item = currentItem();
  if (!item) return;
  const entry = examProgress(readState(), view.examId)[item.id];
  session.step = {
    options: item.mode === 'choice' ? optionsForAttempt(item, entry?.seen || 0) : [],
    answered: false,
    revealed: false,
    pickedKey: null,
    correct: null,
    xp: 0,
    pitfallsTop: [],
  };
  renderModal({ fresh: true });
}

function startSession({ taskId = '', mode = 'default', startItemId = '', itemIds = null } = {}) {
  const progress = examProgress(readState(), view.examId);
  const startItem = startItemId ? view.items.find((item) => item.id === startItemId) : null;
  // Opening one item studies its whole case (and nothing else).
  const size = startItem
    ? Math.min(LESSON_SESSION_MAX, view.items.filter((item) => item.groupId === startItem.groupId).length)
    : LESSON_SESSION_SIZE;
  const items = nextSession({
    items: view.items,
    progress,
    taskId: taskId || undefined,
    mode,
    startItemId: startItem ? startItem.id : undefined,
    itemIds: itemIds || undefined,
    size,
    now: new Date(),
  });
  if (!items.length) {
    showHome();
    return;
  }
  view.session = { scope: { taskId, mode }, items, index: 0, results: [], step: null, shownPitfalls: new Set(), completed: false };
  view.screen = 'player';
  enterItem();
}

function showHome() {
  view.session = null;
  view.screen = 'home';
  renderModal({ fresh: true });
}

function commitAnswer({ correct, pickedKey = null }) {
  const session = view.session;
  const item = currentItem();
  const step = session?.step;
  if (!item || !step || step.answered) return;

  const { state, xp } = applyLessonResult(readState(), {
    examId: view.examId,
    itemId: item.id,
    correct,
    now: new Date(),
  });
  writeState(state);

  let gained = 0;
  if (xp.amount > 0) {
    const result = addXp({ examId: view.examId, amount: xp.amount, reason: 'lesson' });
    if (result?.applied) gained = Number(result.amountApplied || 0);
    safeCall(ctx.onXp, result);
  }
  // A choice item is a quiz question for the local missions; a self-rated
  // reveal card is not.
  if (item.mode === 'choice') {
    safeCall(ctx.onMission, recordMissionEvent('quiz'));
    if (correct) safeCall(ctx.onMission, recordMissionEvent('correct'));
    recordLearningEvent({
      type: 'question_answered',
      examId: view.examId,
      mode: 'lesson',
      taskId: item.tasks[0],
      unitId: item.id,
      cardId: item.cardId,
      isCorrect: correct,
    });
  }
  trackEvent('lesson_item_answered', { exam_id: view.examId, is_correct: correct });

  // Pitfalls belong to the whole case: show ones this session has not shown
  // yet (most related to this decision first) and fold the rest away.
  const fresh = item.pitfalls.map((p) => p.text).filter((value) => !session.shownPitfalls.has(value));
  step.pitfallsTop = fresh.slice(0, PITFALLS_SHOWN);
  for (const value of step.pitfallsTop) session.shownPitfalls.add(value);

  step.answered = true;
  step.correct = correct;
  step.pickedKey = pickedKey;
  step.xp = gained;
  session.results[session.index] = { itemId: item.id, correct, xp: gained };

  renderModal();
  renderEntry();
  let message = correct ? t('lessons.feedback.correct') : t('lessons.feedback.wrong');
  if (item.mode === 'reveal') message = correct ? t('lessons.feedback.knew') : t('lessons.feedback.unsure');
  announce(gained > 0 ? `${message} ${t('lessons.feedback.xp', { xp: gained })}` : message);
  modal.body.querySelector('[data-lsn-act="next"]')?.focus({ preventScroll: true });
}

function chooseOption(key) {
  const step = view.session?.step;
  if (!step || step.answered) return;
  const option = step.options.find((o) => o.key === key);
  if (!option) return;
  commitAnswer({ correct: Boolean(option.correct), pickedKey: option.key });
}

function revealAnswer() {
  const step = view.session?.step;
  if (!step || step.answered || step.revealed) return;
  step.revealed = true;
  renderModal();
  modal.body.querySelector('[data-rate="knew"]')?.focus({ preventScroll: true });
}

function goNext() {
  const session = view.session;
  if (!session?.step?.answered) return;
  if (session.index < session.items.length - 1) {
    session.index += 1;
    enterItem();
    return;
  }
  finishSession();
}

// ─── summary ────────────────────────────────────────────────

function finishSession() {
  const session = view.session;
  if (!session) return;
  view.screen = 'summary';
  if (!session.completed) {
    session.completed = true;
    const total = session.results.length;
    const correct = session.results.filter((r) => r.correct).length;
    trackEvent('lesson_session_complete', {
      exam_id: view.examId,
      total,
      accuracy_pct: total ? Math.round((correct / total) * 100) : 0,
    });
    recordLearningEvent({ type: 'set_completed', examId: view.examId, mode: 'lesson', score: total ? correct / total : 0, total });
    window.dispatchEvent(new CustomEvent('asn:lesson-complete', { detail: { examId: view.examId, correct, total } }));
  }
  renderModal({ fresh: true });
  renderEntry();
}

function roadmapTarget(taskId) {
  if (!taskId || !view.exam || pageExam()?.id !== view.examId) return null;
  const domain = (view.exam.domains || []).find((d) => (d.tasks || []).some((task) => String(task.id) === taskId));
  return domain ? { taskId, domainId: String(domain.id) } : null;
}

function summaryHtml() {
  const session = view.session;
  if (!session) return '';
  const byId = new Map(session.items.map((item) => [item.id, item]));
  const total = session.results.length;
  const correct = session.results.filter((r) => r.correct).length;
  const xp = session.results.reduce((sum, r) => sum + (r.xp || 0), 0);
  const wrong = session.results.filter((r) => !r.correct).map((r) => byId.get(r.itemId)).filter(Boolean);
  const progress = examProgress(readState(), view.examId);
  const mastery = masterySummary(view.items, progress);
  const weakest = weakestTask({ items: view.items, progress, results: session.results });
  const target = roadmapTarget(weakest?.taskId);
  const scoreText = t('lessons.summary.score', { correct, total });

  const review = wrong.length
    ? `
      <section class="lsn-review">
        <h4 class="lsn-label">${esc(t('lessons.summary.reviewHeading'))}</h4>
        <ul class="lsn-review-list" lang="ja">${wrong.map((item) => `
          <li>
            <p class="lsn-review-q">${esc(item.prompt)}</p>
            <p class="lsn-review-a"><span>${esc(t('lessons.summary.answerPrefix'))}</span>${esc(item.variant === 'identify' ? item.term : item.answer)}</p>
          </li>`).join('')}</ul>
        <button type="button" class="lsn-btn lsn-btn-outline" data-lsn-act="retry">${icon('rotate')}${esc(t('lessons.summary.retryWrong'))}</button>
      </section>`
    : '';

  return `
    <div class="lsn-summary">
      <div class="lsn-summary-hero">
        ${ringHtml({ pct: total ? (correct / total) * 100 : 0, num: correct, unit: `/${total}`, label: t('lessons.summary.correctLabel'), aria: scoreText })}
        <div>
          <h4 class="lsn-summary-title">${esc(t('lessons.summary.title'))}</h4>
          <p class="lsn-summary-score">${esc(scoreText)}</p>
          <p class="lsn-summary-message">${esc(wrong.length ? t('lessons.summary.someWrong') : t('lessons.summary.allCorrect'))}</p>
          <ul class="lsn-summary-pills">
            <li class="lsn-pill">${esc(t('lessons.summary.xp'))}<strong>+${esc(xp)}</strong></li>
            <li class="lsn-pill">${esc(t('lessons.summary.mastery'))}<strong>${esc(mastery.pct)}%</strong></li>
          </ul>
        </div>
      </div>
      ${review}
      <div class="lsn-summary-actions">
        <button type="button" class="lsn-btn lsn-btn-primary lsn-btn-lg" data-lsn-act="more">${icon('play')}${esc(t('lessons.summary.more'))}</button>
        <button type="button" class="lsn-btn lsn-btn-outline" data-lsn-act="home">${esc(t('lessons.summary.home'))}</button>
        ${target ? `<button type="button" class="lsn-link-btn" data-lsn-act="roadmap" data-task="${esc(target.taskId)}">${icon('map')}${esc(t('lessons.summary.roadmap', { id: target.taskId }))}</button>` : ''}
      </div>
    </div>`;
}

function goToRoadmap(taskId) {
  const target = roadmapTarget(taskId);
  hideModal();
  if (!target) return;
  const escapeSel = (value) => (window.CSS?.escape ? window.CSS.escape(value) : value.replace(/"/g, '\\"'));
  document.querySelector(`#domainTabs [data-domain-tab="${escapeSel(target.domainId)}"]`)?.click();
  window.requestAnimationFrame(() => {
    const anchor = document.querySelector(`#contentArea [data-lessons-task="${escapeSel(target.taskId)}"]`);
    const card = anchor?.closest('.card-hover') || anchor?.parentElement;
    if (!card) return;
    card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    const heading = card.querySelector('h3');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  });
}

// ─── events ─────────────────────────────────────────────────

function onBodyClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const option = target.closest('[data-lsn-option]');
  if (option) {
    chooseOption(option.getAttribute('data-lsn-option'));
    return;
  }
  const btn = target.closest('[data-lsn-act]');
  if (!btn) return;
  const act = btn.getAttribute('data-lsn-act');
  const session = view.session;
  if (act === 'quick') startSession();
  else if (act === 'review') startSession({ mode: 'review' });
  else if (act === 'task') startSession({ taskId: btn.getAttribute('data-task') || '' });
  else if (act === 'today') {
    const today = pickCaseOfTheDay(view.items, { examId: view.examId, now: new Date() });
    if (today) startSession({ startItemId: today.itemId });
  } else if (act === 'home') showHome();
  else if (act === 'reveal') revealAnswer();
  else if (act === 'rate') commitAnswer({ correct: btn.getAttribute('data-rate') === 'knew' });
  else if (act === 'next') goNext();
  else if (act === 'more') startSession(session?.scope.mode === 'review' ? { mode: 'review' } : { taskId: session?.scope.taskId || '' });
  else if (act === 'retry') {
    const ids = (session?.results || []).filter((r) => !r.correct).map((r) => r.itemId);
    if (ids.length) startSession({ itemIds: ids, taskId: session.scope.taskId });
  } else if (act === 'roadmap') goToRoadmap(btn.getAttribute('data-task') || '');
}

function onDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const taskBtn = target.closest('[data-lessons-task]');
  if (taskBtn) {
    openCaseLessons({ taskId: taskBtn.getAttribute('data-lessons-task') || '' });
    return;
  }
  const entryBtn = target.closest(`#${ENTRY_ID} [data-lessons-open]`);
  if (!entryBtn) return;
  if (entryBtn.getAttribute('data-lessons-open') === 'today') {
    const today = current.loaded ? pickCaseOfTheDay(current.items, { examId: current.examId, now: new Date() }) : null;
    openCaseLessons(today ? { itemId: today.itemId } : {});
  } else {
    openCaseLessons();
  }
}

function moveOptionFocus(delta) {
  const options = [...modal.body.querySelectorAll('button[data-lsn-option]')];
  if (!options.length) return;
  const at = options.indexOf(document.activeElement);
  let next = delta > 0 ? 0 : options.length - 1;
  if (at !== -1) next = (at + delta + options.length) % options.length;
  options[next].focus();
}

function onKeydown(event) {
  if (!isModalOpen() || view.screen !== 'player' || event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const session = view.session;
  const item = currentItem();
  const step = session?.step;
  if (!item || !step) return;
  const target = event.target instanceof Element ? event.target : null;
  // Leave keys alone while another dialog sits on top of this one.
  if (target && target.closest('.modal') && !modal.root.contains(target)) return;
  const onControl = Boolean(target?.closest('button, a[href], summary, input, select, textarea'));

  if (step.answered) {
    if (event.key === 'ArrowRight' || (event.key === 'Enter' && !onControl)) {
      event.preventDefault();
      goNext();
    }
    return;
  }

  if (item.mode === 'choice') {
    if (/^[1-9]$/.test(event.key)) {
      const option = step.options[Number(event.key) - 1];
      if (!option) return;
      event.preventDefault();
      chooseOption(option.key);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveOptionFocus(event.key === 'ArrowDown' ? 1 : -1);
    }
    return;
  }

  if (!step.revealed && event.key === 'Enter' && !onControl) {
    event.preventDefault();
    revealAnswer();
  }
}

// ─── public API ─────────────────────────────────────────────

/**
 * Open the lesson modal.
 * @param {object} [opts]
 * @param {string} [opts.examId]  defaults to the exam the page shows
 * @param {string} [opts.taskId]  start a short session for this task
 * @param {string} [opts.itemId]  start with this item and the rest of its case
 * @returns {Promise<boolean>} false when the exam has no lessons
 */
export async function openCaseLessons({ examId, taskId, itemId } = {}) {
  if (!ctx.ready) return false;
  const id = String(examId || pageExam()?.id || '').trim().toLowerCase();
  if (!id) return false;
  ensureModal();
  const token = view.token + 1;
  view = { token, screen: 'loading', examId: id, exam: examFor(id), items: [], session: null };
  renderModal();
  showModal();

  const items = await loadLessonItems(id);
  if (view.token !== token) return false;
  view.items = items;
  if (!items.length) {
    view.screen = 'empty';
    renderModal();
    return false;
  }
  trackEvent('lesson_open', { exam_id: id });

  const task = taskId === undefined || taskId === null ? '' : String(taskId);
  if (itemId && items.some((item) => item.id === itemId)) startSession({ startItemId: String(itemId) });
  else if (task && items.some((item) => item.tasks.includes(task))) startSession({ taskId: task });
  else showHome();
  return true;
}

/** Re-read the page's exam and repaint the entry card and task buttons. */
export function refreshCaseLessons() {
  if (ctx.ready) scheduleRefresh();
}

/**
 * Wire the feature once at startup.
 * @param {object} opts
 * @param {(examId?: string) => object|null} opts.getExam  the exam record for an
 *   id, or the exam the page shows when called without one (null for
 *   non-exam pages such as the beginner guide)
 * @param {(el: HTMLElement) => void} [opts.openModal]   the app's modal helpers
 * @param {(el: HTMLElement) => void} [opts.closeModal]  (focus return, stacking)
 * @param {(result: object) => void} [opts.onXp]         called with addXp()'s result
 * @param {(result: object) => void} [opts.onMission]    called with recordMissionEvent()'s result
 */
export function initCaseLessons({ getExam, openModal, closeModal, onXp, onMission } = {}) {
  if (typeof document === 'undefined') return;
  if (typeof getExam === 'function') ctx.getExam = getExam;
  ctx.openModal = typeof openModal === 'function' ? openModal : null;
  ctx.closeModal = typeof closeModal === 'function' ? closeModal : null;
  ctx.onXp = typeof onXp === 'function' ? onXp : null;
  ctx.onMission = typeof onMission === 'function' ? onMission : null;

  if (!ctx.ready) {
    ctx.ready = true;
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKeydown);
    onLocaleChange(() => {
      renderEntry();
      hydrateTaskButtons();
      if (isModalOpen()) renderModal();
    });
    // js/ui.js repaints #contentArea on every exam, domain and locale switch;
    // that is the cue to refresh the entry card and fill the task buttons.
    const content = document.getElementById('contentArea');
    if (content && typeof MutationObserver === 'function') {
      new MutationObserver(scheduleRefresh).observe(content, { childList: true });
    }
  }
  refresh();
}
