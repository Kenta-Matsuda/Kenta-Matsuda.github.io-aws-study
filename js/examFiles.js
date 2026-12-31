/**
 * examFiles.js — 試験の教材データ（js/data/<試験>.js）を、必要になったときに読み込む。
 *
 * 全試験ぶんで圧縮後 約 600 KB あり、最初にまとめて読むと操作できるまでが遅くなるため（#277）。
 * 並び順は ALL_EXAMS（js/exams.js）の順になる。試験を足したら
 * `node scripts/sync-exam-outlines.mjs` で一覧も作り直す。
 */
export const EXAM_FILES = {
  'clf-c02': () => import('./data/clf-c02.js'),
  'aif-c01': () => import('./data/aif-c01.js'),
  'saa-c03': () => import('./data/saa-c03.js'),
  'sap-c03': () => import('./data/sap-c03.js'),
  'ans-c01': () => import('./data/ans-c01.js'),
  'dva-c03': () => import('./data/dva-c03.js'),
  'mla-c01': () => import('./data/mla-c01.js'),
  'mla-c02': () => import('./data/mla-c02.js'),
  'dea-c01': () => import('./data/dea-c01.js'),
  'soa-c03': () => import('./data/soa-c03.js'),
  'dop-c02': () => import('./data/dop-c02.js'),
  'aip-c01': () => import('./data/aip-c01.js'),
  'scs-c03': () => import('./data/scs-c03.js'),
  'aib-c01': () => import('./data/aib-c01.js'),
};

/** @param {string} examId a key of EXAM_FILES */
export async function loadExamFile(examId) {
  const module = await EXAM_FILES[examId]();
  return Object.values(module).find((value) => value?.id === examId);
}
