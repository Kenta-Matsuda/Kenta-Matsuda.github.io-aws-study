import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { PUBLIC_EXAM_IDS } from '../js/config.js';
import {
  ALL_EXAMS,
  EXAM_CATEGORIES,
  EXAM_HASH_MAP,
  EXAM_ID_TO_HASH,
  getExamById,
  getPublicExams,
  getDomainIdOfTask,
  resolveExamFromHash,
  toCurrentExamId,
  loadAllExams,
} from '../js/exams.js';
import { EXAM_SUCCESSIONS } from '../js/data/exam-successions.js';
import { EXAM_LIFECYCLE } from '../js/data/exam-lifecycle.js';
import { EXAM_MOCK_CONFIG } from '../js/quiz.js';
import { MIGRATED_STORAGE_KEYS, migrateQuizHistory } from '../js/examMigration.js';
import { DOJO_SCENARIOS } from '../js/data/dojo-scenarios.js';

await loadAllExams(); // js/exams.js starts with the outlines only

// The switch to the exam versions that can be taken now (2026-12):
//   SAP-C02 → SAP-C03 (since 2026-11-17) and DVA-C02 → DVA-C03 (since 2026-12-01):
//     the old IDs left the site; links and learning records move to the successor.
//   MLA-C01 → MLA-C02 (general availability 2027-01-14): both study pages are listed
//     until MLA-C01 closes.
// Pure checks of the registry first, then the page: old links and old records.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const taskIdsOf = (exam) => exam.domains.flatMap((d) => d.tasks.map((t) => String(t.id)));

test.describe('exam registry after the version switch', () => {
  test('lists the 13 certifications, with both MLA versions', () => {
    expect(ALL_EXAMS.map((e) => e.id)).toEqual([
      'clf-c02', 'aif-c01', 'saa-c03', 'sap-c03', 'ans-c01', 'dva-c03', 'mla-c01', 'mla-c02',
      'dea-c01', 'soa-c03', 'dop-c02', 'aip-c01', 'scs-c03', 'aib-c01',
    ]);
    expect([...PUBLIC_EXAM_IDS].sort()).toEqual(ALL_EXAMS.map((e) => e.id).sort());
    expect(getPublicExams().map((e) => e.id)).toEqual(PUBLIC_EXAM_IDS);
    // One certification = one exam-code prefix (MLA appears twice).
    expect(new Set(ALL_EXAMS.map((e) => e.code.split('-')[0])).size).toBe(13);
    for (const exam of ALL_EXAMS) {
      expect(exam.code.toLowerCase(), exam.id).toBe(exam.id);
      expect(EXAM_MOCK_CONFIG[exam.id], exam.id).toBeTruthy();
      expect(EXAM_CATEGORIES.filter((c) => c.examIds.includes(exam.id)).length, exam.id).toBe(1);
    }
    expect(EXAM_MOCK_CONFIG['sap-c03']).toMatchObject({ questionCount: 75, timeLimitMin: 180, level: 'Professional' });
    expect(EXAM_MOCK_CONFIG['dva-c03']).toMatchObject({ questionCount: 65, timeLimitMin: 130, level: 'Associate' });
    expect(EXAM_MOCK_CONFIG['mla-c02']).toMatchObject({ questionCount: 65, level: 'Associate' });
    expect(EXAM_MOCK_CONFIG['sap-c02']).toBeUndefined();
    expect(EXAM_MOCK_CONFIG['dva-c02']).toBeUndefined();
  });

  test('the new version comes first in the sidebar and owns the short link', () => {
    const associate = EXAM_CATEGORIES.find((c) => c.id === 'associate').examIds;
    expect(associate.indexOf('mla-c02')).toBeLessThan(associate.indexOf('mla-c01'));
    expect(EXAM_HASH_MAP).toMatchObject({ sap: 'sap-c03', dva: 'dva-c03', mla: 'mla-c02' });
    // Every short code points at a public exam; an older listed version is reached by its full ID.
    for (const id of Object.values(EXAM_HASH_MAP)) expect(PUBLIC_EXAM_IDS).toContain(id);
    expect(EXAM_ID_TO_HASH['mla-c02']).toBe('mla');
    expect(EXAM_ID_TO_HASH['mla-c01']).toBeUndefined();
    expect(resolveExamFromHash('mla')).toBe('mla-c02');
    expect(resolveExamFromHash('#MLA-C01')).toBe('mla-c01');
    expect(resolveExamFromHash('sap')).toBe('sap-c03');
    expect(resolveExamFromHash('dva')).toBe('dva-c03');
  });

  test('a replaced exam ID resolves to its successor everywhere', () => {
    expect(toCurrentExamId('sap-c02')).toBe('sap-c03');
    expect(toCurrentExamId('dva-c02')).toBe('dva-c03');
    expect(toCurrentExamId('mla-c01')).toBe('mla-c01'); // still listed, not replaced yet
    expect(toCurrentExamId('saa-c03')).toBe('saa-c03');
    expect(resolveExamFromHash('sap-c02')).toBe('sap-c03');
    expect(resolveExamFromHash('#DVA-C02')).toBe('dva-c03');
    expect(getExamById('sap-c02').id).toBe('sap-c03');
    expect(getExamById('dva-c02').code).toBe('DVA-C03');
    expect(() => getExamById('xyz-c09')).toThrow(/Unknown examId/);
    expect(resolveExamFromHash('xyz-c09')).toBeNull();
  });

  test('getDomainIdOfTask finds the domain of a task in the current exam', () => {
    const sap = getExamById('sap-c03');
    for (const domain of sap.domains) {
      for (const task of domain.tasks) expect(getDomainIdOfTask('sap-c03', task.id)).toBe(domain.id);
    }
    expect(getDomainIdOfTask('sap-c02', sap.domains[0].tasks[0].id)).toBe(sap.domains[0].id); // old ID → successor
    expect(getDomainIdOfTask('sap-c03', '99.9')).toBeNull();
    expect(getDomainIdOfTask('sap-c03', '')).toBeNull();
    expect(getDomainIdOfTask('nope', '1.1')).toBeNull();
  });
});

test.describe('exam successions (js/data/exam-successions.js)', () => {
  test('cover exactly the versions that left the site', () => {
    expect(EXAM_SUCCESSIONS.map((s) => `${s.fromExamId}>${s.toExamId}`)).toEqual(['sap-c02>sap-c03', 'dva-c02>dva-c03']);
    const listed = new Set(ALL_EXAMS.map((e) => e.id));
    for (const s of EXAM_SUCCESSIONS) {
      expect(listed.has(s.fromExamId), `${s.fromExamId} must not be listed any more`).toBe(false);
      expect(listed.has(s.toExamId), `${s.toExamId} must be listed`).toBe(true);
      expect(s.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // A replaced version needs no "being updated" notice any more.
      expect(EXAM_LIFECYCLE[s.fromExamId]).toBeUndefined();
    }
  });

  for (const s of EXAM_SUCCESSIONS) {
    test(`${s.fromExamId} → ${s.toExamId}: every mapped task and domain exists in the successor`, () => {
      const successor = getExamById(s.toExamId);
      const tasks = new Set(taskIdsOf(successor));
      const domains = new Set(successor.domains.map((d) => String(d.id)));
      expect(Object.keys(s.taskMap).length).toBeGreaterThan(0);
      for (const [oldTask, targets] of Object.entries(s.taskMap)) {
        expect(Array.isArray(targets), oldTask).toBe(true);
        for (const target of targets) expect(tasks.has(String(target)), `${oldTask} → ${target}`).toBe(true);
      }
      for (const [oldDomain, targets] of Object.entries(s.domainMap)) {
        expect(targets.length, `domain ${oldDomain}`).toBeGreaterThan(0);
        for (const target of targets) expect(domains.has(String(target)), `domain ${oldDomain} → ${target}`).toBe(true);
      }
      for (const added of s.addedTasks || []) expect(tasks.has(String(added)), `added ${added}`).toBe(true);
      // A task that left the exam must not also be mapped somewhere.
      for (const removed of s.removedTasks || []) expect((s.taskMap[removed] || []).length, `removed ${removed}`).toBe(0);
    });

    test(`${s.fromExamId} → ${s.toExamId}: a quiz record lands on a real task and its domain`, () => {
      const successor = getExamById(s.toExamId);
      const history = Object.keys(s.taskMap)
        .filter((oldTask) => s.taskMap[oldTask].length > 0)
        .map((oldTask) => ({ examId: s.fromExamId, domainId: Number(oldTask.split('.')[0]), taskId: oldTask, isCorrect: true }));
      const { value, changed } = migrateQuizHistory(history, EXAM_SUCCESSIONS, { domainOfTask: getDomainIdOfTask });
      expect(changed).toBe(history.length);
      for (const entry of value) {
        expect(entry.examId).toBe(s.toExamId);
        const domain = successor.domains.find((d) => d.tasks.some((t) => String(t.id) === entry.taskId));
        expect(domain, `task ${entry.taskId}`).toBeTruthy();
        expect(entry.domainId).toBe(domain.id);
        expect(entry.migratedFrom.examId).toBe(s.fromExamId);
      }
    });
  }
});

test.describe('files of the replaced versions', () => {
  test('Architecture Dojo scenarios only name exam versions that are listed', () => {
    // The dojo highlights scenarios related to the exam being studied by comparing IDs.
    expect(DOJO_SCENARIOS.length).toBeGreaterThan(0);
    for (const scenario of DOJO_SCENARIOS) {
      for (const id of scenario.exams) expect(PUBLIC_EXAM_IDS, `${scenario.id}: ${id}`).toContain(id);
    }
  });

  test('the old study data is gone and nothing imports it', () => {
    for (const id of ['sap-c02', 'dva-c02']) {
      expect(fs.existsSync(path.join(ROOT, 'js', 'data', `${id}.js`)), `js/data/${id}.js`).toBe(false);
      expect(fs.existsSync(path.join(ROOT, 'js', 'data', 'cards', `${id}.js`)), `js/data/cards/${id}.js`).toBe(false);
    }
    for (const file of ['js/exams.js', 'js/config.js', 'js/quiz.js', 'sw.js']) {
      const text = read(file);
      expect(text, file).not.toMatch(/data\/(cards\/)?(sap-c02|dva-c02)\.js/);
    }
  });

  test('the service worker precaches only files that exist, including every card file', () => {
    const sw = read('sw.js');
    const list = sw.slice(sw.indexOf('const APP_SHELL = ['), sw.indexOf('];', sw.indexOf('const APP_SHELL = [')));
    const files = [...list.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]).filter(Boolean);
    expect(files.length).toBeGreaterThan(30);
    for (const file of files) expect(fs.existsSync(path.join(ROOT, file)), file).toBe(true);
    for (const id of PUBLIC_EXAM_IDS) expect(files, id).toContain(`js/data/cards/${id}.js`);
    for (const file of ['js/examMigration.js', 'js/data/exam-successions.js']) expect(files).toContain(file);
    for (const s of EXAM_SUCCESSIONS) expect(files).toContain(`js/data/migrations/${s.fromExamId}-to-${s.toExamId}.js`);
  });

  test('the static page text names the current versions', () => {
    const html = read('index.html');
    for (const code of ['SAP-C03', 'DVA-C03', 'MLA-C02']) expect(html).toContain(code);
    for (const code of ['SAP-C02', 'DVA-C02']) expect(html).not.toContain(code);
    const readme = read('README.md');
    expect(readme).toContain('| Professional | SAP-C03 |');
    expect(readme).toContain('| Associate | DVA-C03 |');
  });
});

test.describe('old links and old records – browser', () => {
  // Page loads can take 10–20 s on a busy local machine (CDN assets, uncached modules).
  test.describe.configure({ timeout: 90000 });

  const STATE = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };

  async function seed(page, extra = {}) {
    await page.addInitScript(({ state, items }) => {
      // Seed once: the init script runs again on every navigation in the test.
      if (sessionStorage.getItem('asn_test_seeded')) return;
      sessionStorage.setItem('asn_test_seeded', '1');
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
      indexedDB.deleteDatabase('asn-exam-sets');
    }, { state: STATE, items: extra });
  }

  test('#sap-c02 and #dva-c02 open the current version', async ({ page }) => {
    await seed(page);
    await page.goto('/#sap-c02');
    await expect(page.locator('#examCodeBadge')).toHaveText('SAP-C03');
    await expect(page.locator('#examLifecycleNotice')).toHaveClass(/(^|\s)hidden(\s|$)/);
    await expect(page.locator('.exam-sidebar-item[data-exam-id="sap-c03"]')).toHaveClass(/active/);
    await expect(page.locator('.exam-sidebar-item[data-exam-id="sap-c02"]')).toHaveCount(0);
    await expect(page.locator('.exam-sidebar-item[data-exam-id="dva-c02"]')).toHaveCount(0);

    await page.goto('/#dva-c02');
    await expect(page.locator('#examCodeBadge')).toHaveText('DVA-C03');
    await page.goto('/#sap');
    await expect(page.locator('#examCodeBadge')).toHaveText('SAP-C03');
    // Five official domains in SAP-C03 (SAP-C02 had four).
    expect(await page.evaluate(async () => (await import('/js/exams.js')).getExamById('sap-c03').domains.length)).toBe(5);
  });

  test('quiz history, the planned exam date and review schedules move to the successor', async ({ page }) => {
    const oldTask = Object.keys(EXAM_SUCCESSIONS[0].taskMap).find((k) => EXAM_SUCCESSIONS[0].taskMap[k].length > 0);
    const newTask = String(EXAM_SUCCESSIONS[0].taskMap[oldTask][0]);
    await seed(page, {
      [MIGRATED_STORAGE_KEYS.quizHistory]: [
        { examId: 'sap-c02', domainId: Number(oldTask.split('.')[0]), taskId: oldTask, isCorrect: true, xpEarned: 10, answeredAt: '2026-11-01T00:00:00.000Z', question: 'old SAP question', choices: ['a', 'b', 'c', 'd'], correctIndex: 0, explanation: '', userAnswer: 0, sessionId: 's1', mode: 'quick5', elapsedMs: 1000 },
        { examId: 'saa-c03', domainId: 1, taskId: '1.1', isCorrect: false, xpEarned: 0, answeredAt: '2026-11-02T00:00:00.000Z', question: 'SAA question', choices: ['a', 'b', 'c', 'd'], correctIndex: 1, explanation: '', userAnswer: 0, sessionId: 's2', mode: 'quick5', elapsedMs: 1000 },
      ],
      [MIGRATED_STORAGE_KEYS.examDates]: { 'dva-c02': { date: '2027-03-01', passed: false, celebrated: false } },
      [MIGRATED_STORAGE_KEYS.reviewSchedules]: [
        { id: 'rev_1', examId: 'dva-c02', questionKeys: ['k1'], scheduledFor: '2026-12-01T00:00:00.000Z', createdAt: '2026-11-25T00:00:00.000Z', completed: false },
      ],
    });
    await page.goto('/#clf');
    await page.locator('#examSidebarContent .exam-sidebar-item[data-exam-id]').first().waitFor({ state: 'attached' });

    const stored = await page.evaluate((keys) => ({
      history: JSON.parse(localStorage.getItem(keys.quizHistory)),
      dates: JSON.parse(localStorage.getItem(keys.examDates)),
      reviews: JSON.parse(localStorage.getItem(keys.reviewSchedules)),
    }), MIGRATED_STORAGE_KEYS);
    expect(stored.history[0]).toMatchObject({ examId: 'sap-c03', taskId: newTask, question: 'old SAP question', migratedFrom: { examId: 'sap-c02', taskId: oldTask } });
    expect(stored.history[1]).toMatchObject({ examId: 'saa-c03', taskId: '1.1' });
    expect(stored.history[1].migratedFrom).toBeUndefined();
    expect(stored.dates).toEqual({ 'dva-c03': { date: '2027-03-01', passed: false, celebrated: false, migratedFrom: 'dva-c02' } });
    expect(stored.reviews[0]).toMatchObject({ id: 'rev_1', examId: 'dva-c03', questionKeys: ['k1'] });

    // The app reads the moved records under the new exam (same storage keys as js/storage.js).
    const viaApp = await page.evaluate(async () => {
      const m = await import('/js/storage.js');
      return {
        sap: m.getQuizHistory('sap-c03').length,
        oldSap: m.getQuizHistory('sap-c02').length,
        analytics: m.getQuizAnalytics('sap-c03').total,
        dvaDate: m.getExamDateEntry('dva-c03')?.date || null,
        oldDvaDate: m.getExamDateEntry('dva-c02'),
        dueReviews: m.getDueReviewSchedules('dva-c03').length,
      };
    });
    expect(viaApp).toEqual({ sap: 1, oldSap: 0, analytics: 1, dvaDate: '2027-03-01', oldDvaDate: null, dueReviews: 1 });
  });

  test('a saved question set of the old version is listed under the successor after a reload', async ({ page }) => {
    await seed(page);
    await page.goto('/#clf');
    await page.locator('#examSidebarContent .exam-sidebar-item[data-exam-id]').first().waitFor({ state: 'attached' });
    const oldTask = Object.keys(EXAM_SUCCESSIONS[0].taskMap).find((k) => EXAM_SUCCESSIONS[0].taskMap[k].length > 0);
    const newTask = String(EXAM_SUCCESSIONS[0].taskMap[oldTask][0]);

    // Written as the app wrote it before the switch.
    await page.evaluate(async ({ taskId }) => {
      const m = await import('/js/examSets.js');
      const set = await m.createExamSet({
        examId: 'sap-c02', mode: 'mock', title: 'old set', requested: 1,
        questions: [{ question: 'Q', choices: ['a', 'b', 'c', 'd'], correctIndex: 0, explanation: 'E', domainId: Number(taskId.split('.')[0]), taskId }],
      });
      await m.finalizeExamSet(set.id);
      await m.createAttempt({ setId: set.id, examId: 'sap-c02', mode: 'mock' });
    }, { taskId: oldTask });

    await page.reload();
    await page.locator('#examSidebarContent .exam-sidebar-item[data-exam-id]').first().waitFor({ state: 'attached' });
    const after = await page.evaluate(async () => {
      const m = await import('/js/examSets.js');
      const [current, old, attempts, oldAttempts] = await Promise.all([
        m.listExamSets({ examId: 'sap-c03' }), m.listExamSets({ examId: 'sap-c02' }),
        m.listAttempts({ examId: 'sap-c03' }), m.listAttempts({ examId: 'sap-c02' }),
      ]);
      return {
        kind: await m.getExamSetStorageKind(),
        current: current.map((s) => ({ title: s.title, status: s.status, from: s.migratedFrom, tasks: s.questions.map((q) => q.taskId), domains: s.questions.map((q) => q.domainId) })),
        old: old.length, attempts: attempts.length, oldAttempts: oldAttempts.length,
      };
    });
    expect(after.kind).toBe('indexeddb');
    expect(after.old).toBe(0);
    expect(after.oldAttempts).toBe(0);
    expect(after.attempts).toBe(1);
    expect(after.current).toHaveLength(1);
    expect(after.current[0]).toMatchObject({ title: 'old set', status: 'ready', from: 'sap-c02', tasks: [newTask] });
    const expectedDomain = await page.evaluate(async (taskId) => (await import('/js/exams.js')).getDomainIdOfTask('sap-c03', taskId), newTask);
    expect(after.current[0].domains).toEqual([expectedDomain]);
  });
});
