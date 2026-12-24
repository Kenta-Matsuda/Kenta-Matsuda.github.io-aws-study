# 試験バージョンと学習コンテンツの鮮度管理

🟡 対応中（SAP-C03 / DVA-C03 / MLA-C02 の教材は作成済み / 人による内容確認と MLA-C01 終了後の整理は要人間対応）

- 種別: コンテンツ調査 / 人間レビュー / 移行実装
- 関連: #273 / #241 / #269
- 最終確認: 2026-12-24（13 認定すべての公式ページ・試験ガイド・公式ブログを確認。結果は [AWS 認定の提供状況 一次情報チェック（2026-12）](../wiki/certification-lineup-2026-12.md)）

## 症状

2026-12-13 時点では、SAP-C03 と DVA-C03 が提供中なのに、教材・カード・問題バンクは SAP-C02 / DVA-C02 のままでした。

**2026-12-25 の対応**: SAP-C03 / DVA-C03 の教材とカードを作成して試験 ID を切り替え、MLA-C02 の教材を追加しました（MLA-C01 は最終受験日の 2027-01-13 まで併載）。旧 URL と端末内の学習記録は新しい試験へ引き継がれます。詳細は [試験バージョンの切り替え（2026-12）](../issues/exam-versions-2026-12.md)。

新しい教材は AWS 公式の試験ガイドから機械的に作成したもので、**人による内容確認は終わっていません**。残っている作業は下の「要人間対応事項」です。

## 確認済みの公式情報

| 対象 | 公式情報 | 確認日 | 教材の状態 |
| --- | --- | --- | --- |
| SAP-C03 | 2026-11-17 提供開始。SAP-C02 は 2026-11-16 まで。4ドメインから5ドメインへ変更 | 2026-12-24 | SAP-C03 準拠に移行済み（人による確認は未完了） |
| DVA-C03 | 2026-12-01 提供開始。DVA-C02 は 2026-11-30 まで。配点とタスクが変更 | 2026-12-24 | DVA-C03 準拠に移行済み（人による確認は未完了） |
| MLA-C02 | 2026-09-29 から英語ベータ（試験コード ME1-C02）。2027-01-14 に全言語で一般提供予定。日本語などの MLA-C01 は 2027-01-13 まで | 2026-12-24 | MLA-C02 の教材を追加し、MLA-C01 と併載（人による確認は未完了）。標準版の試験時間・受験料は AWS が未公表 |
| ANS-C01 | 最終受験日は 2026-12-31（英語の公式ページと認定一覧）。日本語など一部言語の公式ページは「2026年8月25日」のまま | 2026-12-24 | 廃止予定の表示を継続。2027-01-01 から「廃止」表示に自動で切り替わる |
| AIB-C01 | 2026-12-24 時点でもベータ試験（85 問 / 170 分）。標準版は 130 分、問題数は未公表 | 2026-12-24 | 模擬試験は 65 問 / 130 分のまま。README にベータである旨を追記 |

一次情報:

- [SAP-C03 試験ガイド](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html) / [SAP-C02 との比較](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html)
- [DVA-C03 試験ガイド](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03.html) / [DVA-C02 との比較](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/dva-03-comparison.html)
- [MLA-C02 試験ガイド](https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html) / [MLA-C01 との比較](https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/mla-02-comparison.html)
- [AWS Training and Certification Blog: September 2026](https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/)

`js/data/exam-lifecycle.js` の `verifiedAt` は、上記の公式情報を確認した日を示します。教材そのものの更新日や、問題の正しさを保証する日ではありません。

## 鮮度 SLA

| 契機 | 目標 | 担当 |
| --- | --- | --- |
| AWS の改定・新試験・廃止発表 | 5営業日以内に issue と影響範囲を記録 | エージェント可 |
| 公式試験ガイド公開 | 10営業日以内にドメイン・タスク・公式資料の差分を記録 | エージェント可 |
| 新バージョンの提供開始 | 原則として提供開始までに教材を切り替える。間に合わない場合は旧版準拠を明示 | オーナー + エージェント |
| 誤った試験範囲・提供日の報告 | 5営業日以内に一次確認し、必要なら非公開または警告表示 | オーナー判断 |
| 定期確認 | 毎月1回、全資格の `verifiedAt`、公式リンク、提供状況を棚卸し | エージェント可 |
| 機械生成問題の公開 | 人間レビューなしに「検証済み」と表示しない | オーナー / レビュアー |

## 移行手順

1. **メタデータ**: 公式ガイド、比較ページ、確認日を lifecycle データへ登録する。
2. **差分設計**: ドメイン、タスク、対象サービス、公式資料の差分を資格ごとに作る。
3. **教材実装**: 新しい ID の教材とカードを作り、旧版から流用する項目を明示する。
4. **問題品質**: 新規・流用問題を人間レビューし、未レビューの範囲を表示する。
5. **URL 移行**: 旧 URL・ハッシュ・サイトマップ・README・AI プロンプトを新版へ揃える。
6. **公開確認**: 旧版の URL から新版へ移動できること、旧版が現行と表示されないことを確認する。

## 移行順序と実施状況

1. SAP-C03（ドメイン構成が4→5に変わるため最優先）… **2026-12-25 に移行済み**（[解説](../issues/sap-c03-migration.md)）
2. DVA-C03（配点とタスクが変わるため次点）… **2026-12-25 に移行済み**（[解説](../issues/dva-c03-migration.md)）
3. MLA-C02（GA と言語別提供に合わせて切り替え）… **2026-12-25 に教材を追加**（[解説](../issues/mla-c02-migration.md)）。MLA-C01 をサイトから外すのは 2027-01-14 以降
4. ANS-C01（公式の廃止告知を再確認し、受験不可表示と資料の扱いを決める）… **2026-12-24 に再確認済み**。資料の扱いは未決定

## 要人間対応事項

- **SAP-C03 / DVA-C03 / MLA-C02 の教材・カードの内容確認**（人間レビュー）。確認が必要な箇所は、試験ごとの解説（[SAP-C03](../issues/sap-c03-migration.md) / [DVA-C03](../issues/dva-c03-migration.md) / [MLA-C02](../issues/mla-c02-migration.md)）の「人の確認が必要な範囲」に挙げています
- **旧版教材を残す範囲の追認**: SAP-C02 / DVA-C02 の教材はサイトから外し、学習記録は新しい試験へ移す実装にしました。別の方針にする場合は指示してください（[判断したこと](../issues/exam-versions-2026-12.md#判断したことオーナーの確認が必要)）
- **2027-01-14 以降**: MLA-C01 をサイトから外す（[手順](../issues/exam-version-lifecycle.md)。対応表 `js/data/migrations/mla-c01-to-mla-c02.js` は作成済み）。あわせて、AWS が MLA-C02 標準版の試験時間を公表していたら `js/quiz.js` の `EXAM_MOCK_CONFIG` を合わせる
- **ANS-C01 を廃止後もサイトに残すか**の判断（外す場合は「全 13 資格」の表記も変える）
- **資格別ページ（`exams/`、`en/exams/`）の再生成**: ページ内のお知らせは、生成した日の内容で固定されます（アプリ本体のお知らせは日付で自動的に切り替わりますが、静的ページは切り替わりません）。**2027-01-01**（ANS-C01 の最終受験日の翌日）と **2027-01-14**（MLA-C02 の一般提供開始）を過ぎたら、`scripts/generate-seo-pages.mjs` の `CONTENT_LASTMOD` と `GENERATED_ON` をその日付にして `node scripts/generate-seo-pages.mjs` を実行する。試験をサイトから外したときも同じコマンドで、そのページが削除されます
- AIB-C01 が一般提供になったときの問題数の確認（標準版の問題数は未公表）
- 合格率や問題の正確性に関する対外表示の承認

## 受け入れ条件

- [x] 提供終了した試験を「現行」と表示しない（SAP-C02 / DVA-C02 はサイトから外した。MLA-C01 は 2027-01-14 に「旧版」表示へ自動で切り替わる）
- [x] 各資格の教材バージョン、確認日、公式出典を追跡できる（[提供状況チェック](../wiki/certification-lineup-2026-12.md)、`js/data/exam-lifecycle.js` の `verifiedAt`）
- [x] 旧 URL・ハッシュから新教材へ移動できる（`#sap-c02` / `#dva-c02` → 新しいページ。`tests/exam-versions.spec.mjs`）
- [ ] 旧版の問題を流用した場合、その範囲と人間レビュー状況を明示する
- [ ] 月次の鮮度確認が記録として残る