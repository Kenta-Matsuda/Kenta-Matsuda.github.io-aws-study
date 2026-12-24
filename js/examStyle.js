/**
 * What an item of the real exam looks like, and how far a generated one is
 * from it (issue #225 follow-up: "similarity to the real exam").
 *
 * A generated question can be correct and still not feel like the exam: a
 * two-line stem for a Professional exam, "あなたは…" addressed to the reader, a
 * stem that asks for the WRONG statement, one-word choices next to full
 * sentences, wrong choices that can be dropped at a glance. This module holds,
 * in one place:
 *
 *   EXAM_STYLE        the typical length of a stem and of a choice per exam level
 *   buildExamStyleGuide  the writer instructions: stem form, closing question,
 *                     choice form, and how to build wrong choices that are as
 *                     close to the key as the exam's are
 *   checkExamStyle    code-only checks of a written item against those rules
 *   styleIssueText    what to tell the Editor for each flag
 *   buildStyleBrief   one line for the Judge, so "fit" is scored against the form
 *   summarizeStyle    numbers for scripts/eval-exam-pipeline.mjs
 *
 * The lengths are a working estimate of the published sample questions and of
 * the exam's Japanese edition, not a measurement of the live item pool — they
 * are meant to be tuned with the eval script's style report.
 *
 * Pure module: no DOM / network / storage.
 */

/**
 * Typical range per exam level, [low, high]. `ja` counts characters (a
 * Japanese stem), `en` counts words. `form` is what a choice is:
 *   short       a service / feature name or one short sentence
 *   solution    a self-contained action in one or two sentences
 *   multi-step  several services and settings combined, two or three sentences
 */
export const EXAM_STYLE = Object.freeze({
  Foundational: Object.freeze({ stem: { ja: [40, 180], en: [15, 65] }, choice: { ja: [4, 55], en: [1, 20] }, sentences: [1, 3], choiceSentences: [1, 1], form: 'short' }),
  Business: Object.freeze({ stem: { ja: [70, 240], en: [28, 90] }, choice: { ja: [12, 80], en: [5, 30] }, sentences: [2, 4], choiceSentences: [1, 2], form: 'short' }),
  Associate: Object.freeze({ stem: { ja: [140, 340], en: [55, 125] }, choice: { ja: [30, 130], en: [12, 45] }, sentences: [3, 5], choiceSentences: [1, 2], form: 'solution' }),
  Specialty: Object.freeze({ stem: { ja: [180, 460], en: [70, 170] }, choice: { ja: [40, 170], en: [15, 60] }, sentences: [4, 7], choiceSentences: [1, 3], form: 'solution' }),
  Professional: Object.freeze({ stem: { ja: [280, 640], en: [110, 240] }, choice: { ja: [80, 260], en: [30, 95] }, sentences: [5, 9], choiceSentences: [2, 3], form: 'multi-step' }),
});

export const DEFAULT_STYLE_LEVEL = 'Associate';

/** A stem this far below the low end of the range is not a stem of that exam. */
export const STEM_TOO_SHORT_RATIO = 0.6;
/** Advisory only: a stem this far above the high end. */
export const STEM_TOO_LONG_RATIO = 1.5;
/** Multi-step choices averaging under this share of the low end are one-liners. */
export const CHOICES_TOO_SHORT_RATIO = 0.5;
/** Advisory only: the longest choice is this many times the shortest. */
export const CHOICES_UNBALANCED_RATIO = 2.5;

/**
 * Flags that send an item to the Editor once (when a judge runs at all): each
 * is a form the exam does not use and that can be repaired without touching
 * what the item tests.
 */
export const STYLE_FIX_FLAGS = new Set(['stem-too-short', 'no-closing-question', 'negative-stem', 'second-person-stem', 'choices-too-short']);
/** Recorded for the metrics; not worth an Editor call on their own. */
export const STYLE_ADVISORY_FLAGS = new Set(['stem-too-long', 'choices-unbalanced', 'choice-form-mixed']);

/** Question types whose stem is legitimately short at every level (a definition is not a scenario). */
const SHORT_STEM_TYPES = new Set(['define']);
/** Question types whose choices are legitimately names or metrics rather than solutions. */
const SHORT_CHOICE_TYPES = new Set(['define', 'metric', 'identify-risk', 'diagnose']);

export function styleFor(level) {
  return EXAM_STYLE[level] || EXAM_STYLE[DEFAULT_STYLE_LEVEL];
}

// Kana, CJK ideographs and half-width kana: enough to tell a Japanese text from
// one written with spaces between words.
const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/g;

/**
 * How long a text is, in the unit its script is counted in: characters
 * (without whitespace) for Japanese, words otherwise. Decided from the text
 * itself rather than the UI locale, so a set generated in one language and
 * judged after a locale switch (the Batch chain can resume days later) is
 * still measured correctly.
 * @param {string} text
 * @param {'ja'|'en'} [unit] force the unit (a choice is measured in its stem's unit)
 * @returns {{ unit: 'ja'|'en', length: number }}
 */
export function measureText(text, unit) {
  const s = String(text ?? '').trim();
  const dense = s.replace(/\s+/g, '');
  const u = unit || (((s.match(CJK_RE) || []).length >= 0.15 * Math.max(dense.length, 1)) && dense.length ? 'ja' : 'en');
  if (u === 'ja') return { unit: 'ja', length: dense.length };
  return { unit: 'en', length: s ? s.split(/\s+/).length : 0 };
}

function stripChoiceLabel(s) {
  return String(s ?? '').replace(/^\s*[a-f][.)、．]\s*/i, '').trim();
}

// "(Choose two.)" / "（2 つ選択してください。）" after the question is part of the form, not a sentence.
const CHOOSE_NOTE_RE = /\s*[（(]\s*(?:choose|select)\s+[a-z0-9]+\.?\s*[）)]\s*$|\s*[（(]\s*[0-9０-９一二三]\s*つ\s*(?:選択|選ん|選び)[^）)]*[）)]\s*$/i;

/**
 * The stem split into sentences. No lookbehind (older Safari cannot parse it):
 * sentence ends are marked first, then the text is split on the mark. A full
 * stop only ends an English sentence when a capital or an opening quote
 * follows, so "99.99%" and "e.g. x" stay whole.
 * @param {string} stem
 * @returns {string[]}
 */
export function splitSentences(stem) {
  const MARK = '\u0001';
  return String(stem ?? '')
    .replace(CHOOSE_NOTE_RE, '')
    .replace(/([。．？！?!])[\s」』）)"”]*/g, `$1${MARK}`)
    .replace(/\.\s+(?=[A-Z("“「])/g, `.${MARK}`)
    .replace(/\n+/g, MARK)
    .split(MARK)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** The last sentence of the stem: where the exam puts the question. */
export function closingSentence(stem) {
  const parts = splitSentences(stem);
  return parts.length ? parts[parts.length - 1] : '';
}

const JA_QUESTION_END_RE = /(?:か|[？?])[。．？?]*$/;
const EN_QUESTION_END_RE = /\?$/;

// A closing sentence that asks for the statement that is NOT true. Only the
// closing sentence is tested: "must NOT be reachable from the internet" in the
// scenario is an ordinary requirement.
const JA_NEGATIVE_RE = /誤っている|誤りである|誤った(?:もの|説明|記述|組み合わせ)|正しくない|適切でない|適切ではない|不適切な(?:もの|説明|記述|選択肢)|当てはまらない|あてはまらない|該当しない|含まれない|ではないもの|でないもの|満たさないもの|できないもの/;
const EN_NEGATIVE_RE = /\b(?:NOT|EXCEPT)\b|\b(?:is|are) not (?:an?|true|correct|one)\b|\b(?:incorrect|untrue|not true|not correct)\b/;

const JA_SECOND_PERSON_RE = /あなた(?:は|が|の|に|を|も)/;
const EN_SECOND_PERSON_RE = /\bYou (?:are|work|have|manage|need|must|want|were|will)\b|\byour (?:company|organization|organisation|team|application|manager)\b/i;

/**
 * Code-only comparison of one item with the form of the exam.
 * @param {{ question: string, choices: string[] }} q
 * @param {{ level?: string, typeId?: string }} [opts]
 * @returns {{ flags: string[], unit: 'ja'|'en', stemLength: number, choiceLengths: number[], closingIsQuestion: boolean }}
 */
export function checkExamStyle(q, { level = DEFAULT_STYLE_LEVEL, typeId = '' } = {}) {
  const style = styleFor(level);
  const stem = String(q?.question ?? '').trim();
  const { unit, length: stemLength } = measureText(stem);
  const choices = (Array.isArray(q?.choices) ? q.choices : []).map(stripChoiceLabel);
  const choiceLengths = choices.map((c) => measureText(c, unit).length);
  const flags = [];
  if (!stem) return { flags, unit, stemLength, choiceLengths, closingIsQuestion: false };

  // A definition is asked in a line or two at every level.
  const stemRange = (SHORT_STEM_TYPES.has(typeId) ? EXAM_STYLE.Foundational : style).stem[unit];
  if (stemLength < STEM_TOO_SHORT_RATIO * stemRange[0]) flags.push('stem-too-short');
  else if (stemLength > STEM_TOO_LONG_RATIO * style.stem[unit][1]) flags.push('stem-too-long');

  const closing = closingSentence(stem);
  const closingIsQuestion = (unit === 'ja' ? JA_QUESTION_END_RE : EN_QUESTION_END_RE).test(closing);
  if (!closingIsQuestion) flags.push('no-closing-question');
  if ((unit === 'ja' ? JA_NEGATIVE_RE : EN_NEGATIVE_RE).test(closing)) flags.push('negative-stem');
  if ((unit === 'ja' ? JA_SECOND_PERSON_RE : EN_SECOND_PERSON_RE).test(stem)) flags.push('second-person-stem');

  if (choiceLengths.length >= 2) {
    const avg = choiceLengths.reduce((s, n) => s + n, 0) / choiceLengths.length;
    const longest = Math.max(...choiceLengths);
    const shortest = Math.min(...choiceLengths);
    if (style.form === 'multi-step' && !SHORT_CHOICE_TYPES.has(typeId) && avg < CHOICES_TOO_SHORT_RATIO * style.choice[unit][0]) flags.push('choices-too-short');
    // Only where a choice is a sentence: "Amazon S3" next to "AWS Elastic Beanstalk" is not a cue.
    const sentenceSized = unit === 'ja' ? 40 : 14;
    if (longest >= sentenceSized && longest >= CHOICES_UNBALANCED_RATIO * Math.max(shortest, 1)) flags.push('choices-unbalanced');
    const stops = choices.filter((c) => /[。．.]$/.test(c)).length;
    if (stops > 0 && stops < choices.length) flags.push('choice-form-mixed');
  }
  return { flags, unit, stemLength, choiceLengths, closingIsQuestion };
}

/**
 * What the Editor is told for a style flag (null for flags that carry no
 * instruction). The key and what the item tests stay as they are.
 * @param {string} flag
 * @param {{ level?: string, en?: boolean }} [opts]
 * @returns {string|null}
 */
export function styleIssueText(flag, { level = DEFAULT_STYLE_LEVEL, en = false } = {}) {
  const style = styleFor(level);
  const [stemLo, stemHi] = style.stem[en ? 'en' : 'ja'];
  const [choiceLo, choiceHi] = style.choice[en ? 'en' : 'ja'];
  if (en) {
    switch (flag) {
      case 'stem-too-short':
        return `The question is far shorter than a ${level} exam question. Rewrite it as a scenario of about ${stemLo}-${stemHi} words: the current environment, what has changed or gone wrong, and the requirements and constraints with concrete figures. Do not change the key or what is tested.`;
      case 'no-closing-question':
        return 'The question text does not end with a question. End it with one question sentence, as the exam does (for example "Which solution will meet these requirements?").';
      case 'negative-stem':
        return 'The question asks for the statement that is NOT true. The exam does not ask negative questions: rewrite it so that it asks for the one choice that meets the requirements, and rewrite the choices and the explanation to match.';
      case 'second-person-stem':
        return 'The question addresses the reader ("you"). Write it in the third person, as the exam does ("A company ...", "A solutions architect needs to ...").';
      case 'choices-too-short':
        return `The choices are one-liners. In a ${level} exam each choice is a complete course of action of about ${choiceLo}-${choiceHi} words that combines several services and settings. Rewrite all four in that form, with the same structure and a similar length.`;
      default:
        return null;
    }
  }
  switch (flag) {
    case 'stem-too-short':
      return `問題文が ${level} レベルの本番試験に比べて短すぎます。現在の環境、起きた変化や課題、満たすべき要件・制約（具体的な数値つき）を書いた ${stemLo}〜${stemHi} 文字程度のシナリオに書き直してください。正解と、問う内容は変えないこと。`;
    case 'no-closing-question':
      return '問題文が設問文で終わっていません。本番試験と同じく、最後の 1 文を設問文にしてください（例:「これらの要件を満たすソリューションはどれですか。」）。';
    case 'negative-stem':
      return '「正しくないもの」「誤っているもの」を選ばせる否定形の設問になっています。本番試験は否定形で問いません。要件を満たす選択肢を 1 つ選ぶ設問に書き直し、選択肢と解説もそれに合わせてください。';
    case 'second-person-stem':
      return '問題文が読み手に「あなた」と呼びかけています。本番試験と同じ三人称（「ある企業は…」「ソリューションアーキテクトは…」）で書き直してください。';
    case 'choices-too-short':
      return `選択肢が短すぎます。${level} レベルの本番試験では、各選択肢が複数のサービス・設定を組み合わせた一連の対応（${choiceLo}〜${choiceHi} 文字程度）になっています。4 つとも同じ文型・同程度の長さで書き直してください。`;
    default:
      return null;
  }
}

/**
 * One line that tells the Judge what the form of this exam level is, so the
 * "fit" axis is scored against it.
 * @param {string} level
 * @param {boolean} [en]
 * @returns {string}
 */
export function buildStyleBrief(level, en = false) {
  const style = styleFor(level);
  if (en) {
    const choice = style.form === 'short'
      ? `choices are service / feature names or one short sentence (up to about ${style.choice.en[1]} words)`
      : `each choice is a complete course of action of about ${style.choice.en[0]}-${style.choice.en[1]} words`;
    return `Form of the real exam at this level: a third-person scenario ("A company ...") of about ${style.stem.en[0]}-${style.stem.en[1]} words that ends with one question sentence and is never asked in the negative; ${choice}, all four in the same form.`;
  }
  const choice = style.form === 'short'
    ? `選択肢はサービス名・機能名か 1 文の短い説明（${style.choice.ja[1]} 文字程度まで）`
    : `各選択肢は ${style.choice.ja[0]}〜${style.choice.ja[1]} 文字程度の、それだけで実行できる対応`;
  return `このレベルの本番試験の形式: 三人称（「ある企業は…」）で書いた ${style.stem.ja[0]}〜${style.stem.ja[1]} 文字程度のシナリオで、最後の 1 文が設問文、否定形では問わない。${choice}で、4 つとも同じ文型。`;
}

function choiceFormRule(style, en) {
  if (en) {
    if (style.form === 'short') {
      return `- Choices: all four are service or feature names, or all four are one short sentence (up to about ${style.choice.en[1]} words). Never mix names and sentences.`;
    }
    if (style.form === 'multi-step') {
      return `- Choices: each is a complete course of action that combines several services and settings, in ${style.choiceSentences[0]}-${style.choiceSentences[1]} sentences (about ${style.choice.en[0]}-${style.choice.en[1]} words), starting with a verb ("Create ...", "Configure ...", "Use ..."). All four have the same structure and a similar length.`;
    }
    return `- Choices: each is a self-contained action in ${style.choiceSentences[0]}-${style.choiceSentences[1]} sentences (about ${style.choice.en[0]}-${style.choice.en[1]} words), starting with a verb ("Create ...", "Configure ...", "Use ..."). All four have the same structure and a similar length. Only when the question asks for a service or feature itself are all four choices names.`;
  }
  if (style.form === 'short') {
    return `- 選択肢: 4 つともサービス名・機能名にするか、4 つとも 1 文の短い説明（${style.choice.ja[1]} 文字程度まで）にする。名前と文を混ぜない。`;
  }
  if (style.form === 'multi-step') {
    return `- 選択肢: それぞれを、複数のサービス・設定を組み合わせた一連の対応として ${style.choiceSentences[0]}〜${style.choiceSentences[1]} 文（${style.choice.ja[0]}〜${style.choice.ja[1]} 文字程度）で書き、文末は「〜する。」にそろえる。4 つとも同じ文型・同程度の長さにする。`;
  }
  return `- 選択肢: それぞれを、それだけで実行できる具体的な対応として ${style.choiceSentences[0]}〜${style.choiceSentences[1]} 文（${style.choice.ja[0]}〜${style.choice.ja[1]} 文字程度）で書き、文末は「〜する。」にそろえる。4 つとも同じ文型・同程度の長さにする。サービスや機能そのものを問う設問のときだけ、4 つとも名前にそろえる。`;
}

/**
 * Writer instructions that make an item read like one of the real exam: the
 * form of the stem and of the choices for this level, and how wrong choices
 * are built so that they are as close to the key as the exam's.
 * @param {string} level
 * @param {boolean} [en]
 * @returns {string}
 */
export function buildExamStyleGuide(level, en = false) {
  const style = styleFor(level);
  if (en) {
    return (
      '[Form of the real exam — follow it exactly]\n' +
      `- Stem: ${style.sentences[0]}-${style.sentences[1]} sentences, about ${style.stem.en[0]}-${style.stem.en[1]} words. Write in the third person and start from the organization ("A company ...", "A company's solutions architect ..."); afterwards "the company". Do not invent company or product names, and never address the reader as "you".\n` +
      '- Order: the current environment or workload → what changed or what the problem is → the requirements and constraints → the question. State requirements as concrete conditions (data volume, request rate, RPO/RTO, retention period, Regions, what already exists).\n' +
      '- The LAST sentence is always the question, in a form the exam uses: "Which solution will meet these requirements?", "Which solution will meet these requirements with the LEAST operational overhead?", "Which solution will meet these requirements MOST cost-effectively?", "What should the solutions architect do FIRST?". Write the deciding word in capitals (MOST, LEAST, BEST, FIRST).\n' +
      '- Never ask in the negative ("Which is NOT ...", "... EXCEPT").\n' +
      '- Use official service names ("Amazon S3", "AWS Lambda", "Amazon EC2 Auto Scaling").\n' +
      `${choiceFormRule(style, true)}\n\n` +
      '[Wrong choices — as close to the key as in the real exam]\n' +
      '- All four choices are things that can actually be built with existing AWS services and features. No choice that can be discarded at a glance (an unrelated service, an obviously excessive or unrealistic design).\n' +
      '- A wrong choice shares most of the correct one and differs in ONE decisive point. Use the patterns that fit the material:\n' +
      '  - the same service with a different setting, feature or option;\n' +
      '  - it meets the functional requirement but loses on the deciding criterion of the question (operational overhead, cost, availability, recovery time, performance);\n' +
      '  - a sibling service or feature that is commonly confused with the right one and misses one requirement;\n' +
      '  - it solves a different problem than the one asked.\n' +
      '- At least two wrong choices must look correct to a reader who overlooks one condition of the stem. State that condition once, without emphasis.\n' +
      '- Four choices built from two decision points with two options each (2 x 2) are welcome.\n' +
      '- No wording that only the correct choice has (the stem\'s own phrases, "best practice" vocabulary): wrong choices use the stem\'s keywords too.'
    );
  }
  return (
    '【本番試験の形式（厳守）】\n' +
    `- 問題文: ${style.sentences[0]}〜${style.sentences[1]} 文、${style.stem.ja[0]}〜${style.stem.ja[1]} 文字程度。三人称で、組織を主語に書き始める（「ある企業は、…」「ある企業のソリューションアーキテクトは、…」）。2 回目以降は「同社」「この企業」。企業名・製品名などの固有名を作らず、読み手に「あなた」と呼びかけない。\n` +
    '- 順序: 現在の環境・ワークロード → 起きた変化や課題 → 満たすべき要件・制約 → 設問文。要件・制約は具体的な条件で書く（データ量、リクエスト数、RPO/RTO、保存期間、リージョン、既存の構成など）。\n' +
    '- 最後の 1 文は必ず設問文にし、本番で使われる形にする:「これらの要件を満たすソリューションはどれですか。」「運用上のオーバーヘッドを最小限に抑えてこれらの要件を満たすには、どうすればよいですか。」「これらの要件を最もコスト効率よく満たすソリューションはどれですか。」「ソリューションアーキテクトは、最初に何をすべきですか。」\n' +
    '- 「正しくないものはどれか」「誤っているものを選べ」のような否定形で問わない。\n' +
    '- AWS のサービス名は正式名称で書く（Amazon S3、AWS Lambda、Amazon EC2 Auto Scaling など）。数値と単位の間は半角スペースを入れる（500 GB、15 分）。\n' +
    `${choiceFormRule(style, false)}\n\n` +
    '【誤答の作り方（本番と同じ紛らわしさにする）】\n' +
    '- 4 つの選択肢はすべて、実在する AWS のサービス・機能で実際に構成できる案にする。ひと目で除外できる選択肢（無関係なサービス、明らかに過剰・非現実的な案）を作らない。\n' +
    '- 誤答は、正解と大部分が共通で、決定的な 1 点だけが異なる「惜しい案」にする。素材に合う型を使い分ける:\n' +
    '  ・同じサービスで、設定・機能・オプションだけが異なる\n' +
    '  ・機能要件は満たすが、設問の決め手（運用負荷・コスト・可用性・復旧時間・性能）で正解に劣る\n' +
    '  ・役割が似ていて混同されやすい別のサービス・機能で、要件の 1 つを満たせない\n' +
    '  ・別の課題には有効だが、今回問われている要件には効かない\n' +
    '- 誤答のうち 2 つ以上は、問題文の条件を 1 つ読み落とすと正解に見えるようにする。その条件は問題文に 1 回だけ、強調せずに書く。\n' +
    '- 2 つの判断点 × 2 通りを組み合わせた 4 択（例: 配置先 2 通り × 設定 2 通り）にしてもよい。\n' +
    '- 正解にだけ現れる言い回し（問題文と同じ表現、ベストプラクティスを思わせる語）を作らない。誤答にも問題文のキーワードを使う。'
  );
}

/**
 * Numbers that say how close a set of questions is to the form of the exam.
 * @param {Array<{ question: string, choices: string[] }>} questions
 * @param {{ level?: string }} [opts]
 * @returns {{ count: number, unit: 'ja'|'en', stemRange: number[], choiceRange: number[], stemAvg: number, stemInRange: number, choiceAvg: number, choiceInRange: number, closingQuestion: number, flags: Record<string, number> } | null}
 *   shares are 0..1; null for an empty set
 */
export function summarizeStyle(questions, { level = DEFAULT_STYLE_LEVEL } = {}) {
  const list = (questions || []).filter((q) => q && String(q.question || '').trim());
  if (!list.length) return null;
  const style = styleFor(level);
  const flags = {};
  let stemSum = 0; let stemIn = 0; let choiceSum = 0; let choiceCount = 0; let choiceIn = 0; let closing = 0; let ja = 0;
  const checks = list.map((q) => checkExamStyle(q, { level }));
  checks.forEach((c) => { if (c.unit === 'ja') ja += 1; });
  // One unit for the report: the language most of the set is written in.
  const unit = ja * 2 >= list.length ? 'ja' : 'en';
  const [stemLo, stemHi] = style.stem[unit];
  const [choiceLo, choiceHi] = style.choice[unit];
  checks.forEach((c) => {
    c.flags.forEach((f) => { flags[f] = (flags[f] || 0) + 1; });
    stemSum += c.stemLength;
    if (c.stemLength >= stemLo && c.stemLength <= stemHi) stemIn += 1;
    if (c.closingIsQuestion) closing += 1;
    c.choiceLengths.forEach((n) => {
      choiceSum += n;
      choiceCount += 1;
      if (n >= choiceLo && n <= choiceHi) choiceIn += 1;
    });
  });
  const share = (n, d) => (d ? Math.round((n / d) * 100) / 100 : 0);
  return {
    count: list.length,
    unit,
    stemRange: [stemLo, stemHi],
    choiceRange: [choiceLo, choiceHi],
    stemAvg: Math.round(stemSum / list.length),
    stemInRange: share(stemIn, list.length),
    choiceAvg: choiceCount ? Math.round(choiceSum / choiceCount) : 0,
    choiceInRange: share(choiceIn, choiceCount),
    closingQuestion: share(closing, list.length),
    flags,
  };
}
