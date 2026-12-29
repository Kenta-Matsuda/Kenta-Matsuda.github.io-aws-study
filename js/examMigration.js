/**
 * examMigration.js — 試験バージョンの切り替え（例: SAP-C02 → SAP-C03）で試験 ID が
 * 変わったとき、端末内の学習記録を新しい ID へ引き継ぐ。
 *
 * 学習記録は試験 ID をキーに保存している（クイズ履歴・受験予定日・復習の予定は
 * localStorage、保存した問題セットと受験記録は IndexedDB）。ID を切り替えるだけだと、
 * 旧 ID の記録は新しい試験の画面に出なくなる。旧バージョンはもう受験できないので、
 * 記録は後継の試験へ移す。
 *
 * - 何をどこへ移すかは js/data/exam-successions.js（各 js/data/migrations/*.js の
 *   対応表）で決まる。このモジュールは対応表を引数で受け取るピュア関数と、
 *   localStorage を 1 回走査する薄いランナーだけを持つ。
 * - 移した記録には `migratedFrom`（元の試験 ID・ドメイン・タスク）を残す。
 *   対応表を直したときに再計算でき、どの版で解いた問題かも後から分かる。
 * - 何度実行しても結果は同じ（旧 ID の記録が残っていなければ何も書き込まない）。
 */

/** js/storage.js が使う localStorage キー（tests/exam-migration.spec.mjs で一致を検査）。 */
export const MIGRATED_STORAGE_KEYS = Object.freeze({
  quizHistory: 'asn_quiz_history_v1',
  examDates: 'asn_exam_date_v1',
  reviewSchedules: 'asn_review_schedule_v1',
});

const MAX_HOPS = 8; // C01 → C02 → C03 … とたどる回数の上限（循環した対応表で止まるため）

function successionIndex(successions) {
  const index = new Map();
  for (const s of Array.isArray(successions) ? successions : []) {
    if (s && s.fromExamId && s.toExamId && s.fromExamId !== s.toExamId) index.set(String(s.fromExamId), s);
  }
  return index;
}

/**
 * 旧バージョンの試験 ID を、現在の試験 ID に直す。対応表に無い ID はそのまま返す。
 * @param {string} examId
 * @param {Array<object>} successions
 * @returns {string}
 */
export function resolveCurrentExamId(examId, successions) {
  const index = successionIndex(successions);
  let id = String(examId || '');
  for (let hop = 0; hop < MAX_HOPS && index.has(id); hop += 1) id = String(index.get(id).toExamId);
  return id;
}

/** 元の値が数値なら数値で返す（ドメイン ID は数値、タスク ID は '1.2' のような文字列）。 */
function likeOriginal(value, original) {
  if (value == null || value === '') return typeof original === 'number' ? null : '';
  if (typeof original === 'number' || original == null) {
    const n = Number(value);
    return Number.isFinite(n) && String(n) === String(value).trim() ? n : value;
  }
  return String(value);
}

/**
 * 試験 ID・ドメイン ID・タスク ID の組を、後継の試験の ID 体系に直す。
 *
 * タスクは対応表の先頭（最も近いタスク）へ移す。ドメインは、移した先のタスクが属する
 * ドメイン（`domainOfTask` で引けるとき）→ 対応表の domainMap の先頭、の順で決める。
 * 後継に対応するタスクが無い（出題範囲から外れた）ときは、タスクを空にする。
 *
 * @param {{ examId?: string, domainId?: number|string|null, taskId?: string|null }} ref
 * @param {Array<object>} successions
 * @param {{ domainOfTask?: (examId: string, taskId: string) => (number|string|null|undefined) }} [opts]
 * @returns {{ examId: string, domainId: number|string|null, taskId: string|null, changed: boolean }}
 */
export function remapExamRef(ref, successions, { domainOfTask } = {}) {
  const index = successionIndex(successions);
  const original = { examId: String(ref?.examId || ''), domainId: ref?.domainId ?? null, taskId: ref?.taskId ?? null };
  let { examId, domainId, taskId } = original;
  let changed = false;

  for (let hop = 0; hop < MAX_HOPS && index.has(examId); hop += 1) {
    const step = index.get(examId);
    const toExamId = String(step.toExamId);

    const mappedTask = taskId == null || taskId === '' ? null : step.taskMap?.[String(taskId)]?.[0] ?? null;
    let mappedDomain = null;
    if (mappedTask != null && typeof domainOfTask === 'function') {
      mappedDomain = domainOfTask(toExamId, String(mappedTask)) ?? null;
    }
    if (mappedDomain == null && domainId != null && domainId !== '') {
      mappedDomain = step.domainMap?.[String(domainId)]?.[0] ?? null;
    }

    const hadTask = !(taskId == null || taskId === '');
    taskId = hadTask ? (mappedTask == null ? '' : String(mappedTask)) : taskId;
    domainId = domainId == null || domainId === '' ? domainId : likeOriginal(mappedDomain, original.domainId);
    examId = toExamId;
    changed = true;
  }

  return { examId, domainId, taskId, changed };
}

function withProvenance(record, original) {
  // 連鎖して 2 回移っても、最初の ID（実際に解いた版）を残す。
  if (record.migratedFrom && typeof record.migratedFrom === 'object') return record.migratedFrom;
  const from = { examId: original.examId };
  if (original.domainId != null && original.domainId !== '') from.domainId = original.domainId;
  if (original.taskId != null && original.taskId !== '') from.taskId = original.taskId;
  return from;
}

/**
 * クイズ履歴（`asn_quiz_history_v1` の配列）を移す。
 * @returns {{ value: object[], changed: number }}
 */
export function migrateQuizHistory(history, successions, opts = {}) {
  if (!Array.isArray(history)) return { value: [], changed: 0 };
  let changed = 0;
  const value = history.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const next = remapExamRef(entry, successions, opts);
    if (!next.changed) return entry;
    changed += 1;
    return {
      ...entry,
      examId: next.examId,
      domainId: next.domainId,
      taskId: next.taskId == null ? '' : next.taskId,
      migratedFrom: withProvenance(entry, { examId: entry.examId, domainId: entry.domainId, taskId: entry.taskId }),
    };
  });
  return { value, changed };
}

/**
 * 受験予定日（`asn_exam_date_v1` の examId → エントリのマップ）を移す。
 * 後継の試験にすでにエントリがあるときはそちらを残す（新しい試験で登録し直した予定を
 * 上書きしない）。ただし旧バージョンの「合格済み」は同じ認定の合格なので引き継ぐ。
 * @returns {{ value: object, changed: number }}
 */
export function migrateExamDates(map, successions) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return { value: {}, changed: 0 };
  const value = { ...map };
  let changed = 0;
  for (const oldId of Object.keys(map)) {
    const newId = resolveCurrentExamId(oldId, successions);
    if (newId === oldId) continue;
    const oldEntry = value[oldId];
    const existing = value[newId];
    if (existing && typeof existing === 'object') {
      if (oldEntry && oldEntry.passed === true && existing.passed !== true) {
        value[newId] = { ...existing, passed: true, celebrated: existing.celebrated === true || oldEntry.celebrated === true };
      }
    } else if (oldEntry && typeof oldEntry === 'object') {
      value[newId] = { ...oldEntry, migratedFrom: oldId };
    }
    delete value[oldId];
    changed += 1;
  }
  return { value, changed };
}

/**
 * 復習の予定（`asn_review_schedule_v1` の配列）を移す。
 * @returns {{ value: object[], changed: number }}
 */
export function migrateReviewSchedules(schedules, successions) {
  if (!Array.isArray(schedules)) return { value: [], changed: 0 };
  let changed = 0;
  const value = schedules.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const newId = resolveCurrentExamId(entry.examId, successions);
    if (newId === String(entry.examId || '')) return entry;
    changed += 1;
    return { ...entry, examId: newId, migratedFrom: entry.migratedFrom || String(entry.examId) };
  });
  return { value, changed };
}

/**
 * 保存した問題セット（IndexedDB の examSets）を移す。セットの試験 ID と、各問題の
 * ドメイン・タスクを後継の ID 体系に直す。変更が無ければ同じオブジェクトを返す。
 * @returns {{ value: object, changed: boolean }}
 */
export function migrateExamSetRecord(set, successions, opts = {}) {
  if (!set || typeof set !== 'object') return { value: set, changed: false };
  const newId = resolveCurrentExamId(set.examId, successions);
  if (newId === String(set.examId || '')) return { value: set, changed: false };
  const fromExamId = String(set.examId);
  const questions = Array.isArray(set.questions)
    ? set.questions.map((q) => {
        if (!q || typeof q !== 'object') return q;
        const next = remapExamRef({ examId: fromExamId, domainId: q.domainId, taskId: q.taskId }, successions, opts);
        return { ...q, domainId: next.domainId, taskId: next.taskId };
      })
    : set.questions;
  return {
    value: { ...set, examId: newId, questions, migratedFrom: set.migratedFrom || fromExamId },
    changed: true,
  };
}

/**
 * 受験記録（IndexedDB の attempts）を移す。
 * @returns {{ value: object, changed: boolean }}
 */
export function migrateAttemptRecord(attempt, successions) {
  if (!attempt || typeof attempt !== 'object') return { value: attempt, changed: false };
  const newId = resolveCurrentExamId(attempt.examId, successions);
  if (newId === String(attempt.examId || '')) return { value: attempt, changed: false };
  return { value: { ...attempt, examId: newId, migratedFrom: attempt.migratedFrom || String(attempt.examId) }, changed: true };
}

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { raw: '', value: null };
    return { raw, value: JSON.parse(raw) };
  } catch {
    return { raw: '', value: null };
  }
}

/**
 * localStorage の学習記録を後継の試験 ID へ移す。起動時に 1 回、UI が記録を読む前に呼ぶ。
 * 旧 ID の文字列が保存データに含まれないキーは、JSON の解析もしない。
 *
 * @param {Array<object>} successions
 * @param {{ storage?: Storage, domainOfTask?: Function }} [opts]
 * @returns {{ quizHistory: number, examDates: number, reviewSchedules: number }} 移した件数
 */
export function migrateStoredExamRecords(successions, { storage, domainOfTask } = {}) {
  const result = { quizHistory: 0, examDates: 0, reviewSchedules: 0 };
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const oldIds = [...successionIndex(successions).keys()];
  if (!store || oldIds.length === 0) return result;

  const mentionsOldId = (raw) => oldIds.some((id) => raw.includes(`"${id}"`));
  const steps = [
    ['quizHistory', (v) => migrateQuizHistory(v, successions, { domainOfTask })],
    ['examDates', (v) => migrateExamDates(v, successions)],
    ['reviewSchedules', (v) => migrateReviewSchedules(v, successions)],
  ];

  for (const [name, migrate] of steps) {
    try {
      const key = MIGRATED_STORAGE_KEYS[name];
      const { raw, value } = readJson(store, key);
      if (!raw || value == null || !mentionsOldId(raw)) continue;
      const out = migrate(value);
      if (!out.changed) continue;
      store.setItem(key, JSON.stringify(out.value));
      result[name] = Number(out.changed) || 0;
    } catch {
      // 保存に失敗しても起動は止めない（次回の起動でもう一度試す）。
    }
  }
  return result;
}
