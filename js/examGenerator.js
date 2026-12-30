/**
 * Orchestrates the multi-stage exam generation for the foreground path
 * (issue #225, design §5): blueprint → planner → writer → deterministic
 * checks → solver + judge → editor → assemble.
 *
 * The model is reached only through the injected `callModel`, and everything
 * UI-specific (persistence, progress display, resources localization) comes in
 * as callbacks, so the same orchestration runs in the browser (js/ui.js) and in
 * `scripts/eval-exam-pipeline.mjs` against the real API for regression metrics.
 *
 * Questions are produced CONCURRENTLY and handed over ONE BY ONE:
 *
 * - `concurrency` slots are worked on at the same time, each running its own
 *   writer → (solver ‖ judge) → editor chain. A 65-question mock exam used to
 *   be ~200 model calls strictly one after another.
 * - `hooks.onQuestion` fires the moment a question has passed its checks, in
 *   completion order, so the caller can let the learner start on the first
 *   question while the rest is still being written.
 * - The planner (one large call that used to block every writer) only runs for
 *   slots without a card unit, and the slots that do have one do not wait for it.
 * - A slot whose question fails or is rejected by the judge is replaced by a
 *   new slot on the same task (bounded by `maxReplacements`), so the set still
 *   reaches the requested size.
 * - Generation stops early — keeping what exists — when the caller aborts
 *   (`signal`), on an error no retry can fix (bad key, exhausted quota), or
 *   after several slots in a row failed on errors.
 *
 * Per question the model cost stays bounded: ≤3 writer attempts (parse retry,
 * duplicate retry), then — when judging is enabled — 1 solver + 1 judge call,
 * plus at most 1 editor call and 1 re-solve for a "fix" verdict.
 */

import {
  PLANNER_MIN_QUESTIONS,
  buildExamBlueprint,
  buildReplacementSlot,
  buildPlannerPrompt,
  parsePlan,
  validatePlan,
  buildSlotPromptSuffix,
  buildDuplicateRetryHint,
  relatedAnswers,
  isDuplicateQuestion,
  correctChoiceText,
  summarizeDiversity,
} from './examPipeline.js';
import { buildAnswerPositionHint, buildResourceGroundingHint, appendMissingResourceRefs, parseQuizResponse } from './quiz.js';
import { renderUnitForPrompt } from './cards.js';
import {
  HARD_FLAGS,
  EDIT_BLOCKING_FLAGS,
  runDeterministicChecks,
  sanitizeExplanationUrls,
  citesAnyUrl,
  buildSolverPrompt,
  buildJudgePrompt,
  buildEditorPrompt,
  parseSolverResponse,
  parseJudgeResponse,
  decideVerdict,
  summarizeJudging,
} from './examJudge.js';
import { usesJapanesePrompt } from './localeContent.js';
import { summarizeStyle, STYLE_FIX_FLAGS } from './examStyle.js';

const MAX_WRITER_ATTEMPTS = 3;
const PARSE_RETRY_HINT = '\n\n【重要】前回の応答は解析できませんでした。有効なJSONオブジェクトのみを返してください（コードフェンスや説明文は不要です）。/ The previous response could not be parsed. Return only a single valid JSON object (no code fences or prose).';

/** Slots worked on at the same time when the caller does not say. */
export const DEFAULT_SLOT_CONCURRENCY = 4;
/**
 * Slots in a row that may fail on errors (with no question in between) before
 * generation stops: at least this many, and at least two full rounds of the
 * slots in flight — one incident (a dropped connection, an overloaded model)
 * fails every slot that is running at that moment, and must not end the set.
 */
const MIN_CONSECUTIVE_ERROR_SLOTS = 3;
/** Share of the requested questions that may be generated again as replacements. */
const REPLACEMENT_SHARE = 0.15;

const isCancelled = (err, signal) => Boolean(signal?.aborted || err?.cancelled || err?.kind === 'aborted' || err?.name === 'AbortError');
// Errors after which no further call can succeed. A rejected request (400) is
// not one of them: it can be specific to one slot's prompt, and if it is not,
// the consecutive-error limit ends generation just the same.
const isFatal = (err) => err?.kind === 'auth' || err?.kind === 'quota';

/** Everything a slot's card and resources allow an explanation to cite. */
export function allowedUrlsFor(slot, resources) {
  const source = slot?.unit?.card?.source || {};
  return [...(resources || []).map((r) => r.url), source.url, source.urlJa].filter(Boolean);
}

/** What the judge and the editor are shown as the writer's reference material. */
export function materialFor(slot, resources) {
  return [
    slot?.unit ? renderUnitForPrompt(slot.unit, { locale: usesJapanesePrompt() ? 'ja' : 'en' }) : '',
    buildResourceGroundingHint(resources || [], { supplementary: Boolean(slot?.unit) }).trim(),
  ].filter(Boolean).join('\n\n');
}

/**
 * The links offered to the learner when an explanation cites none: the card's
 * source first (it is what the question was written from), then the task's
 * resources.
 * @returns {Array<{ title: string, url: string }>}
 */
export function citableFor(slot, resources) {
  const source = slot?.unit?.card?.source;
  const out = [];
  if (source?.url) out.push({ title: source.title || source.url, url: (usesJapanesePrompt() && source.urlJa) || source.url });
  for (const r of resources || []) if (r?.url && !out.some((x) => x.url === r.url)) out.push({ title: r.title, url: r.url });
  return out;
}

/**
 * The explanation as shown to the learner: when it cites none of the slot's
 * sources (in either language variant), the curated links are appended.
 */
export function withCuratedLinks(explanation, slot, resources) {
  if (citesAnyUrl(explanation, allowedUrlsFor(slot, resources))) return String(explanation || '');
  return appendMissingResourceRefs(explanation, citableFor(slot, resources));
}

/** One-line statement of what the slot was designed to test, for the judge. */
export function designFor(slot) {
  return `${slot?.item || ''}${slot?.type ? ` / ${slot.type[usesJapanesePrompt() ? 'ja' : 'en']}` : ''}`;
}

/**
 * Stage 1. Plans the slots that have no card unit, in ONE call; rows are
 * returned by blueprint index (null where there is no plan). Never throws:
 * on any failure the writer runs on the blueprint alone.
 *
 * A slot with a unit is not planned: the card states what is correct and what
 * the rejected alternatives are, and a planner-invented "concept" next to it
 * could only repeat or contradict the card.
 *
 * @param {{ exam: object, blueprint: object[], callModel: Function, signal?: AbortSignal|null, minSlots?: number }} opts
 * @returns {Promise<{ rows: Array<object|null>, duplicates: number, failed: boolean, skipped: boolean, planned: number, error?: unknown }>}
 */
export async function planBlueprint({ exam, blueprint, callModel, signal = null, minSlots = PLANNER_MIN_QUESTIONS }) {
  const rows = Array(blueprint.length).fill(null);
  const open = blueprint.filter((s) => !s.unit);
  if (open.length < minSlots) return { rows, duplicates: 0, failed: false, skipped: true, planned: 0 };
  // The planner numbers its rows 1..n, so the open slots are renumbered for the prompt.
  const { systemPrompt, userPrompt } = buildPlannerPrompt({ exam, blueprint: open.map((s, i) => ({ ...s, index: i })) });
  try {
    // The plan is a JSON ARRAY, which the JSON-object mode of some providers cannot return.
    const text = await callModel({ systemPrompt, userPrompt, kind: 'planner', json: false, signal });
    const parsed = parsePlan(text, open.length);
    if (!parsed) return { rows, duplicates: 0, failed: true, skipped: false, planned: 0 };
    const validated = validatePlan(parsed);
    validated.rows.forEach((row, i) => { rows[open[i].index] = row; });
    return { rows, duplicates: validated.duplicates, failed: false, skipped: false, planned: open.length };
  } catch (error) {
    return { rows, duplicates: 0, failed: true, skipped: false, planned: 0, error };
  }
}

/**
 * @param {object} opts
 * @param {object} opts.exam
 * @param {number} opts.count
 * @param {object|null} [opts.task]            fixed task (task-mode quiz)
 * @param {string} [opts.level]
 * @param {Map<string, object[]>|null} [opts.unitsByTask]
 * @param {() => number} [opts.rng]
 * @param {string} opts.systemPrompt           writer system prompt
 * @param {(slot: object) => string} opts.baseUserPrompt
 * @param {(slot: object, occurrence: number) => Array<{title:string,url:string,note?:string}>} [opts.resourcesFor]
 * @param {(req: { systemPrompt: string, userPrompt: string, kind: string, json: boolean, signal: AbortSignal|null }) => Promise<string>} opts.callModel
 *   resolves with the model's text; throws on failure (an AiCallError says whether it is fatal)
 * @param {{ enabled?: boolean, dropRejected?: boolean }} [opts.judge]
 * @param {number} [opts.concurrency]          slots worked on at the same time
 * @param {number} [opts.maxReplacements]      replacement slots for failed / rejected ones (default 15% of count, at least 1)
 * @param {boolean} [opts.scenario]            false for short-answer styles: no perspective / industry in the design
 * @param {boolean} [opts.formChecks]          compare each item with the form of the real exam (js/examStyle.js) and have the
 *                                             editor repair what is off; default: the same as `scenario`
 * @param {AbortSignal|null} [opts.signal]     stop: no new slots, in-flight calls are cancelled
 * @param {() => number} [opts.now]
 * @param {object} [opts.hooks]  onPlan(rows, blueprint, info) · onQuestion(question, index) · onProgress({ stage, done, total, active })
 * @returns {Promise<{ questions: object[], blueprint: object[], planRows: Array<object|null>, metrics: object }>}
 */
export async function generateExamQuestions({
  exam, count, task = null, level = 'Associate', unitsByTask = null, rng = Math.random,
  systemPrompt, baseUserPrompt, resourcesFor = () => [],
  callModel,
  judge = { enabled: false, dropRejected: true },
  concurrency = DEFAULT_SLOT_CONCURRENCY,
  maxReplacements,
  scenario = true,
  formChecks = scenario,
  signal = null,
  now = Date.now,
  hooks = {},
}) {
  const total = Number(count) || 0;
  const startedAt = now();
  const calls = { planner: 0, writer: 0, solver: 0, judge: 0, editor: 0 };
  const judgeOn = Boolean(judge?.enabled);
  const dropRejected = judge?.dropRejected !== false;
  const workers = Math.max(1, Math.min(Math.floor(Number(concurrency) || 1), Math.max(total, 1)));
  const errorSlotLimit = Math.max(MIN_CONSECUTIVE_ERROR_SLOTS, workers * 2);
  let replacementsLeft = Number.isFinite(maxReplacements) ? Math.max(0, Math.floor(maxReplacements)) : Math.max(1, Math.ceil(total * REPLACEMENT_SHARE));

  /** Committed questions, in completion order. */
  const generated = [];
  /** Writer output that passed the duplicate check (committed or still in review): { slot, question, answer }. */
  const claimed = [];
  let active = 0;
  let stopped = null; // { reason: 'aborted' | 'auth' | 'quota' | 'errors', message }
  let consecutiveErrorSlots = 0;
  let lastError = null;
  let errorCount = 0;
  let parseFailCount = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;
  let fixedCount = 0;
  /** First drafts that did not have the form of the exam (js/examStyle.js). */
  let offFormCount = 0;
  let replacedCount = 0;
  let urlsRemoved = 0;
  let firstQuestionMs = null;

  const progress = (stage) => {
    try { hooks.onProgress?.({ stage, done: generated.length, total, active }); } catch { /* observers never break generation */ }
  };
  const stop = (reason, err) => {
    if (!stopped) stopped = { reason, message: String(err?.message || '') };
  };
  const halted = () => {
    if (!stopped && signal?.aborted) stop('aborted');
    return Boolean(stopped);
  };
  // The caller asked to stop: a question still in the works is not handed over.
  const aborted = () => halted() && stopped.reason === 'aborted';
  // A failed call either ends generation (nothing more can succeed) or is
  // just this call's problem. Returns true when generation must stop.
  const noteCallError = (err) => {
    if (isCancelled(err, signal)) { stop('aborted', err); return true; }
    lastError = err;
    if (isFatal(err)) { stop(err.kind, err); return true; }
    return false;
  };
  const call = (kind, prompts, json = true) => {
    calls[kind] += 1;
    return callModel({ ...prompts, kind, json, signal });
  };

  // Stage 0
  const blueprint = buildExamBlueprint({ exam, count: total, task, level, unitsByTask, rng });
  const usedUnitIds = new Set(blueprint.map((s) => s.unit?.id).filter(Boolean));

  // Stage 1 — only for slots without a card unit, and without holding up the others.
  let planRows = Array(total).fill(null);
  let planInfo = { duplicates: 0, failed: false, skipped: true, planned: 0 };
  const needsPlan = blueprint.filter((s) => !s.unit).length >= PLANNER_MIN_QUESTIONS;
  const savePlan = async () => {
    try { await hooks.onPlan?.(planRows, blueprint, { failed: planInfo.failed, duplicates: planInfo.duplicates, skipped: planInfo.skipped }); } catch { /* ignore */ }
  };
  let planReady;
  let planSettled = !needsPlan;
  if (needsPlan) {
    progress('planning');
    planReady = planBlueprint({ exam, blueprint, signal, callModel: (req) => call('planner', req, req.json) })
      .then(async (plan) => {
        planRows = plan.rows;
        planInfo = plan;
        if (plan.error) noteCallError(plan.error);
        planSettled = true;
        await savePlan();
      });
  } else {
    // Saved before the first question exists, so a set always carries its blueprint.
    await savePlan();
    planReady = Promise.resolve();
  }

  // Slots in blueprint order; replacements are appended as they become necessary.
  const occurrences = new Map();
  const nextOccurrence = (slot) => {
    const n = occurrences.get(slot.task) || 0;
    occurrences.set(slot.task, n + 1);
    return n;
  };
  const queue = blueprint.map((slot) => ({ slot, occurrence: nextOccurrence(slot), pinned: true, avoid: [] }));

  const replace = (job, { avoid = [] } = {}) => {
    if (halted() || replacementsLeft <= 0) return;
    replacementsLeft -= 1;
    replacedCount += 1;
    const slot = buildReplacementSlot({ slot: job.slot, unitsByTask, usedUnitIds, rng });
    if (slot.unit) usedUnitIds.add(slot.unit.id);
    // The planned concept is not reused: it is what just failed.
    queue.push({ slot, occurrence: nextOccurrence(slot), pinned: false, avoid: [...job.avoid, ...avoid] });
  };

  let commitChain = Promise.resolve();
  const commit = (question) => {
    const index = generated.length;
    generated.push(question);
    consecutiveErrorSlots = 0;
    if (firstQuestionMs === null) firstQuestionMs = now() - startedAt;
    // Serialized: the caller persists each question, and must see them in order.
    commitChain = commitChain.then(async () => {
      try { await hooks.onQuestion?.(question, index); } catch { /* ignore */ }
    });
    return commitChain;
  };

  async function runSlot(job) {
    const { slot } = job;
    if (!slot.unit && needsPlan) await planReady;
    if (halted()) return;

    const planRow = job.pinned ? planRows[slot.index] : null;
    const resources = resourcesFor(slot, job.occurrence) || [];
    const allowedUrls = allowedUrlsFor(slot, resources);
    const banned = [...job.avoid, ...relatedAnswers(slot, claimed)];
    // A slot without a pinned concept must also stay clear of what is planned for the others.
    if (!planRow) planRows.forEach((r, i) => { if (r && i !== slot.index) banned.push(r.concept); });
    const userPrompt = baseUserPrompt(slot)
      + buildResourceGroundingHint(resources, { supplementary: Boolean(slot.unit) })
      + buildSlotPromptSuffix({ slot, plan: planRow, banned, scenario })
      + buildAnswerPositionHint(slot.answerLetter);

    // Stage 2: writer.
    progress('writing');
    let candidate = null;
    let nearDuplicate = null;
    let lastFailure = null;
    let failedOnError = false;
    for (let attempt = 0; attempt < MAX_WRITER_ATTEMPTS && !candidate; attempt++) {
      if (halted()) return;
      let attemptPrompt = userPrompt;
      if (lastFailure === 'parse') attemptPrompt = `${userPrompt}${PARSE_RETRY_HINT}`;
      else if (lastFailure === 'duplicate') attemptPrompt = `${userPrompt}${buildDuplicateRetryHint(correctChoiceText(nearDuplicate))}`;
      let response = '';
      try {
        // eslint-disable-next-line no-await-in-loop
        response = await call('writer', { systemPrompt, userPrompt: attemptPrompt });
      } catch (err) {
        if (noteCallError(err)) return;
        // The transport already retried what waiting could fix: this slot is done.
        failedOnError = true;
        break;
      }
      const parsed = parseQuizResponse(response);
      if (!parsed) { lastFailure = 'parse'; continue; }
      // No await between this check and the claim below, so two slots finishing
      // together cannot both pass with the same answer.
      if (!nearDuplicate && isDuplicateQuestion(parsed, claimed.map((c) => c.question))) {
        nearDuplicate = parsed;
        lastFailure = 'duplicate';
        duplicateCount++;
        continue;
      }
      candidate = parsed;
    }
    // A near-duplicate that could not be improved on is kept rather than losing the slot.
    if (!candidate && nearDuplicate) candidate = nearDuplicate;
    if (!candidate) {
      if (failedOnError) {
        errorCount++;
        consecutiveErrorSlots++;
        if (consecutiveErrorSlots >= errorSlotLimit) { stop('errors', lastError); return; }
      } else {
        parseFailCount++;
      }
      replace(job);
      return;
    }
    const claim = { slot, question: candidate, answer: correctChoiceText(candidate) };
    claimed.push(claim);
    const unclaim = () => {
      const i = claimed.indexOf(claim);
      if (i >= 0) claimed.splice(i, 1);
    };

    candidate.slotIndex = slot.index;
    candidate.domainId = slot.domain?.id ?? null;
    candidate.taskId = slot.task?.id ?? null;
    candidate.unitId = slot.unit?.id || slot.item || null;

    // Stage 3/4: quality evaluation.
    const material = materialFor(slot, resources);
    // Short-answer styles (speed run) are not meant to look like the exam: no form checks.
    const checkOpts = { expectedLetter: slot.answerLetter, allowedUrls, style: formChecks ? { level, typeId: slot.type?.id || '' } : null };
    const clean = (q) => {
      const { text, removed } = sanitizeExplanationUrls(q.explanation, allowedUrls);
      q.explanation = text;
      urlsRemoved += removed.length;
    };
    // Flags record what the writer did (including a foreign URL); the link itself is then removed.
    const flags = runDeterministicChecks(candidate, checkOpts);
    if (flags.some((f) => STYLE_FIX_FLAGS.has(f))) offFormCount++;
    clean(candidate);

    let judgeResult = null;
    let solverLetter = null;
    if (judgeOn) {
      progress('judging');
      // Side by side: the judge does not see the solver's answer; decideVerdict combines the two.
      [solverLetter, judgeResult] = await Promise.all([
        call('solver', buildSolverPrompt(candidate)).then((t) => parseSolverResponse(t).letter, (err) => { noteCallError(err); return null; }),
        call('judge', buildJudgePrompt({ question: candidate, material, design: designFor(slot), level })).then(parseJudgeResponse, (err) => { noteCallError(err); return null; }),
      ]);
      // Aborted mid-review: not offered unreviewed. (An error that merely ends
      // generation — quota — still lets this question through, unjudged.)
      if (aborted()) { unclaim(); return; }
    }
    let verdict = decideVerdict({ flags, judge: judgeResult, solverLetter, correctLetter: 'ABCD'[candidate.correctIndex], level });
    let fixed = false;
    if (verdict.outcome === 'fix' && !halted()) {
      progress('fixing');
      let edited = null;
      try {
        edited = parseQuizResponse(await call('editor', buildEditorPrompt({ question: candidate, issues: verdict.issues, fix: judgeResult?.fix || '', material })));
      } catch (err) {
        noteCallError(err); // keep the original with its issues
      }
      if (edited) {
        const editedFlags = runDeterministicChecks(edited, checkOpts);
        clean(edited);
        if (!editedFlags.some((f) => EDIT_BLOCKING_FLAGS.includes(f))) {
          // An edit is not shipped unverified: the solver answers the edited
          // item cold, and a key it does not arrive at is not kept.
          let agrees = null;
          if (judgeOn && !halted()) {
            try {
              const letter = parseSolverResponse(await call('solver', buildSolverPrompt(edited))).letter;
              if (letter) {
                agrees = letter === 'ABCD'[edited.correctIndex];
                solverLetter = letter;
              }
            } catch (err) {
              noteCallError(err);
            }
          }
          if (agrees === false) {
            verdict = { ...verdict, outcome: 'reject', issues: [...verdict.issues, 'edited item: the solver did not arrive at the key'], solverAgrees: false };
          } else {
            candidate.question = edited.question;
            candidate.choices = edited.choices;
            candidate.correctIndex = edited.correctIndex;
            candidate.explanation = edited.explanation;
            claim.answer = correctChoiceText(candidate);
            fixed = true;
            fixedCount++;
            verdict = { ...verdict, outcome: 'pass', flags: editedFlags, solverAgrees: agrees ?? verdict.solverAgrees };
          }
        }
      }
    }
    if (verdict.outcome === 'fix' && verdict.flags.some((f) => HARD_FLAGS.has(f))) {
      // Structurally unusable and not repaired (the editor failed, or generation
      // was already stopping and it was not asked): treat as rejected.
      verdict = { ...verdict, outcome: 'reject' };
    }
    if (aborted()) { unclaim(); return; }
    if (verdict.outcome === 'reject' && dropRejected) {
      rejectedCount++;
      unclaim();
      replace(job, { avoid: [claim.answer] });
      return;
    }
    candidate.judge = { outcome: verdict.outcome, score: verdict.score, scores: judgeResult?.scores || null, issues: verdict.issues, flags: verdict.flags, solverLetter, solverAgrees: verdict.solverAgrees, fixed };
    candidate.explanation = withCuratedLinks(candidate.explanation, slot, resources);
    await commit(candidate);
    progress('writing');
  }

  // While the plan is still being made, slots that do not need it go first.
  const takeJob = () => {
    if (!queue.length) return null;
    const ready = planSettled ? 0 : queue.findIndex((j) => j.slot.unit);
    return queue.splice(Math.max(ready, 0), 1)[0];
  };

  async function worker() {
    while (!halted()) {
      const job = takeJob();
      if (!job) return;
      active += 1;
      try {
        // eslint-disable-next-line no-await-in-loop
        await runSlot(job);
      } catch (err) {
        // A bug in one slot must not take the others down.
        errorCount++;
        // eslint-disable-next-line no-console
        console.warn('[pipeline] slot failed unexpectedly:', err);
      } finally {
        active -= 1;
      }
    }
  }
  await Promise.all(Array.from({ length: workers }, () => worker()));
  await planReady.catch(() => {});
  await commitChain;
  halted();
  // A small set can run out of slots before the limit above is reached: when
  // nothing at all could be generated because of errors, say so (and why).
  if (!stopped && generated.length === 0 && errorCount > 0) stop('errors', lastError);

  const diversity = summarizeDiversity(generated);
  const judging = summarizeJudging(generated);
  return {
    questions: generated,
    blueprint,
    planRows,
    metrics: {
      requested: total,
      generated: generated.length,
      errors: errorCount,
      parseFailures: parseFailCount,
      duplicatesRegenerated: duplicateCount,
      rejected: rejectedCount,
      fixed: fixedCount,
      offForm: offFormCount,
      replaced: replacedCount,
      urlsRemoved,
      planFailed: planInfo.failed,
      planDuplicates: planInfo.duplicates,
      planSkipped: planInfo.skipped,
      clusters: diversity.clusters,
      largestCluster: diversity.largestCluster,
      largestClusterExample: diversity.largestExample,
      judged: judging.judged,
      passed: judging.passed,
      unjudged: judging.unjudged,
      avgJudgeScore: judging.avgScore,
      // How close the set is to the form of the real exam (null for short-answer styles).
      style: formChecks ? summarizeStyle(generated, { level }) : null,
      calls,
      concurrency: workers,
      elapsedMs: now() - startedAt,
      firstQuestionMs,
      stopped,
    },
  };
}
