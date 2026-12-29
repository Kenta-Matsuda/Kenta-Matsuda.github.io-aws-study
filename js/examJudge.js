/**
 * Quality evaluation of generated questions (issue #225, design §8).
 *
 * Three layers, cheapest first:
 *   1. runDeterministicChecks  code only — structure, answer position, cue leaks
 *                              (longest choice is the key, "all of the above"),
 *                              citations outside the material given to the writer,
 *                              and the form of the real exam (js/examStyle.js:
 *                              stem length, closing question, negative or
 *                              second-person stems, one-line choices).
 *   2. Solver                  one model call that answers the question WITHOUT the
 *                              key or explanation; disagreement with the key is a
 *                              uniqueness/ambiguity signal.
 *   3. Judge                   one model call that scores the item on a rubric
 *                              (accuracy / uniqueness / distractors / fit / cues,
 *                              1–5 each) against the card or resource material,
 *                              and returns a verdict with concrete issues.
 * decideVerdict combines the three into pass / fix / reject; a "fix" gets ONE
 * Editor call (buildEditorPrompt) and is re-checked deterministically only, so
 * the per-question cost is bounded (writer + solver + judge [+ editor]).
 *
 * Pure module: no DOM / network / storage.
 */

import { usesJapanesePrompt, outputLanguageDirective } from './localeContent.js';
import { correctChoiceText } from './examPipeline.js';
import { checkExamStyle, styleIssueText, buildStyleBrief, STYLE_FIX_FLAGS } from './examStyle.js';

export const JUDGE_MARKER = '[Judge]';
export const SOLVER_MARKER = '[Solver]';
export const EDITOR_MARKER = '[Editor]';

export const RUBRIC_AXES = ['accuracy', 'uniqueness', 'distractors', 'fit', 'cues'];
export const PASS_MIN_AXIS = 3;
export const PASS_MIN_TOTAL = 18; // 5 axes × 3.6 average

/**
 * Flags that make an item unusable as-is regardless of the judge: they force
 * one Editor pass, and the item is dropped when that does not clear them.
 * `explanation-key-mismatch` (the explanation argues for a different choice
 * than the key) is one of them — whichever of the two is wrong, a learner must
 * not be shown the item.
 */
export const HARD_FLAGS = new Set(['choice-count', 'duplicate-choices', 'all-of-the-above', 'missing-question', 'explanation-key-mismatch']);

/** Flags an edited item must not have for the edit to replace the original. */
export const EDIT_BLOCKING_FLAGS = Object.freeze(['choice-count', 'duplicate-choices', 'all-of-the-above', 'missing-question', 'correct-index', 'explanation-key-mismatch']);

// English scaffolding for every locale except Japanese (issue #197); the
// editor additionally gets the output-language directive since it rewrites
// learner-facing text.
function isEn() {
  return !usesJapanesePrompt();
}

function stripLabel(s) {
  return String(s ?? '').replace(/^\s*[a-d][.)、．]\s*/i, '').trim();
}

// A URL as it appears in an explanation: ASCII URL characters only. Japanese
// prose has no space after a URL ("（<url>）を参照してください"), so anything
// broader swallows the rest of the sentence into the "URL". Brackets, quotes,
// backticks and "*" are left out as well: they wrap URLs far more often than
// they occur in them.
const URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#@!$&+,;=%]+/g;
// Sentence punctuation that directly follows a URL is not part of it.
const URL_TRAILING_RE = /[.,;:!?]+$/;

/**
 * Comparison key of a URL: without trailing punctuation, fragment and slash,
 * and without the locale segment of docs.aws.amazon.com (`/ja_jp/`), so the
 * Japanese and English address of one page count as the same citation.
 */
function urlKey(url) {
  return String(url ?? '').trim()
    .replace(URL_TRAILING_RE, '')
    .replace(/#.*$/, '')
    .replace(/^(https?:\/\/[^/]+)\/[a-z]{2}_[a-z]{2}(?=\/|$)/i, '$1')
    .replace(/\/+$/, '')
    .toLowerCase();
}

// Sentences in which an explanation names the correct choice by its letter.
//
// Deliberately narrow: a match makes the item a HARD failure, so only an
// unmistakable declaration counts. The letter must stand alone — not be part of
// a term ("SSE-C", "A/B テスト", "C5 インスタンス", "B2B", "D2 instances") — and
// what follows must end the statement ("です", "。", ":", end of line, "because"
// …). That also leaves out negations ("正解は B ではありません", "A が正解では
// ない") and nouns that begin with a letter ("正解は A レコード…", "Correct
// answer: A NAT gateway"). A declaration that is missed costs nothing (the
// judge still reads the item); a false one would drop a valid question.
const LONE_LETTER = String.raw`([A-D])(?![A-Za-z0-9/\-])`;
const NOT_IN_TERM = String.raw`(?:^|[^A-Za-z0-9\-/])`;
const DECLARED_KEY_RES = [
  new RegExp(String.raw`正解\s*(?:は|[:：])\s*(?:選択肢\s*)?[「(（]?\s*${LONE_LETTER}(?=\s*[」)）]?\s*(?:です|であ[るり]|で[、,]|[。、，,.:：（(*]|$))`, 'gm'),
  new RegExp(String.raw`${NOT_IN_TERM}${LONE_LETTER}\s*が\s*正解(?=\s*(?:です|である|とな[るり]|[。、，,.]|$))`, 'gm'),
  new RegExp(String.raw`[Cc]orrect (?:answer|choice|option)\s*(?:is|:)\s*(?:(?:option|choice)\s+)?\(?${LONE_LETTER}\)?(?=\s*(?:[.,;:(]|because\b|since\b|as\b|[—–]|-\s|$))`, 'gm'),
  new RegExp(String.raw`${NOT_IN_TERM}(?:[Oo]ption|[Cc]hoice|[Aa]nswer)\s+\(?${LONE_LETTER}\)?\s+is\s+(?:the\s+)?correct\b(?!\s*(?:only|if|when|unless)\b)`, 'gm'),
];

/**
 * The choice letters an explanation declares to be correct ("正解は B です",
 * "The correct answer is B.").
 * @param {string} explanation
 * @returns {string[]} distinct letters, in order of appearance
 */
export function declaredKeyLetters(explanation) {
  const text = String(explanation || '');
  const found = [];
  for (const re of DECLARED_KEY_RES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) found.push([m.index, m[1]]);
  }
  found.sort((a, b) => a[0] - b[0]);
  return [...new Set(found.map((f) => f[1]))];
}

/**
 * Layer 1: structural and cue checks that need no model.
 * @param {{ question: string, choices: string[], correctIndex: number, explanation?: string }} q
 * @param {{ expectedLetter?: string, allowedUrls?: string[], style?: { level?: string, typeId?: string }|null }} [opts]
 *   `style`: also compare the item with the form of the exam at that level
 *   (omitted for short-answer styles, which are not meant to look like it)
 * @returns {string[]} flag codes (see HARD_FLAGS for the fatal ones, STYLE_FIX_FLAGS for the form)
 */
export function runDeterministicChecks(q, { expectedLetter, allowedUrls, style = null } = {}) {
  const flags = [];
  if (!q || !String(q.question || '').trim()) flags.push('missing-question');
  const choices = Array.isArray(q?.choices) ? q.choices.map(stripLabel) : [];
  if (choices.length !== 4) flags.push('choice-count');
  if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) flags.push('duplicate-choices');
  if (choices.some((c) => /上記のすべて|上記すべて|いずれでもない|all of the above|none of the above/i.test(c))) flags.push('all-of-the-above');
  const ci = Number(q?.correctIndex);
  if (!Number.isInteger(ci) || ci < 0 || ci >= choices.length) flags.push('correct-index');
  else {
    const lens = choices.map((c) => c.length).sort((a, b) => b - a);
    const correctLen = choices[ci].length;
    // The key being clearly the longest choice is the classic cue leak.
    if (choices.length >= 3 && correctLen === lens[0] && correctLen >= 1.3 * lens[1]) flags.push('longest-is-correct');
    if (expectedLetter && 'ABCD'[ci] !== String(expectedLetter).toUpperCase()) flags.push('letter-mismatch');
    // The explanation names a correct choice, and it is never the key.
    const declared = declaredKeyLetters(q?.explanation);
    if (declared.length && !declared.includes('ABCD'[ci])) flags.push('explanation-key-mismatch');
  }
  if (!String(q?.explanation || '').trim()) flags.push('missing-explanation');
  if (Array.isArray(allowedUrls) && allowedUrls.length) {
    const allowed = new Set(allowedUrls.map(urlKey));
    const cited = String(q?.explanation || '').match(URL_RE) || [];
    if (cited.some((u) => !allowed.has(urlKey(u)))) flags.push('url-not-allowed');
  }
  if (style && !flags.includes('missing-question')) flags.push(...checkExamStyle(q, style).flags);
  return flags;
}

/**
 * True when the explanation cites at least one of `urls` (the Japanese and the
 * English address of a documentation page count as the same citation).
 * @param {string} explanation
 * @param {string[]} urls
 * @returns {boolean}
 */
export function citesAnyUrl(explanation, urls) {
  const wanted = new Set((urls || []).map(urlKey));
  return (String(explanation || '').match(URL_RE) || []).some((u) => wanted.has(urlKey(u)));
}

// A Markdown link (with an optional "title"), or a bare URL. One pattern, so a
// link's target is never also seen as a bare URL.
const LINK_OR_URL_RE = /\[([^\]\n]*)\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+"[^"\n]*")?\s*\)|https?:\/\/[A-Za-z0-9\-._~:/?#@!$&+,;=%]+/g;

const REFERENCE_LABELS = new Set(['参考', '参考資料', '参考リンク', '参考url', '参考文献', '参照', '出典', '根拠', 'reference', 'references', 'ref', 'refs', 'source', 'sources', 'see', 'seealso',
  // The other display languages (#197): ko, zh, fr, de, es / pt, it, id.
  '참고', '참고자료', '참조', '출처', '参考资料', '来源', '參考', '參考資料', '來源', 'référence', 'références', 'referenz', 'referenzen', 'quelle', 'quellen',
  'referencia', 'referencias', 'fuente', 'fuentes', 'referência', 'referências', 'fonte', 'fontes', 'riferimento', 'riferimenti', 'fonti', 'referensi', 'sumber']);

// What is left of a line without whitespace, list / emphasis markers and
// punctuation: '' for a line that is only decoration, the label for "参考:" /
// "**Reference:**". (One character class, so it cannot backtrack.)
function lineCore(line) {
  return String(line ?? '').replace(/[\s*_`#>\-・•:：.,、。()（）[\]「」]+/g, '').toLowerCase();
}

// Whitespace and wrappers a removed URL leaves behind.
function tidyLine(line) {
  return line
    .replace(/（\s*）|\(\s*\)|「\s*」|\[\s*\]|<\s*>|`\s*`/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([。、.,])/g, '$1')
    .trimEnd();
}

/**
 * Remove every URL the explanation cites that is not in `allowedUrls` (the
 * resources and the card source the writer was given).
 *
 * The writer is told to cite only from that list, and a URL from anywhere else
 * cannot be checked in the browser — models produce documentation paths that
 * look right and do not exist. Rather than only flagging it (`url-not-allowed`),
 * the link is taken out, so every link a learner sees is one the site curated:
 * a Markdown link keeps its label, a bare URL is dropped, a line left with
 * nothing but a "Reference:" label goes with it, and so does a heading whose
 * entries were all removed. Text that is not a URL is never touched. With no
 * allow-list (no resources for the slot) the text is returned unchanged.
 * @param {string} explanation
 * @param {string[]} allowedUrls
 * @returns {{ text: string, removed: string[] }}
 */
export function sanitizeExplanationUrls(explanation, allowedUrls) {
  const text = String(explanation || '');
  if (!Array.isArray(allowedUrls) || !allowedUrls.length) return { text, removed: [] };
  const allowed = new Set(allowedUrls.map(urlKey));
  const isAllowed = (url) => allowed.has(urlKey(url));
  const removed = [];
  const kept = [];
  /** Indexes (in `kept`) of the line above a dropped citation: possibly a heading that lost its entries. */
  const headings = new Set();
  for (const line of text.split('\n')) {
    const out = line.replace(LINK_OR_URL_RE, (match, label, target) => {
      if (target !== undefined) {
        if (isAllowed(target)) return match;
        removed.push(target);
        // The label stays as plain text — unless it is itself a URL that may not be shown.
        const shown = label.trim();
        return /^https?:\/\//i.test(shown) && !isAllowed(shown) ? '' : label;
      }
      const trailing = (match.match(URL_TRAILING_RE) || [''])[0];
      const core = trailing ? match.slice(0, -trailing.length) : match;
      if (isAllowed(core)) return match;
      removed.push(core);
      return trailing;
    });
    if (out === line) { kept.push(line); continue; }
    const tidied = tidyLine(out);
    const core = lineCore(tidied);
    if (core === '' || REFERENCE_LABELS.has(core)) {
      // The line only held the citation ("参考: <url>", "- <url>").
      let above = kept.length - 1;
      while (above >= 0 && !kept[above].trim()) above -= 1;
      if (above >= 0) headings.add(above);
      continue;
    }
    kept.push(tidied);
  }
  if (!removed.length) return { text, removed };
  const isEntry = (line) => /^\s*(?:[-*・•]|\d+[.)])\s*\S/.test(line) || /https?:\/\//.test(line);
  const orphaned = new Set();
  for (const k of headings) {
    if (!REFERENCE_LABELS.has(lineCore(kept[k]))) continue;
    let next = k + 1;
    while (next < kept.length && !kept[next].trim()) next += 1;
    if (next >= kept.length || !isEntry(kept[next])) orphaned.add(k);
  }
  const lines = kept.filter((_, i) => !orphaned.has(i));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return { text: lines.join('\n'), removed };
}

function renderQuestion(q) {
  const letters = 'ABCD';
  const choices = (q.choices || []).map((c, i) => `${letters[i]}. ${stripLabel(c)}`).join('\n');
  return `${q.question}\n\n${choices}`;
}

/**
 * Layer 2 prompt: answer the item cold, without key or explanation.
 * @param {{ question: string, choices: string[] }} q
 * @returns {{ systemPrompt: string, userPrompt: string }}
 */
export function buildSolverPrompt(q) {
  if (isEn()) {
    return {
      systemPrompt: 'You are an experienced AWS certification candidate. Answer the multiple-choice question. Return ONLY JSON: {"answer": "A|B|C|D", "confidence": 1-5, "reasoning": "<one or two sentences>"}.',
      userPrompt: `${SOLVER_MARKER}\n${renderQuestion(q)}`,
    };
  }
  return {
    systemPrompt: 'あなたは AWS 認定試験の経験豊富な受験者です。選択問題に解答してください。JSON のみを返してください: {"answer": "A|B|C|D", "confidence": 1-5, "reasoning": "<1〜2 文>"}',
    userPrompt: `${SOLVER_MARKER}\n${renderQuestion(q)}`,
  };
}

/**
 * Layer 3 prompt: rubric scoring against the material the writer was given.
 * @param {{ question: object, material?: string, design?: string, level?: string, solver?: { letter: string|null, agrees: boolean|null } }} opts
 * @returns {{ systemPrompt: string, userPrompt: string }}
 */
export function buildJudgePrompt({ question, material = '', design = '', level = '', solver = null }) {
  const key = 'ABCD'[question.correctIndex] || '?';
  const solverLine = solver && solver.letter
    ? (isEn()
      ? `An independent solver (without the key) answered ${solver.letter}; the key is ${key}.`
      : `独立した解答者（正解を知らない）は ${solver.letter} と答えました。正解キーは ${key} です。`)
    : '';
  const body = `${renderQuestion(question)}\n\n${isEn() ? 'Key' : '正解'}: ${key}\n${isEn() ? 'Explanation' : '解説'}: ${question.explanation || ''}`;
  if (isEn()) {
    return {
      systemPrompt:
        'You are a strict reviewer of AWS certification exam items. Score the item on five axes from 1 (bad) to 5 (excellent):\n' +
        '- accuracy: consistent with the reference material / official AWS facts; the key is actually correct.\n' +
        '- uniqueness: exactly one defensible correct answer; no other choice is arguably right.\n' +
        '- distractors: how close the wrong choices are to the key. 5 = each is a near miss that a prepared candidate could pick: it can really be built, shares most of the correct choice and fails exactly one requirement or constraint of the stem. 3 = plausible, but one of them can be discarded at a glance. 1-2 = two or more are obviously wrong, unrelated or unrealistic.\n' +
        '- fit: matches the requested item, question type and exam level, and has the form of the real exam given under [Level].\n' +
        '- cues: no giveaways (key is not the only long/specific choice, no absolute words, no grammar mismatch).\n' +
        'Return ONLY JSON: {"accuracy":n,"uniqueness":n,"distractors":n,"fit":n,"cues":n,"verdict":"pass|fix|reject","issues":["<specific issue>"],"fix":"<how to fix in one or two sentences>"}\n' +
        'Use "reject" only when the key is wrong or the item cannot be repaired; use "fix" for repairable problems.',
      userPrompt: `${JUDGE_MARKER}\n${design ? `[Design]\n${design}\n\n` : ''}${material ? `[Reference material]\n${material}\n\n` : ''}${level ? `[Level] ${level} — ${buildStyleBrief(level, true)}\n\n` : ''}[Item]\n${body}\n${solverLine ? `\n${solverLine}` : ''}`,
    };
  }
  return {
    systemPrompt:
      'あなたは AWS 認定試験の問題を厳しく査読するレビュアーです。次の 5 軸を 1（悪い）〜5（優れている）で採点してください:\n' +
      '- accuracy: 参照資料・AWS 公式の事実と矛盾せず、正解キーが実際に正しい。\n' +
      '- uniqueness: 正解が 1 つに決まり、他の選択肢が正解だと主張できない。\n' +
      '- distractors: 誤答が正解にどれだけ近いか。5 = どの誤答も、準備した受験者が選びうる「惜しい案」（実際に構成でき、正解と大部分が共通で、問題文の要件・制約をちょうど 1 つ満たさない）。3 = もっともらしいが、1 つはひと目で除外できる。1〜2 = 2 つ以上が明らかな誤り・無関係・非現実的。\n' +
      '- fit: 指定された項目・設問タイプ・試験レベルに合い、【レベル】に示した本番試験の形式になっている。\n' +
      '- cues: 手がかり漏れがない（正解だけが長い／具体的、「常に」「絶対」などの極端語、文法の不一致がない）。\n' +
      'JSON のみを返してください: {"accuracy":n,"uniqueness":n,"distractors":n,"fit":n,"cues":n,"verdict":"pass|fix|reject","issues":["<具体的な問題点>"],"fix":"<直し方を 1〜2 文で>"}\n' +
      '"reject" は正解キーが誤っている、または修復不能な場合のみ。修復できる問題は "fix"。',
    userPrompt: `${JUDGE_MARKER}\n${design ? `【出題設計】\n${design}\n\n` : ''}${material ? `【参照資料】\n${material}\n\n` : ''}${level ? `【レベル】${level} — ${buildStyleBrief(level, false)}\n\n` : ''}【問題】\n${body}\n${solverLine ? `\n${solverLine}` : ''}`,
  };
}

/**
 * Editor prompt: repair the item according to the judge's issues, keeping the
 * JSON contract and the key position.
 * @param {{ question: object, issues: string[], fix?: string, material?: string }} opts
 * @returns {{ systemPrompt: string, userPrompt: string }}
 */
export function buildEditorPrompt({ question, issues = [], fix = '', material = '' }) {
  const key = 'ABCD'[question.correctIndex] || 'A';
  const payload = JSON.stringify({ question: question.question, choices: (question.choices || []).map((c, i) => `${'ABCD'[i]}. ${stripLabel(c)}`), correct: key, explanation: question.explanation || '' });
  const issueLines = issues.map((x) => `- ${x}`).join('\n');
  if (isEn()) {
    return {
      systemPrompt: 'You repair AWS certification exam items. Return ONLY one JSON object with the same contract: {"question","choices":["A. …","B. …","C. …","D. …"],"correct":"A|B|C|D","explanation"}. Keep the correct answer at the same letter unless an issue says the key is wrong. Do not change what the item tests. When you rewrite a wrong choice, make it a near miss: something that can really be built, shares most of the correct choice and fails exactly one requirement or constraint stated in the question. Keep all four choices in the same form and of similar length.' + outputLanguageDirective(),
      userPrompt: `${EDITOR_MARKER}\n${material ? `[Reference material]\n${material}\n\n` : ''}[Issues]\n${issueLines}${fix ? `\n[Suggested fix] ${fix}` : ''}\n\n[Item]\n${payload}`,
    };
  }
  return {
    systemPrompt: 'あなたは AWS 認定試験の問題を修正する編集者です。同じ契約の JSON オブジェクトのみを返してください: {"question","choices":["A. …","B. …","C. …","D. …"],"correct":"A|B|C|D","explanation"}。正解キーが誤りだという指摘がない限り、正解は同じ記号に置いたままにしてください。問う内容は変えないこと。誤答を書き直すときは「惜しい案」にしてください（実際に構成でき、正解と大部分が共通で、問題文の要件・制約をちょうど 1 つ満たさない）。4 つの選択肢は同じ文型・同程度の長さにそろえること。',
    userPrompt: `${EDITOR_MARKER}\n${material ? `【参照資料】\n${material}\n\n` : ''}【指摘】\n${issueLines}${fix ? `\n【修正案】${fix}` : ''}\n\n【問題】\n${payload}`,
  };
}

function extractJson(text) {
  const raw = String(text ?? '').trim();
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try { return JSON.parse(raw.slice(first, last + 1)); } catch { return null; }
}

/** @returns {{ letter: string|null, confidence: number|null }} */
export function parseSolverResponse(text) {
  const obj = extractJson(text);
  const raw = String(obj?.answer ?? '').trim().toUpperCase();
  const m = raw.match(/[ABCD]/);
  return { letter: m ? m[0] : null, confidence: Number.isFinite(Number(obj?.confidence)) ? Number(obj.confidence) : null };
}

/**
 * @returns {{ scores: Record<string, number>, total: number, verdict: 'pass'|'fix'|'reject'|null, issues: string[], fix: string } | null}
 */
export function parseJudgeResponse(text) {
  const obj = extractJson(text);
  if (!obj) return null;
  const scores = {};
  for (const axis of RUBRIC_AXES) {
    const n = Number(obj[axis]);
    if (!Number.isFinite(n)) return null;
    scores[axis] = Math.min(5, Math.max(1, Math.round(n)));
  }
  const verdictRaw = String(obj.verdict || '').toLowerCase();
  const verdict = ['pass', 'fix', 'reject'].includes(verdictRaw) ? verdictRaw : null;
  return {
    scores,
    total: RUBRIC_AXES.reduce((s, a) => s + scores[a], 0),
    verdict,
    issues: Array.isArray(obj.issues) ? obj.issues.map((x) => String(x)).filter(Boolean).slice(0, 6) : [],
    fix: String(obj.fix || '').trim(),
  };
}

/**
 * Combine the layers into one outcome.
 * @param {{ flags: string[], judge: object|null, solverLetter?: string|null, correctLetter: string, level?: string }} opts
 *   `level`: the exam level, for the wording of form issues (STYLE_FIX_FLAGS)
 * @returns {{ outcome: 'pass'|'fix'|'reject'|'unjudged', issues: string[], flags: string[], score: number|null, solverAgrees: boolean|null }}
 */
export function decideVerdict({ flags = [], judge = null, solverLetter = null, correctLetter, level = '' }) {
  const issues = [];
  const allFlags = flags.slice();
  const solverAgrees = solverLetter ? solverLetter === correctLetter : null;
  if (solverAgrees === false) allFlags.push('solver-disagrees');

  const hard = allFlags.filter((f) => HARD_FLAGS.has(f));
  if (hard.length) {
    issues.push(...hard.map((f) => (f === 'explanation-key-mismatch'
      ? (isEn()
        ? 'The explanation argues for a different choice than the key. Check both against the reference material and make the key and the explanation agree.'
        : '解説が、正解キーとは別の選択肢を正解として説明しています。参照資料に照らして確認し、正解キーと解説を一致させてください。')
      : `structural: ${f}`)));
  }

  if (!judge) {
    // No judge available: structural problems still need a fix; otherwise pass through.
    return { outcome: hard.length ? 'fix' : 'unjudged', issues, flags: allFlags, score: null, solverAgrees };
  }
  issues.push(...judge.issues);
  if (judge.verdict === 'reject' || judge.scores.accuracy <= 2) {
    return { outcome: 'reject', issues: issues.length ? issues : ['judge: reject'], flags: allFlags, score: judge.total, solverAgrees };
  }
  const lowAxis = RUBRIC_AXES.some((a) => judge.scores[a] < PASS_MIN_AXIS);
  const ambiguous = solverAgrees === false && judge.scores.uniqueness <= 3;
  if (ambiguous) issues.push(isEn() ? 'An independent solver chose a different answer; make the key unambiguous.' : '独立した解答者が別の選択肢を選びました。正解が一意になるようにしてください。');
  if (allFlags.includes('longest-is-correct')) issues.push(isEn() ? 'The key is clearly the longest choice; balance choice lengths.' : '正解だけが明らかに長い選択肢です。長さを揃えてください。');
  // The item is sound but does not have the form of the exam: one Editor pass.
  // (Without a judge — the review is switched off — the flags are only recorded.)
  const offForm = allFlags.filter((f) => STYLE_FIX_FLAGS.has(f));
  for (const f of offForm) {
    const text = styleIssueText(f, { level: level || undefined, en: isEn() });
    if (text) issues.push(text);
  }
  const needsFix = hard.length > 0 || judge.verdict === 'fix' || lowAxis || judge.total < PASS_MIN_TOTAL || ambiguous || allFlags.includes('longest-is-correct') || offForm.length > 0;
  return { outcome: needsFix ? 'fix' : 'pass', issues, flags: allFlags, score: judge.total, solverAgrees };
}

/**
 * Aggregate per-question judge results for metrics.
 * @param {Array<{ judge?: { outcome: string, score?: number|null } }>} questions
 * @returns {{ judged: number, passed: number, fixed: number, unjudged: number, avgScore: number|null }}
 */
export function summarizeJudging(questions) {
  let judged = 0; let passed = 0; let fixed = 0; let unjudged = 0; let scoreSum = 0; let scored = 0;
  for (const q of questions || []) {
    const j = q?.judge;
    if (!j) { unjudged++; continue; }
    if (j.outcome === 'unjudged') { unjudged++; continue; }
    judged++;
    if (j.outcome === 'pass') passed++;
    if (j.fixed) fixed++;
    if (Number.isFinite(j.score)) { scoreSum += j.score; scored++; }
  }
  return { judged, passed, fixed, unjudged, avgScore: scored ? Math.round((scoreSum / scored) * 10) / 10 : null };
}

/** The correct choice text, for logs and diversity reports. */
export { correctChoiceText };
