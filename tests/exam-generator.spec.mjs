import { test, expect } from '@playwright/test';
import { generateExamQuestions, planBlueprint, allowedUrlsFor, citableFor } from '../js/examGenerator.js';
import { PLAN_MARKER, buildExamBlueprint, buildReplacementSlot, relatedAnswers } from '../js/examPipeline.js';
import { JUDGE_MARKER, SOLVER_MARKER, EDITOR_MARKER } from '../js/examJudge.js';
import { listUnits, indexUnitsByTask } from '../js/cards.js';
import { AiCallError } from '../js/aiErrors.js';
import { SAA_C03 } from '../js/data/saa-c03.js';
import { CARDS_SAA_C03 } from '../js/data/cards/saa-c03.js';

/**
 * The exam generator as a concurrent, streaming engine (js/examGenerator.js):
 * several slots are worked on at once, each question is handed over the moment
 * it has passed its checks, the planner only serves slots without a card unit,
 * failed / rejected slots are replaced, and generation stops early on abort or
 * on errors no retry can fix. The model is scripted; latency is simulated.
 */

const PASS = '{"accuracy":5,"uniqueness":5,"distractors":4,"fit":4,"cues":4,"verdict":"pass","issues":[],"fix":""}';
const FIX = '{"accuracy":4,"uniqueness":4,"distractors":2,"fit":4,"cues":4,"verdict":"fix","issues":["distractors too obvious"],"fix":"make B plausible"}';
const REJECT = '{"accuracy":1,"uniqueness":2,"distractors":2,"fit":3,"cues":3,"verdict":"reject","issues":["key is wrong"],"fix":""}';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UNITS = indexUnitsByTask(listUnits(CARDS_SAA_C03));
const itemOf = (prompt) => (prompt.match(/問う知識・スキル項目: (.+)|Knowledge\/skill item to test: (.+)/) || []).slice(1).find(Boolean);
const letterOf = (prompt) => (prompt.match(/選択肢 ([A-D]) に配置|at choice ([A-D])/) || []).slice(1).find(Boolean) || 'A';
const keyByMarker = (prompt) => (prompt.match(/^([A-D])\. KEY/m) || [])[1] || 'A';

/**
 * A scripted model for slots that carry a card unit. The writer echoes the item
 * it was asked to test, puts the key where the prompt says and marks it "KEY",
 * so the scripted solver can find it. `state.peak` is the largest number of
 * calls that were in flight at once.
 */
function cardModel({ log = [], delayMs = 0, judge = () => PASS, solver = keyByMarker, writer = null, editor = null } = {}) {
  const state = { writerCalls: 0, inFlight: 0, peak: 0, requests: [] };
  const model = async (req) => {
    const { userPrompt, kind } = req;
    log.push(kind);
    state.requests.push(req);
    state.inFlight += 1;
    state.peak = Math.max(state.peak, state.inFlight);
    try {
      if (delayMs) await sleep(delayMs);
      if (userPrompt.includes(PLAN_MARKER)) return '[]';
      if (userPrompt.includes(SOLVER_MARKER)) return JSON.stringify({ answer: solver(userPrompt), confidence: 4 });
      if (userPrompt.includes(JUDGE_MARKER)) return judge(userPrompt);
      if (userPrompt.includes(EDITOR_MARKER)) return editor ? editor(userPrompt) : userPrompt.slice(userPrompt.lastIndexOf('{"question"'));
      state.writerCalls += 1;
      const n = state.writerCalls;
      if (writer) {
        const custom = await writer(userPrompt, n);
        if (custom !== undefined) return custom;
      }
      const item = itemOf(userPrompt) || `item ${n}`;
      const L = letterOf(userPrompt);
      // The key is never the longest choice (that would be flagged as a cue leak).
      const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. ${l === L ? `KEY ${n}: ${item}` : `DISTRACTOR ${n}${l}: ${item}`}`);
      return JSON.stringify({ question: `Question ${n} about ${item}?`, choices, correct: L, explanation: `Explanation ${n}.` });
    } finally {
      state.inFlight -= 1;
    }
  };
  model.state = state;
  return model;
}

const base = (over = {}) => ({
  exam: SAA_C03,
  unitsByTask: UNITS,
  systemPrompt: 'SYS',
  baseUserPrompt: (slot) => `BASE ${slot.task?.id}`,
  judge: { enabled: false },
  // The scripted items are one-liners; whether an item has the form of the exam
  // is covered in tests/exam-style.spec.mjs.
  formChecks: false,
  ...over,
});

test.describe('concurrency and one-by-one delivery', () => {
  test('slots are worked on side by side and each question is handed over as soon as it is done', async () => {
    const delivered = [];
    const model = cardModel({ delayMs: 15 });
    const result = await generateExamQuestions(base({
      count: 12, rng: seeded(11), callModel: model, concurrency: 4,
      judge: { enabled: true },
      hooks: {
        onQuestion: async (question, index) => {
          await sleep(1); // persistence is awaited, in order
          delivered.push([index, question.slotIndex, model.state.writerCalls]);
        },
      },
    }));
    const m = result.metrics;
    expect(result.questions).toHaveLength(12);
    // Handed over in completion order, exactly once each, every blueprint slot covered.
    expect(delivered.map((d) => d[0])).toEqual([...Array(12).keys()]);
    expect(new Set(delivered.map((d) => d[1]))).toEqual(new Set([...Array(12).keys()]));
    // The first question was delivered while most of the set was not even requested yet.
    expect(delivered[0][2]).toBeLessThanOrEqual(8);
    expect(m.firstQuestionMs).toBeLessThan(m.elapsedMs);
    // 4 slots in parallel; a slot holds two calls while solver and judge run together.
    expect(model.state.peak).toBeGreaterThanOrEqual(4);
    expect(model.state.peak).toBeLessThanOrEqual(8);
    expect(m.concurrency).toBe(4);
    expect(m.calls).toEqual({ planner: 0, writer: 12, solver: 12, judge: 12, editor: 0 });
    expect(m.stopped).toBeNull();
    // Every call asks for JSON output.
    expect(model.state.requests.every((r) => r.json === true)).toBe(true);
  });

  test('solver and judge of one question run at the same time, and the judge is not shown the solver\'s answer', async () => {
    const model = cardModel({ delayMs: 20 });
    const result = await generateExamQuestions(base({ count: 1, rng: seeded(3), callModel: model, concurrency: 1, judge: { enabled: true } }));
    expect(result.questions).toHaveLength(1);
    // One slot, yet two calls were in flight together: the solver and the judge.
    expect(model.state.peak).toBe(2);
    expect(model.state.requests.map((r) => r.kind)).toEqual(['writer', 'solver', 'judge']);
    const judgePrompt = model.state.requests.find((r) => r.kind === 'judge').userPrompt;
    expect(judgePrompt).not.toMatch(/independent solver|独立した解答者/);
    expect(result.questions[0].judge).toMatchObject({ outcome: 'pass', solverAgrees: true });
  });

  test('two slots finishing together cannot both keep the same answer', async () => {
    const model = cardModel({
      delayMs: 5,
      // The first two writer calls come back with the same question and answer.
      writer: (prompt, n) => (n <= 2
        ? JSON.stringify({ question: 'Which storage class is the most cost-effective for archives?', choices: ['A. S3 Glacier Deep Archive for the archive tier', 'B. b option text', 'C. c option text', 'D. d option text'], correct: 'A', explanation: 'e' })
        : undefined),
    });
    const result = await generateExamQuestions(base({ count: 4, rng: seeded(5), callModel: model, concurrency: 4 }));
    expect(result.metrics.duplicatesRegenerated).toBe(1);
    expect(result.metrics.calls.writer).toBe(5);
    expect(result.metrics.largestCluster).toBe(1);
    expect(result.questions).toHaveLength(4);
    // The regeneration names the answer that was already taken.
    const retry = model.state.requests.filter((r) => /\[Regenerate\]|【再生成】/.test(r.userPrompt));
    expect(retry).toHaveLength(1);
    expect(retry[0].userPrompt).toContain('S3 Glacier Deep Archive for the archive tier');
  });
});

test.describe('planner (stage 1)', () => {
  test('is skipped when every slot has a card unit', async () => {
    const blueprint = buildExamBlueprint({ exam: SAA_C03, count: 65, unitsByTask: UNITS, rng: seeded(2) });
    let called = 0;
    const plan = await planBlueprint({ exam: SAA_C03, blueprint, callModel: async () => { called++; return '[]'; } });
    expect(called).toBe(0);
    expect(plan).toMatchObject({ skipped: true, failed: false, planned: 0 });
    expect(plan.rows).toHaveLength(65);
    expect(plan.rows.every((r) => r === null)).toBe(true);
  });

  test('plans only the slots without a unit, and the slots that have one do not wait for it', async () => {
    // Drop domain 4's units: its slots fall back to task-statement items and need a plan.
    const partial = indexUnitsByTask(listUnits(CARDS_SAA_C03).filter((u) => !u.tasks.some((t) => String(t).startsWith('4.'))));
    const events = [];
    let plannerRequest = null;
    const model = cardModel({ delayMs: 3 });
    const callModel = async (req) => {
      if (req.kind === 'planner') {
        plannerRequest = req;
        events.push('planner:start');
        await sleep(60);
        const n = (req.userPrompt.match(/^\d+\. /gm) || []).length;
        events.push('planner:end');
        return JSON.stringify(Array.from({ length: n }, (_, i) => ({ slot: i + 1, concept: `planned concept number ${i + 1} about topic ${'xyz'.repeat(i + 1)}`, scenario: 's', distractors: ['d'] })));
      }
      if (req.kind === 'writer') events.push(/\[Case material|【ケース素材/.test(req.userPrompt) ? 'writer:unit' : 'writer:plain');
      return model(req);
    };
    const result = await generateExamQuestions(base({ count: 30, rng: seeded(4), unitsByTask: partial, callModel, concurrency: 3 }));
    const open = result.blueprint.filter((s) => !s.unit);
    expect(open.length).toBeGreaterThanOrEqual(5);
    expect(open.every((s) => String(s.task.id).startsWith('4.'))).toBe(true);

    // ONE planner call, listing exactly the unit-less slots (renumbered 1..n), as plain text (a JSON array).
    expect(result.metrics.calls.planner).toBe(1);
    expect(plannerRequest.json).toBe(false);
    expect(plannerRequest.userPrompt.match(/^\d+\. /gm)).toHaveLength(open.length);
    expect(plannerRequest.userPrompt).not.toMatch(/case card|case カード/);
    // Rows land on the blueprint index of their slot; slots with a unit have none.
    result.blueprint.forEach((s) => expect(Boolean(result.planRows[s.index])).toBe(!s.unit));
    expect(result.metrics).toMatchObject({ planSkipped: false, planFailed: false });

    // Unit-backed writers started before the plan was back; unit-less ones only after it.
    expect(events.indexOf('writer:unit')).toBeGreaterThan(-1);
    expect(events.indexOf('writer:unit')).toBeLessThan(events.indexOf('planner:end'));
    expect(events.indexOf('writer:plain')).toBeGreaterThan(events.indexOf('planner:end'));
    // The unit-less writers are pinned to their planned concept.
    const plain = model.state.requests.filter((r) => r.kind === 'writer' && !/\[Case material|【ケース素材/.test(r.userPrompt));
    expect(plain).toHaveLength(open.length);
    for (const r of plain) expect(r.userPrompt).toMatch(/must test exactly this concept: planned concept number \d+|正解が問う概念（これに限定する）: planned concept number \d+/);
    expect(result.questions).toHaveLength(30);
  });
});

test.describe('replacement of failed and rejected slots', () => {
  test('a rejected question is replaced on the same task with a unit the exam does not use yet', async () => {
    const model = cardModel({ judge: (prompt) => (prompt.includes('Question 3 about') ? REJECT : PASS) });
    const result = await generateExamQuestions(base({ count: 8, rng: seeded(7), callModel: model, concurrency: 1, judge: { enabled: true, dropRejected: true } }));
    const m = result.metrics;
    expect(m).toMatchObject({ rejected: 1, replaced: 1, generated: 8, requested: 8 });
    expect(m.calls.writer).toBe(9);
    const rejectedSlot = result.blueprint[2]; // one slot at a time: the 3rd writer call is slot 2
    const replacement = result.questions.find((q) => q.slotIndex === 2);
    expect(replacement.taskId).toBe(rejectedSlot.task.id);
    expect(replacement.unitId).not.toBe(rejectedSlot.unit.id);
    expect(result.blueprint.map((s) => s.unit.id)).not.toContain(replacement.unitId);
    expect(UNITS.get(String(rejectedSlot.task.id)).map((u) => u.id)).toContain(replacement.unitId);
    expect(new Set(result.questions.map((q) => q.unitId)).size).toBe(8);
    // It is the last question handed over (the other slots were not held up by it).
    expect(result.questions[7]).toBe(replacement);
  });

  test('a slot that cannot be parsed is replaced too; the budget is bounded', async () => {
    const model = cardModel({ writer: (prompt, n) => (n <= 3 ? 'sorry, I cannot answer in JSON' : undefined) });
    const result = await generateExamQuestions(base({ count: 4, rng: seeded(9), callModel: model, concurrency: 1 }));
    // Slot 0 used its 3 attempts; one replacement (15% of 4, at least 1) was generated instead.
    expect(result.metrics).toMatchObject({ parseFailures: 1, replaced: 1, generated: 4 });
    expect(result.metrics.calls.writer).toBe(7);

    const never = await generateExamQuestions(base({ count: 4, rng: seeded(9), callModel: cardModel({ writer: () => 'no json' }), concurrency: 2, maxReplacements: 2 }));
    expect(never.metrics).toMatchObject({ generated: 0, parseFailures: 6, replaced: 2 });
    expect(never.metrics.calls.writer).toBe(18);
  });

  test('buildReplacementSlot keeps the slot and swaps in a spare unit, or asks for another facet', () => {
    const [slot] = buildExamBlueprint({ exam: SAA_C03, count: 1, unitsByTask: UNITS, rng: seeded(1) });
    const fresh = buildReplacementSlot({ slot, unitsByTask: UNITS, usedUnitIds: new Set([slot.unit.id]), rng: seeded(2) });
    expect(fresh).toMatchObject({ index: slot.index, task: slot.task, answerLetter: slot.answerLetter, unitRepeat: 0, replacement: true });
    expect(fresh.unit.id).not.toBe(slot.unit.id);
    expect(fresh.item).toBe(fresh.unit.label);
    // No spare unit left for the task: the same unit, from a different facet.
    const all = new Set(UNITS.get(String(slot.task.id)).map((u) => u.id));
    const again = buildReplacementSlot({ slot, unitsByTask: UNITS, usedUnitIds: all });
    expect(again.unit).toBe(slot.unit);
    expect(again.unitRepeat).toBe(1);
  });
});

test.describe('quality gates around the editor', () => {
  test('an edit is kept only when the solver arrives at its key', async () => {
    // Every item is judged "fix"; the solver answers "A" for an edited item, whatever its key.
    const model = cardModel({
      judge: () => FIX,
      solver: (prompt) => (prompt.includes('EDITED') ? 'A' : keyByMarker(prompt)),
      editor: (prompt) => {
        const item = JSON.parse(prompt.slice(prompt.lastIndexOf('{"question"')));
        return JSON.stringify({ ...item, question: `EDITED ${item.question}` });
      },
    });
    const result = await generateExamQuestions(base({ count: 4, rng: seeded(13), callModel: model, concurrency: 1, maxReplacements: 0, judge: { enabled: true, dropRejected: true } }));
    const letters = result.blueprint.map((s) => s.answerLetter);
    expect([...letters].sort()).toEqual(['A', 'B', 'C', 'D']);
    // Only the item whose key is A is confirmed; the other three edits are dropped.
    expect(result.metrics).toMatchObject({ fixed: 1, rejected: 3, generated: 1 });
    expect(result.metrics.calls).toMatchObject({ editor: 4, solver: 8, judge: 4 });
    expect(result.questions[0].question).toMatch(/^EDITED /);
    expect(result.questions[0].judge).toMatchObject({ outcome: 'pass', fixed: true, solverAgrees: true });
    expect('ABCD'[result.questions[0].correctIndex]).toBe('A');
  });

  test('an explanation that contradicts the key goes to the editor even without a judge, and is dropped if it stays', async () => {
    const contradict = (prompt, n) => {
      const L = letterOf(prompt);
      const other = 'ABCD'[('ABCD'.indexOf(L) + 1) % 4];
      const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. option ${n}${l} for ${itemOf(prompt)}`);
      return JSON.stringify({ question: `Question ${n}?`, choices, correct: L, explanation: `The correct answer is ${other}.` });
    };
    const repaired = cardModel({
      writer: contradict,
      editor: (prompt) => {
        const item = JSON.parse(prompt.slice(prompt.lastIndexOf('{"question"')));
        return JSON.stringify({ ...item, explanation: `The correct answer is ${item.correct}.` });
      },
    });
    const ok = await generateExamQuestions(base({ count: 2, rng: seeded(17), callModel: repaired, concurrency: 1, maxReplacements: 0 }));
    expect(repaired.state.requests.find((r) => r.kind === 'editor').userPrompt).toMatch(/different choice than the key|正解キーとは別の選択肢/);
    expect(ok.metrics).toMatchObject({ fixed: 2, rejected: 0, generated: 2 });
    expect(ok.metrics.calls).toMatchObject({ editor: 2, solver: 0, judge: 0 });

    // The editor returns the item unchanged: still contradictory, so it is not shown.
    const stuck = cardModel({ writer: contradict });
    const dropped = await generateExamQuestions(base({ count: 2, rng: seeded(17), callModel: stuck, concurrency: 1, maxReplacements: 0 }));
    expect(dropped.metrics).toMatchObject({ fixed: 0, rejected: 2, generated: 0 });
  });

  test('links from outside the slot\'s sources are removed; the curated links are offered instead', async () => {
    const given = { title: 'Given doc', url: 'https://docs.aws.amazon.com/given/page.html', note: '' };
    const model = cardModel({
      writer: (prompt, n) => {
        const L = letterOf(prompt);
        const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. option ${n}${l} for ${itemOf(prompt)}`);
        // Question 1 cites an invented page only; question 2 also cites the card's source.
        const source = (prompt.match(/(?:Source|出典): .+ — (https:\/\/\S+)/) || [])[1];
        const explanation = n === 1
          ? `Because.\nReference: https://docs.aws.amazon.com/invented/${n}.html`
          : `Because.\nReference: ${source}\nReference: https://docs.aws.amazon.com/invented/${n}.html`;
        return JSON.stringify({ question: `Question ${n}?`, choices, correct: L, explanation });
      },
    });
    const result = await generateExamQuestions(base({ count: 2, rng: seeded(19), callModel: model, concurrency: 1, resourcesFor: () => [given] }));
    const [q1, q2] = result.questions;
    for (const question of [q1, q2]) {
      expect(question.explanation).not.toContain('invented');
      expect(question.judge.flags).toContain('url-not-allowed');
    }
    expect(result.metrics.urlsRemoved).toBe(2);
    // Nothing citable was left in question 1: the card's source and the given resource are appended.
    const slot1 = result.blueprint[q1.slotIndex];
    expect(q1.explanation).toMatch(/Recommended resources|参考リソース/);
    expect(q1.explanation).toContain(given.url);
    expect(q1.explanation).toContain(slot1.unit.card.source.url);
    expect(citableFor(slot1, [given])[0].url).toBe(slot1.unit.card.source.url);
    expect(allowedUrlsFor(slot1, [given])).toEqual(expect.arrayContaining([given.url, slot1.unit.card.source.url]));
    // Question 2 still cites its source: nothing is appended.
    expect(q2.explanation).not.toMatch(/Recommended resources|参考リソース/);
    expect(q2.explanation).toContain(result.blueprint[q2.slotIndex].unit.card.source.url);
  });

  test('the writer is only told about answers that could collide: same task or same card', () => {
    const [a, b, c] = buildExamBlueprint({ exam: SAA_C03, count: 3, unitsByTask: UNITS, rng: seeded(21) });
    const sameCard = { ...b, task: { id: 'other' }, unit: { ...b.unit, cardId: a.unit.cardId } };
    const unrelated = { ...c, task: { id: 'unrelated' }, unit: { ...c.unit, cardId: 'another-card' } };
    const taken = [
      { slot: unrelated, answer: 'Route 53 failover routing' },
      { slot: sameCard, answer: 'Same card answer' },
      { slot: { ...a, unit: null }, answer: 'Same task answer' },
      { slot: a, answer: 'its own claim is skipped' },
    ];
    expect(relatedAnswers(a, taken)).toEqual(['Same task answer', 'Same card answer']);
    expect(relatedAnswers(a, taken, 1)).toEqual(['Same task answer']);
    expect(relatedAnswers(a, [])).toEqual([]);
  });
});

test.describe('stopping early', () => {
  test('aborting stops new slots and hands over nothing that was still in the works', async () => {
    const controller = new AbortController();
    const model = cardModel({ delayMs: 10 });
    const result = await generateExamQuestions(base({
      count: 20, rng: seeded(23), callModel: model, concurrency: 2, signal: controller.signal,
      hooks: { onQuestion: (question, index) => { if (index === 2) controller.abort(); } },
    }));
    expect(result.metrics.stopped).toMatchObject({ reason: 'aborted' });
    // 3 were delivered when the abort came; at most the other worker's finished question follows.
    expect(result.questions.length).toBeGreaterThanOrEqual(3);
    expect(result.questions.length).toBeLessThanOrEqual(4);
    expect(model.state.writerCalls).toBeLessThanOrEqual(6);
    expect(result.metrics.replaced).toBe(0);
    // The model call receives the signal, so a real request is cancelled.
    expect(model.state.requests.every((r) => r.signal === controller.signal)).toBe(true);
  });

  test('an invalid key stops at once; an exhausted quota keeps what exists', async () => {
    let calls = 0;
    const bad = await generateExamQuestions(base({
      count: 10, rng: seeded(25), concurrency: 1,
      callModel: async () => { calls++; throw new AiCallError('API key not valid', { kind: 'auth', status: 400 }); },
    }));
    expect(calls).toBe(1);
    expect(bad.metrics.stopped).toEqual({ reason: 'auth', message: 'API key not valid' });
    expect(bad.metrics).toMatchObject({ generated: 0, replaced: 0 });

    const model = cardModel({ writer: (prompt, n) => { if (n > 3) throw new AiCallError('quota exceeded', { kind: 'quota', status: 429 }); return undefined; } });
    const quota = await generateExamQuestions(base({ count: 10, rng: seeded(25), callModel: model, concurrency: 1 }));
    expect(quota.metrics.stopped).toMatchObject({ reason: 'quota' });
    expect(quota.questions).toHaveLength(3);
    expect(model.state.writerCalls).toBe(4);
  });

  test('errors that keep coming stop generation after three slots in a row; a single one is replaced', async () => {
    let calls = 0;
    const down = await generateExamQuestions(base({
      count: 10, rng: seeded(27), concurrency: 1,
      callModel: async () => { calls++; throw new AiCallError('overloaded', { kind: 'server', status: 503 }); },
    }));
    // The scheduler has already retried a failed call: the slot does not ask again.
    expect(calls).toBe(3);
    expect(down.metrics.stopped).toEqual({ reason: 'errors', message: 'overloaded' });
    expect(down.metrics).toMatchObject({ errors: 3, generated: 0 });

    const model = cardModel({ writer: (prompt, n) => { if (n === 2) throw new AiCallError('one-off', { kind: 'network' }); return undefined; } });
    const blip = await generateExamQuestions(base({ count: 6, rng: seeded(27), callModel: model, concurrency: 1 }));
    expect(blip.metrics.stopped).toBeNull();
    expect(blip.metrics).toMatchObject({ errors: 1, replaced: 1, generated: 6 });
  });

  test('one incident that fails every slot in flight does not end the set', async () => {
    // A dropped connection fails the four writers that are running; the next ones go through.
    const burst = cardModel({ delayMs: 5, writer: (prompt, n) => { if (n <= 4) throw new AiCallError('Failed to fetch', { kind: 'network' }); return undefined; } });
    const result = await generateExamQuestions(base({ count: 20, rng: seeded(31), callModel: burst, concurrency: 4 }));
    expect(result.metrics.stopped).toBeNull();
    // 4 slots lost, 3 of them generated again (15% of 20), the other 16 untouched.
    expect(result.metrics).toMatchObject({ errors: 4, replaced: 3, generated: 19 });

    // Two full rounds of failures in a row do end it.
    let calls = 0;
    const down = await generateExamQuestions(base({
      count: 20, rng: seeded(31), concurrency: 4,
      callModel: async () => { calls++; throw new AiCallError('overloaded', { kind: 'server', status: 503 }); },
    }));
    expect(down.metrics.stopped).toEqual({ reason: 'errors', message: 'overloaded' });
    expect(calls).toBe(8);
    expect(down.metrics.generated).toBe(0);
  });

  test('a small set that runs out of slots on errors still reports why', async () => {
    const result = await generateExamQuestions(base({
      count: 2, rng: seeded(33), concurrency: 2,
      callModel: async () => { throw new AiCallError('Failed to fetch', { kind: 'network' }); },
    }));
    // 2 slots + 1 replacement all failed: fewer than the consecutive-error limit, yet nothing exists.
    expect(result.metrics).toMatchObject({ generated: 0, errors: 3, replaced: 1 });
    expect(result.metrics.stopped).toEqual({ reason: 'errors', message: 'Failed to fetch' });
  });

  test('a judge that fails does not lose the question: it is offered unjudged', async () => {
    const model = cardModel({ judge: () => { throw new AiCallError('judge down', { kind: 'server', status: 500 }); } });
    const result = await generateExamQuestions(base({ count: 3, rng: seeded(29), callModel: model, concurrency: 1, judge: { enabled: true } }));
    expect(result.questions).toHaveLength(3);
    expect(result.questions.every((q) => q.judge.outcome === 'unjudged')).toBe(true);
    expect(result.metrics).toMatchObject({ unjudged: 3, judged: 0 });
    expect(result.metrics.stopped).toBeNull();
  });
});
