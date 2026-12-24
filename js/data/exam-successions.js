/**
 * exam-successions.js — 受験できなくなった旧バージョンの試験と、その後継の一覧。
 *
 * 試験 ID を切り替えた（旧バージョンの学習データをサイトから外した）ものだけを載せる。
 * ここに載っている旧 ID は、
 *   - URL（`#sap-c02` など）で開かれたら後継の試験へ案内し（js/exams.js）、
 *   - 端末内の学習記録（クイズ履歴・受験予定日・復習の予定・保存した問題セット）を
 *     後継の試験 ID へ引き継ぐ（js/examMigration.js / js/examSets.js）。
 *
 * 各エントリは js/data/migrations/<旧>-to-<新>.js の対応表そのもの:
 *   { fromExamId, toExamId, effectiveDate, domainMap, taskMap, removedTasks, addedTasks }
 * taskMap / domainMap は「旧 ID → 後継の ID の配列（近い順）」。記録は先頭へ移す。
 *
 * 改定が発表されただけの試験（旧バージョンをまだ受験できる試験）はここに載せず、
 * js/data/exam-lifecycle.js にお知らせを書く。切り替えの手順は
 * docs/issues/exam-version-lifecycle.md を参照。
 */

import { MIGRATION_SAP_C02_TO_C03 } from './migrations/sap-c02-to-sap-c03.js';
import { MIGRATION_DVA_C02_TO_C03 } from './migrations/dva-c02-to-dva-c03.js';

export const EXAM_SUCCESSIONS = Object.freeze([
  MIGRATION_SAP_C02_TO_C03,
  MIGRATION_DVA_C02_TO_C03,
]);
