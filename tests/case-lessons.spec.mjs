import { test, expect } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { listUnits } from '../js/cards.js';
import {
  LESSON_XP,
  LESSON_SESSION_MAX,
  REVIEW_INTERVALS,
  TERM_MASK,
  applyLessonResult,
  buildLessonItems,
  caseOfTheDay,
  emptyLessonState,
  examProgress,
  isClauseLike,
  lessonDayDiff,
  lessonDayKey,
  lessonItemProblems,
  lessonXpAward,
  loadLessonItems,
  masteryByTask,
  masterySummary,
  nextSession,
  normalizeLessonState,
  optionsForAttempt,
  pickCaseOfTheDay,
  seededShuffle,
  weakestTask,
} from '../js/caseLessons.js';

/**
 * ケースで学ぶ (docs/issues/case-lessons.md): lesson items built from the card
 * data, session ordering, daily pick, mastery, XP, and the modal UI.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const CARDS_DIR = join(__dirname, '..', 'js', 'data', 'cards');
// Every card file that exists — a new exam's cards are covered without editing this spec.
const EXAM_IDS = readdirSync(CARDS_DIR).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, '')).sort();

async function loadCards(examId) {
  const mod = await import(`../js/data/cards/${examId}.js`);
  return Object.values(mod).find((v) => v && (Array.isArray(v) || Array.isArray(v.cards)));
}

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h, 0, 0);
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** "思考の連鎖（Chain-of-thought）プロンプティング" -> "思考の連鎖プロンプティング". */
const withoutParens = (s) => norm(norm(s).replace(/（[^（）]*）/g, '').replace(/\([^()]*\)/g, ''));

// ─── fixtures ───────────────────────────────────────────────

const SOURCE = { title: 'Fixture source', url: 'https://docs.aws.amazon.com/fixture/', verifiedAt: '2026-10-19' };

function caseCard(id, tasks, decisions) {
  return {
    id,
    kind: 'case',
    context: `${id} の状況`,
    constraints: ['制約 A', '制約 B'],
    pitfalls: ['Amazon S3 のバケットポリシーを見落とす', '無関係な落とし穴'],
    tasks,
    source: SOURCE,
    decisions: decisions.map((d, i) => ({
      id: `d${i + 1}`,
      question: `${id} の判断 ${i + 1}`,
      chosen: `${id} の採用案 ${i + 1}`,
      why: `${id} の理由 ${i + 1}`,
      rejected: [{ option: `${id} の却下案 ${i + 1}`, why: `${id} の却下理由 ${i + 1}` }],
      services: ['Amazon S3'],
      tasks,
      ...d,
    })),
  };
}

/** 3 cases (2 + 2 + 2 decisions) over tasks 1.1 / 1.2 / 2.1. */
const FIXTURE = {
  examId: 'fixture',
  cards: [
    caseCard('case-a', ['1.1'], [{}, {}]),
    caseCard('case-b', ['1.2'], [{}, { tasks: ['1.2', '2.1'] }]),
    caseCard('case-c', ['2.1'], [{}, {}]),
  ],
};
const fixtureItems = () => buildLessonItems(FIXTURE, { examId: 'fixture' });
const ids = (items) => items.map((i) => i.id);

// ─── pure: every card file ──────────────────────────────────

test.describe('case lessons: items from every card file', () => {
  test('card files are discovered', () => {
    expect(EXAM_IDS.length).toBeGreaterThanOrEqual(13);
    expect(EXAM_IDS).toContain('saa-c03');
    expect(EXAM_IDS).toContain('clf-c02');
  });

  for (const examId of EXAM_IDS) {
    test(`${examId}: every unit becomes one valid lesson item`, async () => {
      const cardData = await loadCards(examId);
      const units = listUnits(cardData);
      const items = buildLessonItems(cardData, { examId });
      expect(units.length).toBeGreaterThan(0);
      // One item per unit, same ids, same order.
      expect(ids(items)).toEqual(units.map((u) => u.id));

      const problems = items.flatMap((item) => lessonItemProblems(item).map((p) => `${item.id}: ${p}`));
      expect(problems).toEqual([]);

      const unitById = new Map(units.map((u) => [u.id, u]));
      for (const item of items) {
        const unit = unitById.get(item.id);
        expect(item.examId).toBe(examId);
        expect(norm(item.prompt).length, `${item.id} prompt`).toBeGreaterThan(0);
        expect(norm(item.explanation).length, `${item.id} explanation`).toBeGreaterThan(0);
        expect(item.source.url, `${item.id} source url`).toMatch(/^https:\/\//);
        expect(item.source.title.length, `${item.id} source title`).toBeGreaterThan(0);
        expect(item.source.verifiedAt, `${item.id} verifiedAt`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(item.tasks.length, `${item.id} tasks`).toBeGreaterThan(0);
        if (item.mode !== 'choice') {
          expect(item.mode).toBe('reveal');
          expect(item.options).toEqual([]);
          continue;
        }
        const texts = item.options.map((o) => o.text);
        expect(new Set(texts).size, `${item.id} unique options`).toBe(texts.length);
        expect(item.options.filter((o) => o.correct).length, `${item.id} one correct`).toBe(1);
        expect(texts.every((x) => norm(x).length > 0), `${item.id} non-empty options`).toBe(true);
        expect(item.options.length).toBeGreaterThanOrEqual(2);

        // Nothing is invented: every distractor is text the unit itself carries.
        const d = unit.detail;
        const own = new Set((d.rejected || d.confusables || d.misconceptions || [])
          .map((x) => norm(typeof x === 'string' ? x : x.option)));
        for (const option of item.options.filter((o) => !o.correct)) {
          expect(own.has(option.text), `${item.id}: distractor "${option.text}" is from the card`).toBe(true);
        }
        // ...and the correct option is the card's own answer (or its opening sentence).
        const answer = item.options.find((o) => o.correct);
        if (item.kind === 'case') {
          // Offered in its short form; the full decision is kept for the feedback.
          expect(norm(d.chosenShort).length, `${item.id} chosenShort`).toBeGreaterThan(0);
          expect(answer.text).toBe(norm(d.chosenShort));
          expect(answer.fullText || answer.text).toBe(norm(d.chosen));
        }
        else if (item.variant === 'identify') {
          // The term without its category prefix and parenthetical gloss; the full term is kept for the feedback.
          expect(withoutParens(d.term).endsWith(answer.text), `${item.id}: "${answer.text}" is the card's term`).toBe(true);
          expect(answer.fullText).toBe(norm(d.term));
        }
        else {
          // The card's short statement; the whole definition / summary is kept for the feedback.
          expect(answer.text, `${item.id} short statement`).toBe(norm(d.definitionShort || d.summaryShort));
          expect(item.explanation).toBe(norm(d.definition || d.summary));
        }
      }
    });

    test(`${examId}: a framework question can be understood on its own`, async () => {
      // The daily question shows nothing else, so the card's heading is not enough (#360, #361).
      for (const unit of listUnits(await loadCards(examId)).filter((u) => u.kind === 'framework')) {
        const { question, capability, misconceptions = [] } = unit.detail;
        if (!misconceptions.length) continue;
        expect(question, `${unit.id} question`).toMatch(/？$/);
        expect(question, unit.id).not.toBe(capability);
        expect(question.length, `${unit.id} length`).toBeLessThanOrEqual(80);
      }
    });

    test(`${examId}: the length of the options does not give the answer away`, async () => {
      // 'identify' offers names, not sentences: a name is as long as it is.
      const items = buildLessonItems(await loadCards(examId), { examId })
        .filter((item) => item.mode === 'choice' && item.variant !== 'identify');
      let longest = 0;
      let shortest = 0;
      let chance = 0;
      for (const { options } of items) {
        const answer = options.find((o) => o.correct).text.length;
        const others = options.filter((o) => !o.correct).map((o) => o.text.length);
        if (answer > Math.max(...others)) longest += 1;
        if (answer < Math.min(...others)) shortest += 1;
        chance += 1 / options.length;
      }
      // "Pick the longest" / "pick the shortest" must do about as well as guessing.
      const limit = chance / items.length + 0.1;
      expect(longest / items.length, 'answer is the longest option').toBeLessThanOrEqual(limit);
      expect(shortest / items.length, 'answer is the shortest option').toBeLessThanOrEqual(limit);
    });

    test(`${examId}: a decision is asked as a whole question`, async () => {
      // The daily question shows the situation and this sentence, not the constraints or the
      // card's other decisions: "〜するには" or "〜したい" alone leaves the learner guessing (#361).
      const decisions = buildLessonItems(await loadCards(examId), { examId }).filter((i) => i.variant === 'decision');
      const cutOff = decisions.filter((i) => !/(?:か|？)(?:（[^）]*）)?$/.test(i.prompt)).map((i) => `${i.id}: ${i.prompt}`);
      const pointsElsewhere = decisions.filter((i) => /^(?:これら|それら)の|^この方式/.test(i.prompt)).map((i) => `${i.id}: ${i.prompt}`);
      const long = decisions.filter((i) => i.prompt.length > 110).map((i) => `${i.id}: ${i.prompt.length}`);
      expect({ cutOff, pointsElsewhere, long }).toEqual({ cutOff: [], pointsElsewhere: [], long: [] });
    });

    test(`${examId}: option order is deterministic and not answer-first`, async () => {
      const cardData = await loadCards(examId);
      const a = buildLessonItems(cardData, { examId });
      const b = buildLessonItems(cardData, { examId });
      expect(a).toEqual(b);

      const choice = a.filter((item) => item.mode === 'choice');
      const positions = new Map();
      for (const item of choice) {
        const n = item.options.length;
        const at0 = item.options.findIndex((o) => o.correct);
        if (!positions.has(n)) positions.set(n, new Array(n).fill(0));
        positions.get(n)[at0] += 1;
      }
      for (const [n, counts] of positions) {
        const total = counts.reduce((s, c) => s + c, 0);
        if (total < 12 * n) continue; // too few items of this size to say anything
        // The answer lands in every position, and no position takes it all.
        for (let i = 0; i < n; i += 1) {
          expect(counts[i], `${examId}: ${n}-option items, position ${i + 1} of ${JSON.stringify(counts)}`).toBeGreaterThan(0);
          expect(counts[i] / total).toBeLessThan(0.75);
        }
      }
      if (choice.length >= 20) {
        const first = choice.filter((item) => item.options[0].correct).length;
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThan(choice.length);
      }
    });

    test(`${examId}: the daily pick and a session can be built`, async () => {
      const items = await loadLessonItems(examId);
      expect(items.length).toBeGreaterThan(0);
      const now = at(2026, 12, 24);
      const today = pickCaseOfTheDay(items, { examId, now });
      expect(today.examId).toBe(examId);
      expect(today.dayKey).toBe('2026-12-24');
      expect(today.itemIds.length).toBe(today.count);
      expect(today.itemIds[0]).toBe(today.itemId);
      const known = new Set(ids(items));
      for (const id of today.itemIds) expect(known.has(id)).toBe(true);
      expect(norm(today.headline).length).toBeGreaterThan(0);
      // The teaser never shows the term a concept item asks for.
      const first = items.find((item) => item.id === today.itemId);
      if (first.variant === 'identify') expect(today.headline).not.toContain(first.options.find((o) => o.correct).text);
      expect(await caseOfTheDay(examId, now)).toEqual(today);

      const session = nextSession({ items, progress: {}, now });
      expect(ids(session)).toEqual(ids(items).slice(0, 5));
    });
  }

  test('an exam without a card file has no lessons', async () => {
    expect(await loadLessonItems('zzz-c99')).toEqual([]);
    expect(await loadLessonItems('../exams')).toEqual([]);
    expect(await loadLessonItems('')).toEqual([]);
    expect(await caseOfTheDay('zzz-c99', at(2026, 12, 24))).toBeNull();
  });
});

// ─── pure: item building rules ──────────────────────────────

test.describe('case lessons: item building rules', () => {
  test('a case decision becomes a choice among chosen + rejected, with situation and reasons', () => {
    const data = { cards: [caseCard('case-x', ['1.1', '3.2'], [
      { rejected: [{ option: '却下 A', why: '理由 A' }, { option: '却下 B', why: '理由 B' }] },
      {},
      { rejected: [] },
      { rejected: [{ option: 'case-x の採用案 4', why: '採用案と同じ文面' }, { option: '  ', why: 'empty' }] },
    ])] };
    const [three, two, reveal, dupes] = buildLessonItems(data, { examId: 'x' });

    expect(three.id).toBe('case-x#d1');
    expect(three).toMatchObject({ kind: 'case', mode: 'choice', variant: 'decision', cardId: 'case-x', groupId: 'case-x', tasks: ['1.1', '3.2'] });
    expect(three.situation).toEqual({ context: 'case-x の状況', constraints: ['制約 A', '制約 B'] });
    expect(three.prompt).toBe('case-x の判断 1');
    expect(three.explanation).toBe('case-x の理由 1');
    expect(three.options.map((o) => o.text).sort()).toEqual(['case-x の採用案 1', '却下 A', '却下 B'].sort());
    expect(three.options.find((o) => o.text === '却下 B')).toMatchObject({ correct: false, role: 'rejected', why: '理由 B' });
    expect(three.options.find((o) => o.correct)).toMatchObject({ key: 'answer', role: 'chosen', text: 'case-x の採用案 1' });
    expect(three.services).toEqual(['Amazon S3']);
    expect(three.source).toMatchObject({ title: 'Fixture source', url: SOURCE.url, verifiedAt: '2026-10-19' });
    // Pitfalls that share vocabulary with the decision come first.
    expect(three.pitfalls).toEqual([
      { text: 'Amazon S3 のバケットポリシーを見落とす', related: true },
      { text: '無関係な落とし穴', related: false },
    ]);

    // One rejected alternative: a two-choice item.
    expect(two.mode).toBe('choice');
    expect(two.options.length).toBe(2);

    // No rejected alternative: nothing is invented, the item becomes a reveal card.
    expect(reveal).toMatchObject({ mode: 'reveal', variant: 'decision', options: [], answer: 'case-x の採用案 3' });
    expect(lessonItemProblems(reveal)).toEqual([]);

    // A rejected option identical to the chosen one (or blank) is dropped.
    expect(dupes.mode).toBe('reveal');
  });

  test('a decision with chosenShort offers it and keeps the full text for the feedback', () => {
    const data = { cards: [caseCard('case-s', ['1.1'], [
      { chosenShort: ' 短い採用案 ' },
      { chosenShort: 'case-s の採用案 2' },
      { chosenShort: '却下 A', rejected: [{ option: '却下 A', why: '' }, { option: '却下 B', why: '' }] },
    ])] };
    const [short, same, clash] = buildLessonItems(data, { examId: 'x' });
    const answerOf = (item) => item.options.find((o) => o.correct);

    expect(answerOf(short)).toMatchObject({ text: '短い採用案', fullText: 'case-s の採用案 1', role: 'chosen' });
    expect(short.answer).toBe('case-s の採用案 1');
    expect(answerOf(same)).toMatchObject({ text: 'case-s の採用案 2' });
    expect(answerOf(same)).not.toHaveProperty('fullText');
    // Two options never read the same.
    expect(clash.options.map((o) => o.text).sort()).toEqual(['却下 A', '却下 B']);
    expect(lessonItemProblems(clash)).toEqual([]);
  });

  test('a concept with name-like confusables asks which term a definition describes', () => {
    const data = { cards: [
      { id: 'c-plain', kind: 'concept', term: '伸縮性（Elasticity）', definition: '需要に応じてリソースを増減できること。', confusables: [{ option: '高可用性', why: '別の観点' }, { option: '俊敏性', why: '速さの話' }], tasks: ['1.1'], source: SOURCE },
      { id: 'c-masked', kind: 'concept', term: 'カテゴリ: Amazon EBS（ブロックストレージ）', service: 'Amazon EBS', definition: 'EC2 用のブロックストレージ。Amazon EBS のボリュームは AZ 内で複製される。', confusables: [{ option: 'Amazon EFS', why: 'ファイルストレージ' }, { option: 'EBS はリージョン全体で複製される', why: 'AZ 内で複製される' }], tasks: ['1.2'], source: SOURCE },
    ] };
    const [plain, masked] = buildLessonItems(data, { examId: 'x' });

    expect(plain).toMatchObject({ kind: 'concept', mode: 'choice', variant: 'identify', term: '伸縮性（Elasticity）', promptSegments: null });
    expect(plain.prompt).toBe('需要に応じてリソースを増減できること。');
    expect(plain.options.find((o) => o.correct)).toMatchObject({ text: '伸縮性', fullText: '伸縮性（Elasticity）', role: 'term' });
    expect(plain.options.filter((o) => !o.correct).map((o) => o.role)).toEqual(['confusable', 'confusable']);

    // The category prefix becomes the topic; a definition that names its own
    // term is masked; the clause-like confusable is kept as a note.
    expect(masked.topic).toBe('カテゴリ');
    expect(masked.options.find((o) => o.correct).text).toBe('Amazon EBS');
    expect(masked.prompt).toBe(`EC2 用のブロックストレージ。${TERM_MASK} のボリュームは AZ 内で複製される。`);
    expect(masked.prompt).not.toContain('Amazon EBS');
    expect(masked.promptSegments.filter((s) => s.term).map((s) => s.text)).toEqual(['Amazon EBS']);
    expect(masked.promptSegments.map((s) => s.text).join('')).toBe('EC2 用のブロックストレージ。Amazon EBS のボリュームは AZ 内で複製される。');
    expect(masked.options.map((o) => o.text).sort()).toEqual(['Amazon EBS', 'Amazon EFS']);
    expect(masked.notes).toEqual([{ text: 'EBS はリージョン全体で複製される', why: 'AZ 内で複製される', role: 'misconception' }]);
    expect(masked.services).toEqual(['Amazon EBS']);
  });

  test('a concept with only clause-like confusables asks which statement fits; a pair term falls back', () => {
    const data = { cards: [
      { id: 'c-statement', kind: 'concept', term: '責任共有モデル', definition: 'セキュリティは AWS と顧客の共有責任である。AWS は基盤を、顧客はデータを守る。', confusables: [{ option: 'AWS がすべてに責任を持つ', why: '顧客にも責任がある' }, { option: '顧客が物理セキュリティにも責任を持つ', why: 'AWS の責任' }], tasks: ['2.1'], source: SOURCE },
      { id: 'c-pair', kind: 'concept', term: 'リタイアとリテイン', definition: 'リタイアは廃止、リテインは残すこと。', confusables: [{ option: 'リロケート', why: '別の戦略' }], tasks: ['1.3'], source: SOURCE },
      { id: 'c-none', kind: 'concept', term: '用語だけ', definition: 'これは説明文である。', confusables: [], tasks: ['1.3'], source: SOURCE },
    ] };
    const [statement, pair, none] = buildLessonItems(data, { examId: 'x' });

    expect(statement).toMatchObject({ mode: 'choice', variant: 'statement', prompt: '責任共有モデル' });
    expect(statement.options.find((o) => o.correct)).toMatchObject({ text: 'セキュリティは AWS と顧客の共有責任である', role: 'definition' });
    expect(statement.explanation).toBe('セキュリティは AWS と顧客の共有責任である。AWS は基盤を、顧客はデータを守る。');
    expect(statement.options.filter((o) => !o.correct).every((o) => o.role === 'misconception' && o.why)).toBe(true);

    // "A と B" whose definition names both halves cannot be asked either way.
    expect(pair).toMatchObject({ mode: 'reveal', variant: 'recall', prompt: 'リタイアとリテイン', answer: 'リタイアは廃止、リテインは残すこと。' });
    expect(pair.notes).toEqual([{ text: 'リロケート', why: '別の戦略', role: 'confusable' }]);
    expect(none).toMatchObject({ mode: 'reveal', variant: 'recall' });
    for (const item of [statement, pair, none]) expect(lessonItemProblems(item)).toEqual([]);
  });

  test('a framework cell asks its own question; without one, or without misconceptions, it is a recall card', () => {
    const data = { cards: [{
      id: 'fw', kind: 'framework', framework: 'テスト用フレームワーク', axes: { perspective: ['Business'], stage: ['Envision'] }, source: SOURCE,
      cells: [
        { id: 'a', perspective: 'Business', stage: 'Envision', capability: '戦略管理', question: 'AI 戦略はどう立てますか？', summary: 'AI の戦略を事業目標に結びつける。優先順位を定期的に見直す。', misconceptions: ['技術の導入そのものを目標にする', '一度決めた戦略は見直さない'], tasks: ['1.1'] },
        { id: 'b', perspective: 'Business', stage: 'Envision', capability: '短い要約', question: '短い問い？', summary: '短い。それでも二文目まで含める必要がある。三文目は含めない。', misconceptions: ['誤解'], tasks: ['1.1'] },
        { id: 'c', perspective: 'Business', stage: 'Envision', capability: '誤解なし', question: '誤解なしの問い？', summary: '誤解が登録されていないセル。', misconceptions: [], tasks: ['1.2'] },
        { id: 'd', perspective: 'Business', stage: 'Envision', capability: '見出しだけ', summary: '問いが無いセル。', misconceptions: ['誤解'], tasks: ['1.2'] },
      ],
    }] };
    const [cell, short, bare, heading] = buildLessonItems(data, { examId: 'x' });

    expect(cell).toMatchObject({ id: 'fw#a', kind: 'framework', mode: 'choice', variant: 'principle', topic: 'テスト用フレームワーク', tags: ['Business'], prompt: 'AI 戦略はどう立てますか？', term: '戦略管理' });
    expect(cell.options.find((o) => o.correct)).toMatchObject({ text: 'AI の戦略を事業目標に結びつける', role: 'summary' });
    expect(cell.options.filter((o) => !o.correct).map((o) => ({ role: o.role, why: o.why }))).toEqual([
      { role: 'misconception', why: '' }, { role: 'misconception', why: '' },
    ]);
    expect(cell.explanation).toBe('AI の戦略を事業目標に結びつける。優先順位を定期的に見直す。');
    // A very short opening sentence takes the next one with it.
    expect(short.options.find((o) => o.correct).text).toBe('短い。それでも二文目まで含める必要がある');
    expect(bare).toMatchObject({ mode: 'reveal', variant: 'recall', options: [] });
    // A heading is not a question: never offered as one (#361).
    expect(heading).toMatchObject({ mode: 'reveal', variant: 'recall', prompt: '見出しだけ', options: [] });
  });

  test('isClauseLike separates statements from names', () => {
    for (const clause of ['AI と ML は同義語', '各アカウントで個別に支払う', '適合率 = TP /（TP + FN）', 'ハードウェアを購入して自社データセンターに設置する', 'モデルは一度デプロイすれば再訓練は不要', 'コストが高い']) {
      expect(isClauseLike(clause), clause).toBe(true);
    }
    for (const name of ['Amazon EBS', '高可用性', 'AWS Storage Gateway', 'オンプレミスの仮想化（プライベートクラウド）', 'リファクタリング／リアーキテクト', 'S3 ライフサイクル']) {
      expect(isClauseLike(name), name).toBe(false);
    }
  });

  test('seededShuffle is a deterministic permutation; later attempts reshuffle the same options', () => {
    const list = ['a', 'b', 'c', 'd', 'e'];
    const once = seededShuffle(list, 'seed-1');
    expect(seededShuffle(list, 'seed-1')).toEqual(once);
    expect([...once].sort()).toEqual(list);
    expect(list).toEqual(['a', 'b', 'c', 'd', 'e']);
    const orders = new Set(Array.from({ length: 30 }, (_, i) => seededShuffle(list, `seed-${i}`).join('')));
    expect(orders.size).toBeGreaterThan(10);

    const item = buildLessonItems({ cards: [caseCard('case-s', ['1.1'], [{ rejected: [{ option: 'x', why: 'x' }, { option: 'y', why: 'y' }, { option: 'z', why: 'z' }] }])] }, { examId: 'x' })[0];
    expect(optionsForAttempt(item, 0)).toEqual(item.options);
    const attempts = [0, 1, 2, 3, 4, 5].map((n) => optionsForAttempt(item, n));
    for (const options of attempts) expect(options.map((o) => o.key).sort()).toEqual(['alt1', 'alt2', 'alt3', 'answer']);
    expect(optionsForAttempt(item, 3)).toEqual(optionsForAttempt(item, 3));
    expect(new Set(attempts.map((options) => options.map((o) => o.key).join(','))).size).toBeGreaterThan(1);
  });
});

// ─── pure: sessions, daily pick, mastery, XP ────────────────

test.describe('case lessons: sessions and progress', () => {
  test('nextSession: unseen first, then wrong, then least recently seen', () => {
    const items = fixtureItems();
    expect(ids(items)).toEqual(['case-a#d1', 'case-a#d2', 'case-b#d1', 'case-b#d2', 'case-c#d1', 'case-c#d2']);
    const now = at(2026, 12, 24);

    // Nothing studied: the card file's order, so a case's decisions stay together.
    expect(ids(nextSession({ items, progress: {}, now }))).toEqual(ids(items).slice(0, 5));
    expect(ids(nextSession({ items, progress: {}, now, size: 2 }))).toEqual(['case-a#d1', 'case-a#d2']);

    const progress = {
      'case-a#d1': { seen: 2, correct: 2, lastDay: '2026-12-23', last: 'correct' }, // interval 3 → due in 2 days
      'case-a#d2': { seen: 1, correct: 0, lastDay: '2026-12-22', last: 'wrong' },
      'case-b#d1': { seen: 1, correct: 1, lastDay: '2026-12-10', last: 'correct' }, // interval 1 → 13 days overdue
      'case-b#d2': { seen: 3, correct: 1, lastDay: '2026-12-20', last: 'wrong' },
      'case-c#d1': { seen: 4, correct: 4, lastDay: '2026-12-01', last: 'correct' }, // interval 14 → 9 days overdue
    };
    expect(ids(nextSession({ items, progress, now, size: 6 }))).toEqual([
      'case-c#d2', // never seen
      'case-b#d2', // wrong, oldest first
      'case-a#d2', // wrong
      'case-b#d1', // correct, most overdue
      'case-c#d1',
      'case-a#d1',
    ]);
    expect(ids(nextSession({ items, progress, now, size: 2 }))).toEqual(['case-c#d2', 'case-b#d2']);

    // The same progress one month later: still unseen → wrong → overdue.
    const later = ids(nextSession({ items, progress, now: at(2027, 1, 24), size: 6 }));
    expect(later.slice(0, 3)).toEqual(['case-c#d2', 'case-b#d2', 'case-a#d2']);
    expect(later.slice(3).sort()).toEqual(['case-a#d1', 'case-b#d1', 'case-c#d1']);
  });

  test('nextSession: task filter, review mode, a whole case from one item, explicit ids', () => {
    const items = fixtureItems();
    const now = at(2026, 12, 24);
    const progress = {
      'case-a#d2': { seen: 1, correct: 0, lastDay: '2026-12-22', last: 'wrong' },
      'case-c#d1': { seen: 1, correct: 1, lastDay: '2026-12-22', last: 'correct' },
    };

    expect(ids(nextSession({ items, progress, now, taskId: '2.1' }))).toEqual(['case-b#d2', 'case-c#d2', 'case-c#d1']);
    expect(ids(nextSession({ items, progress, now, taskId: '9.9' }))).toEqual([]);
    // Review = only what was last answered wrong, never unseen items.
    expect(ids(nextSession({ items, progress, now, mode: 'review' }))).toEqual(['case-a#d2']);
    expect(ids(nextSession({ items, progress: {}, now, mode: 'review' }))).toEqual([]);

    // Opening one decision brings the rest of its case, starting from it.
    expect(ids(nextSession({ items, progress, now, startItemId: 'case-b#d2', size: 2 }))).toEqual(['case-b#d2', 'case-b#d1']);
    expect(ids(nextSession({ items, progress, now, startItemId: 'case-b#d1', size: 4 }))).toEqual(['case-b#d1', 'case-b#d2', 'case-a#d1', 'case-c#d2']);
    expect(ids(nextSession({ items, progress, now, startItemId: 'missing', size: 2 }))).toEqual(['case-a#d1', 'case-b#d1']);

    // Retry: exactly these, in this order, unknown ids ignored.
    expect(ids(nextSession({ items, progress, now, itemIds: ['case-c#d2', 'nope', 'case-a#d1', 'case-c#d2'] }))).toEqual(['case-c#d2', 'case-a#d1']);

    // A long case is capped.
    const long = buildLessonItems({ cards: [caseCard('case-long', ['1.1'], Array.from({ length: 12 }, () => ({})))] }, { examId: 'x' });
    expect(nextSession({ items: long, progress: {}, now, startItemId: 'case-long#d3', size: 12 }).length).toBe(12);
    expect(ids(nextSession({ items: long, progress: {}, now, startItemId: 'case-long#d3', size: 1 })).slice(0, 2)).toEqual(['case-long#d3', 'case-long#d4']);
    expect(nextSession({ items: long, progress: {}, now, startItemId: 'case-long#d3', size: 1 }).length).toBe(LESSON_SESSION_MAX);
  });

  test('the daily pick is deterministic per local day and walks every case before repeating', () => {
    const items = fixtureItems();
    const morning = pickCaseOfTheDay(items, { examId: 'fixture', now: at(2026, 12, 24, 0) });
    const night = pickCaseOfTheDay(items, { examId: 'fixture', now: new Date(2026, 11, 24, 23, 59, 59) });
    expect(night).toEqual(morning);
    expect(morning).toMatchObject({ examId: 'fixture', dayKey: '2026-12-24', kind: 'case', count: 2 });
    expect(morning.itemIds).toEqual([`${morning.groupId}#d1`, `${morning.groupId}#d2`]);
    expect(morning.headline).toBe(`${morning.groupId} の状況`);
    expect(morning.question).toBe(`${morning.groupId} の判断 1`);

    // Three cases → three consecutive days show three different cases, then the cycle repeats.
    const days = [24, 25, 26, 27, 28, 29].map((d) => pickCaseOfTheDay(items, { examId: 'fixture', now: at(2026, 12, d) }).groupId);
    expect(new Set(days.slice(0, 3)).size).toBe(3);
    expect(days.slice(3)).toEqual(days.slice(0, 3));
    // Across the year boundary too.
    const turn = [30, 31].map((d) => pickCaseOfTheDay(items, { examId: 'fixture', now: at(2026, 12, d) }).groupId)
      .concat(pickCaseOfTheDay(items, { examId: 'fixture', now: at(2027, 1, 1) }).groupId);
    expect(new Set(turn).size).toBe(3);

    // The order depends on the exam, and no items means no pick.
    const orderFor = (examId) => [24, 25, 26].map((d) => pickCaseOfTheDay(items, { examId, now: at(2026, 12, d) }).groupId).join(',');
    expect(new Set(['fixture', 'exam-b', 'exam-c', 'exam-d', 'exam-e', 'exam-f'].map(orderFor)).size).toBeGreaterThan(1);
    expect(pickCaseOfTheDay([], { examId: 'fixture', now: at(2026, 12, 24) })).toBeNull();

    expect(lessonDayKey(at(2026, 1, 5))).toBe('2026-01-05');
    expect(lessonDayDiff('2026-12-31', '2027-01-02')).toBe(2);
    expect(lessonDayDiff('', '2027-01-02')).toBe(0);
  });

  test('mastery per exam and per task', () => {
    const items = fixtureItems();
    const progress = {
      'case-a#d1': { seen: 2, correct: 2, lastDay: '2026-12-23', last: 'correct' },
      'case-a#d2': { seen: 1, correct: 0, lastDay: '2026-12-22', last: 'wrong' },
      'case-b#d2': { seen: 3, correct: 2, lastDay: '2026-12-20', last: 'correct' },
      'gone#d1': { seen: 1, correct: 1, lastDay: '2026-12-20', last: 'correct' }, // card removed since
    };
    expect(masterySummary(items, progress)).toEqual({ total: 6, seen: 3, mastered: 2, review: 1, pct: 33 });
    expect(masterySummary(items, {})).toEqual({ total: 6, seen: 0, mastered: 0, review: 0, pct: 0 });
    expect(masterySummary([], progress)).toEqual({ total: 0, seen: 0, mastered: 0, review: 0, pct: 0 });

    const byTask = masteryByTask(items, progress);
    expect([...byTask.keys()].sort()).toEqual(['1.1', '1.2', '2.1']);
    expect(byTask.get('1.1')).toEqual({ total: 2, seen: 2, mastered: 1, review: 1, pct: 50 });
    expect(byTask.get('1.2')).toEqual({ total: 2, seen: 1, mastered: 1, review: 0, pct: 50 });
    // case-b#d2 is mapped to 1.2 and 2.1 and counts in both.
    expect(byTask.get('2.1')).toEqual({ total: 3, seen: 1, mastered: 1, review: 0, pct: 33 });

    // Weakest task: most misses in the session, else lowest mastery among studied tasks.
    expect(weakestTask({ items, progress, results: [{ itemId: 'case-c#d1', correct: false }, { itemId: 'case-a#d1', correct: true }] })).toMatchObject({ taskId: '2.1', missed: 1 });
    expect(weakestTask({ items, progress, results: [{ itemId: 'case-a#d1', correct: true }] })).toMatchObject({ taskId: '1.1', missed: 0 });
    expect(weakestTask({ items, progress: {}, results: [] })).toBeNull();
  });

  test('progress is recorded per item and XP is small, once per item per day, and capped', () => {
    const day1 = at(2026, 12, 24);
    const day2 = at(2026, 12, 25);
    let state = emptyLessonState();

    // First correct answer: base + first-time bonus.
    let res = applyLessonResult(state, { examId: 'saa-c03', itemId: 'a', correct: true, now: day1 });
    expect(res.xp).toEqual({ amount: LESSON_XP.correct + LESSON_XP.firstTimeBonus, base: 3, bonus: 2, capped: false });
    expect(res.entry).toEqual({ seen: 1, correct: 1, lastDay: '2026-12-24', last: 'correct', xpDay: '2026-12-24' });
    expect(state).toEqual(emptyLessonState()); // the input is not mutated
    state = res.state;

    // Same item again the same day: recorded, no XP.
    res = applyLessonResult(state, { examId: 'saa-c03', itemId: 'a', correct: true, now: day1 });
    expect(res.xp.amount).toBe(0);
    expect(res.entry).toMatchObject({ seen: 2, correct: 2 });
    state = res.state;

    // A wrong answer earns nothing and marks the item for review.
    res = applyLessonResult(state, { examId: 'saa-c03', itemId: 'b', correct: false, now: day1 });
    expect(res.xp.amount).toBe(0);
    expect(res.entry).toEqual({ seen: 1, correct: 0, lastDay: '2026-12-24', last: 'wrong' });
    state = res.state;
    expect(state.xp).toEqual({ day: '2026-12-24', earned: 5 });

    // Next day: a repeat correct answer earns the base only; a first correct after a miss still gets the bonus.
    res = applyLessonResult(state, { examId: 'saa-c03', itemId: 'a', correct: true, now: day2 });
    expect(res.xp).toMatchObject({ amount: 3, bonus: 0 });
    state = res.state;
    res = applyLessonResult(state, { examId: 'saa-c03', itemId: 'b', correct: true, now: day2 });
    expect(res.xp).toMatchObject({ amount: 5, bonus: 2 });
    expect(res.entry).toMatchObject({ seen: 2, correct: 1, last: 'correct', lastDay: '2026-12-25' });
    state = res.state;
    expect(state.xp).toEqual({ day: '2026-12-25', earned: 8 });
    expect(examProgress(state, 'saa-c03').a).toMatchObject({ seen: 3, correct: 3, xpDay: '2026-12-25' });
    expect(examProgress(state, 'clf-c02')).toEqual({});

    // Daily cap across exams: 50 XP, the last award is cut to fit, then nothing.
    let capped = emptyLessonState();
    let total = 0;
    for (let i = 0; i < 12; i += 1) {
      const r = applyLessonResult(capped, { examId: i % 2 ? 'saa-c03' : 'clf-c02', itemId: `item-${i}`, correct: true, now: day1 });
      total += r.xp.amount;
      capped = r.state;
      if (i < 10) expect(r.xp).toMatchObject({ amount: 5, capped: false });
      else expect(r.xp).toMatchObject({ amount: 0, capped: true });
    }
    expect(total).toBe(LESSON_XP.dailyCap);
    expect(capped.xp).toEqual({ day: '2026-12-24', earned: 50 });
    expect(lessonXpAward({ correct: true, entry: null, dayKey: '2026-12-24', earnedToday: 48 })).toEqual({ amount: 2, base: 3, bonus: 2, capped: true });
    // A new day starts from zero again.
    expect(applyLessonResult(capped, { examId: 'saa-c03', itemId: 'fresh', correct: true, now: day2 }).xp.amount).toBe(5);
    expect(REVIEW_INTERVALS[0]).toBe(1);
  });

  test('stored progress is validated before use', () => {
    expect(normalizeLessonState(null)).toEqual(emptyLessonState());
    expect(normalizeLessonState('nonsense')).toEqual(emptyLessonState());
    expect(normalizeLessonState({ v: 99, exams: { x: { items: { a: { seen: 1 } } } } })).toEqual(emptyLessonState());
    const cleaned = normalizeLessonState({
      v: 1,
      exams: {
        'saa-c03': { items: {
          ok: { seen: 2, correct: 5, lastDay: '2026-12-24', last: 'correct', xpDay: '2026-12-24', extra: 'x' },
          zero: { seen: 0, correct: 0 },
          junk: 'nope',
          odd: { seen: '3', correct: -1, lastDay: 'yesterday', last: 'maybe' },
        } },
        empty: { items: {} },
        broken: null,
      },
      xp: { day: 'today', earned: 99 },
    });
    expect(cleaned).toEqual({
      v: 1,
      exams: { 'saa-c03': { items: {
        ok: { seen: 2, correct: 2, lastDay: '2026-12-24', last: 'correct', xpDay: '2026-12-24' },
        odd: { seen: 3, correct: 0, lastDay: '', last: 'wrong' },
      } } },
      xp: { day: '', earned: 0 },
    });
  });
});

// ─── browser ────────────────────────────────────────────────

const FIXED_NOW = new Date(2026, 11, 20, 10, 0, 0);

function seed({ locale = 'ja', theme = 'light' } = {}) {
  return [({ lang, mode }) => {
    if (sessionStorage.getItem('__lessonsSeeded')) return; // keep progress across reloads
    sessionStorage.setItem('__lessonsSeeded', '1');
    localStorage.setItem('asn_locale', lang);
    localStorage.setItem('asn_theme', mode);
    localStorage.setItem(
      'asn_study_state_v1',
      JSON.stringify({ schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] }),
    );
  }, { lang: locale, mode: theme }];
}

async function openApp(page, { hash = 'saa', locale = 'ja', theme = 'light' } = {}) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(...seed({ locale, theme }));
  await page.goto(`/#${hash}`);
  await expect(page.locator('#domainTabs button').first()).toBeVisible();
}

const modal = (page) => page.locator('#caseLessonsModal');
const player = (page) => page.locator('#caseLessonsModal .lsn-player');
const lessonState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('asn_lessons_v1') || 'null'));

async function answer(page, correct) {
  const selector = correct ? '[data-lsn-option="answer"]' : '[data-lsn-option^="alt"]';
  await modal(page).locator(selector).first().click();
  await expect(player(page)).toHaveAttribute('data-lsn-answered', 'true');
}

async function noHorizontalScroll(page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const m = document.getElementById('caseLessonsModal');
    return {
      page: doc.scrollWidth - doc.clientWidth,
      modal: m && m.style.display === 'block' ? m.scrollWidth - m.clientWidth : 0,
    };
  });
  expect(overflow.page, 'page scrolls sideways').toBeLessThanOrEqual(0);
  expect(overflow.modal, 'modal scrolls sideways').toBeLessThanOrEqual(0);
}

/** A two-item card file: one two-choice decision and one without alternatives, both on task 1.1. */
const FIXTURE_MODULE = `export const CARDS_SAA_C03 = ${JSON.stringify({
  examId: 'saa-c03',
  cards: [{
    id: 'fixture-case',
    kind: 'case',
    context: 'フィクスチャの状況です。',
    constraints: ['フィクスチャの制約'],
    pitfalls: ['フィクスチャの落とし穴'],
    tasks: ['1.1'],
    source: { title: 'Fixture source', url: 'https://docs.aws.amazon.com/fixture/', verifiedAt: '2026-10-19' },
    decisions: [
      { id: 'd1', question: 'フィクスチャの判断 1', chosen: 'フィクスチャの採用案', why: 'フィクスチャの理由', rejected: [{ option: 'フィクスチャの却下案', why: 'フィクスチャの却下理由' }], services: ['Amazon S3'], tasks: ['1.1'] },
      { id: 'd2', question: 'フィクスチャの判断 2', chosen: 'フィクスチャの答え 2', why: 'フィクスチャの理由 2', rejected: [], services: [], tasks: ['1.1'] },
    ],
  }],
})};\n`;

test.describe('case lessons: UI', () => {
  // Long flows through the real page; the first one of a run also pays for the browser start.
  test.describe.configure({ timeout: 90000 });

  test('entry card → home → a session answered with the pointer shows reasons, source and progress', async ({ page }) => {
    await openApp(page);
    const items = await loadLessonItems('saa-c03');

    const entry = page.locator('#lessonsEntry');
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('ケースで学ぶ');
    await expect(entry).toContainText('APIキー不要');
    await expect(entry).toContainText('実際の構築事例の“判断ポイント”で実戦力をつける');
    await expect(entry).toContainText('今日のケース');
    await expect(entry).toContainText(`習得 0 / ${items.length}`);

    await entry.locator('[data-lessons-open="home"]').click();
    await expect(modal(page)).toBeVisible();
    await expect(modal(page)).toHaveAttribute('role', 'dialog');
    const notice = modal(page).locator('.lsn-notice').first();
    await expect(notice).toContainText('AWS 公式ブログ・ドキュメントの内容をもとに AI 支援で整理した学習カード（出典リンク付き）');
    await expect(modal(page).locator('.lsn-ring')).toHaveAttribute('aria-label', new RegExp(`習得率 0%（${items.length} 枚中 0 枚）`));
    // Tasks are listed with the exam's own titles and their card counts.
    await expect(modal(page).locator('.lsn-task-row').first()).toContainText('AWS リソースへのセキュアなアクセスを設計する');
    await expect(modal(page).locator('.lsn-task-row')).toHaveCount(new Set(items.flatMap((i) => i.tasks)).size);

    await modal(page).locator('[data-lsn-act="quick"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[0].id);
    await expect(modal(page).locator('.lsn-dot')).toHaveCount(5);
    await expect(modal(page).locator('.lsn-counter')).toHaveText('1 / 5');
    await expect(modal(page).locator('.lsn-situation')).toContainText(items[0].situation.context);
    await expect(modal(page).locator('#lsnQuestion')).toHaveText(items[0].prompt);
    await expect(modal(page).locator('button.lsn-option')).toHaveCount(items[0].options.length);
    // Nothing that would give the answer away is shown before answering.
    await expect(modal(page).locator('.lsn-source')).toHaveCount(0);

    // Wrong answer: the picked option carries its reason, the case's decision is marked.
    await answer(page, false);
    const wrong = modal(page).locator('.lsn-option.is-wrong');
    await expect(wrong).toContainText('あなたの回答');
    const picked = items[0].options.find((o) => !o.correct);
    await expect(wrong.locator('.lsn-option-why')).toContainText(picked.why);
    await expect(modal(page).locator('.lsn-option.is-correct')).toContainText('この事例での判断');
    await expect(modal(page).locator('.lsn-option.is-correct')).toContainText(items[0].answer);
    await expect(modal(page).locator('.lsn-explain')).toContainText(items[0].explanation);
    await expect(modal(page).locator('.lsn-player-foot')).toContainText('不正解です');
    await expect(modal(page).locator('.lsn-xp-chip')).toHaveCount(0);
    if (items[0].pitfalls.length) await expect(modal(page).locator('.lsn-pitfalls')).toContainText('落とし穴');

    const link = modal(page).locator('.lsn-source a.lsn-source-link').first();
    await expect(link).toHaveText(items[0].source.title);
    await expect(link).toHaveAttribute('href', items[0].source.url);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(modal(page).locator('.lsn-source')).toContainText(`参照日 ${items[0].source.verifiedAt}`);

    // Next item, correct answer: XP shows up.
    await modal(page).locator('[data-lsn-act="next"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[1].id);
    await expect(modal(page).locator('.lsn-counter')).toHaveText('2 / 5');
    await answer(page, true);
    await expect(modal(page).locator('.lsn-player-foot')).toHaveClass(/is-correct/);
    await expect(modal(page).locator('.lsn-result')).toContainText('正解です');
    await expect(modal(page).locator('.lsn-xp-chip')).toHaveText('+5 XP');
    await expect(modal(page).locator('.lsn-dot.is-wrong')).toHaveCount(1);
    await expect(modal(page).locator('.lsn-dot.is-correct')).toHaveCount(1);

    const state = await lessonState(page);
    expect(state.exams['saa-c03'].items[items[0].id]).toEqual({ seen: 1, correct: 0, lastDay: '2026-12-20', last: 'wrong' });
    expect(state.exams['saa-c03'].items[items[1].id]).toEqual({ seen: 1, correct: 1, lastDay: '2026-12-20', last: 'correct', xpDay: '2026-12-20' });
    expect(state.xp).toEqual({ day: '2026-12-20', earned: 5 });
    // The lesson XP reached the app's XP total (missions may add their own reward on top).
    const xpTotal = await page.evaluate(() => JSON.parse(localStorage.getItem('asn_study_state_v1')).xp.total);
    expect(xpTotal).toBeGreaterThanOrEqual(5);

    // No untranslated keys, no claims the cards cannot back.
    const text = await modal(page).innerText();
    expect(text).not.toMatch(/lessons\.[a-z]/i);
    expect(text).not.toMatch(/検証済み|公式問題|verified/i);
  });

  test('keyboard: number keys, arrows, Enter and Escape; progress survives a reload', async ({ page }) => {
    await openApp(page);
    const items = await loadLessonItems('saa-c03');
    await page.locator('#lessonsEntry [data-lessons-open="home"]').click();
    await modal(page).locator('[data-lsn-act="quick"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[0].id);

    // "1" answers with the first option; Enter moves on.
    const firstShown = await modal(page).locator('button.lsn-option').first().getAttribute('data-lsn-option');
    await page.keyboard.press('1');
    await expect(player(page)).toHaveAttribute('data-lsn-answered', 'true');
    await expect(modal(page).locator('[data-lsn-act="next"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[1].id);
    await expect(player(page)).toHaveAttribute('data-lsn-answered', 'false');

    // Arrow keys walk the options, Enter picks the focused one.
    await page.keyboard.press('ArrowDown');
    await expect(modal(page).locator('button.lsn-option').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(modal(page).locator('button.lsn-option').nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(modal(page).locator('button.lsn-option').first()).toBeFocused();
    const secondShown = await modal(page).locator('button.lsn-option').first().getAttribute('data-lsn-option');
    await page.keyboard.press('Enter');
    await expect(player(page)).toHaveAttribute('data-lsn-answered', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[2].id);

    // A number beyond the options does nothing; Escape leaves and keeps what was answered.
    await page.keyboard.press('9');
    await expect(player(page)).toHaveAttribute('data-lsn-answered', 'false');
    await page.keyboard.press('Escape');
    await expect(modal(page)).toBeHidden();

    const state = await lessonState(page);
    const saved = state.exams['saa-c03'].items;
    expect(Object.keys(saved).sort()).toEqual([items[0].id, items[1].id].sort());
    expect(saved[items[0].id].last).toBe(firstShown === 'answer' ? 'correct' : 'wrong');
    expect(saved[items[1].id].last).toBe(secondShown === 'answer' ? 'correct' : 'wrong');
    const mastered = Object.values(saved).filter((e) => e.last === 'correct').length;

    await page.reload();
    await expect(page.locator('#lessonsEntry')).toContainText(`習得 ${mastered} / ${items.length}`);
    await page.locator('#lessonsEntry [data-lessons-open="home"]').click();
    const stats = modal(page).locator('.lsn-stats dd');
    await expect(stats.nth(0)).toHaveText(String(items.length));
    await expect(stats.nth(1)).toHaveText('2');
    await expect(stats.nth(2)).toHaveText(String(mastered));
    // The next quick session continues with what has not been studied yet.
    await modal(page).locator('[data-lsn-act="quick"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', items[2].id);
  });

  test('progress is kept for the visit when storage cannot be written', async ({ page }) => {
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(key, value) {
        if (key === 'asn_lessons_v1') throw new DOMException('full', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    });
    await openApp(page);
    const items = await loadLessonItems('saa-c03');
    await page.locator('#lessonsEntry [data-lessons-open="home"]').click();
    await modal(page).locator('[data-lsn-act="quick"]').click();
    await answer(page, true);
    expect(await lessonState(page)).toBeNull();
    await expect(page.locator('#lessonsEntry')).toContainText(`習得 1 / ${items.length}`);
    await modal(page).locator('[data-lsn-act="home"]').click();
    await expect(modal(page).locator('.lsn-stats dd').nth(2)).toHaveText('1');
  });

  test('a task card opens a session for that task', async ({ page }) => {
    await openApp(page);
    const items = await loadLessonItems('saa-c03');
    const forTask = items.filter((i) => i.tasks.includes('1.1'));
    expect(forTask.length).toBeGreaterThan(0);

    await page.locator('#domainTabs [data-domain-tab="1"]').click();
    const button = page.locator('#contentArea [data-lessons-task="1.1"]');
    await expect(button).toBeVisible();
    await expect(button).toHaveText(`このタスクのケースで学ぶ（${forTask.length}）`);
    await button.click();

    await expect(player(page)).toHaveAttribute('data-lsn-item', forTask[0].id);
    await expect(modal(page).locator('.lsn-chips').first()).toContainText('タスク 1.1');
    await expect(modal(page).locator('.lsn-dot')).toHaveCount(Math.min(5, forTask.length));
    // Closing returns to the page; the button is still there after the tab is repainted.
    await page.keyboard.press('Escape');
    await expect(modal(page)).toBeHidden();
    await page.locator('#domainTabs [data-domain-tab="2"]').click();
    await expect(page.locator('#contentArea [data-lessons-task="2.1"]')).toBeVisible();
  });

  test('tasks without cards get no button; a decision without alternatives is a reveal card', async ({ page }) => {
    await page.route('**/js/data/cards/saa-c03.js', (route) => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: FIXTURE_MODULE }));
    await openApp(page);
    await expect(page.locator('#lessonsEntry')).toContainText('習得 0 / 2');

    await page.locator('#domainTabs [data-domain-tab="1"]').click();
    await expect(page.locator('#contentArea [data-lessons-task="1.1"]')).toHaveText('このタスクのケースで学ぶ（2）');
    await expect(page.locator('#contentArea [data-lessons-task="1.2"]')).toBeHidden();
    await expect(page.locator('#contentArea [data-lessons-task]')).not.toHaveCount(1);

    await page.locator('#contentArea [data-lessons-task="1.1"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', 'fixture-case#d1');
    await expect(modal(page).locator('button.lsn-option')).toHaveCount(2);
    await answer(page, true);
    await expect(modal(page).locator('.lsn-option:not(.is-correct) .lsn-option-why')).toContainText('フィクスチャの却下理由');
    await modal(page).locator('[data-lsn-act="next"]').click();

    // Second decision has no rejected alternative: think, reveal, self-rate.
    await expect(player(page)).toHaveAttribute('data-lsn-item', 'fixture-case#d2');
    await expect(modal(page).locator('button.lsn-option')).toHaveCount(0);
    await expect(modal(page)).not.toContainText('フィクスチャの答え 2');
    await page.keyboard.press('Enter');
    await expect(modal(page).locator('.lsn-reveal')).toContainText('フィクスチャの答え 2');
    await modal(page).locator('[data-rate="unsure"]').click();
    await expect(modal(page).locator('.lsn-player-foot')).toContainText('復習リストに入れました');
    await expect(modal(page).locator('.lsn-explain')).toContainText('フィクスチャの理由 2');

    await modal(page).locator('[data-lsn-act="next"]').click();
    await expect(modal(page).locator('.lsn-summary')).toContainText('2 問中 1 問正解');
    const state = await lessonState(page);
    expect(state.exams['saa-c03'].items['fixture-case#d2']).toMatchObject({ seen: 1, correct: 0, last: 'wrong' });
  });

  test('an exam whose card file is missing shows no entry and no buttons', async ({ page }) => {
    await page.route('**/js/data/cards/saa-c03.js', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }));
    await openApp(page);
    await page.locator('#domainTabs [data-domain-tab="1"]').click();
    await expect(page.locator('#contentArea [data-lessons-task="1.1"]')).toBeAttached();
    await expect(page.locator('#lessonsEntry')).toBeHidden();
    await expect(page.locator('#contentArea [data-lessons-task]:not([hidden])')).toHaveCount(0);
    // Other exams are unaffected.
    await page.evaluate(() => { location.hash = '#clf'; });
    await expect(page.locator('#lessonsEntry')).toBeVisible();
  });

  test("today's case → summary: score, review list, event, more, and the roadmap link", async ({ page }) => {
    await openApp(page);
    const items = await loadLessonItems('saa-c03');
    const today = await page.evaluate(async () => {
      const { caseOfTheDay } = await import('./js/caseLessons.js');
      return caseOfTheDay('saa-c03', new Date());
    });
    expect(today.dayKey).toBe('2026-12-20');
    await page.evaluate(() => {
      window.__lessonEvents = [];
      window.addEventListener('asn:lesson-complete', (e) => window.__lessonEvents.push(e.detail));
    });

    await expect(page.locator('#lessonsEntry')).toContainText(`判断ポイント ${today.count} 個`);
    await page.locator('#lessonsEntry [data-lessons-open="today"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', today.itemId);
    await expect(modal(page).locator('.lsn-dot')).toHaveCount(today.count);

    // First decision wrong, the rest correct.
    for (let i = 0; i < today.count; i += 1) {
      await expect(player(page)).toHaveAttribute('data-lsn-item', today.itemIds[i]);
      await answer(page, i !== 0);
      const next = modal(page).locator('[data-lsn-act="next"]');
      await expect(next).toHaveText(i === today.count - 1 ? '結果を見る' : '次へ');
      await next.click();
    }

    const summary = modal(page).locator('.lsn-summary');
    await expect(summary).toContainText(`${today.count} 問中 ${today.count - 1} 問正解`);
    await expect(summary.locator('.lsn-ring')).toHaveAttribute('aria-label', `${today.count} 問中 ${today.count - 1} 問正解`);
    const first = items.find((i) => i.id === today.itemId);
    await expect(summary.locator('.lsn-review-list li')).toHaveCount(1);
    await expect(summary.locator('.lsn-review-list')).toContainText(first.prompt);
    await expect(summary.locator('.lsn-review-list')).toContainText(first.answer);
    await expect(summary.locator('.lsn-pill').first()).toContainText(`+${(today.count - 1) * 5}`);
    expect(await page.evaluate(() => window.__lessonEvents)).toEqual([{ examId: 'saa-c03', correct: today.count - 1, total: today.count }]);
    // The entry card behind the modal now knows today's case is done.
    await expect(page.locator('#lessonsEntry')).toContainText('学習済み');

    // Retry what was missed: exactly that item, with the result recorded again.
    await summary.locator('[data-lsn-act="retry"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', today.itemId);
    await expect(modal(page).locator('.lsn-dot')).toHaveCount(1);
    await answer(page, false);
    await modal(page).locator('[data-lsn-act="next"]').click();
    await expect(modal(page).locator('.lsn-summary')).toContainText('1 問中 0 問正解');
    expect((await lessonState(page)).exams['saa-c03'].items[today.itemId]).toMatchObject({ seen: 2, correct: 0, last: 'wrong' });

    // "もう5問": unseen items first, in the card file's order.
    await modal(page).locator('[data-lsn-act="more"]').click();
    const unseen = items.filter((i) => !today.itemIds.includes(i.id));
    await expect(player(page)).toHaveAttribute('data-lsn-item', unseen[0].id);
    await expect(modal(page).locator('.lsn-dot')).toHaveCount(5);

    // Back to the list: the review button offers the missed card.
    await modal(page).locator('[data-lsn-act="home"]').click();
    await expect(modal(page).locator('[data-lsn-act="review"]')).toContainText('間違えたカードを復習する（1）');
    await modal(page).locator('[data-lsn-act="review"]').click();
    await expect(player(page)).toHaveAttribute('data-lsn-item', today.itemId);
    await answer(page, false);
    await modal(page).locator('[data-lsn-act="next"]').click();

    // The roadmap link closes the modal and shows the weakest task's card.
    const roadmap = modal(page).locator('[data-lsn-act="roadmap"]');
    const taskId = await roadmap.getAttribute('data-task');
    expect(first.tasks).toContain(taskId);
    await expect(roadmap).toHaveText(`ロードマップで復習する（タスク ${taskId}）`);
    await roadmap.click();
    await expect(modal(page)).toBeHidden();
    await expect(page.locator(`#contentArea [data-lessons-task="${taskId}"]`)).toBeVisible();
    await expect(page.locator(`#contentArea button[data-action="quiz"][data-task-id="${taskId}"]`)).toBeInViewport();
  });

  test('concept and framework cards: masked definition, statements, and the daily question', async ({ page }) => {
    await openApp(page, { hash: 'clf' });
    const items = await loadLessonItems('clf-c02');
    const entry = page.locator('#lessonsEntry');
    await expect(entry).toContainText('紛らわしい用語と考え方を、1問ずつ確かめながら押さえる');
    await expect(entry).toContainText('今日の1問');
    await expect(entry).not.toContainText('判断ポイント');

    const open = async (itemId) => {
      await page.evaluate(async (id) => {
        const { openCaseLessons } = await import('./js/caseLessonsUi.js');
        await openCaseLessons({ itemId: id });
      }, itemId);
      await expect(player(page)).toHaveAttribute('data-lsn-item', itemId);
    };

    // A definition that names its own term is masked until answered.
    const masked = items.find((i) => i.variant === 'identify' && i.promptSegments);
    await open(masked.id);
    const term = masked.options.find((o) => o.correct);
    await expect(modal(page).locator('.lsn-question')).toContainText('次の説明に当てはまるものはどれですか？');
    await expect(modal(page).locator('.lsn-mask').first()).toHaveText(TERM_MASK);
    await expect(modal(page).locator('.lsn-definition')).not.toContainText(term.text);
    await expect(modal(page).locator('.lsn-chips').first()).toContainText('用語');
    await answer(page, true);
    await expect(modal(page).locator('.lsn-term-reveal').first()).toHaveText(term.text);
    await expect(modal(page).locator('.lsn-option.is-correct')).toContainText(term.fullText);
    await expect(modal(page).locator('.lsn-option.is-other .lsn-option-why').first()).toContainText('ここが違います');
    await page.keyboard.press('Escape');

    // "Which statement fits this term": the full definition follows as the explanation.
    const statement = items.find((i) => i.variant === 'statement'
      && i.explanation.replace(/。$/, '') !== i.options.find((o) => o.correct).text);
    await open(statement.id);
    await expect(modal(page).locator('#lsnQuestion')).toHaveText(statement.prompt);
    await answer(page, false);
    await expect(modal(page).locator('.lsn-option.is-wrong')).toContainText('よくある誤解');
    await expect(modal(page).locator('.lsn-option.is-correct')).toContainText('当てはまる説明');
    await expect(modal(page).locator('.lsn-explain')).toContainText(statement.explanation);
    await page.keyboard.press('Escape');

    // Framework cell.
    const principle = items.find((i) => i.variant === 'principle');
    await open(principle.id);
    await expect(modal(page).locator('#lsnQuestion')).toHaveText(principle.prompt);
    await expect(modal(page).locator('.lsn-question-lead')).toHaveCount(0);
    await expect(modal(page).locator('.lsn-chips').first()).toContainText('考え方');
    await expect(modal(page).locator('.lsn-chips').first()).toContainText(principle.topic);
    await expect(modal(page).locator('button.lsn-option')).toHaveCount(principle.options.length);
    await answer(page, true);
    await expect(modal(page).locator('.lsn-option.is-other .lsn-tag-note').first()).toHaveText('よくある誤解');
    await expect(modal(page).locator('.lsn-source a.lsn-source-link').first()).toHaveAttribute('href', principle.source.url);
  });

  test('en locale: English chrome and the Japanese-only notice', async ({ page }) => {
    await openApp(page, { locale: 'en' });
    const entry = page.locator('#lessonsEntry');
    await expect(entry).toContainText('Learn by Case');
    await expect(entry).toContainText('No API key');
    await expect(entry).toContainText("Today's case");
    await expect(entry).toContainText('Case content is currently available in Japanese only.');

    await entry.locator('[data-lessons-open="home"]').click();
    await expect(modal(page).locator('.lsn-notice-lang')).toHaveText('Case content is currently available in Japanese only.');
    await expect(modal(page).locator('.lsn-notice').first()).toContainText('organized with AI assistance from AWS official blogs and documentation');
    await expect(modal(page).locator('[data-lsn-act="quick"]')).toHaveText('Just 5 questions');
    await expect(modal(page).locator('.lsn-task-row').first()).toContainText('Design secure access to AWS resources');

    await modal(page).locator('[data-lsn-act="quick"]').click();
    await expect(modal(page).locator('.lsn-notice-lang')).toBeVisible();
    await expect(modal(page).locator('.lsn-item')).toHaveAttribute('lang', 'ja');
    await expect(modal(page).locator('.lsn-chips').first()).toContainText('Case study');
    await answer(page, true);
    await expect(modal(page).locator('.lsn-player-foot')).toContainText('Correct');
    await expect(modal(page).locator('.lsn-source')).toContainText('Accessed ');
    await expect(modal(page).locator('[data-lsn-act="next"]')).toHaveText('Next');
    const text = await modal(page).innerText();
    expect(text).not.toMatch(/lessons\.[a-z]/i);
    expect(text).not.toMatch(/\bverified\b|official questions/i);
  });

  test('360 px wide: nothing scrolls sideways and targets are big enough', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openApp(page);
    // On phones the daily hub's shortcut is the one entry; the card is not shown a second time.
    await expect(page.locator('#lessonsEntry [data-lessons-open="today"]')).toBeAttached();
    await expect(page.locator('#lessonsEntry')).toBeHidden();
    const shortcut = page.locator('#dhQuickLessons');
    await expect(shortcut).toBeVisible();
    await noHorizontalScroll(page);
    expect((await shortcut.boundingBox()).height).toBeGreaterThanOrEqual(40);

    await page.locator('#domainTabs [data-domain-tab="1"]').click();
    const taskButton = page.locator('#contentArea [data-lessons-task="1.1"]');
    await expect(taskButton).toBeVisible();
    expect((await taskButton.boundingBox()).height).toBeGreaterThanOrEqual(40);
    await noHorizontalScroll(page);

    // The shortcut opens today's case; its back button leads to the list of tasks.
    await shortcut.click();
    await expect(player(page)).toBeVisible();
    await noHorizontalScroll(page);
    await modal(page).locator('[data-lsn-act="home"]').click();
    await expect(modal(page).locator('.lsn-home')).toBeVisible();
    await noHorizontalScroll(page);
    await modal(page).locator('[data-lsn-act="quick"]').click();
    await expect(player(page)).toBeVisible();
    await noHorizontalScroll(page);
    for (const option of await modal(page).locator('button.lsn-option').all()) {
      expect((await option.boundingBox()).height).toBeGreaterThanOrEqual(40);
    }
    await answer(page, false);
    await noHorizontalScroll(page);
    expect((await modal(page).locator('[data-lsn-act="next"]').boundingBox()).height).toBeGreaterThanOrEqual(40);
    for (let i = 0; i < 4; i += 1) {
      await modal(page).locator('[data-lsn-act="next"]').click();
      await answer(page, true);
    }
    await modal(page).locator('[data-lsn-act="next"]').click();
    await expect(modal(page).locator('.lsn-summary')).toBeVisible();
    await noHorizontalScroll(page);
  });

  test('dark mode keeps the lesson readable', async ({ page }) => {
    await openApp(page, { theme: 'dark' });
    await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    await page.locator('#lessonsEntry [data-lessons-open="home"]').click();
    await modal(page).locator('[data-lsn-act="quick"]').click();
    await answer(page, false);

    const report = await page.evaluate(() => {
      const parse = (value) => {
        const m = value.match(/rgba?\(([^)]+)\)/);
        const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
        return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
      };
      const over = (top, under) => ({
        r: top.r * top.a + under.r * (1 - top.a),
        g: top.g * top.a + under.g * (1 - top.a),
        b: top.b * top.a + under.b * (1 - top.a),
        a: 1,
      });
      // Effective background: composite every translucent ancestor background.
      const backgroundOf = (el) => {
        const layers = [];
        for (let node = el; node; node = node.parentElement) {
          const c = parse(getComputedStyle(node).backgroundColor);
          if (c.a > 0) layers.push(c);
          if (c.a === 1) break;
        }
        return layers.reverse().reduce((under, top) => over(top, under), { r: 0, g: 0, b: 0, a: 1 });
      };
      const lum = ({ r, g, b }) => {
        const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const contrast = (el) => {
        const fg = over(parse(getComputedStyle(el).color), backgroundOf(el));
        const bg = backgroundOf(el);
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
      };
      const root = document.querySelector('#caseLessonsModal .lsn-modal');
      const selectors = ['.lsn-prose', '.lsn-question-text', '.lsn-option.is-correct .lsn-option-text', '.lsn-option.is-wrong .lsn-option-text',
        '.lsn-option-why', '.lsn-why-label', '.lsn-label', '.lsn-chip', '.lsn-chip-kind', '.lsn-source-link', '.lsn-source-meta', '.lsn-result',
        '.lsn-tag-ok', '.lsn-tag-you', '.lsn-btn-primary', '.lsn-counter'];
      const ratios = {};
      for (const selector of selectors) {
        const el = root.querySelector(selector);
        if (el) ratios[selector] = Number(contrast(el).toFixed(2));
      }
      return { surface: lum(backgroundOf(root)), ratios };
    });
    expect(report.surface).toBeLessThan(0.05);
    expect(Object.keys(report.ratios).length).toBeGreaterThanOrEqual(12);
    for (const [selector, ratio] of Object.entries(report.ratios)) {
      expect(ratio, `${selector} contrast in dark mode`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
