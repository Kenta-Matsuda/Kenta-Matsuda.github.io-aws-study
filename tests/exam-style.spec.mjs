import { test, expect } from '@playwright/test';
import {
  EXAM_STYLE,
  STYLE_FIX_FLAGS,
  STYLE_ADVISORY_FLAGS,
  styleFor,
  measureText,
  splitSentences,
  closingSentence,
  checkExamStyle,
  styleIssueText,
  buildStyleBrief,
  buildExamStyleGuide,
  summarizeStyle,
} from '../js/examStyle.js';
import {
  EXAM_MOCK_CONFIG,
  buildQuizSystemPrompt,
  buildMockQuizSystemPrompt,
  buildSpeedQuizSystemPrompt,
} from '../js/quiz.js';
import {
  runDeterministicChecks,
  decideVerdict,
  buildJudgePrompt,
  buildEditorPrompt,
  JUDGE_MARKER,
  SOLVER_MARKER,
  EDITOR_MARKER,
} from '../js/examJudge.js';
import { generateExamQuestions } from '../js/examGenerator.js';
import { SAA_C03 } from '../js/data/saa-c03.js';

/**
 * The form of the real exam (js/examStyle.js): what the writer is told, what
 * is checked in code afterwards, and what the judge and the editor do with it.
 */

const JA_STEM = 'ある企業は、単一の AWS リージョンにある Amazon EC2 インスタンスで社内向けのウェブアプリケーションを運用しています。アプリケーションは 1 日あたり約 500 GB のログを生成し、同社はこのログを 7 年間保存する必要があります。保存後 30 日を過ぎたログが読み出されることはほとんどありません。運用上のオーバーヘッドを最小限に抑えて、これらの要件を最もコスト効率よく満たすソリューションはどれですか。';
const JA_CHOICES = [
  'A. ログを Amazon S3 Standard に保存し、30 日後に S3 Glacier Deep Archive へ移行するライフサイクルルールを設定する。',
  'B. ログを Amazon S3 Standard に保存し、30 日後に S3 標準 – 低頻度アクセスへ移行するライフサイクルルールを設定する。',
  'C. ログを Amazon EBS ボリュームに保存し、スナップショットを毎日取得して 7 年間保持するポリシーを設定する。',
  'D. ログを Amazon EFS に保存し、30 日後に低頻度アクセスストレージクラスへ移行するライフサイクルポリシーを設定する。',
];
const EN_STEM = 'A company runs an internal web application on Amazon EC2 instances in a single AWS Region. The application produces about 500 GB of logs each day, and the company must keep the logs for 7 years. Logs are rarely read after the first 30 days, and the operations team is small. Which solution will meet these requirements MOST cost-effectively?';
const EN_CHOICES = [
  'A. Store the logs in Amazon S3 Standard. Configure a lifecycle rule that moves them to S3 Glacier Deep Archive after 30 days.',
  'B. Store the logs in Amazon S3 Standard. Configure a lifecycle rule that moves them to S3 Standard-Infrequent Access after 30 days.',
  'C. Store the logs on Amazon EBS volumes. Take a snapshot every day and keep the snapshots for 7 years.',
  'D. Store the logs in Amazon EFS. Configure a lifecycle policy that moves them to the Infrequent Access storage class after 30 days.',
];
const SHORT_CHOICES = ['A. Amazon S3', 'B. Amazon EBS', 'C. Amazon EFS', 'D. AWS Backup'];
const item = (over = {}) => ({ question: JA_STEM, choices: JA_CHOICES, correctIndex: 0, explanation: '正解は A です。', ...over });

test.describe('style table', () => {
  test('every level of the mock configuration has a style, and the lengths grow with the level', () => {
    for (const { level } of Object.values(EXAM_MOCK_CONFIG)) expect(EXAM_STYLE[level], level).toBeTruthy();
    for (const unit of ['ja', 'en']) {
      expect(EXAM_STYLE.Foundational.stem[unit][0]).toBeLessThan(EXAM_STYLE.Associate.stem[unit][0]);
      expect(EXAM_STYLE.Associate.stem[unit][0]).toBeLessThan(EXAM_STYLE.Professional.stem[unit][0]);
      expect(EXAM_STYLE.Associate.choice[unit][1]).toBeLessThan(EXAM_STYLE.Professional.choice[unit][1]);
      for (const style of Object.values(EXAM_STYLE)) {
        expect(style.stem[unit][0]).toBeLessThan(style.stem[unit][1]);
        expect(style.choice[unit][0]).toBeLessThan(style.choice[unit][1]);
      }
    }
    expect(styleFor('no such level')).toBe(EXAM_STYLE.Associate);
    // A flag is either repaired or only recorded, never both.
    for (const f of STYLE_FIX_FLAGS) expect(STYLE_ADVISORY_FLAGS.has(f)).toBe(false);
  });
});

test.describe('measuring text', () => {
  test('Japanese is counted in characters, anything else in words', () => {
    expect(measureText('ある企業は Amazon S3 を使用しています。')).toEqual({ unit: 'ja', length: 'ある企業はAmazonS3を使用しています。'.length });
    expect(measureText('A company uses Amazon S3.')).toEqual({ unit: 'en', length: 5 });
    // A choice is measured in the unit of its stem, even when it is only a service name.
    expect(measureText('Amazon S3', 'ja')).toEqual({ unit: 'ja', length: 8 });
    expect(measureText('')).toEqual({ unit: 'en', length: 0 });
    expect(measureText(null)).toEqual({ unit: 'en', length: 0 });
  });

  test('the closing sentence is found in both languages; decimals and the "choose" note do not split it', () => {
    expect(splitSentences(JA_STEM)).toHaveLength(4);
    expect(closingSentence(JA_STEM)).toBe('運用上のオーバーヘッドを最小限に抑えて、これらの要件を最もコスト効率よく満たすソリューションはどれですか。');
    expect(closingSentence(EN_STEM)).toBe('Which solution will meet these requirements MOST cost-effectively?');
    const en = 'The SLA is 99.99%. e.g. this stays. Which solution will meet these requirements? (Choose two.)';
    expect(splitSentences(en)).toEqual(['The SLA is 99.99%. e.g. this stays.', 'Which solution will meet these requirements?']);
    expect(closingSentence('同社は可用性を高めたいと考えています。これらの要件を満たす手順の組み合わせはどれですか。（2 つ選択してください。）')).toBe('これらの要件を満たす手順の組み合わせはどれですか。');
    expect(closingSentence('')).toBe('');
  });
});

test.describe('checkExamStyle', () => {
  test('an item in the form of the exam has no flags, in Japanese and in English', () => {
    const ja = checkExamStyle(item(), { level: 'Associate' });
    expect(ja).toMatchObject({ flags: [], unit: 'ja', closingIsQuestion: true });
    expect(ja.stemLength).toBeGreaterThanOrEqual(EXAM_STYLE.Associate.stem.ja[0]);
    expect(ja.stemLength).toBeLessThanOrEqual(EXAM_STYLE.Associate.stem.ja[1]);
    const en = checkExamStyle(item({ question: EN_STEM, choices: EN_CHOICES }), { level: 'Associate' });
    expect(en).toMatchObject({ flags: [], unit: 'en', closingIsQuestion: true });
    expect(en.stemLength).toBeGreaterThanOrEqual(EXAM_STYLE.Associate.stem.en[0]);
    expect(en.choiceLengths.every((n) => n >= EXAM_STYLE.Associate.choice.en[0] && n <= EXAM_STYLE.Associate.choice.en[1])).toBe(true);
  });

  test('a stem far shorter than the exam is flagged — except for a definition', () => {
    const short = item({ question: 'Amazon S3 Glacier Deep Archive の説明として正しいものはどれですか。', choices: SHORT_CHOICES });
    expect(checkExamStyle(short, { level: 'Associate' }).flags).toContain('stem-too-short');
    expect(checkExamStyle(short, { level: 'Associate', typeId: 'define' }).flags).not.toContain('stem-too-short');
    // The same line is an ordinary Foundational question.
    expect(checkExamStyle(short, { level: 'Foundational' }).flags).not.toContain('stem-too-short');
    expect(checkExamStyle(item({ question: 'Which service stores objects?', choices: SHORT_CHOICES }), { level: 'Associate' }).flags).toContain('stem-too-short');
    // Far longer than the exam is only recorded.
    const long = item({ question: `${JA_STEM.repeat(3)}` });
    expect(checkExamStyle(long, { level: 'Associate' }).flags).toContain('stem-too-long');
    expect(STYLE_FIX_FLAGS.has('stem-too-long')).toBe(false);
  });

  test('the stem has to end with a question', () => {
    const ja = item({ question: JA_STEM.replace('満たすソリューションはどれですか。', '満たすソリューションを選択してください。') });
    expect(checkExamStyle(ja, { level: 'Associate' })).toMatchObject({ closingIsQuestion: false });
    expect(checkExamStyle(ja, { level: 'Associate' }).flags).toContain('no-closing-question');
    const en = item({ question: EN_STEM.replace('Which solution will meet these requirements MOST cost-effectively?', 'Select the most cost-effective solution.'), choices: EN_CHOICES });
    expect(checkExamStyle(en, { level: 'Associate' }).flags).toContain('no-closing-question');
    // The note of a multiple-response question comes after the question.
    const choose = item({ question: `${EN_STEM} (Choose two.)`, choices: EN_CHOICES });
    expect(checkExamStyle(choose, { level: 'Associate' }).flags).not.toContain('no-closing-question');
  });

  test('a question asked in the negative is flagged; a negative requirement in the scenario is not', () => {
    const ja = item({ question: JA_STEM.replace('満たすソリューションはどれですか。', '満たす方法として正しくないものはどれですか。') });
    expect(checkExamStyle(ja, { level: 'Associate' }).flags).toContain('negative-stem');
    const en = item({ question: 'A company stores backups in Amazon S3 and reviews the storage classes that it can use for data that is rarely read. The company wants to understand the options before it decides. Which of the following is NOT a benefit of S3 Glacier Deep Archive?', choices: EN_CHOICES });
    expect(checkExamStyle(en, { level: 'Associate' }).flags).toContain('negative-stem');
    const requirementEn = item({ question: EN_STEM.replace('Logs are rarely read', 'The logs must NOT be reachable from the internet. Logs are rarely read'), choices: EN_CHOICES });
    expect(checkExamStyle(requirementEn, { level: 'Associate' }).flags).toEqual([]);
    const requirementJa = item({ question: JA_STEM.replace('保存後 30 日', 'ログにはインターネットからアクセスできないようにする必要があります。保存後 30 日') });
    expect(checkExamStyle(requirementJa, { level: 'Associate' }).flags).toEqual([]);
  });

  test('a stem that addresses the reader is flagged', () => {
    const ja = item({ question: `あなたはこの企業のソリューションアーキテクトです。${JA_STEM}` });
    expect(checkExamStyle(ja, { level: 'Associate' }).flags).toContain('second-person-stem');
    const en = item({ question: `You are a solutions architect. ${EN_STEM}`, choices: EN_CHOICES });
    expect(checkExamStyle(en, { level: 'Associate' }).flags).toContain('second-person-stem');
    expect(checkExamStyle(item({ question: EN_STEM, choices: EN_CHOICES }), { level: 'Associate' }).flags).not.toContain('second-person-stem');
  });

  test('one-line choices are flagged where the exam has multi-step choices', () => {
    const oneLiners = item({ question: JA_STEM.repeat(2), choices: SHORT_CHOICES });
    expect(checkExamStyle(oneLiners, { level: 'Professional' }).flags).toContain('choices-too-short');
    // An Associate question may ask for a service; so may a definition at any level.
    expect(checkExamStyle(oneLiners, { level: 'Associate' }).flags).not.toContain('choices-too-short');
    expect(checkExamStyle(oneLiners, { level: 'Professional', typeId: 'define' }).flags).not.toContain('choices-too-short');
    expect(checkExamStyle(item({ question: JA_STEM.repeat(2) }), { level: 'Professional' }).flags).not.toContain('choices-too-short');
  });

  test('uneven or mixed choices are recorded, not repaired', () => {
    const uneven = item({ choices: [JA_CHOICES[0], 'B. Amazon EBS を使用する。', JA_CHOICES[2], JA_CHOICES[3]] });
    expect(checkExamStyle(uneven, { level: 'Associate' }).flags).toContain('choices-unbalanced');
    const mixed = item({ choices: [JA_CHOICES[0], JA_CHOICES[1].replace(/。$/, ''), JA_CHOICES[2], JA_CHOICES[3]] });
    expect(checkExamStyle(mixed, { level: 'Associate' }).flags).toContain('choice-form-mixed');
    // Service names of different length are not a cue.
    expect(checkExamStyle(item({ choices: ['A. Amazon S3', 'B. AWS Elastic Beanstalk', 'C. Amazon EFS', 'D. AWS Backup'] }), { level: 'Foundational' }).flags).toEqual([]);
    for (const f of ['choices-unbalanced', 'choice-form-mixed']) {
      expect(STYLE_ADVISORY_FLAGS.has(f)).toBe(true);
      expect(styleIssueText(f, { level: 'Associate' })).toBeNull();
    }
  });

  test('an item without a question has nothing to compare', () => {
    expect(checkExamStyle({ question: '', choices: [] }).flags).toEqual([]);
    expect(checkExamStyle(null).flags).toEqual([]);
  });
});

test.describe('instructions', () => {
  test('every flag that is repaired has an instruction for the editor, in both languages', () => {
    for (const flag of STYLE_FIX_FLAGS) {
      expect(styleIssueText(flag, { level: 'Associate' }), flag).toMatch(/\S/);
      expect(styleIssueText(flag, { level: 'Associate', en: true }), flag).toMatch(/\S/);
    }
    expect(styleIssueText('stem-too-short', { level: 'Associate' })).toContain('140〜340 文字');
    expect(styleIssueText('stem-too-short', { level: 'Professional', en: true })).toContain('110-240 words');
    expect(styleIssueText('choices-too-short', { level: 'Professional' })).toContain('80〜260 文字');
    expect(styleIssueText('letter-mismatch')).toBeNull();
  });

  test('the writer guide states the form of the level and how wrong choices are built', () => {
    const ja = buildExamStyleGuide('Associate');
    expect(ja).toContain('140〜340 文字');
    expect(ja).toContain('ある企業は');
    expect(ja).toContain('これらの要件を満たすソリューションはどれですか。');
    expect(ja).toContain('否定形');
    expect(ja).toContain('惜しい案');
    expect(ja).toContain('30〜130 文字');
    const pro = buildExamStyleGuide('Professional', true);
    expect(pro).toContain('110-240 words');
    expect(pro).toContain('LEAST operational overhead');
    expect(pro).toContain('ONE decisive point');
    expect(pro).toContain('30-95 words');
    expect(buildExamStyleGuide('Foundational')).toContain('サービス名・機能名');
    expect(buildExamStyleGuide('Foundational')).not.toContain('〜する。');
    expect(buildExamStyleGuide('no such level')).toBe(buildExamStyleGuide('Associate'));
    expect(buildStyleBrief('Associate')).toContain('140〜340 文字');
    expect(buildStyleBrief('Foundational', true)).toMatch(/service \/ feature names/);
  });

  test('scenario prompts carry the guide for the level; the speed run does not', () => {
    // The prompts follow the UI locale, which this file does not set: either language is accepted.
    const FORM = /【本番試験の形式（厳守）】|\[Form of the real exam/;
    const mock = buildMockQuizSystemPrompt('SAP-C03', 'SAP', 'Professional');
    expect(mock).toMatch(FORM);
    expect(mock).toMatch(/280〜640 文字|110-240 words/);
    expect(mock).toMatch(/【誤答の作り方|\[Wrong choices/);
    // An unknown level falls back to Associate in the description and in the form alike.
    expect(buildMockQuizSystemPrompt('X', 'X', 'Nope')).toMatch(/140〜340 文字|55-125 words/);
    const quick = buildQuizSystemPrompt('SAA-C03', 'SAA', 'Associate');
    expect(quick).toMatch(FORM);
    expect(quick).toMatch(/140〜340 文字|55-125 words/);
    expect(buildQuizSystemPrompt('SAA-C03', 'SAA')).not.toMatch(FORM);
    expect(buildSpeedQuizSystemPrompt('SAA-C03', 'SAA')).not.toMatch(FORM);
    // The JSON contract is still the last thing the writer reads.
    expect(mock.trimEnd().endsWith('```')).toBe(true);
    expect(quick).toContain('"correct": "B"');
  });
});

test.describe('checks, judge and editor', () => {
  const short = item({ question: 'Amazon S3 の用途はどれですか。', choices: SHORT_CHOICES });
  const good = { scores: { accuracy: 5, uniqueness: 5, distractors: 4, fit: 4, cues: 4 }, total: 22, verdict: 'pass', issues: [], fix: '' };

  test('the form is only compared when a style is given', () => {
    expect(runDeterministicChecks(short)).toEqual([]);
    expect(runDeterministicChecks(short, { style: { level: 'Associate' } })).toContain('stem-too-short');
    expect(runDeterministicChecks(short, { style: { level: 'Associate', typeId: 'define' } })).toContain('stem-too-short'); // 20 characters: short even for a definition
    expect(runDeterministicChecks(item(), { style: { level: 'Associate' } })).toEqual([]);
    // A missing question is one problem, not four.
    expect(runDeterministicChecks(item({ question: '' }), { style: { level: 'Associate' } })).toEqual(['missing-question']);
  });

  test('an item that is off form is sent to the editor once, with what to change', () => {
    const verdict = decideVerdict({ flags: ['stem-too-short', 'second-person-stem'], judge: good, solverLetter: 'A', correctLetter: 'A', level: 'Associate' });
    expect(verdict.outcome).toBe('fix');
    expect(verdict.issues.join('\n')).toMatch(/140〜340 文字|55-125 words/);
    expect(verdict.issues.join('\n')).toMatch(/三人称|third person/);
    // Recorded-only flags do not cost an editor call.
    expect(decideVerdict({ flags: ['choices-unbalanced', 'stem-too-long'], judge: good, solverLetter: 'A', correctLetter: 'A', level: 'Associate' }).outcome).toBe('pass');
    // With the review switched off nothing is repaired: the flags are only kept.
    const off = decideVerdict({ flags: ['stem-too-short'], judge: null, correctLetter: 'A', level: 'Associate' });
    expect(off).toMatchObject({ outcome: 'unjudged', flags: ['stem-too-short'] });
    // A wrong key still outranks the form.
    const reject = decideVerdict({ flags: ['stem-too-short'], judge: { ...good, verdict: 'reject' }, solverLetter: 'A', correctLetter: 'A', level: 'Associate' });
    expect(reject.outcome).toBe('reject');
  });

  test('the judge is told the form of the level; judge and editor know what a near miss is', () => {
    const judge = buildJudgePrompt({ question: item(), level: 'Associate' });
    expect(judge.userPrompt).toContain(JUDGE_MARKER);
    expect(judge.userPrompt).toMatch(/このレベルの本番試験の形式|Form of the real exam at this level/);
    expect(judge.userPrompt).toMatch(/140〜340 文字|55-125 words/);
    expect(judge.systemPrompt).toMatch(/惜しい案|near miss/);
    expect(buildJudgePrompt({ question: item() }).userPrompt).not.toMatch(/本番試験の形式|Form of the real exam/);
    expect(buildEditorPrompt({ question: item(), issues: ['x'] }).systemPrompt).toMatch(/惜しい案|near miss/);
  });
});

test.describe('summarizeStyle', () => {
  test('reports how much of a set is within the range of the level', () => {
    const report = summarizeStyle([
      item({ question: EN_STEM, choices: EN_CHOICES }),
      item({ question: 'Which service stores objects?', choices: SHORT_CHOICES }),
    ], { level: 'Associate' });
    expect(report).toMatchObject({ count: 2, unit: 'en', stemRange: [55, 125], choiceRange: [12, 45], stemInRange: 0.5, choiceInRange: 0.5, closingQuestion: 1 });
    expect(report.flags).toEqual({ 'stem-too-short': 1 });
    expect(summarizeStyle([item()], { level: 'Associate' })).toMatchObject({ count: 1, unit: 'ja', stemInRange: 1, choiceInRange: 1, closingQuestion: 1, flags: {} });
    expect(summarizeStyle([])).toBeNull();
    expect(summarizeStyle(null)).toBeNull();
  });
});

test.describe('generator', () => {
  const PASS = '{"accuracy":5,"uniqueness":5,"distractors":4,"fit":4,"cues":4,"verdict":"pass","issues":[],"fix":""}';
  const letterOf = (prompt) => (prompt.match(/選択肢 ([A-D]) に配置|at choice ([A-D])/) || []).slice(1).find(Boolean) || 'A';
  // Two different questions in the form of the exam; the key is marked so the scripted solver finds it.
  const DRAFTS = [
    { stem: EN_STEM, key: 'KEY Store the logs in Amazon S3 Standard. Configure a lifecycle rule that moves them to S3 Glacier Deep Archive after 30 days.', wrong: EN_CHOICES.slice(1).map((c) => c.slice(3)) },
    {
      stem: 'A retail company hosts its order database on a single Amazon RDS for MySQL DB instance. During the last sales campaign the instance failed and orders could not be placed for 40 minutes. The company wants the database to recover from the failure of an Availability Zone within 2 minutes and does not want to change the application. Which solution will meet these requirements with the LEAST operational overhead?',
      key: 'KEY Convert the DB instance to a Multi-AZ deployment so that a standby in another Availability Zone takes over automatically.',
      wrong: [
        'Create a read replica in another Availability Zone and promote it manually when the primary DB instance fails.',
        'Take automated snapshots every hour and restore the latest snapshot to a new DB instance when a failure occurs.',
        'Move the database to Amazon EC2 instances in two Availability Zones and configure replication between them.',
      ],
    },
  ];
  const render = (draft, letter, stem = draft.stem) => {
    const wrong = draft.wrong.slice();
    const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. ${l === letter ? draft.key : wrong.shift()}`);
    return JSON.stringify({ question: stem, choices, correct: letter, explanation: 'Explanation.' });
  };

  /** Writer call 1 returns a one-line stem; the editor restores the stem of the draft. */
  function scriptedModel(log) {
    let writerCalls = 0;
    return async ({ userPrompt, kind }) => {
      log.push(kind);
      if (userPrompt.includes(SOLVER_MARKER)) return JSON.stringify({ answer: (userPrompt.match(/^([A-D])\. KEY/m) || [])[1] || 'A', confidence: 4 });
      if (userPrompt.includes(JUDGE_MARKER)) return PASS;
      if (userPrompt.includes(EDITOR_MARKER)) {
        const edited = JSON.parse(userPrompt.slice(userPrompt.lastIndexOf('{"question"')));
        return JSON.stringify({ ...edited, question: DRAFTS[0].stem });
      }
      writerCalls += 1;
      const draft = DRAFTS[writerCalls - 1];
      return render(draft, letterOf(userPrompt), writerCalls === 1 ? 'Which storage option is cheapest for old logs?' : draft.stem);
    };
  }
  const options = (over = {}) => ({
    exam: SAA_C03, count: 2, level: 'Associate', rng: () => 0.3, systemPrompt: 'SYS', baseUserPrompt: () => 'BASE', concurrency: 1, maxReplacements: 0, ...over,
  });

  test('a first draft that is off form is edited once and re-solved; the set reports its form', async () => {
    const log = [];
    const result = await generateExamQuestions(options({ callModel: scriptedModel(log), judge: { enabled: true, dropRejected: true } }));
    const m = result.metrics;
    expect(result.questions).toHaveLength(2);
    expect(m.calls).toEqual({ planner: 0, writer: 2, solver: 3, judge: 2, editor: 1 });
    expect(m).toMatchObject({ offForm: 1, fixed: 1, rejected: 0 });
    // The issue the editor was given names the length of the level.
    expect(result.questions[0].judge.issues.join('\n')).toMatch(/140〜340 文字|55-125 words/);
    expect(result.questions[0]).toMatchObject({ question: DRAFTS[0].stem, judge: { outcome: 'pass', fixed: true } });
    expect(result.questions[0].judge.flags).not.toContain('stem-too-short');
    expect(result.questions[1].judge).toMatchObject({ outcome: 'pass', fixed: false });
    expect(m.style).toMatchObject({ count: 2, unit: 'en', stemInRange: 1, closingQuestion: 1, flags: {} });
  });

  test('with the review switched off the form is recorded and nothing is repaired', async () => {
    const log = [];
    const result = await generateExamQuestions(options({ callModel: scriptedModel(log), judge: { enabled: false } }));
    expect(log).toEqual(['writer', 'writer']);
    expect(result.questions[0].judge).toMatchObject({ outcome: 'unjudged', fixed: false });
    expect(result.questions[0].judge.flags).toContain('stem-too-short');
    expect(result.metrics).toMatchObject({ offForm: 1, fixed: 0 });
    expect(result.metrics.style.flags).toEqual({ 'stem-too-short': 1 });
  });

  test('short-answer styles are not compared with the exam', async () => {
    for (const over of [{ scenario: false }, { formChecks: false }]) {
      const log = [];
      // eslint-disable-next-line no-await-in-loop
      const result = await generateExamQuestions(options({ callModel: scriptedModel(log), judge: { enabled: true, dropRejected: true }, ...over }));
      expect(result.metrics.calls.editor).toBe(0);
      expect(result.metrics).toMatchObject({ offForm: 0, style: null });
      expect(result.questions[0].judge.flags).not.toContain('stem-too-short');
    }
  });
});

// ─── In the browser: the wiring from the settings to the generator ───────────

test.describe('exam form – browser', () => {
  const STATE = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
  const PASS = '{"accuracy":5,"uniqueness":5,"distractors":4,"fit":4,"cues":4,"verdict":"pass","issues":[],"fix":""}';
  const ONE_LINER = 'データ移行に使うサービスはどれですか。';
  // Five different scenarios in the form of the exam; every key is its own wording
  // (answers that only differ in a number would count as near-duplicates).
  const STEMS = [
    'ある企業は、オンプレミスのファイルサーバーに保存している 40 TB の設計データを AWS に移行する計画を立てています。移行期間は 2 週間で、拠点のインターネット回線は 100 Mbps です。これらの要件を満たす移行方法はどれですか。',
    'ある小売企業は、セール期間中に注文処理の遅延が発生しています。注文はウェブ層から同期的にバックエンドへ送られており、バックエンドの処理能力を超えると注文が失われます。注文を失わずに処理するには、どうすればよいですか。',
    'ある金融機関は、監査のために全リージョンの API 操作の記録を 7 年間保存する必要があります。記録は改ざんされないように保護しなければなりません。運用上のオーバーヘッドを最小限に抑えてこれらの要件を満たすソリューションはどれですか。',
    'ある動画配信企業は、世界中の視聴者に静的コンテンツを配信しています。視聴者から読み込みが遅いという報告があり、オリジンは単一リージョンの Amazon S3 バケットです。レイテンシーを最も改善できるソリューションはどれですか。',
    'ある製造企業は、工場のセンサーから 1 秒あたり数千件のデータを受信しています。データはリアルタイムに集計し、異常があれば 1 分以内に通知する必要があります。これらの要件を満たすアーキテクチャはどれですか。',
  ];
  const KEYS = [
    'KEY AWS Snowball Edge を使用してデータを移行する。',
    'KEY Amazon SQS キューをウェブ層とバックエンドの間に配置する。',
    'KEY AWS CloudTrail の組織の証跡を S3 Object Lock 付きで保存する。',
    'KEY Amazon CloudFront ディストリビューションをバケットの前段に配置する。',
    'KEY Amazon Kinesis Data Streams と AWS Lambda で集計して通知する。',
  ];

  async function boot(page, extra = {}) {
    await page.addInitScript(({ state, extra: more }) => {
      localStorage.setItem('gemini_api_key', 'test-key-not-used');
      localStorage.setItem('ai_provider', 'gemini');
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      localStorage.setItem('asn_pipeline_judge', 'on'); // review on for a 5-question drill
      for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
      indexedDB.deleteDatabase('asn-exam-sets');
    }, { state: STATE, extra });
    await page.goto('/#saa');
    await page.waitForSelector('#siteTitle');
  }

  /** Writer call 1 answers with a one-liner; the editor answers with the scenario it should have been. */
  async function stubGemini(page) {
    const seen = { bodies: [], writers: 0, editors: [] };
    await page.route('**/v1beta/models/*:generateContent*', async (route) => {
      const body = route.request().postDataJSON() || {};
      const prompt = (body.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || '').join('\n');
      let text;
      if (prompt.includes('[Solver]')) {
        text = JSON.stringify({ answer: (prompt.match(/^([A-D])\. KEY/m) || [, 'A'])[1], confidence: 4 });
      } else if (prompt.includes('[Judge]')) {
        text = PASS;
      } else if (prompt.includes('[Editor]')) {
        seen.editors.push(prompt);
        const edited = JSON.parse(prompt.slice(prompt.lastIndexOf('{"question"')));
        text = JSON.stringify({ ...edited, question: STEMS[0] });
      } else {
        seen.bodies.push(JSON.stringify(body));
        const k = seen.writers;
        seen.writers += 1;
        const letter = (prompt.match(/正解は選択肢 ([A-D]) に配置/) || [, 'A'])[1];
        const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. ${l === letter ? KEYS[k % KEYS.length] : `誤答 ${k}${l}: この案は要件の一部を満たさないため、今回の状況では採用しない方がよい選択肢です。`}`);
        text = JSON.stringify({ question: k === 0 ? ONE_LINER : STEMS[k % STEMS.length], choices, correct: letter, explanation: `解説 ${k}` });
      }
      await route.fulfill({ json: { candidates: [{ content: { parts: [{ text }] } }] } }).catch(() => {});
    });
    return seen;
  }

  const readSet = (page) => page.evaluate(async () => {
    const m = await import('/js/examSets.js');
    const set = (await m.listExamSets())[0];
    return set ? { n: set.questions.length, questions: set.questions.map((q) => ({ question: q.question, fixed: Boolean(q.judge?.fixed), flags: q.judge?.flags || [] })), metrics: set.metrics || null } : null;
  });

  async function startQuick5(page) {
    await page.click('#mainStudyCtaBtn');
    await page.click('.quiz-mode-card[data-quiz-mode="quick5"]');
    await page.click('#quizModeStartBtn');
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 20000 });
  }

  test('the writer is given the form of the exam level, and a one-line first draft is edited before it is offered', async ({ page }) => {
    const seen = await stubGemini(page);
    await boot(page);
    await startQuick5(page);
    await expect.poll(async () => (await readSet(page))?.n ?? 0, { timeout: 20000 }).toBe(5);

    // SAA-C03 is an Associate exam: the writer's instructions carry that level's form.
    expect(seen.bodies[0]).toContain('本番試験の形式（厳守）');
    expect(seen.bodies[0]).toContain('140〜340 文字');
    expect(seen.bodies[0]).toContain('惜しい案');

    // Exactly the one-liner went to the editor, with what to change.
    expect(seen.editors).toHaveLength(1);
    expect(seen.editors[0]).toContain(ONE_LINER);
    expect(seen.editors[0]).toContain('140〜340 文字');

    const set = await readSet(page);
    expect(set.questions.map((q) => q.question)).not.toContain(ONE_LINER);
    const edited = set.questions.filter((q) => q.fixed);
    expect(edited).toHaveLength(1);
    expect(edited[0].question).toBe(STEMS[0]);
    expect(set.questions.flatMap((q) => q.flags)).not.toContain('stem-too-short');
  });

  test('asn_pipeline_form = off: nothing is repaired for its form (the writer still gets the instructions)', async ({ page }) => {
    const seen = await stubGemini(page);
    await boot(page, { asn_pipeline_form: 'off' });
    await startQuick5(page);
    await expect.poll(async () => (await readSet(page))?.n ?? 0, { timeout: 20000 }).toBe(5);
    expect(seen.editors).toHaveLength(0);
    expect(seen.bodies[0]).toContain('本番試験の形式（厳守）');
    const set = await readSet(page);
    expect(set.questions.map((q) => q.question)).toContain(ONE_LINER);
  });
});
