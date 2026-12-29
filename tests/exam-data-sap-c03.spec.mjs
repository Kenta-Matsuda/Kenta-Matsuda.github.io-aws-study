import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SAP_C03 } from '../js/data/sap-c03.js';
import { DOP_C02 } from '../js/data/dop-c02.js';
import { CARDS_SAP_C03 } from '../js/data/cards/sap-c03.js';
import { MIGRATION_SAP_C02_TO_C03 } from '../js/data/migrations/sap-c02-to-sap-c03.js';
import { listUnits, validateCards, coverageReport, indexUnitsByTask, COVERAGE_FACTOR } from '../js/cards.js';

/**
 * SAP-C03 content migration (docs/issues/sap-c03-migration.md): the exam data,
 * its case cards and the SAP-C02 → SAP-C03 migration map. Pure logic — no
 * browser, no network, no clock.
 *
 * The oracles below were transcribed from the official exam guide, not from
 * the data files they check:
 * https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html
 */

// Content domains: [task id, official English title, official Japanese title, number of skills].
const OFFICIAL_DOMAINS = [
  { id: 1, weight: 25, title: 'Architecture Design and Implementation Built for the Cloud', jpTitle: 'クラウド向けに構築されたアーキテクチャの設計と実装', tasks: [
    ['1.1', 'Design architectures built for the cloud.', 'クラウド向けに構築されたアーキテクチャを設計する。', 13],
    ['1.2', 'Integrate AI and ML services into architectures.', 'AI サービスと ML サービスをアーキテクチャに統合する。', 4],
    ['1.3', 'Design hybrid cloud integration patterns.', 'ハイブリッドクラウド統合パターンを設計する。', 5],
    ['1.4', 'Design network architectures.', 'ネットワークアーキテクチャを設計する。', 5],
    ['1.5', 'Design data, storage, and database architectures.', 'データ、ストレージ、データベースアーキテクチャを設計する。', 7],
  ] },
  { id: 2, weight: 25, title: 'Security, Compliance, and Governance', jpTitle: 'セキュリティ、コンプライアンス、ガバナンス', tasks: [
    ['2.1', 'Design identity security architectures.', 'アイデンティティセキュリティアーキテクチャを設計する。', 5],
    ['2.2', 'Design solutions to implement encryption and key management strategies.', '暗号化とキー管理戦略を実装するためのソリューションを設計する。', 4],
    ['2.3', 'Design multi-account governance and compliance solutions.', 'マルチアカウントのガバナンスとコンプライアンスのソリューションを設計する。', 6],
    ['2.4', 'Design architectures to meet compliance requirements.', 'コンプライアンス要件を満たすアーキテクチャを設計する。', 6],
    ['2.5', 'Design security and responsible AI controls.', 'セキュリティと責任ある AI コントロールを設計する。', 3],
  ] },
  { id: 3, weight: 15, title: 'Cost-Optimized Architecture Design', jpTitle: 'コストを最適化したアーキテクチャの設計', tasks: [
    ['3.1', 'Design architectures based on AWS pricing models.', 'AWS 料金モデルに基づいてアーキテクチャを設計する。', 4],
    ['3.2', 'Optimize data transfer and network costs.', 'データ転送とネットワークコストを最適化する。', 5],
    ['3.3', 'Design cost allocation and visibility solutions.', 'コスト配分と可視化ソリューションを設計する。', 5],
    ['3.4', 'Optimize storage and database costs.', 'ストレージとデータベースのコストを最適化する。', 5],
  ] },
  { id: 4, weight: 15, title: 'Resilience, Migration, and Business Continuity', jpTitle: '回復力、移行、事業の継続性', tasks: [
    ['4.1', 'Design migration strategies by using AWS frameworks.', 'AWS のフレームワークを使用して移行戦略を設計する。', 6],
    ['4.2', 'Design disaster recovery architectures.', 'ディザスタリカバリアーキテクチャを設計する。', 6],
    ['4.3', 'Design solutions to meet business continuity and resiliency requirements.', '事業の継続性と回復力の要件を満たすソリューションを設計する。', 5],
  ] },
  { id: 5, weight: 20, title: 'Operational Excellence and Automation', jpTitle: '運用上の優秀性とオートメーション', tasks: [
    ['5.1', 'Design infrastructure as code.', 'Infrastructure as Code を設計する。', 4],
    ['5.2', 'Design CI/CD and DevSecOps pipelines.', 'CI/CD パイプラインと DevSecOps パイプラインを設計する。', 5],
    ['5.3', 'Design observability and monitoring solutions.', 'オブザーバビリティとモニタリングソリューションを設計する。', 7],
    ['5.4', 'Design operational automation and resilient systems.', '運用のオートメーションとレジリエントなシステムを設計する。', 5],
  ] },
];
const OFFICIAL_TASK_IDS = OFFICIAL_DOMAINS.flatMap((d) => d.tasks.map((t) => t[0]));

// The exam has 65 scored + 10 unscored questions (exam guide), so a full mock is 75 questions.
const QUESTION_COUNT = 75;

// Fixture: the task ids of the retired SAP-C02 guide (4 domains, 20 tasks). Hard-coded on
// purpose — the SAP-C02 data files are removed once SAP-C03 is wired in.
const SAP_C02_TASK_IDS = [
  '1.1', '1.2', '1.3', '1.4', '1.5',
  '2.1', '2.2', '2.3', '2.4', '2.5', '2.6',
  '3.1', '3.2', '3.3', '3.4', '3.5',
  '4.1', '4.2', '4.3', '4.4',
];
const SAP_C02_DOMAIN_IDS = ['1', '2', '3', '4'];

// "Recategorizations of content for SAP-C03" in the official comparison page:
// SAP-C03 task ← the SAP-C02 tasks whose content was consolidated into it.
// https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html
const OFFICIAL_RECATEGORIZATION = {
  '1.1': ['1.4', '2.4', '3.3', '4.4'],
  '1.3': ['4.2', '4.4'],
  '1.4': ['1.1', '1.2'],
  '1.5': ['2.4'],
  '2.1': ['1.2'],
  '2.2': ['1.2'],
  '2.3': ['1.4', '3.2'],
  '2.4': ['3.2'],
  '3.1': ['2.5', '2.6'],
  '3.2': ['2.6', '3.3'],
  '3.3': ['1.5', '3.5'],
  '3.4': ['1.3', '2.6', '3.5'],
  '4.1': ['4.2', '4.4'],
  '4.2': ['2.2', '3.1'],
  '4.3': ['1.4', '3.1', '3.2'],
  '5.1': ['1.4', '2.1', '3.2'],
  '5.2': ['2.1'],
  '5.3': ['1.4', '3.1', '3.3'],
  '5.4': ['2.4', '3.1'],
};

// Hosts owned by AWS that study resources and card sources may link to.
const AWS_HOSTS = new Set(['aws.amazon.com', 'docs.aws.amazon.com', 'repost.aws', 'builder.aws.com', 'skillbuilder.aws', 'www.aws.training']);

const OLD_EXAM = /sap[-_ ]?c02/i;
const tasksOf = (exam) => exam.domains.flatMap((d) => d.tasks);
const taskIds = (exam) => tasksOf(exam).map((t) => String(t.id));
const taskItems = (exam) => tasksOf(exam).flatMap((t) => t.resources.flatMap((g) => g.items));
const stepItems = (exam) => exam.steps.flatMap((s) => (s.resources || []).flatMap((g) => g.items));
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isTextList = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);
const sourceOf = (relPath) => readFileSync(new URL(relPath, import.meta.url), 'utf8');

test.describe('SAP-C03 exam data', () => {
  test('identifies itself as SAP-C03 and links the SAP-C03 exam guide', () => {
    expect(SAP_C03.id).toBe('sap-c03');
    expect(SAP_C03.code).toBe('SAP-C03');
    const urls = [...stepItems(SAP_C03), ...taskItems(SAP_C03)].flatMap((it) => [it.url, it.urlEn].filter(Boolean));
    expect(urls.filter((u) => u.includes('solutions-architect-professional-02'))).toEqual([]);
    expect(urls.some((u) => u.includes('/ja_jp/aws-certification/latest/solutions-architect-professional-03/'))).toBe(true);
    expect(urls.some((u) => u.includes('docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/'))).toBe(true);
  });

  test('has the same shape as the other exam data files (reference: DOP-C02)', () => {
    const REF = DOP_C02;
    expect(Object.keys(SAP_C03)).toEqual(Object.keys(REF));
    for (const k of ['id', 'code', 'shortLabel', 'title', 'subtitle', 'subtitleEn']) expect(isText(SAP_C03[k]), k).toBe(true);

    // Study steps: same ids, same keys per step, same resource groups per step.
    expect(SAP_C03.steps.map((s) => s.id)).toEqual(REF.steps.map((s) => s.id));
    SAP_C03.steps.forEach((step, i) => {
      expect(Object.keys(step), `step ${step.id}`).toEqual(Object.keys(REF.steps[i]));
      expect(step.resources.map((g) => g.key), `step ${step.id} groups`).toEqual(REF.steps[i].resources.map((g) => g.key));
      expect(isText(step.title) && isText(step.jpTitle), `step ${step.id} titles`).toBe(true);
      expect(isTextList(step.description) && isTextList(step.descriptionEn), `step ${step.id} description`).toBe(true);
    });

    // Domains and tasks: identical key sets (and key order), same id types.
    const refDomain = REF.domains[0];
    const refTask = refDomain.tasks[0];
    for (const d of SAP_C03.domains) {
      expect(Object.keys(d), `domain ${d.id}`).toEqual(Object.keys(refDomain));
      expect(typeof d.id).toBe(typeof refDomain.id);
      expect(Number.isInteger(d.weight)).toBe(true);
      expect(d.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(isText(d.description) && isText(d.descriptionEn), `domain ${d.id} description`).toBe(true);
      for (const t of d.tasks) {
        expect(Object.keys(t), `task ${t.id}`).toEqual(Object.keys(refTask));
        expect(typeof t.id).toBe(typeof refTask.id);
      }
    }

    // Resource groups: identical keys, and a group kind looks the same as in the reference exam.
    const groupsOf = (exam) => [...exam.steps.flatMap((s) => (s.resources || []).map((g) => ['step', g])), ...tasksOf(exam).flatMap((t) => t.resources.map((g) => ['task', g]))];
    const refGroupKeys = Object.keys(refTask.resources[0]);
    const refLook = new Map(groupsOf(REF).map(([where, g]) => [`${where}:${g.key}`, [g.label, g.labelEn, g.iconClass, g.iconColorClass]]));
    const groupProblems = [];
    for (const [where, g] of groupsOf(SAP_C03)) {
      const look = refLook.get(`${where}:${g.key}`);
      if (Object.keys(g).join() !== refGroupKeys.join()) groupProblems.push(`${where} group "${g.key}": keys ${Object.keys(g)}`);
      if (!look) groupProblems.push(`unknown ${where} resource group "${g.key}"`);
      else if ([g.label, g.labelEn, g.iconClass, g.iconColorClass].join('|') !== look.join('|')) groupProblems.push(`${where} group "${g.key}" looks different from the reference exam`);
      if (!Array.isArray(g.items) || g.items.length === 0) groupProblems.push(`${where} group "${g.key}" is empty`);
    }
    expect(groupProblems).toEqual([]);

    // Resource items: the keys every reference item has are required, nothing outside the reference's keys is allowed.
    const refItems = [...stepItems(REF), ...taskItems(REF)];
    const required = Object.keys(refItems[0]).filter((k) => refItems.every((it) => k in it));
    const allowed = new Set(refItems.flatMap((it) => Object.keys(it)));
    expect(required).toEqual(['title', 'titleEn', 'url', 'note', 'noteEn']);
    const itemProblems = [];
    for (const it of [...stepItems(SAP_C03), ...taskItems(SAP_C03)]) {
      for (const k of required) if (!isText(it[k])) itemProblems.push(`${it.url}: missing ${k}`);
      for (const k of Object.keys(it)) if (!allowed.has(k)) itemProblems.push(`${it.url}: unknown key ${k}`);
      if ('urlEn' in it && !isText(it.urlEn)) itemProblems.push(`${it.url}: empty urlEn`);
      if ('level' in it && !/^Level [1-4]00$/.test(it.level)) itemProblems.push(`${it.url}: level "${it.level}"`);
      if ('recommend' in it && it.recommend !== true) itemProblems.push(`${it.url}: recommend must be true when present`);
    }
    expect(itemProblems).toEqual([]);
  });

  test('has the 5 official domains with the official names and weights (sum 100)', () => {
    expect(SAP_C03.domains.map((d) => d.id)).toEqual(OFFICIAL_DOMAINS.map((d) => d.id));
    expect(SAP_C03.domains.map((d) => d.title)).toEqual(OFFICIAL_DOMAINS.map((d) => d.title));
    expect(SAP_C03.domains.map((d) => d.jpTitle)).toEqual(OFFICIAL_DOMAINS.map((d) => d.jpTitle));
    expect(SAP_C03.domains.map((d) => d.weight)).toEqual(OFFICIAL_DOMAINS.map((d) => d.weight));
    expect(SAP_C03.domains.reduce((sum, d) => sum + d.weight, 0)).toBe(100);
    expect(new Set(SAP_C03.domains.map((d) => d.color)).size).toBe(SAP_C03.domains.length);
  });

  test('task ids are unique and match the official list, with the official titles', () => {
    const ids = taskIds(SAP_C03);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(OFFICIAL_TASK_IDS);
    expect(ids).toHaveLength(21);
    SAP_C03.domains.forEach((d, i) => {
      expect(d.tasks.map((t) => [t.id, t.title, t.jpTitle])).toEqual(OFFICIAL_DOMAINS[i].tasks.map(([id, title, jpTitle]) => [id, title, jpTitle]));
      // A task belongs to the domain its id says.
      for (const t of d.tasks) expect(t.id.startsWith(`${d.id}.`)).toBe(true);
    });
  });

  test('every task has the official skills in both languages, knowledge lists and resources', () => {
    const officialSkills = new Map(OFFICIAL_DOMAINS.flatMap((d) => d.tasks.map(([id, , , skills]) => [id, skills])));
    const problems = [];
    for (const t of tasksOf(SAP_C03)) {
      const n = officialSkills.get(t.id);
      // Line 0 is the task statement, then one line per official skill, numbered like the guide.
      if (t.description[0] !== `タスク ${t.id}: ${t.jpTitle}`) problems.push(`task ${t.id}: description[0]`);
      if (t.descriptionEn[0] !== `Task ${t.id}: ${t.title}`) problems.push(`task ${t.id}: descriptionEn[0]`);
      if (t.description.length !== n + 1) problems.push(`task ${t.id}: ${t.description.length - 1} ja skills, official ${n}`);
      if (t.descriptionEn.length !== n + 1) problems.push(`task ${t.id}: ${t.descriptionEn.length - 1} en skills, official ${n}`);
      for (let k = 1; k <= n; k++) {
        const ja = `- スキル ${t.id}.${k}: `;
        const en = `- Skill ${t.id}.${k}: `;
        if (!(t.description[k] || '').startsWith(ja) || t.description[k].length <= ja.length + 5) problems.push(`task ${t.id}: ja skill ${k}`);
        if (!(t.descriptionEn[k] || '').startsWith(en) || t.descriptionEn[k].length <= en.length + 10) problems.push(`task ${t.id}: en skill ${k}`);
      }
      if (!isTextList(t.knowledge) || !isTextList(t.knowledgeEn)) problems.push(`task ${t.id}: empty knowledge list`);
      else if (t.knowledge.length !== t.knowledgeEn.length) problems.push(`task ${t.id}: knowledge / knowledgeEn differ in length`);

      // Resources: at least 1 item is mandatory; the maintainer principle is 3+ items from 2+ kinds.
      const items = t.resources.flatMap((g) => g.items);
      if (items.length < 3) problems.push(`task ${t.id}: only ${items.length} resource items`);
      if (t.resources.length < 2) problems.push(`task ${t.id}: only ${t.resources.length} resource kind`);
      if (new Set(t.resources.map((g) => g.key)).size !== t.resources.length) problems.push(`task ${t.id}: a resource group appears twice`);
      const urls = items.map((it) => it.url);
      if (new Set(urls).size !== urls.length) problems.push(`task ${t.id}: duplicate url`);
    }
    expect(problems).toEqual([]);
  });

  test('every URL is https on an AWS-owned host', () => {
    const urls = [
      ...[...stepItems(SAP_C03), ...taskItems(SAP_C03)].flatMap((it) => [it.url, it.urlEn].filter((u) => u !== undefined)),
      ...CARDS_SAP_C03.cards.map((c) => c.source.url),
    ];
    expect(urls.length).toBeGreaterThan(300);
    const bad = urls.filter((u) => {
      try {
        const parsed = new URL(u);
        return parsed.protocol !== 'https:' || !AWS_HOSTS.has(parsed.host) || parsed.username !== '' || parsed.password !== '';
      } catch {
        return true;
      }
    });
    expect(bad).toEqual([]);
  });

  test('no leftover SAP-C02 strings outside the notes that describe the migration', () => {
    // The exam data: nothing at all, in code or comments.
    expect(sourceOf('../js/data/sap-c03.js').split('\n').filter((l) => OLD_EXAM.test(l))).toEqual([]);
    expect(OLD_EXAM.test(JSON.stringify(SAP_C03))).toBe(false);
    // The cards: only the file's header comment may explain where the cards came from.
    const cardsSource = sourceOf('../js/data/cards/sap-c03.js');
    const headerEnd = cardsSource.indexOf('*/');
    expect(cardsSource.startsWith('/**') && headerEnd > 0).toBe(true);
    expect(cardsSource.slice(headerEnd).split('\n').filter((l) => OLD_EXAM.test(l))).toEqual([]);
    expect(OLD_EXAM.test(JSON.stringify(CARDS_SAP_C03))).toBe(false);
  });
});

test.describe('SAP-C03 cards', () => {
  test('are valid, cover every task and meet the 1.5× unit requirement for a 75-question mock', () => {
    expect(CARDS_SAP_C03.examId).toBe(SAP_C03.id);
    expect(validateCards(CARDS_SAP_C03, { taskIds: taskIds(SAP_C03) })).toEqual([]);
    const report = coverageReport(CARDS_SAP_C03, { questionCount: QUESTION_COUNT, taskIds: taskIds(SAP_C03) });
    expect(report.required).toBe(Math.ceil(QUESTION_COUNT * COVERAGE_FACTOR));
    expect(report.required).toBe(113);
    expect(report.uncoveredTasks).toEqual([]);
    expect(report.tasksCovered).toBe(21);
    expect(report.units).toBeGreaterThanOrEqual(report.required);
    expect(report.sufficient).toBe(true);
    expect(report.byKind.case).toBe(report.units);
  });

  test('every decision unit carries distractor material, a professional level and a dated source', () => {
    const ids = CARDS_SAP_C03.cards.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const card of CARDS_SAP_C03.cards) {
      expect(card.id).toMatch(/^sap-case-[a-z0-9-]+$/);
      expect(isText(card.source.title), `${card.id} source.title`).toBe(true);
      expect(card.source.verifiedAt, `${card.id} verifiedAt`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(card.tasks.length, `${card.id} tasks`).toBeGreaterThan(0);
      expect(new Set(card.decisions.map((d) => d.id)).size).toBe(card.decisions.length);
    }
    const problems = [];
    for (const u of listUnits(CARDS_SAP_C03)) {
      if (u.kind !== 'case') problems.push(`${u.id}: kind ${u.kind}`);
      if (u.level !== 'professional') problems.push(`${u.id}: level ${u.level}`);
      if (!u.detail.rejected.length) problems.push(`${u.id}: no rejected alternatives`);
      if (!u.detail.rejected.every((r) => isText(r.option) && isText(r.why))) problems.push(`${u.id}: a rejected alternative lacks option / why`);
      if (!isText(u.detail.chosen) || !isText(u.detail.why)) problems.push(`${u.id}: missing chosen / why`);
      if (new Set(u.tasks).size !== u.tasks.length) problems.push(`${u.id}: repeats a task`);
    }
    expect(problems).toEqual([]);
  });

  test('the topics that are new in SAP-C03 (tasks 1.2 and 2.5) have their own decision units', () => {
    const unitsByTask = indexUnitsByTask(listUnits(CARDS_SAP_C03));
    expect(MIGRATION_SAP_C02_TO_C03.addedTasks).toEqual(['1.2', '2.5']);
    for (const id of MIGRATION_SAP_C02_TO_C03.addedTasks) {
      const units = unitsByTask.get(id) || [];
      // New topics cannot be covered by carried-over cards alone: count the units whose card
      // was mined after SAP-C03 launched.
      const fresh = units.filter((u) => u.card.source.verifiedAt >= MIGRATION_SAP_C02_TO_C03.effectiveDate);
      expect(fresh.length, `task ${id} units mined for SAP-C03`).toBeGreaterThanOrEqual(4);
    }
  });
});

test.describe('SAP-C02 → SAP-C03 migration map', () => {
  const M = MIGRATION_SAP_C02_TO_C03;
  const newTaskIds = taskIds(SAP_C03);
  const newDomainIds = SAP_C03.domains.map((d) => String(d.id));

  test('has the agreed shape', () => {
    expect(Object.keys(M)).toEqual(['fromExamId', 'toExamId', 'effectiveDate', 'domainMap', 'taskMap', 'removedTasks', 'addedTasks']);
    expect(M.fromExamId).toBe('sap-c02');
    expect(M.toExamId).toBe(SAP_C03.id);
    expect(M.effectiveDate).toBe('2026-11-17');
    expect(Array.isArray(M.removedTasks)).toBe(true);
    expect(Array.isArray(M.addedTasks)).toBe(true);
  });

  test('covers every SAP-C02 task id and only targets existing SAP-C03 task ids', () => {
    expect(Object.keys(M.taskMap)).toEqual(SAP_C02_TASK_IDS);
    for (const [oldId, targets] of Object.entries(M.taskMap)) {
      expect(Array.isArray(targets), oldId).toBe(true);
      expect(targets.filter((t) => !newTaskIds.includes(t)), `${oldId} targets an unknown task`).toEqual([]);
      expect(new Set(targets).size, `${oldId} repeats a target`).toBe(targets.length);
      // An old task either has targets or is listed as removed — never both, never neither.
      expect(targets.length === 0, oldId).toBe(M.removedTasks.includes(oldId));
    }
    expect(M.removedTasks.filter((id) => !SAP_C02_TASK_IDS.includes(id))).toEqual([]);
    // addedTasks are exactly the new tasks nothing maps to.
    const targeted = new Set(Object.values(M.taskMap).flat());
    expect(M.addedTasks).toEqual(newTaskIds.filter((id) => !targeted.has(id)));
  });

  test('contains every pair of the official recategorization list', () => {
    const missing = [];
    for (const [newId, oldIds] of Object.entries(OFFICIAL_RECATEGORIZATION)) {
      expect(newTaskIds).toContain(newId);
      for (const oldId of oldIds) if (!(M.taskMap[oldId] || []).includes(newId)) missing.push(`${oldId} → ${newId}`);
    }
    expect(missing).toEqual([]);
    // The official list names no source for the two new tasks.
    for (const id of M.addedTasks) expect(Object.keys(OFFICIAL_RECATEGORIZATION)).not.toContain(id);
  });

  test('domainMap uses string ids and is consistent with taskMap', () => {
    expect(Object.keys(M.domainMap)).toEqual(SAP_C02_DOMAIN_IDS);
    for (const [oldDomain, targets] of Object.entries(M.domainMap)) {
      expect(targets.every((d) => typeof d === 'string' && newDomainIds.includes(d)), `domain ${oldDomain}`).toBe(true);
      expect(new Set(targets).size).toBe(targets.length);
      const fromTasks = new Set(Object.entries(M.taskMap).filter(([oldId]) => oldId.startsWith(`${oldDomain}.`)).flatMap(([, ts]) => ts.map((t) => t.split('.')[0])));
      expect([...targets].sort()).toEqual([...fromTasks].sort());
    }
  });
});
