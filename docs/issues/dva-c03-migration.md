# DVA-C02 から DVA-C03 への移行（試験データ・カード・タスク対応表）

- 依頼: 「試験サイトにおける、試験バージョンと内容の最新化」
- 作業日: 2026-12-24 〜 2026-12-25（AWS 公式ページを取得して本文を確認）
- 対象: AWS Certified Developer - Associate。DVA-C02 は 2026-11-30 で受験終了、2026-12-01 から DVA-C03

この文書は、DVA-C03 用の**コンテンツ**（試験データ・カード・旧タスクとの対応表・検証 spec）を用意した記録です。サイトへの組み込み（`js/exams.js` などの登録、旧 DVA-C02 ファイルの削除、学習記録の引き継ぎ）は別の作業で、「[サイトへの組み込み](#サイトへの組み込み別作業)」に必要な点をまとめています。

このサイトは非公式の学習サイトです。以下の「公式」は「AWS の公式ページに書かれている」という意味で、内容を AWS が保証しているという意味ではありません。

## 何が変わったか（AWS の公式ページより）

出典:

- [AWS Certified Developer - Associate (DVA-C03) 試験ガイド](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/developer-associate-03/developer-associate-03.html)（[英語](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03.html)）
- [DVA-C02 と DVA-C03 の比較](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/developer-associate-03/dva-03-comparison.html)（[英語](https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/dva-03-comparison.html)）
- [対象の AWS サービス](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/developer-associate-03/dva-03-in-scope-services.html) / [対象外の AWS サービス](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/developer-associate-03/dva-03-out-of-scope-services.html)（試験ガイドの一部）
- [AWS Certified Developer - Associate（認定ページ）](https://aws.amazon.com/jp/certification/certified-developer-associate/)（[英語](https://aws.amazon.com/certification/certified-developer-associate/)）

### 試験の形式

| 項目 | DVA-C03 | 出典 |
| --- | --- | --- |
| 問題数 | 65 問（採点対象 50 問 + 採点対象外 15 問） | 試験ガイド |
| 出題形式 | 択一選択問題 / 複数選択問題 | 試験ガイド |
| 合格ライン | スケールドスコア 100〜1,000 のうち 720 | 試験ガイド |
| 試験時間 | 130 分 | 認定ページ（**試験ガイドには試験時間の記載がありません**） |
| レベル | Associate | 認定ページ |

### ドメインと配点

| ドメイン | DVA-C02 | DVA-C03 |
| --- | --- | --- |
| 1 | AWS のサービスによる開発（32%） | AWS のサービスによる開発（30%） |
| 2 | セキュリティ（26%） | セキュリティ（26%） |
| 3 | デプロイ（24%） | **テストとデプロイ**（22%） |
| 4 | トラブルシューティングと最適化（18%） | トラブルシューティングと最適化（22%） |

### タスクの増減と内容の移動

タスクは 13 個から 12 個になりました。比較ページに書かれている変更は次のとおりです。

- **新設**: タスク 2.3「AI サービスの利用とアプリケーション開発への統合に関連するセキュリティリスクを特定して軽減する」（スキル 5 個）
- **統合**: 旧 2.2（暗号化）+ 旧 2.3（機密データ）→ 新 2.2。旧 3.2（テスト）+ 旧 3.3（テストの自動化）→ 新 3.2
- **移動**（内容はそのままで出題される場所が変わる）:

  | 内容 | DVA-C02 | DVA-C03 |
  | --- | --- | --- |
  | AWS SAM による単体テスト | 1.1 | 3.2 |
  | Lambda 関数のパフォーマンスチューニング | 1.2 | 4.3 |
  | データのシリアライズ / デシリアライズ | 1.3 | 1.1 |
  | API Gateway のステージとカスタムドメイン | 3.4 | 3.1 |
  | IaC テンプレート（CDK、AWS SAM、CloudFormation） | 3.3 | 3.3 |

- **既存タスクへの追加**: AI 支援開発ツールによるコードの生成・レビュー・最適化とマネージド AI サービスの統合（1.1）、署名付き URL（2.1）、コンテナイメージのビルドと管理（3.1）、AI ツールによるテスト生成（3.2）、コンテナオーケストレーションへのデプロイと AI ツールによる CI/CD 支援（3.3）、AI ツールによるエラー分析（4.1）、AI ツールによる最適化機会の特定（4.3）
- **スキルの集約**: DynamoDB の 4 スキルが 1 スキルになるなど、細かいスキルがまとめられています（比較ページは「必須スキルが軽視されるわけではありません」と説明しています）

「対象の AWS サービス」の一覧の「機械学習と人工知能」には Amazon Bedrock、Amazon Bedrock AgentCore、Amazon Quick、Kiro が載っています。

## 用意したファイル

| ファイル | 内容 |
| --- | --- |
| `js/data/dva-c03.js` | 試験データ `DVA_C03`（4 ドメイン・12 タスク・スキル・リソース 208 件） |
| `js/data/cards/dva-c03.js` | カード `CARDS_DVA_C03`（83 カード・241 判断ユニット） |
| `js/data/migrations/dva-c02-to-dva-c03.js` | 旧タスク → 新タスクの対応表 `MIGRATION_DVA_C02_TO_C03` |
| `tests/exam-data-dva-c03.spec.mjs` | 上の 3 ファイルを検査する純ロジックの spec（17 テスト） |

`js/data/dva-c02.js` と `js/data/cards/dva-c02.js` は変更していません。

## タスク対応表（`MIGRATION_DVA_C02_TO_C03`）

端末に保存された学習記録は試験 ID とタスク ID をキーにしているため、旧タスクの記録を新タスクへ読み替えるための表を用意しました。配列の先頭が「主な移行先」、2 つ目以降は旧タスクの一部のスキルが移った先です。

| 旧タスク（DVA-C02） | 新タスク（DVA-C03） | 根拠 |
| --- | --- | --- |
| 1.1 AWS でホストされるアプリのコード開発 | **1.1**、3.2 | 3.2 は比較ページ（AWS SAM による単体テスト） |
| 1.2 Lambda 用コードの開発 | **1.2**、4.3、3.2 | 4.3 は比較ページ（パフォーマンスチューニング）。3.2 は主題から判断（テストコードの作成と実行） |
| 1.3 データストアの使用 | **1.3**、1.1 | 1.1 は比較ページ（シリアライズ / デシリアライズ） |
| 2.1 認証と認可 | **2.1** | 同じ主題 |
| 2.2 暗号化 | **2.2** | 比較ページ（旧 2.2 + 2.3 → 新 2.2） |
| 2.3 機密データの管理 | **2.2** | 同上 |
| 3.1 アプリケーションアーティファクトの準備 | **3.1** | 同じ主題 |
| 3.2 開発環境でのテスト | **3.2** | 比較ページ（旧 3.2 + 3.3 → 新 3.2） |
| 3.3 デプロイテストの自動化 | **3.2**、3.3 | 同上。3.3 は比較ページ（IaC テンプレート） |
| 3.4 CI/CD サービスによるデプロイ | **3.3**、3.1 | 3.1 は比較ページ（API Gateway のステージとカスタムドメイン） |
| 4.1 根本原因分析の支援 | **4.1**、4.2 | 4.2 は主題から判断（カスタムメトリクス、ダッシュボードによる健全性の確認） |
| 4.2 オブザーバビリティのための計装 | **4.2** | 同じ主題 |
| 4.3 アプリケーションの最適化 | **4.3** | 同じ主題 |

- `addedTasks: ['2.3']`（新設）、`removedTasks: []`（移行先の無い旧タスクは無い）
- **ID が同じでも中身が違うタスクがあります。** 旧 2.3（機密データ）は新 2.2 に入り、新 2.3 は AI サービスのセキュリティです。旧 3.3 は主に新 3.2、旧 3.4 は主に新 3.3 です。旧 ID をそのまま新 ID として読むと、この 3 つの記録が別のタスクに付きます。
- 「主題から判断」と書いた 2 か所は、比較ページに個別の記載が無く、新旧のスキル一覧を見比べて決めたものです。

## 試験データ（`js/data/dva-c03.js`）

ドメイン名・配点・タスク文・スキル文は、日本語版と英語版の試験ガイドの文言をそのまま使っています。リソースは「引き継げるものを引き継ぎ、追加された内容の分だけ足す」方針です。

| 新タスク | リソース | DVA-C02 から | 他試験のデータから | 新規 | カードのユニット |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.1 | 21 | 14 | 3 | 4 | 21 |
| 1.2 | 13 | 11 | 0 | 2 | 21 |
| 1.3 | 16 | 14 | 2 | 0 | 23 |
| 2.1 | 18 | 14 | 1 | 3 | 24 |
| 2.2 | 21 | 21 | 0 | 0 | 36 |
| 2.3 | 18 | 1 | 8 | 9 | 28 |
| 3.1 | 16 | 12 | 0 | 4 | 16 |
| 3.2 | 17 | 14 | 0 | 3 | 14 |
| 3.3 | 22 | 13 | 2 | 7 | 28 |
| 4.1 | 12 | 9 | 1 | 2 | 17 |
| 4.2 | 15 | 15 | 0 | 0 | 18 |
| 4.3 | 19 | 13 | 2 | 4 | 34 |
| 計 | 208 | 151 | 19 | 38 | 241（複数タスクに付くユニットを重ねて数えると 280） |

- **DVA-C02 から**: 旧データの 147 URL のうち 143 URL を引き継ぎました（複数のタスクに載せたものがあるため、掲載数は延べ 151 件）。タスクは上の対応表に沿って付け替え、比較ページが移動を明記している内容（Lambda のパフォーマンス、API Gateway のステージなど）は個別に移しています。
- **他試験のデータから**: このリポジトリの他の試験で使っている URL を再利用したもの（Amazon Bedrock Guardrails、DAX、署名付き URL など）。説明文は DVA-C03 のタスクに合わせて書き直しています。
- **新規**: 今回追加した AWS 公式ページ 38 件。すべて本文を読んだうえで説明文を書き、`node scripts/check-resource-links.mjs` で到達を確認しました。

### 引き継がなかった旧リソース（4 件）

2026-12-25 のリンクチェックで、英語ページが無くなっていたものです。日本語の翻訳ページ（`/ja_jp/`）はこの時点ではまだ表示されますが、原文が無くなったページは内容を確かめられず、英語表示ではリンク切れになるため、引き継いでいません。

| 旧タスク | リソース | 英語ページの状態 | 対応 |
| --- | --- | --- | --- |
| 3.2 | Prescriptive Guidance「Testing serverless applications on AWS」 | 404 | 削除 |
| 3.3 | Prescriptive Guidance「Best practices for testing serverless applications」 | 404 | 削除 |
| 4.2 | Prescriptive Guidance「Application tracing with AWS X-Ray」 | 404 | 削除。推奨（`recommend`）は「AWS X-Ray の概念」へ |
| 3.4 | ホワイトペーパー「CI/CD Deployment Methods」 | DevOps Guidance のトップへリダイレクト | 「Deployment strategies（Introduction to DevOps on AWS）」に差し替え |

同じ 2 つの資料（Prescriptive Guidance の CloudWatch によるログ記録とモニタリングのガイド、ホワイトペーパー「Practicing Continuous Integration and Continuous Delivery on AWS」）の英語ページは、他の試験のデータ（AIP-C01、DOP-C02、SOA-C03、SAP-C02、DEA-C01）と、DOP-C02 / SAP-C02 / SOA-C03 のカードの出典にも残っており、同じく 404 またはリダイレクトになります。今回は DVA 以外に手を入れていないため、別途の修正が必要です。

### 新規リソース（38 件）

| 新タスク | 追加したページ |
| --- | --- |
| 1.1 | Kiro Specs のブログ、Kiro のドキュメント、DynamoDB 低レベル API、Amazon S3 イベント通知 |
| 1.2 | Lambda と DynamoDB（ストリーム）、Lambda 拡張機能 |
| 2.1 | MFA による API アクセスの保護、Signature Version 4、CloudFront の署名付き URL |
| 2.3 | モデルへのアクセス、Amazon Bedrock の IAM、Bedrock のセキュリティとプライバシー（製品ページ）、インターフェイス VPC エンドポイント、拒否トピック、プロンプトインジェクションのセキュリティ、アクション実行前のユーザー確認、AgentCore Runtime のセッション分離、Policy in AgentCore |
| 3.1 | Amazon ECR へのイメージのプッシュ、タグのイミュータビリティ、ライフサイクルポリシー、API Gateway のカスタムドメイン |
| 3.2 | AWS CDK アプリケーションのテスト、Amplify のフィーチャーブランチデプロイ、AWS Copilot CLI |
| 3.3 | AI コーディングエージェント向けのゲート付きレビューパイプライン（ブログ）、CodeDeploy のロールバック、CodePipeline のトリガー、CloudFormation のロールバックトリガー、Amazon ECS のタスク定義、ECS のローリングアップデート、Amazon EKS のサンプルデプロイ |
| 4.1 | CloudWatch Logs Insights の自然言語クエリ、CloudWatch investigations |
| 4.3 | Kiro と Amazon Q によるインフラ最適化（ブログ）、Lambda のプロビジョニング済み同時実行、Amazon RDS Proxy、SNS から SQS へのファンアウト |

### 推奨（`recommend`）の付け替え

タスクの統合と移動に合わせて、1 タスク 3 件以内になるよう選び直しました。

- 新 2.2（旧 2.2 + 旧 2.3）: 「AWS KMS の概念」「AWS Secrets Manager のベストプラクティス」と KMS の Black Belt
- 新 2.3: 「モデルへのアクセスをリクエストする」「Amazon Bedrock のデータ保護」「Amazon Bedrock Guardrails」
- 新 3.1: API Gateway の「ステージ管理」が旧 3.2 から移動
- 新 3.2: Step Functions のテストと CI/CD のブログが旧 3.3 から移動
- 新 3.3: 無くなった「CI/CD Deployment Methods」の代わりに「Deployment strategies」
- 新 4.2: 無くなった X-Ray の Prescriptive Guidance の代わりに「AWS X-Ray の概念」
- 新 4.3: 「Operating Lambda: パフォーマンスの最適化 Part 1」が旧 1.2 から移動

### 学習ロードマップ（steps）

試験ガイドへのリンクを DVA-C03 版（日本語 / 英語）に、Exam Prep と公式練習問題へのリンクを、認定ページが案内している AWS Skill Builder の DVA-C03 向けページに変えました。試験の概要を示すステップのドメイン名と配点も DVA-C03 のものです。

## カード（`js/data/cards/dva-c03.js`）

模擬問題の生成が参照する「何を問うか」のデータです（[カードの解説](cards-225.md)）。必要数は問題数 65 × 1.5 = 98 ユニットで、241 ユニットあり、12 タスクすべてに 1 ユニット以上あります。

### DVA-C02 から引き継いだカード（72 カード・213 ユニット）

- **本文は変更していません。** `tasks`（カードと判断の両方）だけを DVA-C03 のタスク ID に振り直しました。213 ユニットのうち 67 ユニットでタスク ID が変わっています。
- 振り直しは対応表の「主な移行先」を既定とし、比較ページが移動を明記している主題に当たる 30 ユニットは個別に決めました（例: Lambda のコールドスタートやプロビジョニング済み同時実行の判断は 1.2 → 4.3、API Gateway のステージ変数は 3.4 → 3.1、Lambda レイヤーやコンテナイメージでのパッケージングは 3.1 に加えて 3.3）。
- 出典ページは 2026-10-19 に読んだものです（`verifiedAt`）。2026-12-25 にリンクの到達は確認しましたが、**本文の再読はしていません**。

### 引き継がなかったカード（4 カード・12 ユニット）

カードの出典（`source.url`）は英語ページです。その英語ページが無くなり、内容を確認できなくなった 4 枚は外しました。

| カード | 出典の英語ページ | 旧タスク |
| --- | --- | --- |
| `dva-case-serverless-testing-best-practices`（5 ユニット） | Prescriptive Guidance（404） | 3.2 / 3.3 |
| `dva-case-serverless-testing-boundaries`（2 ユニット） | Prescriptive Guidance（404） | 3.2 |
| `dva-case-cicd-deployment-methods`（2 ユニット） | ホワイトペーパー（リダイレクト） | 3.4 |
| `dva-case-xray-application-tracing`（3 ユニット） | Prescriptive Guidance（404） | 4.2 |

### タスク 2.3 の新規カード（11 カード・28 ユニット）

新設のタスク 2.3 には引き継げるカードが無いため、2026-12-24 / 25 に読んだ AWS 公式ページから作りました。ページに書かれていないことは「ページは述べていない」とカードの中に明記しています。

| カード | 出典 | 対応するスキル |
| --- | --- | --- |
| `dva-case-bedrock-model-access-control` | Bedrock ユーザーガイド「Request access to models」 | 2.3.1 |
| `dva-case-bedrock-vpc-endpoint` | 同「Use interface VPC endpoints (AWS PrivateLink)…」 | 2.3.2 |
| `dva-case-bedrock-data-privacy` | 製品ページ「Amazon Bedrock security, privacy, and responsible AI」 | 2.3.2 |
| `dva-case-bedrock-guardrails-prompt-attack` | 同「Detect prompt attacks with Amazon Bedrock Guardrails」 | 2.3.3 |
| `dva-case-bedrock-prompt-injection-responsibility` | 同「Prompt injection security」 | 2.3.3 |
| `dva-case-bedrock-guardrails-sensitive-information` | 同「Remove PII from conversations by using sensitive information filters」 | 2.3.3 / 2.3.5 |
| `dva-case-bedrock-guardrails-denied-topics` | 同「Block denied topics to help remove harmful content」 | 2.3.3 |
| `dva-case-bedrock-agents-user-confirmation` | 同「Get user confirmation before invoking action group function」 | 2.3.4 |
| `dva-case-agentcore-runtime-session-isolation` | AgentCore 開発者ガイド「Use isolated sessions for agents」 | 2.3.4 |
| `dva-case-agentcore-policy-tool-authorization` | 同「Policy in Amazon Bedrock AgentCore」 | 2.3.4 |
| `dva-case-bedrock-model-invocation-logging` | Bedrock ユーザーガイド「Monitor model invocation using CloudWatch Logs and Amazon S3」 | 2.3.5 |

## 人のレビューが必要な点

機械的に用意した部分です。公開前に目を通してください。

1. **タスク 2.3 の新規カード 11 枚**。出典ページの記述に沿って書いていますが、AI 関連のページは更新が速く（モデル名、AgentCore のプラットフォームバージョン、既定値など）、試験でどの深さまで問われるかも分かりません。試験ガイドは対象外の業務として「AI 安全フレームワークの設計、ガードレールの実装、AI ガバナンスの実装」を挙げる一方で、スキル 2.3.3 の例にコンテンツフィルタリングや拒否トピックのポリシーを挙げています。Guardrails の設定の細部に踏み込んだカード（拒否トピックの定義の書き方など）は、深すぎないかを確認してください。
2. **新規リソース 38 件と再利用 19 件の説明文**（`note` / `noteEn`）。ページを読んで書いたものですが、人の校正は入っていません。
3. **サービスの名称と提供状況**が動いているもの:
   - Amazon Q Developer: IDE プラグインは 2027-04-30 にサポート終了予定と案内されており、「対象の AWS サービス」の一覧に載っている AI 開発ツールは Kiro です。Q Developer のリソース 3 件（1.1 と 3.2）は説明文にその旨を書いたうえで残しています。
   - AWS Copilot CLI: スキル 3.2.4 は「AWS Copilot 環境」を例に挙げていますが、ドキュメントには 2026-06-12 のサポート終了が告知されています。
   - AWS DevOps Agent: 現在のドキュメントでの名称は AWS Ops Agent です。引き継いだブログとカード（`dva-case-devops-agent-pipeline`）は記事の表記のままです。
   - AWS CodeCommit、Amazon Macie: 引き継いだリソースですが、DVA-C03 の「対象の AWS サービス」の一覧には載っていません（一覧は「網羅的ではない」とされています）。
   - Amazon Quick: 「対象の AWS サービス」の一覧に載っていますが、リソースは追加していません。
4. **1 タスクあたりのリソース数**が 12〜22 件と多めです。統合で 2 タスク分が 1 つになった 2.2（21 件）と、追加の多い 3.3（22 件）は、絞るかどうかを判断してください。
5. **日本語版の試験ガイドの文言**。データは日本語版の文言をそのまま使っているため、次の点は英語版と見比べる必要があります。
   - 比較ページの日本語版は「API Gateway stages and custom domains」を「ステージとカスタム分野」と訳しています（カスタムドメインのこと）。
   - スキル 4.2.5 の日本語は「ライブネス機能、レディネスプローブ」（英語は liveness and readiness probes）。
   - スキル 1.1.4 の例示は、日本語と英語で語順が異なります。
   - 英語版の冒頭にある「この試験は改定中」の注記（DVA-C03 の受験登録は 2026-10-27 から、DVA-C02 の最終受験日は 2026-11-30）は、日本語版にはありません。
6. **引き継いだカード 72 枚の本文**は 2026-10-19 時点のものです。

## 残っている作業

- **既存タスクに追加されたスキルのカード**が未作成です。リソースは追加済みですが、次のスキルは「カードがあるタスクはカードから出題する」仕組みのため、模擬問題に出にくい状態です: AI 支援開発ツール（1.1）、マネージド AI サービスの統合（1.1）、署名付き URL（2.1）、Amazon ECR でのイメージ管理（3.1）、AI ツールによるテスト生成（3.2）、Amazon ECS / EKS へのデプロイ（3.3、CodeDeploy による ECS のブルー/グリーンのカードはあり）、AI ツールによる CI/CD 支援（3.3）、AI ツールによる最適化（4.3）。出典の候補は「新規リソース」の表のページです（いずれも本文を確認済み）。
- **外した 4 カードの代わり**。候補は Lambda デベロッパーガイドのテストの章と、「Deployment strategies」（Introduction to DevOps on AWS）です。
- **他試験に残るリンク切れ**（上の「引き継がなかった旧リソース」を参照）。
- ロードマップのステップ 4 にある AWS Well-Architected フレームワークの英語 URL は、現在 `framework.html` へリダイレクトされます（到達はします。他の試験と共通の項目のため、そのままにしています）。

## サイトへの組み込み（別作業）

手順は [試験バージョンの改定・廃止のお知らせ](exam-version-lifecycle.md) の「新バージョンへ切り替えるとき」のとおりです。DVA 固有の注意点だけ挙げます。

- `js/quiz.js` の `EXAM_MOCK_CONFIG`: `questionCount: 65` / `timeLimitMin: 130` / `level: 'Associate'`（130 分は認定ページの記載）
- `sw.js` のプリキャッシュ: `./js/data/dva-c03.js` と `./js/data/cards/dva-c03.js`
- 学習記録の引き継ぎ: `MIGRATION_DVA_C02_TO_C03` を使い、旧 2.3 / 3.3 / 3.4 をそのまま同じ番号に読み替えない
- `js/data/exam-lifecycle.js` の `dva-c02` のエントリ（「旧版準拠」のお知らせ）は、切り替えと同時に不要になります。出典の「DVA-C03 試験ガイド（英語）」は、現在は日本語版も公開されています
- `tests/cards.spec.mjs` の `OTHER_EXAMS`、`tests/exam-lifecycle*.spec.mjs`、`tests/routing-lang.spec.mjs`、`tests/trust-pages.spec.mjs` に `dva-c02` を前提にした箇所があります
- `js/data/offline-exam-bank.js`（API キー不要の模擬試験）は試験 ID ではなくレベルごとのプールから出題するため、`EXAM_MOCK_CONFIG` の `level` が Associate であれば DVA 固有の変更はありません（コメントに `DVA-C02` の記載が 1 か所あります）

## 検証

- **一次情報**: 試験ガイドの 10 ページ（日本語 / 英語）と認定ページを 2026-12-24 に取得し、ドメイン名・配点・タスク文・スキル文をデータと突き合わせました。spec には英語のタスク文とスキル数を照合用に書き写してあります。
- **リンク**: `node scripts/check-resource-links.mjs --only dva-c03 --fragments`（2026-12-25）… 344 URL 中、リンク切れ 0、リダイレクト 1（上記の Well-Architected）、ロケールによるリダイレクト 39（`aws.amazon.com` の英語 URL が `/jp/` に転送されるもの。他の試験と同じ）。新規カードの出典 11 URL も 200 を確認。
- **カバレッジ**: `node scripts/check-card-coverage.mjs --only dva-c03` … `units 241 / required 98  tasks 12/12  OK`。`node scripts/analyze-resource-coverage.mjs --only dva-c03` … リソースが 3 件未満のタスク 0。
- **テスト**: `tests/exam-data-dva-c03.spec.mjs` 17 件すべて通過。あわせて `tests/cards.spec.mjs` と `tests/exam-blueprint.spec.mjs` も通過（3 ファイルで 46 件）。データを故意に壊すと（配点、タスク文、URL、カードのタスク ID、対応表の移行先など）spec が失敗することも確かめました。
- **未確認**: サイトへの組み込みをしていないため、ブラウザでの表示と模擬問題の生成は確認していません。AWS Skill Builder の URL は、どのパスでも 200 を返すためリンクチェックでは存在を確かめられず、認定ページからリンクされていることを根拠にしています。
