import { callAi, callAiOnce, callAiStream, submitAiBatch, resumeAiBatch, getActiveProvider, getActiveProviderLabel, isAiBatchEligible, markAiBatchUnavailable } from './ai.js';
import { createAiScheduler } from './aiScheduler.js';
import { EXAM_ID_TO_HASH, EXAM_CATEGORIES } from './exams.js';
import { trackEvent } from './analytics.js';
import { hydrateMascots, renderMascot, mascotMoodForEmoji } from './mascot.js';
import { COMMON_STEPS, COMMON_STEP_TITLES } from './data/common-steps.js';
import { applyResourceGroupDefaults } from './data/common-defaults.js';
import {
  getApiKey,
  saveApiKeyFromInput,
  clearApiKey,
  getOpenAiApiKey,
  saveOpenAiApiKey,
  clearOpenAiApiKey,
  getAiProvider,
  setAiProvider,
  resetAppStorage,
  getUserName,
  setUserName,
  addXp,
  getXpSummary,
  getStreakInfo,
  getStudyReminderEnabled,
  setStudyReminderEnabled,
  claimStudyReminderToday,
  setLastExamId,
  getCelebratedStreakMilestone,
  setCelebratedStreakMilestone,
  addQuizResult,
  getQuizHistory,
  getOpenMistakes,
  getQuizAnalytics,
  exportQuizHistory,
  getTheme,
  setTheme,
  getEffectiveTheme,
  getSmartReviewCombined,
  addReviewSchedule,
  getMissionsSummary,
  recordMissionEvent,
  getExamDateEntry,
  setExamDate,
  clearExamDate,
  markExamPassed,
  markExamCelebrated,
} from './storage.js';
import { clearVote, getExistingVote, submitVote } from './votes.js';
import { initLeaderboardUi } from './leaderboardUi.js';
import { initShareUi, notifyShareMoment, openShareDialog } from './shareUi.js';
import { initDailyHub, refreshDailyHub, dailyXpReasonLabel } from './dailyHub.js';
import { initDojo } from './dojoUi.js';
import { encodeFeedbackImage, isFeedbackApiEnabled, MAX_FEEDBACK_IMAGES, sendFeedback } from './feedbackApi.js';
import {
  initPulseUi,
  pulseDecorateHistoryList,
  pulseFeedbackPage,
  pulseMaybeAsk,
  pulseOnFeedbackOpen,
  pulseOnFeedbackSent,
  pulseOnQuizExplanation,
  pulseOnQuizSummary,
} from './pulseUi.js';
import { quizHistoryToCsv } from './quizCsv.js';
import { taskStatementLines, taskStatementCopyText } from './roadmapTaskStatement.js';
import {
  buildResourceLinksMarkdown,
  buildResourceLinksCsv,
  buildStudyRouteMarkdown,
  buildGlossaryCsv,
} from './studyPack.js';
import { escapeHtml, escapeRegExp } from './utils.js';
import { includesMessage } from './i18n.js';
import {
  parseQuizResponse,
  looksLikeQuizJson,
  indexToLetter,
  getComboMultiplier,
  getComboLabel,
  createQuizSession,
  recordAnswer,
  getSessionSummary,
  buildQuizSystemPrompt,
  buildQuizUserPrompt,
  buildSpeedQuizSystemPrompt,
  buildMockQuizSystemPrompt,
  buildGeneralQuizUserPrompt,
  buildAnswerPositionHint,
  selectTaskResources,
  selectResourcesForUnit,
  buildResourceGroundingHint,
  getExamLevel,
  QUIZ_MODE_CONFIG,
  EXAM_MOCK_CONFIG,
  isSessionComplete,
  formatTime,
} from './quiz.js';
import { initChat, resetChat } from './chat.js';
import { getDailyChallengeQuestions } from './data/daily-challenge.js';
import { getOfflineExamPlan, getOfflineExamQuestions } from './data/offline-exam-bank.js';
import { t, getLocale, setLocale, onLocaleChange, translateStaticElements, getLocalizedUrl } from './i18n.js';
import { getRegisteredLocaleCodes, getLocaleLabel } from './localeRegistry.js';
import { clearLearningEvents, recordLearningEvent } from './learningEvents.js';
import {
  PLANNER_MIN_QUESTIONS,
  buildExamBlueprint,
  compactBlueprint,
  buildSlotPromptSuffix,
  correctChoiceText,
} from './examPipeline.js';
import { listUnits, indexUnitsByTask } from './cards.js';
import { initCaseLessons } from './caseLessonsUi.js';
import { runBatchChain, isResumableChain } from './examBatchChain.js';
import { getExamLifecycleNotice } from './examLifecycle.js';
import { HOME_VIEW_ID, examProgressPercent, focusViewHeading, renderHome, setVisibleView, wireSkipLink } from './home.js';
import { generateExamQuestions, planBlueprint, allowedUrlsFor, citableFor, withCuratedLinks, materialFor, designFor, DEFAULT_SLOT_CONCURRENCY } from './examGenerator.js';
import { sanitizeExplanationUrls } from './examJudge.js';
import {
  SET_STATUS,
  createExamSet,
  appendExamSetQuestion,
  finalizeExamSet,
  updateExamSet,
  replaceExamSetQuestions,
  listExamSets,
  deleteExamSet,
  markInterruptedExamSets,
  summarizeExamSet,
  createAttempt,
  recordAttemptAnswer,
  finishAttempt,
  listAttempts,
  clearExamSetStorage,
} from './examSets.js';
import { renderMarkdownToSafeHtml } from './markdown.js';
import {
  describeExamSchedule,
  messageKeyForStage,
  shouldCelebratePass,
} from './examSchedule.js';
import { buildResourceIndex, searchResources, searchResourcesMulti, selectAiCandidates, buildExamKeywordCatalog, augmentTermsWithCatalog, buildAugmentedScoringQuery } from './resourceSearch.js';
import { AI_RELIABILITY_CONFIG } from './config.js';

function createTrackedQuizSession(options) {
  const session = createQuizSession(options);
  trackEvent('quiz_start', {
    exam_id: options?.examId,
    mode: options?.mode || 'single',
  });
  return session;
}

/**
 * Return locale-aware title: jpTitle for 'ja', title (English) for 'en'.
 * Falls back to whichever is available.
 */
function localizedTitle(obj) {
  if (!obj) return '';
  if (getLocale() === 'ja') return obj.jpTitle || obj.title || '';
  return obj.title || obj.jpTitle || '';
}

/**
 * Return locale-aware description lines.
 * Uses descriptionEn (if available) for 'en', description for 'ja'.
 */
function localizedDescription(obj) {
  if (!obj) return [];
  if (getLocale() === 'en' && obj.descriptionEn) return obj.descriptionEn;
  return obj.description || [];
}

/**
 * Return locale-aware knowledge array.
 * Uses knowledgeEn (if available) for 'en', knowledge for 'ja'.
 */
function localizedKnowledge(obj) {
  if (!obj) return [];
  if (getLocale() === 'en' && obj.knowledgeEn) return obj.knowledgeEn;
  return obj.knowledge || [];
}

/**
 * Return locale-aware subtitle.
 */
function localizedSubtitle(exam) {
  if (!exam) return '';
  if (getLocale() === 'en') return exam.subtitleEn || t('header.subtitle');
  return exam.subtitle || '';
}

/**
 * Return locale-aware resource label.
 */
function localizedResourceLabel(section) {
  if (!section) return '';
  if (getLocale() === 'en' && section.labelEn) return section.labelEn;
  return section.label || '';
}

/**
 * Return locale-aware resource item title.
 */
function localizedResourceTitle(item) {
  if (!item) return '';
  if (getLocale() === 'en' && item.titleEn) return item.titleEn;
  return item.title || '';
}

/**
 * Return locale-aware resource item note.
 */
function localizedResourceNote(item) {
  if (!item) return '';
  if (getLocale() === 'en' && item.noteEn) return item.noteEn;
  return item.note || '';
}

/**
 * Return locale-aware resource item technical level (issue #137).
 * AWS numeric levels (e.g. 'Level 200') are language-neutral, so most items
 * only set `level`; `levelEn` is optional for cases needing different phrasing.
 */
function localizedResourceLevel(item) {
  if (!item) return '';
  if (getLocale() === 'en' && item.levelEn) return item.levelEn;
  return item.level || '';
}

/**
 * Return locale-aware domain description.
 */
function localizedDomainDescription(domain) {
  if (!domain) return '';
  if (getLocale() === 'en' && domain.descriptionEn) return domain.descriptionEn;
  return domain.description || '';
}

/**
 * Return locale-aware quiz mode label from config.
 */
function localizedModeLabel(config) {
  if (!config) return '';
  if (getLocale() === 'en' && config.labelEn) return config.labelEn;
  return config.label || '';
}

let chartInstance = null;

const XP_RULES = {
  link: 2,
  explain: 5,
  quiz: 10,
  // Feedback XP (one-tap signals and written feedback) is decided and capped
  // by planPulseXp() in js/pulse.js.
};

// localStorage key used to record the last day Daily Challenge XP was awarded.
// The Daily Challenge (issue #34) is deterministic, free, and replayable, so
// without a guard a user could re-enter the same five questions and farm the
// base `quiz` XP without limit (reason 'quiz' only caps the once-daily 2x
// bonus, never the base award). Like the feedback XP cap (planPulseXp in
// js/pulse.js), it gates only the XP award to once per local day; play stays
// unlimited.
const DAILY_CHALLENGE_XP_DAY_KEY = 'asn_daily_challenge_xp_day';

// localStorage key recording the last state of the lightweight feedback nudge
// (issue #100). Stored value is one of: 'dismissed' (user closed/declined the
// nudge) or 'opened' (user acted on it). Either way the nudge is not shown
// again, so it stays gentle and non-repetitive. This only affects the optional
// nudge; the feedback button/modal are always available regardless.
const FEEDBACK_NUDGE_KEY = 'asn_feedback_nudge_v1';

/** Local YYYY-MM-DD day string, matching storage.js's getLocalDayString(). */
function feedbackLocalDayString(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function initApp({ exams, getExamById, defaultExamId, startAtHome = false }) {
  const els = getElements();

  // Brand mascot (ナビ丸): fill the static [data-mascot] placeholders (toasts, XP walker).
  hydrateMascots(document);

  /**
   * True only when `examId` maps to a real exam in the exams catalog. Guards
   * against pseudo-exam sentinels like '__beginner__' (which are truthy but
   * have no exam record) leaking into result/XP tagging.
   * @param {string | undefined | null} examId
   * @returns {boolean}
   */
  function isRealExamId(examId) {
    if (!examId) return false;
    try {
      return Boolean(getExamById(examId));
    } catch {
      return false;
    }
  }

  /** The open exam, or null on a page that is not an exam (the beginner's guide). */
  function currentExam() {
    return isRealExamId(state.examId) ? getExamById(state.examId) : null;
  }

  // Session id of the Daily Challenge session that first claimed today's XP
  // award. Only that session keeps awarding base XP for its questions; later
  // replays on the same local day award nothing (see DAILY_CHALLENGE_XP_DAY_KEY).
  let dailyXpAwardedSessionId = '';

  /** @type {null | { type: 'explain', examId: string, term: string, taskContext: string } | { type: 'quiz', examId: string, taskId: string, taskTitle: string, taskContext: string }} */
  let lastAiRequest = null;

  const VOTE_SELECTED_CLASSES = ['bg-gray-900', 'text-white', 'border-gray-900', 'hover:bg-gray-800'];
  const VOTE_NORMAL_CLASSES = ['bg-white', 'text-gray-700', 'border-gray-200', 'hover:bg-gray-100'];

  function setVoteButtonState(btn, { selected, disabled }) {
    if (!btn) return;
    btn.disabled = Boolean(disabled);
    btn.classList.toggle('opacity-60', Boolean(disabled));
    btn.classList.toggle('cursor-not-allowed', Boolean(disabled));

    const add = selected ? VOTE_SELECTED_CLASSES : VOTE_NORMAL_CLASSES;
    const remove = selected ? VOTE_NORMAL_CLASSES : VOTE_SELECTED_CLASSES;
    btn.classList.add(...add);
    btn.classList.remove(...remove);
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }

  function applyVoteGroupStyles(groupEl, selectedValue, { disabled } = {}) {
    if (!groupEl) return;
    groupEl.querySelectorAll('button[data-action="vote"]').forEach((b) => {
      const v = String(b.dataset.vote || '').trim();
      setVoteButtonState(b, { selected: v && v === selectedValue, disabled });
    });
  }

  function buildAiVoteTargetId(req) {
    if (!req) return '';
    const examId = String(req.examId || '');
    if (req.type === 'explain') {
      return `explain|${examId}|${String(req.term || '').trim()}`;
    }
    if (req.type === 'quiz') {
      const taskId = String(req.taskId || '').trim();
      return taskId ? `quiz|${examId}|${taskId}` : `quiz|${examId}|${String(req.taskTitle || '').trim()}`;
    }
    return '';
  }

  function applyBinaryVoteStyles({ goodBtn, badBtn, value, disabled }) {
    setVoteButtonState(goodBtn, { selected: value === 'good', disabled });
    setVoteButtonState(badBtn, { selected: value === 'bad', disabled });
  }

  function reflectAiVoteUi() {
    const targetId = buildAiVoteTargetId(lastAiRequest);
    const existing = targetId ? getExistingVote({ targetType: 'ai', targetId }) : null;
    applyBinaryVoteStyles({
      goodBtn: els.aiVoteGoodBtn,
      badBtn: els.aiVoteBadBtn,
      value: existing,
      disabled: !targetId,
    });
  }

  function voteAi(value) {
    const targetId = buildAiVoteTargetId(lastAiRequest);
    if (!targetId) return { ok: false, reason: 'missing_ai_request' };
    const examId = String(lastAiRequest?.examId || '');
    const kind = String(lastAiRequest?.type || '');

    const existing = getExistingVote({ targetType: 'ai', targetId });
    if (existing === value) {
      return clearVote({
        targetType: 'ai',
        targetId,
        meta: {
          exam_id: examId,
          ai_kind: kind,
          ai_term: kind === 'explain' ? String(lastAiRequest?.term || '') : undefined,
          ai_task_id: kind === 'quiz' ? String(lastAiRequest?.taskId || '') : undefined,
          ai_task_title: kind === 'quiz' ? String(lastAiRequest?.taskTitle || '') : undefined,
        },
      });
    }

    return submitVote({
      targetType: 'ai',
      targetId,
      value,
      meta: {
        exam_id: examId,
        ai_kind: kind,
        ai_term: kind === 'explain' ? String(lastAiRequest?.term || '') : undefined,
        ai_task_id: kind === 'quiz' ? String(lastAiRequest?.taskId || '') : undefined,
        ai_task_title: kind === 'quiz' ? String(lastAiRequest?.taskTitle || '') : undefined,
      },
    });
  }

  function updateAiRetryButton({ visible, disabled } = {}) {
    if (!els.aiRetryBtn) return;
    const isVisible = visible ?? Boolean(lastAiRequest);
    els.aiRetryBtn.classList.toggle('hidden', !isVisible);
    els.aiRetryBtn.disabled = disabled ?? false;
    els.aiRetryBtn.classList.toggle('opacity-60', els.aiRetryBtn.disabled);
    els.aiRetryBtn.classList.toggle('cursor-not-allowed', els.aiRetryBtn.disabled);
  }

  /** Active quiz session (null when not in quiz mode) */
  let quizSession = null;

  /** Background batch state (Gemini 3 mock generation) */
  let batchInProgress = false;
  let pendingBatchSession = null; // session ready to start when user clicks "クイズを開始する"
  let pendingBatchRequest = null;

  // ── Exam sets (IndexedDB, #225 design §7) ──
  // Every session that produces or imports questions gets an ExamSet, saved
  // question by question; every run through a set gets an Attempt. Storage
  // failures are logged and never block the quiz.
  markInterruptedExamSets()
    .catch(() => {})
    .then(() => resumePendingBatchSets())
    .catch((err) => console.warn('[batch] resume failed:', err));

  async function attachExamSet(session, { source, title, questions = [] }) {
    if (!session || session.setId) return null;
    try {
      const set = await createExamSet({
        examId: session.examId, mode: session.mode, source, title,
        requested: session.questionCount, questions,
      });
      session.setId = set.id;
      // Imported questions get their stored ids so answers can reference them.
      set.questions.forEach((q, i) => { if (session.questions[i]) session.questions[i].id = q.id; });
      return set;
    } catch (err) {
      console.warn('[examSets] create failed:', err);
      return null;
    }
  }

  async function persistSessionQuestion(session, index, question) {
    if (!session?.setId || !question) return;
    try {
      // Generated sets carry the blueprint slot the question was written for
      // (questions arrive in completion order); otherwise the position is the slot.
      const stored = await appendExamSetQuestion(session.setId, { ...question, slotIndex: Number.isInteger(question.slotIndex) ? question.slotIndex : index });
      if (stored) question.id = stored.id;
    } catch (err) {
      console.warn('[examSets] append failed:', err);
    }
    recordGeneratedQuestionEvent(session, question);
  }

  // Learning event (#225 §9): ids only, no question text.
  function recordGeneratedQuestionEvent(session, question) {
    recordLearningEvent({
      type: 'question_generated', examId: session.examId, mode: session.mode, setId: session.setId,
      questionId: question.id, domainId: question.domainId, taskId: question.taskId, unitId: question.unitId,
      judgeScore: question.judge?.score,
    });
  }

  async function finalizeSessionSet(session, metrics = {}) {
    if (!session?.setId) return;
    try { await finalizeExamSet(session.setId, { metrics }); } catch (err) { console.warn('[examSets] finalize failed:', err); }
  }

  // Serialized so the attempt exists before its first answer is recorded.
  let attemptChain = Promise.resolve();
  function recordSessionAnswer(session, question, { userAnswer, isCorrect, elapsedMs, xpEarned }) {
    if (!session?.setId) return;
    attemptChain = attemptChain.then(async () => {
      if (!session.attemptId) {
        const attempt = await createAttempt({ setId: session.setId, examId: session.examId, mode: session.mode });
        session.attemptId = attempt.id;
      }
      await recordAttemptAnswer(session.attemptId, { questionId: question?.id, userAnswer, isCorrect, elapsedMs, xpEarned });
    }).catch((err) => console.warn('[examSets] record answer failed:', err));
  }

  // Start a saved set as a new session (from the set library).
  function startExamSetSession(set) {
    const exam = getExamById(set.examId);
    if (!exam) return;
    const session = createTrackedQuizSession({ examId: set.examId, mode: set.mode });
    session.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    session.questionCount = set.questions.length;
    session.questions = set.questions.map((q) => ({ ...q }));
    session.preGenerate = true;
    session.setId = set.id;
    const request = {
      type: 'quiz',
      examId: set.examId,
      taskId: '',
      taskTitle: set.title || exam.code,
      taskContext: '',
      isDashboardQuiz: true,
    };
    closeModal(els.examSetsModal);
    beginPreparedSession(session, request);
  }

  async function renderExamSetsModal() {
    const list = els.examSetsList;
    if (!list) return;
    let sets = [];
    let attempts = [];
    try {
      [sets, attempts] = await Promise.all([listExamSets(), listAttempts()]);
    } catch (err) {
      console.warn('[examSets] list failed:', err);
    }
    const attemptsBySet = attempts.reduce((m, a) => m.set(a.setId, (m.get(a.setId) || 0) + 1), new Map());
    if (els.examSetsEmpty) els.examSetsEmpty.classList.toggle('hidden', sets.length > 0);
    list.innerHTML = sets.map((set) => {
      const exam = getExamById(set.examId);
      const summary = summarizeExamSet(set);
      const config = QUIZ_MODE_CONFIG[set.mode] || QUIZ_MODE_CONFIG.single;
      const statusKey = Object.values(SET_STATUS).includes(set.status) ? set.status : 'failed';
      const badgeClass = {
        ready: 'bg-emerald-100 text-emerald-700',
        partial: 'bg-amber-100 text-amber-700',
        failed: 'bg-red-100 text-red-700',
      }[statusKey] || 'bg-indigo-100 text-indigo-700';
      const taken = attemptsBySet.get(set.id) || 0;
      const date = new Date(set.createdAt);
      const dateLabel = Number.isNaN(date.getTime()) ? '' : date.toLocaleString(getLocale() === 'ja' ? 'ja-JP' : 'en-US');
      return `
        <div class="rounded-lg border border-gray-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center gap-3" data-set-id="${escapeHtml(set.id)}" data-set-status="${escapeHtml(statusKey)}">
          <div class="flex-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <span class="text-xs font-bold text-indigo-700">${escapeHtml(exam?.code || set.examId)}</span>
              <span class="text-xs text-gray-500">${escapeHtml(localizedModeLabel(config))}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}" data-set-status-label>${escapeHtml(t(`examSets.status.${statusKey}`))}</span>
            </div>
            <div class="text-sm text-gray-800 font-medium truncate">${escapeHtml(set.title || '')}</div>
            <div class="text-xs text-gray-500 mt-1">
              <span data-set-progress>${escapeHtml(t('examSets.progress', { done: summary.done, requested: summary.requested }))}</span>
              · ${escapeHtml(t('examSets.attempts', { count: taken }))}
              ${set.metrics?.judged ? `· <span data-set-judge>${escapeHtml(t('examSets.metrics.judge', { passed: set.metrics.passed ?? 0, judged: set.metrics.judged }))}</span>` : ''}
              ${set.metrics?.largestCluster > 1 ? `· <span data-set-cluster>${escapeHtml(t('examSets.metrics.cluster', { n: set.metrics.largestCluster }))}</span>` : ''}
              ${dateLabel ? `· ${escapeHtml(dateLabel)}` : ''}
            </div>
          </div>
          <div class="flex items-center gap-2 flex-shrink-0">
            ${summary.startable ? `<button type="button" data-set-action="start" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1"><i class="fas fa-play"></i> ${escapeHtml(t(taken > 0 ? 'examSets.retry' : 'examSets.start'))}</button>` : ''}
            <button type="button" data-set-action="delete" class="px-3 py-1.5 bg-white hover:bg-gray-50 text-gray-600 border border-gray-200 rounded-lg text-xs font-medium transition-colors" aria-label="${escapeHtml(t('examSets.delete'))}: ${escapeHtml(set.title || '')}"><i class="fas fa-trash"></i></button>
          </div>
        </div>`;
    }).join('');
  }

  async function openExamSetsModal() {
    await renderExamSetsModal();
    openModal(els.examSetsModal);
  }

  els.dashboardExamSetsBtn?.addEventListener('click', () => { openExamSetsModal(); });
  els.quizModeSetsBtn?.addEventListener('click', () => {
    closeModal(els.quizModeModal);
    openExamSetsModal();
  });
  els.examSetsList?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-set-action]');
    const row = e.target.closest('[data-set-id]');
    if (!btn || !row) return;
    const setId = row.dataset.setId;
    if (btn.dataset.setAction === 'delete') {
      if (!window.confirm(t('examSets.confirmDelete'))) return;
      try { await deleteExamSet(setId); } catch (err) { console.warn('[examSets] delete failed:', err); }
      await renderExamSetsModal();
      return;
    }
    if (btn.dataset.setAction === 'start') {
      const set = (await listExamSets()).find((s) => s.id === setId);
      if (set) startExamSetSession(set);
    }
  });

  /** Helper to get/set current parsed quiz (shared between initApp scope and module-level renderInteractiveQuiz) */
  function getCurrentParsedQuiz() {
    return window.__currentParsedQuiz || null;
  }
  function setCurrentParsedQuiz(q) {
    window.__currentParsedQuiz = q;
  }

  async function runAiRequest(req) {
    const exam = getExamById(req.examId);
    updateAiRetryButton({ visible: true, disabled: true });
    if (req.type === 'explain') {
      const ok = await explainTerm({ els, exam, examId: req.examId, term: req.term, taskContext: req.taskContext });
      if (ok) {
        const result = addXp({ amount: XP_RULES.explain, reason: 'explain' });
        if (result?.unlocked?.length) {
          showMilestoneToast({ els, unlocked: result.unlocked });
        }
        renderXpDashboard({ els, exam: getExamById(req.examId), state });
        renderLearningStatus({ els, exam: getExamById(req.examId), state });
      }
      return;
    }
    // Quiz: generate but do NOT award XP yet — wait for user answer
    const ok = await generateQuiz({
      els,
      exam,
      examId: req.examId,
      taskTitle: req.taskTitle,
      taskId: req.taskId,
      taskContext: req.taskContext,
      session: quizSession,
      isDashboardQuiz: req.isDashboardQuiz,
      domainId: typeof state.currentDomainId === 'number' ? state.currentDomainId : null,
      onQuestionGenerated: async (question) => {
        // Sequential modes save before the question is shown (#225).
        if (!quizSession) return;
        await attachExamSet(quizSession, { source: 'ai', title: req.taskTitle });
        await persistSessionQuestion(quizSession, quizSession.currentIndex, question);
        if (quizSession.currentIndex + 1 >= quizSession.questionCount) await finalizeSessionSet(quizSession);
      },
    });
    if (ok && quizSession) {
      updateQuizProgress();
    }
    // XP is awarded in handleQuizAnswer after user picks a choice
  }

  els.aiRetryBtn?.addEventListener('click', async () => {
    if (!lastAiRequest) return;
    await runAiRequest(lastAiRequest);
  });

  // Quiz: "Next question" button
  els.quizNextBtn?.addEventListener('click', async () => {
    if (!lastAiRequest || lastAiRequest.type !== 'quiz') return;
    if (!quizSession) return;

    if (isSessionComplete(quizSession)) {
      showQuizSummary({ els, session: quizSession });
      return;
    }

    // Sessions with a question list (generated sets, saved sets, daily / offline / review)
    if (quizSession.preGenerate) {
      if (quizSession.questions[quizSession.currentIndex]) {
        showSessionQuestion(quizSession);
        return;
      }
      if (quizSession.generation?.running) {
        // Ahead of the generator: wait for the next question to arrive.
        showWaitingForNext(quizSession);
        return;
      }
      if (quizSession.generation) {
        // Generation ended short of the requested count and nothing more will come.
        endSessionHere(quizSession);
        return;
      }
    }

    // Otherwise generate next question
    await runAiRequest(lastAiRequest);
  });

  // --- Quiz Mode Selection ---
  let selectedQuizMode = 'quick5';

  // A practice exam can start right away (questions are generated while the
  // learner answers) or be generated as a whole by the Gemini Batch API in the
  // background. The choice is only offered when the Batch API is usable; the
  // last choice is remembered.
  const MOCK_START_MODE_KEY = 'asn_mock_start_mode';
  const mockStartRadios = () => Array.from(els.quizMockStartOptions?.querySelectorAll('input[name="quizMockStart"]') || []);
  function getMockStartMode() {
    return mockStartRadios().find((r) => r.checked)?.value === 'batch' ? 'batch' : 'now';
  }
  function reflectMockStartOptions() {
    if (!els.quizMockStartOptions) return;
    els.quizMockStartOptions.classList.toggle('hidden', !(selectedQuizMode === 'mock' && isAiBatchEligible()));
  }
  {
    let saved = 'now';
    try { saved = localStorage.getItem(MOCK_START_MODE_KEY) === 'batch' ? 'batch' : 'now'; } catch { /* ignore */ }
    mockStartRadios().forEach((r) => { r.checked = r.value === saved; });
  }
  els.quizMockStartOptions?.addEventListener('change', () => {
    try { localStorage.setItem(MOCK_START_MODE_KEY, getMockStartMode()); } catch { /* ignore */ }
  });

  // Mode card selection
  const modeCards = Array.from(els.quizModeCards?.querySelectorAll('.quiz-mode-card') || []);
  const syncModeCards = () => {
    for (const card of modeCards) {
      const selected = card.dataset.quizMode === selectedQuizMode;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-checked', String(selected));
      card.tabIndex = selected ? 0 : -1;
    }
  };
  const chooseModeCard = (card) => {
    if (!card) return;
    selectedQuizMode = card.dataset.quizMode || 'quick5';
    syncModeCards();
    reflectMockStartOptions();
  };
  syncModeCards();

  els.quizModeCards?.addEventListener('click', (e) => {
    chooseModeCard(e.target.closest('.quiz-mode-card'));
  });

  els.quizModeCards?.addEventListener('keydown', (e) => {
    const current = e.target.closest('.quiz-mode-card');
    if (!current) return;
    const index = modeCards.indexOf(current);
    let nextIndex = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIndex = (index + 1) % modeCards.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIndex = (index - 1 + modeCards.length) % modeCards.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = modeCards.length - 1;
    else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      chooseModeCard(current);
      return;
    } else return;

    e.preventDefault();
    const next = modeCards[nextIndex];
    chooseModeCard(next);
    next?.focus();
  });

  // Start button
  els.quizModeStartBtn?.addEventListener('click', async () => {
    if (!lastAiRequest || lastAiRequest.type !== 'quiz') return;

    const mode = selectedQuizMode;
    const config = QUIZ_MODE_CONFIG[mode] || QUIZ_MODE_CONFIG.single;

    // ── Smart Review path ──
    if (mode === 'smartReview') {
      const reviewQuestions = getSmartReviewCombined(lastAiRequest.examId);
      if (reviewQuestions.length === 0) {
        alert(getLocale() === 'ja'
          ? '復習対象の問題がまだありません。まずはクイズに挑戦しましょう！'
          : 'No questions to review yet. Try a quiz first!');
        return;
      }
      closeModal(els.quizModeModal);

      quizSession = createTrackedQuizSession({ examId: lastAiRequest.examId, mode: 'quick5' });
      quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      quizSession.questionCount = reviewQuestions.length;
      quizSession.questions = reviewQuestions.map(h => ({
        question: h.question,
        choices: h.choices,
        correctIndex: h.correctIndex,
        explanation: h.explanation,
        domainId: h.domainId ?? null,
      }));
      quizSession.preGenerate = true;
      quizSession.startedAt = Date.now();
      quizSession._isSmartReview = true;
      attachExamSet(quizSession, { source: 'smartReview', title: getLocale() === 'ja' ? 'スマート復習' : 'Smart Review', questions: quizSession.questions });

      const exam = getExamById(lastAiRequest.examId);
      showAiModal(els, getLocale() === 'ja' ? `スマート復習（${reviewQuestions.length}問）` : `Smart Review (${reviewQuestions.length} questions)`, true);
      if (els.modalContent) els.modalContent.innerHTML = '';
      if (els.modalLoading) els.modalLoading.classList.add('hidden');
      resetQuizUi(els);
      if (els.quizArea) els.quizArea.classList.remove('hidden');

      renderInteractiveQuiz({ els, quiz: quizSession.questions[0] });
      updateQuizProgress();
      if (els.quizComboBar) els.quizComboBar.classList.remove('hidden');
      if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
      if (els.quizChoices) els.quizChoices.classList.remove('hidden');
      return;
    }

    // ── Background Batch path ──
    // 「本番模擬試験（mock）」で「バックグラウンドで生成する」を選んだとき
    // （Gemini 3 系モデルで Batch API が使える場合のみ選択肢を出す）は、
    // Batch API で全問を非同期生成し、完了をトーストで通知する。
    // 既定は下の「すぐに始める」（解きながら生成）。
    if (mode === 'mock' && isAiBatchEligible() && getMockStartMode() === 'batch') {
      // 進行中のバッチがあれば二重起動を防ぐ
      if (batchInProgress) {
        alert(getLocale() === 'ja'
          ? '既にバッチ生成が進行中です。完了するまでお待ちください。'
          : t('batch.alreadyInProgress'));
        return;
      }
      closeModal(els.quizModeModal);

      // Create session (questions will be filled later)
      const session = createTrackedQuizSession({ examId: lastAiRequest.examId, mode });
      session.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      // Don't set startedAt yet — start when user clicks "クイズを開始する"
      startMockBatchInBackground({ els, session, request: lastAiRequest, config });
      return;
    }

    closeModal(els.quizModeModal);

    // Generated sessions need a key before anything is shown.
    if (!getApiKey() && !getOpenAiApiKey()) {
      openSettingsModal(els);
      return;
    }

    // Create session
    quizSession?.generation?.controller?.abort();
    quizSession = createTrackedQuizSession({ examId: lastAiRequest.examId, mode });
    quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    quizSession.startedAt = Date.now();

    if (config.preGenerate) {
      // Start on the first question; the rest is generated while answering
      await preGenerateQuestions({ els, session: quizSession, request: lastAiRequest, config });
    } else {
      // Generate first question immediately
      await runAiRequest(lastAiRequest);
    }
  });

  // --- Dashboard Quiz Button ---
  // Shared cross-domain quiz launcher used by both the carousel #dashboardQuizBtn
  // and the prominent top-screen #mainStudyCtaBtn (issue #40), so behavior is identical.
  function startDashboardStudySession() {
    const exam = getExamById(state.examId);
    lastAiRequest = {
      type: 'quiz',
      examId: state.examId,
      taskId: '',
      taskTitle: getLocale() === 'ja' ? `${exam.code} 全ドメイン横断` : `${exam.code} All Domains`,
      taskContext: '',
      isDashboardQuiz: true,
    };
    reflectAiVoteUi();
    if (els.quizModeTaskLabel) els.quizModeTaskLabel.textContent = getLocale() === 'ja'
      ? `${exam.code}（${exam.shortLabel}）全ドメイン横断クイズ`
      : `${exam.code} (${exam.shortLabel}) Cross-Domain Quiz`;
    // Update smart review count
    if (els.smartReviewCount) {
      const reviewQ = getSmartReviewCombined(state.examId);
      els.smartReviewCount.textContent = reviewQ.length > 0
        ? (getLocale() === 'ja' ? `📊 ${reviewQ.length}問の復習対象あり` : `📊 ${reviewQ.length} questions to review`)
        : (getLocale() === 'ja' ? '📊 復習対象なし（まずクイズに挑戦！）' : '📊 No questions to review (try a quiz first!)');
    }
    reflectMockStartOptions();
    openModal(els.quizModeModal);
  }

  els.dashboardQuizBtn?.addEventListener('click', startDashboardStudySession);
  els.mainStudyCtaBtn?.addEventListener('click', startDashboardStudySession);

  // --- Daily Challenge Button (API-key-free, issue #34) ---
  // 事前用意した静的問題プールから、その日の5問を決定的に出題する。
  // AIプロバイダー/APIキーは一切使わないため、キー未設定でも遊べる。
  els.dailyChallengeBtn?.addEventListener('click', () => {
    // Fall back to a real exam id whenever the current selection is not a real
    // exam (e.g. the '__beginner__' pseudo-mode, which is truthy so a plain
    // `|| 'clf-c02'` would never fire). Tagging results/XP to a non-exam id
    // would break per-exam history and getExamById lookups downstream.
    const dailyExamId = isRealExamId(state.examId) ? state.examId : 'clf-c02';
    const questions = getDailyChallengeQuestions(5, new Date(), getLocale());
    if (!questions.length) return;

    quizSession = createTrackedQuizSession({ examId: dailyExamId, mode: 'quick5' });
    quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    quizSession.questionCount = questions.length;
    quizSession.questions = questions.map(q => ({
      question: q.question,
      choices: q.choices,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      domainId: null,
    }));
    quizSession.preGenerate = true;
    quizSession.startedAt = Date.now();
    quizSession._isDailyChallenge = true;
    attachExamSet(quizSession, { source: 'daily', title: getLocale() === 'ja' ? 'デイリーチャレンジ' : 'Daily Challenge', questions: quizSession.questions });

    const dailyTitle = getLocale() === 'ja'
      ? `デイリーチャレンジ（${questions.length}問）`
      : `Daily Challenge (${questions.length} questions)`;

    lastAiRequest = {
      type: 'quiz',
      examId: dailyExamId,
      taskId: '',
      taskTitle: getLocale() === 'ja' ? 'デイリーチャレンジ' : 'Daily Challenge',
      taskContext: '',
      isDashboardQuiz: true,
    };

    showAiModal(els, dailyTitle, true);
    if (els.modalContent) els.modalContent.innerHTML = '';
    if (els.modalLoading) els.modalLoading.classList.add('hidden');
    resetQuizUi(els);
    if (els.quizArea) els.quizArea.classList.remove('hidden');

    renderInteractiveQuiz({ els, quiz: quizSession.questions[0] });
    updateQuizProgress();
    if (els.quizComboBar) els.quizComboBar.classList.remove('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
    if (els.quizChoices) els.quizChoices.classList.remove('hidden');
  });

  // --- Offline Production-Format Exam Button (API-key-free, issue #124) ---
  // 本番形式（模擬試験・65問・時間制限あり）を、事前用意した静的問題バンクから
  // 決定的に組み立てて出題する。AIプロバイダー/APIキーは一切使わないため、キー未設定でも
  // 本番レベルの学習ができる。#124 のメンテナー確認（APIキー不要にすべき対象は
  // デイリーチャレンジ5問ではなく65問の本番形式）に対応するための入口。
  //
  // 注意: この経路は getApiKey/getOpenAiApiKey/callAi/callAiStream/onRequireApiKey を
  // 一切呼ばない。AI生成の模擬試験（quizModeStartBtn の mock 経路）は従来どおりキーが必要。
  els.offlineExamBtn?.addEventListener('click', () => {
    // 実在の試験IDにフォールバック（'__beginner__' などの擬似モード対策）。
    const offlineExamId = isRealExamId(state.examId) ? state.examId : 'clf-c02';
    const plan = getOfflineExamPlan(offlineExamId);
    // mock セッションを作り、本番形式（時間制限・65問枠）の枠組みを適用する。
    quizSession = createTrackedQuizSession({ examId: offlineExamId, mode: 'mock' });
    quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    // 出題数と制限時間は、内蔵バンクの実際の問題数に合わせる（足りない試験では短い模試になる）。
    // シードはセッションごとに変え、受けるたびに問題と選択肢の並びが変わるようにする。
    quizSession.timeLimitSec = plan.timeLimitMin * 60;
    const questions = getOfflineExamQuestions(offlineExamId, plan.questionCount, { locale: getLocale(), seed: quizSession.sessionId });
    if (!questions.length) return;

    quizSession.questionCount = questions.length;
    quizSession.questions = questions.map(q => ({
      question: q.question,
      choices: q.choices,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      domainId: null,
    }));
    quizSession.preGenerate = true;
    quizSession.startedAt = Date.now();
    quizSession._isOfflineExam = true;
    attachExamSet(quizSession, { source: 'offline', title: getLocale() === 'ja' ? '本番形式（APIキー不要）' : 'Practice Exam (no API key)', questions: quizSession.questions });

    const exam = getExamById(offlineExamId);
    const offlineLabel = t(plan.isFullLength ? 'dashboard.quizCarousel.offlineExamBtn' : 'dashboard.quizCarousel.offlineExamBtnMini');
    const offlineTitle = getLocale() === 'ja'
      ? `${offlineLabel}: ${exam?.code || offlineExamId}（${questions.length}問）`
      : `${offlineLabel}: ${exam?.code || offlineExamId} (${questions.length} questions)`;

    lastAiRequest = {
      type: 'quiz',
      examId: offlineExamId,
      taskId: '',
      taskTitle: getLocale() === 'ja' ? '本番形式（APIキー不要）' : 'Practice Exam (no API key)',
      taskContext: '',
      isDashboardQuiz: true,
    };

    showAiModal(els, offlineTitle, true);
    if (els.modalContent) els.modalContent.innerHTML = '';
    if (els.modalLoading) els.modalLoading.classList.add('hidden');
    resetQuizUi(els);
    if (els.quizArea) els.quizArea.classList.remove('hidden');

    // 本番形式なので、mock セッションの時間制限があればタイマーを開始する。
    if (quizSession.timeLimitSec > 0) {
      startQuizTimer(quizSession.timeLimitSec);
    }

    renderInteractiveQuiz({ els, quiz: quizSession.questions[0] });
    updateQuizProgress();
    if (els.quizComboBar) els.quizComboBar.classList.remove('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
    if (els.quizChoices) els.quizChoices.classList.remove('hidden');
  });

  // --- Dashboard Quiz History Review Button ---
  els.dashboardReviewBtn?.addEventListener('click', () => {
    reviewState.selectedExamId = state.examId;
    reviewState.currentSessionId = null;
    renderQuizHistoryModal({ els, examId: state.examId, exams, getExamById });
    openModal(els.quizHistoryModal);
  });

  // Review modal state (exposed to module-level render functions)
  const reviewState = { selectedExamId: '', currentSessionId: null };
  window.__reviewState = reviewState;

  // Tab click delegation
  els.quizHistoryTabs?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-exam-tab]');
    if (!tab) return;
    reviewState.selectedExamId = tab.dataset.examTab;
    reviewState.currentSessionId = null;
    renderQuizHistoryContent({ els, exams, getExamById });
  });

  // Session card / back button click delegation
  els.quizHistoryList?.addEventListener('click', (e) => {
    const sessionCard = e.target.closest('[data-session-id]');
    if (sessionCard) {
      reviewState.currentSessionId = sessionCard.dataset.sessionId;
      renderQuizHistoryContent({ els, exams, getExamById });
      return;
    }
  });

  els.quizHistoryList?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (!e.target.matches('[data-session-id]')) return;
    e.preventDefault();
    e.target.click();
    els.quizHistoryBreadcrumb?.querySelector('[data-action="back-to-sessions"]')?.focus();
  });

  els.quizHistoryBreadcrumb?.addEventListener('click', (e) => {
    const backBtn = e.target.closest('[data-action="back-to-sessions"]');
    if (backBtn) {
      reviewState.currentSessionId = null;
      renderQuizHistoryContent({ els, exams, getExamById });
    }
  });

  // Retry wrong questions
  els.quizHistoryActions?.addEventListener('click', (e) => {
    const retryBtn = e.target.closest('[data-action="retry-wrong"]');
    if (!retryBtn) return;

    const examId = reviewState.selectedExamId || undefined;
    const unique = getOpenMistakes(examId);
    if (unique.length === 0) return;

    // Close review modal, open AI modal with pre-loaded questions
    closeModal(els.quizHistoryModal);

    const retryExamId = examId || unique[0].examId;
    quizSession = createTrackedQuizSession({ examId: retryExamId, mode: 'quick5' });
    quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    quizSession.questionCount = unique.length;
    quizSession.questions = unique.map(h => ({
      question: h.question,
      choices: h.choices,
      correctIndex: h.correctIndex,
      explanation: h.explanation,
      domainId: h.domainId ?? null,
      examId: h.examId,
    }));
    quizSession.preGenerate = true;
    quizSession.startedAt = Date.now();
    attachExamSet(quizSession, { source: 'smartReview', title: getLocale() === 'ja' ? '間違えた問題の解き直し' : 'Retry incorrect questions', questions: quizSession.questions });

    const exam = getExamById(retryExamId);
    showAiModal(els, getLocale() === 'ja' ? `間違えた問題の解き直し（${unique.length}問）` : `Retry Incorrect Questions (${unique.length})`, true);
    if (els.modalContent) els.modalContent.innerHTML = '';
    if (els.modalLoading) els.modalLoading.classList.add('hidden');
    resetQuizUi(els);
    if (els.quizArea) els.quizArea.classList.remove('hidden');

    lastAiRequest = {
      type: 'quiz',
      examId: retryExamId,
      taskId: '',
      taskTitle: getLocale() === 'ja' ? '間違えた問題の解き直し' : 'Retry incorrect questions',
      taskContext: '',
      isDashboardQuiz: true,
    };

    renderInteractiveQuiz({ els, quiz: quizSession.questions[0] });
    updateQuizProgress();
    if (els.quizComboBar) els.quizComboBar.classList.remove('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
    if (els.quizChoices) els.quizChoices.classList.remove('hidden');
  });

  // Export button
  els.quizHistoryExportBtn?.addEventListener('click', () => {
    const examId = reviewState.selectedExamId || undefined;
    const md = exportQuizHistory(examId);
    if (!md) return;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quiz-history${examId ? '-' + examId : ''}.md`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // CSV export button — question data for review / import into other tools (#165)
  els.quizHistoryExportCsvBtn?.addEventListener('click', () => {
    const examId = reviewState.selectedExamId || undefined;
    const csv = quizHistoryToCsv(getQuizHistory(examId));
    if (!csv) return;
    // Prepend a UTF-8 BOM so Excel opens the CSV without mojibake for Japanese text.
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quiz-history${examId ? '-' + examId : ''}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // --- Study pack downloads (#165: NotebookLM-ready assets from static exam data) ---
  // These reuse the pure generators in js/studyPack.js and the same Blob-download idiom
  // as the quiz-history export buttons above. The exam is chosen via reviewState.selectedExamId
  // (the same source the export buttons use) and resolved with getExamById; the current locale
  // is passed via getLocale(). Markdown -> text/markdown; CSV -> text/csv with a UTF-8 BOM.
  function downloadStudyPackText(text, filename, mime, { bom = false } = {}) {
    if (!text) return;
    const blob = new Blob([bom ? '\uFEFF' + text : text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function selectedStudyExam() {
    const examId = reviewState.selectedExamId;
    if (!examId) return null;
    try { return getExamById(examId); } catch { return null; }
  }

  // All four buttons share one empty-selection contract: when a specific exam tab
  // is active they emit a per-exam file, otherwise (default "All" tab) they fall back
  // to an all-exams file. The generators accept a single exam OR the full exams array,
  // so every click always produces a download (no silent dead-ends).
  const studyExamSuffix = (exam) => (exam ? exam.id : 'all');

  els.studyPackLinksMdBtn?.addEventListener('click', () => {
    const exam = selectedStudyExam();
    const md = buildResourceLinksMarkdown(exam || exams, { locale: getLocale() });
    downloadStudyPackText(md, `resource-links-${studyExamSuffix(exam)}.md`, 'text/markdown;charset=utf-8');
  });

  els.studyPackLinksCsvBtn?.addEventListener('click', () => {
    const exam = selectedStudyExam();
    const csv = buildResourceLinksCsv(exam || exams, { locale: getLocale() });
    downloadStudyPackText(csv, `resource-links-${studyExamSuffix(exam)}.csv`, 'text/csv;charset=utf-8', { bom: true });
  });

  els.studyPackRouteMdBtn?.addEventListener('click', () => {
    const exam = selectedStudyExam();
    const md = buildStudyRouteMarkdown(exam || exams, { locale: getLocale() });
    downloadStudyPackText(md, `study-route-${studyExamSuffix(exam)}.md`, 'text/markdown;charset=utf-8');
  });

  els.studyPackGlossaryCsvBtn?.addEventListener('click', () => {
    const exam = selectedStudyExam();
    const csv = buildGlossaryCsv(exam || exams, { locale: getLocale() });
    downloadStudyPackText(csv, `resource-glossary-${studyExamSuffix(exam)}.csv`, 'text/csv;charset=utf-8', { bom: true });
  });

  // --- Schedule Review Button ---
  els.scheduleReviewBtn?.addEventListener('click', () => {
    if (!quizSession) return;
    const wrongQuestions = quizSession.questions.filter((q, i) => q && quizSession.answers[i] !== q.correctIndex);
    if (wrongQuestions.length === 0) return;

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);

    addReviewSchedule({
      examId: quizSession.examId,
      questionKeys: wrongQuestions.map(q => q.question.trim().slice(0, 100)),
      scheduledFor: tomorrow.toISOString(),
    });

    if (els.scheduleReviewBtn) {
      els.scheduleReviewBtn.disabled = true;
      els.scheduleReviewBtn.classList.add('opacity-60', 'cursor-not-allowed');
      els.scheduleReviewBtn.innerHTML = getLocale() === 'ja'
        ? '<i class="fas fa-check"></i> 復習スケジュールに登録しました'
        : '<i class="fas fa-check"></i> Added to review schedule';
    }
    if (els.scheduleReviewMsg) {
      els.scheduleReviewMsg.textContent = getLocale() === 'ja'
        ? `${wrongQuestions.length}問を明日の復習に登録しました`
        : `${wrongQuestions.length} questions scheduled for tomorrow's review`;
      els.scheduleReviewMsg.classList.remove('hidden');
    }
  });

  // --- Share Score Button (issue #33: viral boost for a strong practice-exam result) ---
  // Gated behind an explicit user click so the X intent tab opens on a user gesture
  // (no auto-popup). Reuses the same intent-URL builder + window.open pattern as tweetBtn.
  els.shareScoreBtn?.addEventListener('click', () => {
    if (!quizSession) return;
    // 画像カードつきのシェアダイアログを開く。Canvas が使えない環境だけ、下のテキスト投稿に切り替える。
    if (openShareDialog({ type: 'result', source: 'quiz_summary' })) return;
    const summary = getSessionSummary(quizSession);
    const exam = getExamById(quizSession.examId);
    trackEvent('share_click', {
      method: 'x',
      exam_id: quizSession.examId,
      score_pct: Math.round(summary.accuracy * 100),
    });
    const name = getUserName() || t('daily.guestName');
    const text = buildTweetScoreText({
      userName: name,
      examCode: exam ? exam.code : quizSession.examId,
      accuracy: summary.accuracy,
      correct: summary.correct,
      total: summary.total,
    });
    const siteUrl = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study/';
    const intentUrl = buildTweetIntentUrl({ text, url: siteUrl });
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
  });

  // --- Timer ---
  let quizTimerInterval = null;
  let quizTimerRemaining = 0;
  let quizTimerDeadline = 0; // the clock counts down to this, so throttled ticks don't add time
  let quizTimerPaused = false;
  let quizTimerExpired = false;

  function startQuizTimer(totalSec) {
    // A session can take over from another one that is still timed (a ready
    // set started from the toast): never leave two intervals counting down.
    stopQuizTimer();
    quizTimerRemaining = totalSec;
    quizTimerDeadline = Date.now() + totalSec * 1000;
    quizTimerPaused = false;
    quizTimerExpired = false;
    if (els.quizTimerDisplay) els.quizTimerDisplay.classList.remove('hidden');
    if (els.quizTimerValue) {
      els.quizTimerValue.textContent = formatTime(quizTimerRemaining);
      els.quizTimerValue.classList.remove('quiz-timer-warning', 'quiz-timer-overtime');
    }

    quizTimerInterval = setInterval(() => {
      if (quizTimerPaused) return;
      quizTimerRemaining = Math.max(0, Math.ceil((quizTimerDeadline - Date.now()) / 1000));
      if (els.quizTimerValue) {
        els.quizTimerValue.textContent = formatTime(quizTimerRemaining);
        if (quizTimerRemaining <= 60 && quizTimerRemaining > 0) {
          els.quizTimerValue.classList.add('quiz-timer-warning');
        }
      }
      if (quizTimerRemaining <= 0) {
        stopQuizTimer();
        onQuizTimeUp();
      }
    }, 1000);
  }

  function pauseQuizTimer() {
    if (quizTimerPaused) return;
    quizTimerPaused = true;
    quizTimerRemaining = Math.max(0, (quizTimerDeadline - Date.now()) / 1000);
  }

  function resumeQuizTimer() {
    if (!quizTimerPaused) return;
    quizTimerPaused = false;
    quizTimerDeadline = Date.now() + quizTimerRemaining * 1000;
  }

  function stopQuizTimer() {
    if (quizTimerInterval) {
      clearInterval(quizTimerInterval);
      quizTimerInterval = null;
    }
  }

  function onQuizTimeUp() {
    if (!quizSession) return;
    // Overtime mode: don't auto-end, let user continue
    quizTimerExpired = true;
    if (els.quizTimerValue) {
      els.quizTimerValue.textContent = `0:00${t('quiz.timerOvertime')}`;
      els.quizTimerValue.classList.remove('quiz-timer-warning');
      els.quizTimerValue.classList.add('quiz-timer-overtime');
    }
  }

  // --- Progress ---
  function updateQuizProgress() {
    if (!quizSession) return;
    const config = QUIZ_MODE_CONFIG[quizSession.mode] || QUIZ_MODE_CONFIG.single;
    const total = quizSession.questionCount;
    const current = quizSession.currentIndex;

    if (els.quizSessionProgress) {
      els.quizSessionProgress.textContent = `${current + 1} / ${total}`;
    }
    if (els.quizModeLabel) {
      els.quizModeLabel.textContent = localizedModeLabel(config);
    }
    if (total > 1) {
      if (els.quizProgressBar) els.quizProgressBar.classList.remove('hidden');
      if (els.quizProgressFill) {
        els.quizProgressFill.style.width = `${((current) / total) * 100}%`;
      }
    }
  }

  // --- Generation while answering (5 questions / speed run / mock exam) ---
  // js/examGenerator.js writes several questions at a time and hands them over
  // one by one. The session STARTS ON THE FIRST QUESTION and the rest is written
  // while the learner answers; nobody waits for the whole set any more (a mock
  // exam used to be ~200 model calls in a row behind a spinner).
  // `session.generation` tracks it:
  //   running     the generator has not finished yet
  //   started     the first question has been shown
  //   waiting     the learner asked for a question that does not exist yet
  //   stage       what the generator reported last (for the status line)
  //   controller  aborts the generation (closing the modal, starting another session)

  function showGenerationOverlay(session, which) {
    if (els.quizPregenTitle) els.quizPregenTitle.textContent = t(which === 'next' ? 'quiz.waitingNext' : 'quiz.preparingFirst');
    if (els.quizPregenSubtext) els.quizPregenSubtext.textContent = t(which === 'next' ? 'quiz.waitingNextSubtext' : 'quiz.preparingFirstSubtext');
    if (els.quizPregenOverlay) els.quizPregenOverlay.classList.remove('hidden');
    renderGenerationStatus(session);
  }

  // Overlay status line + progress bar, and the "still generating" chip that
  // sits in the quiz header once the session is under way.
  function renderGenerationStatus(session) {
    const gen = session?.generation;
    if (!gen || quizSession !== session) return;
    const done = session.questions.length;
    const total = gen.requested;
    // The provider rate-limited the key and every request is waiting: say so,
    // otherwise the generator just looks stuck.
    const pausedSec = gen.running ? Math.ceil((gen.pausedUntil - Date.now()) / 1000) : 0;
    if (els.quizPregenStatus) {
      const count = t('quiz.genCount', { done, total });
      // Before the first question there is no count to watch; say what is happening.
      const stageKey = done === 0 ? { planning: 'quiz.genPlanning', judging: 'quiz.genReviewing', fixing: 'quiz.genFixing' }[gen.stage] : null;
      els.quizPregenStatus.textContent = pausedSec > 0
        ? `${t('quiz.genRateLimited', { sec: pausedSec })} ${count}`
        : (stageKey ? `${t(stageKey)} ${count}` : count);
    }
    if (els.quizPregenFill) els.quizPregenFill.style.width = `${total ? Math.min(100, (done / total) * 100) : 0}%`;
    // While waiting, the overlay already shows the count.
    const showChip = gen.running && gen.started && !gen.waiting;
    els.quizGenStatus?.classList.toggle('hidden', !showChip);
    if (showChip && els.quizGenStatusText) els.quizGenStatusText.textContent = t(pausedSec > 0 ? 'quiz.genStatusPaused' : 'quiz.genStatus', { done, total });
  }

  // While every request waits out a rate limit, the notice names the seconds
  // left: count them down, and take the notice down when the pause is over.
  function tickGenerationPause(session) {
    const gen = session.generation;
    if (!gen || gen.pauseTimer) return;
    gen.pauseTimer = setInterval(() => {
      if (!gen.running || quizSession !== session || Date.now() >= gen.pausedUntil) {
        clearInterval(gen.pauseTimer);
        gen.pauseTimer = null;
      }
      renderGenerationStatus(session);
    }, 1000);
  }

  // The question at session.currentIndex exists: show it (the timer was paused
  // while the previous explanation — or the wait — was on screen).
  function showSessionQuestion(session) {
    if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');
    if (session.timeLimitSec > 0 && !quizTimerExpired) resumeQuizTimer();
    renderInteractiveQuiz({ els, quiz: session.questions[session.currentIndex] });
    updateQuizProgress();
  }

  // The learner is ahead of the generator: hold on the overlay until the next
  // question arrives (onGeneratedQuestion) or generation ends (finishGeneration).
  function showWaitingForNext(session) {
    session.generation.waiting = true;
    if (els.quizResult) els.quizResult.classList.add('hidden');
    if (els.quizNextBtn) els.quizNextBtn.classList.add('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.add('hidden');
    if (els.quizChoices) els.quizChoices.classList.add('hidden');
    showGenerationOverlay(session, 'next');
  }

  function onGeneratedQuestion(session, index) {
    const gen = session.generation;
    // The modal was closed or another session took over: keep saving, show nothing.
    if (!gen || quizSession !== session) return;
    if (!gen.started) {
      gen.started = true;
      if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');
      if (session.timeLimitSec > 0) startQuizTimer(session.timeLimitSec);
      session.startedAt = Date.now();
      renderInteractiveQuiz({ els, quiz: session.questions[0] });
      updateQuizProgress();
      if (els.quizComboBar) els.quizComboBar.classList.remove('hidden');
      // The wait is seconds, not minutes: only worth a notification when the tab
      // is in the background, and never worth asking for the permission.
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        notifyBrowser(getLocale() === 'ja' ? '最初の問題の準備ができました' : 'The first question is ready', '');
      }
    } else if (gen.waiting && index === session.currentIndex) {
      gen.waiting = false;
      showSessionQuestion(session);
    }
    renderGenerationStatus(session);
  }

  // Close the session when no further question will come.
  function endSessionHere(session) {
    session.questionCount = Math.min(session.questionCount, session.questions.length);
    if (!session.finishedAt) session.finishedAt = Date.now();
    stopQuizTimer();
    if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');
    showQuizSummary({ els, session });
  }

  function generationStopMessage(stopped) {
    if (stopped?.reason === 'auth') return t('quiz.genStoppedAuth');
    if (stopped?.reason === 'quota') return t('quiz.genStoppedQuota');
    if (stopped?.reason === 'errors') return t('quiz.genStoppedErrors');
    return '';
  }

  async function finishGeneration({ session, total, result }) {
    const gen = session.generation;
    gen.running = false;
    const metrics = result?.metrics || {};
    const stopped = metrics.stopped || null;
    const count = session.questions.length;
    // eslint-disable-next-line no-console
    console.info('[pipeline] metrics', metrics);

    if (count === 0 && stopped?.reason === 'aborted' && session.setId) {
      // Closed before anything existed: an empty "failed" set would only clutter the library.
      await deleteExamSet(session.setId).catch(() => {});
    } else {
      await finalizeSessionSet(session, metrics);
    }
    if (quizSession !== session) return;
    renderGenerationStatus(session);

    if (count === 0) {
      // eslint-disable-next-line no-console
      console.warn(`[pregen] generated 0/${total} questions`, stopped);
      if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');
      if (stopped?.reason === 'auth') openSettingsModal(els);
      const detail = stopped?.reason === 'errors' && stopped.message ? `\n\n${stopped.message}` : '';
      updateAiModalContent(els, `${generationStopMessage(stopped) || t('errors.cannotGenerate')}${detail}`);
      return;
    }

    // Fewer questions than requested: the session is as long as what exists, and
    // a banner in the quiz area says so (and why, when generation was cut short).
    session.questionCount = count;
    if (count < total && els.quizPartialNotice && els.quizPartialNoticeText) {
      // eslint-disable-next-line no-console
      console.warn(`[pregen] partial generation ${count}/${total}`, stopped);
      els.quizPartialNoticeText.textContent = [t('errors.partialGenerate', { count, total }), generationStopMessage(stopped), t('quiz.startingWithGenerated')].filter(Boolean).join(getLocale() === 'ja' ? '' : ' ');
      els.quizPartialNotice.classList.remove('hidden');
    }

    if (gen.waiting) {
      // The learner was waiting for a question that will not come.
      gen.waiting = false;
      endSessionHere(session);
      return;
    }
    if (getCurrentParsedQuiz()) {
      updateQuizProgress(); // a question is on screen: refresh "n / total"
    } else if (session.currentIndex >= session.questionCount) {
      // The last existing question was just answered; its explanation is on screen.
      if (!session.finishedAt) session.finishedAt = Date.now();
      stopQuizTimer();
      if (els.quizSessionProgress) els.quizSessionProgress.textContent = `${count} / ${count}`;
      if (els.quizProgressFill) els.quizProgressFill.style.width = '100%';
      if (els.quizNextBtn) els.quizNextBtn.innerHTML = `<i class="fas fa-chart-bar"></i> ${escapeHtml(t('quiz.viewResults'))}`;
    } else {
      if (els.quizSessionProgress) els.quizSessionProgress.textContent = `${session.currentIndex} / ${count}`;
      if (els.quizProgressFill) els.quizProgressFill.style.width = `${(session.currentIndex / count) * 100}%`;
    }
  }

  async function preGenerateQuestions({ els, session, request, config }) {
    const exam = getExamById(request.examId);
    const total = session.questionCount;

    // Open the AI modal on the overlay; the quiz appears with the first question.
    showAiModal(els, `${localizedModeLabel(config)}: ${request.taskTitle}`, true);
    if (els.modalContent) els.modalContent.innerHTML = '';
    if (els.modalLoading) els.modalLoading.classList.add('hidden');
    resetQuizUi(els);
    // "Retry" regenerates the single question on screen; it has no meaning in a generated set.
    updateAiRetryButton({ visible: false });
    if (els.quizArea) els.quizArea.classList.remove('hidden');
    if (els.quizComboBar) els.quizComboBar.classList.add('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.add('hidden');
    if (els.quizChoices) els.quizChoices.classList.add('hidden');

    const controller = new AbortController();
    session.generation = { running: true, started: false, waiting: false, stage: 'writing', requested: total, pausedUntil: 0, controller };
    showGenerationOverlay(session, 'first');

    const systemPrompt = session.mode === 'speed'
      ? buildSpeedQuizSystemPrompt(exam.code, exam.shortLabel)
      : session.mode === 'mock'
        ? buildMockQuizSystemPrompt(exam.code, exam.shortLabel, getExamLevel(request.examId))
        : buildQuizSystemPrompt(exam.code, exam.shortLabel, getExamLevel(request.examId));

    const requestTask = request.isDashboardQuiz ? null : findExamTask(exam, request.taskId);

    // Save each question as soon as it exists (#225): a reload or a closed tab
    // keeps what was generated so far.
    await attachExamSet(session, { source: 'ai', title: request.taskTitle });

    // Stages 0–4 (#225, design §5) run in js/examGenerator.js: blueprint →
    // planner → writer → deterministic checks → solver/judge → editor. The UI
    // only supplies prompts, resources, the model call and persistence hooks.
    // Every model call goes through ONE scheduler, which bounds how many are in
    // flight and paces all of them when the provider rate-limits.
    const concurrency = pipelineConcurrency();
    const scheduler = createAiScheduler({
      concurrency,
      onEvent: (e) => {
        if (e.type !== 'rate-limit') return;
        // eslint-disable-next-line no-console
        console.info(`[pipeline] rate limited: pausing ${Math.round(e.delayMs / 1000)}s, concurrency ${e.limit}`);
        session.generation.pausedUntil = Math.max(session.generation.pausedUntil, Date.now() + e.delayMs);
        renderGenerationStatus(session);
        tickGenerationPause(session);
      },
    });
    let result = null;
    try {
      result = await generateExamQuestions({
        exam,
        count: total,
        task: requestTask,
        level: getExamLevel(request.examId),
        unitsByTask: await loadUnitsByTask(request.examId),
        systemPrompt,
        baseUserPrompt: (slot) => (request.isDashboardQuiz
          ? buildGeneralQuizUserPrompt(exam.code, slot.domain, slot.task)
          : buildQuizUserPrompt(request.taskTitle, request.taskContext)),
        resourcesFor: (slot, occurrence) => pickQuizResources(slot.task, occurrence, slot.unit),
        callModel: ({ systemPrompt: sp, userPrompt, json, signal }) => scheduler.run(
          ({ signal: s }) => callAiOnce({ systemPrompt: sp, userPrompt, json, signal: s }).then((r) => r.text),
          { signal },
        ),
        judge: { enabled: isJudgeEnabled(session.mode), dropRejected: true },
        concurrency,
        // A speed-run question is one or two sentences without a scenario.
        scenario: session.mode !== 'speed',
        formChecks: isFormCheckEnabled(session.mode),
        signal: controller.signal,
        hooks: {
          onPlan: async (planRows, blueprint) => {
            if (!session.setId) return;
            await updateExamSet(session.setId, { blueprint: compactBlueprint(blueprint), plan: planRows, pipeline: { stage: 'writing' } }).catch(() => {});
          },
          onQuestion: async (question, index) => {
            session.questions[index] = question;
            await persistSessionQuestion(session, index, question);
            onGeneratedQuestion(session, index);
          },
          onProgress: (p) => {
            session.generation.stage = p.stage;
            if (p.stage === 'planning' && session.setId) updateExamSet(session.setId, { pipeline: { stage: 'planning' } }).catch(() => {});
            renderGenerationStatus(session);
          },
        },
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[pregen] generation failed:', err);
    }
    // eslint-disable-next-line no-console
    console.info('[pipeline] scheduler', scheduler.snapshot());
    await finishGeneration({ session, total, result });
  }

  // --- Background Batch (Gemini 3 mock) ---
  function setBatchToastState(state, message) {
    if (!els.batchProgressToast) return;
    els.batchProgressToast.classList.remove('hidden');
    if (els.batchProgressStatus && message) els.batchProgressStatus.textContent = message;

    if (state === 'ready') {
      if (els.batchProgressTitle) els.batchProgressTitle.textContent = getLocale() === 'ja' ? '本番模擬試験の準備ができました' : t('batch.ready');
      if (els.batchProgressIcon) {
        els.batchProgressIcon.className =
          'w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0';
        els.batchProgressIcon.innerHTML = '<i class="fas fa-check"></i>';
      }
      if (els.batchProgressNote) els.batchProgressNote.classList.add('hidden');
      if (els.batchProgressStartBtn) els.batchProgressStartBtn.classList.remove('hidden');
    } else if (state === 'error') {
      if (els.batchProgressTitle) els.batchProgressTitle.textContent = getLocale() === 'ja' ? '生成に失敗しました' : t('batch.failed');
      if (els.batchProgressIcon) {
        els.batchProgressIcon.className =
          'w-9 h-9 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center flex-shrink-0';
        els.batchProgressIcon.innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
      }
      if (els.batchProgressNote) els.batchProgressNote.classList.add('hidden');
      if (els.batchProgressStartBtn) els.batchProgressStartBtn.classList.add('hidden');
    } else {
      // running
      if (els.batchProgressTitle) els.batchProgressTitle.textContent = getLocale() === 'ja' ? '本番模擬試験を生成中' : t('batch.generating');
      if (els.batchProgressIcon) {
        els.batchProgressIcon.className =
          'w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center flex-shrink-0';
        els.batchProgressIcon.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
      }
      if (els.batchProgressNote) els.batchProgressNote.classList.remove('hidden');
      if (els.batchProgressStartBtn) els.batchProgressStartBtn.classList.add('hidden');
    }
  }

  function hideBatchToast() {
    els.batchProgressToast?.classList?.add('hidden');
  }

  function notifyBrowser(title, body) {
    try {
      if (typeof Notification === 'undefined') return;
      if (Notification.permission === 'granted') {
        new Notification(title, { body, icon: 'assets/og/favicon.ico' });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((p) => {
          if (p === 'granted') new Notification(title, { body, icon: 'assets/og/favicon.ico' });
        });
      }
    } catch { /* ignore */ }
  }

  function batchStateLabel(s) {
    const isJa = getLocale() === 'ja';
    switch (s) {
      case 'JOB_STATE_PENDING':
      case 'BATCH_STATE_PENDING':
        return isJa ? '待機中' : t('batch.stateWaiting');
      case 'JOB_STATE_RUNNING':
      case 'BATCH_STATE_RUNNING':
        return isJa ? '生成中' : t('batch.stateGenerating');
      case 'JOB_STATE_SUCCEEDED':
      case 'BATCH_STATE_SUCCEEDED':
        return isJa ? '完了' : t('batch.stateComplete');
      default:
        return s || (isJa ? '実行中' : 'Running');
    }
  }

  // Toast label for the evaluation stages of the background job chain (PR 6b).
  function batchChainStageLabel(stage) {
    const isJa = getLocale() === 'ja';
    if (stage === 'judging') return isJa ? '品質評価中（Solver / Judge）' : t('batch.stateJudging');
    if (stage === 'fixing') return isJa ? '指摘のあった問題を修正中' : t('batch.stateFixing');
    return '';
  }

  function showBatchProgress(total, stage = 'writing') {
    return ({ state, done, total: n, failed }) => {
      const denom = n || total;
      const isJa = getLocale() === 'ja';
      const stageLabel = batchChainStageLabel(stage);
      if (stageLabel) {
        // Evaluation jobs count requests, not questions.
        setBatchToastState('running', `${stageLabel}… ${done} / ${denom}` + (failed ? (isJa ? `（失敗 ${failed}）` : ` (failed: ${failed})`) : ''));
        return;
      }
      setBatchToastState(
        'running',
        isJa
          ? `${batchStateLabel(state)}… ${done} / ${denom} 問` + (failed ? `（失敗 ${failed}）` : '')
          : `${batchStateLabel(state)}… ${done} / ${denom}` + (failed ? ` (failed: ${failed})` : '')
      );
    };
  }

  async function markBatchSetFailed(session) {
    if (!session?.setId) return;
    try {
      await updateExamSet(session.setId, { status: SET_STATUS.FAILED, pipeline: { jobName: null, stage: 'failed' } });
    } catch (err) { console.warn('[examSets] mark failed:', err); }
  }

  // Boot-time resume (#225 design §6.1, PR 6b): a background mock set keeps
  // running on the provider side while the page is closed — a live writer /
  // judging / fixing job, or a chain between two stages. Pick it up where it is.
  async function resumePendingBatchSets() {
    let pending = [];
    try {
      pending = (await listExamSets({ status: [SET_STATUS.GENERATING, SET_STATUS.PLANNING, SET_STATUS.JUDGING] }))
        .filter((set) => isResumableChain(set.pipeline));
    } catch { return; }
    const set = pending[0];
    if (!set) return;
    const exam = getExamById(set.examId);
    if (!exam) return;

    const session = createTrackedQuizSession({ examId: set.examId, mode: set.mode });
    session.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    session.setId = set.id;
    const request = {
      type: 'quiz',
      examId: set.examId,
      taskId: '',
      taskTitle: set.title || exam.code,
      taskContext: '',
      isDashboardQuiz: true,
    };

    setBatchToastState('running', getLocale() === 'ja' ? '前回のバッチ生成を再開しています…' : t('batch.resuming'));
    await runBatchChainForSession({ session, request, pipeline: set.pipeline, questions: set.questions || [], resumed: true });
  }

  // Drive the job chain (writing → judging → fixing → ready, js/examBatchChain.js)
  // for one background set. Each stage boundary and job name is saved on the set,
  // so closing the tab at any point loses nothing: resumePendingBatchSets continues.
  async function runBatchChainForSession({ session, request, pipeline, questions = [], resumed = false }) {
    batchInProgress = true;
    let model = pipeline.model || null;
    let out = null;
    try {
      out = await runBatchChain({
        state: { ...pipeline, questions },
        // Sets created before PR 6b carry no `judge` flag: keep their old behaviour.
        judge: Boolean(pipeline.judge),
        deps: {
          submit: async ({ requests, displayName }) => {
            const job = await submitAiBatch({ requests, displayName: `mock-${request.examId}-${displayName}`, model });
            if (!job) throw new Error('Batch API is not available for the current provider / model');
            model = job.model;
            return job;
          },
          poll: async ({ name, total, stage }) => {
            const res = await resumeAiBatch({ jobName: name, total, model, onProgress: showBatchProgress(total, stage) });
            if (!res) throw new Error('Batch API is not available for the current provider / model');
            return res;
          },
          save: async ({ pipeline: p, questions: qs }) => {
            if (!session.setId) return null;
            if (qs) await replaceExamSetQuestions(session.setId, qs);
            const patch = { pipeline: p };
            if (p.stage === 'judging' || p.stage === 'fixing') patch.status = SET_STATUS.JUDGING;
            return updateExamSet(session.setId, patch);
          },
          onStage: (stage) => {
            const label = batchChainStageLabel(stage);
            if (label) setBatchToastState('running', `${label}…`);
          },
        },
      });
    } catch (err) {
      console.warn('[batch] job chain failed:', err);
      batchInProgress = false;
      await markBatchSetFailed(session);
      const isJa = getLocale() === 'ja';
      if (err?.code === 'no-questions') {
        setBatchToastState('error', isJa ? '生成された問題を解析できませんでした' : t('batch.failed'));
      } else if (resumed) {
        setBatchToastState('error', `${isJa ? 'バッチ生成の再開に失敗しました' : t('batch.failed')}: ${err?.message || ''}`);
      } else {
        setBatchToastState('error', `${isJa ? 'バッチAPIでの生成に失敗しました' : t('batch.failed')}: ${err?.message || ''}`);
      }
      notifyBrowser(isJa ? '生成に失敗しました' : t('batch.failed'), isJa ? '本番模擬試験のバッチ生成でエラーが発生しました' : t('batch.failed'));
      return;
    }
    batchInProgress = false;
    if (out.metrics.judgeDegraded) console.warn('[batch] quality evaluation job failed; offering questions unjudged');
    console.info('[pipeline] background metrics', out.metrics);
    await completeBatchSet({ session, request, questions: out.questions, metrics: out.metrics, model });
  }

  // Shared tail of the batch flow (live and resumed): the chain has already
  // stored the final questions on the set; finalize it and offer to start.
  async function completeBatchSet({ session, request, questions, metrics, model }) {
    const generated = questions;
    session.questions = generated;
    session.questionCount = generated.length;
    generated.forEach((q) => recordGeneratedQuestionEvent(session, q));
    await finalizeSessionSet(session, metrics);
    pendingBatchSession = session;
    pendingBatchRequest = request;

    const requested = metrics.requested || generated.length;
    const isPartial = generated.length < requested;
    const modelLabel = model || 'gemini-3';
    const isJa = getLocale() === 'ja';
    const modelSuffix = isJa ? `（モデル: ${modelLabel}）` : ` (model: ${modelLabel})`;
    const readyMessage = isPartial
      ? `${t('errors.partialGenerate', { count: generated.length, total: requested })}${modelSuffix}`
      : (isJa
        ? `${generated.length} 問の準備が完了しました${modelSuffix}`
        : `${generated.length} questions ready${modelSuffix}`);
    setBatchToastState('ready', readyMessage);
    notifyBrowser(
      isJa ? '問題の準備ができました！' : 'Questions are ready!',
      isPartial
        ? (isJa
          ? `${requested}問中${generated.length}問のクイズを開始できます`
          : `${generated.length} of ${requested} quiz questions ready to start`)
        : (isJa
          ? `${generated.length} 問のクイズを開始できます`
          : `${generated.length} quiz questions ready to start`)
    );
  }

  async function startMockBatchInBackground({ els, session, request, config }) {
    const exam = getExamById(request.examId);
    const total = session.questionCount;

    // Pre-request notification permission so the completion notice can fire
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    } catch { /* ignore */ }

    setBatchToastState('running', getLocale() === 'ja' ? `バッチAPIにリクエスト中… (0 / ${total} 問)` : `${t('batch.requesting')} (0 / ${total})`);
    batchInProgress = true;
    pendingBatchSession = null;
    pendingBatchRequest = null;

    const systemPrompt = buildMockQuizSystemPrompt(
      exam.code, exam.shortLabel, getExamLevel(request.examId)
    );
    // Stages 0–2 of the exam pipeline (#225), as in preGenerateQuestions. Batch
    // requests are independent, so the plan is what keeps them from converging
    // on the same answer; the planner runs synchronously before submission.
    const requestTask = request.isDashboardQuiz ? null : findExamTask(exam, request.taskId);
    const blueprint = buildExamBlueprint({ exam, count: total, task: requestTask, level: getExamLevel(request.examId), unitsByTask: await loadUnitsByTask(request.examId) });
    const taskOccurrences = new Map();
    const slotResources = [];

    await attachExamSet(session, { source: 'batch', title: request.taskTitle });
    // Stage 1 only plans slots without a card unit (js/examGenerator.js planBlueprint);
    // with cards for every task it is skipped and the job is submitted at once.
    let planRows = Array(total).fill(null);
    if (blueprint.filter((s) => !s.unit).length >= PLANNER_MIN_QUESTIONS) {
      setBatchToastState('running', t('quiz.genPlanning'));
      if (session.setId) await updateExamSet(session.setId, { pipeline: { stage: 'planning' } }).catch(() => {});
      const plan = await planBlueprint({
        exam,
        blueprint,
        callModel: ({ systemPrompt: sp, userPrompt }) => callAi({ userPrompt, systemPrompt: sp, onRequireApiKey: () => openSettingsModal(els) }),
      });
      if (plan.failed) console.warn('[pipeline] planner failed; using blueprint only');
      else if (plan.duplicates) console.info(`[pipeline] planner: dropped ${plan.duplicates} duplicate concept(s)`);
      planRows = plan.rows;
    }
    // Per-slot metadata needed to interpret the results, saved with the set so a
    // resumed job (after a reload) can be parsed the same way.
    const slots = [];

    const batchRequests = [];
    for (let i = 0; i < total; i++) {
      const slot = blueprint[i];
      const occurrence = taskOccurrences.get(slot.task) || 0;
      taskOccurrences.set(slot.task, occurrence + 1);
      slotResources[i] = pickQuizResources(slot.task, occurrence, slot.unit);
      const userPrompt = (request.isDashboardQuiz
        ? buildGeneralQuizUserPrompt(exam.code, slot.domain, slot.task)
        : buildQuizUserPrompt(request.taskTitle, request.taskContext))
        + buildResourceGroundingHint(slotResources[i], { supplementary: Boolean(slot.unit) })
        + buildSlotPromptSuffix({ slot, plan: planRows[i], banned: bannedConceptsFor({ planRows, generated: [], index: i, pinned: Boolean(planRows[i]) }) })
        + buildAnswerPositionHint(slot.answerLetter);
      batchRequests.push({ userPrompt, systemPrompt });
      // The links offered when an explanation cites none: the card's source, then the task's resources.
      const resources = citableFor(slot, slotResources[i]);
      slots.push({
        domainId: slot.domain?.id ?? null,
        taskId: slot.task?.id ?? null,
        unitId: slot.unit?.id || slot.item || null,
        resources,
        // For the judging / fixing jobs of the chain (PR 6b), which may run on a
        // later visit: everything the judge and editor need, as plain data
        // (built by the same helpers as the foreground generator).
        answerLetter: slot.answerLetter || null,
        level: getExamLevel(request.examId),
        typeId: slot.type?.id || null,
        formChecks: isFormCheckEnabled('mock'),
        design: designFor(slot),
        material: materialFor(slot, slotResources[i]),
        allowedUrls: allowedUrlsFor(slot, slotResources[i]),
      });
    }
    const judgeInBatch = isJudgeEnabled('mock');
    if (session.setId) {
      try {
        await updateExamSet(session.setId, { blueprint: compactBlueprint(blueprint), plan: planRows, pipeline: { stage: 'writing', slots, chain: true, judge: judgeInBatch } });
      } catch { /* ignore */ }
    }

    let job = null;
    try {
      if (!getApiKey()) {
        batchInProgress = false;
        hideBatchToast();
        openSettingsModal(els);
        return;
      }
      job = await submitAiBatch({ requests: batchRequests, displayName: `mock-${request.examId}-${Date.now()}` });
      if (!job) throw new Error('Batch API is not available for the current provider / model');
      // Save the job name immediately: from here on, closing the tab no
      // longer loses the generation (resumePendingBatchSets picks it up).
      if (session.setId) {
        await updateExamSet(session.setId, { pipeline: { jobName: job.name, model: job.model, submittedAt: new Date().toISOString() } })
          .catch((err) => console.warn('[examSets] save job name failed:', err));
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[batch] failed:', err);
      batchInProgress = false;

      // Detect "Batch API not available for this API key" (typical for free-tier keys).
      const msg = String(err?.message || '');
      const isPreconditionFail = /precondition check failed/i.test(msg)
        || /FAILED_PRECONDITION/i.test(msg)
        || err?.status === 400 && /batch/i.test(msg);

      if (isPreconditionFail) {
        // Persist this finding so we don't bother the user with the Batch confirm next time.
        markAiBatchUnavailable();
        // Hide the batch toast and fall back to the regular blocking pre-gen flow,
        // which already shows its own progress modal.
        hideBatchToast();
        try {
          // The fallback takes over the quiz modal: a session started in the
          // meantime must not keep generating unseen.
          if (quizSession !== session) quizSession?.generation?.controller?.abort();
          quizSession = session;
          quizSession.startedAt = Date.now();
          await preGenerateQuestions({ els, session: quizSession, request, config });
        } catch (e2) {
          // eslint-disable-next-line no-console
          console.error('[batch->fallback] also failed:', e2);
          setBatchToastState('error', `${t('batch.fallbackFailed')}: ${e2?.message || t('errors.unknown')}`);
        }
        return;
      }

      await markBatchSetFailed(session);
      setBatchToastState(
        'error',
        `${t('batch.apiFailed')}: ${msg || t('errors.unknown')}`
      );
      notifyBrowser(t('batch.failed'), t('batch.apiFailed'));
      return;
    }

    setBatchToastState('running', getLocale() === 'ja' ? `待機中… 0 / ${total} 問` : `${t('batch.stateWaiting')}… 0 / ${total}`);
    await runBatchChainForSession({
      session,
      request,
      pipeline: { stage: 'writing', slots, chain: true, judge: judgeInBatch, jobName: job.name, model: job.model },
    });
  }


  function startReadyMockSession() {
    if (!pendingBatchSession || !pendingBatchRequest) return;

    const session = pendingBatchSession;
    const request = pendingBatchRequest;
    pendingBatchSession = null;
    pendingBatchRequest = null;

    beginPreparedSession(session, request);
  }

  // Start a session whose questions already exist (batch result or saved set).
  function beginPreparedSession(session, request) {
    // A session that is still generating must not keep spending API calls unseen.
    if (quizSession !== session) quizSession?.generation?.controller?.abort();
    quizSession = session;
    lastAiRequest = request;

    const config = QUIZ_MODE_CONFIG[session.mode] || QUIZ_MODE_CONFIG.mock;

    // Open the AI modal and prepare the quiz UI (mirrors preGenerateQuestions tail).
    showAiModal(els, `${localizedModeLabel(config)}: ${request.taskTitle}`, true);
    if (els.modalContent) els.modalContent.innerHTML = '';
    if (els.modalLoading) els.modalLoading.classList.add('hidden');
    resetQuizUi(els);
    if (els.quizArea) els.quizArea.classList.remove('hidden');
    if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');

    if (session.timeLimitSec > 0) {
      startQuizTimer(session.timeLimitSec);
    }

    session.startedAt = Date.now();
    renderInteractiveQuiz({ els, quiz: session.questions[0] });
    updateQuizProgress();

    const comboBar = els.quizArea?.querySelector('#quizComboBar');
    if (comboBar) comboBar.classList.remove('hidden');
    if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
    if (els.quizChoices) els.quizChoices.classList.remove('hidden');

    hideBatchToast();
  }

  // Wire toast buttons
  els.batchProgressStartBtn?.addEventListener('click', () => {
    startReadyMockSession();
  });
  els.batchProgressCloseBtn?.addEventListener('click', () => {
    if (batchInProgress) {
      const ok = window.confirm(t('batch.confirmCloseToast'));
      if (!ok) return;
    }
    hideBatchToast();
  });

  // Clean up when the AI modal is closed: stop the timer, and stop generating
  // questions nobody will see (the ones that exist stay in the saved set).
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-close-modal="aiModal"]');
    if (!btn) return;
    stopQuizTimer();
    quizTimerExpired = false;
    quizSession?.generation?.controller?.abort();
    quizSession = null;
  });

  // Explanation review toggle in quiz summary
  els.quizSumExplanationsToggle?.addEventListener('click', () => {
    const list = els.quizSumExplanationsList;
    const arrow = els.quizSumExplanationsArrow;
    if (!list) return;
    const isHidden = list.classList.contains('hidden');
    list.classList.toggle('hidden', !isHidden);
    if (arrow) arrow.style.transform = isHidden ? 'rotate(180deg)' : '';
  });

  // Quiz: choice button click (event delegation on quizChoices)
  els.quizChoices?.addEventListener('click', (e) => {
    const btn = e.target.closest('.quiz-choice-btn');
    if (!btn || btn.disabled) return;
    const answerIndex = parseInt(btn.dataset.choiceIndex, 10);
    if (Number.isNaN(answerIndex)) return;
    handleQuizAnswer({ els, answerIndex, exam: currentExam(), state });
  });

  function handleQuizAnswer({ els, answerIndex, exam, state: appState }) {
    const quiz = getCurrentParsedQuiz();
    if (!quiz) return;
    const isCorrect = answerIndex === quiz.correctIndex;

    // Track in session
    if (!quizSession) {
      quizSession = createTrackedQuizSession({ examId: appState.examId });
      quizSession.sessionId = 'qs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    }
    quizSession.questions[quizSession.currentIndex] = quiz;
    const result = recordAnswer(quizSession, answerIndex, XP_RULES.quiz);
    trackEvent('question_answered', {
      exam_id: quizSession.examId,
      mode: quizSession.mode,
      is_correct: isCorrect,
    });

    // Pause timer during explanation display
    if (quizSession.timeLimitSec > 0 && !quizTimerExpired) {
      pauseQuizTimer();
    }

    // Disable all choice buttons
    const btns = els.quizChoices.querySelectorAll('.quiz-choice-btn');
    btns.forEach((btn) => {
      btn.disabled = true;
      const idx = parseInt(btn.dataset.choiceIndex, 10);
      if (idx === answerIndex) {
        // Mark the choice the user actually picked, regardless of correctness,
        // so it stays clearly visible against the correct/incorrect backgrounds
        // (dark mode contrast, see issue #122).
        btn.classList.add('quiz-choice-selected');
      }
      if (idx === quiz.correctIndex) {
        btn.classList.add('quiz-choice-correct');
      }
      if (idx === answerIndex && !isCorrect) {
        btn.classList.add('quiz-choice-incorrect');
        btn.classList.add('quiz-anim-incorrect');
      }
      if (idx === answerIndex && isCorrect) {
        btn.classList.add('quiz-anim-correct');
      }
    });

    // Update combo display
    if (result.combo >= 3) {
      els.quizComboDisplay?.classList.remove('hidden');
      if (els.quizComboCount) els.quizComboCount.textContent = String(result.combo);
      if (els.quizComboMultiplier) els.quizComboMultiplier.textContent = `×${result.multiplier}`;
    }

    // Show result banner
    els.quizResult?.classList.remove('hidden');
    if (els.quizResultBanner) {
      els.quizResultBanner.className = isCorrect
        ? 'rounded-lg p-4 mb-3 bg-green-50 border border-green-200'
        : 'rounded-lg p-4 mb-3 bg-red-50 border border-red-200';
    }
    if (els.quizResultIcon) els.quizResultIcon.textContent = isCorrect ? '✅' : '❌';
    if (els.quizResultText) {
      els.quizResultText.textContent = isCorrect
        ? t('quiz.correctFeedback', { combo: getComboLabel(result.combo) })
        : t('quiz.incorrectFeedback', { letter: indexToLetter(quiz.correctIndex) });
      els.quizResultText.className = isCorrect
        ? 'font-bold text-sm text-green-800'
        : 'font-bold text-sm text-red-800';
    }
    if (els.quizResultXp) {
      els.quizResultXp.textContent = `+${result.xpEarned} XP`;
      els.quizResultXp.className = 'ml-auto text-xs font-mono font-bold ' + (isCorrect ? 'text-green-700' : 'text-red-600');
    }

    // Show explanation
    if (els.quizExplanation && quiz.explanation) {
      const { html, usedMarkdown } = renderMarkdownToSafeHtml(quiz.explanation);
      if (usedMarkdown) {
        els.quizExplanation.innerHTML = html;
        // Harden links (mirror updateAiModalContent): open safely in a new tab.
        els.quizExplanation.querySelectorAll('a').forEach((a) => {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        });
      } else {
        els.quizExplanation.textContent = quiz.explanation;
      }
      // Surface AWS official documentation citations as a distinct "Sources"
      // block so they are not buried in the explanation prose (issue #109).
      renderQuizSources(els.quizExplanation, quiz.explanation);
    }

    // Award XP. The Daily Challenge (issue #34) is deterministic, free, and
    // replayable, so its base `quiz` XP is gated to at most once per local day
    // (the same idea as the feedback XP cap). Normal AI quizzes are never
    // affected — each session is unique and API-gated. Play stays unlimited;
    // only the XP award is capped.
    let awardDailyXp = true;
    if (quizSession?._isDailyChallenge) {
      const today = feedbackLocalDayString();
      let lastAwardedDay = '';
      try {
        lastAwardedDay = localStorage.getItem(DAILY_CHALLENGE_XP_DAY_KEY) || '';
      } catch {
        lastAwardedDay = '';
      }
      // Allow every question of the FIRST session to run each day to award XP,
      // but block XP once a different day-stamped session has already claimed
      // today. The session that first claims today keeps awarding for all its
      // questions; any later replay on the same day awards nothing.
      if (lastAwardedDay === today && dailyXpAwardedSessionId !== quizSession.sessionId) {
        awardDailyXp = false;
      } else if (lastAwardedDay !== today) {
        dailyXpAwardedSessionId = quizSession.sessionId;
        try {
          localStorage.setItem(DAILY_CHALLENGE_XP_DAY_KEY, today);
        } catch {
          // ignore storage write failures — still award XP this session
        }
      }
    }
    if (awardDailyXp) {
      const xpResult = addXp({ amount: result.xpEarned, reason: 'quiz' });
      if (xpResult?.unlocked?.length) {
        showMilestoneToast({ els, unlocked: xpResult.unlocked });
      }
    }

    // Local missions (issue #193): every answered question counts toward the
    // "quiz" metric; a correct answer additionally counts toward "correct".
    // Mission play is not gated by the daily-XP cap above (the mission counters
    // track engagement); the reward XP itself is granted through addXp.
    {
      const missionRes = recordMissionEvent('quiz');
      handleMissionCompletions({ els, missionRes });
      if (isCorrect) {
        const correctRes = recordMissionEvent('correct');
        handleMissionCompletions({ els, missionRes: correctRes });
      }
    }

    // Store quiz result
    const elapsedMs = window.__questionShownAt ? Date.now() - window.__questionShownAt : null;
    window.__questionShownAt = 0;
    // Domain: from the question itself. The open tab only tells the domain of a
    // quiz started from a task card in that tab — cross-domain sessions (daily
    // challenge, practice exam, saved sets) must not be booked under it.
    const quizDomainId = quiz.domainId
      ?? (lastAiRequest?.taskId && typeof appState.currentDomainId === 'number' ? appState.currentDomainId : null);
    // Exam: the one the question belongs to, not the one open on the page — a
    // saved set or a retry can be started while another exam is selected.
    const resultExamId = [quiz.examId, quizSession?.examId].find((id) => isRealExamId(id)) || appState.examId;
    addQuizResult({
      examId: resultExamId,
      domainId: quizDomainId,
      taskId: lastAiRequest?.taskId || '',
      isCorrect,
      xpEarned: result.xpEarned,
      answeredAt: new Date().toISOString(),
      question: quiz.question,
      choices: quiz.choices,
      correctIndex: quiz.correctIndex,
      explanation: quiz.explanation,
      userAnswer: answerIndex,
      sessionId: quizSession?.sessionId || '',
      mode: quizSession?.mode || '',
      elapsedMs,
    });
    recordSessionAnswer(quizSession, quiz, { userAnswer: answerIndex, isCorrect, elapsedMs, xpEarned: result.xpEarned });
    recordLearningEvent({
      type: 'question_answered', examId: resultExamId, mode: quizSession?.mode, setId: quizSession?.setId,
      questionId: quiz.id, domainId: quizDomainId, taskId: lastAiRequest?.taskId || quiz.taskId, unitId: quiz.unitId,
      isCorrect, userAnswer: answerIndex, elapsedMs,
    });

    renderXpDashboard({ els, exam, state: appState });
    renderLearningStatus({ els, exam, state: appState });

    // Feedback pulse: "report this question" next to the explanation.
    pulseOnQuizExplanation({
      session: quizSession, question: quiz, userAnswer: answerIndex,
      examId: resultExamId, taskId: lastAiRequest?.taskId || quiz.taskId,
    });

    // Advance session index for next question
    quizSession.currentIndex += 1;
    setCurrentParsedQuiz(null);

    // Update progress bar
    if (quizSession.questionCount > 1) {
      if (els.quizProgressFill) {
        els.quizProgressFill.style.width = `${(quizSession.currentIndex / quizSession.questionCount) * 100}%`;
      }
      if (els.quizSessionProgress) {
        const remaining = quizSession.questionCount - quizSession.currentIndex;
        els.quizSessionProgress.textContent = remaining > 0
          ? `${quizSession.currentIndex} / ${quizSession.questionCount}`
          : `${quizSession.questionCount} / ${quizSession.questionCount}`;
      }
    }

    // Determine next action
    const sessionDone = isSessionComplete(quizSession);

    if (sessionDone) {
      // Session complete — show summary after brief delay
      quizSession.finishedAt = Date.now();
      stopQuizTimer();
      // Tell other features (e.g. the daily hub's routine, js/dailyHub.js) that a practice set ended.
      window.dispatchEvent(new CustomEvent('asn:quiz-session-complete', {
        detail: { mode: quizSession.mode, examId: quizSession.examId, total: quizSession.questionCount, daily: Boolean(quizSession._isDailyChallenge) },
      }));
      if (els.quizNextBtn) {
        els.quizNextBtn.innerHTML = `<i class="fas fa-chart-bar"></i> ${escapeHtml(t('quiz.seeResults'))}`;
        els.quizNextBtn.classList.remove('hidden');
      }
      if (els.aiRetryBtn) els.aiRetryBtn.classList.add('hidden');
    } else if (quizSession.preGenerate) {
      // Pre-generated mode (speed/mock): show "次の問題" button
      if (els.quizNextBtn) {
        els.quizNextBtn.innerHTML = `<i class="fas fa-arrow-right"></i> ${escapeHtml(t('quiz.nextQuestion'))}`;
        els.quizNextBtn.classList.remove('hidden');
      }
      if (els.aiRetryBtn) els.aiRetryBtn.classList.add('hidden');
    } else {
      // Sequential mode (single/quick5): show "次の問題" button
      if (els.quizNextBtn) {
        els.quizNextBtn.innerHTML = quizSession.mode === 'single'
          ? `<i class="fas fa-redo"></i> ${escapeHtml(t('quiz.oneMore'))}`
          : `<i class="fas fa-arrow-right"></i> ${escapeHtml(t('quiz.nextQuestion'))}`;
        els.quizNextBtn.classList.remove('hidden');
      }
      if (els.aiRetryBtn) els.aiRetryBtn.classList.add('hidden');
    }
    // The chosen button is disabled now and would drop focus to the page: hand it on.
    if (els.quizNextBtn && !els.quizNextBtn.classList.contains('hidden')) {
      els.quizNextBtn.focus({ preventScroll: true });
    }
  }

  els.aiVoteGoodBtn?.addEventListener('click', () => {
    voteAi('good');
    reflectAiVoteUi();
  });

  els.aiVoteBadBtn?.addEventListener('click', () => {
    voteAi('bad');
    reflectAiVoteUi();
  });

  els.aiCopyBtn?.addEventListener('click', async () => {
    const text = getAiCopyText(els);
    if (!text) return;

    const ok = await copyTextToClipboard(text);
    if (ok) {
      flashAiCopyButton(els, t('common.copied'));
    } else {
      flashAiCopyButton(els, t('common.copyFailed'));
    }
  });

  const state = {
    // 'home' (all exams, js/home.js) or 'exam'. On the home view examId is the exam a quiz,
    // the history or a search opened from the header refers to; its page is not rendered.
    view: '',
    examId: defaultExamId,
    currentDomainId: null,
  };

  initAccessibility();
  wireGlobalUiHandlers({ els, state, exams });

  // External study-resource clicks are part of the learning funnel. Only the
  // destination hostname is sent; the full URL and query string stay local.
  document.addEventListener('click', (event) => {
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    let url;
    try {
      url = new URL(anchor.href, location.href);
    } catch {
      return;
    }
    if (!/^https?:$/.test(url.protocol) || url.hostname === location.hostname) return;
    trackEvent('resource_open', { exam_id: state.examId, resource_host: url.hostname });
  });

  // Apply theme on boot
  applyTheme();
  wireThemeSwitch(els);
  reflectThemeToggleIcon(els);

  wireProfileHandlers({ els, state, getExamById });
  wireToastHandlers({ els });
  wireStorageErrorNotice();

  // Initialize chat widget
  initChat({
    els,
    getExamById,
    getState: () => (state.view === 'home' ? { ...state, examId: '' } : state),
    openSettingsModal: () => openSettingsModal(els),
  });

  // ── Exam Sidebar ──
  renderExamSidebar({ els, exams, state, onSelect: (id) => selectExam(id) });
  wireSkipLink();

  // Sidebar toggle (mobile)
  setSidebarOpen(els, false);
  els.sidebarToggleBtn?.addEventListener('click', () => setSidebarOpen(els, true));
  const closeSidebar = () => setSidebarOpen(els, false);
  els.examSidebar?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSidebar();
  });
  els.sidebarCloseBtn?.addEventListener('click', closeSidebar);
  els.sidebarBackdrop?.addEventListener('click', closeSidebar);

  // ── Settings Modal: Language & Theme Switches ──
  wireSettingsModalSwitches({ els });

  // ── Settings Modal: opt-in local study reminder ──
  wireStudyReminder(els);

  // ── Global XP leaderboard (issue #32, opt-in) ──
  // Registered before initLeaderboardUi() so the name check runs first (see the function).
  wireLeaderboardNameGate(els);
  initLeaderboardUi();

  // ── Architecture Dojo (docs/issues/architecture-dojo.md) ──
  initDojo({
    getExam: () => { try { return getExamById(state.examId); } catch { return null; } },
    openModal,
    closeModal,
    onXp: (result) => {
      if (result?.unlocked?.length) showMilestoneToast({ els, unlocked: result.unlocked });
      renderXpDashboard({ els, exam: currentExam(), state });
    },
    celebrate: () => launchConfetti(els.confettiCanvas),
  });

  // ── Feedback pulse: one-tap reactions, question reports, feature vote and
  //    the "improved thanks to your feedback" panel (docs/issues/feedback-pulse.md) ──
  initPulseUi({
    openModal,
    closeModal,
    openFeedbackModal: (opts) => openFeedbackModal(els, opts),
    isQuizInProgress: () => els.aiModal?.style.display === 'block'
      && !els.quizArea?.classList.contains('hidden')
      && Boolean(els.quizSummary?.classList.contains('hidden')),
    onXpAwarded: () => {
      renderXpDashboard({ els, exam: currentExam(), state });
    },
    showMilestone: (unlocked) => showMilestoneToast({ els, unlocked }),
  });

  // ── シェアカード（X 投稿用の画像つきダイアログ。docs/issues/share-cards.md） ──
  initShareUi({
    getContext: () => ({
      exam: isRealExamId(state.examId) ? getExamById(state.examId) : null,
      session: quizSession,
      getExamById,
    }),
    openModal,
    onXpAwarded: (result) => {
      if (result?.unlocked?.length) showMilestoneToast({ els, unlocked: result.unlocked });
      if (isRealExamId(state.examId)) renderXpDashboard({ els, exam: getExamById(state.examId), state });
    },
  });

  // ── Dashboard: planned exam date countdown (issue #200) ──
  wireExamDateControls(els);

  // ── Daily hub: greeting, streak, login stamp, question of the day, routine (js/dailyHub.js) ──
  initDailyHub({
    getExamId: () => state.examId,
    getExamCode: (examId) => {
      try { return getExamById(examId).code; } catch { return ''; }
    },
    onProgress: () => {
      if (state.examId === '__beginner__') return;
      const exam = getExamById(state.examId);
      renderXpDashboard({ els, exam, state });
      renderLearningStatus({ els, exam, state });
    },
    onMilestones: (unlocked) => showMilestoneToast({ els, unlocked }),
    onMissionResult: (missionRes) => handleMissionCompletions({ els, missionRes }),
    launchConfetti: () => launchConfetti(els.confettiCanvas),
    openUserModal: () => openUserModal({ els, locked: false, returnToDashboard: false }),
  });

  // 初期表示
  if (startAtHome) showHome();
  else setExam(defaultExamId);

  // Boot marker for non-JS/module failure detection
  window.__APP_READY__ = true;
  // The fallback notice in index.html may already be up after a very slow load: the app
  // did start, so take it down.
  document.getElementById('appBootError')?.classList.add('hidden');

  // Re-render dashboard when locale changes
  onLocaleChange(() => {
    translateStaticElements();

    // Home: the exam page is rendered again when an exam is opened.
    if (state.view === 'home') {
      renderExamSidebar({ els, exams, state, onSelect: (id) => selectExam(id) });
      renderHome({ exams });
      return;
    }

    // Special: if on beginner guide, just re-render that
    if (state.examId === '__beginner__') {
      renderExamSidebar({ els, exams, state, onSelect: (id) => selectExam(id) });
      // Re-apply beginner title in new locale
      if (els.siteTitle) els.siteTitle.textContent = getLocale() === 'ja' ? '初めてAWS認定を受験する' : 'First-time AWS Certification';
      if (els.siteSubtitle) els.siteSubtitle.textContent = getLocale() === 'ja' ? 'AWS認定試験の基本情報と共通の学習リソース' : 'Basic information and common learning resources for AWS certifications';
      document.title = t('sidebar.beginnerGuide');
      renderContent({ els, exam: { domains: [], steps: [] }, state });
      return;
    }

    const exam = getExamById(state.examId);
    renderExamMeta({ els, exam });
    renderExamLifecycleNotice({ els, exam });
    renderExamSidebar({ els, exams, state, onSelect: (id) => selectExam(id) });
    renderXpDashboard({ els, exam, state });
    renderLearningStatus({ els, exam, state });
    renderDailyHighlight({ els, exam, state });
    renderChart({ els, exam, onDomainSelect: (domainId) => switchDomain(domainId) });
    renderTabs({ els, exam, state, onDomainSelect: (domainId) => switchDomain(domainId) });
    renderContent({ els, exam, state });
  });

  /** All exams (`#home` or no hash). The URL is left as it is. */
  function showHome({ focus = false } = {}) {
    state.view = 'home';
    setVisibleView('home');
    renderHome({ exams });
    if (els.chatExamBadge) els.chatExamBadge.textContent = '';
    updateSidebarActiveState({ els, examId: HOME_VIEW_ID });
    if (focus) focusViewHeading();
  }

  /** From the exam menu. Leaving the home view adds a history entry, so Back returns to it. */
  function selectExam(examId) {
    if (state.view === 'home') {
      location.hash = examId === '__beginner__' ? 'beginner' : EXAM_ID_TO_HASH[examId] || examId;
      return;
    }
    setExam(examId);
  }

  function setExam(examId) {
    const fromHome = state.view === 'home';
    state.view = 'exam';
    setVisibleView('exam'); // before rendering: the charts take their size from the page
    renderExamPage(examId);
    if (fromHome) focusViewHeading();
  }

  function renderExamPage(examId) {
    // Special: Beginner guide (not a real exam)
    if (examId === '__beginner__') {
      state.examId = '__beginner__';
      state.currentDomainId = null;
      trackEvent('exam_view', { exam_id: '__beginner__', locale: getLocale() });

      // Update URL hash
      const newHash = '#beginner';
      if (location.hash !== newHash) {
        history.replaceState(null, '', newHash);
      }

      // Update header
      if (els.siteTitle) els.siteTitle.textContent = getLocale() === 'ja' ? '初めてAWS認定を受験する' : 'First-time AWS Certification';
      if (els.siteSubtitle) els.siteSubtitle.textContent = getLocale() === 'ja' ? 'AWS認定試験の基本情報と共通の学習リソース' : 'Basic information and common learning resources for AWS certifications';

      // Hide left aside (chart), exam notice, learning status, XP dashboard, domain tabs
      const chartAside = els.examWeightChart?.closest('aside');
      if (chartAside) chartAside.classList.add('hidden');
      renderExamLifecycleNotice({ els, exam: null });
      if (els.learningStatusPanel) els.learningStatusPanel.classList.add('hidden');
      if (els.xpDashboard) els.xpDashboard.classList.add('hidden');
      if (els.domainTabs) els.domainTabs.innerHTML = '';

      document.title = t('sidebar.beginnerGuide');

      renderContent({ els, exam: { domains: [], steps: [] }, state });

      // Update sidebar active state
      updateSidebarActiveState({ els, examId });
      refreshDailyHub();
      return;
    }

    const exam = getExamById(examId);

    state.examId = examId;
    setLastExamId(examId);
    trackEvent('exam_view', { exam_id: examId, locale: getLocale() });
    const hasExamSteps = Array.isArray(exam.steps) && exam.steps.length > 0;
    state.currentDomainId = hasExamSteps ? 'all' : (exam.domains?.[0]?.id ?? null);

    // Update URL hash (without triggering hashchange re-entry)
    const hashCode = EXAM_ID_TO_HASH[examId] || examId;
    const newHash = '#' + hashCode;
    if (location.hash !== newHash) {
      history.replaceState(null, '', newHash);
    }

    // Restore chart visibility if hidden by beginner guide
    const chartAside = els.examWeightChart?.closest('aside');
    if (chartAside) chartAside.classList.remove('hidden');
    if (els.learningStatusPanel) els.learningStatusPanel.classList.remove('hidden');
    if (els.xpDashboard) els.xpDashboard.classList.remove('hidden');

    renderExamMeta({ els, exam });
    renderExamLifecycleNotice({ els, exam });
    renderExamSwitcher({ els, exams, state, onSelect: setExam });
    renderChart({ els, exam, onDomainSelect: (domainId) => switchDomain(domainId) });
    renderXpDashboard({ els, exam, state });
    renderLearningStatus({ els, exam, state });
    renderTabs({ els, exam, state, onDomainSelect: (domainId) => switchDomain(domainId) });
    renderContent({ els, exam, state });

    // Reset chat on exam change & update badge
    resetChat();
    if (els.chatExamBadge) els.chatExamBadge.textContent = exam?.code || '';

    // Update sidebar active state
    updateSidebarActiveState({ els, examId });
  }

  function switchDomain(domainId) {
    state.currentDomainId = domainId;

    const exam = getExamById(state.examId);
    renderTabs({ els, exam, state, onDomainSelect: (id) => switchDomain(id) });
    renderContent({ els, exam, state });
  }

  // A username is not required on the first visit any more: new visitors start as a guest
  // and are invited to set a name from the daily hub (docs/issues/daily-hub.md).

  // AI vote buttons are enabled only when an AI result exists
  reflectAiVoteUi();

  // Gentle feedback nudge (issue #100): only appears for returning users who
  // have already answered enough questions, and only once. When it may appear
  // is decided by the feedback-pulse coordinator (never right at boot).
  maybeShowFeedbackNudge({ els });

  // Content actions (event delegation)
  els.contentArea.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const exam = getExamById(state.examId);
    const taskContext = btn.dataset.taskContext || '';
    const examId = state.examId;

    if (action === 'vote') {
      const value = String(btn.dataset.vote || '').trim();
      const targetType = String(btn.dataset.voteTargetType || '').trim();
      const targetId = String(btn.dataset.voteTargetId || '').trim();
      if (!targetType || !targetId) return;

      const meta = {
        exam_id: String(btn.dataset.examId || state.examId || ''),
        domain_id: String(btn.dataset.domainId || ''),
        task_id: String(btn.dataset.taskId || ''),
        task_title: String(btn.dataset.taskTitle || ''),
        resource_section: String(btn.dataset.resourceSection || ''),
        resource_title: String(btn.dataset.resourceTitle || ''),
        resource_url: String(btn.dataset.resourceUrl || ''),
      };

      const before = getExistingVote({ targetType, targetId });
      if (before === value) {
        clearVote({ targetType, targetId, meta });
      } else {
        submitVote({ targetType, targetId, value, meta });
      }

      // reflect immediately (no reload)
      const group = btn.closest('[data-vote-group]');
      const existing = getExistingVote({ targetType, targetId });
      if (group) {
        applyVoteGroupStyles(group, existing);
      } else {
        setVoteButtonState(btn, { selected: String(btn.dataset.vote || '') === existing, disabled: false });
      }
      return;
    }

    // "全般" tab shortcut: jump to a domain tab (#163)
    if (action === 'domain-jump') {
      const domainId = btn.dataset.domainId;
      if (!domainId) return;
      // Domain ids are numbers in the data files but strings in dataset.
      const target = (exam?.domains || []).find((d) => String(d.id) === String(domainId));
      switchDomain(target ? target.id : domainId);
      els.contentArea?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    // "全般" tab shortcut: start this site's own AI question generator (#163)
    if (action === 'dashboard-quiz') {
      startDashboardStudySession();
      return;
    }

    if (action === 'quiz') {
      lastAiRequest = { type: 'quiz', examId, taskId: btn.dataset.taskId || '', taskTitle: btn.dataset.taskTitle || '', taskContext };
      reflectAiVoteUi();
      // Task-level quiz: direct single-question generation (no mode modal)
      quizSession = createTrackedQuizSession({ examId, mode: 'single' });
      quizSession.startedAt = Date.now();
      await runAiRequest(lastAiRequest);
      return;
    }

    if (action === 'explain') {
      lastAiRequest = { type: 'explain', examId, term: btn.dataset.term || '', taskContext };
      reflectAiVoteUi();
      await runAiRequest(lastAiRequest);
      return;
    }

    // Copy a task's statement plain text to the clipboard (#192).
    if (action === 'copy-task-statement') {
      const taskId = String(btn.dataset.taskId || '').trim();
      if (!taskId) return;
      let task = null;
      for (const domain of exam?.domains || []) {
        task = (domain.tasks || []).find((tk) => String(tk.id) === taskId);
        if (task) break;
      }
      if (!task) return;

      const text = taskStatementCopyText(task, getLocale());
      const ok = await copyTextToClipboard(text);

      // Mirror the flash-feedback idiom: swap label to common.copied for ~1.4s
      // then restore to common.copy.
      const original = btn.innerHTML;
      const label = ok ? t('common.copied') : t('common.copyFailed');
      const iconClass = ok ? 'fa-check' : 'fa-triangle-exclamation';
      btn.innerHTML = `<i class="fas ${iconClass}"></i> ${escapeHtml(label)}`;
      if (btn.__copyStatementTimer) clearTimeout(btn.__copyStatementTimer);
      btn.__copyStatementTimer = setTimeout(() => {
        btn.innerHTML = original;
        btn.__copyStatementTimer = null;
      }, 1400);
      return;
    }
  });

  // Accordion behavior for the task-statement disclosures (#191 follow-up):
  // opening one statement collapses any others that are currently open, so the
  // roadmap never shows a stack of expanded toggles at once. The `toggle` event
  // does not bubble, so the listener is registered in the capture phase.
  els.contentArea.addEventListener(
    'toggle',
    (e) => {
      const opened = e.target;
      if (!(opened instanceof HTMLDetailsElement)) return;
      if (!opened.classList.contains('task-statement-details') || !opened.open) return;
      els.contentArea
        .querySelectorAll('details.task-statement-details[open]')
        .forEach((details) => {
          if (details !== opened) details.open = false;
        });
    },
    true
  );

  wireXpLinkHandlers({ els, state, getExamById });

  // ケースで学ぶ (docs/issues/case-lessons.md): entry card, per-task buttons, lesson modal.
  initCaseLessons({
    getExam: (examId) => {
      const id = examId || (state.view === 'home' ? '' : state.examId);
      return isRealExamId(id) ? getExamById(id) : null;
    },
    openModal,
    closeModal,
    onXp: (result) => {
      if (result?.unlocked?.length) showMilestoneToast({ els, unlocked: result.unlocked });
      renderXpDashboard({ els, exam: currentExam(), state });
    },
    onMission: (missionRes) => handleMissionCompletions({ els, missionRes }),
  });

  // Return public API for external callers (e.g. hashchange routing)
  return { setExam, showHome };
}

/**
 * Open or close the exam list. While closed it is only moved off screen, so it is
 * made inert: otherwise Tab would stop on controls nobody can see. Focus moves in
 * on open and back to the button that opened it on close.
 */
function setSidebarOpen(els, open) {
  const sidebar = els.examSidebar;
  if (!sidebar) return;
  const hadFocus = sidebar.contains(document.activeElement);
  sidebar.classList.toggle('open', open);
  sidebar.inert = !open;
  els.sidebarBackdrop?.classList.toggle('hidden', !open);
  els.sidebarToggleBtn?.setAttribute('aria-expanded', String(open));
  if (open) {
    (sidebar.querySelector('.exam-sidebar-item[aria-current="true"]') || els.sidebarCloseBtn)?.focus({ preventScroll: true });
  } else if (hadFocus) {
    els.sidebarToggleBtn?.focus({ preventScroll: true });
  }
}

function renderExamSidebar({ els, exams, state, onSelect }) {
  const container = els.examSidebarContent;
  if (!container) return;

  const locale = getLocale();
  container.innerHTML = '';

  // All exams (js/home.js): a plain hash link, so the normal routing handles it.
  const homeItem = document.createElement('a');
  homeItem.href = '#home';
  homeItem.className = 'exam-sidebar-item home-sidebar-item';
  homeItem.dataset.examId = HOME_VIEW_ID;
  homeItem.innerHTML = `<i class="fas fa-house text-sm"></i><span>${escapeHtml(t('home.navLabel'))}</span>`;
  homeItem.addEventListener('click', () => setSidebarOpen(els, false));
  container.appendChild(homeItem);

  // Special: Beginner guide item
  const beginnerItem = document.createElement('button');
  beginnerItem.type = 'button';
  beginnerItem.className = 'exam-sidebar-item beginner-guide-item' + (state.examId === '__beginner__' ? ' active' : '');
  beginnerItem.dataset.examId = '__beginner__';
  beginnerItem.innerHTML = `<i class="fas fa-hand-holding-heart text-pink-500 text-sm"></i><span class="truncate">${t('sidebar.beginnerGuide')}</span>`;
  beginnerItem.addEventListener('click', () => {
    onSelect('__beginner__');
    setSidebarOpen(els, false);
  });
  container.appendChild(beginnerItem);

  // Separator
  const sep = document.createElement('hr');
  sep.className = 'my-3 border-gray-200';
  container.appendChild(sep);

  for (const category of EXAM_CATEGORIES) {
    const categoryExams = category.examIds
      .map(id => exams.find(e => e.id === id))
      .filter(Boolean);
    if (categoryExams.length === 0) continue;

    const section = document.createElement('div');
    section.className = 'exam-sidebar-category';

    const label = document.createElement('div');
    label.className = 'exam-sidebar-category-label';
    label.innerHTML = `<i class="${category.icon} text-xs"></i> ${locale === 'ja' ? category.labelJa : category.labelEn}`;
    section.appendChild(label);

    for (const exam of categoryExams) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'exam-sidebar-item' + (exam.id === state.examId ? ' active' : '');
      item.dataset.examId = exam.id;
      item.innerHTML = `<span class="exam-code">${exam.code}</span><span class="truncate">${exam.shortLabel}</span>`;
      // Version update / retirement badge (js/data/exam-lifecycle.js)
      const lifecycle = getExamLifecycleNotice(exam.id, { locale });
      if (lifecycle) {
        const badge = document.createElement('span');
        badge.className = 'exam-lifecycle-badge';
        badge.dataset.lifecycleStatus = lifecycle.status;
        badge.textContent = t(`examLifecycle.badge.${lifecycle.status}`);
        item.appendChild(badge);
      }
      item.addEventListener('click', () => {
        onSelect(exam.id);
        setSidebarOpen(els, false);
      });
      section.appendChild(item);
    }

    container.appendChild(section);
  }
  updateSidebarActiveState({ els, examId: state.view === 'home' ? HOME_VIEW_ID : state.examId });
}

function updateSidebarActiveState({ els, examId }) {
  const container = els.examSidebarContent;
  if (!container) return;
  container.querySelectorAll('.exam-sidebar-item').forEach(item => {
    const active = item.dataset.examId === examId;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  });
}

// Build the settings-modal language buttons from js/localeRegistry.js so the
// switcher always matches the locales actually loaded (issue #197).
function renderLangSwitchButtons(container) {
  const codes = getRegisteredLocaleCodes();
  container.replaceChildren(...codes.map((code, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.lang = code;
    btn.className = 'flex-1 px-4 py-2 text-sm font-medium transition-colors text-center';
    if (i < codes.length - 1) btn.classList.add('border-r', 'border-gray-200');
    btn.textContent = getLocaleLabel(code);
    return btn;
  }));
}

function wireSettingsModalSwitches({ els }) {
  // Language switch
  if (els.langSwitch) {
    renderLangSwitchButtons(els.langSwitch);
    const updateLangBtns = () => {
      const current = getLocale();
      els.langSwitch.querySelectorAll('button[data-lang]').forEach(btn => {
        btn.classList.toggle('settings-switch-btn', true);
        btn.classList.toggle('active', btn.dataset.lang === current);
      });
    };
    updateLangBtns();
    els.langSwitch.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-lang]');
      if (!btn) return;
      const lang = btn.dataset.lang;
      if (lang && lang !== getLocale()) {
        setLocale(lang);
      }
      updateLangBtns();
    });
    // Listen for locale changes from other sources
    onLocaleChange(() => updateLangBtns());
  }

  // Theme switch
  if (els.themeSwitch) {
    const updateThemeBtns = () => {
      const current = getTheme() || 'system';
      els.themeSwitch.querySelectorAll('button[data-theme]').forEach(btn => {
        btn.classList.toggle('settings-switch-btn', true);
        btn.classList.toggle('active', btn.dataset.theme === current);
      });
    };
    updateThemeBtns();
    els.themeSwitch.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-theme]');
      if (!btn) return;
      const theme = btn.dataset.theme;
      if (!theme) return;
      setTheme(theme);
      applyTheme();
      updateThemeBtns();
    });
  }
}

function wireXpLinkHandlers({ els, state, getExamById }) {
  const award = (href) => {
    const result = addXp({ amount: XP_RULES.link, reason: 'link', url: href });
    if (result?.unlocked?.length) {
      showMilestoneToast({ els, unlocked: result.unlocked });
    }
    // Local missions (issue #193): count the link visit and grant mission XP.
    if (result?.applied) {
      const missionRes = recordMissionEvent('link');
      handleMissionCompletions({ els, missionRes });
    }
    // The beginner guide is not an exam (getExamById would throw); only the daily hub shows XP there.
    if (state.examId === '__beginner__') {
      refreshDailyHub();
      return;
    }
    renderXpDashboard({ els, exam: getExamById(state.examId), state });
  };

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-xp-link]');
    if (!a || !a.getAttribute('href')) return;
    award(a.href);
  });

  document.addEventListener('auxclick', (e) => {
    const a = e.target.closest('a[data-xp-link]');
    if (!a || !a.getAttribute('href')) return;
    award(a.href);
  });
}

function getElements() {
  return {
    siteTitle: document.getElementById('siteTitle'),
    siteSubtitle: document.getElementById('siteSubtitle'),
    examCodeBadge: document.getElementById('examCodeBadge'),
    examSwitcher: document.getElementById('examSwitcher'),
    examMenuBtn: document.getElementById('examMenuBtn'),
    examMenu: document.getElementById('examMenu'),
    examWeightChart: document.getElementById('examWeightChart'),
    domainLegend: document.getElementById('domainLegend'),
    domainTabs: document.getElementById('domainTabs'),
    contentArea: document.getElementById('contentArea'),

    // XP Dashboard
    xpDashboard: document.getElementById('xpDashboard'),

    // Exam version update / retirement notice
    examLifecycleNotice: document.getElementById('examLifecycleNotice'),
    examLifecycleNoticeIcon: document.getElementById('examLifecycleNoticeIcon'),
    examLifecycleNoticeTitle: document.getElementById('examLifecycleNoticeTitle'),
    examLifecycleNoticeText: document.getElementById('examLifecycleNoticeText'),
    examLifecycleNoticeSources: document.getElementById('examLifecycleNoticeSources'),

    // Learning Status Panel
    learningStatusPanel: document.getElementById('learningStatusPanel'),
    statusExamBadge: document.getElementById('statusExamBadge'),
    statusProgress: document.getElementById('statusProgress'),
    statusAccuracy: document.getElementById('statusAccuracy'),
    statusProgressBar: document.getElementById('statusProgressBar'),
    nextActionPanel: document.getElementById('nextActionPanel'),
    nextActionText: document.getElementById('nextActionText'),
    mainStudyCtaBtn: document.getElementById('mainStudyCtaBtn'),
    mainStudyCtaLabel: document.getElementById('mainStudyCtaLabel'),

    xpUserLine: document.getElementById('xpUserLine'),
    xpTotal: document.getElementById('xpTotal'),
    xpRecentActions: document.getElementById('xpRecentActions'),
    xpWeek: document.getElementById('xpWeek'),
    xpTitleBadge: document.getElementById('xpTitleBadge'),
    xpNextTitle: document.getElementById('xpNextTitle'),
    xpRemaining: document.getElementById('xpRemaining'),
    xpProgressBar: document.getElementById('xpProgressBar'),
    xpWalker: document.getElementById('xpWalker'),
    xpMotivation: document.getElementById('xpMotivation'),
    editUserNameBtn: document.getElementById('editUserNameBtn'),
    tweetBtn: document.getElementById('tweetBtn'),

    // Local missions (issue #193)
    missionsList: document.getElementById('missionsList'),
    missionToast: document.getElementById('missionToast'),
    missionToastText: document.getElementById('missionToastText'),

    // modals
    aiModal: document.getElementById('aiModal'),
    modalTitle: document.getElementById('modalTitle'),
    modalContent: document.getElementById('modalContent'),
    modalLoading: document.getElementById('modalLoading'),
    modalLoadingText: document.getElementById('modalLoadingText'),
    aiCopyBtn: document.getElementById('aiCopyBtn'),
    aiVoteGoodBtn: document.getElementById('aiVoteGoodBtn'),
    aiVoteBadBtn: document.getElementById('aiVoteBadBtn'),
    aiRetryBtn: document.getElementById('aiRetryBtn'),

    userModal: document.getElementById('userModal'),
    userModalCloseBtn: document.getElementById('userModalCloseBtn'),
    userNameInput: document.getElementById('userNameInput'),
    userNameSaveBtn: document.getElementById('userNameSaveBtn'),
    userMessage: document.getElementById('userMessage'),

    milestoneToast: document.getElementById('milestoneToast'),
    milestoneToastText: document.getElementById('milestoneToastText'),
    milestoneToastCloseBtn: document.getElementById('milestoneToastCloseBtn'),

    streakMilestoneToast: document.getElementById('streakMilestoneToast'),
    streakMilestoneToastText: document.getElementById('streakMilestoneToastText'),
    streakMilestoneToastCloseBtn: document.getElementById('streakMilestoneToastCloseBtn'),

    batchProgressToast: document.getElementById('batchProgressToast'),
    batchProgressIcon: document.getElementById('batchProgressIcon'),
    batchProgressTitle: document.getElementById('batchProgressTitle'),
    batchProgressStatus: document.getElementById('batchProgressStatus'),
    batchProgressNote: document.getElementById('batchProgressNote'),
    batchProgressStartBtn: document.getElementById('batchProgressStartBtn'),
    batchProgressCloseBtn: document.getElementById('batchProgressCloseBtn'),

    // Cross-resource search (issue #189)
    resourceSearchBtn: document.getElementById('resourceSearchBtn'),
    dashboardSearchBtn: document.getElementById('dashboardSearchBtn'),
    resourceSearchModal: document.getElementById('resourceSearchModal'),
    resourceSearchExam: document.getElementById('resourceSearchExam'),
    resourceSearchInput: document.getElementById('resourceSearchInput'),
    resourceSearchGoBtn: document.getElementById('resourceSearchGoBtn'),
    resourceSearchAiBtn: document.getElementById('resourceSearchAiBtn'),
    resourceSearchResults: document.getElementById('resourceSearchResults'),
    resourceSearchStatus: document.getElementById('resourceSearchStatus'),
    resourceSearchAiAnswer: document.getElementById('resourceSearchAiAnswer'),
    resourceSearchAiAnswerBody: document.getElementById('resourceSearchAiAnswerBody'),

    settingsModal: document.getElementById('settingsModal'),
    settingsBtn: document.getElementById('settingsBtn'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    settingsMessage: document.getElementById('settingsMessage'),
    apiKeySaveBtn: document.getElementById('apiKeySaveBtn'),
    apiKeyClearBtn: document.getElementById('apiKeyClearBtn'),
    resetLocalBtn: document.getElementById('resetLocalBtn'),

    // Feedback
    feedbackBtn: document.getElementById('feedbackBtn'),
    feedbackModal: document.getElementById('feedbackModal'),
    feedbackCategorySelect: document.getElementById('feedbackCategorySelect'),
    feedbackTextarea: document.getElementById('feedbackTextarea'),
    feedbackCharCount: document.getElementById('feedbackCharCount'),
    feedbackMessage: document.getElementById('feedbackMessage'),
    feedbackSubmitBtn: document.getElementById('feedbackSubmitBtn'),
    feedbackImageInput: document.getElementById('feedbackImageInput'),
    feedbackImageTrigger: document.getElementById('feedbackImageTrigger'),
    feedbackImagePreview: document.getElementById('feedbackImagePreview'),
    feedbackCopyBtn: document.getElementById('feedbackCopyBtn'),
    feedbackWebsite: document.getElementById('feedbackWebsite'),
    // Feedback nudge (issue #100)
    feedbackNudge: document.getElementById('feedbackNudge'),
    feedbackNudgeOpenBtn: document.getElementById('feedbackNudgeOpenBtn'),
    feedbackNudgeDismissBtn: document.getElementById('feedbackNudgeDismissBtn'),
    feedbackNudgeCloseBtn: document.getElementById('feedbackNudgeCloseBtn'),
    // OpenAI / Provider
    openaiKeyInput: document.getElementById('openaiKeyInput'),
    openaiKeyClearBtn: document.getElementById('openaiKeyClearBtn'),
    aiProviderSwitch: document.getElementById('aiProviderSwitch'),
    geminiKeySection: document.getElementById('geminiKeySection'),
    openaiKeySection: document.getElementById('openaiKeySection'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeToggleIcon: document.getElementById('themeToggleIcon'),

    // Exam Sidebar
    examSidebar: document.getElementById('examSidebar'),
    examSidebarContent: document.getElementById('examSidebarContent'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),

    // Settings modal: language & theme switches
    langSwitch: document.getElementById('langSwitch'),
    themeSwitch: document.getElementById('themeSwitch'),

    // Quiz interactive
    quizArea: document.getElementById('quizArea'),
    quizComboBar: document.getElementById('quizComboBar'),
    quizSessionProgress: document.getElementById('quizSessionProgress'),
    quizComboDisplay: document.getElementById('quizComboDisplay'),
    quizComboCount: document.getElementById('quizComboCount'),
    quizComboMultiplier: document.getElementById('quizComboMultiplier'),
    quizQuestion: document.getElementById('quizQuestion'),
    quizChoices: document.getElementById('quizChoices'),
    quizResult: document.getElementById('quizResult'),
    quizResultBanner: document.getElementById('quizResultBanner'),
    quizResultIcon: document.getElementById('quizResultIcon'),
    quizResultText: document.getElementById('quizResultText'),
    quizResultXp: document.getElementById('quizResultXp'),
    quizExplanation: document.getElementById('quizExplanation'),
    quizNextBtn: document.getElementById('quizNextBtn'),

    // Quiz mode modal
    quizModeModal: document.getElementById('quizModeModal'),
    quizModeCards: document.getElementById('quizModeCards'),
    quizModeStartBtn: document.getElementById('quizModeStartBtn'),
    quizModeSetsBtn: document.getElementById('quizModeSetsBtn'),
    quizMockStartOptions: document.getElementById('quizMockStartOptions'),
    dashboardExamSetsBtn: document.getElementById('dashboardExamSetsBtn'),
    examSetsModal: document.getElementById('examSetsModal'),
    examSetsList: document.getElementById('examSetsList'),
    examSetsEmpty: document.getElementById('examSetsEmpty'),
    quizModeTaskLabel: document.getElementById('quizModeTaskLabel'),

    // Quiz timer / progress / pregen / summary
    quizModeLabel: document.getElementById('quizModeLabel'),
    quizTimerDisplay: document.getElementById('quizTimerDisplay'),
    quizTimerValue: document.getElementById('quizTimerValue'),
    quizProgressBar: document.getElementById('quizProgressBar'),
    quizProgressFill: document.getElementById('quizProgressFill'),
    quizPregenOverlay: document.getElementById('quizPregenOverlay'),
    quizPregenTitle: document.getElementById('quizPregenTitle'),
    quizPregenSubtext: document.getElementById('quizPregenSubtext'),
    quizPregenStatus: document.getElementById('quizPregenStatus'),
    quizPregenFill: document.getElementById('quizPregenFill'),
    quizGenStatus: document.getElementById('quizGenStatus'),
    quizGenStatusText: document.getElementById('quizGenStatusText'),
    quizPartialNotice: document.getElementById('quizPartialNotice'),
    quizPartialNoticeText: document.getElementById('quizPartialNoticeText'),
    quizSummary: document.getElementById('quizSummary'),
    quizSummaryEmoji: document.getElementById('quizSummaryEmoji'),
    quizSummaryTitle: document.getElementById('quizSummaryTitle'),
    quizSummarySubtitle: document.getElementById('quizSummarySubtitle'),
    quizSumCorrect: document.getElementById('quizSumCorrect'),
    quizSumTotal: document.getElementById('quizSumTotal'),
    quizSumAccuracy: document.getElementById('quizSumAccuracy'),
    quizSumXp: document.getElementById('quizSumXp'),
    quizSumCombo: document.getElementById('quizSumCombo'),
    quizSumTime: document.getElementById('quizSumTime'),
    quizSumTimeValue: document.getElementById('quizSumTimeValue'),
    quizSumExplanations: document.getElementById('quizSumExplanations'),
    quizSumExplanationsToggle: document.getElementById('quizSumExplanationsToggle'),
    quizSumExplanationsArrow: document.getElementById('quizSumExplanationsArrow'),
    quizSumExplanationsList: document.getElementById('quizSumExplanationsList'),
    quizSumScheduleReview: document.getElementById('quizSumScheduleReview'),
    scheduleReviewBtn: document.getElementById('scheduleReviewBtn'),
    scheduleReviewMsg: document.getElementById('scheduleReviewMsg'),
    quizSumShareScore: document.getElementById('quizSumShareScore'),
    shareScoreBtn: document.getElementById('shareScoreBtn'),
    smartReviewCount: document.getElementById('smartReviewCount'),

    // Dashboard carousel
    dashboardCarousel: document.getElementById('dashboardCarousel'),
    carouselTrack: document.getElementById('carouselTrack'),
    carouselDots: document.getElementById('carouselDots'),
    carouselPrev: document.getElementById('carouselPrev'),
    carouselNext: document.getElementById('carouselNext'),
    dashboardQuizBtn: document.getElementById('dashboardQuizBtn'),
    dashboardReviewBtn: document.getElementById('dashboardReviewBtn'),
    dailyChallengeBtn: document.getElementById('dailyChallengeBtn'),
    offlineExamBtn: document.getElementById('offlineExamBtn'),
    offlineExamLabel: document.getElementById('offlineExamLabel'),
    offlineExamHint: document.getElementById('offlineExamHint'),

    // Quiz history review modal
    quizHistoryModal: document.getElementById('quizHistoryModal'),
    quizHistoryTabs: document.getElementById('quizHistoryTabs'),
    quizHistoryActions: document.getElementById('quizHistoryActions'),
    quizHistoryBreadcrumb: document.getElementById('quizHistoryBreadcrumb'),
    quizHistoryList: document.getElementById('quizHistoryList'),
    quizHistoryEmpty: document.getElementById('quizHistoryEmpty'),
    quizHistoryExportBtn: document.getElementById('quizHistoryExportBtn'),
    quizHistoryExportCsvBtn: document.getElementById('quizHistoryExportCsvBtn'),
    studyPackLinksMdBtn: document.getElementById('studyPackLinksMdBtn'),
    studyPackLinksCsvBtn: document.getElementById('studyPackLinksCsvBtn'),
    studyPackRouteMdBtn: document.getElementById('studyPackRouteMdBtn'),
    studyPackGlossaryCsvBtn: document.getElementById('studyPackGlossaryCsvBtn'),

    // Streak
    streakCount: document.getElementById('streakCount'),
    streakWeekDots: document.getElementById('streakWeekDots'),
    streakMessage: document.getElementById('streakMessage'),
    streakNudge: document.getElementById('streakNudge'),
    streakNudgeText: document.getElementById('streakNudgeText'),
    streakNudgeCloseBtn: document.getElementById('streakNudgeCloseBtn'),

    // Study reminder (opt-in local notification)
    studyReminderToggle: document.getElementById('studyReminderToggle'),
    studyReminderStatus: document.getElementById('studyReminderStatus'),

    // Planned exam date countdown (issue #200)
    examDatePanelTitle: document.getElementById('examDatePanelTitle'),
    examDateInput: document.getElementById('examDateInput'),
    examDateSaveBtn: document.getElementById('examDateSaveBtn'),
    examDateClearBtn: document.getElementById('examDateClearBtn'),
    examDatePassedBtn: document.getElementById('examDatePassedBtn'),
    examDateCountdown: document.getElementById('examDateCountdown'),
    examDateMessage: document.getElementById('examDateMessage'),
    examPassToast: document.getElementById('examPassToast'),
    examPassToastText: document.getElementById('examPassToastText'),
    examPassToastCloseBtn: document.getElementById('examPassToastCloseBtn'),

    // Daily Highlight (narrative)
    dailyHighlight: document.getElementById('dailyHighlight'),
    highlightMascot: document.getElementById('highlightMascot'),
    highlightText: document.getElementById('highlightText'),
    confettiCanvas: document.getElementById('confettiCanvas'),

    // Skill Radar Chart
    skillRadarChart: document.getElementById('skillRadarChart'),
    skillRadarChartContainer: document.getElementById('skillRadarChartContainer'),
    skillRadarEmpty: document.getElementById('skillRadarEmpty'),
    skillRadarLegend: document.getElementById('skillRadarLegend'),

    // Chat
    chatFab: document.getElementById('chatFab'),
    chatPanel: document.getElementById('chatPanel'),
    chatCloseBtn: document.getElementById('chatCloseBtn'),
    chatClearBtn: document.getElementById('chatClearBtn'),
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    chatSendBtn: document.getElementById('chatSendBtn'),
    chatSuggestions: document.getElementById('chatSuggestions'),
    chatExamBadge: document.getElementById('chatExamBadge'),
  };
}

function getAiCopyText(els) {
  const fromDataset = els.modalContent?.dataset?.aiCopyText;
  if (fromDataset && String(fromDataset).trim()) return String(fromDataset);
  const fromText = els.modalContent?.textContent;
  if (fromText && String(fromText).trim()) return String(fromText);
  return '';
}

function setAiCopyButtonEnabled(els, enabled) {
  if (!els.aiCopyBtn) return;
  const isEnabled = Boolean(enabled);
  els.aiCopyBtn.disabled = !isEnabled;
  els.aiCopyBtn.classList.toggle('opacity-60', !isEnabled);
  els.aiCopyBtn.classList.toggle('cursor-not-allowed', !isEnabled);
}

function setAiCopyButtonLabel(els, label) {
  if (!els.aiCopyBtn) return;
  const span = els.aiCopyBtn.querySelector('[data-ai-copy-label]');
  if (span) {
    span.textContent = String(label ?? t('common.copy'));
  } else {
    els.aiCopyBtn.textContent = String(label ?? t('common.copy'));
  }
}

function clearAiCopyFlashTimer(els) {
  if (!els.aiCopyBtn) return;
  if (els.aiCopyBtn.__aiCopyTimer) {
    clearTimeout(els.aiCopyBtn.__aiCopyTimer);
  }
  els.aiCopyBtn.__aiCopyTimer = null;
}

function resetAiCopyButton(els) {
  clearAiCopyFlashTimer(els);
  setAiCopyButtonLabel(els, t('common.copy'));
  setAiCopyButtonEnabled(els, false);
}

function flashAiCopyButton(els, message, ms = 1400) {
  if (!els.aiCopyBtn) return;
  clearAiCopyFlashTimer(els);
  setAiCopyButtonLabel(els, message);
  els.aiCopyBtn.__aiCopyTimer = setTimeout(() => {
    setAiCopyButtonLabel(els, t('common.copy'));
    els.aiCopyBtn.__aiCopyTimer = null;
  }, ms);
}

async function copyTextToClipboard(text) {
  const t = String(text ?? '');
  if (!t) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch {
    // fall through to legacy copy
  }

  // Fallback for non-secure contexts / older browsers.
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '-1000px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange?.(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}

function wireGlobalUiHandlers({ els, exams }) {
  let pointerDownOnBackdrop = false;

  // Exam dropdown
  els.examMenuBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    // 1つしか試験がない等で無効化されている場合は何もしない
    if (els.examMenuBtn.disabled || els.examMenuBtn.getAttribute('aria-disabled') === 'true') {
      return;
    }
    toggleExamMenu(els);
  });

  // Settings
  els.settingsBtn.addEventListener('click', () => openSettingsModal(els));

  // Cross-resource search (issue #189)
  wireResourceSearchHandlers({ els, exams });

  // Feedback
  wireFeedbackHandlers({ els });

  els.apiKeySaveBtn.addEventListener('click', () => {
    const provider = getAiProvider();
    if (provider === 'openai') {
      saveOpenAiApiKey({
        inputEl: els.openaiKeyInput,
        messageEl: els.settingsMessage,
        onSuccess: () => setTimeout(() => closeModal(els.settingsModal), 800),
      });
    } else {
      saveApiKeyFromInput({
        inputEl: els.apiKeyInput,
        messageEl: els.settingsMessage,
        onSuccess: () => setTimeout(() => closeModal(els.settingsModal), 800),
      });
    }
  });

  els.apiKeyClearBtn.addEventListener('click', () => {
    clearApiKey({ inputEl: els.apiKeyInput, messageEl: els.settingsMessage });
  });

  els.openaiKeyClearBtn?.addEventListener('click', () => {
    clearOpenAiApiKey({ inputEl: els.openaiKeyInput, messageEl: els.settingsMessage });
  });

  // AI Provider toggle
  wireAiProviderSwitch(els);

  els.resetLocalBtn?.addEventListener('click', () => {
    const ok = window.confirm(t('settings.resetConfirm'));
    if (!ok) return;
    resetAppStorage();
    closeModal(els.settingsModal);
    // Reload once the databases are emptied (a reload cuts a running delete short),
    // but don't hang on a blocked one. The reload keeps UI + in-memory state consistent.
    const databases = Promise.allSettled([clearExamSetStorage(), clearLearningEvents()]);
    const timeout = new Promise((resolve) => { setTimeout(resolve, 3000); });
    Promise.race([databases, timeout]).then(() => window.location.reload());
  });

  // Close modal buttons
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-close-modal]');
    if (!btn) return;
    const modalId = btn.getAttribute('data-close-modal');
    const modalEl = document.getElementById(modalId);
    if (!modalEl) return;
    if (modalEl.getAttribute('data-locked') === 'true') return;
    closeModal(modalEl);
  });

  // Close exam menu when clicking outside
  document.addEventListener('click', (e) => {
    const clickedInside = e.target.closest('#examMenu') || e.target.closest('#examMenuBtn');
    if (clickedInside) return;
    closeExamMenu(els);
  });

  // Click outside to close
  window.addEventListener('pointerdown', (event) => {
    const isBackdrop = Boolean(event.target?.classList?.contains?.('modal'));
    const canBackdropClose = event.target?.getAttribute?.('data-backdrop-close') === 'true';
    pointerDownOnBackdrop = isBackdrop && canBackdropClose;
  });

  window.addEventListener('click', (event) => {
    if (!event.target?.classList?.contains?.('modal')) return;
    if (!pointerDownOnBackdrop) return;
    if (event.target.getAttribute?.('data-backdrop-close') !== 'true') return;
    if (event.target.getAttribute?.('data-locked') === 'true') return;
    const selection = window.getSelection?.()?.toString?.() || '';
    if (selection) return;
    closeModal(event.target);
  });
}

function wireProfileHandlers({ els, state, getExamById }) {
  if (!els.userModal || !els.userNameInput || !els.userNameSaveBtn) return;

  const afterProfileSaved = () => {
    const { onSaved, returnToDashboard } = userModalRequest;
    userModalRequest = { onSaved: null, returnToDashboard: true };
    els.userModal.setAttribute('data-locked', 'false');
    closeModal(els.userModal);
    if (state.examId === '__beginner__') {
      refreshDailyHub();
    } else {
      renderXpDashboard({ els, exam: getExamById(state.examId), state });
    }
    if (returnToDashboard) smoothReturnToDashboard({ els });
    if (typeof onSaved === 'function') onSaved();
  };

  const saveFromModal = () => {
    const name = String(els.userNameInput.value || '').trim();
    if (!name) {
      showInlineMessage(els.userMessage, t('userModal.validationEmpty'), 'text-red-600');
      return;
    }
    if (name.length > 30) {
      showInlineMessage(els.userMessage, t('userModal.validationLength'), 'text-red-600');
      return;
    }

    setUserName(name);
    els.userMessage?.classList?.add('hidden');
    afterProfileSaved();
  };

  els.editUserNameBtn?.addEventListener('click', () => {
    openUserModal({ els, locked: false });
  });

  els.userNameSaveBtn.addEventListener('click', () => saveFromModal());

  els.userNameInput.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key !== 'Enter') return;
    e.preventDefault();
    saveFromModal();
  });

  els.tweetBtn?.addEventListener('click', () => {
    // 画像カードつきのシェアダイアログを開く。Canvas が使えない環境だけ、下のテキスト投稿に切り替える。
    if (openShareDialog({ type: 'today', source: 'dashboard' })) return;
    const exam = getExamById(state.examId);
    const summary = getXpSummary();
    const name = getUserName() || t('daily.guestName');
    trackEvent('share_click', { method: 'x', exam_id: state.examId });
    const text = buildTweetText({
      userName: name,
      examCode: exam.code,
      totalXp: summary.totalXp,
      weekXp: summary.weekXp,
      title: summary.title,
    });

    // SNS投稿はシンプルに「サイトURLのみ」を埋め込む（画像カード等は狙わない）
    const siteUrl = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study/';
    const intentUrl = buildTweetIntentUrl({ text, url: siteUrl });
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
  });
}

/** Tell the learner once per visit that the browser is not keeping the record (storage full or blocked). */
function wireStorageErrorNotice() {
  window.addEventListener('asn:storage-error', () => {
    const notice = document.createElement('div');
    notice.id = 'storageErrorNotice';
    notice.setAttribute('role', 'alert');
    notice.className = 'fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm z-[1100] flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-lg';
    notice.innerHTML = `<p class="flex-1">${escapeHtml(t('storage.saveFailed'))}</p>
      <button type="button" class="text-red-700 hover:text-red-900" aria-label="${escapeHtml(t('common.close'))}"><i class="fas fa-times"></i></button>`;
    notice.querySelector('button').addEventListener('click', () => notice.remove());
    document.body.appendChild(notice);
  }, { once: true });
}

function wireToastHandlers({ els }) {
  els.milestoneToastCloseBtn?.addEventListener('click', () => hideMilestoneToast({ els }));
  els.streakMilestoneToastCloseBtn?.addEventListener('click', () => hideStreakMilestoneToast({ els }));

  // Feedback nudge (issue #100): opening the modal counts as "acted on"; the
  // close/"Not now" buttons count as "dismissed". Either outcome persists so
  // the gentle prompt is never shown again.
  els.feedbackNudgeOpenBtn?.addEventListener('click', () => {
    markFeedbackNudge('opened');
    hideFeedbackNudge({ els });
    openFeedbackModal(els);
  });
  els.feedbackNudgeDismissBtn?.addEventListener('click', () => {
    markFeedbackNudge('dismissed');
    hideFeedbackNudge({ els });
  });
  els.feedbackNudgeCloseBtn?.addEventListener('click', () => {
    markFeedbackNudge('dismissed');
    hideFeedbackNudge({ els });
  });
}

// Persist the feedback-nudge outcome so it is not shown again. Best-effort:
// a storage write failure must never break the UI.
function markFeedbackNudge(state) {
  try {
    localStorage.setItem(FEEDBACK_NUDGE_KEY, String(state || 'dismissed'));
  } catch {
    // ignore storage write failures
  }
}

// Show the gentle feedback nudge once, only after real engagement and only if
// the user has neither dismissed nor acted on it before. Never auto-opens the
// modal; the feedback button/modal remain available independently.
//
// The decision itself belongs to the feedback-pulse coordinator
// (shouldAskNow() in js/pulse.js), which applies the same rules to every
// unsolicited prompt: enough answered questions, once ever for this nudge,
// never during a quiz or in the first minutes of a visit, and at most one
// prompt of any kind per day. It reveals #feedbackNudge when the time is right.
function maybeShowFeedbackNudge({ els }) {
  if (!els.feedbackNudge) return;
  pulseMaybeAsk();
}

function hideFeedbackNudge({ els }) {
  els.feedbackNudge?.classList?.add('hidden');
}

// What to do once the name in the user modal is saved. Reset on every open, so an action
// requested by one open (e.g. "join the leaderboard") never runs after an unrelated later save.
let userModalRequest = { onSaved: null, returnToDashboard: true };

/**
 * A display name is optional (guests are shown as t('daily.guestName')). Joining the public
 * leaderboard is the one moment that needs one: when a guest turns the opt-in on, hold the
 * change, ask for a name, and continue the opt-in only after the name is saved. Closing the
 * modal without saving leaves the toggle off. Must be wired before initLeaderboardUi() so
 * this listener runs first.
 */
function wireLeaderboardNameGate(els) {
  for (const id of ['leaderboardOptInToggle', 'leaderboardModalOptInToggle']) {
    const toggle = document.getElementById(id);
    if (!toggle) continue;
    toggle.addEventListener('change', (event) => {
      if (!toggle.checked || getUserName()) return;
      event.stopImmediatePropagation();
      toggle.checked = false;
      openUserModal({
        els,
        locked: false,
        returnToDashboard: false,
        message: t('daily.nameRequired.leaderboard'),
        onSaved: () => {
          toggle.checked = true;
          toggle.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
    });
  }
}

function openUserModal({ els, locked, message = '', onSaved = null, returnToDashboard = true }) {
  if (!els.userModal) return;
  userModalRequest = { onSaved, returnToDashboard };

  const current = getUserName();
  if (els.userNameInput) {
    els.userNameInput.value = current || '';
    setTimeout(() => els.userNameInput.focus(), 0);
  }
  if (message) {
    showInlineMessage(els.userMessage, message, 'text-gray-700');
  } else {
    els.userMessage?.classList?.add('hidden');
  }
  els.userModal.setAttribute('data-locked', locked ? 'true' : 'false');
  if (els.userModalCloseBtn) {
    els.userModalCloseBtn.classList.toggle('hidden', Boolean(locked));
  }
  openModal(els.userModal);
}

function showInlineMessage(messageEl, text, colorClass) {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.className = `text-sm mb-4 ${colorClass}`;
  messageEl.classList.remove('hidden');
}

function buildTweetText({ userName, examCode, totalXp, weekXp, title }) {
  const name = String(userName || t('daily.guestName'));
  const code = String(examCode || '');
  const total = Number(totalXp || 0);
  const week = Number(weekXp || 0);
  const tpl = t('tweet.template', { name, code, title: String(title || ''), total, week });
  return [tpl, t('tweet.cta') + ' ' + t('tweet.hashtag')].filter(Boolean).join('\n');
}

// Build enriched tweet text for a strong practice-exam result (issue #33 viral boost).
// NOTE: leaderboard triggers (#32), server-generated custom OGP images and
// user-uploadable avatars/character icons are intentionally NOT handled here —
// they require a backend/DB and are 要人間対応 (out of scope for this static client).
function buildTweetScoreText({ userName, examCode, accuracy, correct, total }) {
  const name = String(userName || t('daily.guestName'));
  const code = String(examCode || '');
  const pct = Math.round(Number(accuracy || 0) * 100);
  const tpl = t('tweet.scoreTemplate', {
    name,
    code,
    accuracy: pct,
    correct: Number(correct || 0),
    total: Number(total || 0),
  });
  return [tpl, t('tweet.cta') + ' ' + t('tweet.hashtag')].filter(Boolean).join('\n');
}

function buildTweetIntentUrl({ text, url }) {
  // X current endpoint (twitter.com still works, but this reduces redirects)
  const base = 'https://x.com/intent/post';
  const params = new URLSearchParams();
  params.set('text', String(text || '').slice(0, 800));
  if (url) params.set('url', String(url));
  return `${base}?${params.toString()}`;
}

function showMilestoneToast({ els, unlocked }) {
  if (!els.milestoneToast || !els.milestoneToastText) return;
  const latest = unlocked?.[unlocked.length - 1];
  if (!latest) return;
  const localTitle = t(`milestones.${latest.id}`) !== `milestones.${latest.id}` ? t(`milestones.${latest.id}`) : latest.title;
  els.milestoneToastText.textContent = t('milestones.toastText', { title: localTitle, xp: latest.xp });
  els.milestoneToast.classList.remove('hidden');
  notifyShareMoment('title', { unlocked });

  // Launch confetti celebration!
  launchConfetti(els.confettiCanvas);

  window.clearTimeout?.(els.__milestoneToastTimer);
  els.__milestoneToastTimer = window.setTimeout(() => {
    hideMilestoneToast({ els });
  }, 4500);
}

function hideMilestoneToast({ els }) {
  els.milestoneToast?.classList?.add('hidden');
}

function computeNextAction({ exam, analytics, streakInfo }) {
  if (!analytics || analytics.total === 0) {
    if (getLocale() === 'ja') return `${exam.code} の学習を始めましょう`;
    return `Let's start studying for ${exam.code}`;
  }

  // Find weakest domain
  const domains = exam.domains || [];
  let weakestDomain = null;
  let weakestAccuracy = 1;
  for (const d of domains) {
    const domainStats = analytics.byDomain[d.id];
    if (domainStats && domainStats.total >= 3 && domainStats.accuracy < weakestAccuracy) {
      weakestAccuracy = domainStats.accuracy;
      weakestDomain = d;
    }
  }

  // Check recent trend (last 10)
  const recent10 = analytics.recentTrend.slice(-10);
  const recentCorrect = recent10.filter(Boolean).length;
  const recentAccuracy = recent10.length > 0 ? recentCorrect / recent10.length : 0;

  if (recentAccuracy >= 0.8 && analytics.accuracy >= 0.7) {
    if (getLocale() === 'ja') return '好調です！新しいドメインに挑戦しましょう';
    return 'You\'re on a roll! Try a new domain';
  }

  if (weakestDomain && weakestAccuracy < 0.5) {
    const name = localizedTitle(weakestDomain) || weakestDomain.shortName || `Domain ${weakestDomain.id}`;
    if (getLocale() === 'ja') return `苦手な「${name}」を重点復習しましょう`;
    return `Focus on your weak area: "${name}"`;
  }

  if (!streakInfo.hadActivityToday) {
    if (getLocale() === 'ja') return '今日の学習をスタートしましょう！';
    return 'Start today\'s study session!';
  }

  if (analytics.total < 20) {
    if (getLocale() === 'ja') return 'まずは20問を目標に挑戦しましょう';
    return 'Aim for 20 questions to build a foundation';
  }

  if (weakestDomain) {
    const name = localizedTitle(weakestDomain) || weakestDomain.shortName || `Domain ${weakestDomain.id}`;
    if (getLocale() === 'ja') return `「${name}」の理解を深めましょう`;
    return `Deepen your understanding of "${name}"`;
  }

  if (getLocale() === 'ja') return '全ドメイン横断でチャレンジしましょう';
  return 'Challenge yourself across all domains';
}

function renderLearningStatus({ els, exam, state }) {
  if (!els.learningStatusPanel || !exam) return;

  const analytics = getQuizAnalytics(exam.id);
  const streakInfo = getStreakInfo();

  // Update exam badge
  if (els.statusExamBadge) {
    els.statusExamBadge.textContent = exam.code;
  }

  // Questions answered vs a target per exam; the home view shows the same number (js/home.js)
  const progressPct = examProgressPercent(analytics.total);
  if (els.statusProgress) {
    els.statusProgress.textContent = `${progressPct}%`;
  }
  if (els.statusProgressBar) {
    els.statusProgressBar.style.width = `${progressPct}%`;
  }

  // Accuracy
  if (els.statusAccuracy) {
    if (analytics.total > 0) {
      els.statusAccuracy.textContent = `${Math.round(analytics.accuracy * 100)}%`;
    } else {
      els.statusAccuracy.textContent = '-%';
    }
  }

  // Next action recommendation
  const nextAction = computeNextAction({ exam, analytics, streakInfo });
  if (els.nextActionText) {
    els.nextActionText.textContent = nextAction;
  }

  // Main CTA label: start vs resume today's study (issue #40)
  if (els.mainStudyCtaLabel) {
    els.mainStudyCtaLabel.textContent = streakInfo.hadActivityToday
      ? t('dashboard.mainCta.resume')
      : t('dashboard.mainCta.start');
  }
}

// ─── Local Missions UI (issue #193) ─────────────────────────

const MISSION_PERIOD_ORDER = ['daily', 'weekly', 'monthly'];

/**
 * Build the localized label for a mission from i18n, with a metric/target based
 * fallback so a missing key never renders an empty row.
 */
function missionLabel(mission) {
  const key = `missions.items.${mission.id}`;
  const localized = t(key);
  if (localized && localized !== key) return localized;
  // Fallback: "<metric> x<target>"
  const metricLabel = t(`missions.metric.${mission.metric}`);
  const metric = metricLabel && !metricLabel.startsWith('missions.') ? metricLabel : mission.metric;
  return `${metric} × ${mission.target}`;
}

/**
 * Render the daily/weekly/monthly missions panel on the (cert-independent)
 * dashboard. Pure read: pulls the current mission state from storage and paints
 * progress + reward. Completion/XP is handled elsewhere via recordMissionEvent.
 */
function renderMissionsPanel(els) {
  const container = els.missionsList;
  if (!container) return;

  const { missions } = getMissionsSummary();
  const byPeriod = new Map(MISSION_PERIOD_ORDER.map((p) => [p, []]));
  for (const m of missions) {
    if (byPeriod.has(m.period)) byPeriod.get(m.period).push(m);
  }

  const sections = [];
  for (const period of MISSION_PERIOD_ORDER) {
    const list = byPeriod.get(period) || [];
    if (!list.length) continue;

    const heading = t(`missions.period.${period}`);
    const rows = list.map((m) => {
      const pct = Math.round(Math.max(0, Math.min(1, m.progress01)) * 100);
      const doneClass = m.completed ? ' text-emerald-600' : ' text-gray-500';
      const check = m.completed ? '<i class="fas fa-check-circle text-emerald-500 mr-1"></i>' : '';
      const rewardLabel = t('missions.reward', { xp: m.xpReward });
      return `
        <div class="mission-row">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-medium text-gray-700 truncate">${check}${escapeHtml(missionLabel(m))}</span>
            <span class="whitespace-nowrap font-bold${doneClass}">${escapeHtml(rewardLabel)}</span>
          </div>
          <div class="mt-1 flex items-center gap-2">
            <div class="flex-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
              <div class="h-1.5 rounded-full bg-indigo-500" style="width: ${pct}%"></div>
            </div>
            <span class="text-[10px] font-mono text-gray-500 whitespace-nowrap">${Math.min(m.progress, m.target)}/${m.target}</span>
          </div>
        </div>`;
    }).join('');

    sections.push(`
      <div class="mission-section">
        <div class="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">${escapeHtml(heading)}</div>
        <div class="space-y-2">${rows}</div>
      </div>`);
  }

  container.innerHTML = sections.join('');
}

/**
 * React to newly-completed missions returned by recordMissionEvent: surface any
 * milestone unlocked by the reward XP, and repaint the missions panel.
 */
function handleMissionCompletions({ els, missionRes }) {
  if (!missionRes) return;
  if (Array.isArray(missionRes.unlocked) && missionRes.unlocked.length) {
    showMilestoneToast({ els, unlocked: missionRes.unlocked });
  }
  if (Array.isArray(missionRes.completed) && missionRes.completed.length) {
    const first = missionRes.completed[0];
    showMissionToast({ els, mission: first, xpAwarded: missionRes.xpAwarded });
    // 今日のクイズ目標（デイリーミッション）を達成したら、「今日の積み上げ」のシェアを提案する候補にする。
    if (missionRes.completed.some((m) => m?.period === 'daily' && m?.metric === 'quiz')) notifyShareMoment('today');
  }
  renderMissionsPanel(els);
}

/**
 * Lightweight toast announcing a completed mission and its XP reward. Reuses the
 * milestone toast element if a dedicated mission toast is not present in the DOM.
 */
function showMissionToast({ els, mission, xpAwarded }) {
  const toast = els.missionToast;
  const text = els.missionToastText;
  if (!toast || !text || !mission) return;
  text.textContent = t('missions.toast', {
    mission: missionLabel(mission),
    xp: Number(xpAwarded || mission.xpReward || 0),
  });
  toast.classList.remove('hidden');
  window.clearTimeout?.(els.__missionToastTimer);
  els.__missionToastTimer = window.setTimeout(() => {
    toast.classList.add('hidden');
  }, 4000);
}

/** 内蔵バンクの模擬試験ボタンに、選択中の試験で実際に出る問題数と時間を表示する。 */
function renderOfflineExamEntry({ els, exam }) {
  if (!exam?.id) return;
  const plan = getOfflineExamPlan(exam.id);
  if (els.offlineExamLabel) {
    els.offlineExamLabel.textContent = t(plan.isFullLength ? 'dashboard.quizCarousel.offlineExamBtn' : 'dashboard.quizCarousel.offlineExamBtnMini');
  }
  if (els.offlineExamHint) {
    els.offlineExamHint.textContent = t(
      plan.isFullLength ? 'dashboard.quizCarousel.offlineExamHintFull' : 'dashboard.quizCarousel.offlineExamHintMini',
      { count: plan.questionCount, minutes: plan.timeLimitMin },
    );
  }
}

function renderXpDashboard({ els, exam, state }) {
  renderOfflineExamEntry({ els, exam });
  if (!els.xpDashboard) return;
  // The beginner's guide has no dashboard of its own, but quizzes, lessons and the dojo
  // can be started there: the daily hub at the top still has to follow. On the home view the
  // dashboard is not on screen (no study reminder either); opening an exam renders it.
  if (!exam || state?.view === 'home') {
    refreshDailyHub();
    return;
  }

  const name = getUserName();
  const summary = getXpSummary();

  if (els.xpUserLine) {
    els.xpUserLine.textContent = buildDashboardHeadline({ userName: name });
  }

  if (els.xpTotal) els.xpTotal.textContent = String(summary.totalXp);
  if (els.xpRecentActions) {
    els.xpRecentActions.innerHTML = renderRecentXpActionsHtml(summary.recentActions);
  }
  if (els.xpWeek) {
    const week = Number(summary.weekXp || 0);
    els.xpWeek.textContent = `+${week}`;
  }
  if (els.xpTitleBadge) els.xpTitleBadge.textContent = summary.title || '-';
  if (els.xpNextTitle) els.xpNextTitle.textContent = summary.nextTitle ? String(summary.nextTitle) : '-';
  if (els.xpRemaining) els.xpRemaining.textContent = summary.nextTitle ? `${summary.remainingXp} XP` : '-';
  const xpPct = Math.max(0, Math.min(1, Number(summary.progress01 || 0))) * 100;
  if (els.xpProgressBar) {
    els.xpProgressBar.style.width = `${xpPct.toFixed(1)}%`;
    const track = els.xpProgressBar.parentElement;
    if (track && track.getAttribute('role') === 'progressbar') {
      track.setAttribute('aria-valuenow', String(Math.round(xpPct)));
    }
  }
  // RPG walker tracks the same clamped progress position along the bar
  if (els.xpWalker) {
    els.xpWalker.style.left = `${xpPct.toFixed(1)}%`;
  }

  // Streak display
  renderStreakDisplay(els);

  // Local missions panel (issue #193)
  renderMissionsPanel(els);

  // Planned exam date countdown (issue #200)
  renderExamDateWidget({ els, exam });

  // Opt-in local study reminder: only act when the user has enabled it.
  // No permission is requested here unless the user opted in (see wireStudyReminder).
  maybeFireStudyReminder(els);

  // Initialize carousel (only once)
  initDashboardCarousel(els);

  // Update skill radar chart
  renderSkillRadarChart({ els, exam, state });

  // Render daily highlight (narrative)
  renderDailyHighlight({ els, exam, state });

  // Keep the daily hub (js/dailyHub.js) in step with XP / streak / name changes.
  refreshDailyHub();
}

let carouselInitialized = false;

function initDashboardCarousel(els) {
  if (carouselInitialized) return;
  const track = els.carouselTrack;
  const dotsContainer = els.carouselDots;
  const prevBtn = els.carouselPrev;
  const nextBtn = els.carouselNext;
  if (!track || !dotsContainer) return;

  const slides = track.querySelectorAll('.dashboard-carousel-slide');
  if (slides.length === 0) return;

  carouselInitialized = true;
  let currentIndex = 0;

  // Determine visible slides based on viewport
  function getVisibleCount() {
    const w = window.innerWidth;
    if (w >= 768) return 2;
    return 1;
  }

  function getMaxIndex() {
    return Math.max(0, slides.length - getVisibleCount());
  }

  function update() {
    const visibleCount = getVisibleCount();
    const pct = (100 / visibleCount) * currentIndex;
    track.style.transform = `translateX(-${pct}%)`;

    // Slides outside the viewport stay in the DOM; keep Tab out of them.
    slides.forEach((slide, i) => { slide.inert = i < currentIndex || i >= currentIndex + visibleCount; });

    // Update dots in place: rebuilding them would drop keyboard focus on every move.
    const maxIdx = getMaxIndex();
    while (dotsContainer.children.length > maxIdx + 1) dotsContainer.lastElementChild.remove();
    while (dotsContainer.children.length <= maxIdx) {
      const index = dotsContainer.children.length;
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.addEventListener('click', () => { currentIndex = index; update(); });
      dotsContainer.appendChild(dot);
    }
    [...dotsContainer.children].forEach((dot, i) => {
      dot.className = 'dashboard-carousel-dot' + (i === currentIndex ? ' active' : '');
      dot.setAttribute('aria-label', t('dashboard.carousel.goTo', { number: i + 1, total: maxIdx + 1 }));
      if (i === currentIndex) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });

    // Show/hide nav buttons
    if (prevBtn) prevBtn.style.display = currentIndex <= 0 ? 'none' : '';
    if (nextBtn) nextBtn.style.display = currentIndex >= maxIdx ? 'none' : '';
  }

  prevBtn?.addEventListener('click', () => { if (currentIndex > 0) { currentIndex--; update(); } });
  nextBtn?.addEventListener('click', () => { if (currentIndex < getMaxIndex()) { currentIndex++; update(); } });

  // Auto-slide every 5 seconds, but hold the first slide (the quiz launcher)
  // noticeably longer right after the page opens so it can actually be read (#168).
  const AUTO_SLIDE_MS = 5000;
  const FIRST_SLIDE_MS = 12000;

  let autoSlideTimer = null;
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    autoSlideTimer = setTimeout(() => {
      advance();
      autoSlideTimer = setInterval(advance, AUTO_SLIDE_MS);
    }, FIRST_SLIDE_MS);
  }

  function advance() {
    currentIndex = currentIndex < getMaxIndex() ? currentIndex + 1 : 0;
    update();
  }
  function stopAutoSlide() {
    // Timeout and interval ids share one namespace, so clearing both is safe and
    // covers the initial "hold the first slide" timer as well as the loop.
    clearTimeout(autoSlideTimer);
    clearInterval(autoSlideTimer);
  }
  // Moving content needs a way to stop it (WCAG 2.2.2), and a slide must not leave
  // while it is being used: touching, pointing at or focusing the carousel ends the
  // rotation for this visit.
  const carousel = track.parentElement;
  for (const type of ['pointerdown', 'pointerenter', 'focusin']) {
    carousel?.addEventListener(type, stopAutoSlide, { once: true });
  }

  // Re-calculate on resize
  window.addEventListener('resize', () => {
    if (currentIndex > getMaxIndex()) currentIndex = getMaxIndex();
    update();
  });

  onLocaleChange(() => update()); // the dots are named in the display language
  update();
}

// Streak milestones (in days) that trigger an intrinsic-motivation celebration.
const STREAK_MILESTONES = [7, 14, 30, 60, 100];

function highestReachedStreakMilestone(current) {
  let reached = 0;
  for (const m of STREAK_MILESTONES) {
    if (current >= m) reached = m;
  }
  return reached;
}

function renderStreakDisplay(els) {
  const streak = getStreakInfo();
  if (els.streakCount) {
    els.streakCount.textContent = String(streak.current);
  }
  if (els.streakMessage) {
    if (streak.hadActivityToday) {
      els.streakMessage.textContent = streak.current >= 7
        ? t('dashboard.streak.weekAchieved')
        : streak.current >= 3
          ? t('dashboard.streak.ongoing', { count: streak.current })
          : t('dashboard.streak.todayActive');
    } else {
      els.streakMessage.textContent = streak.current > 0
        ? t('dashboard.streak.atRisk')
        : t('dashboard.streak.startNew');
    }
  }

  // Intrinsic-motivation celebration: when the user crosses a new streak
  // milestone (7/14/30/...), celebrate once with a toast + confetti.
  maybeCelebrateStreakMilestone(els, streak);
  if (els.streakWeekDots) {
    const days = [t('days.mon'), t('days.tue'), t('days.wed'), t('days.thu'), t('days.fri'), t('days.sat'), t('days.sun')];
    const today = new Date().getDay(); // 0=Sun
    const dayLabels = [];
    for (let i = 6; i >= 0; i--) {
      const d = (today - i + 7) % 7;
      dayLabels.push(days[d === 0 ? 6 : d - 1]);
    }
    // Get activity from getXpSummary's weekXp or reconstruct
    // Simple approach: use the streak info + hadActivityToday
    const xpSummary = getXpSummary();
    const state = typeof window !== 'undefined' && window.__studyState ? window.__studyState : null;

    els.streakWeekDots.innerHTML = dayLabels.map((label, i) => {
      // For now, show today as active if hadActivityToday, and fill based on streak
      const daysAgo = 6 - i;
      // streak.week (oldest → today) is the real per-day record; rest-ticket days are not "studied".
      const dayInfo = Array.isArray(streak.week) ? streak.week[i] : null;
      const isActive = dayInfo
        ? dayInfo.status === 'done'
        : streak.hadActivityToday
          ? daysAgo < streak.current || (daysAgo === 0)
          : daysAgo > 0 && daysAgo <= streak.current;
      return `
        <div class="flex flex-col items-center gap-0.5">
          <div class="w-5 h-5 rounded-full ${isActive ? 'bg-orange-400' : 'bg-gray-200'} flex items-center justify-center">
            ${isActive ? '<span class="text-white text-[9px]">✓</span>' : ''}
          </div>
          <span class="text-[9px] text-gray-400">${label}</span>
        </div>
      `.trim();
    }).join('');
  }
}

// Celebrate crossing a new streak milestone once (intrinsic motivation).
// Reuses the milestone toast + confetti pattern already used for XP milestones.
function maybeCelebrateStreakMilestone(els, streak) {
  if (!streak || !streak.hadActivityToday) return;
  const reached = highestReachedStreakMilestone(streak.current);
  if (reached <= 0) return;

  const alreadyCelebrated = getCelebratedStreakMilestone();
  if (reached <= alreadyCelebrated) return;

  setCelebratedStreakMilestone(reached);

  showStreakMilestoneToast({ els, days: reached });
}

// Streak-milestone toast uses its OWN element + timer (distinct from the XP
// milestone toast) so a single quiz answer that crosses both an XP title and a
// streak milestone shows both celebrations instead of one clobbering the other.
function showStreakMilestoneToast({ els, days }) {
  if (!els.streakMilestoneToast || !els.streakMilestoneToastText) return;
  els.streakMilestoneToastText.textContent = t('dashboard.streak.milestoneToast', { days });
  els.streakMilestoneToast.classList.remove('hidden');
  notifyShareMoment('streak', { days });
  launchConfetti(els.confettiCanvas);
  window.clearTimeout?.(els.__streakMilestoneToastTimer);
  els.__streakMilestoneToastTimer = window.setTimeout(() => {
    hideStreakMilestoneToast({ els });
  }, 4500);
}

function hideStreakMilestoneToast({ els }) {
  els.streakMilestoneToast?.classList?.add('hidden');
}

// ─── Planned Exam Date Countdown (issue #200) ───────────────
//
// 受験予定日を登録し、日が近づくにつれてダッシュボードのメッセージが変わる。合格を
// マークするとお祝い（トースト + 紙吹雪）を一度だけ表示する。端末内（localStorage）で
// 完結する単一ユーザー向け機能で、バックエンドや OS プッシュ通知は使わない。

// カウントダウン中の試験を覚えておき、renderExamDateWidget を引数なしで再実行できるようにする。
let currentExamForDate = null;

function renderExamDateWidget({ els, exam }) {
  if (!els.examDateInput) return;
  currentExamForDate = exam || null;

  const examId = exam?.id || '';
  const entry = examId ? getExamDateEntry(examId) : null;

  if (els.examDatePanelTitle && exam?.code) {
    els.examDatePanelTitle.textContent = t('examDate.title', { exam: exam.code });
  }

  // Reflect stored date in the input.
  els.examDateInput.value = entry?.date || '';

  const hasDate = Boolean(entry?.date);
  if (els.examDateClearBtn) els.examDateClearBtn.classList.toggle('hidden', !hasDate);

  // Countdown + stage message.
  if (entry?.passed) {
    if (els.examDateCountdown) els.examDateCountdown.textContent = '🎉';
    if (els.examDateMessage) els.examDateMessage.textContent = t('examDate.passedStatus');
  } else if (hasDate) {
    const { daysUntil, stage } = describeExamSchedule(entry.date, new Date());
    if (els.examDateCountdown) {
      if (stage === 'today') {
        els.examDateCountdown.textContent = t('examDate.todayShort');
      } else if (stage === 'past') {
        els.examDateCountdown.textContent = t('examDate.pastShort');
      } else {
        els.examDateCountdown.textContent = t('examDate.daysShort', { days: daysUntil });
      }
    }
    const key = messageKeyForStage(stage);
    if (els.examDateMessage) {
      els.examDateMessage.textContent = key ? t(key, { days: daysUntil }) : '';
    }
  } else {
    if (els.examDateCountdown) els.examDateCountdown.textContent = '—';
    if (els.examDateMessage) els.examDateMessage.textContent = t('examDate.empty');
  }

  // "Mark as passed" button only makes sense once a date exists and not already passed.
  if (els.examDatePassedBtn) {
    els.examDatePassedBtn.classList.toggle('hidden', !hasDate || entry?.passed === true);
  }

  // Fire the celebration once when passed && not yet celebrated.
  if (entry && shouldCelebratePass({ passed: entry.passed, alreadyCelebrated: entry.celebrated })) {
    markExamCelebrated(examId);
    showExamPassToast({ els, exam });
  }
}

function showExamPassToast({ els, exam }) {
  if (!els.examPassToast || !els.examPassToastText) return;
  els.examPassToastText.textContent = t('examDate.passToast', { exam: exam?.code || '' });
  els.examPassToast.classList.remove('hidden');
  notifyShareMoment('passed', { exam });
  launchConfetti(els.confettiCanvas);
  window.clearTimeout?.(els.__examPassToastTimer);
  els.__examPassToastTimer = window.setTimeout(() => {
    hideExamPassToast({ els });
  }, 5000);
}

function hideExamPassToast({ els }) {
  els.examPassToast?.classList?.add('hidden');
}

// Wire the register / clear / mark-passed controls for the exam-date widget.
function wireExamDateControls(els) {
  els.examDateSaveBtn?.addEventListener('click', () => {
    const examId = currentExamForDate?.id || '';
    const value = String(els.examDateInput?.value || '').trim();
    if (!examId || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setExamDate(examId, value);
    renderExamDateWidget({ els, exam: currentExamForDate });
  });

  els.examDateClearBtn?.addEventListener('click', () => {
    const examId = currentExamForDate?.id || '';
    if (!examId) return;
    clearExamDate(examId);
    renderExamDateWidget({ els, exam: currentExamForDate });
  });

  els.examDatePassedBtn?.addEventListener('click', () => {
    const examId = currentExamForDate?.id || '';
    if (!examId) return;
    markExamPassed(examId);
    renderExamDateWidget({ els, exam: currentExamForDate });
  });

  els.examPassToastCloseBtn?.addEventListener('click', () => hideExamPassToast({ els }));
}

// ─── Study Reminder (opt-in local notification) ─────────────

// Show the in-app streak nudge banner (client-side only, no network).
function showStreakNudge(els, message) {
  if (!els.streakNudge) return;
  if (els.streakNudgeText) els.streakNudgeText.textContent = message;
  els.streakNudge.classList.remove('hidden');
}

function hideStreakNudge(els) {
  els.streakNudge?.classList?.add('hidden');
}

// Fire a local (client-side) study reminder when the streak is at risk and the
// user has opted in. Feature-detects the Notification API and degrades to an
// in-app nudge; never throws when Notification is unavailable or denied.
function maybeFireStudyReminder(els) {
  if (!getStudyReminderEnabled()) return;

  const streak = getStreakInfo();
  // "At risk" = the user has an active streak but has not studied today yet.
  if (streak.hadActivityToday || streak.current <= 0) return;

  const title = t('dashboard.streak.reminderTitle');
  const body = t('dashboard.streak.reminderBody', { count: streak.current });

  // In-app nudge always shows as graceful degradation.
  showStreakNudge(els, body);

  // Local OS notification (best effort, feature-detected).
  // Raster PNG: some platforms ignore SVG notification icons.
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted' && claimStudyReminderToday()) {
      new Notification(title, { body, icon: 'assets/icon-192.png' });
    }
  } catch { /* ignore: notifications are optional */ }
}

// Wire the opt-in study reminder toggle in the settings modal.
function wireStudyReminder(els) {
  const toggle = els.studyReminderToggle;
  const statusEl = els.studyReminderStatus;
  const supported = typeof window !== 'undefined' && 'Notification' in window;

  const reflect = () => {
    const enabled = getStudyReminderEnabled();
    if (toggle) toggle.checked = enabled;
    if (!statusEl) return;
    if (!supported) {
      statusEl.textContent = t('dashboard.streak.reminderUnsupported');
      return;
    }
    if (!enabled) {
      statusEl.textContent = t('dashboard.streak.reminderOff');
      return;
    }
    // Enabled: reflect the underlying permission state.
    const perm = (typeof Notification !== 'undefined' && Notification.permission) || 'default';
    if (perm === 'denied') {
      statusEl.textContent = t('dashboard.streak.reminderDenied');
    } else if (perm === 'granted') {
      statusEl.textContent = t('dashboard.streak.reminderOn');
    } else {
      statusEl.textContent = t('dashboard.streak.reminderInApp');
    }
  };

  if (toggle && !supported) {
    toggle.disabled = true;
  }

  reflect();

  els.streakNudgeCloseBtn?.addEventListener('click', () => hideStreakNudge(els));

  toggle?.addEventListener('change', () => {
    const wantOn = Boolean(toggle.checked);
    setStudyReminderEnabled(wantOn);

    // Request OS notification permission on opt-in (feature-detected, guarded).
    if (wantOn && supported) {
      try {
        if (Notification.permission === 'default') {
          Notification.requestPermission().then(() => reflect()).catch(() => reflect());
        }
      } catch { /* ignore */ }
    }
    reflect();
  });
}

// ─── Daily Highlight (物語化) ────────────────────────────────

function generateDailyHighlight({ exam, analytics, streakInfo, xpSummary }) {
  const highlights = [];
  const isJa = getLocale() === 'ja';

  // Check streak milestones
  if (streakInfo.current >= 7) {
    highlights.push({ emoji: '🔥', text: isJa
      ? `${streakInfo.current}日連続学習中！素晴らしい継続力です。この習慣があなたの合格を支えています。`
      : `${streakInfo.current}-day study streak! Your consistency is paving the way to success.` });
  } else if (streakInfo.current >= 3) {
    highlights.push({ emoji: '💪', text: isJa
      ? `${streakInfo.current}日連続で学習を続けています。着実に力がついてきています！`
      : `${streakInfo.current} days in a row! You're steadily building your skills.` });
  }

  // Check if there are good domains
  if (analytics && analytics.total > 0) {
    const domains = exam?.domains || [];
    let bestDomain = null;
    let bestAcc = 0;
    let worstDomain = null;
    let worstAcc = 1;

    for (const d of domains) {
      const stats = analytics.byDomain[d.id];
      if (!stats || stats.total < 3) continue;
      if (stats.accuracy > bestAcc) { bestAcc = stats.accuracy; bestDomain = d; }
      if (stats.accuracy < worstAcc) { worstAcc = stats.accuracy; worstDomain = d; }
    }

    if (bestDomain && bestAcc >= 0.8) {
      const name = localizedTitle(bestDomain) || bestDomain.shortName || '';
      if (isJa) {
        highlights.push({ emoji: '🌟', text: `「${name}」の正答率は${Math.round(bestAcc * 100)}%！しっかり理解できていますね。` });
      } else {
        highlights.push({ emoji: '🌟', text: `${Math.round(bestAcc * 100)}% accuracy in "${name}" — great understanding!` });
      }
    }

    if (worstDomain && worstAcc < 0.5 && bestDomain) {
      const name = localizedTitle(worstDomain) || worstDomain.shortName || '';
      if (isJa) {
        highlights.push({ emoji: '📈', text: `「${name}」を重点復習すれば、合格がぐっと近づきます。あと少しです！` });
      } else {
        highlights.push({ emoji: '📈', text: `Focus on "${name}" to improve your pass chances. Almost there!` });
      }
    }

    // Overall progress
    const accuracy = analytics.accuracy;
    if (accuracy >= 0.8) {
      highlights.push({ emoji: '🏆', text: isJa
        ? `全体正答率${Math.round(accuracy * 100)}%！合格圏内の実力です。自信を持ってください！`
        : `${Math.round(accuracy * 100)}% overall accuracy! You're in the passing zone. Be confident!` });
    } else if (accuracy >= 0.6) {
      highlights.push({ emoji: '✨', text: isJa
        ? `正答率${Math.round(accuracy * 100)}%まで到達。合格ラインまであと一歩です！`
        : `You've reached ${Math.round(accuracy * 100)}% accuracy. One more step to the passing line!` });
    }

    // Total questions milestone
    if (analytics.total >= 100) {
      highlights.push({ emoji: '🎯', text: isJa
        ? `累計${analytics.total}問に回答！膨大な演習量が本番での自信になります。`
        : `${analytics.total} questions answered! This practice will boost your exam confidence.` });
    } else if (analytics.total >= 50) {
      highlights.push({ emoji: '📚', text: isJa
        ? `もう${analytics.total}問もこなしました。着実に知識が積み上がっています。`
        : `You've completed ${analytics.total} questions. Knowledge is building up steadily.` });
    }
  }

  // XP milestone
  if (xpSummary.totalXp >= 500) {
    highlights.push({ emoji: '⭐', text: isJa
      ? `累計${xpSummary.totalXp} XPを獲得！学習者としての成長が数字に表れています。`
      : `${xpSummary.totalXp} XP earned! Your growth as a learner is showing in the numbers.` });
  }

  // Default if nothing to highlight
  if (highlights.length === 0) {
    if (streakInfo.hadActivityToday) {
      return { emoji: '👍', text: isJa
        ? '今日もアクセスありがとうございます。一歩ずつ前進していきましょう！'
        : 'Thanks for showing up today. Keep moving forward, one step at a time!' };
    }
    return { emoji: '🌅', text: isJa
      ? '今日の学習で、未来の自分に投資しましょう。小さな一歩が大きな成果につながります。'
      : 'Invest in your future self with today\'s study. Small steps lead to big results.' };
  }

  // Pick the most relevant one (random from top highlights for variety)
  const idx = Math.floor(Math.random() * Math.min(highlights.length, 2));
  return highlights[idx];
}

function renderDailyHighlight({ els, exam, state }) {
  if (!els.dailyHighlight) return;

  const analytics = getQuizAnalytics(exam.id);
  const streakInfo = getStreakInfo();
  const xpSummary = getXpSummary();

  const highlight = generateDailyHighlight({ exam, analytics, streakInfo, xpSummary });

  if (highlight) {
    els.dailyHighlight.classList.remove('hidden');
    // The mascot's expression follows the kind of highlight (the emoji is kept as the mood key).
    renderMascot(els.highlightMascot, mascotMoodForEmoji(highlight.emoji), { animate: true });
    if (els.highlightText) els.highlightText.textContent = highlight.text;
  }
}

// ─── Confetti Animation ─────────────────────────────────────

function launchConfetti(canvasEl) {
  if (!canvasEl) return;
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return;

  canvasEl.width = window.innerWidth;
  canvasEl.height = window.innerHeight;

  const particles = [];
  const colors = ['#6366f1', '#a855f7', '#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#ec4899'];

  for (let i = 0; i < 120; i++) {
    particles.push({
      x: Math.random() * canvasEl.width,
      y: Math.random() * canvasEl.height - canvasEl.height,
      vx: (Math.random() - 0.5) * 4,
      vy: Math.random() * 3 + 2,
      size: Math.random() * 6 + 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10,
      opacity: 1,
    });
  }

  let frame = 0;
  const maxFrames = 150;

  function animate() {
    frame++;
    if (frame > maxFrames) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      return;
    }

    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    for (const p of particles) {
      p.x += p.vx;
      p.vy += 0.1;
      p.y += p.vy;
      p.rotation += p.rotationSpeed;
      p.opacity = Math.max(0, 1 - (frame / maxFrames));

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.globalAlpha = p.opacity;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }

    requestAnimationFrame(animate);
  }

  animate();
}

// ─── Skill Radar Chart ──────────────────────────────────────

let skillRadarChartInstance = null;

function renderSkillRadarChart({ els, exam, state }) {
  if (!els.skillRadarChart || !exam?.domains?.length) return;

  const analytics = getQuizAnalytics(state.examId);
  const byDomain = analytics.byDomain || {};

  // Check if there's any quiz data
  const hasData = Object.keys(byDomain).length > 0;

  // Always show the chart container; show empty message overlay when no data
  if (els.skillRadarEmpty) {
    els.skillRadarEmpty.classList.toggle('hidden', hasData);
  }

  // Use short labels (D1, D2...) to fit within carousel
  const labels = exam.domains.map((d) => `D${d.id}`);
  const fullNames = exam.domains.map((d) => localizedTitle(d));
  const dataValues = exam.domains.map((d) => {
    const domainData = byDomain[d.id];
    return domainData ? Math.round(domainData.accuracy * 100) : 0;
  });
  const totalCounts = exam.domains.map((d) => {
    const domainData = byDomain[d.id];
    return domainData ? domainData.total : 0;
  });
  const borderColors = exam.domains.map((d) => d.color || '#6366f1');
  const bgColors = exam.domains.map((d) => {
    // Convert hex to rgba with 0.2 alpha
    const hex = d.color || '#6366f1';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, 0.2)`;
  });

  const chartData = {
    labels,
    datasets: [
      {
        label: `${t('quiz.accuracy')} (%)`,
        data: dataValues,
        backgroundColor: 'rgba(99, 102, 241, 0.15)',
        borderColor: '#6366f1',
        borderWidth: 2,
        pointBackgroundColor: borderColors,
        pointBorderColor: '#fff',
        pointBorderWidth: 1,
        pointRadius: 4,
        pointHoverRadius: 6,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex;
            return idx != null ? fullNames[idx] : '';
          },
          label: (ctx) => {
            const idx = ctx.dataIndex;
            const count = totalCounts[idx] || 0;
            return t('dashboard.skillRadar.tooltip', { accuracy: ctx.raw, count });
          },
        },
      },
    },
    scales: {
      r: {
        beginAtZero: true,
        max: 100,
        min: 0,
        ticks: {
          stepSize: 25,
          font: { size: 9 },
          backdropColor: 'transparent',
        },
        pointLabels: {
          font: { size: 11, weight: '700' },
          color: '#6b7280',
        },
        grid: {
          color: 'rgba(107, 114, 128, 0.15)',
        },
        angleLines: {
          color: 'rgba(107, 114, 128, 0.15)',
        },
      },
    },
  };

  const ctx = els.skillRadarChart.getContext('2d');

  if (skillRadarChartInstance) {
    skillRadarChartInstance.data = chartData;
    skillRadarChartInstance.options = chartOptions;
    skillRadarChartInstance.update();
  } else {
    skillRadarChartInstance = new Chart(ctx, {
      type: 'radar',
      data: chartData,
      options: chartOptions,
    });
  }

  // Render legend below chart
  if (els.skillRadarLegend) {
    els.skillRadarLegend.innerHTML = exam.domains.map((d) =>
      `<span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${d.color || '#6366f1'}"></span><span class="text-gray-600">D${d.id}: ${localizedTitle(d)}</span></span>`
    ).join('');
  }
}

function renderRecentXpActionsHtml(actions) {
  const list = Array.isArray(actions) ? actions : [];
  if (!list.length) {
    return `<div class="text-gray-400">${t('xpActions.noHistory')}</div>`;
  }

  const rows = list
    .map((a) => {
      const reason = String(a?.reason || '');
      const applied = Number(a?.appliedXp || 0);
      const bonus = Number(a?.bonusXp || 0);
      const at = String(a?.at || '');
      const day = String(a?.day || '');

      const label =
        reason === 'link'
          ? t('xpActions.link')
          : reason === 'explain'
            ? t('xpActions.explain')
            : reason === 'quiz'
              ? t('xpActions.quiz')
              : reason === 'mission'
                ? t('xpActions.mission')
                : reason === 'dojo'
                  ? t('dojo.xpReason')
                : reason === 'feedback'
                  ? t('pulse.xp.action')
                : reason === 'lesson'
                  ? t('lessons.xpAction')
                : reason === 'share'
                  ? t('share.xpAction')
                  : dailyXpReasonLabel(reason) || reason || t('xpActions.xp');

      let timeText = '';
      try {
        const d = new Date(at);
        if (!Number.isNaN(d.getTime())) {
          const hh = String(d.getHours()).padStart(2, '0');
          const mm = String(d.getMinutes()).padStart(2, '0');
          timeText = day ? `${day} ${hh}:${mm}` : `${hh}:${mm}`;
        }
      } catch {
        // ignore
      }

      const bonusBadge = bonus > 0 ? `<span class="ml-1 text-[11px] font-bold text-orange-700">${escapeHtml(t('xpActions.firstTime', { xp: bonus }))}</span>` : '';

      return `
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
          <div class="min-w-0">
            <div class="truncate"><span class="font-semibold text-gray-700">${escapeHtml(label)}</span></div>
          </div>
          <div class="flex flex-wrap items-baseline gap-x-1 gap-y-0">
            <span class="font-mono text-gray-800">+${applied}</span>
            <span class="text-gray-400">XP</span>
            ${bonusBadge}
            ${timeText ? `<span class="ml-2 text-gray-400 font-mono">${escapeHtml(timeText)}</span>` : ''}
          </div>
        </div>
      `.trim();
    })
    .join('');

  return rows;
}

function stablePick(list, seedText) {
  const arr = Array.isArray(list) ? list : [];
  if (!arr.length) return '';
  const seed = String(seedText || '');
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const idx = Math.abs(h) % arr.length;
  return arr[idx];
}

function buildDashboardHeadline({ userName }) {
  const name = String(userName || '').trim();
  // The daily hub (js/dailyHub.js) greets by name at the top of the page; keep only the
  // one-liner here so the same greeting is not shown twice.
  if (document.getElementById('dailyHub')) return buildDashboardOneLiner({ userName: name });

  const now = new Date();
  const hour = now.getHours();
  const daySeed = now.toISOString().slice(0, 10);
  const baseSeed = `${daySeed}|${name || 'anon'}`;

  let greet;
  if (getLocale() === 'ja') {
    const greetingCandidates =
      hour < 5
        ? ['こんばんは。', 'おつかれさまです。', '夜遅くまでおつかれさまです。']
        : hour < 11
          ? ['おはようございます。', 'おはよう。', 'いい朝ですね。']
          : hour < 18
            ? ['こんにちは。', 'こんにちは！', 'やあ。']
            : ['こんばんは。', 'おつかれさまです。', 'おかえりなさい。'];
    greet = stablePick(greetingCandidates, `${baseSeed}|g`);
  } else {
    greet = hour < 5
      ? t('greeting.night')
      : hour < 11
        ? t('greeting.morning')
        : hour < 18
          ? t('greeting.afternoon')
          : t('greeting.evening');
  }

  const you = name ? (getLocale() === 'ja' ? `${name}さん` : name) : (getLocale() === 'ja' ? 'あなた' : 'there');
  let line1;
  if (getLocale() === 'ja') {
    line1 = `${greet} ${you}`.trim();
  } else {
    // English: "Good morning, kenta!" - strip trailing period from greeting and combine
    const greetBase = greet.replace(/\.\s*$/, '');
    line1 = `${greetBase}, ${you}!`;
  }
  const line2 = buildDashboardOneLiner({ userName: name });
  return [line1, line2].filter(Boolean).join('\n').trim();
}

function buildDashboardOneLiner({ userName, title } = {}) {
  const name = String(userName || '').trim();
  const now = new Date();
  const hour = now.getHours();
  const daySeed = now.toISOString().slice(0, 10);
  const baseSeed = `${daySeed}|${name || 'anon'}|${String(title || '')}`;

  if (getLocale() === 'en') {
    // Use localized motivations from JSON
    const motivations = [];
    for (let i = 0; i < 10; i++) {
      const key = `greeting.motivations.${i}`;
      const val = t(key);
      if (val !== key) motivations.push(val);
    }
    // Fallback
    if (!motivations.length) motivations.push('Keep up the great work!');
    return stablePick(motivations, `${baseSeed}|l`);
  }

  const base = [
    '今日も来てくれて嬉しいです。',
    '継続は力なり、ですね。',
    'コツコツやるのが一番です。',
    '今日も一歩ずつ進めましょう。',
    '今日も頑張りましょう。',
    'マイペースで大丈夫ですよ。',
    '疲れたら休憩しましょう。',
    '今日の努力が明日のあなたを作ります。',
    '千里の道も一歩から、ですね。',
    'あなたの成果を投稿してみませんか？',
    'AWS学習、応援しています！',
    '困ったときはAI機能も活用してくださいね。',
    '今日も楽しくAWSを学びましょう。',
    '息抜きに、SNSでシェアしてみませんか？',
    'AIがあなたの学習をサポートします。',
    '用語解説はAIにお任せください！',
  ];

  const lateNight = ['夜更かしはほどほどに。', 'また明日。', '眠気が来たら撤退も正解。'];
  const morning = ['朝から良いスタート切ろう。', '朝の集中は最強。', '1トピックだけ片づけよう。'];
  const evening = ['一日おつかれさま。', 'おつかれさま。あと少しだけ。', 'ゆるく続けよう。'];

  const timeAdd = hour < 5 ? lateNight : hour < 11 ? morning : hour < 18 ? [] : evening;
  const candidates = base.concat(timeAdd);
  return stablePick(candidates, `${baseSeed}|l`);
}

function smoothReturnToDashboard({ els }) {
  const target = els?.xpDashboard;
  if (!target) return;

  try {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch {
    window.scrollTo?.(0, 0);
  }
}

function renderExamMeta({ els, exam }) {
  document.title = `${exam.title}`;
  els.siteTitle.textContent = exam.title;
  els.siteSubtitle.textContent = localizedSubtitle(exam);
  els.examCodeBadge.textContent = exam.code;
}

const LIFECYCLE_ICONS = {
  updating: 'fa-arrows-rotate',
  superseded: 'fa-circle-exclamation',
  retiring: 'fa-hourglass-half',
  retired: 'fa-ban',
  upcoming: 'fa-calendar-plus',
};

/**
 * Show the selected exam's version update / retirement notice (js/examLifecycle.js),
 * or hide the banner when AWS has announced no change for it. Pass `exam: null`
 * to hide it (e.g. on the beginner guide).
 */
function renderExamLifecycleNotice({ els, exam }) {
  const box = els.examLifecycleNotice;
  if (!box) return;
  const notice = exam ? getExamLifecycleNotice(exam.id, { locale: getLocale() }) : null;
  if (!notice) {
    box.classList.add('hidden');
    return;
  }

  box.dataset.lifecycleStatus = notice.status;
  if (els.examLifecycleNoticeIcon) {
    // Font Awesome's JS replaces <i> with <svg>, so rebuild the icon each render.
    const icon = document.createElement('i');
    icon.className = `fas ${LIFECYCLE_ICONS[notice.status] || 'fa-circle-info'}`;
    els.examLifecycleNoticeIcon.replaceChildren(icon);
  }
  if (els.examLifecycleNoticeTitle) {
    els.examLifecycleNoticeTitle.textContent = t(`examLifecycle.title.${notice.status}`, {
      exam: exam.code,
      successor: notice.successorCode || '',
    });
  }
  if (els.examLifecycleNoticeText) {
    els.examLifecycleNoticeText.textContent = notice.message;
    // Both versions have a study page (MLA-C01 ⇄ MLA-C02): link to the other one.
    // A plain hash link, so the normal exam routing handles the switch.
    if (notice.relatedExam) {
      const link = document.createElement('a');
      link.id = 'examLifecycleNoticeRelated';
      link.href = `#${EXAM_ID_TO_HASH[notice.relatedExam.id] || notice.relatedExam.id}`;
      link.className = 'ml-1 font-bold underline hover:no-underline whitespace-nowrap';
      link.textContent = t('examLifecycle.openRelated', { exam: notice.relatedExam.code });
      els.examLifecycleNoticeText.append(' ', link);
    }
  }
  if (els.examLifecycleNoticeSources) {
    const label = document.createElement('span');
    label.className = 'font-bold';
    label.textContent = t('examLifecycle.sources');
    const links = notice.sources.map((source) => {
      const a = document.createElement('a');
      a.href = source.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'underline hover:no-underline';
      a.textContent = source.title || source.url;
      return a;
    });
    els.examLifecycleNoticeSources.replaceChildren(label, ...links);
    els.examLifecycleNoticeSources.classList.toggle('hidden', links.length === 0);
  }
  box.classList.remove('hidden');
}

function renderExamSwitcher({ els, exams, state, onSelect }) {
  // 1つだけ公開の場合はスイッチャーを隠す
  if (!exams || exams.length <= 1) {
    els.examSwitcher.innerHTML = '';
    els.examSwitcher.classList.add('hidden');
    closeExamMenu(els);
    if (els.examMenuBtn) {
      els.examMenuBtn.disabled = true;
      els.examMenuBtn.setAttribute('aria-disabled', 'true');
      els.examMenuBtn.classList.add('cursor-default', 'opacity-60');
    }
    return;
  }

  els.examSwitcher.classList.remove('hidden');
  els.examSwitcher.innerHTML = '';
  if (els.examMenuBtn) {
    els.examMenuBtn.disabled = false;
    els.examMenuBtn.removeAttribute('aria-disabled');
    els.examMenuBtn.classList.remove('cursor-default', 'opacity-60');
  }

  for (const exam of exams) {
    const btn = document.createElement('button');
    const isActive = exam.id === state.examId;

    btn.className = [
      'px-3 py-1.5 rounded-lg text-sm font-bold border transition',
      isActive
        ? 'bg-white text-gray-900 border-white'
        : 'bg-gray-700/50 text-gray-200 border-gray-600 hover:bg-gray-600',
    ].join(' ');

    btn.type = 'button';
    btn.textContent = exam.shortLabel;
    btn.setAttribute('aria-pressed', String(isActive));
    btn.addEventListener('click', () => {
      onSelect(exam.id);
      closeExamMenu(els);
    });

    els.examSwitcher.appendChild(btn);
  }
}

function toggleExamMenu(els) {
  if (!els.examMenu) return;
  els.examMenu.classList.toggle('hidden');
}

function closeExamMenu(els) {
  if (!els.examMenu) return;
  els.examMenu.classList.add('hidden');
}

function renderChart({ els, exam, onDomainSelect }) {
  // chart destroy
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }

  // Chart.js が読み込めない環境でもアプリ自体は動かす
  if (typeof window.Chart === 'undefined') {
    els.domainLegend.innerHTML =
      `<div class="text-sm text-gray-500">${t('errors.chartLoadFailed')}</div>`;
    return;
  }

  // データが無い場合
  if (!exam.domains || exam.domains.length === 0) {
    els.domainLegend.innerHTML = `<div class="text-sm text-gray-500">${t('errors.examDataNotFound')}</div>`;
    return;
  }

  const ctx = els.examWeightChart?.getContext?.('2d');
  if (!ctx) return;
  const data = {
    labels: exam.domains.map((d) => localizedTitle(d)),
    datasets: [
      {
        data: exam.domains.map((d) => d.weight),
        backgroundColor: exam.domains.map((d) => d.color),
        borderWidth: 0,
        hoverOffset: 4,
      },
    ],
  };

  chartInstance = new window.Chart(ctx, {
    type: 'doughnut',
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => ` ${context.label}: ${context.raw}%`,
          },
        },
      },
    },
  });

  // Legend
  els.domainLegend.innerHTML = '';
  for (const domain of exam.domains) {
    const item = document.createElement('div');
    item.className = 'flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1 rounded transition';
    item.addEventListener('click', () => onDomainSelect(domain.id));
    item.innerHTML = `
      <div class="w-3 h-3 rounded-full" style="background-color: ${domain.color}"></div>
      <span class="text-gray-700 flex-1">${escapeHtml(domain.title)}</span>
      <span class="font-bold text-gray-900">${domain.weight}%</span>
    `;
    els.domainLegend.appendChild(item);
  }
}

function renderTabs({ els, exam, state, onDomainSelect }) {
  els.domainTabs.innerHTML = '';

  if (!exam.domains || exam.domains.length === 0) return;

  // "全般" tab for exam-wide steps
  const hasExamSteps = Array.isArray(exam.steps) && exam.steps.length > 0;
  if (hasExamSteps) {
    const isAllActive = state.currentDomainId === 'all';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = [
      'whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors border-b-2',
      isAllActive
        ? 'text-gray-900 border-orange-500'
        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
    ].join(' ');
    if (isAllActive) {
      allBtn.style.borderColor = '#f97316';
      allBtn.setAttribute('aria-current', 'true');
    }
    // The tab shows the exam-wide learning flow, so label it
    // "ラーニングパス / Learning Path" (via roadmap.examWide) rather than
    // "★すべて", which read like "all resources" and confused users (#163).
    allBtn.textContent = t('roadmap.examWide');
    allBtn.setAttribute('data-domain-tab', 'all');
    allBtn.addEventListener('click', () => onDomainSelect('all'));
    els.domainTabs.appendChild(allBtn);
  }

  for (const domain of exam.domains) {
    const isActive = state.currentDomainId === domain.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors border-b-2',
      isActive
        ? 'text-gray-900'
        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
    ].join(' ');

    if (isActive) {
      btn.style.borderColor = domain.color; // colour on the underline only: as text it is about 2:1 on white
      btn.setAttribute('aria-current', 'true');
    }

    btn.textContent = `Domain ${domain.id}`;
    btn.setAttribute('data-domain-tab', String(domain.id));
    btn.addEventListener('click', () => onDomainSelect(domain.id));
    els.domainTabs.appendChild(btn);
  }
}

function renderContent({ els, exam, state }) {
  els.contentArea.innerHTML = '';

  // Special: Beginner guide (common resources)
  if (state.examId === '__beginner__') {
    renderBeginnerGuide({ els, state });
    return;
  }

  if (!exam.domains || exam.domains.length === 0) {
    els.contentArea.innerHTML = `
      <div class="text-center py-12 text-gray-500">
        <i class="fas fa-circle-info text-4xl mb-3 text-gray-300"></i>
        <p>${t('errors.examDataNotFound')}</p>
      </div>
    `;
    return;
  }

  // Exam-wide resources ("全般" tab)
  if (state.currentDomainId === 'all') {
    renderExamResources({ els, exam, state });
    return;
  }

  const term = '';
  const targetDomains = exam.domains.filter((d) => d.id === state.currentDomainId);

  for (const domain of targetDomains) {
    const visibleTasks = domain.tasks || [];

    const domainHeader = document.createElement('div');
    domainHeader.innerHTML = `
      <div class="flex items-center gap-2 mb-4">
        <span class="px-3 py-1 rounded text-xs font-bold text-white" style="background-color: ${domain.color}">Domain ${domain.id}</span>
        <h2 class="text-xl font-bold text-gray-800">${escapeHtml(localizedTitle(domain))}</h2>
      </div>
      <p class="text-gray-600 mb-6 bg-gray-50 p-4 rounded-lg border-l-4" style="border-color: ${domain.color}">
        ${escapeHtml(localizedDomainDescription(domain))}
      </p>
    `;
    els.contentArea.appendChild(domainHeader);

    for (const task of visibleTasks) {
      const card = document.createElement('div');
      card.className = 'bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden card-hover mb-6';

      const taskContext = buildTaskAiContext(task);
      // Task statement lines (issue #191/#192). Render from the same pure
      // roadmapTaskStatement source used for the copy text so the shown lines
      // and copied text share one implementation and cannot silently desync.
      const taskDescriptionLines = taskStatementLines(task, getLocale());
      const taskDescriptionHtml = taskDescriptionLines
        .map((line) => `<div>${highlightHtml(escapeHtml(line), term)}</div>`)
        .join('');
      // Collapsed-by-default disclosure (no `open` attribute) so statements are
      // hidden until the user opts in (#191). The copy button copies the same
      // plain text produced by taskStatementCopyText (#192).
      const descriptionHtml = taskDescriptionLines.length
        ? `
            <details class="task-statement-details mt-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900">
              <summary class="cursor-pointer select-none px-3 py-2 text-xs font-bold text-amber-700 flex items-center gap-2">
                <i class="fas fa-align-left"></i> ${escapeHtml(t('roadmap.taskStatementToggle'))}
              </summary>
              <div class="px-3 pb-3">
                <div class="space-y-1">${taskDescriptionHtml}</div>
                <div class="mt-3 flex justify-end">
                  <button
                    type="button"
                    data-action="copy-task-statement"
                    data-task-id="${escapeHtml(task.id)}"
                    class="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 shadow-sm transition hover:bg-amber-100 whitespace-nowrap"
                  >
                    <i class="fas fa-copy"></i> ${escapeHtml(t('common.copy'))}
                  </button>
                </div>
              </div>
            </details>
          `
        : '';

      const header = document.createElement('div');
      header.className = 'p-5 border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white';
      header.innerHTML = `
        <div class="flex flex-col gap-3">
          <div>
            <div class="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">${t('roadmap.taskStatement', { id: escapeHtml(task.id) })}</div>
            <h3 class="text-lg font-bold text-gray-900">${escapeHtml(localizedTitle(task))}</h3>
            ${getLocale() === 'ja' ? `<p class="text-sm text-gray-500 mt-1">${escapeHtml(task.title)}</p>` : ''}
            ${descriptionHtml}
          </div>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <button type="button" class="lsn-task-btn" data-lessons-task="${escapeHtml(task.id)}" hidden></button>
            <button
              type="button"
              data-action="quiz"
              data-task-id="${escapeHtml(task.id)}"
              data-task-title="${escapeHtml(localizedTitle(task))}"
              data-task-context="${escapeHtml(taskContext)}"
              class="sparkle-btn text-white px-4 py-2 rounded-lg text-sm font-bold shadow-md hover:shadow-lg transition flex items-center gap-2 whitespace-nowrap"
            >
            <i class="fas fa-magic"></i> ${t('quiz.generateBtn')}
            </button>
          </div>
        </div>
      `;
      card.appendChild(header);

      const body = document.createElement('div');
      const resourceSections = buildResourceSections(task);
      const hasResources = resourceSections.length > 0;
      body.className = hasResources ? 'p-5 grid md:grid-cols-2 gap-6' : 'p-5';

      const knowledgeCol = document.createElement('div');
      knowledgeCol.innerHTML = `
        <h4 class="font-semibold text-gray-800 mb-3 flex items-center gap-2">
          <i class="fas fa-check-circle text-green-500"></i> ${t('roadmap.knowledge')}
        </h4>
        <ul class="space-y-3">
          ${(localizedKnowledge(task)).map((k) => renderKnowledgeRow({ knowledge: k, term, taskContext })).join('')}
        </ul>
      `;

      body.appendChild(knowledgeCol);

      if (hasResources) {
        const resourceCol = document.createElement('div');
        resourceCol.className = 'bg-gray-50 rounded-lg p-4 border border-gray-200';
        resourceCol.innerHTML = `
          <div class="space-y-5">
            ${resourceSections
              .map((section) =>
                renderResourceSection({
                  title: section.title,
                  iconClass: section.iconClass,
                  iconColorClass: section.iconColorClass,
                  items: section.items,
                  term,
                  context: {
                    examId: state.examId,
                    domainId: String(domain.id || ''),
                    taskId: String(task.id || ''),
                    taskTitle: String(localizedTitle(task) || ''),
                    resourceSection: String(section.key || ''),
                  },
                })
              )
              .join('')}
          </div>
        `;
        body.appendChild(resourceCol);
      }
      card.appendChild(body);
      els.contentArea.appendChild(card);
    }
  }

  if (!els.contentArea.innerHTML) {
    els.contentArea.innerHTML = `
      <div class="text-center py-12 text-gray-500">
        <i class="fas fa-circle-info text-4xl mb-3 text-gray-300"></i>
        <p>${t('errors.domainTaskNotFound')}</p>
      </div>
    `;
  }
}

function renderExamResources({ els, exam, state }) {
  const steps = exam.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    els.contentArea.innerHTML = `
      <div class="text-center py-12 text-gray-500">
        <i class="fas fa-circle-info text-4xl mb-3 text-gray-300"></i>
        <p>${t('errors.stepsNotFound')}</p>
      </div>
    `;
    return;
  }

  // Separate exam-specific steps from common ones
  const examSpecificSteps = steps.filter(step => !COMMON_STEP_TITLES.has(step.title));

  const term = '';

  // Header
  const headerEl = document.createElement('div');
  headerEl.innerHTML = `
    <div class="flex items-center gap-2 mb-4">
      <span class="px-3 py-1 rounded text-xs font-bold text-white bg-orange-500">${t('roadmap.examWide')}</span>
      <h2 class="text-xl font-bold text-gray-800">${t('roadmap.title')}</h2>
    </div>
    <p class="text-gray-600 mb-6 bg-gray-50 p-4 rounded-lg border-l-4 border-orange-400">
      ${escapeHtml(t('roadmap.description', { code: exam.code }))}
    </p>
  `;
  els.contentArea.appendChild(headerEl);

  // Render exam-specific steps
  let stepIndex = 1;
  for (const step of examSpecificSteps) {
    renderStepCard({ els, step, stepIndex: String(stepIndex), state, term, exam });
    stepIndex++;
  }
}

// Step titles are identical across all 13 exam data files, so keying the
// "全般" tab shortcuts off them is deterministic (#163).
const STEP_TITLE_DOMAIN_DEEP_DIVE = 'Deep dive into each domain';
const STEP_TITLE_PRACTICE = 'Practice with sample questions';

/**
 * Extra navigation for the exam-wide ("全般") tab (issue #163).
 *
 * - "Deep dive into each domain": jump straight to the matching domain tab
 *   instead of re-listing per-domain resources here.
 * - "Practice with sample questions": offer this site's own AI question
 *   generator next to the official practice set, so the entry point is not
 *   only on the dashboard carousel.
 *
 * Returns null when the step needs no shortcuts.
 */
function buildStepShortcuts({ step, exam }) {
  // Only for a real exam's "全般" tab. The beginner guide reuses the same step
  // titles but has no exam context (and no domain tabs), so it gets nothing.
  if (!exam || !exam.code) return null;

  const title = String(step?.title || '');

  if (title === STEP_TITLE_DOMAIN_DEEP_DIVE) {
    const domains = Array.isArray(exam?.domains) ? exam.domains : [];
    if (domains.length === 0) return null;

    const wrap = document.createElement('div');
    wrap.className = 'px-5 pb-5 pt-0';
    wrap.setAttribute('data-step-shortcuts', 'domains');

    const heading = document.createElement('h4');
    heading.className = 'font-semibold text-gray-800 mb-3 flex items-center gap-2';
    heading.innerHTML = `<i class="fas fa-diagram-project text-orange-500"></i> ${escapeHtml(t('roadmap.domainShortcutsTitle'))}`;
    wrap.appendChild(heading);

    const hint = document.createElement('p');
    hint.className = 'text-xs text-gray-500 mb-3';
    hint.textContent = t('roadmap.domainShortcutsHint');
    wrap.appendChild(hint);

    const list = document.createElement('div');
    list.className = 'flex flex-wrap gap-2';
    for (const domain of domains) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.action = 'domain-jump';
      btn.dataset.domainId = String(domain.id);
      btn.className = 'px-3 py-2 bg-white hover:bg-gray-50 border rounded-lg text-xs font-bold text-left transition-colors flex items-center gap-2 max-w-full';
      btn.style.borderColor = domain.color || '#e5e7eb';

      const badge = document.createElement('span');
      badge.className = 'px-2 py-0.5 rounded text-white text-[10px] font-bold flex-shrink-0';
      badge.style.backgroundColor = domain.color || '#6b7280';
      badge.textContent = `Domain ${domain.id}`;
      btn.appendChild(badge);

      const label = document.createElement('span');
      label.className = 'text-gray-700 truncate';
      label.textContent = localizedTitle(domain);
      btn.appendChild(label);

      list.appendChild(btn);
    }
    wrap.appendChild(list);
    return wrap;
  }

  if (title === STEP_TITLE_PRACTICE) {
    const wrap = document.createElement('div');
    wrap.className = 'px-5 pb-5 pt-0';
    wrap.setAttribute('data-step-shortcuts', 'ai-quiz');

    const inner = document.createElement('div');
    inner.className = 'rounded-lg border-2 border-indigo-200 bg-gradient-to-br from-indigo-50 to-purple-50 p-4';

    const heading = document.createElement('h4');
    heading.className = 'font-semibold text-gray-800 mb-1 flex items-center gap-2';
    heading.innerHTML = `<i class="fas fa-wand-magic-sparkles text-indigo-500"></i> ${escapeHtml(t('roadmap.aiQuizShortcutTitle'))}`;
    inner.appendChild(heading);

    const hint = document.createElement('p');
    hint.className = 'text-xs text-gray-500 mb-3';
    hint.textContent = t('roadmap.aiQuizShortcutHint');
    inner.appendChild(hint);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.action = 'dashboard-quiz';
    btn.className = 'sparkle-btn text-white px-4 py-2 rounded-lg text-sm font-bold shadow-md hover:shadow-lg transition flex items-center gap-2';
    btn.innerHTML = `<i class="fas fa-gamepad"></i> ${escapeHtml(t('roadmap.aiQuizShortcutBtn'))}`;
    inner.appendChild(btn);

    wrap.appendChild(inner);
    return wrap;
  }

  return null;
}

function renderStepCard({ els, step, stepIndex, state, term, exam }) {
  const card = document.createElement('div');
  card.className = 'bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden card-hover mb-6';

  const stepDescLines = normalizeDescriptionLines(localizedDescription(step));
  const stepDescHtml = stepDescLines.length
    ? `<div class="mt-3 p-3 rounded-lg bg-orange-50 border border-orange-200 text-sm text-orange-900">
         <div class="space-y-1">${stepDescLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>
       </div>`
    : '';

  const header = document.createElement('div');
  header.className = 'p-5 border-b border-gray-100 bg-gradient-to-r from-orange-50 to-white';
  header.innerHTML = `
    <div class="flex items-center gap-3">
      <span class="flex items-center justify-center w-9 h-9 rounded-full bg-orange-500 text-white font-bold text-sm flex-shrink-0 shadow-sm">${escapeHtml(stepIndex)}</span>
      <div class="flex-1 min-w-0">
        <div class="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Step ${escapeHtml(stepIndex)}</div>
        <h3 class="text-lg font-bold text-gray-900">${escapeHtml(localizedTitle(step))}</h3>
        ${getLocale() === 'ja' ? `<p class="text-sm text-gray-500 mt-0.5">${escapeHtml(step.title)}</p>` : ''}
      </div>
    </div>
    ${stepDescHtml}
  `;
  card.appendChild(header);

  const resourceSections = buildResourceSections(step);
  const hasResources = resourceSections.length > 0;
  const hasKnowledge = Array.isArray(step.knowledge) && step.knowledge.length > 0;

  const body = document.createElement('div');
  body.className = (hasResources && hasKnowledge) ? 'p-5 grid md:grid-cols-2 gap-6' : 'p-5';

  if (hasKnowledge) {
    const knowledgeCol = document.createElement('div');
    knowledgeCol.innerHTML = `
      <h4 class="font-semibold text-gray-800 mb-3 flex items-center gap-2">
        <i class="fas fa-check-circle text-green-500"></i> ${t('roadmap.keyPoints')}
      </h4>
      <ul class="space-y-2">
        ${(localizedKnowledge(step)).map((k) => `
          <li class="text-sm text-gray-600 flex items-start gap-2 p-2 rounded hover:bg-gray-50 transition">
            <span class="mt-1.5 w-1.5 h-1.5 bg-gray-400 rounded-full flex-shrink-0"></span>
            <span>${escapeHtml(k)}</span>
          </li>
        `).join('')}
      </ul>
    `;
    body.appendChild(knowledgeCol);
  }

  if (hasResources) {
    const resourceCol = document.createElement('div');
    resourceCol.className = 'bg-gray-50 rounded-lg p-4 border border-gray-200';
    resourceCol.innerHTML = `
      <div class="space-y-5">
        ${resourceSections
          .map((section) =>
            renderResourceSection({
              title: section.title,
              iconClass: section.iconClass,
              iconColorClass: section.iconColorClass,
              items: section.items,
              term,
              context: {
                examId: state.examId,
                domainId: 'all',
                taskId: String(step.id || ''),
                taskTitle: String(localizedTitle(step) || ''),
                resourceSection: String(section.key || ''),
              },
            })
          )
          .join('')}
      </div>
    `;
    body.appendChild(resourceCol);
  }

  card.appendChild(body);

  // Exam-wide tab navigation shortcuts (#163). The beginner guide passes no
  // `exam`, so nothing is added there.
  const shortcuts = buildStepShortcuts({ step, exam });
  if (shortcuts) card.appendChild(shortcuts);

  els.contentArea.appendChild(card);
}

function renderBeginnerGuide({ els, state }) {
  const term = '';

  // Header
  const headerEl = document.createElement('div');
  headerEl.innerHTML = `
    <div class="flex items-center gap-2 mb-4">
      <span class="px-3 py-1 rounded text-xs font-bold text-white bg-blue-500"><i class="fas fa-graduation-cap mr-1"></i>${t('roadmap.commonTitle')}</span>
      <h2 class="text-xl font-bold text-gray-800">${t('roadmap.commonTitle')}</h2>
    </div>
    <p class="text-gray-600 mb-6 bg-blue-50 p-4 rounded-lg border-l-4 border-blue-400">
      ${escapeHtml(t('roadmap.commonDescription'))}
    </p>
  `;
  els.contentArea.appendChild(headerEl);

  // Render each common step
  let stepIndex = 1;
  for (const step of COMMON_STEPS) {
    renderStepCard({ els, step, stepIndex: String(stepIndex), state, term });
    stepIndex++;
  }
}

function renderKnowledgeRow({ knowledge, term, taskContext }) {
  const safe = escapeHtml(knowledge);
  const highlighted = highlightHtml(safe, term);
  return `
    <li class="text-sm text-gray-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded hover:bg-gray-50 transition">
      <div class="flex items-start gap-2">
        <span class="mt-1.5 w-1.5 h-1.5 bg-gray-400 rounded-full flex-shrink-0"></span>
        <span>${highlighted}</span>
      </div>
      <button
        type="button"
        data-action="explain"
        data-term="${safe}"
        data-task-context="${escapeHtml(taskContext || '')}"
        class="text-xs text-purple-600 border border-purple-200 bg-purple-50 hover:bg-purple-100 px-2 py-1 rounded flex items-center gap-1 whitespace-nowrap transition"
      >
        <i class="fas fa-wand-magic-sparkles"></i> ${t('quiz.explainBtn')}
      </button>
    </li>
  `;
}

// Locate a task by id across the exam's domains (task-mode quiz requests only
// carry the id).
function findExamTask(exam, taskId) {
  const id = String(taskId || '').trim();
  if (!id) return null;
  for (const d of exam?.domains || []) {
    const task = (d.tasks || []).find((t) => String(t.id) === id);
    if (task) return task;
  }
  return null;
}

// Recommended resources for the `occurrence`-th question on `task`, localized
// to { title, url, note } for the prompt and explanation (#225 Step B).
// A question written from a card unit gets the resources that are about the
// same thing as the unit; without a unit (or when none matches) the window
// rotates over the task's list.
function pickQuizResources(task, occurrence, unit = null) {
  if (!task) return [];
  const en = getLocale() === 'en';
  const matched = unit ? selectResourcesForUnit(task, unit) : [];
  return (matched.length ? matched : selectTaskResources(task, occurrence)).map((item) => ({
    title: en ? (item.titleEn || item.title) : (item.title || item.titleEn),
    url: getLocalizedUrl(item.url, item.urlEn),
    note: en ? (item.noteEn || item.note || '') : (item.note || item.noteEn || ''),
  }));
}

// Card units per exam (#225, design §4): js/data/cards/<exam>.js when it exists.
// Loaded once per exam; a missing file just means "no cards" (task statements
// are used instead), so the import failure is expected and swallowed.
const unitsByExam = new Map();
async function loadUnitsByTask(examId) {
  const id = String(examId || '');
  if (!id) return null;
  if (!unitsByExam.has(id)) {
    unitsByExam.set(id, import(`./data/cards/${id}.js`)
      .then((mod) => {
        const data = Object.values(mod).find((v) => v && (Array.isArray(v) || Array.isArray(v.cards)));
        return data ? indexUnitsByTask(listUnits(data)) : null;
      })
      .catch(() => null));
  }
  return unitsByExam.get(id);
}

// How many questions the foreground generator works on at the same time (and
// how many requests its scheduler lets out at once). The scheduler lowers this
// by itself when the provider rate-limits, so the default suits free and paid
// keys alike. localStorage `asn_pipeline_concurrency` = 1–8 overrides it.
export function pipelineConcurrency() {
  let pref = NaN;
  try { pref = Number(localStorage.getItem('asn_pipeline_concurrency')); } catch { /* ignore */ }
  return Number.isInteger(pref) && pref >= 1 && pref <= 8 ? pref : DEFAULT_SLOT_CONCURRENCY;
}

// Judging (solver + judge [+ editor]) doubles the model calls per question, so
// it is on by default only for mock exams on Gemini (design §6.3 / §8).
// localStorage `asn_pipeline_judge` = 'on' | 'off' overrides for any mode.
export function isJudgeEnabled(mode) {
  let pref = null;
  try { pref = localStorage.getItem('asn_pipeline_judge'); } catch { /* ignore */ }
  if (pref === 'off') return false;
  if (pref === 'on') return true;
  return mode === 'mock' && getActiveProvider() === 'gemini';
}

// Comparing each question with the form of the real exam (js/examStyle.js) and
// having the editor repair what is off costs up to two more calls for such a
// question. It applies to every scenario mode; a speed run is short by design.
// localStorage `asn_pipeline_form` = 'off' switches it off (the writer is still
// given the form in its prompt).
export function isFormCheckEnabled(mode) {
  let pref = null;
  try { pref = localStorage.getItem('asn_pipeline_form'); } catch { /* ignore */ }
  if (pref === 'off') return false;
  return mode !== 'speed';
}

// Concepts the writer must not use as the correct answer of slot `index`:
// answers already generated (most recent first), then — when the slot has no
// pinned plan concept — the concepts planned for the other slots.
function bannedConceptsFor({ planRows, generated, index, pinned }) {
  const banned = generated.slice().reverse().map(correctChoiceText);
  if (!pinned) planRows.forEach((r, i) => { if (r && i !== index) banned.push(r.concept); });
  return banned;
}

function buildTaskAiContext(task) {
  if (!task || typeof task !== 'object') return '';
  const id = typeof task.id === 'string' ? task.id.trim() : String(task.id || '').trim();
  const jpTitle = typeof task.jpTitle === 'string' ? task.jpTitle.trim() : '';
  const enTitle = typeof task.title === 'string' ? task.title.trim() : '';
  const description = normalizeDescriptionLines(task.description).join('\n');

  const parts = [];
  if (id) parts.push(`Task ${id}`);
  if (jpTitle) parts.push(`JP: ${jpTitle}`);
  if (enTitle) parts.push(`EN: ${enTitle}`);
  if (description) parts.push(`DESC: ${description}`);
  return parts.join(' | ');
}

function normalizeDescriptionLines(description) {
  if (!description) return [];
  if (Array.isArray(description)) {
    return description
      .map((v) => (typeof v === 'string' ? v.trim() : String(v ?? '').trim()))
      .filter(Boolean);
  }
  if (typeof description === 'string') {
    const trimmed = description.trim();
    return trimmed ? [trimmed] : [];
  }
  const asString = String(description).trim();
  return asString ? [asString] : [];
}

function renderBlogCard({ blog, term, context }) {
  const isRecommended = blog?.recommend === true;
  const titleSafe = escapeHtml(localizedResourceTitle(blog));
  const title = highlightHtml(titleSafe, term);
  const localizedUrl = getLocalizedUrl(blog.url, blog.urlEn);
  const urlSafe = escapeHtml(localizedUrl);
  const noteSafe = escapeHtml(localizedResourceNote(blog));

  const voteTargetId = String(blog.url || '').trim();
  const existing = voteTargetId ? getExistingVote({ targetType: 'resource', targetId: voteTargetId }) : null;
  const goodSelected = existing === 'good';
  const badSelected = existing === 'bad';
  const goodClass = goodSelected
    ? 'bg-gray-900 text-white border-gray-900 hover:bg-gray-800'
    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100';
  const badClass = badSelected
    ? 'bg-gray-900 text-white border-gray-900 hover:bg-gray-800'
    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100';

  const cardClass = isRecommended
    ? 'recommend-card p-3 rounded shadow-sm border'
    : 'bg-white p-3 rounded shadow-sm border border-gray-100';

  const badge = isRecommended
    ? `
      <span class="inline-flex items-center gap-1 text-[10px] font-bold text-orange-700 bg-orange-100 border border-orange-200 rounded px-2 py-0.5 whitespace-nowrap">
        ${t('roadmap.recommend')}
      </span>
    `
    : '';

  // Optional technical-level badge (issue #137). Rendered only when the item
  // has a non-empty level; otherwise `levelBadge` is '' so the card output is
  // byte-identical to before. Uses a muted indigo palette so it reads clearly
  // as distinct from the orange recommend badge.
  const levelSafe = escapeHtml(localizedResourceLevel(blog));
  const levelTitle = escapeHtml(t('roadmap.level'));
  const levelBadge = levelSafe
    ? `
      <span class="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 rounded px-2 py-0.5 whitespace-nowrap" title="${levelTitle}" aria-label="${levelTitle}: ${levelSafe}">
        ${levelSafe}
      </span>
    `
    : '';

  return `
    <div class="${cardClass}">
      <div class="flex items-start justify-between gap-3">
        <a data-xp-link="resource" href="${urlSafe}" target="_blank" rel="noopener noreferrer" class="text-sm font-medium text-blue-700 hover:underline flex items-start gap-2 group">
          <span>${title}</span>
          <i class="fas fa-external-link-alt text-xs text-gray-400 group-hover:text-blue-500 mt-1"></i>
        </a>
        <div class="flex items-center gap-2">
          <div data-vote-group class="flex items-center gap-1">
            <button type="button" data-action="vote" data-vote="good" data-vote-target-type="resource" data-vote-target-id="${escapeHtml(voteTargetId)}" data-exam-id="${escapeHtml(context?.examId || '')}" data-domain-id="${escapeHtml(context?.domainId || '')}" data-task-id="${escapeHtml(context?.taskId || '')}" data-task-title="${escapeHtml(context?.taskTitle || '')}" data-resource-section="${escapeHtml(context?.resourceSection || '')}" data-resource-title="${titleSafe}" data-resource-url="${urlSafe}" class="px-2 py-1 border rounded text-xs font-medium transition-colors flex items-center gap-1 ${goodClass}" aria-pressed="${goodSelected ? 'true' : 'false'}" title="${getLocale() === 'ja' ? '役に立った' : 'Helpful'}">
              <i class="fa-regular fa-thumbs-up"></i>
            </button>
            <button type="button" data-action="vote" data-vote="bad" data-vote-target-type="resource" data-vote-target-id="${escapeHtml(voteTargetId)}" data-exam-id="${escapeHtml(context?.examId || '')}" data-domain-id="${escapeHtml(context?.domainId || '')}" data-task-id="${escapeHtml(context?.taskId || '')}" data-task-title="${escapeHtml(context?.taskTitle || '')}" data-resource-section="${escapeHtml(context?.resourceSection || '')}" data-resource-title="${titleSafe}" data-resource-url="${urlSafe}" class="px-2 py-1 border rounded text-xs font-medium transition-colors flex items-center gap-1 ${badClass}" aria-pressed="${badSelected ? 'true' : 'false'}" title="${getLocale() === 'ja' ? '微妙 / 改善してほしい' : 'Not helpful'}">
              <i class="fa-regular fa-thumbs-down"></i>
            </button>
          </div>
          ${levelBadge}
          ${badge}
        </div>
      </div>
      <div class="text-xs text-gray-500 mt-1 flex items-center gap-1">
        <i class="fas fa-info-circle text-gray-400"></i>
        <span>${noteSafe}</span>
      </div>
    </div>
  `;
}

function renderResourceSection({ title, iconClass, iconColorClass, items, term, context }) {
  if (!items || items.length === 0) return '';
  const safeTitle = escapeHtml(title);
  const rows = (items || []).map((blog) => renderBlogCard({ blog, term, context })).join('');
  const icon = iconClass
    ? `<i class="${escapeHtml(iconClass)} ${escapeHtml(iconColorClass || '')}"></i>`
    : '';
  return `
    <section>
      <h4 class="font-semibold text-gray-800 mb-3 flex items-center gap-2">
        ${icon} ${safeTitle}
      </h4>
      <div class="space-y-3">
        ${rows}
      </div>
    </section>
  `;
}

function buildResourceSections(task) {
  const nested = task?.resources;
  if (!Array.isArray(nested) || nested.length === 0) return [];

  const sections = [];
  for (const rawGroup of nested) {
    if (!rawGroup || typeof rawGroup !== 'object') continue;

    // Apply shared presentation defaults (issue #11). This is opt-in and
    // non-destructive: a group whose `key` is a known common one (e.g.
    // blackbelts/docs/blogs) may OMIT iconClass/iconColorClass/label/labelEn
    // and the common default is filled in here. Explicit fields on the group
    // always win over the defaults, so existing exams render identically.
    const group = applyResourceGroupDefaults(rawGroup);

    const key = String(group.key || group.id || group.type || '').trim();
    const title = String(localizedResourceLabel(group) || group.label || group.title || '').trim() || (key ? humanizeKey(key) : 'Resources');
    const iconClass = typeof group.iconClass === 'string' ? group.iconClass : '';
    const iconColorClass = typeof group.iconColorClass === 'string' ? group.iconColorClass : '';

    const rawItems = group.items || group.links || group.resources || [];
    const items = uniqByUrl(normalizeResourceItems(rawItems));
    if (!items.length) continue;

    sections.push({ key, title, iconClass, iconColorClass, items });
  }

  return sections;
}

function normalizeResourceItems(items) {
  return (items || [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      title: String(item.title || ''),
      titleEn: item.titleEn ? String(item.titleEn) : undefined,
      url: String(item.url || ''),
      urlEn: item.urlEn ? String(item.urlEn) : undefined,
      note: String(item.note || ''),
      noteEn: item.noteEn ? String(item.noteEn) : undefined,
      // Optional AWS technical-level annotation (issue #137). Numeric AWS
      // levels like 'Level 200' are language-neutral, so most items set only
      // `level`; `levelEn` is optional for cases needing different phrasing.
      level: item.level ? String(item.level) : undefined,
      levelEn: item.levelEn ? String(item.levelEn) : undefined,
      recommend: item.recommend === true,
    }))
    .filter((item) => item.title && item.url);
}

function uniqByUrl(items) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    if (!item || !item.url) continue;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

function humanizeKey(key) {
  return String(key)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function highlightHtml(escapedText, termLower) {
  if (!termLower) return escapedText;
  const t = escapeRegExp(termLower);
  const regex = new RegExp(`(${t})`, 'gi');
  return escapedText.replace(regex, '<span class="bg-yellow-200 font-semibold">$1</span>');
}

// --- Feedback ---
const FEEDBACK_MAX_LENGTH = 1000;

// In-memory list of images the user attached to the current feedback draft.
// Each entry: { file, url } where `url` is an object URL used only for the
// preview thumbnail. Bytes are NEVER uploaded anywhere — GitHub's tokenless
// prefilled new-issue URL cannot carry attachments, so the user is guided to
// paste the images into the opened issue instead. The list is cleared (and its
// object URLs revoked) on modal open/close to avoid leaks.
let feedbackImages = [];

// When the modal was last opened; sent as elapsedMs so the backend can reject
// instant (scripted) submissions.
let feedbackOpenedAt = 0;

// Guards against double submission while a direct-send request is in flight.
let feedbackSending = false;

// Optional context the form was opened with (e.g. from "report this question"):
// { via, preview, buildText(note), pageExtra, maxLength, onSent }. The context
// is shown above the text box and sent together with what the visitor writes.
let feedbackContext = null;

function feedbackMaxLength() {
  const max = Number(feedbackContext?.maxLength);
  return Number.isFinite(max) && max > 0 ? Math.min(max, FEEDBACK_MAX_LENGTH) : FEEDBACK_MAX_LENGTH;
}

function wireFeedbackHandlers({ els }) {
  if (!els.feedbackBtn || !els.feedbackModal) return;

  els.feedbackBtn.addEventListener('click', () => openFeedbackModal(els));

  els.feedbackTextarea?.addEventListener('input', () => {
    updateFeedbackCharCount(els);
  });

  els.feedbackSubmitBtn?.addEventListener('click', () => {
    submitFeedback(els);
  });

  // Fallback shown only when sending fails or the backend is unavailable, so
  // the draft can still be kept and shared another way (#101 / #247).
  els.feedbackCopyBtn?.addEventListener('click', () => {
    copyFeedbackText(els);
  });

  // Allow Ctrl+Enter / Cmd+Enter to submit
  els.feedbackTextarea?.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitFeedback(els);
    }
  });

  // Image attach affordances (#81). Images are re-encoded on-device and sent
  // with the feedback to the backend (#162).
  els.feedbackImageTrigger?.addEventListener('click', () => {
    els.feedbackImageInput?.click();
  });

  els.feedbackImageInput?.addEventListener('change', () => {
    addFeedbackImages(els, els.feedbackImageInput.files);
    // Reset so selecting the same file again still fires `change`.
    els.feedbackImageInput.value = '';
  });

  // Paste images (e.g. screenshots) directly into the textarea.
  els.feedbackTextarea?.addEventListener('paste', (e) => {
    const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      addFeedbackImages(els, files);
    }
  });

  // Drag-and-drop onto the dropzone trigger.
  els.feedbackImageTrigger?.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.feedbackImageTrigger.classList.add('border-teal-400', 'text-teal-600');
  });
  els.feedbackImageTrigger?.addEventListener('dragleave', () => {
    els.feedbackImageTrigger.classList.remove('border-teal-400', 'text-teal-600');
  });
  els.feedbackImageTrigger?.addEventListener('drop', (e) => {
    e.preventDefault();
    els.feedbackImageTrigger.classList.remove('border-teal-400', 'text-teal-600');
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) addFeedbackImages(els, files);
  });
}

// Add image File objects to the in-memory list and re-render the previews.
function addFeedbackImages(els, fileList) {
  const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
  if (!files.length) return;
  files.forEach((file) => {
    feedbackImages.push({ file, url: URL.createObjectURL(file) });
  });
  renderFeedbackImagePreviews(els);
}

// Remove a single attached image (by index), revoking its object URL.
function removeFeedbackImage(els, index) {
  const entry = feedbackImages[index];
  if (!entry) return;
  try {
    URL.revokeObjectURL(entry.url);
  } catch {
    // ignore
  }
  feedbackImages.splice(index, 1);
  renderFeedbackImagePreviews(els);
}

// Clear all attached images and revoke their object URLs to avoid leaks.
function clearFeedbackImages(els) {
  feedbackImages.forEach((entry) => {
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // ignore
    }
  });
  feedbackImages = [];
  if (els?.feedbackImagePreview) els.feedbackImagePreview.innerHTML = '';
}

// Render thumbnail previews with a per-thumbnail remove button.
function renderFeedbackImagePreviews(els) {
  const container = els?.feedbackImagePreview;
  if (!container) return;
  container.innerHTML = '';
  feedbackImages.forEach((entry, index) => {
    const wrap = document.createElement('div');
    wrap.className = 'relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 bg-gray-50';

    const img = document.createElement('img');
    img.src = entry.url;
    img.alt = entry.file?.name || 'image';
    img.className = 'w-full h-full object-cover';
    wrap.appendChild(img);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'absolute top-0 right-0 bg-black/60 hover:bg-black/80 text-white w-5 h-5 flex items-center justify-center text-xs rounded-bl-lg focus:outline-none';
    removeBtn.setAttribute('aria-label', t('feedbackModal.imageRemove'));
    removeBtn.title = t('feedbackModal.imageRemove');
    removeBtn.innerHTML = '<i class="fas fa-times"></i>';
    removeBtn.addEventListener('click', () => removeFeedbackImage(els, index));
    wrap.appendChild(removeBtn);

    container.appendChild(wrap);
  });
}

// `opts` (all optional): { category, draft, context } — a caller such as the
// question report pre-selects the category and attaches its context.
function openFeedbackModal(els, opts = {}) {
  if (!els.feedbackModal) return;
  feedbackContext = opts?.context || null;
  if (els.feedbackTextarea) {
    els.feedbackTextarea.maxLength = feedbackMaxLength();
    els.feedbackTextarea.value = String(opts?.draft || '').slice(0, feedbackMaxLength());
  }
  if (els.feedbackCategorySelect) {
    els.feedbackCategorySelect.value = 'general';
    if (opts?.category) els.feedbackCategorySelect.value = opts.category;
    if (!els.feedbackCategorySelect.value) els.feedbackCategorySelect.value = 'general';
  }
  pulseOnFeedbackOpen({ context: feedbackContext });
  els.feedbackMessage?.classList?.add('hidden');
  els.feedbackCopyBtn?.classList.add('hidden');
  if (els.feedbackWebsite) els.feedbackWebsite.value = '';
  feedbackOpenedAt = Date.now();
  // Start every session with a clean image list (revokes any stale URLs).
  clearFeedbackImages(els);
  updateFeedbackCharCount(els);
  openModal(els.feedbackModal);
  setTimeout(() => els.feedbackTextarea?.focus(), 0);
}

function updateFeedbackCharCount(els) {
  if (!els.feedbackCharCount || !els.feedbackTextarea) return;
  const len = (els.feedbackTextarea.value || '').length;
  const max = feedbackMaxLength();
  els.feedbackCharCount.textContent = `${len} / ${max}`;
  els.feedbackCharCount.classList.toggle('text-orange-500', len > max * 0.95);
  els.feedbackCharCount.classList.toggle('text-gray-400', len <= max * 0.95);
}

// Compose the plain-text copy of the draft (category + text) for the copy
// fallback. The category is interpolated before the user-controlled text so a
// literal `{{...}}` inside the feedback is never re-scanned by t().
function composeFeedbackCopyText({ text, category }) {
  const feedbackText = String(text).slice(0, FEEDBACK_MAX_LENGTH);
  const categoryLabel = t(`feedbackModal.categories.${feedbackCategoryI18nKey(category)}`);
  return t('feedbackModal.copyBody', { category: categoryLabel, text: feedbackText });
}

// Copy the composed draft to the clipboard (fallback when sending fails).
function copyFeedbackText(els) {
  const draft = readFeedbackDraft(els);
  if (!draft) return;
  copyTextToClipboard(composeFeedbackCopyText(draft))
    .then((ok) => {
      showInlineMessage(
        els.feedbackMessage,
        t(ok ? 'feedbackModal.copied' : 'feedbackModal.copyFailed'),
        ok ? 'text-teal-600' : 'text-red-600',
      );
    })
    .catch(() => {
      showInlineMessage(els.feedbackMessage, t('feedbackModal.copyFailed'), 'text-red-600');
    });
}

// Read and validate the draft. Shows the validation message and returns null
// when the draft cannot be sent.
function readFeedbackDraft(els) {
  const text = String(els.feedbackTextarea?.value || '').trim();
  const category = String(els.feedbackCategorySelect?.value || 'general');

  if (!text) {
    showInlineMessage(els.feedbackMessage, t('feedbackModal.validationEmpty'), 'text-red-600');
    return null;
  }
  if (text.length > feedbackMaxLength()) {
    showInlineMessage(els.feedbackMessage, t('feedbackModal.validationLength'), 'text-red-600');
    return null;
  }
  return { text, category };
}

// #162 / #247: one submit always goes to the feedback backend, which stores the
// feedback in DynamoDB and files the GitHub issue itself. Nothing opens a new
// window or leaves the page; without a configured backend we show an error and
// offer the copy fallback instead.
async function submitFeedback(els) {
  if (feedbackSending) return;
  const draft = readFeedbackDraft(els);
  if (!draft) return;
  const { text, category } = draft;

  if (!isFeedbackApiEnabled()) {
    showFeedbackSendError(els, 'disabled');
    return;
  }

  feedbackSending = true;
  if (els.feedbackSubmitBtn) els.feedbackSubmitBtn.disabled = true;
  showInlineMessage(els.feedbackMessage, t('feedbackModal.sending'), 'text-gray-600');

  // Screenshots are shrunk/re-encoded on-device (also stripping EXIF). Any
  // image beyond the limit or that cannot be encoded is skipped, and the user
  // is told so; the text is always sent.
  const encoded = await Promise.all(
    feedbackImages.slice(0, MAX_FEEDBACK_IMAGES).map((entry) => encodeFeedbackImage(entry.file)),
  );
  const images = encoded.filter(Boolean);
  const skippedImages = feedbackImages.length - images.length;

  // With a context (question report) the visitor's words come first and the
  // context follows as a quoted block; a plain submission is sent unchanged.
  const context = feedbackContext;
  const result = await sendFeedback({
    category,
    text: typeof context?.buildText === 'function' ? context.buildText(text) : text,
    lang: getLocale(),
    page: pulseFeedbackPage({ context }),
    elapsedMs: feedbackOpenedAt ? Date.now() - feedbackOpenedAt : 0,
    website: String(els.feedbackWebsite?.value || ''),
    images,
  });

  feedbackSending = false;
  if (els.feedbackSubmitBtn) els.feedbackSubmitBtn.disabled = false;

  if (!result.ok) {
    showFeedbackSendError(els, result.error);
    return;
  }

  showInlineMessage(
    els.feedbackMessage,
    t(skippedImages > 0 ? 'feedbackModal.sentImagesSkipped' : 'feedbackModal.sent', { count: skippedImages }),
    'text-teal-600',
  );
  finishFeedbackSubmission(els, { result, category, context });
}

// Show why sending failed and reveal the copy fallback. The draft is kept so
// the user can retry or copy it.
function showFeedbackSendError(els, error) {
  let key = 'feedbackModal.sendFailed';
  if (error === 'rate_limited') key = 'feedbackModal.sendRateLimited';
  else if (error === 'disabled' || error === 'paused') key = 'feedbackModal.unavailable';
  showInlineMessage(els.feedbackMessage, t(key), 'text-red-600');
  els.feedbackCopyBtn?.classList.remove('hidden');
}

// Shared tail of a successful submission: reset the draft and replace the form
// with a specific thank-you (what happens next, the capped XP, and the way to
// the "improved thanks to your feedback" panel). The dialog is no longer closed
// automatically, so the confirmation can be read at the visitor's own pace.
function finishFeedbackSubmission(els, { result, category, context } = {}) {
  if (els.feedbackTextarea) els.feedbackTextarea.value = '';
  clearFeedbackImages(els);
  updateFeedbackCharCount(els);
  els.feedbackCopyBtn?.classList.add('hidden');
  feedbackContext = null;

  // The thank-you XP (capped per week, see planPulseXp in js/pulse.js) is
  // best-effort; a failure here must never hide the confirmation above.
  try {
    pulseOnFeedbackSent({ result, category, context });
  } catch {
    // ignore — the feedback itself was already sent
  }
}

// Map a feedback category <option> value to its i18n category label key under
// feedbackModal.categories.*. Falls back to 'general'.
function feedbackCategoryI18nKey(category) {
  const map = {
    general: 'general',
    resource_request: 'resources',
    feature_request: 'feature',
    bug_report: 'bug',
    ai_quality: 'aiQuality',
    ui_ux: 'ui',
    other: 'other',
  };
  return map[String(category || '')] || 'general';
}

// --- Modals + AI actions ---
function openSettingsModal(els) {
  const geminiKey = getApiKey();
  if (geminiKey) els.apiKeyInput.value = geminiKey;
  const openaiKey = getOpenAiApiKey();
  if (openaiKey && els.openaiKeyInput) els.openaiKeyInput.value = openaiKey;
  els.settingsMessage.classList.add('hidden');
  reflectProviderUi(els);
  openModal(els.settingsModal);
}

// --- Cross-resource search (issue #189) ---

/**
 * Lazily-built, memoized resource index. Built once on first search so we
 * never pay the flattening cost unless the user actually opens the search UI.
 * @type {import('./resourceSearch.js').ResourceRecord[] | null}
 */
let resourceSearchIndex = null;

/** Build (or reuse) the memoized resource index. */
function getResourceSearchIndex() {
  if (!resourceSearchIndex) {
    resourceSearchIndex = buildResourceIndex();
  }
  return resourceSearchIndex;
}

/**
 * Lazily-built, memoized exam-guide keyword catalog (issue #209). The catalog is
 * the durable, model-independent list of "which AWS services/concepts matter" per
 * exam guide (e.g. Amazon QuickSight / Amazon Q), used to augment HyDE expanded
 * terms so newer services the LLM was not trained on still surface in AI search.
 * @type {string[] | null}
 */
let examKeywordCatalog = null;

/** Build (or reuse) the memoized exam-guide keyword catalog. */
function getExamKeywordCatalog() {
  if (!examKeywordCatalog) {
    examKeywordCatalog = buildExamKeywordCatalog();
  }
  return examKeywordCatalog;
}

/**
 * Pick the locale-aware value from a plain/JP title pair, falling back to
 * whichever is non-empty so a breadcrumb never renders blank.
 * @param {string} plain - English/plain field.
 * @param {string} jp - Japanese field.
 * @returns {string}
 */
function localizedRecordText(plain, jp) {
  if (getLocale() === 'ja') return jp || plain || '';
  return plain || jp || '';
}

/** Build the "examCode › section [› task]" breadcrumb for a search record. */
function buildResourceBreadcrumb(record) {
  const parts = [];
  if (record.examCode) parts.push(record.examCode);
  const section = localizedRecordText(record.stepTitle, record.stepJpTitle);
  if (section) parts.push(section);
  if (record.taskId) {
    const task = localizedRecordText(record.taskTitle, record.taskJpTitle);
    if (task) parts.push(task);
  }
  return parts.join(' › ');
}

/** Render a single search-hit card in the existing resource-card style. */
function renderResourceSearchCard(record) {
  const title = getLocale() === 'en' && record.titleEn ? record.titleEn : record.title;
  const note = getLocale() === 'en' && record.noteEn ? record.noteEn : record.note;
  const url = getLocale() === 'en' && record.urlEn ? record.urlEn : record.url;

  const titleSafe = escapeHtml(title);
  const urlSafe = escapeHtml(url);
  const breadcrumbSafe = escapeHtml(buildResourceBreadcrumb(record));
  const iconSafe = record.iconClass
    ? `<i class="${escapeHtml(record.iconClass)} ${escapeHtml(record.iconColorClass || '')}"></i>`
    : '';
  const recommendBadge = record.recommend
    ? `<span class="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"><i class="fas fa-star mr-1"></i>${escapeHtml(getLocale() === 'ja' ? 'おすすめ' : 'Recommended')}</span>`
    : '';
  const noteHtml = note
    ? `<div class="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1"><i class="fas fa-info-circle text-gray-400"></i><span>${escapeHtml(note)}</span></div>`
    : '';

  return `
    <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border border-gray-100 dark:border-gray-700">
      <div class="flex items-start justify-between gap-3">
        <a data-xp-link="resource" href="${urlSafe}" target="_blank" rel="noopener noreferrer" class="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline flex items-start gap-2 group">
          ${iconSafe}
          <span>${titleSafe}</span>
          <i class="fas fa-external-link-alt text-xs text-gray-400 group-hover:text-blue-500 mt-1"></i>
        </a>
        ${recommendBadge}
      </div>
      <div class="text-[11px] text-gray-400 dark:text-gray-500 mt-1">${breadcrumbSafe}</div>
      ${noteHtml}
    </div>
  `;
}

/** Populate the exam <select> once from the public exam list. */
function populateResourceSearchExams(els, exams) {
  const select = els.resourceSearchExam;
  if (!select || select.dataset.populated === 'true') return;
  const list = Array.isArray(exams) ? exams : [];
  const options = list
    .filter((exam) => exam && exam.id)
    .map((exam) => {
      const code = escapeHtml(String(exam.code || ''));
      const title = escapeHtml(String(exam.title || ''));
      const label = code ? `${code} — ${title}` : title;
      return `<option value="${escapeHtml(String(exam.id))}">${label}</option>`;
    })
    .join('');
  // Keep the existing "All exams" option (index 0), append the rest.
  select.insertAdjacentHTML('beforeend', options);
  select.dataset.populated = 'true';
}

/**
 * HyDE query expansion (#201): turn a vague natural-language query into a small
 * set of concrete AWS service names / keywords so the local resource index can
 * be searched even when the raw query matches nothing.
 *
 * The AI call lives here (in the UI layer, next to the other AI-search wiring);
 * only the pure union/dedupe merge of the expanded terms lives in the testable
 * `searchResourcesMulti` helper in `js/resourceSearch.js`. The prompt keeps the
 * grounding discipline of the ranking step: it asks only for real AWS service
 * names / keywords and never for URLs.
 *
 * @param {string} query - the user's (possibly vague) query.
 * @returns {Promise<string[]>} up to ~8 concrete AWS service names / keywords.
 *   Returns [] if no key, the call fails, or nothing usable is parsed — callers
 *   fall back to a plain keyword search on the raw query in that case.
 */
async function expandQueryToAwsKeywords(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (!getApiKey() && !getOpenAiApiKey()) return [];

  const systemPrompt = [
    'You expand a learner\'s vague query about AWS into concrete search keywords.',
    'Given the query, imagine which AWS certification study topics answer it, then output the concrete AWS service names and keywords that would appear in matching documentation (this is HyDE: hypothesise the answer, then extract its keywords).',
    'Rules you MUST follow:',
    '- Output ONLY a comma-separated list of concrete AWS service names / keywords (e.g. "Amazon SageMaker, Amazon Bedrock, Amazon Comprehend").',
    '- Prefer official AWS service names. Do not invent services that do not exist.',
    '- Output at most 8 keywords. No sentences, no URLs, no numbering, no extra text.',
  ].join('\n');
  const userPrompt = `Query: ${q}`;

  let raw = '';
  try {
    raw = await callAi({ userPrompt, systemPrompt, onRequireApiKey: () => {} });
  } catch {
    return [];
  }
  return parseExpandedKeywords(raw);
}

/**
 * Parse the model's keyword-expansion output into a clean, deduped term list.
 * Tolerant of models that return a comma-separated line, a bulleted/numbered
 * list, or a mix. Pure string logic (no DOM); kept next to its only caller.
 * @param {string} raw - the raw model text.
 * @returns {string[]} deduped, trimmed keywords (max 8).
 */
function parseExpandedKeywords(raw) {
  const text = String(raw || '');
  if (!text.trim()) return [];
  // Split on commas and newlines; strip common list markers / surrounding punctuation.
  const parts = text
    .split(/[\n,;、]+/)
    .map((p) => p.replace(/^[\s*\-–—•]+/, '').replace(/^\d+[.)]\s*/, '').replace(/["'`.]+$/, '').trim())
    .filter(Boolean);
  const seen = new Set();
  const terms = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(part);
    if (terms.length >= 8) break;
  }
  return terms;
}

function wireResourceSearchHandlers({ els, exams }) {
  if (!els.resourceSearchBtn || !els.resourceSearchModal) return;

  const setStatus = (text) => {
    if (els.resourceSearchStatus) els.resourceSearchStatus.textContent = text || '';
  };

  const hideAiAnswer = () => {
    if (els.resourceSearchAiAnswer) els.resourceSearchAiAnswer.classList.add('hidden');
    if (els.resourceSearchAiAnswerBody) els.resourceSearchAiAnswerBody.innerHTML = '';
  };

  /**
   * Run the keyword search and render results. Returns the matched records so
   * the AI path can reuse them as grounding candidates.
   * @returns {import('./resourceSearch.js').ResourceRecord[]}
   */
  const runKeywordSearch = () => {
    const query = String(els.resourceSearchInput?.value || '').trim();
    const examId = String(els.resourceSearchExam?.value || '').trim() || undefined;
    if (!els.resourceSearchResults) return [];

    if (!query) {
      els.resourceSearchResults.innerHTML = '';
      setStatus(t('search.emptyQuery'));
      return [];
    }

    const index = getResourceSearchIndex();
    const results = searchResources(index, query, { examId });

    if (results.length === 0) {
      els.resourceSearchResults.innerHTML = '';
      setStatus(t('search.noResults'));
      return [];
    }

    els.resourceSearchResults.innerHTML = results.map(renderResourceSearchCard).join('');
    setStatus(t('search.resultsCount', { count: results.length }));
    return results;
  };

  // Open modal from the header button or the prominent dashboard search entry
  // (#201). Both reuse the same modal wiring; populate the exam select once.
  const openResourceSearch = () => {
    populateResourceSearchExams(els, exams);
    openModal(els.resourceSearchModal);
    els.resourceSearchInput?.focus();
  };
  els.resourceSearchBtn.addEventListener('click', openResourceSearch);
  els.dashboardSearchBtn?.addEventListener('click', openResourceSearch);

  // Keyword search: button click.
  els.resourceSearchGoBtn?.addEventListener('click', () => {
    hideAiAnswer();
    runKeywordSearch();
  });

  // Keyword search: Enter key in the input (ignore IME composition).
  els.resourceSearchInput?.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key !== 'Enter') return;
    e.preventDefault();
    hideAiAnswer();
    runKeywordSearch();
  });

  // AI search (HyDE — Hypothetical Document Embeddings, #201): a vague query
  // like "分析用のAIサービス" matches no keyword, so a keyword-first flow used
  // to return nothing and the AI never ran. Instead we first ask the model to
  // expand the vague query into concrete AWS service names / keywords, then
  // keyword-search the local index with each expanded term (union + dedupe),
  // and finally ask the model to rank/recommend strictly from that candidate
  // list. Direct keyword hits on the original query are unioned in too so we
  // never regress on queries that already matched.
  els.resourceSearchAiBtn?.addEventListener('click', async () => {
    hideAiAnswer();
    const query = String(els.resourceSearchInput?.value || '').trim();
    if (!query) {
      setStatus(t('search.emptyQuery'));
      return;
    }

    const examId = String(els.resourceSearchExam?.value || '').trim() || undefined;

    // No API key → keyword-only fallback with a localized notice. We check
    // keys directly so we can keep keyword results visible and avoid opening
    // the settings modal on top of the search modal. Matches prior behavior:
    // show whatever plain keyword search finds, then the needs-key notice.
    if (!getApiKey() && !getOpenAiApiKey()) {
      runKeywordSearch();
      setStatus(t('search.aiNeedsKey'));
      return;
    }

    setStatus(t('search.aiSearching'));

    const index = getResourceSearchIndex();

    // Step 1 (HyDE): expand the (possibly vague) query into concrete AWS
    // service names / keywords via the model, then union-search the local
    // index across those terms. This makes vague queries yield candidates.
    let candidates = [];
    // Terms actually searched (raw query + HyDE expansion + exam-guide catalog).
    // Kept in this scope so grounding candidate selection can score against the
    // SAME augmented term set, not just the raw query (#209 v1 review item 4).
    let augmentedTerms = [query];
    try {
      const expandedTerms = await expandQueryToAwsKeywords(query);
      // Always include the raw query as one term so exact keyword hits are kept.
      const baseTerms = [query, ...expandedTerms];
      // issue #209: fold in exam-guide catalog services relevant to the query so
      // newer services the model may omit (the "Quick" → Amazon QuickSight / Amazon Q
      // litmus test) still surface. augmentTermsWithCatalog is pure/unit-tested and
      // guards over-matching short tokens (e.g. bare "Amazon Q") per the v1 review.
      augmentedTerms = augmentTermsWithCatalog(baseTerms, getExamKeywordCatalog());
      candidates = searchResourcesMulti(index, augmentedTerms, { examId });
    } catch {
      candidates = [];
      augmentedTerms = [query];
    }

    // Fallback: if expansion produced nothing (e.g. AI call failed or returned
    // no usable terms), fall back to a plain keyword search on the raw query.
    if (candidates.length === 0) {
      candidates = searchResources(index, query, { examId });
    }

    // Render the merged candidate list (same card renderer as keyword search)
    // so the user always sees concrete resources, not just the AI prose.
    if (els.resourceSearchResults) {
      if (candidates.length === 0) {
        els.resourceSearchResults.innerHTML = '';
        setStatus(t('search.noResults'));
        return;
      }
      els.resourceSearchResults.innerHTML = candidates.map(renderResourceSearchCard).join('');
    }

    // Bound the prompt size: only the top candidates are sent as grounding.
    // Select by match relevance (not the recommend-first display order) so a
    // strong keyword hit is never dropped from the model's view just because
    // it sits past the cap in the display ordering (#189 review item 2).
    const AI_CANDIDATE_CAP = 40;
    // Score against the AUGMENTED term set (raw query + HyDE + catalog), not the raw
    // query, so a resource pulled in ONLY via a catalog term (e.g. a QuickSight doc
    // for a query lacking "quick") still scores > 0 and reaches the model instead of
    // being evicted past the cap (#209 v1 review item 4).
    const scoringQuery = buildAugmentedScoringQuery(augmentedTerms);
    const grounding = selectAiCandidates(candidates, scoringQuery, AI_CANDIDATE_CAP).map((r, i) => {
      const title = getLocale() === 'en' && r.titleEn ? r.titleEn : r.title;
      const url = getLocale() === 'en' && r.urlEn ? r.urlEn : r.url;
      return `${i + 1}. ${title} | ${buildResourceBreadcrumb(r)} | ${url}`;
    }).join('\n');

    const localeName = getLocale() === 'ja' ? 'Japanese' : 'English';
    const trusted = (AI_RELIABILITY_CONFIG?.trustedSourceDomains || []).join(', ');
    const systemPrompt = [
      'You help learners find the most relevant AWS certification study resources.',
      'You are given a fixed CANDIDATE LIST of resources (title | location | URL).',
      'Rules you MUST follow:',
      '- Recommend and rank ONLY resources from the CANDIDATE LIST. Never invent or guess URLs or titles.',
      '- Only cite URLs exactly as they appear in the list. Prefer official sources such as: ' + trusted + '.',
      '- If nothing in the list fits, say so plainly instead of inventing anything.',
      `- Answer in ${localeName}, concisely, as a short ranked list with one-line reasons.`,
    ].join('\n');
    const userPrompt = `Query: ${query}\n\nCANDIDATE LIST:\n${grounding}`;

    let answer = '';
    try {
      answer = await callAiStream({
        userPrompt,
        systemPrompt,
        onRequireApiKey: () => { setStatus(t('search.aiNeedsKey')); },
        onTextDelta: () => {},
      });
      if (includesMessage(answer, 'errors.streamingUnsupported')) {
        answer = await callAi({
          userPrompt,
          systemPrompt,
          onRequireApiKey: () => { setStatus(t('search.aiNeedsKey')); },
        });
      }
    } catch {
      try {
        answer = await callAi({
          userPrompt,
          systemPrompt,
          onRequireApiKey: () => { setStatus(t('search.aiNeedsKey')); },
        });
      } catch {
        answer = null;
      }
    }

    if (!answer) {
      // onRequireApiKey already set the needs-key status when no key; otherwise
      // show a generic error. Keyword results stay visible in both cases.
      if (getApiKey() || getOpenAiApiKey()) setStatus(t('search.aiError'));
      return;
    }

    if (els.resourceSearchAiAnswer && els.resourceSearchAiAnswerBody) {
      const rendered = renderMarkdownToSafeHtml(String(answer));
      // Fall back to escaped plain text if the markdown/DOMPurify path is
      // unavailable, so we never inject unsanitized HTML.
      els.resourceSearchAiAnswerBody.innerHTML = rendered && rendered.usedMarkdown && rendered.html
        ? rendered.html
        : escapeHtml(String(answer)).replace(/\n/g, '<br>');
      els.resourceSearchAiAnswer.classList.remove('hidden');
    }
    setStatus(t('search.resultsCount', { count: candidates.length }));
  });
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const modalReturnStack = [];

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) =>
    !el.hasAttribute('disabled') &&
    el.getAttribute('aria-hidden') !== 'true' &&
    (el.offsetParent !== null || el === document.activeElement)
  );
}

function ensureModalSemantics() {
  document.querySelectorAll('.modal').forEach((modal, index) => {
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('tabindex', '-1');
    const heading = modal.querySelector('h1, h2, h3, h4');
    if (heading) {
      if (!heading.id) heading.id = `modalTitle${index + 1}`;
      modal.setAttribute('aria-labelledby', heading.id);
    } else if (!modal.getAttribute('aria-label')) {
      modal.setAttribute('aria-label', modal.id || 'Dialog');
    }
  });
}

function initAccessibility() {
  if (document.documentElement.dataset.a11yReady === 'true') return;
  document.documentElement.dataset.a11yReady = 'true';
  ensureModalSemantics();

  document.querySelectorAll('[data-close-modal]').forEach((button) => {
    if (button.getAttribute('aria-label') || button.textContent.trim()) return;
    button.setAttribute('aria-label', getLocale() === 'ja' ? '閉じる' : 'Close');
  });

  const modeGroup = document.getElementById('quizModeCards');
  if (modeGroup) {
    modeGroup.setAttribute('role', 'radiogroup');
    modeGroup.setAttribute('aria-label', getLocale() === 'ja' ? 'クイズモード' : 'Quiz mode');
    modeGroup.querySelectorAll('.quiz-mode-card').forEach((card) => {
      card.setAttribute('role', 'radio');
    });
  }

  const sidebarToggle = document.getElementById('sidebarToggleBtn');
  if (sidebarToggle) sidebarToggle.setAttribute('aria-controls', 'examSidebar');

  document.addEventListener('keydown', (event) => {
    const openModals = Array.from(document.querySelectorAll('.modal'))
      .filter((modal) => modal.style.display === 'block');
    const modal = openModals[openModals.length - 1];
    if (!modal) return;

    if (event.key === 'Escape') {
      if (modal.getAttribute('data-locked') === 'true') return;
      event.preventDefault();
      // Go through the dialog's own close button so Escape runs the same cleanup
      // as a click (the quiz dialog stops its timer and session there).
      const closeButton = modal.querySelector(`[data-close-modal="${modal.id}"]`);
      if (closeButton) closeButton.click();
      else closeModal(modal);
      return;
    }

    if (event.key !== 'Tab') return;
    const focusable = getFocusableElements(modal);
    if (!focusable.length) {
      event.preventDefault();
      modal.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !modal.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !modal.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  });
}

function openModal(modalEl) {
  if (!modalEl) return;
  const alreadyOpen = modalEl.style.display === 'block';
  if (!alreadyOpen) {
    modalReturnStack.push({ modal: modalEl, trigger: document.activeElement });
  }
  modalEl.style.display = 'block';
  const focusable = getFocusableElements(modalEl);
  (focusable[0] || modalEl).focus({ preventScroll: true });
}

function closeModal(modalEl) {
  if (!modalEl) return;
  const wasOpen = modalEl.style.display === 'block';
  modalEl.style.display = 'none';
  // Per-modal teardown so closing via the X button, Cancel button, backdrop,
  // or a programmatic close all run the same cleanup. The feedback modal holds
  // attached-image object URLs that must be revoked on every close path, not
  // just on the next open. Otherwise cancelling with images attached leaks
  // them until the modal is reopened (#81).
  if (modalEl?.id === 'feedbackModal') {
    clearFeedbackImages({ feedbackImagePreview: document.getElementById('feedbackImagePreview') });
  }
  if (!wasOpen) return;
  const index = modalReturnStack.map((entry) => entry.modal).lastIndexOf(modalEl);
  if (index === -1) return;
  const [{ trigger }] = modalReturnStack.splice(index, 1);
  if (trigger && typeof trigger.focus === 'function' && trigger.isConnected) {
    trigger.focus({ preventScroll: true });
  }
}

// --- AI Provider UI ---
function wireAiProviderSwitch(els) {
  if (!els.aiProviderSwitch) return;
  els.aiProviderSwitch.querySelectorAll('button[data-provider]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const provider = btn.dataset.provider;
      setAiProvider(provider);
      reflectProviderUi(els);
    });
  });
}

function reflectProviderUi(els) {
  const provider = getAiProvider();

  // Highlight active toggle button
  if (els.aiProviderSwitch) {
    els.aiProviderSwitch.querySelectorAll('button[data-provider]').forEach((btn) => {
      const isActive = btn.dataset.provider === provider;
      btn.classList.toggle('bg-blue-600', isActive);
      btn.classList.toggle('text-white', isActive);
      btn.classList.toggle('bg-white', !isActive);
      btn.classList.toggle('text-gray-600', !isActive);
      btn.classList.toggle('hover:bg-gray-100', !isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  // Show/hide relevant key sections (both always visible, but active one gets highlight)
  if (els.geminiKeySection) {
    els.geminiKeySection.classList.toggle('opacity-40', provider !== 'gemini');
  }
  if (els.openaiKeySection) {
    els.openaiKeySection.classList.toggle('opacity-40', provider !== 'openai');
  }
}

// --- Theme (Dark Mode) ---
function applyTheme() {
  const effective = getEffectiveTheme();
  if (effective === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

function reflectThemeToggleIcon(els) {
  if (!els.themeToggleIcon) return;
  const current = getTheme();
  // Update icon: sun for light, moon for dark, laptop for system
  // Use setAttribute because Font Awesome may replace <i> with <svg> (SVG className is read-only)
  const newClass = current === 'dark'
    ? 'fas fa-moon text-yellow-300 group-hover:text-yellow-200'
    : current === 'light'
      ? 'fas fa-sun text-yellow-300 group-hover:text-yellow-200'
      : 'fas fa-laptop text-gray-300 group-hover:text-white';
  els.themeToggleIcon.setAttribute('class', newClass);
}

function wireThemeSwitch(els) {
  if (!els.themeToggleBtn) return;

  // Cycle through: light → dark → system → light ...
  // Skip states that produce the same visual result as the current effective theme
  els.themeToggleBtn.addEventListener('click', () => {
    const current = getTheme();
    const effectiveBefore = getEffectiveTheme();
    let next;
    if (current === 'light') {
      next = 'dark';
    } else if (current === 'dark') {
      next = 'system';
    } else {
      // 'system' — skip to the opposite of what system currently shows
      next = effectiveBefore === 'dark' ? 'light' : 'dark';
    }
    setTheme(next);
    applyTheme();
    reflectThemeToggleIcon(els);
  });

  // Listen for OS theme changes (relevant when preference is 'system')
  if (typeof window !== 'undefined' && window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getTheme() === 'system') {
        applyTheme();
      }
    });
  }
}

function showAiModal(els, title, isLoading) {
  els.modalTitle.textContent = title;
  openModal(els.aiModal);

  // Always reset quiz interactive area on new modal open
  if (els.quizArea) els.quizArea.classList.add('hidden');
  if (els.quizResult) els.quizResult.classList.add('hidden');
  if (els.quizNextBtn) els.quizNextBtn.classList.add('hidden');

  if (isLoading) {
    els.modalLoading.classList.remove('hidden');
    els.modalContent.textContent = '';
    els.modalContent.innerHTML = '';
    if (els.modalContent?.dataset) {
      delete els.modalContent.dataset.aiCopyText;
    }
    resetAiCopyButton(els);
    if (els.aiRetryBtn) {
      els.aiRetryBtn.disabled = true;
      els.aiRetryBtn.classList.add('opacity-60', 'cursor-not-allowed');
    }
  }
}

/**
 * Extract distinct AWS official documentation URLs (https://docs.aws.amazon.com/...)
 * from a text blob, preserving first-seen order and de-duplicating.
 */
function extractAwsDocUrls(text) {
  const urls = [];
  const seen = new Set();
  const re = /https:\/\/docs\.aws\.amazon\.com\/[^\s<>()"'`）】」、。]+/g;
  const source = String(text ?? '');
  let match;
  while ((match = re.exec(source)) !== null) {
    // Trim trailing punctuation that commonly abuts a URL in prose.
    const url = match[0].replace(/[.,;:!?]+$/, '');
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

/**
 * Render a distinct "Sources / 出典" block listing AWS official documentation
 * citations found in the quiz explanation. Built entirely from DOM nodes with
 * textContent + href (no raw innerHTML of untrusted strings) to avoid XSS.
 * Idempotent: any previously rendered block in the container is removed first.
 */
function renderQuizSources(container, explanation) {
  if (!container) return;
  // Remove any prior sources block (re-render on each new question).
  container.querySelector('[data-quiz-sources]')?.remove();

  const urls = extractAwsDocUrls(explanation);
  if (urls.length === 0) return;

  const wrap = document.createElement('div');
  wrap.setAttribute('data-quiz-sources', '');
  wrap.className = 'mt-3 pt-3 border-t border-gray-200';

  const heading = document.createElement('div');
  heading.className = 'text-xs font-bold text-gray-500 uppercase tracking-wide mb-1';
  heading.textContent = t('quiz.sourcesLabel');
  wrap.appendChild(heading);

  const list = document.createElement('ul');
  list.className = 'space-y-1';
  for (const url of urls) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = url;
    a.textContent = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'text-xs text-blue-700 hover:underline break-all';
    li.appendChild(a);
    list.appendChild(li);
  }
  wrap.appendChild(list);
  container.appendChild(wrap);
}

function updateAiModalContent(els, text) {
  els.modalLoading.classList.add('hidden');
  if (els.aiRetryBtn) {
    els.aiRetryBtn.disabled = false;
    els.aiRetryBtn.classList.remove('opacity-60', 'cursor-not-allowed');
  }

  const disclaimer = t('aiDisclaimer');

  const baseText = String(text ?? '');
  const shouldAppend = baseText && !baseText.includes(disclaimer.slice(0, 20));
  const md = shouldAppend ? `${baseText}\n\n---\n\n> ${disclaimer.replaceAll('\n', '\n> ')}` : baseText;

  if (els.modalContent?.dataset) {
    els.modalContent.dataset.aiCopyText = md;
  }
  setAiCopyButtonEnabled(els, Boolean(md.trim()));

  const { html, usedMarkdown } = renderMarkdownToSafeHtml(md);
  if (usedMarkdown) {
    els.modalContent.innerHTML = html;
    // Ensure links open safely in a new tab
    els.modalContent.querySelectorAll('a').forEach((a) => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
    return;
  }

  // Fallback: plain text
  els.modalContent.textContent = shouldAppend ? `${baseText}\n\n---\n${disclaimer}` : baseText;
}

function updateAiModalContentStreaming(els, partialText) {
  // While streaming, keep it simple (plain text). We'll render Markdown + disclaimer once the stream completes.
  els.modalLoading.classList.add('hidden');
  const t = String(partialText ?? '');
  els.modalContent.textContent = t;
  if (els.modalContent?.dataset) {
    els.modalContent.dataset.aiCopyText = t;
  }
  setAiCopyButtonEnabled(els, Boolean(t.trim()));
}

/**
 * Progress feedback while an interactive quiz is being generated (issue #166).
 *
 * Quiz responses are a JSON contract, not prose, so the partial stream must
 * never be shown to the user. The loading indicator stays visible and only a
 * localized "generating" message plus the received character count is updated.
 */
function updateQuizGenerationProgress(els, partialText) {
  const received = String(partialText ?? '').length;
  els.modalLoading?.classList.remove('hidden');
  if (els.modalContent) {
    els.modalContent.textContent = '';
  }
  if (els.modalContent?.dataset) {
    delete els.modalContent.dataset.aiCopyText;
  }
  setAiCopyButtonEnabled(els, false);

  if (els.modalLoadingText) {
    els.modalLoadingText.textContent = received > 0
      ? t('quiz.generatingProgress', { chars: String(received) })
      : t('quiz.generating');
  }
}

async function explainTerm({ els, exam, term, taskContext }) {
  if (!getApiKey() && !getOpenAiApiKey()) {
    openSettingsModal(els);
    return;
  }

  const providerLabel = getActiveProviderLabel();
  showAiModal(els, `${getLocale() === 'ja' ? '用語解説' : 'Explain'}: ${term}`, true);

  if (getLocale() === 'en') {
    const systemPrompt =
      `You are explaining an AWS/technical term to a beginner studying for ${exam.code} (${exam.shortLabel}). ` +
      `Do not just give a dictionary definition — use concrete examples and analogies so the concept truly clicks for a newcomer. ` +
      `Output in Markdown with clear headings and bullet points for readability. ` +
      `When you introduce a new term that a beginner might not know, add a brief inline clarification in parentheses (5–15 words), ` +
      `or collect them in a "Mini-Glossary" section at the end.\n\n` +
      `[Reliability rules]\n` +
      `- Base your explanation only on information found in AWS official documentation.\n` +
      `- Do not include speculation or uncertain information. If you are unsure, say "Please refer to the official documentation".\n` +
      `- End your explanation with a "📚 References" section listing 1–3 relevant official AWS documentation URLs.`;

    const contextPrompt = taskContext
      ? `\n\n[Task context]\n${taskContext}`
      : '';

    const userPrompt = `Term: "${term}" in the context of AWS.`;

    let response = await callAiStream({
      userPrompt,
      systemPrompt: systemPrompt + contextPrompt,
      onRequireApiKey: () => openSettingsModal(els),
      onTextDelta: (_delta, fullText) => updateAiModalContentStreaming(els, fullText),
    });

    // Fallback to non-streaming when the runtime doesn't support streams/SSE.
    if (includesMessage(response, 'errors.streamingUnsupported')) {
      response = await callAi({
        userPrompt,
        systemPrompt: systemPrompt + contextPrompt,
        onRequireApiKey: () => openSettingsModal(els),
      });
    }

    if (response) updateAiModalContent(els, response);
    return isSuccessfulAiResponse(response);
  }

  const systemPrompt =
    `${exam.code}（${exam.shortLabel}）の初学者に向けて、` +
    `指定されたAWS/技術用語を「腹落ち」するように解説してください。辞書的な定義の丸写しではなく、` +
    `具体的な説明を心がけて、初心者でも納得して理解できるようにしてください。` +
    `出力はMarkdownで、見出しと箇条書きを使って読みやすくしてください。` +
    `また、説明の中で新しい用語（初学者がつまずきやすい関連用語）を出す場合は、` +
    `初出に短い補足（括弧で5〜15字程度）を付けるか、最後に「ミニ用語集」で必ず説明してください。\n\n` +
    `【信頼性ルール】\n` +
    `- AWS公式ドキュメントに記載がある情報のみに基づいて説明してください。\n` +
    `- 推測や不確実な情報は含めないでください。分からない場合は「公式ドキュメントを参照してください」と明示してください。\n` +
    `- 解説の最後に「📚 参考ドキュメント」セクションを設け、関連するAWS公式ドキュメントのURLを1〜3件記載してください。`;

  const contextPrompt = taskContext
    ? `\n\n【タスク文脈】\n${taskContext}`
    : '';

  const userPrompt = `用語: 「${term}」について、「AWS」の文脈で解説してください。`;

  let response = await callAiStream({
    userPrompt,
    systemPrompt: systemPrompt + contextPrompt,
    onRequireApiKey: () => openSettingsModal(els),
    onTextDelta: (_delta, fullText) => updateAiModalContentStreaming(els, fullText),
  });

  // Fallback to non-streaming when the runtime doesn't support streams/SSE.
  if (includesMessage(response, 'errors.streamingUnsupported')) {
    response = await callAi({
      userPrompt,
      systemPrompt: systemPrompt + contextPrompt,
      onRequireApiKey: () => openSettingsModal(els),
    });
  }

  if (response) updateAiModalContent(els, response);
  return isSuccessfulAiResponse(response);
}

async function generateQuiz({ els, exam, taskTitle, taskId, taskContext, session, isDashboardQuiz, domainId, onQuestionGenerated }) {
  if (!getApiKey() && !getOpenAiApiKey()) {
    openSettingsModal(els);
    return;
  }

  const config = session ? QUIZ_MODE_CONFIG[session.mode] || QUIZ_MODE_CONFIG.single : null;
  const modalTitle = config && session && session.questionCount > 1
    ? `${localizedModeLabel(config)}: ${taskTitle}`
    : `${getLocale() === 'ja' ? '模擬問題' : 'Quiz'}: ${taskTitle}`;

  showAiModal(els, modalTitle, true);

  // Hide quiz-specific UI while loading
  resetQuizUi(els);

  const systemPrompt = (session && session.mode === 'mock')
    ? buildMockQuizSystemPrompt(exam.code, exam.shortLabel, getExamLevel(session.examId))
    : buildQuizSystemPrompt(exam.code, exam.shortLabel, getExamLevel(session?.examId || exam.id));
  // One blueprint slot (#225): question type / perspective / industry vary per
  // call, and answers already given in this session must not recur.
  const task = isDashboardQuiz ? null : findExamTask(exam, taskId);
  const slot = buildExamBlueprint({ exam, count: 1, task, level: getExamLevel(session?.examId || exam.id), unitsByTask: await loadUnitsByTask(exam.id) })[0];
  // Rotate resources across the questions of a multi-question session.
  const resources = pickQuizResources(slot.task, session?.currentIndex || 0, slot.unit);
  const banned = (session?.questions || []).filter(Boolean).map(correctChoiceText);
  const userPrompt = (isDashboardQuiz
    ? buildGeneralQuizUserPrompt(exam.code, slot.domain, slot.task)
    : buildQuizUserPrompt(taskTitle, taskContext))
    + buildResourceGroundingHint(resources, { supplementary: Boolean(slot.unit) })
    + buildSlotPromptSuffix({ slot, banned })
    + buildAnswerPositionHint(slot.answerLetter);

  let response = '';

  try {
    response = await callAiStream({
      userPrompt,
      systemPrompt,
      onRequireApiKey: () => openSettingsModal(els),
      onTextDelta: (_delta, text) => {
        // The quiz contract is JSON, so never surface the partial stream (#166).
        updateQuizGenerationProgress(els, text);
      },
    });

    if (includesMessage(response, 'errors.streamingUnsupported')) {
      response = await callAi({
        userPrompt,
        systemPrompt,
        onRequireApiKey: () => openSettingsModal(els),
      });
    }
  } catch (err) {
    updateAiModalContent(els, t('errors.generic', { msg: err.message || err }));
    return false;
  }

  // Try to parse as interactive quiz first: isSuccessfulAiResponse() rejects
  // short payloads, but a valid quiz JSON can legitimately be short, and dumping
  // it verbatim is exactly the raw-JSON leak reported in #166.
  const parsed = parseQuizResponse(response);

  if (!parsed && !isSuccessfulAiResponse(response)) {
    if (looksLikeQuizJson(response)) {
      console.warn('[quiz] Unusable quiz payload:', response);
      updateAiModalContent(els, t('quiz.generateFailed'));
    } else if (response) {
      updateAiModalContent(els, response);
    }
    return false;
  }

  if (parsed) {
    parsed.domainId = domainId ?? slot.domain?.id ?? null;
    parsed.taskId = slot.task?.id ?? null;
    parsed.unitId = slot.unit?.id || slot.item || null;
    // A link from outside the resources the writer was given cannot be checked
    // here (models invent plausible documentation paths): it is removed, and the
    // curated links are appended when none of them was cited.
    parsed.explanation = withCuratedLinks(sanitizeExplanationUrls(parsed.explanation, allowedUrlsFor(slot, resources)).text, slot, resources);
    if (onQuestionGenerated) await onQuestionGenerated(parsed);
    // Render interactive quiz UI
    renderInteractiveQuiz({ els, quiz: parsed });
    return true;
  }

  // The model returned something that looks like the quiz JSON contract but we
  // could not build a quiz from it. Showing that payload verbatim dumps raw JSON
  // on the user (#166), so report a generation failure instead and keep the raw
  // text in the console for debugging.
  if (looksLikeQuizJson(response)) {
    console.warn('[quiz] Unparsable quiz payload:', response);
    updateAiModalContent(els, t('quiz.generateFailed'));
    return false;
  }

  // Fallback: show as plain markdown (old format)
  updateAiModalContent(els, response);
  return true;
}

function showQuizSummary({ els, session }) {
  if (!session) return;
  if (session.attemptId) finishAttempt(session.attemptId, { maxCombo: session.maxCombo }).catch(() => {});
  const summary = getSessionSummary(session);
  trackEvent('quiz_complete', {
    exam_id: session.examId,
    mode: session.mode,
    total: summary.total,
    accuracy_pct: Math.round(summary.accuracy * 100),
  });
  if (session.setId) {
    recordLearningEvent({ type: 'set_completed', examId: session.examId, mode: session.mode, setId: session.setId, score: summary.accuracy, total: summary.total });
  }
  const config = QUIZ_MODE_CONFIG[session.mode] || QUIZ_MODE_CONFIG.single;

  // Hide question area, show summary
  if (els.quizQuestion) els.quizQuestion.classList.add('hidden');
  if (els.quizChoices) els.quizChoices.classList.add('hidden');
  if (els.quizResult) els.quizResult.classList.add('hidden');
  if (els.quizNextBtn) els.quizNextBtn.classList.add('hidden');
  if (els.quizProgressBar) els.quizProgressBar.classList.add('hidden');

  // Emoji & title based on accuracy
  const acc = summary.accuracy;
  let emoji = '🎉';
  let title = t('quiz.complete');
  if (acc >= 0.9) { emoji = '🏆'; title = t('quiz.summaryExcellent'); }
  else if (acc >= 0.7) { emoji = '🎉'; title = t('quiz.summaryGood'); }
  else if (acc >= 0.5) { emoji = '💪'; title = t('quiz.summaryOkay'); }
  else { emoji = '📚'; title = t('quiz.summaryReview'); }

  if (els.quizSummaryEmoji) els.quizSummaryEmoji.textContent = emoji;
  if (els.quizSummaryTitle) els.quizSummaryTitle.textContent = title;
  if (els.quizSummarySubtitle) els.quizSummarySubtitle.textContent = t('quiz.summarySubtitle', { label: localizedModeLabel(config), total: summary.total });

  if (els.quizSumCorrect) els.quizSumCorrect.textContent = String(summary.correct);
  if (els.quizSumTotal) els.quizSumTotal.textContent = String(summary.total);
  if (els.quizSumAccuracy) els.quizSumAccuracy.textContent = `${Math.round(summary.accuracy * 100)}%`;
  if (els.quizSumXp) els.quizSumXp.textContent = String(summary.totalXp);
  if (els.quizSumCombo) els.quizSumCombo.textContent = String(summary.maxCombo);

  // Time display
  if (session.startedAt && session.finishedAt) {
    const elapsed = Math.round((session.finishedAt - session.startedAt) / 1000);
    if (els.quizSumTime) els.quizSumTime.classList.remove('hidden');
    if (els.quizSumTimeValue) els.quizSumTimeValue.textContent = formatTime(elapsed);
  } else if (config.timeLimitSec > 0 && session.startedAt) {
    const elapsed = Math.round((Date.now() - session.startedAt) / 1000);
    if (els.quizSumTime) els.quizSumTime.classList.remove('hidden');
    if (els.quizSumTimeValue) els.quizSumTimeValue.textContent = formatTime(elapsed);
  }

  if (els.quizSummary) {
    els.quizSummary.classList.remove('hidden');
    // "Next" just disappeared with the focus on it: carry on from the result.
    els.quizSummary.tabIndex = -1;
    els.quizSummary.focus({ preventScroll: true });
  }

  // Explanation review: render all Q/A pairs
  if (els.quizSumExplanations && session.questions.length > 1) {
    els.quizSumExplanations.classList.remove('hidden');
    if (els.quizSumExplanationsList) {
      els.quizSumExplanationsList.innerHTML = session.questions.map((q, i) => {
        if (!q) return '';
        const userAnswer = session.answers[i];
        const isCorrect = userAnswer === q.correctIndex;
        const icon = userAnswer === -1 ? '⏭️' : isCorrect ? '✅' : '❌';
        const userLetter = userAnswer >= 0 ? indexToLetter(userAnswer) : t('quizHistory.unanswered');
        const correctLetter = indexToLetter(q.correctIndex);
        return `
          <div class="rounded-lg border ${isCorrect ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'} p-3">
            <div class="flex items-start gap-2 mb-2">
              <span class="text-sm">${icon}</span>
              <div class="flex-1 min-w-0">
                <div class="text-xs font-bold text-gray-500 mb-1">Q${i + 1}</div>
                <div class="text-sm text-gray-800 font-medium">${escapeHtml(q.question)}</div>
              </div>
            </div>
            <div class="text-xs text-gray-600 ml-6 mb-1">
              ${escapeHtml(t('quizHistory.yourAnswer'))} <span class="font-bold ${isCorrect ? 'text-green-700' : 'text-red-700'}">${escapeHtml(userLetter)}</span>
              ${!isCorrect ? ` / ${escapeHtml(t('quizHistory.correctAnswer'))} <span class="font-bold text-green-700">${correctLetter}</span>` : ''}
            </div>
            ${q.explanation ? `<div class="text-xs text-gray-700 ml-6 mt-2 p-2 bg-white bg-opacity-60 rounded">${escapeHtml(q.explanation)}</div>` : ''}
          </div>
        `.trim();
      }).join('');
    }
  }

  // Show "Schedule Review" button if there were wrong answers
  const wrongQuestions = session.questions.filter((q, i) => q && session.answers[i] !== q.correctIndex);
  if (els.quizSumScheduleReview && wrongQuestions.length > 0) {
    els.quizSumScheduleReview.classList.remove('hidden');
    if (els.scheduleReviewMsg) els.scheduleReviewMsg.classList.add('hidden');
  }

  // Offer a share affordance after a finished session (issue #33; result cards:
  // docs/issues/share-cards.md). Any session of 5+ answers can be shared as a
  // result card. The button opens the share dialog on click, never as an auto popup.
  const SCORE_SHARE_MIN_ANSWERS = 5;
  if (els.quizSumShareScore) {
    const shareable = summary.total >= SCORE_SHARE_MIN_ANSWERS;
    els.quizSumShareScore.classList.toggle('hidden', !shareable);
  }

  // Feedback pulse: one-tap reaction to this set + "report this question" flags.
  pulseOnQuizSummary({ session });
  notifyShareMoment('result', { session });
}

function resetQuizUi(els) {
  if (els.quizArea) els.quizArea.classList.add('hidden');
  if (els.quizResult) els.quizResult.classList.add('hidden');
  if (els.quizComboDisplay) els.quizComboDisplay.classList.add('hidden');
  if (els.quizChoices) els.quizChoices.innerHTML = '';
  if (els.quizQuestion) els.quizQuestion.textContent = '';
  if (els.quizExplanation) els.quizExplanation.innerHTML = '';
  if (els.quizNextBtn) els.quizNextBtn.classList.add('hidden');

  // Reset mode-specific elements
  if (els.quizPregenOverlay) els.quizPregenOverlay.classList.add('hidden');
  if (els.quizGenStatus) els.quizGenStatus.classList.add('hidden');
  if (els.quizPartialNotice) els.quizPartialNotice.classList.add('hidden');
  if (els.quizPartialNoticeText) els.quizPartialNoticeText.textContent = '';
  if (els.quizTimerDisplay) els.quizTimerDisplay.classList.add('hidden');
  if (els.quizProgressBar) els.quizProgressBar.classList.add('hidden');
  if (els.quizProgressFill) els.quizProgressFill.style.width = '0%';
  if (els.quizSummary) els.quizSummary.classList.add('hidden');
  if (els.quizSumTime) els.quizSumTime.classList.add('hidden');
  if (els.quizModeLabel) els.quizModeLabel.textContent = '';
  if (els.quizSessionProgress) els.quizSessionProgress.textContent = '';

  // Reset explanation review
  if (els.quizSumExplanations) els.quizSumExplanations.classList.add('hidden');
  if (els.quizSumExplanationsList) els.quizSumExplanationsList.innerHTML = '';
  if (els.quizSumExplanationsArrow) els.quizSumExplanationsArrow.style.transform = '';

  // Reset share-score affordance (issue #33)
  if (els.quizSumShareScore) els.quizSumShareScore.classList.add('hidden');

  // Reset "review tomorrow": the previous session may have left it in its done state.
  if (els.quizSumScheduleReview) els.quizSumScheduleReview.classList.add('hidden');
  if (els.scheduleReviewMsg) els.scheduleReviewMsg.classList.add('hidden');
  if (els.scheduleReviewBtn) {
    els.scheduleReviewBtn.disabled = false;
    els.scheduleReviewBtn.classList.remove('opacity-60', 'cursor-not-allowed');
    els.scheduleReviewBtn.innerHTML = `<i class="fas fa-calendar-plus"></i> ${escapeHtml(t('quiz.scheduleReview'))}`;
  }
}

function renderInteractiveQuiz({ els, quiz }) {
  // Store reference for answer handling
  // `currentParsedQuiz` is accessible via closure in initApp
  if (typeof window !== 'undefined') {
    window.__currentParsedQuiz = quiz;
  }

  els.modalLoading?.classList.add('hidden');
  if (els.aiRetryBtn) {
    els.aiRetryBtn.disabled = false;
    els.aiRetryBtn.classList.remove('opacity-60', 'cursor-not-allowed');
  }

  // Hide the plain-text content, show quiz area
  if (els.modalContent) els.modalContent.innerHTML = '';
  if (els.quizArea) els.quizArea.classList.remove('hidden');
  if (els.quizResult) els.quizResult.classList.add('hidden');
  if (els.quizNextBtn) els.quizNextBtn.classList.add('hidden');
  if (els.quizSummary) els.quizSummary.classList.add('hidden');
  if (els.quizComboDisplay) els.quizComboDisplay.classList.add('hidden');

  // Make sure question/choices are visible (may have been hidden during pregen)
  if (els.quizQuestion) els.quizQuestion.classList.remove('hidden');
  if (els.quizChoices) els.quizChoices.classList.remove('hidden');

  // Render question
  if (els.quizQuestion) {
    els.quizQuestion.textContent = quiz.question;
    // Move focus to the new question so it is read out and Tab goes on to its choices.
    els.quizQuestion.tabIndex = -1;
    els.quizQuestion.focus({ preventScroll: true });
  }

  // Render choices as buttons
  if (els.quizChoices) {
    els.quizChoices.innerHTML = quiz.choices.map((choice, i) => {
      const letter = indexToLetter(i);
      const choiceText = choice.startsWith(`${letter}.`) ? choice.substring(2).trim() : choice;
      return `
        <button type="button" class="quiz-choice-btn w-full text-left px-4 py-3 rounded-lg border border-gray-200 bg-white hover:border-indigo-400 text-sm transition flex items-start gap-3" data-choice-index="${i}">
          <span class="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 font-bold text-sm flex items-center justify-center">${escapeHtml(letter)}</span>
          <span class="pt-0.5">${escapeHtml(choiceText)}</span>
        </button>
      `.trim();
    }).join('');
  }

  // Track question shown time for elapsed measurement
  window.__questionShownAt = Date.now();

  // Set copy text
  if (els.modalContent?.dataset) {
    els.modalContent.dataset.aiCopyText = `${quiz.question}\n\n${quiz.choices.join('\n')}\n\n${t('quizHistory.correctAnswer')} ${indexToLetter(quiz.correctIndex)}\n${quiz.explanation}`;
  }
  setAiCopyButtonEnabled(els, true);
}

function isSuccessfulAiResponse(response) {
  if (!response) return false;
  const text = String(response).trim();
  if (!text) return false;
  // Locale-aware failure detection: providers wrap failures in `errors.generic`,
  // so compare against the current locale's prefix as well as the historical
  // Japanese literals (kept so older cached strings still count as failures).
  const genericPrefix = String(t('errors.generic', { msg: '' })).trim();
  if (genericPrefix && genericPrefix !== 'errors.generic' && text.startsWith(genericPrefix)) return false;
  if (text.startsWith('エラーが発生しました')) return false;
  if (text === t('errors.noResponse')) return false;
  if (text === '回答を生成できませんでした。') return false;
  if (text.length < 80) return false;
  return true;
}

// ─── Quiz History Review ────────────────────────────────────

// 呼び出し時に訳す。モジュールの読み込み時は辞書がまだ無く、t() はキーをそのまま返す。
function reviewModeLabel(modeKey) {
  switch (modeKey) {
    case 'quick5': return t('quizHistory.reviewModeLabels.quick5');
    case 'speed': return t('quizHistory.reviewModeLabels.speed');
    case 'mock': return t('quizHistory.reviewModeLabels.mock');
    default: return t('quizHistory.reviewModeLabels.single');
  }
}
const REVIEW_MODE_ICONS = { single: '📝', quick5: '⚡', speed: '⏱️', mock: '📋' };

function formatElapsedMs(ms) {
  if (ms == null) return '';
  const sec = Math.round(ms / 1000);
  if (sec < 60) return t('quizHistory.seconds', { s: sec });
  return t('quizHistory.minutesSeconds', { m: Math.floor(sec / 60), s: sec % 60 });
}

function formatHistoryDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(getLocale() === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function groupHistoryBySessions(history) {
  const sessions = new Map();
  for (const h of history) {
    if (!h.question) continue;
    const key = h.sessionId || `date_${(h.answeredAt || '').slice(0, 10)}_${h.examId}`;
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key).push(h);
  }
  // Sort each session's entries by time ascending
  const result = [];
  for (const [sessionId, entries] of sessions) {
    entries.sort((a, b) => (a.answeredAt || '').localeCompare(b.answeredAt || ''));
    const first = entries[0];
    const correct = entries.filter(e => e.isCorrect).length;
    const modeKey = first.mode || '';
    result.push({
      sessionId,
      examId: first.examId,
      mode: modeKey,
      modeLabel: reviewModeLabel(modeKey),
      modeIcon: REVIEW_MODE_ICONS[modeKey] || '📝',
      date: first.answeredAt,
      total: entries.length,
      correct,
      accuracy: entries.length > 0 ? Math.round(correct / entries.length * 100) : 0,
      entries,
    });
  }
  return result;
}

function renderQuizHistoryModal({ els, examId, exams, getExamById }) {
  // Render tabs
  if (els.quizHistoryTabs) {
    const allTab = `<button data-exam-tab="" class="px-3 py-1.5 rounded-full text-xs font-bold transition ${!examId ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}">${escapeHtml(t('common.all'))}</button>`;
    const examTabs = exams.map(e =>
      `<button data-exam-tab="${escapeHtml(e.id)}" class="px-3 py-1.5 rounded-full text-xs font-bold transition ${e.id === examId ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}">${escapeHtml(e.code)}</button>`
    ).join('');
    els.quizHistoryTabs.innerHTML = allTab + examTabs;
  }

  renderQuizHistoryContent({ els, exams, getExamById });
}

function renderQuizHistoryContent({ els, exams, getExamById }) {
  if (!els.quizHistoryList) return;

  // Read state from the review modal state (stored on the calling scope)
  const selectedExamId = els.quizHistoryTabs?.querySelector('.bg-indigo-600')?.dataset?.examTab;
  const reviewState = window.__reviewState;
  const examId = reviewState?.selectedExamId ?? selectedExamId ?? '';
  const currentSessionId = reviewState?.currentSessionId ?? null;

  // Update tab highlight
  if (els.quizHistoryTabs) {
    els.quizHistoryTabs.querySelectorAll('[data-exam-tab]').forEach(tab => {
      const isActive = tab.dataset.examTab === examId;
      tab.className = `px-3 py-1.5 rounded-full text-xs font-bold transition ${isActive ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`;
    });
  }

  const history = getQuizHistory(examId || undefined);
  const reviewable = history.filter(h => h.question);

  if (reviewable.length === 0) {
    els.quizHistoryList.innerHTML = '';
    if (els.quizHistoryEmpty) els.quizHistoryEmpty.classList.remove('hidden');
    if (els.quizHistoryActions) els.quizHistoryActions.innerHTML = '';
    if (els.quizHistoryBreadcrumb) els.quizHistoryBreadcrumb.classList.add('hidden');
    return;
  }
  if (els.quizHistoryEmpty) els.quizHistoryEmpty.classList.add('hidden');

  const sessions = groupHistoryBySessions(reviewable);

  if (currentSessionId) {
    // Drill-down: show questions for a specific session
    const session = sessions.find(s => s.sessionId === currentSessionId);
    if (!session) { return; }

    if (els.quizHistoryActions) els.quizHistoryActions.innerHTML = '';
    if (els.quizHistoryBreadcrumb) {
      els.quizHistoryBreadcrumb.classList.remove('hidden');
      const dateStr = formatHistoryDate(session.date);
      els.quizHistoryBreadcrumb.innerHTML = `
        <button data-action="back-to-sessions" class="text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1"><i class="fas fa-arrow-left text-xs"></i> ${escapeHtml(t('common.back'))}</button>
        <span class="text-gray-400">/</span>
        <span class="text-gray-700 font-medium">${session.modeIcon} ${escapeHtml(session.modeLabel)} (${escapeHtml(dateStr)})</span>
      `;
    }

    els.quizHistoryList.innerHTML = session.entries.map((h, idx) => {
      const isCorrect = h.isCorrect;
      const icon = isCorrect ? '✅' : '❌';
      const userLetter = h.userAnswer != null ? indexToLetter(h.userAnswer) : t('quizHistory.unanswered');
      const correctLetter = h.correctIndex != null ? indexToLetter(h.correctIndex) : '?';
      const elapsed = formatElapsedMs(h.elapsedMs);

      const choicesHtml = Array.isArray(h.choices) && h.choices.length > 0
        ? h.choices.map((c, ci) => {
            const letter = indexToLetter(ci);
            const isCorrectChoice = ci === h.correctIndex;
            const isUserPick = ci === h.userAnswer;
            let cls = 'text-gray-600';
            if (isCorrectChoice) cls = 'text-green-700 font-bold';
            if (isUserPick && !isCorrect) cls = 'text-red-600';
            const choiceText = c.startsWith(`${letter}.`) ? c : `${letter}. ${c}`;
            return `<div class="text-xs ${cls}">${escapeHtml(choiceText)}</div>`;
          }).join('')
        : '';

      // Bottom summary line with color
      const answerSummary = `<div class="text-xs mt-2 px-2 py-1.5 rounded ${isCorrect ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}">` +
        `${escapeHtml(t('quizHistory.yourAnswer'))} <span class="font-bold">${escapeHtml(userLetter)}</span>` +
        ` / ${escapeHtml(t('quizHistory.correctAnswer'))} <span class="font-bold">${escapeHtml(correctLetter)}</span>` +
        (elapsed ? ` / <i class="fas fa-stopwatch text-[10px]"></i> ${escapeHtml(elapsed)}` : '') +
        (h.xpEarned ? ` / +${h.xpEarned} XP` : '') +
        `</div>`;

      return `
        <details class="rounded-lg border ${isCorrect ? 'border-green-200' : 'border-red-200'} overflow-hidden">
          <summary class="flex items-center gap-2 p-3 cursor-pointer hover:bg-gray-50 transition-colors ${isCorrect ? 'bg-green-50' : 'bg-red-50'}">
            <span class="text-xs text-gray-400 font-mono w-5 text-right flex-shrink-0">${idx + 1}</span>
            <span class="text-sm flex-shrink-0">${icon}</span>
            <span class="flex-1 min-w-0 text-sm text-gray-800 truncate">${escapeHtml(h.question)}</span>
            ${elapsed ? `<span class="flex-shrink-0 text-[10px] text-gray-400 whitespace-nowrap"><i class="fas fa-stopwatch"></i> ${escapeHtml(elapsed)}</span>` : ''}
          </summary>
          <div class="p-3 bg-white border-t ${isCorrect ? 'border-green-100' : 'border-red-100'}">
            <div class="text-sm text-gray-800 font-medium mb-3">${escapeHtml(h.question)}</div>
            <div class="space-y-1 mb-2">${choicesHtml}</div>
            ${answerSummary}
            ${h.explanation ? `<div class="text-xs text-gray-700 p-2 mt-2 bg-gray-50 rounded border border-gray-100">${escapeHtml(h.explanation)}</div>` : ''}
          </div>
        </details>
      `.trim();
    }).join('');
    // Feedback pulse: "report this question" inside each opened entry.
    pulseDecorateHistoryList(els.quizHistoryList, session.entries);

  } else {
    // Session list view
    if (els.quizHistoryBreadcrumb) els.quizHistoryBreadcrumb.classList.add('hidden');

    // Show action buttons
    const wrongCount = getOpenMistakes(examId || undefined).length;
    if (els.quizHistoryActions) {
      els.quizHistoryActions.innerHTML = wrongCount > 0
        ? `<button data-action="retry-wrong" class="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-bold transition flex items-center gap-1.5"><i class="fas fa-redo"></i> ${escapeHtml(t('quizHistory.retryWrong', { count: wrongCount }))}</button>`
        : '';
    }

    els.quizHistoryList.innerHTML = sessions.map(s => {
      const dateStr = formatHistoryDate(s.date);
      let examLabel = '';
      try { examLabel = getExamById(s.examId).code; } catch { examLabel = s.examId; }

      const accuracyColor = s.accuracy >= 80 ? 'text-green-600' : s.accuracy >= 50 ? 'text-yellow-600' : 'text-red-600';

      return `
        <div data-session-id="${escapeHtml(s.sessionId)}" role="button" tabindex="0" class="rounded-lg border border-gray-200 p-3 cursor-pointer hover:bg-gray-50 hover:border-indigo-200 transition-all group">
          <div class="flex items-center gap-3">
            <span class="text-xl flex-shrink-0">${s.modeIcon}</span>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 mb-0.5">
                <span class="text-sm font-bold text-gray-800">${escapeHtml(s.modeLabel)}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 font-medium">${escapeHtml(examLabel)}</span>
              </div>
              <div class="text-xs text-gray-400">${escapeHtml(dateStr)}</div>
            </div>
            <div class="flex items-center gap-3 flex-shrink-0">
              <div class="text-right">
                <div class="text-sm font-bold ${accuracyColor}">${s.accuracy}%</div>
                <div class="text-[10px] text-gray-400">${s.correct}/${s.total} ${escapeHtml(t('quizHistory.correct'))}</div>
              </div>
              <i class="fas fa-chevron-right text-gray-300 group-hover:text-indigo-400 transition text-xs"></i>
            </div>
          </div>
        </div>
      `.trim();
    }).join('');
  }
}
