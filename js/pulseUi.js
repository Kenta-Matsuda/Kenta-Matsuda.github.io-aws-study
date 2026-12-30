/**
 * pulseUi.js — DOM wiring for the feedback pulse (docs/issues/feedback-pulse.md).
 *
 * Markup lives in index.html (#pulseSessionReaction, #pulseQuestionReport,
 * #pulseReportModal, #pulseHubModal, #pulsePromptCard, and the mood row /
 * thanks panel inside #feedbackModal); styles in assets/pulse.css. Every
 * decision — what is sent, when a prompt may appear, how much XP — is made by
 * the pure functions in js/pulse.js; this module only renders and listens.
 * js/ui.js calls the small `pulse*` hooks exported at the bottom.
 *
 * Where things go:
 * - one-tap signals → local state (asn_pulse_v1) + queued POST /votes
 *   (never a GitHub issue, retried when offline);
 * - text the visitor writes and sends → POST /feedback (public issue), with
 *   the "this becomes public" note shown right at the input.
 */

import { t, getLocale, onLocaleChange } from './i18n.js';
import { trackEvent } from './analytics.js';
import { addXp, getQuizHistory } from './storage.js';
import { getFeedbackApiBaseUrl, sendFeedback } from './feedbackApi.js';
import { getExamSet } from './examSets.js';
import { getActiveProvider } from './ai.js';
import { CHANGELOG, changelogText } from './data/changelog.js';
import { FEATURE_POLL, featureLabel } from './data/feature-poll.js';
import {
  ASK_RULES,
  COMMENT_MAX,
  FEEDBACK_RATE_LIMIT_RETRY_MS,
  FORM_NOTE_MAX,
  MIN_COMPOSE_MS,
  NOTE_MAX,
  NPS_MAX,
  NPS_MIN,
  PULSE_STORAGE_KEY,
  REPORT_REASONS,
  SESSION_RATINGS,
  activeDayCount,
  answerNps,
  buildFeatureIdeaText,
  buildFeedbackPayload,
  buildNpsReasonText,
  buildPageContext,
  buildQuestionReportText,
  buildSessionCommentText,
  categoryForQuestionSource,
  chipsForRating,
  classifyOutcome,
  clipText,
  createPulseState,
  currentFeatureVote,
  dayDiff,
  enqueueFeedback,
  flushPulseQueue,
  getQuestionReport,
  getSessionReaction,
  localDayKey,
  markChangelogSeen,
  nextPrompt,
  noteReportNoted,
  notePromptDismissed,
  notePromptShown,
  noteSessionCommented,
  noteVisit,
  npsBucket,
  oneLine,
  planPulseXp,
  questionKey,
  rateSession,
  readPulseState,
  reportQuestion,
  setFormMood,
  sortChangelog,
  toggleSessionChip,
  unseenChangelog,
  validateWrittenText,
  voteFeature,
  writePulseState,
} from './pulse.js';
import { canShowPrompt, recordUnsolicitedPrompt } from './promptGate.js';

const LEGACY_NUDGE_KEY = 'asn_feedback_nudge_v1';
const FLUSH_DELAY_MS = 3000;
const RETRY_DELAY_MS = 60000;
const RETRY_DELAY_MAX_MS = 30 * 60000;
const PROMPT_CHECK_MS = 20000;
const PROMPT_AFTER_MODAL_MS = 1500;
const PROMPT_AUTOHIDE_MS = 6000;
const PROMPT_IDLE_HIDE_MS = 25000;
const CHANGELOG_PREVIEW = 5;
const SVG_NS = 'http://www.w3.org/2000/svg';

const $ = (id) => document.getElementById(id);

let deps = {};
let ready = false;
let state = createPulseState();
let hasPersisted = false;
let visitStartedAt = 0;
let flushTimer = null;
let flushPromise = null;
/** Consecutive flushes that delivered nothing (backs the retry off). */
let failedFlushes = 0;
let promptTimer = null;
let promptHideTimer = null;
/** The session whose summary is on screen: { id, session, xp, form }. */
let sessionView = null;
/** The question whose report dialog is open: { question, ctx, trigger, form }. */
let reportView = null;
/** Unsolicited prompt currently on screen ('' | 'nps' | 'feature' | 'nudge'). */
let promptKind = '';
let promptSuspended = false;
let changelogExpanded = false;
let formMoodXp = 0;
const sessionContexts = new WeakMap();

// ─── Labels (literal keys so tests/i18n-key-coverage.spec.mjs can check them) ─

const FACE_LABELS = {
  poor: () => t('pulse.session.faces.poor'),
  meh: () => t('pulse.session.faces.meh'),
  good: () => t('pulse.session.faces.good'),
  great: () => t('pulse.session.faces.great'),
};

const CHIP_LABELS = {
  too_easy: () => t('pulse.session.chips.tooEasy'),
  too_hard: () => t('pulse.session.chips.tooHard'),
  thin_explanation: () => t('pulse.session.chips.thinExplanation'),
  unlike_exam: () => t('pulse.session.chips.unlikeExam'),
  has_error: () => t('pulse.session.chips.hasError'),
  good_explanation: () => t('pulse.session.chips.goodExplanation'),
  like_exam: () => t('pulse.session.chips.likeExam'),
  right_level: () => t('pulse.session.chips.rightLevel'),
};

const REASON_LABELS = {
  wrong_answer: () => t('pulse.report.reasons.wrongAnswer'),
  unclear_explanation: () => t('pulse.report.reasons.unclearExplanation'),
  ambiguous: () => t('pulse.report.reasons.ambiguous'),
  outdated: () => t('pulse.report.reasons.outdated'),
  typo: () => t('pulse.report.reasons.typo'),
  other: () => t('pulse.report.reasons.other'),
};

// ─── DOM helpers ───────────────────────────────────────────

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child) node.appendChild(child);
  return node;
}

function clear(node) {
  while (node?.firstChild) node.removeChild(node.firstChild);
}

function svgIcon(className, paths, { fill = 'none' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', fill);
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

const checkIcon = () => svgIcon('pulse-check', ['M3 8.5l3.2 3.2L13 4.8']);
const flagIcon = () => svgIcon('pulse-flag__icon', ['M3.5 14V2.5', 'M3.5 3h8l-1.6 2.75L11.5 8.5h-8']);

/** "✓ message [+5 XP …]" into a status line. */
function setThanks(node, message, xpText = '') {
  if (!node) return;
  clear(node);
  if (!message) return;
  node.appendChild(checkIcon());
  node.appendChild(el('span', { text: message }));
  if (xpText) node.appendChild(el('span', { className: 'pulse-xp', text: xpText }));
}

function anyModalOpen() {
  if (Array.from(document.querySelectorAll('.modal')).some((modal) => modal.style.display === 'block')) return true;
  // Dialogs built another way: anything visible that declares itself modal.
  return Array.from(document.querySelectorAll('[aria-modal="true"]:not(.modal)'))
    .some((dialog) => dialog.getClientRects().length > 0);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── State ─────────────────────────────────────────────────

function storageWasCleared() {
  // "Reset local data" removes our key; never write stale memory back after that.
  try {
    return hasPersisted && localStorage.getItem(PULSE_STORAGE_KEY) === null;
  } catch {
    return false;
  }
}

function commit(next) {
  state = next;
  if (writePulseState(state)) hasPersisted = true;
}

function legacyNudgeStatus() {
  try {
    return localStorage.getItem(LEGACY_NUDGE_KEY) || '';
  } catch {
    return '';
  }
}

// ─── Transports ────────────────────────────────────────────

async function postVotes(events, { keepalive = false } = {}) {
  const base = getFeedbackApiBaseUrl();
  if (!base) return { ok: false, status: 0, disabled: true };
  try {
    const res = await fetch(`${base}/votes`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ events }),
      keepalive,
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

function statusOfFeedbackError(error) {
  const code = String(error || '');
  if (code === 'network' || code === 'disabled') return 0;
  if (code === 'rate_limited') return 429;
  if (code === 'paused') return 503;
  if (code === 'internal') return 500;
  const http = /^http_(\d{3})$/.exec(code);
  if (http) return Number(http[1]);
  return 400;
}

async function postFeedback(payload) {
  const result = await sendFeedback(payload);
  if (result?.ok) return { ok: true, status: 201, issueUrl: result.issueUrl || null };
  return { ok: false, status: statusOfFeedbackError(result?.error), disabled: result?.error === 'disabled' };
}

function scheduleFlush(delay = FLUSH_DELAY_MS) {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushNow();
  }, delay);
}

function flushNow({ keepalive = false } = {}) {
  if (flushPromise) return flushPromise;
  if (storageWasCleared()) {
    state = createPulseState();
    return Promise.resolve(null);
  }
  if (!state.queue.length) return Promise.resolve(null);
  flushPromise = flushPulseQueue({
    getState: () => state,
    setState: commit,
    sendVotes: postVotes,
    sendFeedback: postFeedback,
    keepalive,
    // A note written offline was delivered later: the thank-you XP is still due.
    onFeedbackDelivered: () => awardXp('written'),
  })
    .catch(() => null)
    .then((result) => {
      flushPromise = null;
      failedFlushes = result?.sent ? 0 : failedFlushes + 1;
      if (state.queue.length && getFeedbackApiBaseUrl() && !keepalive) {
        // Offline or the backend is paused: try again later, less and less often
        // (1, 2, 4 … minutes, at most every 30 minutes).
        const doublings = Math.min(Math.max(failedFlushes - 1, 0), 5);
        scheduleFlush(Math.min(RETRY_DELAY_MS * 2 ** doublings, RETRY_DELAY_MAX_MS));
      }
      return result;
    });
  return flushPromise;
}

// ─── XP ────────────────────────────────────────────────────

/** Award the capped thank-you XP. Returns the amount actually granted (0 when capped). */
function awardXp(kind) {
  try {
    const plan = planPulseXp(state, kind, new Date());
    if (!plan.amount) return 0;
    commit(plan.state);
    const result = addXp({ amount: plan.amount, reason: 'feedback' });
    if (!result?.applied) return 0;
    if (result.unlocked?.length) deps.showMilestone?.(result.unlocked);
    deps.onXpAwarded?.();
    return Number(result.amountApplied) || plan.amount;
  } catch {
    return 0;
  }
}

// ─── Context ───────────────────────────────────────────────

function safeProvider() {
  try {
    return getActiveProvider() || '';
  } catch {
    return '';
  }
}

function sourceFromFlags(session) {
  if (session?._isDailyChallenge) return 'daily';
  if (session?._isOfflineExam) return 'offline';
  if (session?._isSmartReview) return 'smartReview';
  return '';
}

function isAiSource(source) {
  return source === 'ai' || source === 'batch';
}

/**
 * Where the questions of a session came from. The synchronous answer (from
 * the session's own flags) is available immediately; the stored exam set —
 * which knows the source, provider and model — refines it shortly after.
 */
function sessionOrigin(session) {
  if (!session) return { source: 'unknown', provider: '', model: '' };
  let entry = sessionContexts.get(session);
  const setId = session.setId || '';
  if (!entry || entry.setId !== setId) {
    const source = sourceFromFlags(session) || 'ai';
    entry = { setId, origin: { source, provider: isAiSource(source) ? safeProvider() : '', model: '' } };
    sessionContexts.set(session, entry);
    if (setId) {
      const pending = entry;
      Promise.resolve()
        .then(() => getExamSet(setId))
        .then((set) => {
          if (!set) return;
          const storedSource = String(set.source || '') || pending.origin.source;
          pending.origin = {
            source: storedSource,
            provider: isAiSource(storedSource) ? String(set.pipeline?.provider || pending.origin.provider || safeProvider()) : '',
            model: isAiSource(storedSource) ? String(set.pipeline?.model || '') : '',
          };
        })
        .catch(() => {});
    }
  }
  return entry.origin;
}

function sessionContext(session) {
  const answers = Array.isArray(session?.answers) ? session.answers : [];
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const correct = answers.filter((a, i) => a === questions[i]?.correctIndex).length;
  return {
    ...sessionOrigin(session),
    examId: session?.examId || '',
    mode: session?.mode || '',
    setId: session?.setId || '',
    total: answers.length,
    correct,
    lang: getLocale(),
  };
}

function questionTarget({ session, question, userAnswer, examId, taskId, view }) {
  const base = session ? sessionContext(session) : { source: 'history', provider: '', model: '', lang: getLocale() };
  return {
    question: {
      question: String(question?.question || ''),
      choices: Array.isArray(question?.choices) ? question.choices : [],
      correctIndex: question?.correctIndex,
      userAnswer,
    },
    ctx: {
      ...base,
      examId: examId || base.examId || question?.examId || '',
      mode: base.mode || question?.mode || '',
      questionId: question?.id || '',
      domainId: question?.domainId ?? '',
      taskId: taskId || question?.taskId || '',
      view,
    },
  };
}

// ─── Inline note form (written → public feedback) ──────────

/**
 * Build a one-field form whose text, once the visitor presses Send, goes to
 * the feedback backend (a public issue). The public notice sits under the
 * field. Returns { root, markOpened, focus }.
 */
function createNoteForm({ id, label, placeholder, multiline = false, maxLength = NOTE_MAX, buildText, category, via, pageExtra, sentText, onSent }) {
  let openedAt = Date.now();
  let busy = false;

  const input = multiline
    ? el('textarea', { id, className: 'pulse-input', rows: 2, maxlength: maxLength, placeholder })
    : el('input', { id, className: 'pulse-input', type: 'text', maxlength: maxLength, placeholder, autocomplete: 'off', enterkeyhint: 'send' });
  const sendBtn = el('button', { type: 'submit', className: 'pulse-btn pulse-btn--primary', text: t('pulse.written.send'), disabled: true });
  const honeypot = el('input', { type: 'text', name: 'website', tabindex: -1, autocomplete: 'off', 'aria-hidden': 'true', className: 'pulse-hp' });
  const status = el('p', { className: 'pulse-noteform__status', role: 'status', 'aria-live': 'polite', hidden: true });
  const row = el('div', { className: 'pulse-noteform__row' }, [input, sendBtn]);
  const publicNote = el('p', { className: 'pulse-note', text: t('pulse.written.publicNote') });
  const form = el('form', { className: `pulse-noteform${multiline ? ' pulse-noteform--stacked' : ''}`, novalidate: true }, [
    el('label', { className: 'pulse-label', for: id, text: label }),
    row,
    honeypot,
    publicNote,
    status,
  ]);

  const setStatus = (message, tone = '') => {
    status.textContent = message;
    status.hidden = !message;
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  };
  const lock = () => {
    input.disabled = true;
    row.hidden = true;
    publicNote.hidden = true;
  };

  input.addEventListener('input', () => {
    sendBtn.disabled = busy || !input.value.trim();
  });
  if (multiline) {
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        sendBtn.click();
      }
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const typed = input.value.trim();
    if (busy || !typed) return;
    const text = buildText(typed);
    const problem = validateWrittenText(text);
    if (problem) {
      setStatus(problem === 'too_many_links' ? t('pulse.written.tooManyLinks') : t('pulse.written.failed'), 'error');
      return;
    }
    busy = true;
    sendBtn.disabled = true;
    setStatus(t('pulse.written.sending'), 'muted');

    // The backend rejects anything composed in under two seconds; the time is
    // measured for real, so a very fast writer simply waits out the rest.
    const elapsed = Date.now() - openedAt;
    if (elapsed < MIN_COMPOSE_MS) await sleep(MIN_COMPOSE_MS - elapsed + 50);

    const payload = buildFeedbackPayload({
      category: typeof category === 'function' ? category() : category,
      text,
      lang: getLocale(),
      page: buildPageContext({ hash: location.hash, via, extra: pageExtra?.() || {} }),
      elapsedMs: Date.now() - openedAt,
      website: honeypot.value,
    });
    const result = await postFeedback(payload);
    busy = false;
    const outcome = classifyOutcome(result);

    if (outcome === 'done') {
      const xp = awardXp('written');
      lock();
      clear(status);
      status.hidden = false;
      delete status.dataset.tone;
      status.appendChild(el('span', { text: sentText() }));
      if (xp) {
        status.appendChild(document.createTextNode(' '));
        status.appendChild(el('span', { className: 'pulse-xp', text: t('pulse.xp.written', { xp }) }));
      }
      markWrittenFeedbackGiven();
      trackEvent('feedback_sent', { source: via, category: payload.category });
      onSent?.(result);
      return;
    }
    if (result.disabled) {
      // No backend configured (local development, forks): nothing to retry against.
      sendBtn.disabled = false;
      setStatus(t('pulse.written.unavailable'), 'error');
      return;
    }
    if (outcome === 'retry') {
      // Offline, rate limited or a server hiccup: keep the note and send it later
      // (after the rate-limit window when that was the reason).
      commit(enqueueFeedback(state, payload, {
        notBefore: result.status === 429 ? Date.now() + FEEDBACK_RATE_LIMIT_RETRY_MS : 0,
      }));
      lock();
      setStatus(t('pulse.written.queued'), 'muted');
      scheduleFlush(RETRY_DELAY_MS);
      onSent?.(result);
      return;
    }
    sendBtn.disabled = false;
    setStatus(t('pulse.written.failed'), 'error');
  });

  return {
    root: form,
    markOpened: () => { openedAt = Date.now(); },
    focus: () => input.focus(),
    value: () => input.value,
  };
}

function markWrittenFeedbackGiven() {
  // Someone who has just written to us does not need the "any feedback?" nudge.
  if (!state.nudge) commit({ ...state, nudge: 'done' });
}

// ─── Session reaction (quiz summary) ───────────────────────

function renderFaces(container, { selected, onPick, pop = 0 }) {
  if (!container) return;
  clear(container);
  container.classList.toggle('pulse-faces--rated', Boolean(selected));
  for (const face of SESSION_RATINGS) {
    const button = el('button', {
      type: 'button',
      className: `pulse-face${pop === face.value ? ' pulse-face--pop' : ''}`,
      'aria-pressed': String(selected === face.value),
      dataset: { rating: String(face.value) },
    }, [
      el('span', { className: 'pulse-face__emoji', 'aria-hidden': 'true', text: face.emoji }),
      el('span', { className: 'pulse-face__label', text: FACE_LABELS[face.id]() }),
    ]);
    button.addEventListener('click', () => onPick(face.value));
    container.appendChild(button);
  }
}

function renderSessionReaction({ pop = 0 } = {}) {
  const box = $('pulseSessionReaction');
  if (!box || !sessionView) return;
  const reaction = getSessionReaction(state, sessionView.id);

  renderFaces($('pulseSessionFaces'), { selected: reaction.rating, onPick: onSessionRated, pop });

  const followup = $('pulseSessionFollowup');
  if (followup) followup.hidden = !reaction.rating;
  if (!reaction.rating) return;

  setThanks($('pulseSessionThanks'), t('pulse.session.thanks'), sessionView.xp ? t('pulse.xp.tap', { xp: sessionView.xp }) : '');

  const title = $('pulseSessionChipsTitle');
  if (title) title.textContent = reaction.rating >= 3 ? t('pulse.session.chipsHigh') : t('pulse.session.chipsLow');

  const chips = $('pulseSessionChips');
  if (chips) {
    clear(chips);
    for (const chipId of chipsForRating(reaction.rating)) {
      const chip = el('button', {
        type: 'button',
        className: 'pulse-chip',
        'aria-pressed': String(reaction.chips.includes(chipId)),
        dataset: { chip: chipId },
        text: CHIP_LABELS[chipId](),
      });
      chip.addEventListener('click', () => onSessionChip(chipId));
      chips.appendChild(chip);
    }
  }

  const hint = $('pulseSessionErrorHint');
  if (hint) {
    const hasList = (sessionView.session?.questions?.length || 0) > 1;
    hint.hidden = !(hasList && reaction.chips.includes('has_error'));
  }

  // The comment field is created once per summary so typing survives re-renders.
  const host = $('pulseSessionNote');
  if (host && !sessionView.form) {
    clear(host);
    const view = sessionView;
    view.form = createNoteForm({
      id: 'pulseSessionComment',
      label: t('pulse.session.commentLabel'),
      placeholder: t('pulse.session.commentPlaceholder'),
      maxLength: COMMENT_MAX,
      buildText: (comment) => {
        const current = getSessionReaction(state, view.id);
        return buildSessionCommentText({ comment, rating: current.rating, chips: current.chips, ctx: sessionContext(view.session) });
      },
      category: () => categoryForQuestionSource(sessionContext(view.session).source),
      via: 'session_comment',
      pageExtra: () => ({ mode: view.session?.mode, rating: getSessionReaction(state, view.id).rating }),
      sentText: () => t('pulse.written.sent'),
      onSent: () => commit(noteSessionCommented(state, view.id)),
    });
    host.appendChild(view.form.root);
  }
}

function onSessionRated(rating) {
  if (!sessionView) return;
  const ctx = sessionContext(sessionView.session);
  const firstTap = !getSessionReaction(state, sessionView.id).rating;
  const result = rateSession(state, { sessionId: sessionView.id, rating, ctx }, new Date());
  if (!result.changed) return;
  commit(result.state);
  const xp = awardXp('tap');
  if (xp) sessionView.xp = xp;
  trackEvent('pulse_rating', { context: ctx.source, rating, exam_id: ctx.examId, mode: ctx.mode });
  renderSessionReaction({ pop: rating });
  if (firstTap) sessionView.form?.markOpened();
  scheduleFlush();
}

function onSessionChip(chipId) {
  if (!sessionView) return;
  const ctx = sessionContext(sessionView.session);
  const result = toggleSessionChip(state, { sessionId: sessionView.id, chipId, ctx }, new Date());
  if (!result.changed) return;
  commit(result.state);
  renderSessionReaction();
  // Re-rendering replaced the button: keep keyboard focus on the same chip.
  $('pulseSessionChips')?.querySelector(`[data-chip="${chipId}"]`)?.focus();
  scheduleFlush();
}

// ─── "Report this question" ────────────────────────────────

function updateFlag(button) {
  const reported = Boolean(state.reports.some((r) => r.qKey === button.dataset.qkey));
  button.dataset.reported = String(reported);
  const label = button.querySelector('[data-flag-label]');
  if (label) label.textContent = reported ? t('pulse.report.reported') : t('pulse.report.open');
}

function refreshFlags() {
  document.querySelectorAll('.pulse-flag').forEach(updateFlag);
}

function createFlag(target) {
  const button = el('button', {
    type: 'button',
    className: 'pulse-flag',
    dataset: { qkey: questionKey(target.question.question) },
  }, [flagIcon(), el('span', { 'data-flag-label': true })]);
  updateFlag(button);
  button.addEventListener('click', (e) => {
    // Inside a <details>/<summary> or a clickable row the click must not toggle it.
    e.preventDefault();
    e.stopPropagation();
    openReport(target, button);
  });
  return button;
}

function appendInlineFlag(host, target) {
  if (!host || !oneLine(target.question.question)) return;
  host.querySelector(':scope > .pulse-flag-row')?.remove();
  host.appendChild(el('div', { className: 'pulse-flag-row pulse-flag-row--inline' }, [createFlag(target)]));
}

function currentReportReason() {
  return reportView ? getQuestionReport(state, reportView.question.question)?.reason || '' : '';
}

function renderReport({ message = '', xp = 0 } = {}) {
  if (!reportView) return;
  const reason = currentReportReason();
  const lead = $('pulseReportLead');
  if (lead) lead.textContent = reportView.ctx.view === 'bad_vote' ? t('pulse.report.leadAfterBad') : t('pulse.report.lead');
  const list = $('pulseReportReasons');
  if (list) {
    clear(list);
    for (const id of REPORT_REASONS) {
      const button = el('button', {
        type: 'button',
        className: 'pulse-reason',
        'aria-pressed': String(reason === id),
        dataset: { reason: id },
      }, [
        el('span', { className: 'pulse-reason__mark', 'aria-hidden': 'true', text: '✓' }),
        el('span', { text: REASON_LABELS[id]() }),
      ]);
      button.addEventListener('click', () => onReportReason(id));
      list.appendChild(button);
    }
  }
  const followup = $('pulseReportFollowup');
  const thanks = $('pulseReportThanks');
  if (reason) {
    if (followup) followup.hidden = false;
    if (message) setThanks(thanks, message, xp ? t('pulse.xp.tap', { xp }) : '');
    for (const id of ['pulseReportNote', 'pulseReportFullBtn']) {
      const node = $(id);
      if (node) node.hidden = false;
    }
  } else if (followup) {
    // Withdrawn (or not reported yet): only the status line may remain.
    followup.hidden = !message;
    if (thanks) {
      clear(thanks);
      if (message) thanks.appendChild(el('span', { text: message }));
    }
    for (const id of ['pulseReportNote', 'pulseReportFullBtn']) {
      const node = $(id);
      if (node) node.hidden = true;
    }
  }
}

function openReport(target, trigger) {
  const modal = $('pulseReportModal');
  if (!modal || !ready) return;
  reportView = { ...target, trigger, form: null };
  const quote = $('pulseReportQuestion');
  if (quote) quote.textContent = oneLine(target.question.question);
  clear($('pulseReportThanks'));

  const host = $('pulseReportNote');
  if (host) {
    clear(host);
    const view = reportView;
    view.form = createNoteForm({
      id: 'pulseReportNoteInput',
      label: t('pulse.report.noteLabel'),
      placeholder: t('pulse.report.notePlaceholder'),
      multiline: true,
      maxLength: NOTE_MAX,
      buildText: (note) => buildQuestionReportText({
        note, reason: getQuestionReport(state, view.question.question)?.reason || 'other', question: view.question, ctx: view.ctx,
      }),
      category: () => categoryForQuestionSource(view.ctx.source),
      via: 'question_report',
      pageExtra: () => ({ view: view.ctx.view, mode: view.ctx.mode }),
      sentText: () => t('pulse.report.noteSent'),
      onSent: () => {
        commit(noteReportNoted(state, view.question.question));
        const full = $('pulseReportFullBtn');
        if (full) full.hidden = true;
      },
    });
    host.appendChild(view.form.root);
  }
  renderReport();
  deps.openModal?.(modal);
  // openModal() focuses the close button; the reasons are what the dialog is for.
  $('pulseReportReasons')?.querySelector('button')?.focus({ preventScroll: true });
}

function onReportReason(reasonId) {
  if (!reportView) return;
  const result = reportQuestion(state, { question: reportView.question, reason: reasonId, ctx: reportView.ctx }, new Date());
  if (!result.changed) return;
  const wasEmpty = !currentReportReason();
  commit(result.state);
  if (result.reason) {
    const xp = awardXp('tap');
    trackEvent('question_report', { reason: result.reason, exam_id: reportView.ctx.examId, context: reportView.ctx.view });
    renderReport({ message: t('pulse.report.thanks'), xp });
    if (wasEmpty) reportView.form?.markOpened();
  } else {
    renderReport({ message: t('pulse.report.withdrawn') });
  }
  $('pulseReportReasons')?.querySelector(`[data-reason="${reasonId}"]`)?.focus();
  refreshFlags();
  scheduleFlush();
}

/** "Write more and attach a screenshot": hand the report over to the full form. */
function openFullFormForReport() {
  if (!reportView || !deps.openFeedbackModal) return;
  const { question, ctx } = reportView;
  const reason = currentReportReason() || 'other';
  const draft = reportView.form?.value() || '';
  deps.closeModal?.($('pulseReportModal'));
  deps.openFeedbackModal({
    category: categoryForQuestionSource(ctx.source),
    draft,
    context: {
      via: 'question_report_form',
      maxLength: FORM_NOTE_MAX,
      preview: `${t('pulse.form.contextReport', { reason: REASON_LABELS[reason]() })} ${clipText(oneLine(question.question), 200)}`,
      buildText: (note) => buildQuestionReportText({ note, reason, question, ctx, noteMax: FORM_NOTE_MAX }),
      pageExtra: { view: ctx.view, mode: ctx.mode },
      onSent: () => commit(noteReportNoted(state, question.question)),
    },
  });
}

// ─── Feature vote ──────────────────────────────────────────

function pollContainers() {
  return [$('pulseHubPoll'), promptKind === 'feature' ? $('pulsePromptBody') : null].filter(Boolean);
}

function renderPoll(container, { message = '', xp = 0 } = {}) {
  if (!container) return;
  const idPrefix = container.id;
  // Keep an idea that is being typed when the list is re-rendered.
  const typed = container.querySelector('.pulse-input')?.value || '';
  clear(container);
  const choice = currentFeatureVote(state, FEATURE_POLL.id);
  const list = el('div', { className: 'pulse-poll', role: 'group', 'aria-label': t('pulse.poll.title') });
  const options = [
    ...FEATURE_POLL.options.map((o) => ({ id: o.id, label: featureLabel(o, getLocale()) })),
    { id: 'other', label: t('pulse.poll.other') },
  ];
  for (const option of options) {
    const button = el('button', {
      type: 'button',
      className: 'pulse-poll__option',
      'aria-pressed': String(choice === option.id),
      dataset: { feature: option.id },
    }, [
      el('span', { className: 'pulse-reason__mark', 'aria-hidden': 'true', text: '✓' }),
      el('span', { text: option.label }),
    ]);
    button.addEventListener('click', () => onFeatureVote(option.id, container));
    list.appendChild(button);
  }
  container.appendChild(list);

  const status = el('p', { className: 'pulse-thanks pulse-poll__status', role: 'status', 'aria-live': 'polite' });
  if (message) setThanks(status, message, xp ? t('pulse.xp.tap', { xp }) : '');
  container.appendChild(status);

  if (choice === 'other') {
    const form = createNoteForm({
      id: `${idPrefix}Idea`,
      label: t('pulse.poll.otherLabel'),
      placeholder: t('pulse.poll.otherPlaceholder'),
      maxLength: NOTE_MAX,
      buildText: (idea) => buildFeatureIdeaText({ idea, pollId: FEATURE_POLL.id }),
      category: 'feature_request',
      via: 'feature_vote',
      sentText: () => t('pulse.poll.otherSent'),
    });
    container.appendChild(form.root);
    const input = form.root.querySelector('.pulse-input');
    if (input && typed) {
      input.value = typed;
      input.dispatchEvent(new Event('input'));
    }
  }
}

function onFeatureVote(featureId, container) {
  const result = voteFeature(state, { pollId: FEATURE_POLL.id, featureId, ctx: { lang: getLocale() } }, new Date());
  if (!result.changed) return;
  commit(result.state);
  let xp = 0;
  if (result.choice) {
    xp = awardXp('tap');
    trackEvent('feature_vote', { feature_id: result.choice });
  }
  for (const target of pollContainers()) {
    renderPoll(target, target === container
      ? { message: result.choice ? t('pulse.poll.voted') : t('pulse.poll.withdrawn'), xp }
      : {});
  }
  const pressed = container.querySelector(`[data-feature="${featureId}"]`);
  if (result.choice === 'other') container.querySelector('.pulse-input')?.focus();
  else pressed?.focus();
  if (promptKind === 'feature' && container.id === 'pulsePromptBody') {
    if (result.choice) trackEvent('pulse_prompt', { kind: 'feature', action: 'answered' });
    schedulePromptAutoHide(result.choice && result.choice !== 'other');
  }
  scheduleFlush();
}

// ─── Hub: changelog + feature vote ─────────────────────────

function formatChangelogDate(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  try {
    return new Date(y, m - 1, d).toLocaleDateString(getLocale() === 'ja' ? 'ja-JP' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return day;
  }
}

function publishedChangelog(now = new Date()) {
  const today = localDayKey(now);
  return sortChangelog(CHANGELOG).filter((entry) => entry.date <= today);
}

function renderChangelog(unseenIds = new Set()) {
  const list = $('pulseChangelogList');
  if (!list) return;
  clear(list);
  const entries = publishedChangelog();
  const visible = changelogExpanded ? entries : entries.slice(0, Math.max(CHANGELOG_PREVIEW, unseenIds.size));
  const locale = getLocale();
  for (const entry of visible) {
    const isNew = unseenIds.has(entry.id);
    const tags = el('div', { className: 'pulse-changelog__tags' });
    if (isNew) tags.appendChild(el('span', { className: 'pulse-badge pulse-badge--new', text: t('pulse.hub.newBadge') }));
    if (entry.fromFeedback) tags.appendChild(el('span', { className: 'pulse-badge', text: t('pulse.hub.fromFeedback') }));
    list.appendChild(el('li', { className: 'pulse-changelog__item', dataset: { new: String(isNew), entry: entry.id } }, [
      el('time', { className: 'pulse-changelog__date', datetime: entry.date, text: formatChangelogDate(entry.date) }),
      el('div', {}, [
        el('p', { className: 'pulse-changelog__text', text: changelogText(entry, locale) }),
        tags.childNodes.length ? tags : null,
      ]),
    ]));
  }
  const more = $('pulseChangelogMore');
  if (more) {
    const rest = entries.length - visible.length;
    more.hidden = rest <= 0;
    more.textContent = rest > 0 ? t('pulse.hub.showMore', { count: rest }) : '';
  }
}

function renderHubDot() {
  const dot = $('pulseHubNew');
  if (dot) dot.hidden = unseenChangelog(CHANGELOG, state, new Date()).length === 0;
}

let hubUnseen = new Set();

function openHub() {
  const modal = $('pulseHubModal');
  if (!modal || !ready) return;
  hubUnseen = new Set(unseenChangelog(CHANGELOG, state, new Date()).map((e) => e.id));
  changelogExpanded = false;
  renderChangelog(hubUnseen);
  renderPoll($('pulseHubPoll'));
  deps.openModal?.(modal);
  // Opening the panel is what "seen" means; the badges stay for this viewing.
  commit(markChangelogSeen(state, CHANGELOG, new Date()));
  renderHubDot();
}

// ─── Unsolicited prompts (recommend score / feature vote / nudge) ─

function historyFacts() {
  let history = [];
  try {
    history = getQuizHistory() || [];
  } catch {
    history = [];
  }
  const days = new Set();
  for (const h of history) {
    const d = new Date(h?.answeredAt);
    if (!Number.isNaN(d.getTime())) days.add(localDayKey(d));
  }
  return { answeredCount: history.length, historyDays: [...days] };
}

function effectiveVisitStart() {
  // Tests cannot wait two minutes; they may move the start of the visit instead.
  const override = Number(globalThis.__ASN_PULSE_VISIT_STARTED_AT__);
  return Number.isFinite(override) && override > 0 ? override : visitStartedAt;
}

function askContext() {
  return {
    ...historyFacts(),
    visitStartedAt: effectiveVisitStart(),
    quizInProgress: Boolean(deps.isQuizInProgress?.()),
    modalOpen: anyModalOpen(),
    nudgeStatus: legacyNudgeStatus(),
    pollId: FEATURE_POLL.id,
    pollOptionCount: FEATURE_POLL.options.length,
  };
}

function stopPromptTimer() {
  if (promptTimer) clearInterval(promptTimer);
  promptTimer = null;
}

function maybeAsk() {
  if (!ready || promptKind) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const now = new Date();
  // Cheap gates first: the full check reads the whole quiz history.
  if (now.getTime() - effectiveVisitStart() < ASK_RULES.minVisitMs) return;
  if (state.prompt.day) {
    const gap = dayDiff(state.prompt.day, localDayKey(now));
    if (gap >= 0 && gap < ASK_RULES.minGapDays) {
      // Nothing more can be asked today: stop checking.
      stopPromptTimer();
      return;
    }
  }
  if (anyModalOpen()) return;
  // The share suggestion chip (js/shareUi.js) is the other unsolicited prompt: never show
  // both at once, and leave a gap after it (js/promptGate.js).
  const shareChip = typeof document !== 'undefined' ? document.getElementById('sharePrompt') : null;
  if (shareChip && !shareChip.hidden) return;
  if (!canShowPrompt('pulse')) return;
  const ctx = askContext();
  const kind = nextPrompt(state, now, ctx);
  if (kind) showPrompt(kind, ctx);
}

function showPrompt(kind, ctx) {
  commit(notePromptShown(state, kind, new Date(), ctx));
  promptKind = kind;
  promptSuspended = false;
  recordUnsolicitedPrompt('pulse');
  stopPromptTimer();
  trackEvent('pulse_prompt', { kind, action: 'shown' });
  renderPrompt();
}

function renderPrompt() {
  const card = $('pulsePromptCard');
  const nudge = $('feedbackNudge');
  if (promptKind === 'nudge') {
    if (card) card.hidden = true;
    nudge?.classList.toggle('hidden', promptSuspended);
    return;
  }
  if (!card) return;
  if (!promptKind) {
    card.hidden = true;
    return;
  }
  const title = $('pulsePromptTitle');
  const hint = $('pulsePromptHint');
  const body = $('pulsePromptBody');
  if (promptKind === 'nps') {
    if (title) title.textContent = t('pulse.nps.title');
    if (hint) hint.textContent = t('pulse.nps.hint');
    renderNps(body);
  } else {
    if (title) title.textContent = t('pulse.poll.title');
    if (hint) hint.textContent = t('pulse.poll.hint');
    renderPoll(body);
    if (body && !body.querySelector('.pulse-prompt__later')) body.appendChild(laterRow());
  }
  card.hidden = promptSuspended;
}

function laterRow() {
  const later = el('button', { type: 'button', className: 'pulse-link', text: t('pulse.prompt.later') });
  later.addEventListener('click', () => closePrompt({ dismissed: true }));
  return el('div', { className: 'pulse-prompt__later' }, [later]);
}

function closePrompt({ dismissed = false } = {}) {
  if (!promptKind) return;
  const kind = promptKind;
  if (promptHideTimer) clearTimeout(promptHideTimer);
  promptHideTimer = null;
  if (dismissed) {
    commit(notePromptDismissed(state, kind, new Date()));
    trackEvent('pulse_prompt', { kind, action: 'dismissed' });
  }
  promptKind = '';
  promptSuspended = false;
  const card = $('pulsePromptCard');
  if (card) {
    if (card.contains(document.activeElement)) document.activeElement.blur();
    card.hidden = true;
  }
  clear($('pulsePromptBody'));
}

function schedulePromptAutoHide(enabled, delay = PROMPT_AUTOHIDE_MS) {
  if (promptHideTimer) clearTimeout(promptHideTimer);
  promptHideTimer = null;
  if (!enabled) return;
  promptHideTimer = setTimeout(() => {
    promptHideTimer = null;
    const card = $('pulsePromptCard');
    const active = document.activeElement;
    // Never pull the card away from someone who is writing in it.
    if (active && card?.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;
    if (Array.from(card?.querySelectorAll('.pulse-input') || []).some((input) => !input.disabled && input.value.trim())) return;
    closePrompt();
  }, delay);
}

function renderNps(body, { message = '', xp = 0 } = {}) {
  if (!body) return;
  const today = localDayKey(new Date());
  const answered = state.nps.day === today && state.nps.score !== null ? state.nps.score : null;
  const existingForm = body.querySelector('.pulse-noteform');
  clear(body);

  const scale = el('div', { className: 'pulse-nps', role: 'group', 'aria-label': t('pulse.nps.title') });
  for (let score = NPS_MIN; score <= NPS_MAX; score += 1) {
    const button = el('button', {
      type: 'button',
      className: 'pulse-nps__btn',
      'aria-pressed': String(answered === score),
      'aria-label': t('pulse.nps.scoreLabel', { score }),
      dataset: { score: String(score) },
      text: String(score),
    });
    button.addEventListener('click', () => onNpsScore(score));
    scale.appendChild(button);
  }
  body.appendChild(scale);
  body.appendChild(el('div', { className: 'pulse-nps__ends', 'aria-hidden': 'true' }, [
    el('span', { text: t('pulse.nps.low') }),
    el('span', { text: t('pulse.nps.high') }),
  ]));

  if (answered === null) {
    body.appendChild(laterRow());
    return;
  }
  const followup = el('div', { className: 'pulse-followup' });
  const thanks = el('p', { className: 'pulse-thanks', role: 'status', 'aria-live': 'polite' });
  setThanks(thanks, message || t('pulse.nps.thanks', { score: answered }), xp ? t('pulse.xp.tap', { xp }) : '');
  followup.appendChild(thanks);
  if (existingForm) {
    // Correcting the score must not wipe a reason that is being typed.
    followup.appendChild(existingForm);
  } else {
    const form = createNoteForm({
      id: 'pulseNpsReason',
      label: t('pulse.nps.reasonLabel'),
      placeholder: t('pulse.nps.reasonPlaceholder'),
      maxLength: NOTE_MAX,
      buildText: (reason) => buildNpsReasonText({ reason, score: state.nps.score }),
      category: 'general',
      via: 'nps',
      pageExtra: () => ({ score: state.nps.score }),
      sentText: () => t('pulse.written.sent'),
      onSent: () => schedulePromptAutoHide(true),
    });
    followup.appendChild(form.root);
  }
  body.appendChild(followup);
}

function onNpsScore(score) {
  const facts = historyFacts();
  const ctx = { activeDays: activeDayCount(state, new Date(), facts), answeredCount: facts.answeredCount, lang: getLocale() };
  const result = answerNps(state, { score, ctx }, new Date());
  if (!result.changed) return;
  commit(result.state);
  const xp = awardXp('tap');
  trackEvent('nps_submit', { score_bucket: npsBucket(score) });
  trackEvent('pulse_prompt', { kind: 'nps', action: 'answered' });
  const body = $('pulsePromptBody');
  renderNps(body, { xp });
  body?.querySelector(`[data-score="${score}"]`)?.focus();
  // Answered: the card leaves by itself unless a reason is being written.
  schedulePromptAutoHide(true, PROMPT_IDLE_HIDE_MS);
  scheduleFlush();
}

/** A dialog opened over the prompt (e.g. a quiz was started): step aside until it closes. */
function onModalsChanged() {
  const open = anyModalOpen();
  if (promptKind) {
    if (open !== promptSuspended) {
      promptSuspended = open;
      renderPromptVisibility();
    }
    return;
  }
  // A dialog just closed (a finished quiz, for instance): a natural pause.
  if (!open) setTimeout(maybeAsk, PROMPT_AFTER_MODAL_MS);
}

function renderPromptVisibility() {
  if (promptKind === 'nudge') {
    $('feedbackNudge')?.classList.toggle('hidden', promptSuspended);
    return;
  }
  const card = $('pulsePromptCard');
  if (card) card.hidden = promptSuspended || !promptKind;
}

// ─── Full feedback form (js/ui.js owns the form; these are its hooks) ─

function renderFormMood({ pop = 0 } = {}) {
  const today = localDayKey(new Date());
  const selected = state.mood.day === today ? state.mood.rating : 0;
  renderFaces($('feedbackMood'), { selected, onPick: onFormMood, pop });
}

function onFormMood(rating) {
  const result = setFormMood(state, { rating, ctx: { lang: getLocale() } }, new Date());
  if (!result.changed) return;
  commit(result.state);
  if (result.rating) {
    formMoodXp = awardXp('tap') || formMoodXp;
    trackEvent('pulse_rating', { context: 'form', rating: result.rating });
  }
  renderFormMood({ pop: result.rating });
  $('feedbackMood')?.querySelector(`[data-rating="${rating}"]`)?.focus();
  scheduleFlush();
}

function currentFormMood() {
  return state.mood.day === localDayKey(new Date()) ? state.mood.rating : 0;
}

// ─── Wiring ────────────────────────────────────────────────

function rerenderForLocale() {
  if (sessionView && !$('pulseSessionReaction')?.hidden) {
    // Rebuild the comment field too, unless something is being typed in it.
    if (sessionView.form && !sessionView.form.value()) sessionView.form = null;
    renderSessionReaction();
  }
  refreshFlags();
  if ($('pulseReportModal')?.style.display === 'block') renderReport();
  if ($('pulseHubModal')?.style.display === 'block') {
    renderChangelog(hubUnseen);
    renderPoll($('pulseHubPoll'));
  }
  if (promptKind && promptKind !== 'nudge') renderPrompt();
  if ($('feedbackModal')?.style.display === 'block') renderFormMood();
}

function wire() {
  $('pulseHubBtn')?.addEventListener('click', openHub);
  $('pulseChangelogMore')?.addEventListener('click', () => {
    changelogExpanded = true;
    renderChangelog(hubUnseen);
    $('pulseChangelogList')?.querySelector('li:nth-child(6)')?.scrollIntoView?.({ block: 'nearest' });
  });
  $('pulseHubFeedbackBtn')?.addEventListener('click', () => {
    deps.closeModal?.($('pulseHubModal'));
    deps.openFeedbackModal?.();
  });
  $('feedbackThanksHubBtn')?.addEventListener('click', () => {
    deps.closeModal?.($('feedbackModal'));
    openHub();
  });
  $('pulseReportFullBtn')?.addEventListener('click', openFullFormForReport);
  $('pulsePromptClose')?.addEventListener('click', () => closePrompt({ dismissed: true }));
  $('pulsePromptCard')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closePrompt({ dismissed: true });
    }
  });

  // The nudge toast itself is wired in js/ui.js (which also keeps the legacy
  // asn_feedback_nudge_v1 flag); here its outcome is mirrored into our state.
  $('feedbackNudgeOpenBtn')?.addEventListener('click', () => {
    if (promptKind === 'nudge') trackEvent('pulse_prompt', { kind: 'nudge', action: 'answered' });
    commit({ ...state, nudge: 'opened' });
    promptKind = promptKind === 'nudge' ? '' : promptKind;
  });
  for (const id of ['feedbackNudgeDismissBtn', 'feedbackNudgeCloseBtn']) {
    $(id)?.addEventListener('click', () => {
      if (promptKind === 'nudge') trackEvent('pulse_prompt', { kind: 'nudge', action: 'dismissed' });
      commit(notePromptDismissed(state, 'nudge', new Date()));
      promptKind = promptKind === 'nudge' ? '' : promptKind;
    });
  }

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(onModalsChanged);
    document.querySelectorAll('.modal').forEach((modal) => {
      observer.observe(modal, { attributes: true, attributeFilter: ['style'] });
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow({ keepalive: true });
    else if (state.queue.length) scheduleFlush();
  });
  window.addEventListener('online', () => {
    if (state.queue.length) scheduleFlush(1000);
  });

  onLocaleChange(rerenderForLocale);
}

/**
 * Start the feedback pulse. Called once from initApp() in js/ui.js.
 * @param {object} options
 * @param {(modal: HTMLElement) => void} options.openModal
 * @param {(modal: HTMLElement) => void} options.closeModal
 * @param {(opts?: object) => void} options.openFeedbackModal  opens the full form
 * @param {() => boolean} [options.isQuizInProgress]
 * @param {() => void} [options.onXpAwarded]  refresh XP displays
 * @param {(unlocked: object[]) => void} [options.showMilestone]
 */
export function initPulseUi(options = {}) {
  if (ready || typeof document === 'undefined') return;
  deps = options;
  visitStartedAt = Date.now();
  const stored = readPulseState();
  const visited = noteVisit(stored, new Date());
  state = visited;
  if (visited !== stored) commit(visited);
  else hasPersisted = (() => { try { return localStorage.getItem(PULSE_STORAGE_KEY) !== null; } catch { return false; } })();
  ready = true;
  wire();
  renderHubDot();
  promptTimer = setInterval(maybeAsk, PROMPT_CHECK_MS);
  if (state.queue.length) scheduleFlush(5000);
}

/** The quiz summary is on screen: offer the one-tap reaction and the report flags. */
export function pulseOnQuizSummary({ session } = {}) {
  const box = $('pulseSessionReaction');
  if (!ready || !box || !session) return;
  const id = String(session.sessionId || `qs_${session.startedAt || 'unknown'}`);
  if (!sessionView || sessionView.id !== id) sessionView = { id, session, xp: 0, form: null };
  sessionOrigin(session);
  box.hidden = false;
  renderSessionReaction();

  const list = $('quizSumExplanationsList');
  if (list) {
    const items = (session.questions || []).map((q, i) => (q ? { q, i } : null)).filter(Boolean);
    Array.from(list.children).forEach((node, n) => {
      const item = items[n];
      if (!item) return;
      appendInlineFlag(node, questionTarget({ session, question: item.q, userAnswer: session.answers?.[item.i], view: 'summary' }));
    });
  }
}

/** A question was answered and its explanation is on screen: offer the report flag. */
export function pulseOnQuizExplanation({ session, question, userAnswer, examId, taskId } = {}) {
  const host = $('pulseQuestionReport');
  if (!ready || !host || !question) return;
  clear(host);
  host.appendChild(createFlag(questionTarget({ session, question, userAnswer, examId, taskId, view: 'explanation' })));
  host.hidden = false;
}

/** A question just got a Bad vote: ask what was wrong with it (optional; the vote is already recorded). */
export function pulseAskBadReason({ session, question, userAnswer, examId, taskId } = {}) {
  if (!ready || !oneLine(question?.question)) return;
  openReport(questionTarget({ session, question, userAnswer, examId, taskId, view: 'bad_vote' }), document.activeElement);
}

/** The history review rendered one <details> per entry: add a report flag to each. */
export function pulseDecorateHistoryList(container, entries) {
  if (!ready || !container || !Array.isArray(entries)) return;
  Array.from(container.children).forEach((node, n) => {
    const h = entries[n];
    if (!h) return;
    appendInlineFlag(node.querySelector(':scope > div') || node, questionTarget({
      question: h, userAnswer: h.userAnswer, examId: h.examId, taskId: h.taskId, view: 'history',
    }));
  });
}

/** One unsolicited prompt, if the coordinator allows it right now. */
export function pulseMaybeAsk() {
  maybeAsk();
}

/** The full form was opened (optionally with a context from a question report). */
export function pulseOnFeedbackOpen({ context } = {}) {
  const modal = $('feedbackModal');
  if (!modal) return;
  modal.classList.remove('pulse-sent');
  formMoodXp = 0;
  const box = $('feedbackContext');
  if (box) box.hidden = !context?.preview;
  const preview = $('feedbackContextText');
  if (preview) preview.textContent = context?.preview || '';
  const xp = $('feedbackThanksXp');
  if (xp) xp.hidden = true;
  // A report continued here has its own length budget, so the default
  // placeholder ("…within 1000 characters") would contradict the counter.
  const textarea = $('feedbackTextarea');
  if (textarea) {
    textarea.placeholder = context?.preview
      ? t('pulse.report.notePlaceholder')
      : t('feedbackModal.contentPlaceholder');
  }
  if (ready) renderFormMood();
}

/** The `page` field for a full-form submission: location hash + where it came from + mood. */
export function pulseFeedbackPage({ context } = {}) {
  return buildPageContext({
    hash: typeof location !== 'undefined' ? location.hash : '',
    via: context?.via || '',
    extra: { ...(context?.pageExtra || {}), mood: ready ? currentFormMood() || '' : '' },
  });
}

/** The full form was sent: specific thanks, capped XP, and the way to the changelog. */
export function pulseOnFeedbackSent({ result, context, category } = {}) {
  const modal = $('feedbackModal');
  if (!modal) return;
  const xp = ready ? awardXp('written') : 0;
  const next = $('feedbackThanksNext');
  if (next) next.textContent = result?.issueUrl ? t('pulse.form.thanksPublic') : t('pulse.form.thanksStored');
  const xpNode = $('feedbackThanksXp');
  if (xpNode) {
    xpNode.hidden = !xp;
    xpNode.textContent = xp ? t('pulse.xp.written', { xp }) : '';
  }
  modal.classList.add('pulse-sent');
  // The form (and the focused Send button) is gone now: move focus to the
  // confirmation so it is read out and the next Tab reaches its actions.
  ($('feedbackThanks') || modal).focus({ preventScroll: true });
  if (!ready) return;
  markWrittenFeedbackGiven();
  try {
    context?.onSent?.();
  } catch {
    // a context callback must never break the confirmation
  }
  trackEvent('feedback_sent', { source: context?.via || 'form', category: String(category || '') });
}
