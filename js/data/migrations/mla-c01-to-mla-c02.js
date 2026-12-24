/**
 * mla-c01-to-mla-c02.js — MLA-C01 → MLA-C02 のタスク対応表（学習記録の引き継ぎ用）。
 *
 * AWS Certified Machine Learning Engineer - Associate は 2027-01-14 に MLA-C02 へ切り替わる
 * （日本語などの MLA-C01 の受験は 2027-01-13 まで。英語のベータ試験 ME1-C02 は 2026-09-29 から）。
 * 旧試験 ID のタスクに紐づく保存データ（クイズ履歴、タスク別の成績、問題セットなど）を
 * 新試験 ID のタスクへ読み替えるときに使う。
 *
 * 根拠は AWS 公式の試験ガイド（MLA-C02）と、その比較ページ。MLA-C02 は MLA-C01 と同じ
 * 4 分野・12 タスクの構成で、タスクの番号ごとに扱う範囲が対応している（配点は第 2 分野が
 * 26% → 24%、第 3 分野が 22% → 24%）。内容は AI / 生成 AI のワークロードまで広がり、
 * 一部の内容は削除された。経緯は docs/issues/mla-c02-migration.md。
 *
 * フィールドの意味（js/data/migrations/ のほかの対応表と同じ）:
 * - キーは MLA-C01 の ID、値は MLA-C02 の ID（関連の強い順）。ID はすべて文字列。
 * - removedTasks: 対応先のない MLA-C01 のタスク。addedTasks: 対応元のない MLA-C02 のタスク。
 *   どちらもない（削除・追加はタスクの中のスキル単位）。
 *
 * この対応表は、MLA-C01 をサイトから外すとき（2027-01-14 以降）に
 * js/data/exam-successions.js の EXAM_SUCCESSIONS へ追加する。それまでは 2 つの版を
 * 併載しているので、学習記録は移さない。手順は docs/issues/exam-version-lifecycle.md。
 *
 * 機械的に作成した対応表。人による確認は未完了。
 */
export const MIGRATION_MLA_C01_TO_C02 = {
  fromExamId: 'mla-c01',
  toExamId: 'mla-c02',
  effectiveDate: '2027-01-14',
  domainMap: {
    '1': ['1'],
    '2': ['2'],
    '3': ['3'],
    '4': ['4'],
  },
  taskMap: {
    '1.1': ['1.1'], // Ingest and store data → Collect and store data
    '1.2': ['1.2'], // Transform data and perform feature engineering → …and pre-processing
    '1.3': ['1.3'], // Ensure data integrity and prepare data for modeling → Validate data quality and manage bias
    '2.1': ['2.1'], // Choose a modeling approach → …for ML and AI solutions
    '2.2': ['2.2'], // Train and refine models → Train, fine-tune, and customize models
    '2.3': ['2.3'], // Analyze model performance → Analyze and evaluate the performance of ML and AI systems
    '3.1': ['3.1'], // Select deployment infrastructure → Manage deployment infrastructure
    '3.2': ['3.2'], // Create and script infrastructure → Provision and configure resources
    '3.3': ['3.3'], // Automated orchestration and CI/CD
    '4.1': ['4.1'], // Monitor model inference → Monitor ML and AI model inference and performance
    '4.2': ['4.2'], // Monitor and optimize infrastructure and costs
    '4.3': ['4.3'], // Secure AWS resources → Secure ML and AI workloads and model endpoints
  },
  removedTasks: [],
  addedTasks: [],
};
