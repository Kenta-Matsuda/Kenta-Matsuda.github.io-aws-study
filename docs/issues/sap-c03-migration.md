# SAP-C03 への移行（Solutions Architect - Professional の試験データ・カード・移行マップ）

- 依頼: 「試験サイトにおける、試験バージョンと内容の最新化」
- 作業日: 2026-12-24 〜 2026-12-25（AWS の公式ページはこの 2 日間に取得して確認）
- 前提: [試験バージョンの改定・廃止のお知らせ](exam-version-lifecycle.md) の「新バージョンへ切り替えるとき」の手順 1（学習データの作成）に当たる作業です。

## 背景

AWS は 2026-11-17 に Solutions Architect - Professional を **SAP-C02 から SAP-C03 へ切り替えました**（SAP-C02 の受験は 2026-11-16 まで）。サイトの学習データは SAP-C02（4 ドメイン・20 タスク）のままだったため、SAP-C03 の試験ガイドに沿ったデータを新しく用意しました。

このブランチで追加したのは次の 5 つです。**サイトへの配線（`js/exams.js` など）は含みません**（[配線時の注意](#配線時の注意このブランチの範囲外) を参照）。

| ファイル | 内容 |
| --- | --- |
| `js/data/sap-c03.js` | 試験データ `SAP_C03`（5 ドメイン・21 タスク・リソース 359 件） |
| `js/data/cards/sap-c03.js` | ケースカード `CARDS_SAP_C03`（34 枚・177 ユニット） |
| `js/data/migrations/sap-c02-to-sap-c03.js` | 旧 ID → 新 ID の移行マップ `MIGRATION_SAP_C02_TO_C03` |
| `tests/exam-data-sap-c03.spec.mjs` | 上の 3 つを検査する spec（ブラウザ不要） |
| `docs/issues/sap-c03-migration.md` | この文書 |

## 公式に変わったこと

出典はすべて AWS の公式ページです。

- 試験ガイド: [AWS Certified Solutions Architect - Professional (SAP-C03)](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html)（[英語](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html)）
- 比較ページ: [Comparison of SAP-C02 and SAP-C03](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html)（[日本語](https://docs.aws.amazon.com/ja_jp/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html)）
- 対象サービス一覧: [In-Scope and Out-of-Scope Services and Features](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-in-scope-services.html)
- 認定ページ: [AWS Certified Solutions Architect - Professional](https://aws.amazon.com/jp/certification/certified-solutions-architect-professional/)

### 試験の基本情報

| 項目 | SAP-C03 | 出典 |
| --- | --- | --- |
| 提供開始 | 2026-11-17（SAP-C02 は 2026-11-16 まで） | 比較ページ |
| 問題数 | 採点対象 65 問 + 採点対象外 10 問 = **75 問** | 試験ガイド |
| 出題形式 | 択一選択 / 複数選択 | 試験ガイド |
| 合格スコア | 100〜1,000 の換算スコアで **750**（セクションごとの合格は不要） | 試験ガイド |
| 試験時間 | **180 分** | 認定ページ（試験ガイドには記載なし） |
| 受験料 | 300 USD | 認定ページ（試験ガイドには記載なし） |
| 想定する受験者 | AWS のサービスでクラウドソリューションを設計・実装した経験が 2 年以上 | 試験ガイド |

問題数・試験時間・レベルは SAP-C02 のときの模擬試験設定（75 問 / 180 分 / Professional）と同じです。

### ドメインと配点（4 → 5 ドメイン）

| SAP-C02 | 配点 | SAP-C03 | 配点 | タスク数 |
| --- | --- | --- | --- | --- |
| 第 1 分野: 複雑な組織に対応するソリューションの設計 | 26% | 第 1 分野: クラウド向けに構築されたアーキテクチャの設計と実装 | 25% | 5 |
| 第 2 分野: 新しいソリューションのための設計 | 29% | 第 2 分野: セキュリティ、コンプライアンス、ガバナンス | 25% | 5 |
| 第 3 分野: 既存のソリューションの継続的な改善 | 25% | 第 3 分野: コストを最適化したアーキテクチャの設計 | 15% | 4 |
| 第 4 分野: ワークロードの移行とモダナイゼーションの加速 | 20% | 第 4 分野: 回復力、移行、事業の継続性 | 15% | 3 |
| — | — | 第 5 分野: 運用上の優秀性とオートメーション | 20% | 4 |

SAP-C02 は「誰のために設計するか」（組織・新規・既存・移行）で分かれていましたが、SAP-C03 は「何を設計するか」（アーキテクチャ・セキュリティ・コスト・回復力と移行・運用）で分かれています。そのため旧タスクの内容は複数の新タスクへ散らばりました（[対応表](#旧タスク--新タスクの対応表)）。試験ガイドの書き方も「知識 / スキル」の箇条書きから、タスクごとの「スキル 1.1.1」形式（全 115 スキル）に変わっています。

日本語の試験ガイドは、第 4 分野の名称が配点一覧では「レジリエンス、移行、事業の継続性」、分野のページでは「回復力、移行、事業の継続性」と揺れています。データは分野ページの表記に合わせました。

### 追加された内容（比較ページ「Additions of content」）

| 新タスク | 追加されたスキル（要旨） |
| --- | --- |
| 1.1 | サーバーレスのデータ処理・分析パイプライン、耐久実行のマルチステップワークフロー、サービスメッシュ（VPC Lattice / ECS Service Connect）、コンテナイメージのスキャンとライフサイクル、イングレスパターン、WebSocket / pub-sub、マルチテナントの分離 |
| **1.2（新設）** | 生成 AI の統合（マルチアカウントを含む）、ツールと統合する AI エージェント（Amazon Bedrock AgentCore / ナレッジベース）、ML 推論（SageMaker AI エンドポイント）、RAG の取り込み・取得戦略 |
| 1.3 | ハイブリッドコンピュート（EKS Anywhere / ECS Anywhere / Outposts / Local Zones） |
| 1.4 | IPv6 の採用とデュアルスタック移行 |
| 1.5 | データレイク / レイクハウス、リアルタイム・バッチの分析パイプライン、データカタログとクロスアカウント共有 |
| 2.1 | アプリケーションの認証・認可（Cognito / OAuth 2.0 / EKS Pod Identity）、ハイブリッド・マルチクラウドのワークロード ID（IAM Roles Anywhere） |
| 2.2 | 耐量子暗号（ML-DSA / ML-KEM） |
| 2.4 | データレジデンシー、コンプライアンス証跡の収集と報告（AWS Artifact）、脅威モデリングなどのリスク評価 |
| **2.5（新設）** | 生成 AI のコンテンツフィルタリング（Amazon Bedrock ガードレール）、生成 AI / エージェンティック AI のアクセスコントロール（AgentCore Identity）、承認を含む人間による監督ワークフロー（Step Functions） |
| 3.1 | AI/ML ワークロードのコスト最適化（サービス階層、バッチ、キャッシュ） |
| 3.2 | AI/ML のデータ転送コスト（クロスリージョン推論のルーティング） |
| 3.4 | コスト効率のよいオブザーバビリティ（ログのフィルタリング、メトリクス集約、保持期間） |
| 4.2 | マルチクラスターのコンテナ戦略（EKS / ECS） |
| 5.2 | パイプラインでのセキュリティスキャンと署名、マルチアカウント・マルチリージョンのパイプライン、AI/ML アプリケーションの評価（Amazon Bedrock Evaluations） |
| 5.3 | コンテナの監視（Container Insights）、AI/ML ワークロードのメトリクス、ユーザー体験の監視（CloudWatch Synthetics / RUM） |
| 5.4 | 安全制約付きの修復（サーキットブレーカー、レート制限、バルクヘッド、指数バックオフ付きリトライ）、自動ランブックとインシデント対応 |

### 削除された内容（比較ページ「Deletions of content」）

- SAP-C02 第 2 分野タスク 1 から「アプリケーションのアップグレードパス」「AWS への委任」
- SAP-C02 第 4 分野タスク 2 から「移行ツールのセキュリティ」

比較ページは「ブループリントの文面から消えても、他のスキルに暗黙に含まれる場合があり、完全に範囲外とは限らない」と注記しています。比較ページが削除として挙げているのはこの 3 項目だけで、タスクごと削除されたものは挙げていません。

### 対象サービス一覧の変更

- **追加**: Amazon Bedrock、Amazon Data Lifecycle Manager、Amazon MemoryDB、Amazon Security Lake、Amazon Verified Permissions、Amazon VPC Lattice、AWS Application Auto Scaling、AWS CDK、AWS Clean Rooms、AWS Cloud WAN、AWS CodeCommit、AWS Cost Categories、AWS Data Transfer Terminal、AWS Distro for OpenTelemetry、AWS Fault Injection Service、AWS Local Zones、AWS Resilience Hub、AWS Transform、AWS Verified Access、リザーブドインスタンス
- **カテゴリごと削除**: AWS IoT の全サービス、エンドユーザーコンピューティング（AppStream 2.0 / WorkSpaces）、メディアサービス（Elastic Transcoder / Kinesis Video Streams）
- **親サービスに集約**: 個別の AI/ML サービス（Comprehend、Fraud Detector、Kendra、Lex、Personalize、Polly、Rekognition、Textract、Transcribe、Translate）は Amazon Bedrock と Amazon SageMaker AI に置き換え
- **個別に削除**: Amazon CodeGuru、Amazon Lightsail、Amazon Managed Blockchain、Amazon Pinpoint、Amazon SES、AWS Amplify、AWS App Runner、AWS Batch、AWS CodeArtifact、AWS Data Exchange、AWS Device Farm、AWS Health Dashboard、AWS License Manager、AWS Proton、AWS Service Catalog、AWS Wavelength
- **範囲外に追加**: Amazon Braket、Amazon Comprehend Medical、Amazon IVS、Amazon Lightsail、Amazon RDS Custom for Oracle、Amazon Transcribe Medical、AWS DeepComposer、AWS DeepRacer、AWS Elemental MediaConvert、AWS Elemental MediaLive、AWS Ground Station

対象サービス一覧は「網羅的ではない」と明記されており、親サービス名だけが載っています（例: スキル 2.1.1 が名指しする IAM Identity Center や、スキル 1.2.2 / 2.5.2 の AgentCore は一覧にありません）。**AWS Migration Hub、AWS Application Discovery Service、AWS Snow Family、AWS Trusted Advisor、Amazon Macie、AWS AppConfig は SAP-C03 の一覧に見当たりませんが、比較ページの「削除」にも挙がっていません。** 範囲外になったのか省略されただけなのかは公式ページからは判断できないため、[レビューが必要な箇所](#機械が準備した部分と人間のレビューが必要な箇所) に挙げています。

## 旧タスク → 新タスクの対応表

`js/data/migrations/sap-c02-to-sap-c03.js` の `taskMap` と同じ内容です。新タスクは関連の強い順で、**太字**は比較ページの再分類リスト（Recategorizations of content）に載っている公式の対応、それ以外は両方の試験ガイドのタスク内容からトピックで補った対応です。比較ページは旧タスク 2.3 / 3.4 / 4.1 / 4.3 に一切触れていないため、この 4 つはトピックだけで対応付けています。

| 旧タスク（SAP-C02） | 新タスク（SAP-C03、関連の強い順） | 補足 |
| --- | --- | --- |
| 1.1 ネットワーク接続戦略を設計する | **1.4**、1.3 | ハイブリッド接続・ハイブリッド DNS は 1.3 |
| 1.2 セキュリティコントロールを規定する | **2.1**、**2.2**、**1.4**、2.3 | 集中的なセキュリティ通知・監査は 2.3 |
| 1.3 信頼性とレジリエンスに優れたアーキテクチャを設計する | 4.2、4.3、**3.4**、5.4 | 公式の対応は「コストを最適化した保持期間でのバックアップ」だけ。RTO / RPO と DR 戦略は 4.2 |
| 1.4 マルチアカウント AWS 環境を設計する | **2.3**、**5.3**、**5.1**、**1.1**、**4.3** | すべて公式 |
| 1.5 コスト最適化と可視化の戦略を決定する | **3.3**、3.1、3.4 | 購入オプションは 3.1 |
| 2.1 ビジネス要件を満たすデプロイ戦略を設計する | **5.2**、**5.1** | すべて公式 |
| 2.2 事業の継続性を確保するソリューションを設計する | **4.2**、4.3 | |
| 2.3 要件に基づいてセキュリティコントロールを決定する | 1.4、2.2、2.1、2.3 | 公式の記載なし。ネットワークセキュリティ / 暗号化 / 最小権限 / パッチ管理 |
| 2.4 信頼性の要件を満たす戦略を策定する | 4.3、**1.1**、**5.4**、**1.5**、1.4 | 回復力のあるアーキテクチャは 4.3、DNS ルーティングは 1.4 |
| 2.5 パフォーマンス目標を満たすソリューションを設計する | **3.1**、1.5、1.1 | 公式の対応は「性能に基づくライトサイジングとスケーリング」 |
| 2.6 ソリューションの目標と目的を達成するためのコスト最適化戦略を決定する | **3.1**、**3.2**、**3.4**、3.3 | |
| 3.1 全体的な運用上の優秀性を高めるための戦略を作成する | **5.3**、**5.4**、**4.3**、**4.2** | すべて公式 |
| 3.2 セキュリティを向上させるための戦略を決定する | **2.3**、**2.4**、**5.1**、**4.3** | すべて公式 |
| 3.3 パフォーマンスを改善するための戦略を決定する | **3.2**、**1.1**、**5.3**、1.5、3.1 | |
| 3.4 信頼性を向上させるための戦略を決定する | 4.3、5.4、4.2、1.5 | 公式の記載なし |
| 3.5 コスト最適化の機会を特定する | **3.3**、**3.4**、3.1、3.2 | |
| 4.1 移行が可能な既存のワークロードとプロセスを選択する | 4.1 | 公式の記載なし（スキル 4.1.1 の検出・ポートフォリオ評価に相当） |
| 4.2 既存ワークロードの最適な移行アプローチを決定する | **4.1**、**1.3** | すべて公式 |
| 4.3 既存ワークロードの新しいアーキテクチャを決定する | 4.1、1.5、1.1 | 公式の記載なし（リプラットフォーム / ストレージ・DB の選定 / コンピュートとコンテナ） |
| 4.4 モダナイゼーションと機能強化の機会を決定する | **4.1**、**1.1**、**1.3** | すべて公式 |

- どの旧タスクからも対応しない新タスク（`addedTasks`）: **1.2** と **2.5**（AI 関連の新設タスク）
- 対応先のない旧タスク（`removedTasks`）: なし
- `domainMap` は `taskMap` から導いたドメイン単位の対応です（旧第 1 分野 → 新 2・1・3・4・5、旧第 2 分野 → 新 3・4・1・5・2、旧第 3 分野 → 新 3・4・5・2・1、旧第 4 分野 → 新 4・1）。
- マップ内の ID はすべて文字列です。試験データのドメイン ID は数値なので、突き合わせるときは `String(domain.id)` を使ってください。
- 対応は多対多で、「旧タスクの内容は今これらの新タスクで問われる」という意味です。配分の重みではないので、スコアや件数を均等に割り振る用途には使えません。1 つだけ選ぶ場合は先頭を使います。

## 引き継いだもの / 新しく書いたもの

### 試験データ（`js/data/sap-c03.js`）

| 部分 | 扱い |
| --- | --- |
| ドメイン名・配点・タスク名・スキル（日英） | **公式の試験ガイドの文言をそのまま**書き写し（日英とも言い換えなし）。115 スキルを `description` / `descriptionEn` に「スキル 1.1.1: …」の形で収録 |
| ドメインの説明文、タスクの `knowledge` / `knowledgeEn` | 新規作成（公式のスキルに出てくるサービス・概念を並べたもの） |
| 学習ステップ 1〜5 | SAP-C02 から引き継ぎ。試験ガイドのリンクを SAP-C03 に、Skill Builder のリンクを認定ページが案内している SAP-C03 の Exam Prep プランに変更（後述） |
| リソース 359 件 | 139 件は SAP-C02 から引き継ぎ（新タスクへ付け替え）、82 件はこのリポジトリの他試験のデータにある確認済みリンクを再利用、138 件は新規（URL が 200 を返すことを確認し、ページのタイトル・概要から日英の説明を作成） |

リソースはタスクあたり 12〜21 件（中央値 18 件）です。内訳は AWS ドキュメント 233、AWS Blogs 50、Black Belt 45、ホワイトペーパー 28、Amazon Builders' Library 3 件です。

学習ステップで変えた点:

- ステップ 2: 試験ガイドのリンクを SAP-C03（`solutions-architect-professional-03`）へ。
- ステップ 3 / 5: Skill Builder のリンクを `https://skillbuilder.aws/category/exam-prep/solutions-architect-professional-SAP-C03` へ。これは AWS の認定ページが「Exam Prep プラン」として案内している URL です。SAP-C02 のデータにあった公式練習問題集への検索リンクは、SAP-C03 版の URL を確認できなかったため載せていません（無料かどうかも確認できていないので、説明文から「無料」を外しました）。
- ステップ 4: 学習順の説明を 5 ドメインに更新。Well-Architected Framework の英語 URL は、リダイレクトされない `framework/framework.html` にしました。

### 引き継がなかった SAP-C02 のリソース（31 URL）

SAP-C02 のデータにあった 170 URL のうち 139 URL を引き継ぎ、31 URL を外しました。

| 理由 | 外した URL |
| --- | --- |
| ページが廃止され、別のページへリダイレクトされる | Hybrid Connectivity ホワイトペーパー（Direct Connect ユーザーガイドへ）、Practicing CI/CD on AWS ホワイトペーパー 2 件（Well-Architected DevOps Guidance へ。代わりに DevOps Guidance を追加） |
| ページの内容が別のものに変わった | Amazon ECS Blue/Green Deployments（`deployment-type-bluegreen.html` は CodeDeploy 方式の説明になったため、ECS ネイティブのブルー/グリーンのページに差し替え） |
| サービスが終了予定・新規受付終了 | What is AWS Migration Hub?（Migration Hub と Application Discovery Service は 2027-03-31 に終了予定。AWS は AWS Transform への移行を案内）、Snowball Edge の Black Belt（Snowball Edge は新規のお客様への提供を終了） |
| 対象サービス一覧から外れた / スキルに登場しない | What is AWS Health?（AWS Health Dashboard は一覧から削除）、What is AWS AppConfig?（スキルに登場せず、一覧にもない） |
| 資料が古く、新しい資料に差し替え | Migration Evaluator（最終更新 2023-05。AWS Transform の評価機能のページを追加）、2021 年の DMS Black Belt（2025 年版に差し替え）、What is Amazon GuardDuty?（Organizations での GuardDuty 管理のページに差し替え） |
| 対応する SAP-C03 のスキルがない、または件数調整 | VPC Reachability Analyzer のブログ、自動トラフィックエンジニアリングのブログ、Transit Gateway のトラブルシューティング（re:Post）、Shield Advanced の Black Belt、Multi-Region Application のブログ Part 1 / Part 2、DR with AWS managed services Part 2、PERF01-BP07、EC2 のインスタンスタイプ / プレイスメントグループ / EC2 フリートの配分戦略 / スポットインスタンスの使用、Reliability Pillar の「Plan for DR」章、Security Hub のオートメーション、Guide for AWS large migrations の導入ページ、コンピュートの Decision Guide、Fargate 入門と OpenSearch ログワークロードの Black Belt、イベント駆動アーキテクチャの製品ページ、Lambda のイベント駆動アーキテクチャのページ |

### カード（`js/data/cards/sap-c03.js`）

- **引き継ぎ: 26 枚・134 ユニット。** SAP-C02 のケースカードを ID も本文もそのまま持ってきて、カードと判断ポイントの `tasks` だけをトピックで SAP-C03 のタスクへ付け替えました。**出典は読み直していない**ので、`verifiedAt` は採掘日の `2026-10-19` のままです。カード ID（`sap-case-…`）と判断ポイントの ID（`d1` など）は変えていないので、問題に記録されるユニット ID（`カード ID#判断ポイント ID`）も SAP-C02 のときと同じです。
- **新規: 8 枚・43 ユニット。** AWS の公式ページを取得して読み、採掘しました（`verifiedAt: '2026-12-25'`）。6 枚（31 ユニット）は SAP-C02 に相当する内容がなかったタスク 1.2 と 2.5 向け、2 枚（12 ユニット）は引き継いだカードだけでは在庫が薄かったタスク 5.3（2 ユニット）と 1.5（4 ユニット）の補充です。

| 新規カード | 出典（AWS 公式） | 判断ポイント | タスク |
| --- | --- | --- | --- |
| `sap-case-rag-option-selection` | Prescriptive Guidance「Choosing a Retrieval Augmented Generation option on AWS」（Retrieval Augmented Generation options and architectures on AWS） | 6 | 1.2（一部 1.5） |
| `sap-case-sagemaker-inference-options` | SageMaker AI「Inference options in Amazon SageMaker AI」 | 4 | 1.2 / 3.1 |
| `sap-case-agentcore-agent-platform` | 「What is Amazon Bedrock AgentCore?」（Gateway / Policy のページも参照） | 5 | 1.2 / 2.5 / 5.3 |
| `sap-case-bedrock-guardrails-enforcement` | 「Detect and filter harmful content by using Amazon Bedrock Guardrails」（IAM 条件キー / enforcements のページも参照） | 6 | 2.5 / 2.3 / 2.4 / 2.1 |
| `sap-case-agentic-human-in-the-loop` | Well-Architected Agentic AI Lens「AGENTSEC04-BP02 Human-in-the-loop for critical decisions」 | 6 | 2.5 / 2.4 |
| `sap-case-agentcore-identity-auth-patterns` | AgentCore Identity「Supported authentication patterns」 | 4 | 2.5 / 2.1 |
| `sap-case-cloudwatch-multi-account-observability`（補充） | 「CloudWatch cross-account observability」（ログの集約ルール / クロスアカウントのサブスクリプション / クロスアカウント・クロスリージョンのコンソールのページも参照） | 6 | 5.3 / 2.3 |
| `sap-case-database-service-selection`（補充） | AWS Decision Guide「Choosing an AWS database service」 | 6 | 1.5 / 3.4 / 4.1 |

引き継いだカードで、`tasks` 以外に手を入れたのは次の 5 枚だけです。

| カード | 変更 |
| --- | --- |
| `sap-case-cicd-deployment-methods` | `source.note` に追記: 出典 URL が 2026-12-25 時点で DevOps Guidance へリダイレクトされ、元のページを閲覧できない |
| `sap-case-secrets-central-vs-decentral` | `source.note` を追加: d1 に出てくる AWS Service Catalog は SAP-C03 の対象サービス一覧から外れている |
| `sap-case-dr-backup-restore-rapid` | `source.note` を追加: d3 に出てくる AWS Health は SAP-C03 の対象サービス一覧から外れている |
| `sap-case-large-migration-7rs` | `source.note` を追加し、d5 の `services` の「AWS Application Discovery Service」に「2027-03-31 に終了予定。AWS は AWS Transform への移行を案内」と注記 |
| `sap-case-portfolio-wave-planning` | 同上（d1 の `services`）。d4 の Migration Evaluator が一覧にないことも `source.note` に記載 |

`source.note` は問題生成のプロンプトには渡らないレビュー用のメモです。`services` の注記だけはプロンプトに渡ります（終了予定のサービスを正解として出題しないようにするためです）。

タスクごとのユニット数（1 つのユニットが複数のタスクに属する場合はそれぞれで数えます）:

| 1.1 | 1.2 | 1.3 | 1.4 | 1.5 | 2.1 | 2.2 | 2.3 | 2.4 | 2.5 | 3.1 | 3.2 | 3.3 | 3.4 | 4.1 | 4.2 | 4.3 | 5.1 | 5.2 | 5.3 | 5.4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 13 | 15 | 16 | 28 | 10 | 9 | 7 | 34 | 5 | 17 | 5 | 7 | 8 | 6 | 23 | 20 | 5 | 5 | 9 | 8 | 11 |

全 21 タスクをカバーし、合計 177 ユニットで必要数（75 問 × 1.5 = 113）を満たしています。ただし在庫は偏っていて、**2.4（コンプライアンス要件）・3.1（AWS 料金モデル）・4.3（事業の継続性と回復力）・5.1（Infrastructure as Code）は 5 ユニット、3.4（ストレージとデータベースのコスト）は 6 ユニット**しかありません。模擬試験を繰り返すと、これらのタスクでは同じ判断ポイントが出題されやすくなります。

### 移行マップ（`js/data/migrations/sap-c02-to-sap-c03.js`）

新規作成です。形は次のとおりで、意味はファイル先頭のコメントと [対応表](#旧タスク--新タスクの対応表) に書いています。

```js
export const MIGRATION_SAP_C02_TO_C03 = {
  fromExamId: 'sap-c02',
  toExamId: 'sap-c03',
  effectiveDate: '2026-11-17',
  domainMap: { '1': ['2', '1', '3', '4', '5'], /* … */ },
  taskMap: { '1.1': ['1.4', '1.3'], /* … */ },
  removedTasks: [],
  addedTasks: ['1.2', '2.5'],
};
```

## 機械が準備した部分と、人間のレビューが必要な箇所

このブランチの内容は AI エージェントが公式ページを読んで準備したものです。次の箇所は人間の目で確かめてから公開してください。

1. **新規リソース 138 件の日英のタイトルと説明（`note` / `noteEn`）。** ページのタイトル・メタ情報・冒頭の段落から書いたもので、本文を通読してはいません。説明が内容とずれていないか、`level`（Level 200 / 300）と `recommend`（56 件、各タスク 1〜3 件）の付け方が妥当かを確認してください。
2. **リソースの件数。** タスクあたり 12〜21 件で、メンテナンス方針の「1 タスク 5〜10 件」を超えています。SAP-C03 はタスクあたりのスキルが多い（最大 13）ためですが、絞るかどうかの判断が必要です。
3. **`knowledge` / `knowledgeEn` とドメインの説明文。** 公式のスキルから拾ったキーワードの一覧で、公式の文言ではありません。`knowledge` / `knowledgeEn` は AI 検索のキーワード辞書（[#209](exam-guide-hyde-209.md)）にも使われます。
4. **Skill Builder のリンク（ステップ 3 / 5）。** Skill Builder はどのパスでも 200 を返すため、リンク検査では実在を確認できません。認定ページのリンク先をそのまま使っていますが、ブラウザで開けることを確認してください。SAP-C03 の公式練習問題集の URL が分かれば、ステップ 5 に追加してください。
5. **引き継いだカード 26 枚。** `tasks` の付け替えはトピックでの判断です（特に 2 つ目以降のタスクは「その判断ポイントがそのタスクの問題としても成り立つか」を確認してください）。出典は読み直していないため、内容は 2026-10-19 時点のものです。上の表で注記した 5 枚（Service Catalog、AWS Health、Application Discovery Service、Migration Evaluator、出典がリダイレクトされる CI/CD のカード）は、差し替えるか残すかの判断が必要です。
6. **新規カード 8 枚。** 数値と仕様は取得日（2026-12-25）のページ記載です。特に次を確認してください。
   - SageMaker AI の推論オプションのペイロードサイズ・処理時間の上限。
   - Amazon Bedrock ガードレールの強制（組織レベル / アカウントレベル、複数のガードレールの合成、Automated Reasoning ポリシーが使えないこと）。
   - AgentCore の各サービスの役割（ページの記載が更新されると不採用案の理由が変わります）。
   - RAG のカードは 2024-10-28 公開のガイドが出典で、対応データソースやベクトルデータベースの一覧は古い可能性があります（一覧の網羅性を問う問題には使わないよう `source.note` に記載）。同ガイドが挙げる Amazon Q Business と Amazon Kendra は SAP-C03 の対象サービス一覧にありません。
   - CloudWatch のカードの上限値（1 つのソースアカウントが共有できるモニタリングアカウントは 5 つまで、など）と、機能ごとの対応範囲（クロスアカウントオブザーバビリティはリージョン内、ログの集約ルールはルール作成後のログだけ、など）。
   - データベース選定のカードは、不採用案の 1 つに Amazon Aurora DSQL を使っています。対象サービス一覧には Amazon Aurora という親の名前しか載っていないため、正解には使っていません。選択肢として出題してよいかを判断してください。
7. **カードの在庫が薄いタスク（2.4、3.1、4.3、5.1、3.4 など）。** 追加の採掘が必要です。採掘の手順は `.kiro/agents/exam-content-maintainer.md` の「カード採掘」を参照してください。
8. **移行マップのトピックによる対応と並び順。** 公式の対応（太字）以外は判断です。学習記録の移行に使う前に、[対応表](#旧タスク--新タスクの対応表) を確認してください。
9. **対象サービス一覧にないサービスを扱うリソース。** AWS Trusted Advisor（タスク 3.1 に 1 件）、Amazon Macie（タスク 2.4 に 1 件）は、スキルの内容（ライトサイジング、データ保護）に合うので残しています。IAM Identity Center（タスク 2.1）はスキル 2.1.1 が名指ししているので残しています。
10. **試験時間（180 分）と受験料（300 USD）。** 試験ガイドには記載がなく、認定ページ（2026-12-24 取得）の記載です。

## 検証

- `node --check` … `js/data/sap-c03.js` / `js/data/cards/sap-c03.js` / `js/data/migrations/sap-c02-to-sap-c03.js` / `tests/exam-data-sap-c03.spec.mjs` がすべて通過。
- `tests/exam-data-sap-c03.spec.mjs`（14 件）… すべて通過。検査内容:
  - 公式の試験ガイドから書き写したオラクル（5 ドメインの名称と配点、21 タスクの ID と日英タイトル、タスクごとのスキル数）と試験データが一致し、配点の合計が 100 であること。
  - 既存の試験データ（DOP-C02）とキー構成が同じであること。
  - すべての URL が https で、AWS が所有するホストであること。
  - 「SAP-C02」の表記が、移行の経緯を説明するカードファイルのヘッダーコメント以外に残っていないこと。
  - カードが `validateCards` を通り、全タスクをカバーし、75 問 × 1.5 = 113 ユニット以上あること。新設タスク 1.2 / 2.5 に、SAP-C03 の提供開始後に採掘したユニットが 4 つ以上あること。
  - 移行マップが旧タスク 20 個（spec 内のフィクスチャ）をすべて持ち、公式の再分類リストの対応をすべて含み、実在する新タスクだけを指すこと。`domainMap` が `taskMap` と矛盾しないこと。
  - データを一時的に壊して（配点の変更、スキルの削除、http の URL、対応先の誤りなど）、該当するテストが失敗することも確認しました。
- `tests/cards.spec.mjs`（17 件）… すべて通過（既存のカードに影響なし）。
- `node scripts/check-resource-links.mjs --only sap-c03`（2026-12-25）… URL 652 件のうち 586 件が `ok`、66 件が `locale-redirect`（ロケールだけが違う同じページへのリダイレクト）で、リンク切れと別ページへのリダイレクトは 0 件。前述のとおり Skill Builder の 2 件は機械的には確認できません。
- `node scripts/analyze-resource-coverage.mjs --only sap-c03` … リソースが 0 件のタスク、3 件未満のタスク、種類が 1 つだけのタスクはいずれも 0。
- `node scripts/check-card-coverage.mjs --only sap-c03` … 177 ユニット、21 / 21 タスク。
- `node scripts/check-resource-links.mjs --urls "<カードの出典 URL>"`（2026-12-25）… 新規カード 8 枚の出典は 8 件とも `ok`。引き継いだカード 26 枚の出典は 25 件が `ok` / `locale-redirect`、1 件が別ページへのリダイレクト（上の表の `sap-case-cicd-deployment-methods`）。

## 配線時の注意（このブランチの範囲外）

- `EXAM_MOCK_CONFIG`（`js/quiz.js`）は `{ questionCount: 75, timeLimitMin: 180, level: 'Professional' }` です。`scripts/check-card-coverage.mjs` は設定がない試験を 65 問として計算するので、配線するまでは必要数が 98 と表示されます（実際の必要数は 113）。
- 試験 ID をキーにした箇所: `js/exams.js`（import / `ALL_EXAMS` / `EXAM_CATEGORIES` / `EXAM_HASH_MAP` の `#sap`）、`js/config.js`（`PUBLIC_EXAM_IDS`）、`sw.js` のプリキャッシュ（試験データとカード）、`js/data/exam-lifecycle.js`（`sap-c02` のエントリの削除）、`index.html` / `README.md` / `trust/index.html` / `en/trust/index.html` の試験コード表記、`tests/cards.spec.mjs` の `OTHER_EXAMS` など。
- 学習記録（XP 履歴・クイズ履歴・受験予定日など）は試験 ID をキーに端末へ保存されています。`sap-c02` の記録を `sap-c03` へ引き継ぐ場合は、移行マップの `taskMap` / `domainMap` を使ってください。
- API キー不要の本番形式（オフライン問題バンク）は試験 ID ではなくレベル（Professional）で共有しているため、SAP-C03 固有の変更はありません。ただし問題文に旧名称（「AWS Application Migration Service (MGN)」）が残っています。SAP-C03 の試験ガイドは「AWS Transform MGN（旧称 AWS Application Migration Service）」と表記しています。
