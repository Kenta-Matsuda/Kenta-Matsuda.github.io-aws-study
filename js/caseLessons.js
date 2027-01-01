/**
 * ケースで学ぶ (case lessons) — logic.
 *
 * Turns the card data that feeds the AI question generator (js/data/cards/*.js,
 * see js/cards.js and docs/issues/cards-225.md) into short interactive lesson
 * items that need no API key: a situation, a decision, the option the source
 * chose, why, and why the tempting alternatives were rejected.
 *
 * Everything shown comes from the card. Nothing is invented here: when a card
 * does not carry enough alternatives for a multiple-choice question the item
 * becomes a "think, then reveal the answer" card instead of getting made-up
 * distractors. The rules per card kind are documented on buildLessonItems()
 * and in docs/issues/case-lessons.md.
 *
 * No DOM and no storage in this module. The only I/O is loadLessonItems(),
 * which imports a card file the same way js/ui.js does (dynamic import of
 * js/data/cards/<exam>.js; the module registry makes it one shared copy).
 */

import { listUnits } from './cards.js';

/** localStorage key of the lesson progress (written by js/caseLessonsUi.js). */
export const LESSON_STORAGE_KEY = 'asn_lessons_v1';
export const LESSON_STATE_VERSION = 1;

/** Items in a quick session, and the hard limit when a whole case is opened. */
export const LESSON_SESSION_SIZE = 5;
export const LESSON_SESSION_MAX = 8;

/**
 * XP rules. Small on purpose: lessons are free and replayable, so the award is
 * per correct item, once per item per day, with a daily cap across all exams.
 */
export const LESSON_XP = Object.freeze({ correct: 3, firstTimeBonus: 2, dailyCap: 50 });

/** Days to wait before a correctly answered item counts as due again. */
export const REVIEW_INTERVALS = Object.freeze([1, 3, 7, 14, 30]);

/** Placeholder shown where a definition names the term being asked for. */
export const TERM_MASK = '◯◯';

// ─── text helpers ───────────────────────────────────────────

function text(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function uniqueTexts(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const value = text(raw);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/** "リホスト（Rehost / リフト＆シフト）" -> "リホスト". */
function stripParens(value) {
  let out = text(value);
  let prev;
  do {
    prev = out;
    out = out.replace(/（[^（）]*）/g, '').replace(/\([^()]*\)/g, '');
  } while (out !== prev);
  return out.replace(/\s+/g, ' ').trim();
}

/** "DR 戦略: パイロットライト" -> { topic: 'DR 戦略', rest: 'パイロットライト' }. */
function splitTopic(term) {
  const value = text(term);
  const m = value.match(/^([^:：]{1,20})(?::\s+|：\s*)(.+)$/);
  return m ? { topic: m[1].trim(), rest: m[2].trim() } : { topic: '', rest: value };
}

/**
 * Split on the Japanese full stop, ignoring ones inside brackets or quotes.
 * The pieces are untrimmed, so joining them gives back the input.
 */
function splitSentences(value) {
  const out = [];
  let depth = 0;
  let buf = '';
  for (const ch of text(value)) {
    buf += ch;
    if ('（(「『['.includes(ch)) depth += 1;
    else if ('）)」』]'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (ch === '。' && depth === 0) {
      out.push(buf);
      buf = '';
    }
  }
  if (buf.trim()) out.push(buf);
  return out;
}

const LEAD_MIN_LENGTH = 18;

/**
 * The opening statement of a definition / summary, used as the correct option
 * of a "which statement is right" item. It is a verbatim excerpt (first
 * sentence, or the first two when the first is very short) without the
 * trailing full stop, so it reads like the alternatives next to it.
 */
function leadStatement(value) {
  const parts = splitSentences(value);
  if (!parts.length) return '';
  let lead = parts[0];
  if (lead.trim().length < LEAD_MIN_LENGTH && parts.length > 1) lead = `${lead}${parts[1]}`;
  return lead.trim().replace(/。$/, '');
}

const CLAUSE_END = /(?:[うくぐすつぬぶむる]|ない|よい|いい|十分|不要|必要|必須|有効|無効|最善|だけ|べき)$/;
const ADJECTIVE_END = /[高低安多少大小早遅良悪強弱]い$/;

/**
 * Whether a confusable reads as a clause ("AI と ML は同義語", "各アカウントで
 * 個別に支払う") rather than as the name of a thing ("Amazon EBS", "伸縮性").
 * Names can stand next to the term in a "which one is described?" question;
 * clauses can stand next to a definition in a "which statement is right?"
 * question. A wrong guess only makes an option read a little oddly: either way
 * the option is a distractor the card itself supplies.
 */
export function isClauseLike(option) {
  const value = stripParens(option).replace(/[。．.\s]+$/, '');
  if (!value) return false;
  if (/[=＝]/.test(value)) return true;
  const withoutConjunctions = value.replace(/または|あるいは|もしくは/g, '');
  if (withoutConjunctions.includes('は')) return true;
  if (withoutConjunctions.replace(/ながら|つなが|したが/g, '').includes('が')) return true;
  return CLAUSE_END.test(value) || ADJECTIVE_END.test(value);
}

const ASCII_WORD = /^[\x20-\x7e]+$/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(haystack, needle) {
  if (!needle || needle.length < 2) return false;
  if (ASCII_WORD.test(needle)) {
    return new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(needle)}(?![A-Za-z0-9])`).test(haystack);
  }
  return haystack.includes(needle);
}

/**
 * How a definition gives its own term away.
 *   'none'     the term does not appear
 *   'full'     the term's name appears as is and can be masked
 *   'partial'  the term is a pair ("A と B") and the definition discusses the
 *              parts by name, so masking would make the text unreadable
 */
function termLeak(definition, label) {
  if (containsTerm(definition, label)) return 'full';
  const parts = label.split(/\s*(?:と|／|・)\s*|\s+\/\s+/).map((p) => p.trim()).filter((p) => p.length >= 2);
  if (parts.length > 1 && parts.some((p) => containsTerm(definition, p))) return 'partial';
  return 'none';
}

/** Split a definition around its term: [{ text }, { text, term: true }, ...]. */
function maskSegments(definition, label) {
  const pattern = ASCII_WORD.test(label)
    ? new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(label)}(?![A-Za-z0-9])`, 'g')
    : new RegExp(escapeRegExp(label), 'g');
  const segments = [];
  let last = 0;
  for (const m of definition.matchAll(pattern)) {
    if (m.index > last) segments.push({ text: definition.slice(last, m.index) });
    segments.push({ text: label, term: true });
    last = m.index + label.length;
  }
  if (last < definition.length) segments.push({ text: definition.slice(last) });
  return segments;
}

// ─── deterministic shuffle ──────────────────────────────────

/** FNV-1a (32 bit). */
function hashString(value) {
  let h = 0x811c9dc5;
  const s = String(value);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher–Yates shuffle driven by a seed string: the same seed always gives the
 * same order, so option positions are stable across reloads and in tests.
 * @template T
 * @param {T[]} list
 * @param {string} seed
 * @returns {T[]} a new array
 */
export function seededShuffle(list, seed) {
  const out = Array.isArray(list) ? list.slice() : [];
  const rng = mulberry32(hashString(seed));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Option order of an item for its n-th attempt. Attempt 0 is the order stored
 * on the item; later attempts reshuffle (still deterministically) so a review
 * is not answered from the remembered position.
 * @param {object} item
 * @param {number} [attempt]
 * @returns {object[]}
 */
export function optionsForAttempt(item, attempt = 0) {
  const options = Array.isArray(item?.options) ? item.options : [];
  const n = Math.max(0, Math.floor(Number(attempt) || 0));
  return n === 0 ? options.slice() : seededShuffle(options, `${item.id}|${n}`);
}

// ─── item building ──────────────────────────────────────────

function sourceOf(card) {
  const s = card?.source || {};
  return {
    title: text(s.title) || text(s.url),
    url: text(s.url),
    urlJa: text(s.urlJa),
    urlEn: text(s.urlEn),
    verifiedAt: text(s.verifiedAt),
    publishedAt: text(s.publishedAt),
    kind: text(s.kind),
    archived: s.archived === true,
    note: text(s.note),
  };
}

/** Alternatives as { text, why }, without blanks, duplicates or the answer itself. */
function alternatives(list, exclude = []) {
  const taken = new Set(exclude.map(text).filter(Boolean));
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const option = text(typeof raw === 'string' ? raw : raw?.option);
    if (!option || taken.has(option)) continue;
    taken.add(option);
    out.push({ text: option, why: text(typeof raw === 'string' ? '' : raw?.why) });
  }
  return out;
}

const GENERIC_TERMS = new Set([
  'aws', 'amazon', '場合', '必要', '設定', '利用', '使用', '可能', '対応', '以上', '以下', '複数', '自動',
  '管理', '作成', '実行', '変更', '確認', '指定', '処理', '機能', '方法', '一部', '全体', '同様', '通常', '既定', '注意',
]);

function keyTerms(value) {
  const out = new Set();
  const s = text(value);
  for (const m of s.matchAll(/[A-Za-z][A-Za-z0-9.+#-]+/g)) out.add(m[0].toLowerCase());
  for (const m of s.matchAll(/[ァ-ヶー]{3,}/g)) out.add(m[0]);
  for (const m of s.matchAll(/[一-龠々]{2,}/g)) out.add(m[0]);
  for (const generic of GENERIC_TERMS) out.delete(generic);
  return out;
}

/**
 * A case card's pitfalls belong to the whole case. Order them so the ones that
 * share vocabulary with this decision come first (the player shows two and
 * folds the rest away). Order within equal relevance is the card's own.
 */
function rankPitfalls(pitfalls, decisionText) {
  const terms = keyTerms(decisionText);
  return uniqueTexts(pitfalls)
    .map((value, index) => {
      let score = 0;
      for (const term of keyTerms(value)) if (terms.has(term)) score += 1;
      return { text: value, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ text: value, score }) => ({ text: value, related: score > 0 }));
}

function baseItem(unit, examId) {
  return {
    id: unit.id,
    examId,
    kind: unit.kind,
    cardId: unit.cardId,
    groupId: unit.kind === 'case' ? unit.cardId : unit.id,
    tasks: uniqueTexts((unit.tasks || []).map(String)),
    level: text(unit.level) || null,
    topic: '',
    tags: [],
    situation: null,
    promptSegments: null,
    notes: [],
    pitfalls: [],
    services: [],
    source: sourceOf(unit.card),
  };
}

function withOptions(item, options) {
  return { ...item, mode: 'choice', options: seededShuffle(options, item.id) };
}

function caseItem(unit, examId) {
  const { card, detail: d } = unit;
  const chosen = text(d.chosen);
  // The option as offered: a card's `chosen` also carries the how and the why,
  // so next to the short rejected options it gave the answer away by its length.
  const offered = text(d.chosenShort) || chosen;
  const question = text(d.question);
  if (!chosen || !question) return null;
  const why = text(d.why);
  const rejected = alternatives(d.rejected, [chosen, offered]);
  const item = {
    ...baseItem(unit, examId),
    variant: 'decision',
    situation: { context: text(card.context), constraints: uniqueTexts(card.constraints) },
    prompt: question,
    answer: chosen,
    explanation: why || chosen,
    pitfalls: rankPitfalls(card.pitfalls, [question, chosen, why, ...rejected.map((r) => r.text), ...(d.services || [])].join(' ')),
    services: uniqueTexts(d.services),
  };
  // No rejected alternative in the card: nothing honest to put next to the
  // chosen option, so the learner thinks first and then reveals it.
  if (!rejected.length) return { ...item, mode: 'reveal', options: [] };
  return withOptions(item, [
    { key: 'answer', text: offered, ...(offered !== chosen && { fullText: chosen }), correct: true, role: 'chosen', why },
    ...rejected.map((r, i) => ({ key: `alt${i + 1}`, text: r.text, correct: false, role: 'rejected', why: r.why })),
  ]);
}

function conceptItem(unit, examId) {
  const c = unit.detail;
  const term = text(c.term);
  const definition = text(c.definition);
  if (!term || !definition) return null;
  const { topic, rest } = splitTopic(term);
  const label = stripParens(rest) || rest;
  const confusables = alternatives(c.confusables, [term, rest, label]);
  const names = confusables.filter((x) => !isClauseLike(x.text));
  const clauses = confusables.filter((x) => isClauseLike(x.text));
  const leak = termLeak(definition, label);
  const item = {
    ...baseItem(unit, examId),
    topic,
    term,
    answer: definition,
    explanation: definition,
    services: uniqueTexts([c.service]),
  };

  // "Which one does this describe?" — the term among the things it is confused with.
  if (names.length && leak !== 'partial') {
    const segments = leak === 'full' ? maskSegments(definition, label) : null;
    return withOptions({
      ...item,
      variant: 'identify',
      prompt: segments ? segments.map((s) => (s.term ? TERM_MASK : s.text)).join('') : definition,
      promptSegments: segments,
      notes: clauses.map((x) => ({ text: x.text, why: x.why, role: 'misconception' })),
    }, [
      { key: 'answer', text: label, fullText: term, correct: true, role: 'term', why: '' },
      ...names.map((x, i) => ({ key: `alt${i + 1}`, text: x.text, correct: false, role: 'confusable', why: x.why })),
    ]);
  }

  // "Which statement about the term is right?" — its definition among the
  // mistaken beliefs the card lists.
  const lead = text(c.definitionShort) || leadStatement(definition);
  const beliefs = clauses.filter((x) => x.text !== lead);
  if (beliefs.length && lead) {
    return withOptions({
      ...item,
      variant: 'statement',
      prompt: term,
      notes: names.map((x) => ({ text: x.text, why: x.why, role: 'confusable' })),
    }, [
      { key: 'answer', text: lead, correct: true, role: 'definition', why: '' },
      ...beliefs.map((x, i) => ({ key: `alt${i + 1}`, text: x.text, correct: false, role: 'misconception', why: x.why })),
    ]);
  }

  // Neither question can be asked without ambiguity (for example a pair term
  // whose definition names both halves): recall card.
  return {
    ...item,
    mode: 'reveal',
    variant: 'recall',
    prompt: term,
    options: [],
    notes: confusables.map((x) => ({ text: x.text, why: x.why, role: isClauseLike(x.text) ? 'misconception' : 'confusable' })),
  };
}

function frameworkItem(unit, examId) {
  const { card, detail: cell } = unit;
  const capability = text(cell.capability);
  const summary = text(cell.summary);
  const question = text(cell.question);
  if (!capability || !summary) return null;
  const lead = text(cell.summaryShort) || leadStatement(summary);
  const misconceptions = alternatives(cell.misconceptions, [lead, summary]);
  const item = {
    ...baseItem(unit, examId),
    topic: text(card.framework),
    // Only the perspective is shown as a tag: the stage axis is an editorial
    // mapping in several maps (see the card files' headers).
    tags: uniqueTexts([cell.perspective]),
    term: capability,
    prompt: question || capability,
    answer: summary,
    explanation: summary,
  };
  if (!question || !misconceptions.length || !lead) return { ...item, mode: 'reveal', variant: 'recall', options: [] };
  return withOptions({ ...item, variant: 'principle' }, [
    { key: 'answer', text: lead, correct: true, role: 'summary', why: '' },
    ...misconceptions.map((x, i) => ({ key: `alt${i + 1}`, text: x.text, correct: false, role: 'misconception', why: x.why })),
  ]);
}

/**
 * Normalized lesson items for every unit of a card file (one item per unit; the
 * item id is the unit id from js/cards.js listUnits, so progress and learning
 * events line up with the question pipeline).
 *
 * Case decision (`kind: 'case'`)
 *   situation = the case's context + constraints, prompt = the decision
 *   question, options = `chosenShort` (else `chosen`) + every
 *   `rejected[].option`; the full `chosen` is `fullText`, shown once answered.
 *     2+ rejected  -> 3–4 choice question
 *     1 rejected   -> two-choice question
 *     0 rejected   -> reveal card ("think, then show the answer"), self-rated
 *   Explanation = `why`; each rejected option keeps its own `why`.
 *
 * Concept (`kind: 'concept'`), confusables split by isClauseLike():
 *     name-like confusables  -> 'identify': the definition is shown, the term
 *                               is picked among the name-like confusables. A
 *                               definition that names the term is masked with
 *                               TERM_MASK. Clause-like confusables are kept as
 *                               notes for the explanation.
 *     only clause-like ones  -> 'statement': the term is shown, and
 *                               `definitionShort` (else the opening sentence of
 *                               the definition) is picked among the mistaken
 *                               beliefs.
 *     otherwise              -> reveal card (recall the definition).
 *
 * Framework cell (`kind: 'framework'`)
 *     question + misconceptions -> 'principle': the cell's `question` is asked,
 *                               and `summaryShort` (else the opening sentence of
 *                               the summary) is picked among the misconceptions.
 *                               The capability is a heading, not a question, so
 *                               it only appears after the answer (#360, #361).
 *     otherwise              -> reveal card.
 *   "Which perspective / stage does this belong to" is deliberately not asked:
 *   several maps use editorial axes (stated in the card files).
 *
 * Distractors are never taken from other units.
 *
 * @param {{ cards?: object[], examId?: string }|object[]} cardData
 * @param {{ examId?: string }} [opts]
 * @returns {object[]}
 */
export function buildLessonItems(cardData, { examId } = {}) {
  const exam = String(examId || cardData?.examId || '');
  const items = [];
  const seen = new Set();
  for (const unit of listUnits(cardData)) {
    if (seen.has(unit.id)) continue;
    let item = null;
    if (unit.kind === 'case') item = caseItem(unit, exam);
    else if (unit.kind === 'framework') item = frameworkItem(unit, exam);
    else if (unit.kind === 'concept') item = conceptItem(unit, exam);
    if (!item) continue;
    seen.add(unit.id);
    items.push(item);
  }
  return items;
}

/**
 * Problems that would make an item unusable (empty = valid). Used by the tests
 * over every card file, and handy when reviewing a new card file.
 * @param {object} item
 * @returns {string[]}
 */
export function lessonItemProblems(item) {
  const problems = [];
  if (!item || typeof item !== 'object') return ['not an object'];
  if (!item.id) problems.push('missing id');
  if (!text(item.prompt)) problems.push('empty prompt');
  if (!text(item.explanation)) problems.push('empty explanation');
  if (!text(item.answer)) problems.push('empty answer');
  if (!/^https?:\/\//.test(item.source?.url || '')) problems.push('missing source url');
  if (!Array.isArray(item.tasks) || !item.tasks.length) problems.push('no tasks');
  if (item.mode === 'choice') {
    const options = item.options || [];
    if (options.length < 2) problems.push('fewer than 2 options');
    if (new Set(options.map((o) => o.text)).size !== options.length) problems.push('duplicate options');
    if (options.some((o) => !text(o.text))) problems.push('empty option');
    if (options.filter((o) => o.correct).length !== 1) problems.push('not exactly one correct option');
  } else if (item.mode === 'reveal') {
    if ((item.options || []).length) problems.push('reveal item with options');
  } else {
    problems.push(`unknown mode "${item.mode}"`);
  }
  return problems;
}

// ─── card loading ───────────────────────────────────────────

const itemsCache = new Map();

/**
 * Lesson items of an exam, built once per exam from js/data/cards/<exam>.js.
 * An exam without a card file resolves to [] (the caller hides its entry).
 * @param {string} examId
 * @returns {Promise<object[]>}
 */
export function loadLessonItems(examId) {
  const id = String(examId || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(id)) return Promise.resolve([]);
  if (!itemsCache.has(id)) {
    itemsCache.set(id, import(`./data/cards/${id}.js`)
      .then((mod) => {
        const data = Object.values(mod).find((v) => v && (Array.isArray(v) || Array.isArray(v.cards)));
        return data ? buildLessonItems(data, { examId: id }) : [];
      })
      .catch(() => {
        // No card file for this exam, or a failed download: do not remember
        // the miss, so a later call can try again.
        itemsCache.delete(id);
        return [];
      }));
  }
  return itemsCache.get(id);
}

// ─── days ───────────────────────────────────────────────────

/** Local YYYY-MM-DD, the same day boundary js/storage.js uses for XP. */
export function lessonDayKey(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayNumber(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** Whole days from one day key to another (0 when either is missing). */
export function lessonDayDiff(fromKey, toKey) {
  const diff = dayNumber(toKey) - dayNumber(fromKey);
  return Number.isFinite(diff) ? diff : 0;
}

// ─── progress ───────────────────────────────────────────────

/** @returns {{ v: number, exams: Record<string, { items: Record<string, object> }>, xp: { day: string, earned: number } }} */
export function emptyLessonState() {
  return { v: LESSON_STATE_VERSION, exams: {}, xp: { day: '', earned: 0 } };
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const seen = Math.max(0, Math.floor(Number(raw.seen) || 0));
  if (!seen) return null;
  const correct = Math.min(seen, Math.max(0, Math.floor(Number(raw.correct) || 0)));
  const lastDay = /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDay) ? raw.lastDay : '';
  const entry = { seen, correct, lastDay, last: raw.last === 'correct' ? 'correct' : 'wrong' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.xpDay)) entry.xpDay = raw.xpDay;
  return entry;
}

/**
 * Validate what was read from storage; anything unexpected is dropped rather
 * than trusted. Returns a fresh object.
 */
export function normalizeLessonState(raw) {
  const state = emptyLessonState();
  if (!raw || typeof raw !== 'object' || raw.v !== LESSON_STATE_VERSION) return state;
  const exams = raw.exams && typeof raw.exams === 'object' ? raw.exams : {};
  for (const [examId, exam] of Object.entries(exams)) {
    const src = exam && typeof exam.items === 'object' && exam.items ? exam.items : {};
    const items = {};
    for (const [itemId, entry] of Object.entries(src)) {
      const normalized = normalizeEntry(entry);
      if (normalized) items[itemId] = normalized;
    }
    if (Object.keys(items).length) state.exams[examId] = { items };
  }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw.xp?.day) ? raw.xp.day : '';
  state.xp = { day, earned: day ? Math.max(0, Math.floor(Number(raw.xp.earned) || 0)) : 0 };
  return state;
}

/** Per-item progress map of one exam ({} when nothing was studied yet). */
export function examProgress(state, examId) {
  return state?.exams?.[String(examId || '')]?.items || {};
}

/**
 * XP for one answer.
 * @param {{ correct: boolean, entry?: object|null, dayKey: string, earnedToday?: number }} input
 *   entry: the item's progress BEFORE this answer
 * @returns {{ amount: number, base: number, bonus: number, capped: boolean }}
 */
export function lessonXpAward({ correct, entry, dayKey, earnedToday = 0 }) {
  const none = { amount: 0, base: 0, bonus: 0, capped: false };
  if (!correct) return none;
  // One award per item per day: replaying an item right away earns nothing.
  if (entry && entry.xpDay === dayKey) return none;
  const base = LESSON_XP.correct;
  const bonus = entry && entry.correct > 0 ? 0 : LESSON_XP.firstTimeBonus;
  const room = Math.max(0, LESSON_XP.dailyCap - Math.max(0, Number(earnedToday) || 0));
  const amount = Math.min(base + bonus, room);
  return { amount, base, bonus, capped: amount < base + bonus };
}

/**
 * Record one answered item. Pure: returns the next state plus the XP that the
 * caller should hand to addXp().
 * @param {object} state  from normalizeLessonState()
 * @param {{ examId: string, itemId: string, correct: boolean, now?: Date }} result
 * @returns {{ state: object, entry: object, xp: { amount: number, base: number, bonus: number, capped: boolean } }}
 */
export function applyLessonResult(state, { examId, itemId, correct, now = new Date() }) {
  const next = normalizeLessonState(state);
  const exam = String(examId || '');
  const id = String(itemId || '');
  const dayKey = lessonDayKey(now);
  if (!exam || !id) return { state: next, entry: null, xp: { amount: 0, base: 0, bonus: 0, capped: false } };

  const items = next.exams[exam]?.items || {};
  const before = items[id] || null;
  const earnedToday = next.xp.day === dayKey ? next.xp.earned : 0;
  const xp = lessonXpAward({ correct: Boolean(correct), entry: before, dayKey, earnedToday });

  const entry = {
    seen: (before?.seen || 0) + 1,
    correct: (before?.correct || 0) + (correct ? 1 : 0),
    lastDay: dayKey,
    last: correct ? 'correct' : 'wrong',
  };
  const xpDay = xp.amount > 0 ? dayKey : before?.xpDay;
  if (xpDay) entry.xpDay = xpDay;

  next.exams[exam] = { items: { ...items, [id]: entry } };
  next.xp = { day: dayKey, earned: earnedToday + xp.amount };
  return { state: next, entry, xp };
}

function isMastered(entry) {
  return Boolean(entry && entry.seen > 0 && entry.last === 'correct');
}

function summarize(items, progress) {
  let seen = 0;
  let mastered = 0;
  let review = 0;
  for (const item of items) {
    const entry = progress[item.id];
    if (!entry || !entry.seen) continue;
    seen += 1;
    if (isMastered(entry)) mastered += 1;
    else review += 1;
  }
  const total = items.length;
  return { total, seen, mastered, review, pct: total ? Math.round((mastered / total) * 100) : 0 };
}

/**
 * Mastery of a set of items. An item is "mastered" while its latest answer is
 * correct, and "to review" while its latest answer is wrong.
 * @returns {{ total: number, seen: number, mastered: number, review: number, pct: number }}
 */
export function masterySummary(items, progress = {}) {
  return summarize(Array.isArray(items) ? items : [], progress || {});
}

/**
 * Mastery per task id. An item mapped to two tasks counts in both.
 * @returns {Map<string, { total: number, seen: number, mastered: number, review: number, pct: number }>}
 */
export function masteryByTask(items, progress = {}) {
  const byTask = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    for (const task of item.tasks) {
      if (!byTask.has(task)) byTask.set(task, []);
      byTask.get(task).push(item);
    }
  }
  const out = new Map();
  for (const [task, list] of byTask) out.set(task, summarize(list, progress || {}));
  return out;
}

/**
 * The task worth going back to in the roadmap: the one with the most misses in
 * the session just finished, otherwise the studied task with the lowest share
 * of mastered items. null when nothing was missed anywhere.
 * @param {{ items: object[], progress?: object, results?: Array<{ itemId: string, correct: boolean }> }} input
 * @returns {{ taskId: string, missed: number, summary: object }|null}
 */
export function weakestTask({ items, progress = {}, results = [] }) {
  const list = Array.isArray(items) ? items : [];
  const byId = new Map(list.map((item) => [item.id, item]));
  const summaries = masteryByTask(list, progress);
  const misses = new Map();
  for (const r of results) {
    if (r.correct) continue;
    for (const task of byId.get(r.itemId)?.tasks || []) misses.set(task, (misses.get(task) || 0) + 1);
  }
  const ratio = (s) => (s.seen ? s.mastered / s.seen : 1);
  let best = null;
  if (misses.size) {
    for (const [taskId, missed] of misses) {
      const summary = summaries.get(taskId);
      if (!summary) continue;
      if (!best || missed > best.missed || (missed === best.missed && ratio(summary) < ratio(best.summary))) {
        best = { taskId, missed, summary };
      }
    }
    return best;
  }
  for (const [taskId, summary] of summaries) {
    if (!summary.review) continue;
    if (!best || ratio(summary) < ratio(best.summary)) best = { taskId, missed: 0, summary };
  }
  return best;
}

// ─── sessions ───────────────────────────────────────────────

function reviewInterval(correctCount) {
  const index = Math.min(REVIEW_INTERVALS.length, Math.max(1, correctCount)) - 1;
  return REVIEW_INTERVALS[index];
}

/**
 * The next items to study, in a light spaced-repetition order:
 *   1. never seen, in the card file's order (decisions of one case stay together)
 *   2. last answered wrong, oldest first
 *   3. last answered correct, most overdue first (REVIEW_INTERVALS by number
 *      of correct answers), then least recently seen
 *
 * @param {object} input
 * @param {object[]} input.items        all items of the exam
 * @param {object} [input.progress]     examProgress() of that exam
 * @param {string} [input.taskId]       only items mapped to this task
 * @param {number} [input.size]         session length (default 5)
 * @param {Date} [input.now]
 * @param {'default'|'review'} [input.mode]  'review' = only items last answered wrong
 * @param {string} [input.startItemId]  open this item first, followed by the
 *   rest of its case (up to LESSON_SESSION_MAX), then fill up to `size`
 * @param {string[]} [input.itemIds]    exactly these items, in this order (retry)
 * @returns {object[]}
 */
export function nextSession({
  items,
  progress = {},
  taskId,
  size = LESSON_SESSION_SIZE,
  now = new Date(),
  mode = 'default',
  startItemId,
  itemIds,
} = {}) {
  const all = Array.isArray(items) ? items : [];
  const byId = new Map(all.map((item) => [item.id, item]));
  if (Array.isArray(itemIds) && itemIds.length) {
    return [...new Set(itemIds)].map((id) => byId.get(id)).filter(Boolean);
  }

  const limit = Math.max(1, Math.floor(Number(size) || LESSON_SESSION_SIZE));
  const today = lessonDayKey(now);
  const position = new Map(all.map((item, index) => [item.id, index]));
  const entryOf = (item) => {
    const entry = (progress || {})[item.id];
    return entry && entry.seen ? entry : null;
  };
  const bucket = (item) => {
    const entry = entryOf(item);
    if (!entry) return 0;
    return entry.last === 'wrong' ? 1 : 2;
  };
  const overdue = (entry) => lessonDayDiff(entry.lastDay, today) - reviewInterval(entry.correct);

  const task = taskId === undefined || taskId === null || taskId === '' ? '' : String(taskId);
  let pool = task ? all.filter((item) => item.tasks.includes(task)) : all.slice();
  if (mode === 'review') pool = pool.filter((item) => bucket(item) === 1);

  const ordered = pool.sort((a, b) => {
    const ba = bucket(a);
    const bb = bucket(b);
    if (ba !== bb) return ba - bb;
    if (ba !== 0) {
      const ea = entryOf(a);
      const eb = entryOf(b);
      if (ba === 2 && overdue(ea) !== overdue(eb)) return overdue(eb) - overdue(ea);
      if (ea.lastDay !== eb.lastDay) return ea.lastDay < eb.lastDay ? -1 : 1;
    }
    return position.get(a.id) - position.get(b.id);
  });

  const picked = [];
  const start = startItemId ? byId.get(String(startItemId)) : null;
  if (start) {
    const group = all.filter((item) => item.groupId === start.groupId);
    const at = group.indexOf(start);
    picked.push(...[...group.slice(at), ...group.slice(0, at)].slice(0, LESSON_SESSION_MAX));
  }
  const target = Math.max(limit, picked.length);
  for (const item of ordered) {
    if (picked.length >= target) break;
    if (!picked.includes(item)) picked.push(item);
  }
  return picked;
}

// ─── case of the day ────────────────────────────────────────

/**
 * Today's case for an exam (pure). Cases — or single cards for concept /
 * framework exams — are walked in a fixed, exam-specific shuffled order, one
 * per local day, so consecutive days never repeat and every case comes up
 * before the cycle starts again.
 * @param {object[]} items  buildLessonItems() / loadLessonItems() output
 * @param {{ examId?: string, now?: Date }} [opts]
 * @returns {{ examId: string, dayKey: string, groupId: string, kind: string, itemId: string, itemIds: string[], count: number, headline: string, question: string, tasks: string[], sourceTitle: string }|null}
 */
export function pickCaseOfTheDay(items, { examId, now = new Date() } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return null;
  const exam = String(examId || list[0].examId || '');
  const groups = [...new Set(list.map((item) => item.groupId))];
  const order = seededShuffle(groups, `case-of-the-day|${exam}`);
  const dayKey = lessonDayKey(now);
  const n = dayNumber(dayKey);
  const groupId = order[((n % order.length) + order.length) % order.length];
  const group = list.filter((item) => item.groupId === groupId);
  const first = group[0];
  return {
    examId: exam,
    dayKey,
    groupId,
    kind: first.kind,
    itemId: first.id,
    itemIds: group.map((item) => item.id),
    count: group.length,
    // Never the term of a concept card: for an "identify" item that is the answer.
    headline: first.kind === 'case' ? first.situation.context || first.prompt : first.prompt,
    question: first.kind === 'case' ? first.prompt : '',
    tasks: uniqueTexts(group.flatMap((item) => item.tasks)),
    sourceTitle: first.source.title,
  };
}

/**
 * Today's case for an exam, loading its card file when needed. Exported for
 * other modules (for example a daily hub) that want to tease it; open it with
 * openCaseLessons({ examId, itemId }) from js/caseLessonsUi.js.
 * @param {string} examId
 * @param {Date} [now]
 * @returns {Promise<ReturnType<typeof pickCaseOfTheDay>>}
 */
export async function caseOfTheDay(examId, now = new Date()) {
  const items = await loadLessonItems(examId);
  return pickCaseOfTheDay(items, { examId: String(examId || '').trim().toLowerCase(), now });
}
