# 試験バージョンと学習コンテンツの鮮度管理

🔴 未対応（要対応）

- 種別: コンテンツ調査 / 人間レビュー / 移行実装
- 関連: #273 / #241 / #269
- 最終確認: SAP-C03 / DVA-C03 / MLA-C02 は 2026-12-13。ANS-C01 の廃止告知は再確認が必要

## 症状

AWS の提供状況と、サイト内の教材バージョンに差があります。2026-12-13 時点で SAP-C03 と DVA-C03 は提供中ですが、教材・カード・問題バンクは SAP-C02 / DVA-C02 のままです。移行案内だけでは、最新試験の学習教材としては不十分です。

## 確認済みの公式情報

| 対象 | 公式情報 | 確認日 | 教材の状態 |
| --- | --- | --- | --- |
| SAP-C03 | 2026-11-17 提供開始。SAP-C02 は 2026-11-16 まで。4ドメインから5ドメインへ変更 | 2026-12-13 | SAP-C02 準拠。移行が必要 |
| DVA-C03 | 2026-12-01 提供開始。DVA-C02 は 2026-11-30 まで。配点とタスクが変更 | 2026-12-13 | DVA-C02 準拠。移行が必要 |
| MLA-C02 | 2026-09-29 から英語ベータ。2027-01-14 に一般提供予定。日本語などの MLA-C01 は GA まで継続 | 2026-12-13 | MLA-C01 準拠。GA と言語別提供を確認して移行 |
| ANS-C01 | サイト内データは 2026-12-31 廃止予定としている | 2026-10-16 | 公式の廃止告知を一次情報で再確認するまで、新たな断定をしない |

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

## 移行順序

1. SAP-C03（ドメイン構成が4→5に変わるため最優先）
2. DVA-C03（配点とタスクが変わるため次点）
3. MLA-C02（GA と言語別提供に合わせて切り替え）
4. ANS-C01（公式の廃止告知を再確認し、受験不可表示と資料の扱いを決める）

## 要人間対応事項

- 新旧教材の切替日と、旧版教材を残す範囲の決定
- SAP-C03 / DVA-C03 / MLA-C02 の教材・問題の人間レビュー
- 日本語版公式ガイドの有無と、翻訳・用語の確認
- ANS-C01 の公式な廃止告知の確認
- 合格率や問題の正確性に関する対外表示の承認

## 受け入れ条件

- [ ] 提供終了した試験を「現行」と表示しない
- [ ] 各資格の教材バージョン、確認日、公式出典を追跡できる
- [ ] 旧 URL・ハッシュから新教材へ移動できる
- [ ] 旧版の問題を流用した場合、その範囲と人間レビュー状況を明示する
- [ ] 月次の鮮度確認が記録として残る