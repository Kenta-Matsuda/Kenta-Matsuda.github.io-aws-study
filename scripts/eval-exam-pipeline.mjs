#!/usr/bin/env node
/**
 * eval-exam-pipeline.mjs — 問題生成パイプラインの回帰評価（issue #225 設計書 §8.4）。
 *
 * 実際の Gemini API で 1 セット生成し、多様性（正解のクラスタ）・項目網羅率・
 * 査読通過率・再生成回数・呼び出し回数に加えて、**最初の 1 問までの時間・全体の
 * 所要時間・レート制限に当たった回数**を出力する。プロンプト・モデル・カード・
 * 並列数を変えたら必ず回し、数字で比較する。
 *
 * アプリ（js/ui.js の preGenerateQuestions）と同じ経路で呼び出す:
 * js/examGenerator.js（並列・逐次配信）→ js/aiScheduler.js（同時実行数と再試行）
 * → js/gemini.js の callGeminiOnce（1 回試行・JSON モード）。
 *
 * 使い方（API キーは環境変数で渡す。リポジトリには一切書かない）:
 *   GEMINI_API_KEY=... node scripts/eval-exam-pipeline.mjs --exam aib-c01 --count 20
 *   GEMINI_API_KEY=... node scripts/eval-exam-pipeline.mjs --exam saa-c03 --count 65 --mode mock --out /tmp/saa.json
 *   オプション:
 *     --no-judge          査読段を省略
 *     --locale en         出力言語
 *     --concurrency N     同時に作る問題数（既定 4。1 にすると従来の直列と同じ順序で動く）
 *   モデルは js/config.js の GEMINI_MODEL_CANDIDATES を順に試す（アプリと同じ）。
 *
 * 目標（設計書 §8.4）: 最大クラスタ ≤ 2、出題単位の網羅率 ≥ 90%、査読通過率 ≥ 85%。
 */
import { writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const examId = opt('exam', 'aib-c01');
const count = Number(opt('count', 20));
const mode = opt('mode', 'speed');
const locale = opt('locale', 'ja');
const outFile = opt('out', null);
const judgeEnabled = !args.includes('--no-judge');
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('GEMINI_API_KEY が未設定です。環境変数で渡してください。');
  process.exit(2);
}

// Browser globals the app modules touch (only inside functions).
const store = new Map([['gemini_api_key', apiKey], ['ai_provider', 'gemini'], ['asn_locale', locale]]);
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.document = { documentElement: { lang: '' }, querySelectorAll: () => [] };
Object.defineProperty(globalThis, 'navigator', { value: { language: locale }, configurable: true });

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (p) => import(pathToFileURL(path.join(root, p)).href);
const { initI18n, getLocalizedUrl } = await mod('js/i18n.js');
initI18n({ ja: {}, en: {} }, {});
const quiz = await mod('js/quiz.js');
const { generateExamQuestions, DEFAULT_SLOT_CONCURRENCY } = await mod('js/examGenerator.js');
const { createAiScheduler } = await mod('js/aiScheduler.js');
const { listUnits, indexUnitsByTask, coverageReport } = await mod('js/cards.js');
const gemini = await mod('js/gemini.js');

const concurrency = Math.max(1, Number(opt('concurrency', DEFAULT_SLOT_CONCURRENCY)) || DEFAULT_SLOT_CONCURRENCY);

const examMod = await mod(`js/data/${examId}.js`);
const exam = Object.values(examMod).find((v) => v && v.domains);
if (!exam) { console.error(`試験データが見つかりません: ${examId}`); process.exit(2); }
const level = quiz.getExamLevel(examId);
let unitsByTask = null;
let cardInfo = 'なし';
if (existsSync(path.join(root, 'js', 'data', 'cards', `${examId}.js`))) {
  const cardMod = await mod(`js/data/cards/${examId}.js`);
  const data = Object.values(cardMod).find((v) => v && (Array.isArray(v) || Array.isArray(v.cards)));
  const units = listUnits(data);
  unitsByTask = indexUnitsByTask(units);
  const taskIds = exam.domains.flatMap((d) => d.tasks.map((t) => String(t.id)));
  const rep = coverageReport(data, { questionCount: count, taskIds });
  cardInfo = `${units.length} units, tasks ${rep.tasksCovered}/${rep.tasksTotal}`;
}

const systemPrompt = mode === 'mock'
  ? quiz.buildMockQuizSystemPrompt(exam.code, exam.shortLabel, level)
  : mode === 'speed'
    ? quiz.buildSpeedQuizSystemPrompt(exam.code, exam.shortLabel)
    : quiz.buildQuizSystemPrompt(exam.code, exam.shortLabel, level);

// Same selection as pickQuizResources in js/ui.js: resources about the card
// unit when there are any, otherwise the rotating window over the task's list.
const resourcesFor = (slot, occurrence) => {
  if (!slot.task) return [];
  const en = locale === 'en';
  const matched = slot.unit ? quiz.selectResourcesForUnit(slot.task, slot.unit) : [];
  return (matched.length ? matched : quiz.selectTaskResources(slot.task, occurrence)).map((item) => ({
    title: en ? (item.titleEn || item.title) : (item.title || item.titleEn),
    url: getLocalizedUrl(item.url, item.urlEn),
    note: en ? (item.noteEn || item.note || '') : (item.note || item.noteEn || ''),
  }));
};

let tokensIn = 0;
const models = new Set();
const scheduler = createAiScheduler({
  concurrency,
  onEvent: (e) => { if (e.type === 'rate-limit') process.stdout.write(`[429: wait ${Math.round(e.delayMs / 1000)}s, concurrency ${e.limit}]`); },
});
const callModel = ({ systemPrompt: sp, userPrompt, kind, json, signal }) => scheduler.run(async ({ signal: s }) => {
  tokensIn += Math.round((sp.length + userPrompt.length) / 3); // rough: chars/3
  const res = await gemini.callGeminiOnce({ userPrompt, systemPrompt: sp, json, signal: s });
  models.add(res.model);
  process.stdout.write(kind[0]);
  return res.text;
}, { signal });

console.log(`exam=${exam.code} count=${count} mode=${mode} level=${level} locale=${locale} judge=${judgeEnabled} concurrency=${concurrency} cards=${cardInfo}`);
const started = Date.now();
let firstAt = null;
const result = await generateExamQuestions({
  exam, count, level, unitsByTask, systemPrompt,
  baseUserPrompt: (slot) => quiz.buildGeneralQuizUserPrompt(exam.code, slot.domain, slot.task),
  resourcesFor, callModel,
  judge: { enabled: judgeEnabled, dropRejected: false },
  concurrency,
  scenario: mode !== 'speed',
  hooks: {
    onProgress: ({ stage }) => { if (stage === 'planning') process.stdout.write('[plan]'); },
    onQuestion: () => { if (firstAt === null) { firstAt = Date.now(); process.stdout.write('[first]'); } },
  },
});
console.log('');

const m = result.metrics;
const unitsPlanned = new Set(result.blueprint.map((s) => s.unit?.id || s.item)).size;
const unitsCovered = new Set(result.questions.map((q) => q.unitId)).size;
const coverage = unitsPlanned ? unitsCovered / unitsPlanned : 0;
const passRate = m.judged ? m.passed / m.judged : null;
const elapsedSec = Math.round((Date.now() - started) / 100) / 10;
const firstSec = firstAt === null ? null : Math.round((firstAt - started) / 100) / 10;
const snapshot = scheduler.snapshot();

const verdict = (ok) => (ok ? 'OK' : 'NG');
console.log('--- metrics ---');
console.log(`generated ${m.generated}/${m.requested}  errors ${m.errors}  parseFailures ${m.parseFailures}  duplicatesRegenerated ${m.duplicatesRegenerated}  rejected ${m.rejected}  fixed ${m.fixed}  replaced ${m.replaced}  urlsRemoved ${m.urlsRemoved}`);
if (m.stopped) console.log(`STOPPED EARLY: ${m.stopped.reason}${m.stopped.message ? ` — ${m.stopped.message}` : ''}`);
console.log(`plan: ${m.planSkipped ? 'skipped (every slot has a card unit, or too few slots without one)' : (m.planFailed ? 'FAILED (blueprint only)' : `ok, ${m.planDuplicates} duplicate concept(s) dropped`)}`);
console.log(`diversity: clusters ${m.clusters}  largestCluster ${m.largestCluster}  (${verdict(m.largestCluster <= 2)} target ≤2)  example: ${m.largestClusterExample}`);
console.log(`coverage: ${unitsCovered}/${unitsPlanned} planned units = ${(coverage * 100).toFixed(0)}%  (${verdict(coverage >= 0.9)} target ≥90%)`);
console.log(`judge: judged ${m.judged} passed ${m.passed} unjudged ${m.unjudged} avgScore ${m.avgJudgeScore}  passRate ${passRate === null ? '-' : `${(passRate * 100).toFixed(0)}%`}  (${passRate === null ? '-' : verdict(passRate >= 0.85)} target ≥85%)`);
console.log(`time: first question ${firstSec === null ? '-' : `${firstSec}s`}  total ${elapsedSec}s  (concurrency ${concurrency}; rate-limited ${snapshot.rateLimited}x, retries ${snapshot.retries}, final limit ${snapshot.limit})`);
if (m.style) {
  const st = m.style;
  const unitLabel = st.unit === 'ja' ? 'chars' : 'words';
  const pctOf = (x) => `${Math.round(x * 100)}%`;
  console.log(`exam form (${level}): stem avg ${st.stemAvg} ${unitLabel} (target ${st.stemRange.join('-')}, in range ${pctOf(st.stemInRange)})  choice avg ${st.choiceAvg} ${unitLabel} (target ${st.choiceRange.join('-')}, in range ${pctOf(st.choiceInRange)})  closing question ${pctOf(st.closingQuestion)}  (${verdict(st.stemInRange >= 0.8 && st.closingQuestion >= 0.95)} target: stem in range ≥80%, closing question ≥95%)`);
  console.log(`exam form: first drafts off form ${m.offForm}/${m.generated + m.rejected}  remaining flags ${JSON.stringify(st.flags)}`);
}
console.log(`calls: ${JSON.stringify(m.calls)}  ~input chars/3 ≈ ${tokensIn} tokens  model(s): ${[...models].join(', ') || '-'}`);
console.log('--- answers ---');
result.questions.forEach((q, i) => {
  const ans = String(q.choices?.[q.correctIndex] || '').replace(/^\s*[A-D][.)]\s*/, '');
  console.log(`${String(i + 1).padStart(2)}. [${q.judge?.outcome || '-'}${q.judge?.score ? ` ${q.judge.score}` : ''}] ${ans.slice(0, 80)}`);
});

if (outFile) {
  writeFileSync(outFile, JSON.stringify({ examId, count, mode, level, locale, judgeEnabled, concurrency, metrics: m, coverage, passRate, elapsedSec, firstQuestionSec: firstSec, scheduler: snapshot, models: [...models], questions: result.questions }, null, 2), 'utf8');
  console.log(`wrote ${outFile}`);
}
