import { test, expect } from '@playwright/test';
import {
  runDeterministicChecks,
  declaredKeyLetters,
  sanitizeExplanationUrls,
  citesAnyUrl,
  parseSolverResponse,
  parseJudgeResponse,
  decideVerdict,
  buildJudgePrompt,
  buildSolverPrompt,
  buildEditorPrompt,
  summarizeJudging,
  HARD_FLAGS,
  EDIT_BLOCKING_FLAGS,
  JUDGE_MARKER,
  SOLVER_MARKER,
  EDITOR_MARKER,
} from '../js/examJudge.js';
import { generateExamQuestions } from '../js/examGenerator.js';
import { PLAN_MARKER } from '../js/examPipeline.js';
import { AIB_C01 } from '../js/data/aib-c01.js';

/**
 * Quality evaluation (issue #225, design §8): deterministic checks, solver,
 * judge, editor — and the generator that orchestrates them with a fake model.
 */

const q = (over = {}) => ({
  question: 'A company wants X. What should the architect do?',
  choices: ['A. Use Amazon S3', 'B. Use Amazon EBS', 'C. Use Amazon EFS', 'D. Use instance store'],
  correctIndex: 0,
  explanation: 'S3 is the answer. https://docs.aws.amazon.com/s3/',
  ...over,
});

test.describe('deterministic checks', () => {
  test('clean item has no flags; structural problems are flagged', () => {
    expect(runDeterministicChecks(q(), { expectedLetter: 'A' })).toEqual([]);
    expect(runDeterministicChecks(q({ choices: ['A. a', 'B. a', 'C. c'] }))).toEqual(expect.arrayContaining(['choice-count', 'duplicate-choices']));
    expect(runDeterministicChecks(q({ choices: ['A. a', 'B. b', 'C. c', 'D. All of the above'] }))).toContain('all-of-the-above');
    expect(runDeterministicChecks(q({ correctIndex: 7 }))).toContain('correct-index');
    expect(runDeterministicChecks(q({ explanation: '' }))).toContain('missing-explanation');
  });

  test('cue leak (longest key), letter mismatch and foreign URLs are flagged', () => {
    const long = q({ choices: ['A. Use Amazon S3 with versioning, replication and lifecycle policies configured', 'B. Use EBS', 'C. Use EFS', 'D. Use instance store'] });
    expect(runDeterministicChecks(long)).toContain('longest-is-correct');
    expect(runDeterministicChecks(q(), { expectedLetter: 'C' })).toContain('letter-mismatch');
    expect(runDeterministicChecks(q(), { allowedUrls: ['https://docs.aws.amazon.com/ebs/'] })).toContain('url-not-allowed');
    expect(runDeterministicChecks(q(), { allowedUrls: ['https://docs.aws.amazon.com/s3/'] })).not.toContain('url-not-allowed');
    // The Japanese and the English address of one documentation page are the same citation.
    const ja = q({ explanation: '根拠: https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/Welcome.html。' });
    expect(runDeterministicChecks(ja, { allowedUrls: ['https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html'] })).not.toContain('url-not-allowed');
  });

  test('an explanation that argues for a different choice than the key is a hard flag', () => {
    expect(declaredKeyLetters('正解は B です。A は要件を満たしません。')).toEqual(['B']);
    expect(declaredKeyLetters('**正解: C**\nC が正解です。')).toEqual(['C']);
    expect(declaredKeyLetters('The correct answer is D. Option A is incorrect.')).toEqual(['D']);
    expect(declaredKeyLetters('Option B is correct because it is managed.')).toEqual(['B']);
    expect(declaredKeyLetters('正解は「B」です。')).toEqual(['B']);
    expect(declaredKeyLetters('選択肢 D が正解となります。')).toEqual(['D']);
    expect(declaredKeyLetters('The correct answer is A because it is serverless.\nCorrect answer: A')).toEqual(['A']);
    // Negations and plain mentions of a letter declare nothing.
    expect(declaredKeyLetters('正解は B ではなく、要件を満たす構成です。')).toEqual([]);
    expect(declaredKeyLetters('正解は C ではありません。')).toEqual([]);
    expect(declaredKeyLetters('A が正解ではない理由は、可用性の要件です。')).toEqual([]);
    expect(declaredKeyLetters('B が正解とは言えません。')).toEqual([]);
    expect(declaredKeyLetters('A は高コスト、B は運用負荷が高い。')).toEqual([]);
    expect(declaredKeyLetters('')).toEqual([]);
    // A letter that is part of a term, or the start of a noun phrase, is not a choice letter.
    for (const text of [
      'SSE-C が正解です。',
      '正解は A/B テストを使う構成です。',
      '正解は C5 インスタンスです。',
      '正解は B2B 連携の構成です。',
      '正解は A レコードのエイリアスです。',
      '正解は AWS Lambda です。',
      'Correct answer: A NAT gateway in each Availability Zone.',
      'The correct answer is D2 instances.',
      'Option A is incorrect.',
    ]) expect(declaredKeyLetters(text), text).toEqual([]);

    const mismatch = q({ explanation: '正解は B です。EBS は…' });
    expect(runDeterministicChecks(mismatch)).toContain('explanation-key-mismatch');
    expect(HARD_FLAGS.has('explanation-key-mismatch')).toBe(true);
    expect(EDIT_BLOCKING_FLAGS).toContain('explanation-key-mismatch');
    expect(runDeterministicChecks(q({ explanation: '正解は A です。' }))).not.toContain('explanation-key-mismatch');
    // Without a judge it still forces a fix, with an instruction the editor can act on.
    const verdict = decideVerdict({ flags: runDeterministicChecks(mismatch), judge: null, correctLetter: 'A' });
    expect(verdict.outcome).toBe('fix');
    expect(verdict.issues.join(' ')).toMatch(/different choice than the key|正解キーとは別の選択肢/);
  });
});

test.describe('explanation links', () => {
  const allowed = ['https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html', 'https://aws.amazon.com/blogs/storage/a-post/'];

  test('links outside the allow-list are removed; allowed ones (either language) stay', () => {
    const text = [
      'S3 は耐久性が高いためです。',
      '参考: https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/Welcome.html',
      '参考: https://docs.aws.amazon.com/made/up/page.html',
      '- [ブログ](https://aws.amazon.com/blogs/storage/a-post/)',
      '- [存在しないページ](https://docs.aws.amazon.com/nope.html)',
      '詳細は https://example.com/x を参照してください。',
    ].join('\n');
    const { text: out, removed } = sanitizeExplanationUrls(text, allowed);
    expect(removed).toEqual(['https://docs.aws.amazon.com/made/up/page.html', 'https://docs.aws.amazon.com/nope.html', 'https://example.com/x']);
    expect(out).toContain('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/Welcome.html');
    expect(out).toContain('[ブログ](https://aws.amazon.com/blogs/storage/a-post/)');
    expect(out).not.toContain('made/up');
    // A Markdown link keeps its label; a line that only held the citation goes; prose stays readable.
    expect(out).toContain('- 存在しないページ');
    expect(out.split('\n')).toHaveLength(5);
    expect(out).toContain('詳細は を参照してください。');
    expect(citesAnyUrl(out, allowed)).toBe(true);
  });

  test('nothing is touched without an allow-list or when every link is allowed', () => {
    const text = '参考: https://docs.aws.amazon.com/anything.html';
    expect(sanitizeExplanationUrls(text, [])).toEqual({ text, removed: [] });
    expect(sanitizeExplanationUrls(text, undefined)).toEqual({ text, removed: [] });
    const ok = '参考: https://aws.amazon.com/blogs/storage/a-post/。';
    expect(sanitizeExplanationUrls(ok, allowed)).toEqual({ text: ok, removed: [] });
  });

  test('a reference heading whose every entry was removed does not dangle', () => {
    const { text: out } = sanitizeExplanationUrls('正解は A です。\n\n参考:\n- https://docs.aws.amazon.com/x.html\n- https://docs.aws.amazon.com/y.html', allowed);
    expect(out).toBe('正解は A です。');
    expect(citesAnyUrl(out, allowed)).toBe(false);
    // In the middle of the text too — but a heading that keeps an entry stays.
    expect(sanitizeExplanationUrls('前文。\n**参考**\n- https://docs.aws.amazon.com/x.html\n\n補足です。', allowed).text).toBe('前文。\n\n補足です。');
    const partly = `参考:\n- https://docs.aws.amazon.com/x.html\n- ${allowed[1]}`;
    expect(sanitizeExplanationUrls(partly, allowed).text).toBe(`参考:\n- ${allowed[1]}`);
  });

  test('text glued to a URL is never taken for part of it (Japanese prose has no space after a URL)', () => {
    const ok = allowed[0];
    // An allowed URL stays, and so does everything around it.
    for (const text of [
      `詳細は公式ドキュメント（${ok}）を参照してください。A は可用性の要件を満たしません。`,
      `詳細は${ok}を参照してください。選択肢Aは誤りです。`,
      `参考: ${ok}、${allowed[1]}`,
      `**Reference: ${ok}**`,
      `出典は \`${ok}\` です。`,
      `「${ok}」より。`,
    ]) {
      expect(sanitizeExplanationUrls(text, allowed), text).toEqual({ text, removed: [] });
      expect(citesAnyUrl(text, allowed), text).toBe(true);
      expect(runDeterministicChecks(q({ explanation: text }), { allowedUrls: allowed }), text).not.toContain('url-not-allowed');
    }
    // A URL that is not allowed goes; the prose around it does not.
    const bad = 'https://docs.aws.amazon.com/invented.html';
    expect(sanitizeExplanationUrls(`詳細は公式ドキュメント（${bad}）を参照してください。A は可用性の要件を満たしません。`, allowed))
      .toEqual({ text: '詳細は公式ドキュメントを参照してください。A は可用性の要件を満たしません。', removed: [bad] });
    expect(sanitizeExplanationUrls(`根拠は${bad}と${ok}です。`, allowed)).toEqual({ text: `根拠はと${ok}です。`, removed: [bad] });
    expect(sanitizeExplanationUrls(`**Reference: ${bad}**`, allowed)).toEqual({ text: '', removed: [bad] });
    expect(sanitizeExplanationUrls(`See \`${bad}\` for details.`, allowed)).toEqual({ text: 'See for details.', removed: [bad] });
  });

  test('Markdown links: a title is understood, and a link shown by its own URL is removed once', () => {
    const bad = 'https://evil.example/x';
    expect(sanitizeExplanationUrls(`- [doc](${bad} "title")\n- [ok](${allowed[0]} "t")`, allowed)).toEqual({ text: `- doc\n- [ok](${allowed[0]} "t")`, removed: [bad] });
    expect(sanitizeExplanationUrls(`読む: [${bad}](${bad})。次へ。`, allowed)).toEqual({ text: '読む:。次へ。', removed: [bad] });
  });

  test('a line of whitespace does not stall the check', () => {
    const started = Date.now();
    const text = `${' '.repeat(5000)}https://docs.aws.amazon.com/x.html\n${' '.repeat(5000)}x`;
    expect(sanitizeExplanationUrls(text, allowed).removed).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

test.describe('prompts and parsers', () => {
  test('prompts carry their markers and the item; parsers are tolerant', () => {
    expect(buildSolverPrompt(q()).userPrompt).toContain(SOLVER_MARKER);
    expect(buildSolverPrompt(q()).userPrompt).not.toContain('S3 is the answer');
    const jp = buildJudgePrompt({ question: q(), material: 'MAT', design: 'DES', level: 'Associate', solver: { letter: 'B', agrees: false } });
    expect(jp.userPrompt).toContain(JUDGE_MARKER);
    expect(jp.userPrompt).toContain('MAT');
    expect(jp.userPrompt).toMatch(/answered B|B と答えました/);
    expect(buildEditorPrompt({ question: q(), issues: ['too long'] }).userPrompt).toContain(EDITOR_MARKER);
    expect(parseSolverResponse('```json\n{"answer":"c","confidence":4}\n```')).toEqual({ letter: 'C', confidence: 4 });
    expect(parseSolverResponse('I think B.')).toEqual({ letter: null, confidence: null });
    const judge = parseJudgeResponse('{"accuracy":5,"uniqueness":4,"distractors":3,"fit":4,"cues":5,"verdict":"pass","issues":[],"fix":""}');
    expect(judge.total).toBe(21);
    expect(judge.verdict).toBe('pass');
    expect(parseJudgeResponse('{"accuracy":"x"}')).toBeNull();
  });
});

test.describe('decideVerdict', () => {
  const good = { scores: { accuracy: 5, uniqueness: 5, distractors: 4, fit: 4, cues: 4 }, total: 22, verdict: 'pass', issues: [], fix: '' };
  test('passes a clean, agreed item; is unjudged without a judge', () => {
    expect(decideVerdict({ flags: [], judge: good, solverLetter: 'A', correctLetter: 'A' }).outcome).toBe('pass');
    expect(decideVerdict({ flags: [], judge: null, solverLetter: null, correctLetter: 'A' }).outcome).toBe('unjudged');
    expect(decideVerdict({ flags: ['duplicate-choices'], judge: null, correctLetter: 'A' }).outcome).toBe('fix');
  });
  test('rejects wrong keys; fixes low axes, judge "fix", ambiguity and cue leaks', () => {
    expect(decideVerdict({ flags: [], judge: { ...good, scores: { ...good.scores, accuracy: 2 } }, correctLetter: 'A' }).outcome).toBe('reject');
    expect(decideVerdict({ flags: [], judge: { ...good, verdict: 'reject' }, correctLetter: 'A' }).outcome).toBe('reject');
    expect(decideVerdict({ flags: [], judge: { ...good, scores: { ...good.scores, distractors: 2 } }, correctLetter: 'A' }).outcome).toBe('fix');
    expect(decideVerdict({ flags: [], judge: { ...good, verdict: 'fix', issues: ['x'] }, correctLetter: 'A' }).issues).toContain('x');
    // Solver disagreement alone is a soft flag; with weak uniqueness it forces a fix.
    expect(decideVerdict({ flags: [], judge: good, solverLetter: 'B', correctLetter: 'A' }).outcome).toBe('pass');
    expect(decideVerdict({ flags: [], judge: good, solverLetter: 'B', correctLetter: 'A' }).flags).toContain('solver-disagrees');
    expect(decideVerdict({ flags: [], judge: { ...good, scores: { ...good.scores, uniqueness: 3 } }, solverLetter: 'B', correctLetter: 'A' }).outcome).toBe('fix');
    expect(decideVerdict({ flags: ['longest-is-correct'], judge: good, correctLetter: 'A' }).outcome).toBe('fix');
  });
  test('summarizeJudging aggregates outcomes', () => {
    const s = summarizeJudging([{ judge: { outcome: 'pass', score: 22 } }, { judge: { outcome: 'pass', score: 20, fixed: true } }, { judge: { outcome: 'unjudged' } }, {}]);
    expect(s).toEqual({ judged: 2, passed: 2, fixed: 1, unjudged: 2, avgScore: 21 });
  });
});

// ─── Generator with a scripted model ────────────────────────

const CONCEPTS = ['経営層のスポンサーを確保する', 'クロスファンクショナルチームに説明責任を置く', '透明なコミュニケーションで懸念に対処する', 'リスク回避の文化に介入する', 'ハッカソンで AI リテラシーを加速する', '人の役割を監督・協働へ移行する'];

function scriptedModel(log, { badSlot = 3, rejectSlot = 4 } = {}) {
  let writerCalls = 0;
  return async ({ userPrompt, kind }) => {
    log.push(kind);
    if (userPrompt.includes(PLAN_MARKER)) {
      const n = (userPrompt.match(/^\d+\. /gm) || []).length;
      return JSON.stringify(Array.from({ length: n }, (_, i) => ({ slot: i + 1, concept: `計画概念 ${i + 1}: ${CONCEPTS[i % CONCEPTS.length]}`, scenario: 's', distractors: ['d1', 'd2'] })));
    }
    if (userPrompt.includes(SOLVER_MARKER)) {
      // A competent solver: the key is the choice that carries the planned concept.
      const key = (userPrompt.match(/^([A-D])\. 計画概念/m) || [])[1] || 'A';
      return JSON.stringify({ answer: key, confidence: 3 });
    }
    if (userPrompt.includes(JUDGE_MARKER)) {
      // The judge sees the design line; use the slot's concept number to script outcomes.
      const m = userPrompt.match(/計画概念 (\d+)/);
      const slotNo = m ? Number(m[1]) : 0;
      if (slotNo === badSlot) return '{"accuracy":4,"uniqueness":4,"distractors":2,"fit":4,"cues":4,"verdict":"fix","issues":["distractors too obvious"],"fix":"make B plausible"}';
      if (slotNo === rejectSlot) return '{"accuracy":1,"uniqueness":2,"distractors":2,"fit":3,"cues":3,"verdict":"reject","issues":["key is wrong"],"fix":""}';
      return '{"accuracy":5,"uniqueness":5,"distractors":4,"fit":4,"cues":4,"verdict":"pass","issues":[],"fix":""}';
    }
    if (userPrompt.includes(EDITOR_MARKER)) {
      const item = JSON.parse(userPrompt.slice(userPrompt.lastIndexOf('{')));
      return JSON.stringify({ ...item, explanation: `${item.explanation} (edited)` });
    }
    // writer
    writerCalls += 1;
    const pinned = (userPrompt.match(/正解が問う概念（これに限定する）: (.+)|The correct answer must test exactly this concept: (.+)/) || []);
    const concept = pinned[1] || pinned[2] || `概念 ${writerCalls}`;
    const letter = (userPrompt.match(/選択肢 ([A-D]) に配置|at choice ([A-D])/) || []);
    const L = letter[1] || letter[2] || 'A';
    // The 2nd writer call repeats the 1st answer to trigger the duplicate regeneration.
    const answer = writerCalls === 2 ? `計画概念 1: ${CONCEPTS[0]}` : concept;
    const choices = ['A', 'B', 'C', 'D'].map((l, k) => `${l}. ${l === L ? answer : `誤答 ${writerCalls}: ${CONCEPTS[(writerCalls + k) % CONCEPTS.length]}`}`);
    // A stem in the form of the exam (js/examStyle.js), so only the scripted verdicts decide what is edited.
    const stem = `ある企業は、生成 AI を全社の業務に導入する計画を進めており、経営層は投資判断の根拠を求めています（問題 ${writerCalls}: ${concept}）。この状況で最も適切な対応はどれですか。`;
    return JSON.stringify({ question: stem, choices, correct: L, explanation: `解説 ${writerCalls}` });
  };
}

// The concurrent / streaming behaviour of the generator (several slots at once,
// questions handed over one by one, replacements, abort, error stops) is covered
// in tests/exam-generator.spec.mjs. These two run ONE slot at a time, without
// replacements, to pin down the stages a single question goes through.
test.describe('generateExamQuestions', () => {
  test('runs plan → write → judge → fix, drops rejected items and reports metrics', async () => {
    const log = [];
    const saved = [];
    const result = await generateExamQuestions({
      exam: AIB_C01, count: 6, level: 'Business', rng: () => 0.3,
      systemPrompt: 'SYS',
      baseUserPrompt: (slot) => `BASE ${slot.task?.id}`,
      resourcesFor: () => [{ title: 'CAF', url: 'https://docs.aws.amazon.com/whitepapers/latest/aws-caf-for-ai/aws-caf-for-ai.html', note: '' }],
      callModel: scriptedModel(log),
      judge: { enabled: true, dropRejected: true },
      concurrency: 1,
      maxReplacements: 0,
      hooks: { onQuestion: (question, index) => saved.push([index, question.unitId]) },
    });
    const m = result.metrics;
    expect(m.calls.planner).toBe(1);         // no card units were given: every slot is planned
    expect(m.calls.writer).toBe(7);          // 6 slots + 1 duplicate regeneration
    expect(m.calls.solver).toBe(7);          // 6 items + the re-solve of the edited one
    expect(m.calls.judge).toBe(6);
    expect(m.calls.editor).toBe(1);          // the "fix" verdict
    expect(m.duplicatesRegenerated).toBe(1);
    expect(m.fixed).toBe(1);
    expect(m.rejected).toBe(1);
    expect(m.replaced).toBe(0);
    expect(m.generated).toBe(5);
    expect(result.questions).toHaveLength(5);
    expect(saved).toHaveLength(5);
    expect(result.questions.every((x) => x.judge && ['pass', 'unjudged'].includes(x.judge.outcome))).toBe(true);
    const fixedQ = result.questions.find((x) => x.judge.fixed);
    expect(fixedQ.explanation).toContain('(edited)');
    // The solver confirmed the edited item's key.
    expect(fixedQ.judge.solverAgrees).toBe(true);
    expect(m.passed).toBe(5);
    expect(m.largestCluster).toBe(1);
    // Call order per question: writer(s) → solver + judge together (→ editor → solver).
    expect(log.slice(0, 4)).toEqual(['planner', 'writer', 'solver', 'judge']);
    expect(log.join(' ')).toContain('editor solver');
  });

  test('without judging only planner and writers are called; a failing planner falls back to the blueprint', async () => {
    const log = [];
    const model = scriptedModel(log);
    const result = await generateExamQuestions({
      exam: AIB_C01, count: 5, level: 'Business', rng: () => 0.6,
      systemPrompt: 'SYS', baseUserPrompt: () => 'BASE',
      callModel: async (req) => (req.kind === 'planner' ? 'not json' : model(req)),
      judge: { enabled: false },
    });
    expect(result.metrics.planFailed).toBe(true);
    expect(result.metrics.calls).toMatchObject({ planner: 1, solver: 0, judge: 0, editor: 0 });
    expect(result.questions).toHaveLength(5);
    expect(result.questions.every((x) => x.judge.outcome === 'unjudged')).toBe(true);
    // Short sessions skip the planner entirely.
    const short = await generateExamQuestions({ exam: AIB_C01, count: 2, level: 'Business', systemPrompt: 'SYS', baseUserPrompt: () => 'BASE', callModel: scriptedModel([]), judge: { enabled: false } });
    expect(short.metrics.calls.planner).toBe(0);
  });
});
