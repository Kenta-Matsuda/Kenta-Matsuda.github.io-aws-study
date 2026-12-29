import { test, expect } from '@playwright/test';
import {
  MIGRATED_STORAGE_KEYS,
  resolveCurrentExamId,
  remapExamRef,
  migrateQuizHistory,
  migrateExamDates,
  migrateReviewSchedules,
  migrateExamSetRecord,
  migrateAttemptRecord,
  migrateStoredExamRecords,
} from '../js/examMigration.js';

// 対応表の形は js/data/migrations/*.js と同じ（テストは固定の小さな表で検査する）。
const SUCCESSIONS = [
  {
    fromExamId: 'old-c01',
    toExamId: 'new-c02',
    effectiveDate: '2026-11-17',
    domainMap: { 1: ['1'], 2: ['3', '2'], 4: ['5'] },
    taskMap: { '1.1': ['1.1'], '2.1': ['3.2', '2.4'], '4.1': ['5.1'] },
    removedTasks: ['2.9'],
    addedTasks: ['4.1'],
  },
];

// 後継の試験でタスクが属するドメイン（'3.2' → 3）。
const domainOfTask = (examId, taskId) => (examId === 'new-c02' ? Number(String(taskId).split('.')[0]) : null);

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    writes,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { writes.push(k); data.set(k, String(v)); },
    json: (k) => JSON.parse(data.get(k)),
  };
}

test.describe('exam id migration (pure)', () => {
  test('resolves an old exam id to its successor and leaves other ids alone', () => {
    expect(resolveCurrentExamId('old-c01', SUCCESSIONS)).toBe('new-c02');
    expect(resolveCurrentExamId('new-c02', SUCCESSIONS)).toBe('new-c02');
    expect(resolveCurrentExamId('saa-c03', SUCCESSIONS)).toBe('saa-c03');
    expect(resolveCurrentExamId('', SUCCESSIONS)).toBe('');
    expect(resolveCurrentExamId('old-c01', [])).toBe('old-c01');
    expect(resolveCurrentExamId('old-c01', undefined)).toBe('old-c01');
  });

  test('follows a chain of successions and stops on a cycle', () => {
    const chain = [
      { fromExamId: 'x-c01', toExamId: 'x-c02', taskMap: { '1.1': ['2.1'] }, domainMap: { 1: ['2'] } },
      { fromExamId: 'x-c02', toExamId: 'x-c03', taskMap: { '2.1': ['3.1'] }, domainMap: { 2: ['3'] } },
    ];
    expect(resolveCurrentExamId('x-c01', chain)).toBe('x-c03');
    expect(remapExamRef({ examId: 'x-c01', domainId: 1, taskId: '1.1' }, chain)).toEqual({
      examId: 'x-c03', domainId: 3, taskId: '3.1', changed: true,
    });

    const cycle = [
      { fromExamId: 'a', toExamId: 'b' },
      { fromExamId: 'b', toExamId: 'a' },
    ];
    expect(['a', 'b']).toContain(resolveCurrentExamId('a', cycle)); // terminates
  });

  test('moves a task to the closest successor task and takes the domain from that task', () => {
    // 2.1 → 3.2: the new task is in domain 3 even though domainMap lists 3 first anyway.
    expect(remapExamRef({ examId: 'old-c01', domainId: 2, taskId: '2.1' }, SUCCESSIONS, { domainOfTask })).toEqual({
      examId: 'new-c02', domainId: 3, taskId: '3.2', changed: true,
    });
    // Without a task lookup the domain map decides.
    expect(remapExamRef({ examId: 'old-c01', domainId: 4, taskId: '4.1' }, SUCCESSIONS)).toEqual({
      examId: 'new-c02', domainId: 5, taskId: '5.1', changed: true,
    });
  });

  test('a task that left the exam loses its task id but keeps a mapped domain', () => {
    expect(remapExamRef({ examId: 'old-c01', domainId: 2, taskId: '2.9' }, SUCCESSIONS, { domainOfTask })).toEqual({
      examId: 'new-c02', domainId: 3, taskId: '', changed: true,
    });
    // Unknown domain: null rather than a wrong domain.
    expect(remapExamRef({ examId: 'old-c01', domainId: 9, taskId: '9.9' }, SUCCESSIONS, { domainOfTask })).toEqual({
      examId: 'new-c02', domainId: null, taskId: '', changed: true,
    });
  });

  test('keeps missing domain / task as they were and keeps the id types', () => {
    expect(remapExamRef({ examId: 'old-c01', domainId: null, taskId: '' }, SUCCESSIONS, { domainOfTask })).toEqual({
      examId: 'new-c02', domainId: null, taskId: '', changed: true,
    });
    // A domain id stored as a string stays a string.
    expect(remapExamRef({ examId: 'old-c01', domainId: '2', taskId: null }, SUCCESSIONS).domainId).toBe('3');
    expect(remapExamRef({ examId: 'saa-c03', domainId: 2, taskId: '2.1' }, SUCCESSIONS)).toEqual({
      examId: 'saa-c03', domainId: 2, taskId: '2.1', changed: false,
    });
  });

  test('quiz history: old entries move, others are untouched, the origin is recorded', () => {
    const history = [
      { examId: 'old-c01', domainId: 2, taskId: '2.1', isCorrect: true, question: 'Q1' },
      { examId: 'saa-c03', domainId: 1, taskId: '1.1', isCorrect: false, question: 'Q2' },
      { examId: 'old-c01', domainId: null, taskId: '', isCorrect: false, question: 'Q3' },
    ];
    const { value, changed } = migrateQuizHistory(history, SUCCESSIONS, { domainOfTask });
    expect(changed).toBe(2);
    expect(value[0]).toEqual({
      examId: 'new-c02', domainId: 3, taskId: '3.2', isCorrect: true, question: 'Q1',
      migratedFrom: { examId: 'old-c01', domainId: 2, taskId: '2.1' },
    });
    expect(value[1]).toBe(history[1]);
    expect(value[2]).toMatchObject({ examId: 'new-c02', domainId: null, taskId: '', migratedFrom: { examId: 'old-c01' } });
    // The input is not modified.
    expect(history[0].examId).toBe('old-c01');

    // Running it again changes nothing.
    const again = migrateQuizHistory(value, SUCCESSIONS, { domainOfTask });
    expect(again.changed).toBe(0);
    expect(again.value).toEqual(value);
    expect(migrateQuizHistory(null, SUCCESSIONS)).toEqual({ value: [], changed: 0 });
  });

  test('exam dates: the entry moves to the successor', () => {
    const { value, changed } = migrateExamDates(
      { 'old-c01': { date: '2027-02-01', passed: false, celebrated: false }, 'saa-c03': { date: '2027-03-01', passed: false, celebrated: false } },
      SUCCESSIONS,
    );
    expect(changed).toBe(1);
    expect(value['old-c01']).toBeUndefined();
    expect(value['new-c02']).toEqual({ date: '2027-02-01', passed: false, celebrated: false, migratedFrom: 'old-c01' });
    expect(value['saa-c03'].date).toBe('2027-03-01');
  });

  test('exam dates: a date already set for the successor wins, but a pass carries over', () => {
    const { value } = migrateExamDates(
      {
        'old-c01': { date: '2026-10-01', passed: true, celebrated: true },
        'new-c02': { date: '2027-04-01', passed: false, celebrated: false },
      },
      SUCCESSIONS,
    );
    expect(value['old-c01']).toBeUndefined();
    expect(value['new-c02']).toEqual({ date: '2027-04-01', passed: true, celebrated: true });

    const kept = migrateExamDates(
      { 'old-c01': { date: '2026-10-01', passed: false, celebrated: false }, 'new-c02': { date: '2027-04-01', passed: false, celebrated: false } },
      SUCCESSIONS,
    );
    expect(kept.value['new-c02']).toEqual({ date: '2027-04-01', passed: false, celebrated: false });
    expect(migrateExamDates([], SUCCESSIONS)).toEqual({ value: {}, changed: 0 });
  });

  test('review schedules move with their question keys', () => {
    const { value, changed } = migrateReviewSchedules(
      [
        { id: 'rev_1', examId: 'old-c01', questionKeys: ['k1', 'k2'], scheduledFor: '2026-12-30T00:00:00.000Z', completed: false },
        { id: 'rev_2', examId: 'saa-c03', questionKeys: ['k3'], scheduledFor: '2026-12-30T00:00:00.000Z', completed: false },
      ],
      SUCCESSIONS,
    );
    expect(changed).toBe(1);
    expect(value[0]).toMatchObject({ id: 'rev_1', examId: 'new-c02', questionKeys: ['k1', 'k2'], migratedFrom: 'old-c01' });
    expect(value[1].examId).toBe('saa-c03');
  });

  test('a saved question set moves with the domain / task of every question', () => {
    const set = {
      id: 'set_1', examId: 'old-c01', mode: 'mock', status: 'ready', requested: 2,
      questions: [
        { id: 'q1', question: 'A', domainId: 2, taskId: '2.1' },
        { id: 'q2', question: 'B', domainId: 1, taskId: '1.1' },
      ],
    };
    const { value, changed } = migrateExamSetRecord(set, SUCCESSIONS, { domainOfTask });
    expect(changed).toBe(true);
    expect(value).toMatchObject({ id: 'set_1', examId: 'new-c02', status: 'ready', migratedFrom: 'old-c01' });
    expect(value.questions.map((q) => [q.id, q.domainId, q.taskId])).toEqual([['q1', 3, '3.2'], ['q2', 1, '1.1']]);
    expect(set.questions[0].taskId).toBe('2.1'); // input untouched

    const other = { id: 'set_2', examId: 'saa-c03', questions: [] };
    expect(migrateExamSetRecord(other, SUCCESSIONS).value).toBe(other);
    expect(migrateExamSetRecord(other, SUCCESSIONS).changed).toBe(false);
    expect(migrateExamSetRecord(value, SUCCESSIONS).changed).toBe(false);

    expect(migrateAttemptRecord({ id: 'att_1', setId: 'set_1', examId: 'old-c01', answers: [] }, SUCCESSIONS)).toEqual({
      value: { id: 'att_1', setId: 'set_1', examId: 'new-c02', answers: [], migratedFrom: 'old-c01' },
      changed: true,
    });
    expect(migrateAttemptRecord({ id: 'att_2', examId: 'saa-c03' }, SUCCESSIONS).changed).toBe(false);
  });

  test('stored records: migrates each key once and writes nothing when there is nothing to move', () => {
    const storage = memoryStorage({
      [MIGRATED_STORAGE_KEYS.quizHistory]: JSON.stringify([
        { examId: 'old-c01', domainId: 4, taskId: '4.1', isCorrect: true },
        { examId: 'clf-c02', domainId: 1, taskId: '1.1', isCorrect: true },
      ]),
      [MIGRATED_STORAGE_KEYS.examDates]: JSON.stringify({ 'old-c01': { date: '2027-02-01', passed: false, celebrated: false } }),
      [MIGRATED_STORAGE_KEYS.reviewSchedules]: JSON.stringify([{ id: 'rev_1', examId: 'clf-c02', questionKeys: [] }]),
    });

    expect(migrateStoredExamRecords(SUCCESSIONS, { storage, domainOfTask })).toEqual({ quizHistory: 1, examDates: 1, reviewSchedules: 0 });
    expect(storage.writes.sort()).toEqual([MIGRATED_STORAGE_KEYS.examDates, MIGRATED_STORAGE_KEYS.quizHistory].sort());
    expect(storage.json(MIGRATED_STORAGE_KEYS.quizHistory)[0]).toMatchObject({ examId: 'new-c02', domainId: 5, taskId: '5.1' });
    expect(Object.keys(storage.json(MIGRATED_STORAGE_KEYS.examDates))).toEqual(['new-c02']);

    // Second run: nothing left to move, so nothing is written.
    storage.writes.length = 0;
    expect(migrateStoredExamRecords(SUCCESSIONS, { storage, domainOfTask })).toEqual({ quizHistory: 0, examDates: 0, reviewSchedules: 0 });
    expect(storage.writes).toEqual([]);
  });

  test('stored records: broken JSON, an empty store and a failing write never throw', () => {
    const broken = memoryStorage({ [MIGRATED_STORAGE_KEYS.quizHistory]: '{not json "old-c01"' });
    expect(migrateStoredExamRecords(SUCCESSIONS, { storage: broken })).toEqual({ quizHistory: 0, examDates: 0, reviewSchedules: 0 });
    expect(migrateStoredExamRecords(SUCCESSIONS, { storage: memoryStorage() })).toEqual({ quizHistory: 0, examDates: 0, reviewSchedules: 0 });
    expect(migrateStoredExamRecords([], { storage: broken })).toEqual({ quizHistory: 0, examDates: 0, reviewSchedules: 0 });

    const full = memoryStorage({ [MIGRATED_STORAGE_KEYS.quizHistory]: JSON.stringify([{ examId: 'old-c01' }]) });
    full.setItem = () => { throw new Error('QuotaExceededError'); };
    expect(migrateStoredExamRecords(SUCCESSIONS, { storage: full })).toEqual({ quizHistory: 0, examDates: 0, reviewSchedules: 0 });
  });
});
