/**
 * dailyQuestion.js — 「今日の 1 問」の出題（API キー不要・決定的）。
 *
 * その日（ローカル暦日）と、選択中の試験のレベルだけから、同じ 1 問を決定的に選ぶ。
 * 問題は既存の静的バンク `js/data/offline-exam-bank.js`（各問に AWS 公式ドキュメントの
 * 出典 URL 付き）から取り、AI プロバイダーや API キーは一切使わない。
 *
 * - 出題順: プールを「周期」ごとに決定的に並べ替え、1 日 1 問ずつ進める。プールを一巡する
 *   まで同じ問題は出ない（周期の変わり目で同じ問題が連続しないようにもしている）。
 * - 選択肢の並び: バンクは正解が A に偏っている（Associate は 65 問中 62 問が A）。そのまま
 *   出すと「とりあえず A」で当たってしまうので、日付と問題からの決定的なシャッフルで
 *   並べ替え、A〜D を振り直す。解説は選択肢の記号を参照していないため並べ替えて問題ない。
 * - デイリーチャレンジ（`js/data/daily-challenge.js` の 5 問）とは別のプールを使うので、
 *   同じ日に同じ問題が重なることはない。
 *
 * DOM / localStorage / 現在時刻には触れないピュアなモジュール（Node からそのまま import できる）。
 */

import {
  FOUNDATIONAL_QUESTIONS,
  ASSOCIATE_QUESTIONS,
  PROFESSIONAL_QUESTIONS,
  SPECIALTY_QUESTIONS,
  BUSINESS_QUESTIONS,
} from './data/offline-exam-bank.js';
import { dayToNumber, seededShuffle } from './dailyRitual.js';

/** 出題に使えるレベル（`js/quiz.js` の getExamLevel が返す値と同じ）。 */
export const QUESTION_LEVELS = Object.freeze(['Foundational', 'Associate', 'Professional', 'Specialty', 'Business']);

/** レベルが決まらないとき（初めての方向けガイド表示中など）に使うレベル。 */
export const DEFAULT_QUESTION_LEVEL = 'Foundational';

const SOURCE_POOLS = {
  Foundational: FOUNDATIONAL_QUESTIONS,
  Associate: ASSOCIATE_QUESTIONS,
  Professional: PROFESSIONAL_QUESTIONS,
  Specialty: SPECIALTY_QUESTIONS,
  Business: BUSINESS_QUESTIONS,
};

/**
 * レベルごとに使うバンク。Professional / Specialty / Business は専用の問題がまだ数問しか
 * ないため、近いレベルのバンクと合わせて一巡を長くする（毎週同じ問題が出るのを避ける）。
 */
const LEVEL_SOURCES = {
  Foundational: ['Foundational'],
  Associate: ['Associate'],
  Professional: ['Professional', 'Associate'],
  Specialty: ['Specialty', 'Associate'],
  Business: ['Business', 'Foundational'],
};

const CHOICE_PREFIX_RE = /^\s*[A-Da-d][.．:：)）]\s*/;

/**
 * @param {string} level
 * @returns {string} QUESTION_LEVELS のいずれか
 */
export function normalizeQuestionLevel(level) {
  return QUESTION_LEVELS.includes(level) ? level : DEFAULT_QUESTION_LEVEL;
}

/**
 * 表示言語を問題文の言語（ja / en）に丸める。日本語以外のロケールは英語で出題する
 * （サイトの他の箇所と同じフォールバック）。未指定は日本語。
 * @param {string} locale
 * @returns {'ja'|'en'}
 */
export function normalizeQuestionLocale(locale) {
  const value = String(locale || '').trim().toLowerCase();
  if (!value) return 'ja';
  return value === 'ja' || value.startsWith('ja-') || value.startsWith('ja_') ? 'ja' : 'en';
}

const poolCache = new Map();

/**
 * そのレベルで出題対象になる問題の一覧（安定した id 付き）。
 * @param {string} level
 * @returns {Array<{ id: string, sourceLevel: string, raw: object }>}
 */
export function getQuestionPool(level) {
  const key = normalizeQuestionLevel(level);
  if (poolCache.has(key)) return poolCache.get(key);
  const pool = [];
  for (const sourceLevel of LEVEL_SOURCES[key]) {
    const list = SOURCE_POOLS[sourceLevel] || [];
    list.forEach((raw, index) => {
      if (!raw || !Array.isArray(raw.choices) || raw.choices.length < 2) return;
      if (!Number.isInteger(raw.correctIndex) || raw.correctIndex < 0 || raw.correctIndex >= raw.choices.length) return;
      pool.push({ id: `${sourceLevel[0]}${index + 1}`, sourceLevel, raw });
    });
  }
  poolCache.set(key, pool);
  return pool;
}

function range(n) {
  return Array.from({ length: n }, (_, i) => i);
}

/**
 * 周期ごとの出題順（プール内インデックスの並び）。周期の先頭が、前の周期の最後と同じ問題に
 * ならないよう、同じだった場合だけ先頭 2 問を入れ替える。
 */
function cycleOrder(level, size, cycle) {
  const order = seededShuffle(range(size), `asn-qotd|${level}|${cycle}`);
  if (size >= 3 && cycle > 0) {
    const previous = seededShuffle(range(size), `asn-qotd|${level}|${cycle - 1}`);
    if (previous[size - 1] === order[0]) {
      const tmp = order[0];
      order[0] = order[1];
      order[1] = tmp;
    }
  }
  return order;
}

function stripChoicePrefix(text) {
  return String(text ?? '').replace(CHOICE_PREFIX_RE, '').trim();
}

/**
 * その日の 1 問を返す。同じ (day, level) なら何度呼んでも同じ問題・同じ選択肢の並びになる。
 * locale を変えても問題と並びは変わらず、言語だけが切り替わる。
 *
 * @param {{ day: string, level?: string, locale?: string }} input day は `YYYY-MM-DD`（ローカル暦日）
 * @returns {?{ id: string, day: string, level: string, sourceLevel: string, locale: 'ja'|'en', question: string, choices: string[], correctIndex: number, explanation: string, reference: string }}
 *   choices は記号（A. など）を除いた本文。correctIndex は並べ替え後の位置。
 */
export function getQuestionOfTheDay({ day, level, locale } = {}) {
  const dayNumber = dayToNumber(day);
  if (dayNumber == null) return null;
  const levelKey = normalizeQuestionLevel(level);
  const pool = getQuestionPool(levelKey);
  const size = pool.length;
  if (!size) return null;

  const cycle = Math.floor(dayNumber / size);
  const position = ((dayNumber % size) + size) % size;
  const entry = pool[cycleOrder(levelKey, size, cycle)[position]];
  const { raw } = entry;

  const lang = normalizeQuestionLocale(locale);
  const useEn = lang === 'en';
  const sourceChoices = useEn && Array.isArray(raw.choicesEn) && raw.choicesEn.length === raw.choices.length
    ? raw.choicesEn
    : raw.choices;

  // 並び順は言語に依存させない（ja / en で同じ位置に同じ選択肢が来る）。
  const order = seededShuffle(range(raw.choices.length), `asn-qotd-choices|${day}|${entry.id}`);
  const reference = typeof raw.reference === 'string' && /^https:\/\//.test(raw.reference) ? raw.reference : '';

  return {
    id: entry.id,
    day,
    level: levelKey,
    sourceLevel: entry.sourceLevel,
    locale: lang,
    question: String((useEn && raw.questionEn) || raw.question || ''),
    choices: order.map((i) => stripChoicePrefix(sourceChoices[i])),
    correctIndex: order.indexOf(raw.correctIndex),
    explanation: String((useEn && raw.explanationEn) || raw.explanation || ''),
    reference,
  };
}
