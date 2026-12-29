# MLA-C02 の教材を追加（MLA-C01 と併載）

AWS Certified Machine Learning Engineer - Associate の新しい版 MLA-C02 の教材を追加しました。MLA-C01 は最終受験日まで残し、2 つの版を並べて載せています。全体の経緯は [試験バージョンの切り替え（2026-12）](exam-versions-2026-12.md)、公式情報の確認結果は [AWS 認定の提供状況 一次情報チェック（2026-12）](../wiki/certification-lineup-2026-12.md) にあります。

## いつ切り替わるか

| 版 | 受験できる期間 |
| --- | --- |
| MLA-C01 | 日本語などは 2027-01-13 まで |
| MLA-C02 | 2027-01-14 から全言語で一般提供。英語のベータ試験（試験コード ME1-C02）は 2026-09-29 から |

2026-12-24 に AWS の公式ページ・試験ガイド・公式ブログで確認した内容です。MLA-C02 の標準版の試験時間と受験料は、AWS がまだ公表していません（試験ガイドには 65 問 = 採点対象 50 問 + 採点対象外 15 問、とだけ書かれています）。サイトの模擬試験は MLA-C01 と同じ 65 問 / 130 分にしてあります。

## 何が変わったか

- 分野とタスクの数は同じ（4 分野・12 タスク）で、番号ごとに扱う範囲が対応しています
- 配点: 第 2 分野が 26% → 24%、第 3 分野が 22% → 24%（第 1 分野 28%、第 4 分野 24% は同じ）
- 対象が「ML」から「ML と AI」に広がりました。ベクトルデータベース、埋め込み、RAG、基盤モデルのカスタマイズと評価、エージェント、プロンプトの管理、基盤モデルのコストとセキュリティが加わっています
- 削除された内容: Amazon FSx / Amazon EFS からトレーニングリソースへのデータのロード、エッジデバイス向けのモデル最適化（SageMaker Neo）など

## 追加したファイル

| ファイル | 内容 |
| --- | --- |
| `js/data/mla-c02.js` | 試験データ（4 分野・12 タスク・スキル・学習リソース） |
| `js/data/cards/mla-c02.js` | ケースカード（53 枚・142 単位） |
| `js/data/migrations/mla-c01-to-mla-c02.js` | MLA-C01 → MLA-C02 のタスク対応表（番号どうしの 1 対 1） |

## 試験データの作り方

タスクとスキルの文言は、公式の試験ガイド（英語版・日本語版）からそのまま取りました。学習リソースは 221 件です。

| 区分 | 件数 | 説明 |
| --- | --- | --- |
| 引き継ぎ | 120 | MLA-C01 の同じタスクに載っていたもの |
| 再利用 | 54 | サイト内のほかの試験に載っていたもの（同じ URL） |
| 新規 | 47 | 今回追加したもの。URL が開けることを 2026-12-24 に確認 |

MLA-C01 に載っていて、MLA-C02 には載せなかったリソース:

- 1.3/blogs/0: [Speed up training on Amazon SageMaker using Amazon FSx for Lustre and Amazon EFS file systems](https://aws.amazon.com/blogs/machine-learning/speed-up-training-on-amazon-sagemaker-using-amazon-efs-or-amazon-fsx-for-lustre-file-systems/)
- 1.3/docs/2: [Setting up training jobs to access datasets](https://docs.aws.amazon.com/sagemaker/latest/dg/model-access-training-data.html)
- 3.1/docs/6: [Model performance optimization with SageMaker Neo](https://docs.aws.amazon.com/sagemaker/latest/dg/neo.html)
- 3.2/docs/2: [How Amazon SageMaker AI Provides Training Information](https://docs.aws.amazon.com/sagemaker/latest/dg/your-algorithms-training-algo-running-container.html)
- 4.2/docs/3: [What is Service Quotas](https://docs.aws.amazon.com/servicequotas/latest/userguide/intro.html)
- 4.2/docs/4: [Deploy models with Amazon SageMaker Serverless Inference](https://docs.aws.amazon.com/sagemaker/latest/dg/serverless-endpoints.html)
- 4.3/blogs/1: [Strengthen the DevOps pipeline and protect data with AWS Secrets Manager, AWS KMS, and AWS Certificate Manager](https://aws.amazon.com/blogs/security/strengthen-the-devops-pipeline-and-protect-data-with-aws-secrets-manager-aws-kms-and-aws-certificate-manager/)

## カードの作り方

MLA-C01 のカードを引き継ぎ、タスクの割り当てを MLA-C02 の文言に合わせて見直しました。カードと判断の ID は MLA-C01 のままなので、元のカードをたどれます。出典は読み直していません（`source.verifiedAt` は MLA-C01 のカードを確認した日のままです）。

タスクごとの単位数:

| タスク | MLA-C01 | MLA-C02 |
| --- | --- | --- |
| 1.1 | 15 | 11 |
| 1.2 | 16 | 17 |
| 1.3 | 21 | 7 |
| 2.1 | 11 | 10 |
| 2.2 | 25 | 19 |
| 2.3 | 18 | 16 |
| 3.1 | 21 | 18 |
| 3.2 | 17 | 17 |
| 3.3 | 20 | 20 |
| 4.1 | 14 | 8 |
| 4.2 | 22 | 17 |
| 4.3 | 24 | 20 |

模擬試験 65 問に必要な数（98 単位）は満たしており、12 タスクすべてに単位があります。

### 引き継がなかった単位（28 件）

理由の内訳: 削除された内容 9 件、対象外サービス 3 件、新規顧客の受付を終了した機能 15 件、新しいリリースのない機能 1 件。

「新規顧客の受付を終了」は、AWS のドキュメントの各機能のページにある案内に基づきます（SageMaker Clarify、Model Monitor、Debugger、Role Manager、Ground Truth、Augmented AI）。MLA-C02 の試験ガイドは、これらの機能を名指ししていません。

| 単位 | MLA-C01 のタスク | 理由 |
| --- | --- | --- |
| `mla-case-training-data-source#d4` | 1.1, 1.3 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx for Lustre からトレーニングリソースへのデータのロード |
| `mla-case-training-data-source#d5` | 1.1 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon EFS からトレーニングリソースへのデータのロード |
| `mla-case-training-data-source#d6` | 4.2 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx for Lustre からトレーニングリソースへのデータのロード |
| `mla-case-fsx-efs-training#d1` | 1.1, 2.2 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx / Amazon EFS からモデルトレーニングリソースへのデータのロード |
| `mla-case-fsx-efs-training#d2` | 1.1, 1.3 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx / Amazon EFS からモデルトレーニングリソースへのデータのロード |
| `mla-case-fsx-efs-training#d3` | 4.3, 1.3 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx / Amazon EFS からモデルトレーニングリソースへのデータのロード |
| `mla-case-training-cost-optimization#d3` | 4.2, 2.2 | 新しいリリースが提供されない機能を使う判断: SageMaker Training Compiler |
| `mla-case-training-cost-optimization#d4` | 2.3, 4.2 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Debugger |
| `mla-case-inference-options#d4` | 3.1, 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Model Monitor |
| `mla-case-lens-ml-feasibility#d2` | 2.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify |
| `mla-case-lens-distributed-training#d2` | 2.2 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Debugger |
| `mla-case-lens-transfer-learning-issues#d1` | 2.3 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Debugger |
| `mla-case-lens-bias-detection#d1` | 1.3 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify / SageMaker Model Monitor |
| `mla-case-lens-bias-detection#d2` | 1.3, 2.3 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify / SageMaker Model Monitor |
| `mla-case-lens-bias-detection#d3` | 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify / SageMaker Model Monitor |
| `mla-case-lens-sensitive-data#d3` | 1.3 | MLA-C02 の対象外サービスを使う判断: AWS Clean Rooms |
| `mla-case-lens-managed-labeling#d1` | 1.2 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Ground Truth / Ground Truth Plus |
| `mla-case-lens-managed-labeling#d2` | 1.2 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Ground Truth / Ground Truth Plus |
| `mla-case-lens-data-drift#d1` | 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Model Monitor |
| `mla-case-lens-data-drift#d3` | 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify |
| `mla-case-lens-performance-degradation#d1` | 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Clarify |
| `mla-case-lens-human-in-the-loop#d1` | 4.1 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: Amazon Augmented AI (Amazon A2I) |
| `mla-case-lens-endpoint-rightsizing#d3` | 4.2, 1.3 | 試験ガイドの比較ページで MLA-C02 から削除された内容: Amazon FSx for Lustre からトレーニングリソースへのデータのロード |
| `mla-case-lens-inference-hardware#d1` | 3.1 | 試験ガイドの比較ページで MLA-C02 から削除された内容: SageMaker Neo によるモデルの最適化 |
| `mla-case-lens-least-privilege#d1` | 4.3 | AWS のドキュメントが「新規顧客の受付を終了」としている機能を使う判断: SageMaker Role Manager |
| `mla-case-lens-governed-environment#d2` | 4.3 | MLA-C02 の対象外サービスを使う判断: Amazon GuardDuty |
| `mla-case-lens-endpoint-access#d1` | 4.3 | MLA-C02 の対象外サービスを使う判断: Amazon Cognito |
| `mla-case-lens-cloud-vs-edge#d1` | 3.1 | 試験ガイドの比較ページで MLA-C02 から削除された内容: エッジデバイスでのモデルの最適化（SageMaker Neo）。AWS IoT Greengrass は対象外サービスでもある |

### タスクを付け替えた単位（12 件）

| 単位 | タスク | 理由 |
| --- | --- | --- |
| `mla-case-feature-store-capabilities#d3` | 1.3 → 1.2 | MLA-C02 のタスク 1.3 はデータ品質とバイアスが対象。特徴量の管理はスキル 1.2.2 |
| `mla-case-feature-store-capabilities#d4` | 4.3, 1.3 → 4.3 | 暗号化の手法は MLA-C02 の分野 1 に名指しがなくなった。アクセス制御はタスク 4.3 |
| `mla-case-streaming-features-msk#d2` | 1.2, 1.3 → 1.2 | MLA-C02 のタスク 1.3 はデータ品質とバイアスが対象。特徴量の作成はタスク 1.2 |
| `mla-case-devops-secrets-kms#d2` | 4.3, 1.3 → 4.3 | 暗号化の手法は MLA-C02 の分野 1 に名指しがなくなった |
| `mla-case-devops-secrets-kms#d3` | 4.3, 4.2 → 4.3 | AWS CloudTrail による監査はスキル 4.3.4 |
| `mla-case-gpu-io-tuning#d2` | 1.1, 1.3 → 1.1 | トレーニングリソースへのロード設定はタスク 1.3 から削除。データ形式の選択はスキル 1.1.5 |
| `mla-case-lens-data-poisoning#d3` | 2.2, 3.3 → 3.3 | モデルバージョンの管理はスキル 3.3.6 |
| `mla-case-lens-sensitive-data#d1` | 1.3, 4.3 → 1.2, 4.3 | 機密データのマスキング・秘匿化・匿名化はスキル 1.2.8 |
| `mla-case-lens-sensitive-data#d2` | 1.3 → 1.2 | 機密データのマスキング・秘匿化・匿名化はスキル 1.2.8 |
| `mla-case-lens-human-in-the-loop#d2` | 4.1 → 2.3, 4.1 | ヒューマンインザループのワークフローはスキル 2.3.7 |
| `mla-case-lens-cicd-ct-traceability#d2` | 3.3, 2.2 → 3.3 | モデルバージョンの管理はスキル 3.3.6 |
| `mla-case-lens-endpoint-change-pipeline#d1` | 3.3, 2.2 → 3.3 | モデルバージョンの管理はスキル 3.3.6 |

## 人の確認が必要な範囲

- **新しく加わったスキルのカードがありません**。ベクトルデータベース、埋め込み、RAG、基盤モデルのカスタマイズと評価、エージェント、プロンプトの管理、基盤モデルのコストとセキュリティは、カードを使う出題（カードのあるタスクはカードからだけ出題されます）では問われません。これらのカードを足す作業が残っています
- 新規に追加した学習リソース 47 件の内容と、タスクへの割り当て
- 引き継がなかった単位の判断（上の表）。とくに「新規顧客の受付を終了した機能」を外した判断
- タスクを付け替えた単位（上の表）
- AWS が標準版の試験時間を公表したら、`js/quiz.js` の `EXAM_MOCK_CONFIG['mla-c02']` を合わせる

## 2027-01-14 以降にやること

MLA-C01 をサイトから外します。手順は [試験バージョンのライフサイクル](exam-version-lifecycle.md) にあります。対応表を `EXAM_SUCCESSIONS` に加えると、MLA-C01 の学習記録と旧 URL が MLA-C02 へ引き継がれます。

## 出典

- [MLA-C02 試験ガイド](https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html)
- [AWS Certified Machine Learning Engineer - Associate（公式ページ）](https://aws.amazon.com/certification/certified-machine-learning-engineer-associate/)
- [AWS Training and Certification Blog: September 2026](https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/)
