import { test, expect } from '@playwright/test';
import { DVA_C03 } from '../js/data/dva-c03.js';
import { SAA_C03 } from '../js/data/saa-c03.js';
import { CARDS_DVA_C03 } from '../js/data/cards/dva-c03.js';
import { MIGRATION_DVA_C02_TO_C03 as MIGRATION } from '../js/data/migrations/dva-c02-to-dva-c03.js';
import { listUnits, validateCards, coverageReport, COVERAGE_FACTOR } from '../js/cards.js';

/**
 * DVA-C03 content (exam data, case cards and the DVA-C02 → DVA-C03 task map).
 *
 * Pure-logic spec: no browser, no network, no clock. The oracle below is
 * copied from the official exam guide (docs.aws.amazon.com/aws-certification/
 * latest/developer-associate-03/), so a typo in a domain name, a weight, a
 * task id or a task statement fails here instead of reaching learners.
 * The shape is compared against a current exam file (SAA-C03) rather than the
 * retired DVA-C02 file, which this spec deliberately does not import.
 *
 * Loops collect problems and assert once, so a failure lists every offender.
 */

const OFFICIAL_DOMAINS = [
  { id: 1, title: 'Development with AWS Services', jpTitle: 'AWS のサービスによる開発', weight: 30 },
  { id: 2, title: 'Security', jpTitle: 'セキュリティ', weight: 26 },
  { id: 3, title: 'Testing and Deployment', jpTitle: 'テストとデプロイ', weight: 22 },
  { id: 4, title: 'Troubleshooting and Optimization', jpTitle: 'トラブルシューティングと最適化', weight: 22 },
];

// [task id, official task statement, number of skills listed under the task]
const OFFICIAL_TASKS = [
  ['1.1', 'Develop code for applications that are hosted on AWS.', 10],
  ['1.2', 'Develop code for AWS Lambda.', 4],
  ['1.3', 'Use data stores during application development.', 4],
  ['2.1', 'Implement authentication and authorization mechanisms for applications and AWS services.', 7],
  ['2.2', 'Implement encryption and manage sensitive data by using AWS services.', 7],
  ['2.3', 'Identify and mitigate security risks associated with using and integrating AI services into application development.', 5],
  ['3.1', 'Prepare application artifacts to be deployed to AWS.', 5],
  ['3.2', 'Implement and automate application testing in AWS environments.', 5],
  ['3.3', 'Deploy code by using AWS continuous integration and continuous delivery (CI/CD) services.', 9],
  ['4.1', 'Assist in a root cause analysis.', 5],
  ['4.2', 'Apply logging, monitoring, and observability best practices.', 5],
  ['4.3', 'Optimize applications by using AWS services and features.', 6],
];

// Task ids of the retired DVA-C02 guide (fixture: the old data file is going away).
const DVA_C02_TASK_IDS = ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '4.1', '4.2', '4.3'];

// 50 scored + 15 unscored questions (exam guide). The mock-exam config is wired separately.
const QUESTION_COUNT = 65;

const AWS_HOSTS = new Set(['aws.amazon.com', 'docs.aws.amazon.com', 'repost.aws', 'skillbuilder.aws', 'builder.aws.com', 'www.aws.training']);

const RETIRED_VERSION = /dva-?c02|developer-associate-02/i;

const keysOf = (o) => Object.keys(o).sort();
const sameKeys = (a, b) => JSON.stringify(keysOf(a)) === JSON.stringify(keysOf(b));
const tasksOf = (exam) => exam.domains.flatMap((d) => d.tasks);
const taskIds = (exam) => tasksOf(exam).map((t) => String(t.id));
const taskItems = (task) => task.resources.flatMap((g) => g.items);
const stepItems = (exam) => exam.steps.flatMap((s) => (s.resources || []).flatMap((g) => g.items));
const isText = (s) => typeof s === 'string' && s.trim().length > 0;
const isTextList = (arr) => Array.isArray(arr) && arr.length > 0 && arr.every(isText);

/** Every `url` / `urlEn` found anywhere inside a value. */
function collectUrls(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => collectUrls(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if ((k === 'url' || k === 'urlEn') && v != null) out.push(v);
      else collectUrls(v, out);
    }
  }
  return out;
}

/** null when `url` is an https URL on an AWS-owned host, otherwise what is wrong with it. */
function urlProblem(url) {
  if (typeof url !== 'string') return `not a string: ${JSON.stringify(url)}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return `not a URL: ${url}`;
  }
  if (parsed.protocol !== 'https:') return `not https: ${url}`;
  if (!AWS_HOSTS.has(parsed.host)) return `not an AWS-owned host: ${url}`;
  if (/\s/.test(url)) return `contains whitespace: ${url}`;
  return null;
}

test.describe('DVA-C03 exam data', () => {
  test('identifies the exam', () => {
    expect(DVA_C03.id).toBe('dva-c03');
    expect(DVA_C03.code).toBe('DVA-C03');
    expect(DVA_C03.shortLabel).toBe('DVA');
    expect(isText(DVA_C03.title)).toBe(true);
  });

  test('has the same shape as a current exam file (SAA-C03)', () => {
    expect(keysOf(DVA_C03)).toEqual(keysOf(SAA_C03));
    expect(DVA_C03.steps.map((s) => [s.id, keysOf(s)])).toEqual(SAA_C03.steps.map((s) => [s.id, keysOf(s)]));

    const refDomain = SAA_C03.domains[0];
    const refTask = refDomain.tasks[0];
    const refGroup = refTask.resources[0];
    // Items: five keys are required; nothing outside the keys SAA-C03 items use is allowed.
    const requiredItemKeys = ['title', 'titleEn', 'url', 'note', 'noteEn'];
    const allowedItemKeys = new Set([...tasksOf(SAA_C03).flatMap(taskItems), ...stepItems(SAA_C03)].flatMap((i) => Object.keys(i)));
    expect([...allowedItemKeys]).toEqual(expect.arrayContaining(requiredItemKeys));

    const problems = [];
    const checkGroup = (group, where) => {
      if (!sameKeys(group, refGroup)) problems.push(`${where}: group keys ${keysOf(group)}`);
      if (!Array.isArray(group.items) || group.items.length === 0) problems.push(`${where}: no items`);
      (group.items || []).forEach((item, i) => {
        for (const k of requiredItemKeys) if (!isText(item[k])) problems.push(`${where}[${i}]: missing ${k}`);
        for (const k of Object.keys(item)) if (!allowedItemKeys.has(k)) problems.push(`${where}[${i}]: unexpected key ${k}`);
      });
    };
    for (const d of DVA_C03.domains) {
      if (!sameKeys(d, refDomain)) problems.push(`domain ${d.id}: keys ${keysOf(d)}`);
      if (typeof d.id !== 'number') problems.push(`domain ${d.id}: id must be a number`);
      if (!/^#[0-9a-f]{6}$/i.test(d.color)) problems.push(`domain ${d.id}: color ${d.color}`);
      for (const t of d.tasks) {
        if (!sameKeys(t, refTask)) problems.push(`task ${t.id}: keys ${keysOf(t)}`);
        if (typeof t.id !== 'string' || !t.id.startsWith(`${d.id}.`)) problems.push(`task ${t.id}: does not belong to domain ${d.id}`);
        for (const g of t.resources) checkGroup(g, `task ${t.id} ${g.key}`);
      }
    }
    for (const s of DVA_C03.steps) for (const g of s.resources) checkGroup(g, `step ${s.id} ${g.key}`);
    expect(problems).toEqual([]);
  });

  test('domains match the official exam guide and the weights sum to 100', () => {
    expect(DVA_C03.domains.map(({ id, title, jpTitle, weight }) => ({ id, title, jpTitle, weight }))).toEqual(OFFICIAL_DOMAINS);
    expect(DVA_C03.domains.reduce((sum, d) => sum + d.weight, 0)).toBe(100);
    for (const d of DVA_C03.domains) {
      expect(isText(d.description), `domain ${d.id} description`).toBe(true);
      expect(isText(d.descriptionEn), `domain ${d.id} descriptionEn`).toBe(true);
    }
    // The roadmap step that summarises the exam lists the same names and weights.
    const summary = DVA_C03.steps.find((s) => Array.isArray(s.knowledgeEn));
    expect(summary.knowledgeEn).toEqual(OFFICIAL_DOMAINS.map((d) => `Domain ${d.id}: ${d.title} (${d.weight}%)`));
    expect(summary.knowledge).toEqual(OFFICIAL_DOMAINS.map((d) => `Domain ${d.id}: ${d.jpTitle}（${d.weight}%）`));
  });

  test('task ids are unique and match the official task statements', () => {
    const tasks = tasksOf(DVA_C03);
    const ids = tasks.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tasks.map((t) => [t.id, t.title])).toEqual(OFFICIAL_TASKS.map(([id, title]) => [id, title]));
  });

  test('every task carries the official statement and numbered skills in Japanese and English', () => {
    const skillCount = new Map(OFFICIAL_TASKS.map(([id, , n]) => [id, n]));
    const problems = [];
    for (const t of tasksOf(DVA_C03)) {
      const n = skillCount.get(t.id);
      if (!isText(t.jpTitle)) problems.push(`task ${t.id}: jpTitle is empty`);
      if (!isTextList(t.description) || !isTextList(t.descriptionEn)) {
        problems.push(`task ${t.id}: description / descriptionEn must be non-empty lists of text`);
        continue;
      }
      if (t.descriptionEn[0] !== `Task ${t.id}: ${t.title}`) problems.push(`task ${t.id}: descriptionEn[0] is "${t.descriptionEn[0]}"`);
      if (t.description[0] !== `タスク ${t.id}: ${t.jpTitle}`) problems.push(`task ${t.id}: description[0] is "${t.description[0]}"`);
      if (t.descriptionEn.length !== n + 1) problems.push(`task ${t.id}: ${t.descriptionEn.length - 1} English skills, the guide lists ${n}`);
      if (t.description.length !== n + 1) problems.push(`task ${t.id}: ${t.description.length - 1} Japanese skills, the guide lists ${n}`);
      t.descriptionEn.slice(1).forEach((line, i) => {
        if (!line.startsWith(`- Skill ${t.id}.${i + 1}: `)) problems.push(`task ${t.id}: English skill ${i + 1} is "${line}"`);
      });
      t.description.slice(1).forEach((line, i) => {
        if (!line.startsWith(`- スキル ${t.id}.${i + 1}: `)) problems.push(`task ${t.id}: Japanese skill ${i + 1} is "${line}"`);
      });
      if (!isTextList(t.knowledge) || !isTextList(t.knowledgeEn)) problems.push(`task ${t.id}: knowledge / knowledgeEn must be non-empty lists of text`);
      else if (t.knowledge.length !== t.knowledgeEn.length) problems.push(`task ${t.id}: knowledge (${t.knowledge.length}) and knowledgeEn (${t.knowledgeEn.length}) are not paired`);
    }
    expect(problems).toEqual([]);
  });

  test('every task has resources, at least one of them citable, and no URL twice', () => {
    const problems = [];
    for (const t of tasksOf(DVA_C03)) {
      const items = taskItems(t);
      if (items.length === 0) problems.push(`task ${t.id}: no resources`);
      // Black Belt videos are not cited in generated explanations, so a task needs something else too.
      const citable = t.resources.filter((g) => g.key !== 'blackbelts').flatMap((g) => g.items);
      if (citable.length === 0) problems.push(`task ${t.id}: no citable resource`);
      const urls = items.map((i) => i.url);
      for (const url of new Set(urls)) if (urls.filter((u) => u === url).length > 1) problems.push(`task ${t.id}: ${url} is listed twice`);
    }
    expect(problems).toEqual([]);
  });

  test('every URL is https on an AWS-owned host', () => {
    const urls = collectUrls(DVA_C03);
    expect(urls.length).toBeGreaterThan(100);
    expect(urls.map(urlProblem).filter(Boolean)).toEqual([]);
  });

  test('links the DVA-C03 exam guide in both languages and has no DVA-C02 leftovers', () => {
    const urls = collectUrls(DVA_C03.steps);
    expect(urls).toContain('https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03.html');
    expect(urls).toContain('https://docs.aws.amazon.com/ja_jp/aws-certification/latest/developer-associate-03/developer-associate-03.html');
    // The exam data never mentions the retired version (the migration map is where DVA-C02 is described).
    expect(JSON.stringify(DVA_C03)).not.toMatch(RETIRED_VERSION);
  });
});

test.describe('DVA-C03 case cards', () => {
  const ids = taskIds(DVA_C03);

  test('are valid, cover every task and meet the 1.5× unit requirement', () => {
    expect(CARDS_DVA_C03.examId).toBe('dva-c03');
    expect(validateCards(CARDS_DVA_C03, { taskIds: ids })).toEqual([]);

    const report = coverageReport(CARDS_DVA_C03, { questionCount: QUESTION_COUNT, taskIds: ids });
    expect(report.required).toBe(Math.ceil(QUESTION_COUNT * COVERAGE_FACTOR));
    expect(report.uncoveredTasks).toEqual([]);
    expect(report.tasksCovered).toBe(OFFICIAL_TASKS.length);
    expect(report.units).toBeGreaterThanOrEqual(report.required);
    expect(report.sufficient).toBe(true);
    expect(report.byKind.case).toBe(report.units);
  });

  test('every unit maps to DVA-C03 tasks and has distractor material', () => {
    const known = new Set(ids);
    const units = listUnits(CARDS_DVA_C03);
    const problems = [];
    for (const u of units) {
      if (u.tasks.length === 0) problems.push(`${u.id}: no tasks`);
      for (const t of u.tasks) if (!known.has(String(t))) problems.push(`${u.id}: unknown task ${t}`);
      if (!isText(u.detail.why)) problems.push(`${u.id}: no why`);
      if (!u.detail.rejected.length) problems.push(`${u.id}: no rejected alternatives`);
      for (const r of u.detail.rejected) if (!isText(r.option) || !isText(r.why)) problems.push(`${u.id}: a rejected alternative needs option and why`);
    }
    expect(problems).toEqual([]);
    // Task 2.3 is new in DVA-C03, so no re-mapped card can cover it: it needs cards of its own.
    expect(units.filter((u) => u.tasks.includes('2.3')).length).toBeGreaterThanOrEqual(5);
  });

  test('card-level tasks agree with the tasks of the decisions', () => {
    // The card-level list is what a decision without its own `tasks` inherits, and what a reader
    // sees first: a re-mapping that updates one level but not the other must not go unnoticed.
    const problems = [];
    for (const card of CARDS_DVA_C03.cards) {
      const declared = new Set(card.tasks || []);
      const own = card.decisions.map((d) => d.tasks).filter(Array.isArray);
      const used = new Set(own.flat());
      for (const t of used) if (!declared.has(t)) problems.push(`${card.id}: a decision uses task ${t}, which the card does not list`);
      if (own.length === card.decisions.length) {
        for (const t of declared) if (!used.has(t)) problems.push(`${card.id}: the card lists task ${t}, which no decision uses`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('every source is an AWS page with a verification date, and nothing refers to DVA-C02', () => {
    const problems = [];
    for (const card of CARDS_DVA_C03.cards) {
      const p = urlProblem(card.source.url);
      if (p) problems.push(`${card.id}: source ${p}`);
      if (!isText(card.source.title)) problems.push(`${card.id}: source title is empty`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(card.source.verifiedAt)) problems.push(`${card.id}: verifiedAt ${card.source.verifiedAt}`);
    }
    expect(problems).toEqual([]);
    const urls = CARDS_DVA_C03.cards.map((c) => c.source.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(JSON.stringify(CARDS_DVA_C03)).not.toMatch(RETIRED_VERSION);
  });
});

test.describe('DVA-C02 → DVA-C03 migration map', () => {
  const newIds = taskIds(DVA_C03);
  const newDomainIds = DVA_C03.domains.map((d) => String(d.id));

  test('has the agreed shape and identifies both exams', () => {
    expect(keysOf(MIGRATION)).toEqual(['addedTasks', 'domainMap', 'effectiveDate', 'fromExamId', 'removedTasks', 'taskMap', 'toExamId']);
    expect(MIGRATION.fromExamId).toBe('dva-c02');
    expect(MIGRATION.toExamId).toBe(DVA_C03.id);
    expect(MIGRATION.effectiveDate).toBe('2026-12-01');
  });

  test('covers every DVA-C02 task and only targets DVA-C03 tasks', () => {
    expect(Object.keys(MIGRATION.taskMap)).toEqual(DVA_C02_TASK_IDS);
    const problems = [];
    for (const [oldId, targets] of Object.entries(MIGRATION.taskMap)) {
      if (!Array.isArray(targets)) {
        problems.push(`taskMap[${oldId}] is not a list`);
        continue;
      }
      if (new Set(targets).size !== targets.length) problems.push(`taskMap[${oldId}] repeats a target`);
      for (const t of targets) if (!newIds.includes(t)) problems.push(`taskMap[${oldId}] → unknown task ${t}`);
    }
    expect(problems).toEqual([]);
  });

  test('removedTasks and addedTasks follow from the task map', () => {
    const removed = Object.entries(MIGRATION.taskMap).filter(([, targets]) => targets.length === 0).map(([oldId]) => oldId);
    expect(MIGRATION.removedTasks).toEqual(removed);
    // Every new task is either a migration target or declared as added — never both, never neither.
    const targeted = new Set(Object.values(MIGRATION.taskMap).flat());
    expect(MIGRATION.addedTasks).toEqual(newIds.filter((id) => !targeted.has(id)));
  });

  test('old 2.3 / 3.3 / 3.4 do not keep their numbers (same id, different task)', () => {
    // Old 2.3 (sensitive data) merged into new 2.2; new 2.3 (AI security) is a new task.
    expect(MIGRATION.taskMap['2.3']).toEqual(['2.2']);
    expect(MIGRATION.addedTasks).toContain('2.3');
    // Old 3.3 (automate deployment testing) is primarily new 3.2; old 3.4 (CI/CD) is primarily new 3.3.
    expect(MIGRATION.taskMap['3.3'][0]).toBe('3.2');
    expect(MIGRATION.taskMap['3.4'][0]).toBe('3.3');
  });

  test('domainMap is the task map seen at domain level', () => {
    const derived = {};
    for (const [oldId, targets] of Object.entries(MIGRATION.taskMap)) {
      const oldDomain = oldId.split('.')[0];
      derived[oldDomain] = derived[oldDomain] || [];
      for (const t of targets) {
        const d = t.split('.')[0];
        if (!derived[oldDomain].includes(d)) derived[oldDomain].push(d);
      }
    }
    expect(MIGRATION.domainMap).toEqual(derived);
    for (const targets of Object.values(MIGRATION.domainMap)) for (const d of targets) expect(newDomainIds).toContain(d);
  });
});
