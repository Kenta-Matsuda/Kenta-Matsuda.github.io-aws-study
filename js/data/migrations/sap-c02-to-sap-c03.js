/**
 * SAP-C02 → SAP-C03 migration map.
 *
 * AWS replaced SAP-C02 with SAP-C03 on 2026-11-17 (the last day to take
 * SAP-C02 was 2026-11-16). The exam went from 4 domains / 20 tasks to
 * 5 domains / 21 tasks and most content was regrouped, so one SAP-C02 task
 * usually corresponds to several SAP-C03 tasks. This map lets callers carry
 * anything keyed by an SAP-C02 domain or task id (progress, weak-area stats,
 * saved questions) over to SAP-C03.
 *
 * Source: "Comparison of SAP-C02 and SAP-C03" in the official exam guide
 * https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html
 * Its "Recategorizations of content" section lists, per SAP-C03 task, the
 * SAP-C02 tasks whose content was consolidated into it. Every pair listed
 * there is in taskMap ("official" in the line comments). The page does not
 * mention SAP-C02 tasks 2.3, 3.4, 4.1 and 4.3 at all, and it covers only part
 * of several other tasks, so the remaining targets were added by topic from
 * the task statements of both guides ("by topic" in the line comments).
 *
 * Semantics:
 * - Keys are SAP-C02 ids, values are SAP-C03 ids, MOST RELEVANT FIRST. Use
 *   values[0] when a single target is needed.
 * - Every id is a string. Domain ids in js/data/<exam>.js are numbers, so
 *   compare with String(domain.id).
 * - The relation is many-to-many. It says "content of this old task is now
 *   tested under these new tasks"; it is not a weighting, so do not split
 *   scores or counts evenly across the targets.
 * - domainMap is derived from taskMap: the SAP-C03 domains that the old
 *   domain's tasks map to, ordered by how many of those tasks have their first
 *   target in the domain, then by the total number of targets, then by number.
 * - removedTasks: SAP-C02 task ids with no SAP-C03 counterpart. There are none:
 *   the official page lists three removed topics ("Application upgrade path"
 *   and "Delegating to AWS" in C02 Domain 2 Task 1, "Migration-tool security"
 *   in C02 Domain 4 Task 2) but no removed task.
 * - addedTasks: SAP-C03 task ids that no SAP-C02 task maps to (new topics):
 *   1.2 Integrate AI and ML services into architectures, and
 *   2.5 Design security and responsible AI controls.
 *
 * Machine-prepared best fit; the "by topic" targets and the ordering are
 * judgment calls. See docs/issues/sap-c03-migration.md.
 */
export const MIGRATION_SAP_C02_TO_C03 = {
  fromExamId: 'sap-c02',
  toExamId: 'sap-c03',
  effectiveDate: '2026-11-17',
  domainMap: {
    '1': ['2', '1', '3', '4', '5'],
    '2': ['3', '4', '1', '5', '2'],
    '3': ['3', '4', '5', '2', '1'],
    '4': ['4', '1'],
  },
  taskMap: {
    // C02 Domain 1: Design Solutions for Organizational Complexity
    '1.1': ['1.4', '1.3'], // official: 1.4 / by topic: 1.3 (hybrid connectivity)
    '1.2': ['2.1', '2.2', '1.4', '2.3'], // official: 2.1, 2.2, 1.4 / by topic: 2.3 (centralized security events and auditing)
    '1.3': ['4.2', '4.3', '3.4', '5.4'], // official: 3.4 (backup retention) / by topic: 4.2, 4.3 (DR, resilience), 5.4 (automatic recovery)
    '1.4': ['2.3', '5.3', '5.1', '1.1', '4.3'], // official: all five
    '1.5': ['3.3', '3.1', '3.4'], // official: 3.3 / by topic: 3.1 (purchase options), 3.4 (storage costs)
    // C02 Domain 2: Design for New Solutions
    '2.1': ['5.2', '5.1'], // official: both
    '2.2': ['4.2', '4.3'], // official: 4.2 / by topic: 4.3 (business continuity)
    '2.3': ['1.4', '2.2', '2.1', '2.3'], // by topic only (network security, encryption, least privilege, patching)
    '2.4': ['4.3', '1.1', '5.4', '1.5', '1.4'], // official: 1.1, 5.4, 1.5 / by topic: 4.3 (resilient architectures), 1.4 (DNS routing)
    '2.5': ['3.1', '1.5', '1.1'], // official: 3.1 (rightsizing and scaling) / by topic: 1.5 (storage, databases, caching), 1.1 (compute, edge)
    '2.6': ['3.1', '3.2', '3.4', '3.3'], // official: 3.1, 3.2, 3.4 / by topic: 3.3 (cost visibility)
    // C02 Domain 3: Continuous Improvement for Existing Solutions
    '3.1': ['5.3', '5.4', '4.3', '4.2'], // official: all four
    '3.2': ['2.3', '2.4', '5.1', '4.3'], // official: all four
    '3.3': ['3.2', '1.1', '5.3', '1.5', '3.1'], // official: 3.2, 1.1, 5.3 / by topic: 1.5 (caching, databases), 3.1 (rightsizing)
    '3.4': ['4.3', '5.4', '4.2', '1.5'], // by topic only (resilience, self-healing, DR, database high availability)
    '3.5': ['3.3', '3.4', '3.1', '3.2'], // official: 3.3, 3.4 / by topic: 3.1 (rightsizing, purchase options), 3.2 (data transfer costs)
    // C02 Domain 4: Accelerate Workload Migration and Modernization
    '4.1': ['4.1'], // by topic only (discovery, portfolio assessment, wave planning)
    '4.2': ['4.1', '1.3'], // official: both
    '4.3': ['4.1', '1.5', '1.1'], // by topic only (replatforming; storage and database selection; compute and containers)
    '4.4': ['4.1', '1.1', '1.3'], // official: all three
  },
  removedTasks: [],
  addedTasks: ['1.2', '2.5'],
};
