# アーキテクチャ道場: 出典と根拠

道場の問題（`js/data/dojo/<id>.js`）ごとに、もとにした AWS の記事と、技術的な記述の根拠をまとめた記録です。
問題を直すときは、ここにあるページを開き直して確かめ、この表も更新してください。書き方のルールは [architecture-dojo.md](architecture-dojo.md) にあります。

- 2027-01-01 に、作成とは別の担当（どちらも AI）が、正解と落とし穴の根拠になるページを読み直しました。人による確認はまだです。
- ページは要約つきの取得ツールで読みました。保存されたコピー（多くは 2026 年 10〜12 月）の場合があります。

## 先に作った 5 問（もとにしたページだけを確認）

| 問題 | もとにした内容 | ページ | 確かめた内容 |
| --- | --- | --- | --- |
| `static-global` | 非公開の S3 バケットを OAC で CloudFront だけに読ませ、エッジから配信する | <https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/getting-started-secure-static-website-cloudformation-template.html> | S3、CloudFront、OAC の構成で、S3 から直接ではなく CloudFront 経由だけで開ける |
| `ha-web` | 各層を複数の AZ に置き、ロードバランサーと Auto Scaling とマルチ AZ のデータベースを使う | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reliability-pillar/rel_fault_isolation_multiaz_region_system.html> | 本番のワークロードを 2 つ以上の AZ で動かし、別の AZ で自動的に置き換える。RDS はマルチ AZ レプリケーションを有効にする |
| `read-heavy` | よく読まれるデータをキャッシュし、有効期限で新しさと負荷の釣り合いを取る | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/performance-efficiency-pillar/perf_data_access_patterns_caching.html> | アクセスパターンに合うキャッシュ戦略を選び、すべてのデータに TTL などの無効化の方法を決める。ElastiCache を挙げている |
| `serverless-api` | API Gateway、Lambda、DynamoDB の組み合わせ | <https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/restful-microservices.html> | API Gateway が受け、Lambda が処理し、DynamoDB が保存する参照アーキテクチャ。日本語の URL でも本文は英語 |
| `async-orders` | 耐久性の高いキューを挟んで疎結合にする | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reliability-pillar/rel_prevent_interaction_failure_loosely_coupled_system.html> | 直接のやりとりではなく Amazon SQS のような中間の層でつなぐ。デッドレターキューの記述はないため、その部分は SQS のドキュメントに基づくと note に書いた |

## 2027-01 に足した 15 問

### `event-fanout` Mastering millisecond latency and millions of events: The event-driven architecture behind the Amazon Key Suite

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 密結合の仕組みを EventBridge のイベントバスに移した。1 つのサービスの障害が呼び出し元へ連鎖し、連携先を増やしにくかった | [AWS Architecture Blog（2026-02-04）](https://aws.amazon.com/blogs/architecture/mastering-millisecond-latency-and-millions-of-events-the-event-driven-architecture-behind-the-amazon-key-suite/) | Service-A の問題が多くの上流サービスへ連鎖した。単一バス・複数アカウントの構成を採用。以前は購読側の数が限られていた |
| 共有スキーマを使い、クライアント側（発行側のライブラリ）で発行前に検証する | 同上 | スキーマリポジトリを正本とし、クライアントライブラリが発行前にイベントを検証する |
| 専用の検証サービスは、遅延と、拡張・運用する対象が増える | 同上 | 中央集約の検証サービスも検討したが、追加インフラの管理、拡張の考慮、ネットワーク遅延を理由にクライアント側を選んだ |
| スキーマ検出はイベントからスキーマを推測し、内容が変わると新しいバージョンを登録する | [Inferring schemas from event bus events in EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-schemas-infer.html) | 検出を有効にすると固有のスキーマがレジストリに追加され、内容が変わると新しいバージョンが作られる。イベントバスに対して有効にする機能 |
| スキーマ検出は、形式に合わないイベントを止めない | AWS Architecture Blog（上記） | EventBridge のスキーマ検出には「native schema validation capabilities」がないと書かれている。上のドキュメントにも拒否や検証の記述はない |
| イベントバスは、条件に合うイベントを連携先ごとに届ける。1 つのイベントを複数の連携先へ送れる | [Amazon EventBridge event bus (default and Classic)](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html)、[What is the EventBridge Custom Event Bus?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html) | Classic はルールとターゲットで、Custom Event Bus はフィルターを持つサブスクライバーで送り先を決める。1 つのイベントが複数のルールに一致することがある |
| 発行側は、誰が受け取るのか、相手が受け取れる状態かを知らない | [Publish-subscribe pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/publish-subscribe.html) | 発行側は購読側を知らずに送れる。購読側が待ち受けているかどうかも、発行側にはわからない |
| 発行側が受け取る応答でわかるのは、バスに渡せたかどうかまで | [PutEvents](https://docs.aws.amazon.com/eventbridge/latest/APIReference/API_PutEvents.html) | 応答の Entries は取り込み（ingest）の成否で、成功ならイベント ID、失敗ならエラーコードが入る |
| 再試行には期間と回数の上限があり、使い切ると、DLQ がなければ破棄される | [How EventBridge retries delivering events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html)、[Retry policies and dead-letter queues](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-retry.html) | Classic の既定は 24 時間・185 回、Custom Event Bus の既定は 300 秒・5 回。どちらも、使い切ったイベントは DLQ がなければ破棄される（既定値は本文に書いていない） |
| イベントバスの配信先に SQS キューを指定できる | [Event bus targets in Amazon EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-targets.html)、[Subscribing to events on a Custom Event Bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-subscribers.html) | ターゲットの一覧に SQS があり、サブスクライバーの作成例でも送り先が SQS キュー |
| 共有キューでは、受信して削除したメッセージはほかのサービスに届かない。SQS は全員に配る仕組みではない | [What is Amazon Simple Queue Service?](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html)、[Amazon SQS（規範ガイダンス）](https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-integrating-microservices/sqs.html) | 処理中のメッセージは可視性タイムアウトの間ほかの受信に返らず、処理後に削除する。通常は 1 つの購読側で処理し、広く配るなら SNS と組み合わせる。1 組のメッセージに対し、消費者が 1 つの場合に向く |
| キューがイベントを保持し、連携先が自分のペースで取り出せる | 同上（What is Amazon SQS?） | メッセージは削除されるか保持期間が過ぎるまでキューに残る |
| 処理できないメッセージは、受信回数が上限を超えると DLQ に移り、原因を調べられる | [Using dead-letter queues in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html) | maxReceiveCount は DLQ に移るまでに受信できる回数。処理できなかった理由を調べるために隔離できる。redrive で戻せる |
| 同期の直接呼び出しは密結合になり、1 つの変更や障害がほかに及ぶ | [REL04-BP02 Implement loosely coupled dependencies](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_loosely_coupled_system.html) | 密結合では 1 つの変更がほかの変更を招く。API の直接呼び出しがアンチパターンに挙がり、EventBridge や SQS による分離を勧めている |

**ブログと今のドキュメントの違い**

- ブログの公開時の EventBridge はルールとターゲットの形です。今のドキュメントはこれを Custom Event Bus - Classic と呼び、新しいアプリケーションには、連携先がサブスクライバーを作る Custom Event Bus を勧めています。どちらでも正しくなるよう、本文では「連携先ごとに設定した条件」と書きました。
- スキーマ検出は、新しい Custom Event Bus では使えません（eb-schemas-infer）。本文では触れていません。
- ブログは DLQ と再試行を説明していません。「届かないときの備え」のスロットはドキュメントをもとに加えたもので、`source.note` に明記しました。

**確かめきれなかった点**

- 「スキーマ検出は形式に合わないイベントを止めない」を明言しているのはブログです。ユーザーガイドには、止めるとも止めないとも書かれていません。
- 通過率（同期呼び出しで通知が 6 割になるなど）は演出用の数値です。
- SNS トピックと連携先ごとの SQS キューの組み合わせも有効な設計ですが、選択肢には入れていません。

再確認: ブログ、スキーマ検出、Custom Event Bus、再試行ポリシーの英語ページを読み直し、learnMore の日本語版の題名も確認。「設定を足すだけで済みました」は、連携先のキューも用意する模範解答と合わないため「発行側のコードは変えずに済みました」に直し、イベントバスのリンク名をページの題名に合わせた。

### `saga-booking` Saga オーケストレーションパターン（Saga orchestration pattern）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 進行役がサービスを順番に呼び出し、失敗したら補償トランザクションで元の状態に戻す | [Saga orchestration pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html)、[Saga patterns](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-patterns.html) | 決済が失敗すると、進行役が補償トランザクションを実行してデータを最初の状態に戻す。Step Functions の Standard ワークフローで実装している |
| サービスごとに別のデータベースを持つと、2 フェーズコミットは使えない | Saga orchestration pattern（上記） | 取引が複数のデータベースに分かれ、全体を調整する 1 つの管理役がないため、2 フェーズコミットは選択肢にならない |
| 再試行が向くのは一時的なエラー。承認されない支払いには補償で対応する | Saga patterns（上記） | 基盤側の障害は再試行で先へ進め、無効な支払いのようなアプリケーション側の失敗は補償で前の状態へ戻す |
| 手順、エラー分岐、取り消しを 1 つの Lambda 関数に書くと、結びつきが強まり、コードが複雑になり、状態も自動で復旧しない | [Designing Lambda applications](https://docs.aws.amazon.com/lambda/latest/dg/concepts-application-design.html) | Lambda 関数の中に場当たり的なオーケストレーションを作らない。密結合、複雑な分岐、状態の自動復旧がないことが理由 |
| 通常の Lambda 関数には実行時間の上限があり、3 時間は待てない | [Configure Lambda Event Function timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)、[Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html?shortFooter=true) | 上限は 1,800 秒（30 分）。Lambda Managed Instances の非同期呼び出しなどは 5,400 秒（90 分）。どちらも 3 時間に届かない |
| durable functions は別扱いにする | [Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html) | チェックポイントと再生により最長 1 年実行できる。選択肢の説明で「durable functions ではないもの」と断った |
| Express は最長 5 分で、大量・短時間の処理向き。コールバック（タスクトークン）に対応しない | [Choosing workflow type in Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html) | 最長 5 分。大量のイベント処理に向く。`.waitForTaskToken` には対応しない |
| Standard は最長 1 年で、状態の切り替わりごとに実行の状態を保存する | 同上 | 最長 1 年。実行の状態は遷移の間に保存される。決済のような処理の調整に向く |
| タスクトークンを渡して一時停止し、返答で再開する | [Discover service integration patterns in Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html) | トークンが SendTaskSuccess などで返るまで、最長 1 年の上限まで待てる。人の承認や外部との連携が用途 |
| Catch でエラーを受け取り、取り消しの手順へ進む | [Handling errors in Step Functions workflows](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html) | 再試行で解決しないエラーは Catch の Next で指定した状態へ移る |
| ステートマシンに順番と分岐を任せ、各関数は業務の処理だけにする | Designing Lambda applications（上記）、[Creating event-driven architectures with Lambda](https://docs.aws.amazon.com/lambda/latest/dg/concepts-event-driven-architectures.html) | エラー処理、経路、分岐をコードから取り出せる。関数には業務ロジックだけが残る |
| 同じトークンのリクエストには最初の結果を返す。DynamoDB に記録できる | [REL04-BP04 Make mutating operations idempotent](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html) | 使用済みのトークンなら保存済みの応答を返す。DynamoDB は保存先の例。応答が届かなければ、同じトークンで安全に送り直せる |
| 時刻はべき等性のキーに向かない | 同上 | タイムスタンプをキーにするのはアンチパターン。時計のずれや、複数のクライアントが同じ時刻を使うことが理由 |
| 呼び出し先のサービスもべき等にする | Saga orchestration pattern（上記） | 障害時に繰り返し実行できるよう、参加するサービスはべき等にする必要がある |

**ブログと今のドキュメントの違い**

- 候補だった AWS Compute Blog の記事（2021-09-02）と規範ガイダンスのページは、同じサンプルを扱っています。ページのほうが注意点（べき等性、単一障害点など）まで書いてあるため、`source` にはページを選びました。ブログは docs ではないので `learnMore` に入れていません。
- どちらの例も注文、在庫、決済で、旅行予約ではありません。
- Lambda のタイムアウトの上限は、よく知られた 15 分ではなく、今のドキュメントでは 30 分です。本文に分数は書かず、出来事の待ち時間を 3 時間にしました。

**確かめきれなかった点**

- 規範ガイダンスの「AWS Step Functions を使用して、サーバーレス Saga パターンを実装する」には旅行予約（フライト、レンタカー、決済）の例があります。日本語版は読めましたが、英語版は本文を取得できなかったため、`learnMore` には入れていません。
- 「送り直しのリクエストは受付時刻が違うので別の予約とみなされる」は、時刻をキーにした場合の論理的な帰結で、同じ文がページにあるわけではありません。
- コスト指数（Standard を 2、Express を 1 とした）は課金の単位の違いをもとにした目安です。使い方によっては逆転することがあります。
- 参加するサービスが少ない場合は、進行役を置かないコレオグラフィも有効です。選択肢には入れていません。

再確認: Saga オーケストレーション、ワークフロータイプ、Lambda のタイムアウトと設計、REL04-BP04 を読み直し、learnMore の日本語版の題名も確認。2 フェーズコミットの説明を、ページと英語文に合わせて「管理役を置けない」から「管理役がない」に直した。

### `backup-vault` From fragmented to fortified: Motability Operations' journey to a unified backup strategy with AWS

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 元の事例：必須タグとバックアップポリシーで一元管理し、専用アカウントの論理エアギャップボールトへコピーする | [AWS Storage Blog](https://aws.amazon.com/blogs/storage/from-fragmented-to-fortified-motability-operations-journey-to-a-unified-backup-strategy-with-aws/) | ポリシーは必須タグで適用。各アカウントのボールトはガバナンスモード、中央のバックアップアカウントは論理エアギャップボールト（コンプライアンスモード）。アカウントごとの手動設定は漏れの危険を高める、とある |
| バックアップポリシーは組織の各アカウントに、変更できないプランとして現れる | [Backup policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_backup.html) | 有効なプランは各アカウントのコンソールに表示されるが、変更はできない |
| ポリシーやプランはタグで対象を選ぶ。条件に合うリソースが対象になる | [Backup policy syntax and examples](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_backup_syntax.html)、[Assign resources with AWS CLI](https://docs.aws.amazon.com/aws-backup/latest/devguide/assigning-resources-json.html) | タグのキーと値の両方が一致したときだけ含める |
| タグのないリソースの作成をポリシーで拒否できる | [Example SCPs for tagging resources](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_examples_tagging.html)、[Grant permission to tag Amazon RDS resources during creation](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/security_iam_id-based-policy-examples-grant-permissions-tags-on-create.html) | SCP で、指定のタグがない作成リクエストを拒否する例（EC2、Secrets Manager）。RDS では、指定のタグがない DB インスタンスの作成を拒否するポリシーの例 |
| 別リージョンへのコピーの目的 | [Creating backup copies across AWS Regions](https://docs.aws.amazon.com/aws-backup/latest/devguide/cross-region-backup.html) | 事業継続や、本番から一定の距離を離して保管する要件に役立つ |
| クロスアカウントのコピーは同じ組織のアカウントへ。アカウントの侵害や内部の脅威への備えになる | [Creating backup copies across AWS accounts](https://docs.aws.amazon.com/aws-backup/latest/devguide/create-cross-account-backup.html)、[Disaster recovery options in the cloud](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html) | 同じ組織に属することが条件。内部の脅威やアカウントの侵害を含む災害から守る助けになる |
| 通常のボールトのバックアップは、そのボールトのアカウントで復元する。コピーした先のアカウントで復元できる | 同じ「across AWS accounts」のページ、[Logically air-gapped vault](https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html) | あるアカウントから別のアカウントへの復元は非対応。別アカウントへコピーしてから、そこで復元する。比較表にも、通常のボールトは同じアカウントで復元とある |
| 本番の管理とバックアップの管理は境界を分ける | [REL09-BP05](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel09-bp05.html) | 本番を管理する ID でバックアップも管理し、信頼境界がない状態をアンチパターンとしている |
| アクセスポリシーは、誰が何をできるかを決める。削除できるかは与えた権限による | [Vault access policies](https://docs.aws.amazon.com/aws-backup/latest/devguide/create-a-vault-access-policy.html) | 復旧ポイントを削除できるかは、利用者に与えたアクセスで決まる。ポリシーを変更する操作（PutBackupVaultAccessPolicy など）も権限の対象。「管理者権限なら書き換えられる」はここからの帰結 |
| ガバナンスモードのロックは、十分な IAM 権限があれば外せる | [AWS Backup Vault Lock](https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html) | 十分な IAM 権限を持つ利用者がロックを外せる |
| コンプライアンスモードは、猶予期間の後は、どの利用者にも AWS にも外せない。ルートユーザーも保持期間中のバックアップを消せない。猶予期間中は変更できる | 同上 | 記述どおり。猶予期間は最短 3 日（シナリオには数値を書いていない） |
| 論理エアギャップボールトには、コンプライアンスモードのロックが必ず付く | [Logically air-gapped vault](https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html) | 比較表に、常にコンプライアンスモードのボールトロックでロックされるとある |

ブログと今のドキュメントの違い

- ブログは、論理エアギャップボールトを「顧客が決めた猶予期間の後に消せなくなる」と説明している。REL09-BP05 は、論理エアギャップボールトのロックには猶予期間がないとしている。シナリオの猶予期間の説明は、通常のボールトのコンプライアンスモードについてだけ書いた。

確かめきれなかった点

- SCP で「タグのない RDS の作成」を拒否する例そのものは見つからなかった（SCP の例は EC2 と Secrets Manager、RDS の例は IAM ポリシー）。文は「SCP などで」とした。
- コンプライアンスモードでも、AWS アカウントを閉鎖すると、停止期間の後にボールトの中身が削除される（Vault Lock のページに記載）。複雑になるため、シナリオには入れていない。

再確認: 元の事例、ボールトロック、論理エアギャップボールト、クロスアカウントとクロスリージョンのコピー、バックアップポリシー、SCP のタグの例、REL09-BP05、`learnMore` の日本語ページの題名を読み直した。シナリオの変更はなし。RDS のタグの IAM ポリシー例、バックアップポリシーの構文、ボールトのアクセスポリシーのページは開き直していない。

### `db-migration` Gearing up OLX Autos' platform by migrating from GCP to AWS using AWS DMS

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 元の事例：フルロードと CDC で先にコピーし、短い停止時間で切り替える。失敗に備える | [AWS Database Blog](https://aws.amazon.com/blogs/database/gearing-up-olx-autos-platform-by-migrating-from-gcp-to-aws-using-aws-dms/) | 切り替えの 2 日前に「Full load plus CDC」のタスクを開始。停止時間の始めに移行元のトラフィックを止め、15 分待って確認し、AWS へ切り替える。最大の国では一度ロールバックし、効率のよいロールバック戦略を持つよう勧めている |
| ダンプとリストアは、作成、コピー、復元の時間がかかり、切り替えの時間が長くなる | [Migration with native database tools and AWS DMS](https://docs.aws.amazon.com/prescriptive-guidance/latest/migration-database-rehost-tools/dms.html) | バックアップと復元、論理エクスポートは、サイズと所要時間のため切り替えの時間が長い。CDC を使う道具は停止時間がほぼゼロに近い |
| フルロードだけのタスクは既存のデータをコピーするだけ。コピーの間、停止できる場合に向く | [Components of AWS DMS](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Introduction.Components.html) | 既存データをコピーするだけの停止時間が取れるなら、よい選択肢だとある |
| フルロードと CDC：コピー中の変更を取り込み、フルロードの後に反映し続ける。書き込みを止め、残りの変更が流れ終わってから接続先を変える | 同上、[Creating a task](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Tasks.Creating.html) | フルロード中に変更を取り込み、後で反映。定常状態になったらアプリを止め、残りの変更を流し、移行先を指して再開する |
| レプリケーションには遅れがある | [Creating tasks for ongoing replication using AWS DMS](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Task.CDC.html)、[Troubleshooting latency issues](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Troubleshooting_Latency.html) | CDC はリアルタイムではなく、遅延は変動する。移行先への遅延は `CDCLatencyTarget` で監視できる |
| DMS はセカンダリインデックスや外部キーを自動では作らない | [Best practices for AWS Database Migration Service](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_BestPractices.html) | テーブルと主キーは作るが、セカンダリインデックス、外部キー、ユーザーなどは自動で作らない |
| データ検証は行ごとに比べ、違いを報告する。主キーか一意のインデックスが必要。フルロードの直後に始まり、CDC の変更も比べる | [AWS DMS data validation](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Validating.html) | 移行元の各行を移行先の対応する行と比べ、不一致を報告する |
| 検証だけのタスクを作れる（ダンプで移した場合にも使える） | [Data validation task settings](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Tasks.CustomizingTasks.TaskSettings.DataValidation.html) | `ValidationOnly` を true にすると、移行や複製をせずに検証だけを行う |
| 切り替え後、元の DB は古くなる。切り替え後のデータを戻すには、復元や逆向きの複製が要る | [Cutover stage](https://docs.aws.amazon.com/prescriptive-guidance/latest/best-practices-migration-cutover/cutover-stage.html) | 切り替えの後、元の DB は古くなりやすい。新しい取引を受けた後のロールバックでは、クラウドからデータを戻す必要が生じうる。DMS で別の DB へ複製しておく方法もある |
| 逆向きの CDC タスクで元の DB へ変更を反映し、戻れるようにする | [Step 8: Cut Over to PostgreSQL](https://docs.aws.amazon.com/dms/latest/sbs/chap-rdsoracle2postgresql.steps.cutover.html) | 任意の手順として、エンドポイントを逆にした CDC だけのタスクを作り、必要ならロールバックできるようにする |

ブログと今のドキュメントの違い

- ブログの検証は、自作スクリプトによる行数、データ型、照合順序などの比較。シナリオの正解は、今のドキュメントが強く勧める DMS のデータ検証にした。
- 逆向きの複製はブログには出てこない。AWS のドキュメントにもとづく。`source.note` にもそう書いた。

確かめきれなかった点

- 逆向き複製の手順は Oracle と PostgreSQL の例で確認した。Aurora MySQL から MySQL への同じ手順のページは開いていない。DMS の CDC のページは、双方向レプリケーションの対応エンジンとして MySQL と Aurora MySQL を挙げている。
- 行数の比較で値の違いが分からないことは、一般的な論理であり、出典はない。

再確認: 元の事例、DMS の構成要素、CDC、データ検証と検証だけのタスク、ベストプラクティス、カットオーバーステージ、逆向きの CDC の手順、`learnMore` の日本語ページの題名を読み直した。「一斉に切り替え」の説明に、切り替えのための書き込み停止を設けないことを明記した（判定の理由にだけ書かれていた）。元の DB へ戻すときも、残りの変更の反映を待つ書き方に直した。ダンプの規範ガイダンス、タスクの作成、遅延のトラブルシューティングのページは開き直していない。

### `dr-region` 保険会社がどのように 3 層アプリケーションのディザスタリカバリを実装するか

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 元の事例：パイロットライト、非同期レプリケーション、人の承認の後にヘルスチェックの状態を変える | [AWS Architecture Blog](https://aws.amazon.com/blogs/architecture/how-an-insurance-company-implements-disaster-recovery-of-3-tier-applications/)、[日本語訳](https://aws.amazon.com/jp/blogs/news/how-an-insurance-company-implements-disaster-recovery-of-3-tier-applications/) | RTO と RPO は 15 分未満が目標。パイロットライトを試験。DB ごとに非同期レプリケーション。Jenkins のパイプラインは手動承認から始まる。DB の昇格、アプリサーバーの起動の後に S3 のファイルを置き、CloudWatch アラーム経由で Route 53 のヘルスチェックを失敗させて切り替える。Route 53 のフェイルオーバーは自動で働くが、この顧客は手動で制御したかった、とある |
| バックアップと復元：復旧側でインフラの再デプロイも必要。IaC を使う | [Disaster recovery options in the cloud](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html) | データに加えて、インフラ、設定、アプリのコードを復旧リージョンに再デプロイする必要がある |
| パイロットライト：DB は常に動き、アプリサーバーは止めておく。追加の操作なしにはリクエストを処理できない。ウォームスタンバイは縮小した環境が常に動く | 同上 | データの複製に必要なリソースは常時稼働、アプリサーバーは「switched off」。両者の違いは、追加の操作なしにリクエストを処理できるかどうか。低い RPO には、復旧リージョンのデータストアへの継続的なデータ複製が最善とある（必須とは書いていない） |
| RTO の目安：バックアップと復元は時間単位、パイロットライトは数十分、ウォームスタンバイは分単位。RPO も同様 | [REL13-BP02](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel13-bp02.html) | バックアップと復元は RPO が時間、RTO は最大 1 日。パイロットライトは RPO が分、RTO が数十分。ウォームスタンバイは RPO が秒、RTO が分 |
| 費用の順：バックアップと復元 < パイロットライト < ウォームスタンバイ | [Defining your disaster recovery strategy](https://docs.aws.amazon.com/prescriptive-guidance/latest/strategy-database-disaster-recovery/defining.html) | 表の Cost 列が Low、Medium、High |
| 誤報で切り替わらないように、切り替えは人が始め、手順は自動化する | [REL13-BP02](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel13-bp02.html) | 誤報による不要で高くつく切り替えを避けるため、手順を自動化した手動開始のフェイルオーバーを勧めている |
| レコードの変更は Route 53 のコントロールプレーンの操作。大規模な障害では使えない場合がある。ヘルスチェックはデータプレーン | [REL11-BP04](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel11-bp04.html)、[Best practices for Amazon Route 53 DNS](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-dns.html) | レコードを変える API はコントロールプレーンで、まれにデータプレーンだけが動き続けることがある。復旧の経路でレコードを手で編集しない。ヘルスチェックなどデータプレーンの機能で切り替える |
| フェイルオーバーの構成では、主側が異常になると Route 53 が待機側を応答する | [Active-active and active-passive failover](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-types.html) | プライマリがすべて異常になると、正常なセカンダリだけを応答に含める |
| ヘルスチェックはエンドポイントのほか、CloudWatch アラームの状態も使える（承認で切り替える仕組みの前提） | [Types of Amazon Route 53 health checks](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-types.html) | 公開エンドポイント、CloudWatch アラーム、ARC のルーティングコントロールなどの種類がある |
| Elastic IP アドレスはリージョン専用で、別のリージョンへ移せない。同じリージョン内では付け替えられる | [Elastic IP addresses](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/elastic-ip-addresses-eip.html) | 特定のリージョンだけで使い、別のリージョンへ移せない。別のインスタンスに割り当て直せる |
| リードレプリカは非同期。別のリージョンに作れ、災害対策に使える | [Working with DB instance read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)、[Creating a read replica in a different AWS Region](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.XRgn.html) | 更新は非同期でコピーされる。別リージョンのレプリカの用途に災害対策があり、遅れは大きくなりうる |
| 昇格すると独立した DB になる。遅れの分は失われる場合がある。昇格するまで読み書きの処理は引き継げない | [Promoting a read replica](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.Promote.html)、上記ホワイトペーパー | レプリカの更新は元の DB より後になり、遅れは変動する。読み書きの処理を災害対策リージョンで動かすには昇格が必要 |
| マルチ AZ 配置は別の AZ のスタンバイへ同期レプリケーション、自動フェイルオーバー。リージョン全体の停止には備えられない | [Multi-AZ DB instance deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html)、[Failing over a Multi-AZ DB instance](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html)、[Resilience in Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/disaster-recovery-resiliency.html) | スタンバイは別の AZ に同期で置かれる。AZ はリージョンの中の区画。「リージョン停止に備えられない」はこの 2 点からの帰結 |
| スナップショットは別のリージョンへコピーできる。RPO はバックアップの頻度で決まる | [CopyDBSnapshot](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_CopyDBSnapshot.html)、上記ホワイトペーパー | 別リージョンへコピーできる。バックアップの頻度が達成できる復旧時点を決める |

ブログと今のドキュメントの違い

- ブログは Lambda、S3 のファイル、CloudWatch アラーム、ヘルスチェックを組み合わせて自作している。今のドキュメント（REL11-BP04、REL13-BP02）は Amazon Application Recovery Controller（ARC）の Region Switch やルーティングコントロールを勧めている。シナリオは「承認の結果でヘルスチェックの状態が変わる」とだけ書き、どちらの作り方でも成り立つようにした。
- ブログの DB は DB2、SQL Server、Oracle の標準機能による複製。シナリオは Amazon RDS のリードレプリカに置き換えた。

確かめきれなかった点

- 「スナップショットからの復元が数十分で終わるか」はデータ量などによるため、ドキュメントでは確かめられない。シナリオでは「スナップショット + パイロットライト」で RTO の要件が合格になる（RPO は不合格）。説明文では所要時間に触れていない。
- REL13-BP02 の日本語ページは、取得回数の上限で開けなかったため `learnMore` に入れていない。REL11-BP04 の日本語 URL は英語のページだったため入れていない。

再確認: 元の事例（英語版と日本語訳）、災害対策ホワイトペーパー、REL13-BP02、REL11-BP04、規範ガイダンスの表、Route 53 のベストプラクティスとヘルスチェックの種類、Elastic IP、リードレプリカの別リージョン作成と昇格、`learnMore` の日本語ページの題名を読み直した。「継続的な複製が前提」を「RPO を短くするには必要」に弱めた。バックアップと復元にリードレプリカを組み合わせたとき、「データの復元から始まった」と「複製済み」の説明が食い違っていたため、専用の判定を足した。マルチ AZ 配置とスナップショットのコピーのページは開き直していない。 その後、「手作業で DNS を書き換える」が数十分に間に合うとも読めたため、出来事に「レコードの変更は受け付けられない」という条件を足した（ありうることは REL11-BP04 のとおり。起きたこととしては創作）。

### `multi-account` Design principles for your multi-account strategy

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 本番とそれ以外を分ける。管理アカウントにワークロードを置かない | Design principles for your multi-account strategy https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/design-principles-for-your-multi-account-strategy.html | どちらも設計原則の見出し。管理アカウントには SCP が効かないため、置くリソースとデータを必要なものに限る。/ja_jp/ の URL でも本文は英語なので、出典は英語版にした |
| アカウントは強い分離の境界で、明示的に許可しない限り別アカウントのリソースは操作できない | SEC01-BP01 Separate workloads using accounts https://docs.aws.amazon.com/wellarchitected/latest/framework/sec01-bp01.html | アカウントは AWS で最上位の分離境界。意図して許可しない限り、ほかのアカウントのリソースにはアクセスできない。開発と本番の同居はアンチパターン |
| 費用はアカウントごとに集計される | 同上 / Benefits of using multiple AWS accounts https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/benefits-of-using-multiple-aws-accounts.html | 費用はアカウントにそのまま対応する。アカウントは費用配分の既定の単位 |
| タグだけでは制限されず、IAM ポリシーの条件として使う | Controlling access to AWS resources using tags https://docs.aws.amazon.com/IAM/latest/UserGuide/access_tags.html | タグでの制御は、ポリシーの条件要素（aws:ResourceTag など）にタグの情報を書いて行う |
| VPC が分けるのはネットワーク | How Amazon VPC works https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html | アカウント専用の仮想ネットワークで、ほかの仮想ネットワークから論理的に分離されている |
| リソースを変更、削除できるかどうかは IAM の権限で決まる | Amazon VPC policy examples https://docs.aws.amazon.com/vpc/latest/userguide/vpc-policy-examples.html | IAM ロールは既定では権限がなく、必要な API 操作を IAM ポリシーで許可する |
| SCP は権限の上限を決め、権限は与えない。メンバーアカウントのルートユーザーにも効く | Service control policies (SCPs) https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html | SCP は権限を付与しない。実際の権限は SCP と IAM などの共通部分。ルートユーザーを含む全ユーザーとロールに影響する |
| SCP は管理アカウントのユーザーやロールに効かない | 同上（日本語版も確認） / Best practices for the management account https://docs.aws.amazon.com/organizations/latest/userguide/orgs_best-practices_mgmt-acct.html | 影響するのはメンバーアカウントだけ。リソースを別アカウントに置く理由として挙げられている |
| 組織を作ったアカウントが管理アカウントになる | Terminology and concepts for AWS Organizations https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html | 管理アカウントは、組織を作るのに使ったアカウント |
| SCP で使わないリージョンの操作を拒否できる | Region deny control applied to the OU https://docs.aws.amazon.com/controltower/latest/controlreference/ou-region-deny.html | 指定リージョン以外の操作を制限する予防的コントロールで、実装は SCP。グローバルサービスなどは例外 |
| IAM ポリシーでもリージョンを制限できる。使わないリージョンは悪用されうる | ACCT.17 Restrict AWS API calls to used Regions only https://docs.aws.amazon.com/prescriptive-guidance/latest/aws-startup-security-baseline/acct-17.html | 各ユーザーとロールに拒否ポリシーを付ける。監視していないリージョンでのリソース作成を防ぐ。Organizations を使うなら SCP で一元的に強制できる |
| AWS Config ルールは評価して知らせる仕組みで、操作は拒否しない | AWS Config terminology and concepts https://docs.aws.amazon.com/config/latest/developerguide/config-concepts.html / Security OU, Security Tooling account https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture/security-tooling.html | 準拠しているかを評価して結果を示す。プロアクティブなルールもデプロイを防がない。SRA は発見的モードでの実行を求めている |
| 組織の証跡は全アカウントを記録し、メンバーアカウントからは停止も変更もできない。管理アカウントからはできる | Creating a trail for an organization https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html | メンバーアカウントは見るだけ。変更と削除は管理アカウントか委任管理者だけ |
| ログの保存先はログ専用のアカウント | Security best practices in AWS CloudTrail https://docs.aws.amazon.com/awscloudtrail/latest/userguide/best-practices-security.html / 上の SRA のページ | ログアーカイブ用の別アカウントを作り、組織の証跡を検討することを推奨。SRA では証跡の S3 バケットを Log Archive アカウントに置く |
| 権限があれば、証跡を止められる | 同じ CloudTrail のベストプラクティス | AWSCloudTrail_FullAccess を持つユーザーは、監査の重要な機能を無効にしたり変更したりできる |
| 証跡を止めても、届いていたログは残る | Turning off logging for a trail https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-turning-off-logging.html | 既存のログは S3 バケットに残る |
| イベント履歴は変更できないが、過去 90 日間の管理イベントだけ | How CloudTrail works https://docs.aws.amazon.com/awscloudtrail/latest/userguide/how-cloudtrail-works.html / Working with CloudTrail event history https://docs.aws.amazon.com/awscloudtrail/latest/userguide/view-cloudtrail-events.html | 90 日分の不変の記録。管理イベントのみ。継続的な記録には証跡かイベントデータストアを作る |

ブログと今のドキュメントの違い

- ブログは使っていません。Security Pillar 側の SEC01-BP01 には「履歴参照用で、今後廃止される」という注記があったため、最新のフレームワーク側のページで確認しました。

確かめきれなかった点

- 「盗まれた管理者の権限で IAM の拒否ポリシーを外せる」「証跡と同じアカウントのバケットのログを消せる」は、管理者権限を前提にした推論です。そのまま述べたページは開いていません。
- 同じアカウントに保存する構成でも、SCP で証跡の停止を拒否すれば守りを強められます。この教材の SCP は「使わないリージョンの拒否」だけと選択肢に書いてあります。
- /ja_jp/ の SEC01-BP01 とホワイトペーパーは英語で表示されたため、learnMore には入れていません。

再確認: ホワイトペーパー、SCP、組織の証跡、CloudTrail のベストプラクティスとイベント履歴を読み直し、learnMore の日本語版の題名も確認。シナリオの変更なし。

### `ddos-flood` How Scale to Win uses AWS WAF to block DDoS events

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例: ALB の前に CloudFront と AWS WAF を置き、プレフィックスリストと秘密のヘッダーで直接アクセスを防いだ | How Scale to Win uses AWS WAF to block DDoS events（AWS Architecture Blog、2025-07-14） https://aws.amazon.com/blogs/architecture/how-scale-to-win-uses-aws-waf-to-block-ddos-events/ | もとは ALB が唯一の入口。推奨パターンとして CloudFront 経由に変更。セキュリティグループはマネージドプレフィックスリストだけを許可し、ALB は共有の秘密ヘッダーを要求して、なければ 403 を返す |
| プレフィックスリストだけでは、攻撃者自身のディストリビューション経由のリクエストが通る | 同じブログ | 秘密ヘッダーの理由として、別の CloudFront ディストリビューションを ALB に向けてセキュリティグループを回避されるのを防ぐためと説明 |
| 同上 | Locations and IP address ranges of CloudFront edge servers https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/LocationsOfEdgeServers.html | プレフィックスリストは CloudFront のオリジン向けサーバーすべての IP 範囲を含む。CloudFront 以外からの通信を防ぐ |
| 同上 / VPC オリジンの説明（プライベートサブネット、自社のディストリビューションだけを許可） | Restrict access with VPC origins https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html | ALB、NLB、EC2 をプライベートサブネットに置ける。オリジンはインターネットから見つけられない。セキュリティグループでサービス管理の CloudFront-VPCOrigins-Service-SG を許可すると、自分のディストリビューションだけに絞れて、プレフィックスリストより厳しい |
| 秘密のヘッダーを ALB のルールで確認する。値は認証情報と同じように扱い、定期的に変更する | Restrict access to Application Load Balancers https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html | CloudFront がカスタムヘッダーを付け、ALB はヘッダーのあるリクエストだけを転送。値は秘密にし、認証情報として扱い、定期的なローテーションを推奨 |
| Shield Standard は追加料金なしで自動的に有効。防ぐのは、よくあるネットワーク層とトランスポート層の攻撃 | AWS Shield Standard overview https://docs.aws.amazon.com/waf/latest/developerguide/ddos-standard-summary.html（日本語版も確認） | 最も一般的で頻繁に起きるネットワーク層とトランスポート層の DDoS 攻撃から防御。全利用者に追加料金なし |
| レイヤー 7 の防御には AWS WAF のルールが必要 | AWS WAF or AWS Shield? https://docs.aws.amazon.com/decision-guides/latest/decision-guides/waf-or-shield.html | WAF はレイヤー 7、Shield は主にレイヤー 3 と 4。Shield は HTTP の中身を検査しない |
| HTTP フラッドは正規のリクエストに見える、アプリケーション層の攻撃 | Application layer attacks https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/application-layer-attacks.html | 正規の利用者からのように見える HTTP リクエストを送る攻撃。見分けにくい |
| レートベースのルールは送信元ごとに数えて制限する | Using rate-based rule statements in AWS WAF https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html / AWS WAF Rate-based rules https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/aws-waf-rate-based-rules.html | リクエストを集計キー（IP アドレスなど）ごとに数え、多すぎると制限する。HTTP フラッドへの対策として強く推奨 |
| 検知までに少し時間がかかる場合がある | Rate-based rule caveats in AWS WAF https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-caveats.html | 検知と制限まで遅れることがある（通常 30 秒未満、最大で数分） |
| DDoS 対策のマネージドルールが疑わしいリクエストにチャレンジを返す | Advanced Anti-DDoS protection using the AWS WAF Anti-DDoS managed rule group https://docs.aws.amazon.com/waf/latest/developerguide/waf-anti-ddos-advanced.html / Adding the Anti-DDoS managed rule group https://docs.aws.amazon.com/waf/latest/developerguide/waf-anti-ddos-rg-using.html | DDoS に加わっている可能性が高いリクエストを検知し、ラベルを付け、チャレンジする。追加料金あり |
| チャレンジを受けても正規の利用者は使い続けられる | CAPTCHA and Challenge in AWS WAF https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-and-challenge.html | チャレンジは利用者の操作なしに裏で実行され、ブラウザーかどうかを確認する |
| AWS WAF は ALB と CloudFront に関連付けられる。Global Accelerator には関連付けられない | Associating or disassociating protection with an AWS resource https://docs.aws.amazon.com/waf/latest/developerguide/web-acl-associating-aws-resource.html | 関連付けられるリソースの一覧に ALB と CloudFront があり、Global Accelerator はない |
| CloudFront に関連付けた WAF は、エッジの規模に合わせて拡張される | Amazon CloudFront（DDoS Resiliency） https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/cloudfront.html | CloudFront の WAF の処理能力は POP の処理能力に合わせてあり、リージョンの WAF の制約を受けない。ブログにも同じ趣旨の記述 |
| Global Accelerator は固定 IP で、近いエッジロケーションから AWS のネットワークを通して ALB へ届ける | How AWS Global Accelerator works https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-how-it-works.html | エニーキャストの固定 IP アドレス。利用者に最も近いエッジロケーションで受ける。ALB をエンドポイントにできる |
| Global Accelerator では、CloudFront だけを許可した ALB に利用者がつながらない | Guidelines and restrictions for client IP address preservation https://docs.aws.amazon.com/global-accelerator/latest/dg/preserve-client-ip-address.how-to-enable-preservation.html | ALB エンドポイントではクライアント IP が既定で保持される。セキュリティグループでクライアントの IP アドレスを許可しておく必要がある |
| ネットワーク ACL は IP アドレスを指定して拒否できる | Security groups and network ACLs (BP5) https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/security-groups-and-network-acls-bp5.html | CIDR、プロトコル、ポートで拒否ルールを書ける。攻撃元の IP がわかっているときに使える |
| ネットワーク ACL のルール数には上限がある | Amazon VPC quotas https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html | 既定は 20、引き上げても 40（受信と送信それぞれ） |
| CloudFront を通ると、ALB に届く通信の送信元は CloudFront 側の IP になる | Request and response behavior for custom origins https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html | 閲覧者の IP は X-Forwarded-For ヘッダーで伝わる。ELB が末尾に足すのは CloudFront のエッジサーバーの IP。上のプレフィックスリストの説明とも一致 |
| 台数を増やしてアプリケーション層の攻撃を吸収することもできる | Amazon EC2 with Auto Scaling (BP7) https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/amazon-ec2-with-auto-scaling-bp7.html | 自動でスケールするインスタンス群で、アプリケーション層の DDoS を含む急増を処理できる。このページは「履歴参照用」の注記あり |

ブログと今のドキュメントの違い

- ブログは「プレフィックスリスト + 秘密のヘッダー」を使っています。今のドキュメントには、ALB をプライベートサブネットに置ける VPC オリジンもあります。どちらも正解（星 3 つ）にしました。
- ブログのルールは自作のレート制限と CAPTCHA、Bot Control が中心です。ここでは今のドキュメントにある Anti-DDoS マネージドルールグループを使いました。

確かめきれなかった点

- Shield の概要ページ（ddos-overview.html）は、Standard と Advanced をまとめて「レイヤー 3、4、7 の保護を提供する」と書いています。Standard 単独の範囲は ddos-standard-summary.html と Decision Guide に従いました。
- 「台数を増やすと、攻撃を処理する分の費用がかかる」は、BP7 のページに費用の記述がなく、従量課金からの推論です。金額は書いていません。
- 「CloudFront 側の IP から届く」を、そのまま一文で述べたページは見つかっていません。上の 2 ページから読み取りました。

再確認: ブログ、VPC オリジン、Shield Standard、レートベースのルールと注意点、Anti-DDoS ルールグループ、ALB へのアクセス制限、CloudFront（DDoS Resiliency）、WAF の関連付け先、VPC のクォータ、Global Accelerator のクライアント IP 保持を読み直し、記述と一致することを確認（保存コピー）。learnMore の日本語ページ 4 本の題名も確認。「台数を増やす」を選ぶと、直後はエラーが出るのに合格文が「受けている間も処理できた」となっていたため、その説明と合格文を修正。

### `ops-access` SEC06-BP03 Reduce manual management and interactive access

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| SSH のポートを閉じ、Session Manager を使い、ログを残す。共有の秘密鍵は避ける | SEC06-BP03 Reduce manual management and interactive access https://docs.aws.amazon.com/wellarchitected/latest/framework/sec06-bp03.html | 22/tcp と 3389/tcp を許可しない。対話的な接続が必要なら Session Manager を使い、CloudWatch Logs か S3 へのログ記録を有効にする。共有の秘密鍵はアンチパターン。/ja_jp/ でも本文は英語なので、出典は英語版にした |
| Session Manager なら受信ポートも踏み台も SSH 鍵も不要で、使える人は IAM ポリシーで決める | AWS Systems Manager Session Manager https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html | 受信ポートを閉じられ、SSH 鍵、証明書、踏み台の管理が不要になる。IAM ポリシーだけで利用者と接続先を制御できる |
| SSH のポートを開けておく危険 | 同上 | 受信の SSH ポートを開けたままにすると、不正な操作を受けるリスクが大きく高まる |
| サーバー側から HTTPS で AWS に接続する | Step 1: Complete Session Manager prerequisites https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-prerequisites.html / Connect to an Amazon EC2 instance by using Session Manager https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/connect-to-an-amazon-ec2-instance-by-using-session-manager.html | 必要なのは HTTPS（443）の送信。SSM Agent が Session Manager に接続する。受信ポートもパブリック IP も不要 |
| 踏み台は外部に公開され、パッチと鍵の管理が必要 | Access a bastion host by using Session Manager and Amazon EC2 Instance Connect https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/access-a-bastion-host-by-using-session-manager-and-amazon-ec2-instance-connect.html | 外部ネットワークに公開されたサーバーは不正アクセスのリスクになる。最新のパッチが当たっていないとリスクになる。長期の SSH 鍵の保管にも触れている |
| コマンドを残すには、セッションログの保存先の設定が必要 | Step 4: Configure session preferences https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-configure-preferences.html / Logging session data using Amazon S3 (console) https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-logging-s3.html | S3 か CloudWatch Logs に送るよう設定する。S3 logging の Enable を選ぶ手順がある。実行したコマンドの報告に使える |
| セッションログにコマンドと出力が残る | SEC06-BP03（2025-02-25 版） https://docs.aws.amazon.com/wellarchitected/2025-02-25/framework/sec_protect_compute_reduce_manual_management.html | 実行したすべてのコマンドとその出力をログや S3 に残せる |
| CloudTrail には、誰がいつセッションを開始したかが残る | Logging AWS Systems Manager API calls with AWS CloudTrail https://docs.aws.amazon.com/systems-manager/latest/userguide/monitoring-cloudtrail-logs.html | StartSession の呼び出しがログに残る。リクエストした人と時刻がわかる |
| Session Manager を通した SSH とポート転送では、内容が記録されない | AWS Systems Manager Session Manager（上と同じページ） | どちらの場合もログ記録は利用できない。SSH がデータを暗号化し、Session Manager はトンネルになるだけのため |
| 認証情報を設定ファイルに書かない。Secrets Manager で自動ローテーションする | SEC02-BP03 Store and use secrets securely https://docs.aws.amazon.com/wellarchitected/latest/framework/sec02-bp03.html | 設定ファイルへの保存とローテーションしないことがアンチパターン。データベースのパスワードは Secrets Manager で自動ローテーション |
| Parameter Store には自動ローテーションがなく、データベースの認証情報には Secrets Manager が推奨される | AWS Systems Manager Parameter Store https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html | 比較表の認証情報ローテーションは None。SecureString は AWS KMS で暗号化。データベースの認証情報には Secrets Manager を推奨 |
| ローテーションは、シークレットとデータベースの両方を更新する。週 1 回にできる | Set up automatic rotation for Amazon RDS, ... secrets https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_turn-on-for-db.html | 両方の認証情報を更新する。rate() か cron() で予定を決められる（最短 4 時間ごと） |
| ローテーション後、古いパスワードは使えない。アプリは実行時に取得する | Move hardcoded database credentials to AWS Secrets Manager https://docs.aws.amazon.com/secretsmanager/latest/userguide/hardcoded-db-creds.html | ローテーションでパスワードが更新され、以前のものは無効になる。コードは Secrets Manager から直接取得する |
| アクセスキーに権限があれば、保管先からパスワードを取得できる | Identity-based policies（Secrets Manager） https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access_iam-policies.html / AWS KMS encryption for ... SecureString parameters https://docs.aws.amazon.com/systems-manager/latest/userguide/secure-string-parameter-kms-encryption.html | 必要なのは secretsmanager:GetSecretValue、または ssm:GetParameter と kms:Decrypt の権限 |
| IAM ユーザーのアクセスキーは、無効にするまで使える。持っている人は同じ権限を使える | Secure access keys https://docs.aws.amazon.com/IAM/latest/UserGuide/securing_access-keys.html | 長期のアクセスキーは手動で取り消すまで有効。キーを持つ人は同じレベルのアクセス権を持つ |
| IAM ロールの一時的な認証情報は、期限が切れる前に自動で更新される | Use an IAM role to grant permissions to applications running on Amazon EC2 instances https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html | 長期の認証情報を配る必要がない。インスタンスプロファイルがロールを渡し、認証情報は自動で更新される |

ブログと今のドキュメントの違い

- ブログは使っていません。

確かめきれなかった点

- Session Manager のログ記録が既定でオフかどうかを、はっきり書いたページは見つかりませんでした（session-manager-logging-auditing.html は本文を取得できず）。そのため「既定ではオフ」とは書かず、選択肢を「保存先を設定しない」構成にしました。
- 交互ユーザー方式のローテーションでは、直前の認証情報がしばらく使える場合があります。教材では「週 1 回」と「先月のメモ」で、何度もローテーションした後の設定にしています。この方式の挙動自体は確認していません。
- learnMore の「データベースのシークレットの自動ローテーション」は、日本語版と英語版でページ名が少し違います（日本語版の題名には Amazon Aurora がありません）。リンク名は短くまとめました。

再確認: SEC06-BP03、Session Manager、S3 へのログ記録、セッションの設定、CloudTrail、Parameter Store、ハードコードされた DB 認証情報の移行、ローテーション戦略、EC2 の IAM ロールを読み直し、記述と一致することを確認（保存コピー）。learnMore の日本語ページ 4 本の題名も確認。交互ユーザー方式では、ローテーションのたびに 2 人のユーザーのパスワードを交互に更新するため、週 1 回なら先月のメモの時点から両方とも更新済みになる（ページの説明からの帰結）。要件の文が「ファイルが漏えい」だけで、古いパスワードのメモを問うことが事前に伝わらなかったため、「設定ファイルや古いメモが漏えいしても」に修正。

### `vpc-egress` 例: プライベートサブネットにサーバーがある VPC および NAT

出典の選び方：ユーザーガイドのこの例は、2 つの AZ、プライベートサブネット、AZ ごとの NAT ゲートウェイ、S3 のゲートウェイエンドポイントがそろっていて題材と一致します。候補のブログ（2023 年）は複数 VPC の集約が主題のため使いませんでした。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 元にした構成 | [Example: VPC with servers in private subnets and NAT](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-example-private-subnets-nat.html)（[日本語](https://docs.aws.amazon.com/ja_jp/vpc/latest/userguide/vpc-example-private-subnets-nat.html)） | 2 つの AZ のプライベートサブネット、NAT ゲートウェイは 1 per AZ、S3 へはゲートウェイエンドポイント。ルートテーブルに S3 のプレフィックスリストのルート |
| ゾーンの NAT ゲートウェイは AZ 内だけで冗長。共有すると AZ 障害で他の AZ も出られない。AZ ごとに置く | [NAT gateway basics](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html) | 特定の AZ に作られ、その中で冗長化。共有した NAT の AZ が落ちると、他の AZ のリソースはインターネットに出られない。AZ ごとに作り、同じ AZ のものを使う |
| 外から接続を始められない。パブリックサブネットに置く | [NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html) | 外部のサービスからインスタンスへ接続を開始できない。パブリック NAT ゲートウェイはパブリックサブネットに作る |
| リージョン NAT ゲートウェイは VPC に 1 つ、同じ ID へルートを向け、ワークロードのある AZ へ自動で広がる。広がるまでは既存の AZ で処理 | [Regional NAT gateways for automatic multi-AZ expansion](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html) | ENI を検知して AZ に広がり、自動で高可用。全 AZ で 1 つの NAT ID とルートを使える。パブリックサブネット不要。広がるまでは既存の AZ で処理（最大 60 分。本文には時間を書いていない） |
| NAT ゲートウェイは時間と処理データ量で課金。AZ をまたぐとデータ転送料金 | [Pricing for NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-pricing.html)、[Amazon VPC の料金](https://aws.amazon.com/vpc/pricing/) | 時間あたりと処理 GB あたりの課金。AZ をまたぐ通信が多ければ同じ AZ に置く。AWS サービス宛てが多ければエンドポイントを検討。リージョン NAT は構成された AZ ごとの時間で課金（コスト指数を AZ ごとの NAT と同じにした根拠） |
| ゲートウェイエンドポイントは追加料金なし。NAT もインターネットゲートウェイも不要。同じ VPC の中から、同じリージョンだけ | [Gateway endpoints for Amazon S3](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html) | 追加料金なし。オンプレミスなど VPC の外からは使えず、その場合はインターフェイスエンドポイント（追加料金あり） |
| プレフィックスリストのルートが既定のルートより優先される | [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html) | 選んだルートテーブルにルートが自動で追加され、最も具体的なルートを使う。0.0.0.0/0 より同じリージョンの S3 宛てのエンドポイントのルートが優先 |
| S3 のインターフェイスエンドポイントはプライベート IP を使い、オンプレミスからも使え、課金される | [AWS PrivateLink for Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html) | VPC のプライベート IP を使い、オンプレミスから利用可、課金あり。ゲートウェイは課金なし |
| インターフェイスエンドポイントは AZ ごとの時間とデータ量で課金 | [Access AWS services through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-access-aws-services.html) | 各 AZ で用意した時間ごとと、処理データの GB ごとに課金 |
| インターネットゲートウェイは双方向で、冗長化されている | [Enable internet access for a VPC using an internet gateway](https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Internet_Gateway.html) | パブリック IPv4 アドレスを持つリソースへ、インターネット側から接続を始められる。水平に拡張され、冗長で可用性の高いコンポーネント |
| エンドポイントポリシーは VPC エンドポイントに付け、既定はフルアクセス。両方の種類のエンドポイントに付けられる | [Control access to VPC endpoints using endpoint policies](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-access.html) | エンドポイントに付けるリソースベースのポリシー。既定はフルアクセス。インターフェイスにもゲートウェイにも 1 つ付けられる |
| エンドポイントポリシーで行き先を絞れる。エンドポイントを通らない通信には効かない | [Perimeter implementation（Building A Data Perimeter on AWS）](https://docs.aws.amazon.com/whitepapers/latest/building-a-data-perimeter-on-aws/perimeter-implementation.html) | Allow 文のリソース要素に信頼するリソースを列挙できる。別リージョンのバケットへの PutObject はエンドポイントを通らず、ポリシーは適用されない |
| AWS のサービスが使うバケットにもアクセスするなら、エンドポイントポリシーの許可に加える | [Gateway endpoints for Amazon S3](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html) | ログのバケットや、ドライバー、エージェントの取得などで S3 のバケットを必要とするサービスを使うなら、エンドポイントポリシーで `s3:GetObject` を許可する |
| バケットポリシーは、付けたバケットへのアクセス元を制限する | [Controlling access from VPC endpoints with bucket policies](https://docs.aws.amazon.com/AmazonS3/latest/userguide/example-bucket-policies-vpc-endpoint.html) | バケットポリシーは、どの VPC やエンドポイントが自分のバケットにアクセスできるかを制御する。エンドポイントを通せる要求の制御はエンドポイントポリシー |

**ブログと今のドキュメントの違い**

- ブログは使っていません。出典の例のページはリージョン NAT ゲートウェイに触れていないため、専用のページをもとに 4 つ目の選択肢として加えました。ドキュメントはプライベート NAT 以外の用途でリージョン NAT ゲートウェイの検討を勧めているため、AZ ごとの NAT とリージョン NAT の両方を星 3 にしています。

**確かめきれなかった点**

- リージョン NAT ゲートウェイの「1 つの AZ が落ちたときの動き」を直接述べた文は見つかりませんでした。「自動で高可用」「ワークロードのある AZ に広がる」という記述からの帰結です。

再確認: 元にした構成のページ、NAT ゲートウェイの基本、概要、料金、リージョン NAT ゲートウェイ、Amazon VPC の料金、ゲートウェイエンドポイント（全般と S3）、S3 の PrivateLink、エンドポイントポリシー、インターネットゲートウェイ、日本語ページの題名を読み直した。自社のバケットだけを許可すると、AWS のサービスが使うバケットへのアクセスも止まるため、正解の説明に一文を足した。データ境界のホワイトペーパー、PrivateLink の課金、バケットポリシーの例のページは開き直していない。

### `saas-privatelink` ゴールドマンサックスが AWS PrivateLink を使用して、Amazon MSK クラスターへのクロスアカウント接続を構築した方法

出典の選び方：2 本とも読み、こちらを選びました。

- VPC ピアリング、Transit Gateway、PrivateLink を並べて比べ、選んだ理由（CIDR の重複、一方向の接続、特定のリソースだけの公開）を述べており、3 つのスロットにそのまま対応する。
- 許可するアカウントの指定と承諾制の両方が設計に入っている。
- 日本語訳がある。
- American Family Insurance の記事は RDS Proxy の固定 IP が中心で、データベース固有の論点が強く、接続方式の比較は少ない。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の説明（source.note） | [ブログ（日本語）](https://aws.amazon.com/jp/blogs/news/how-goldman-sachs-builds-cross-account-connectivity-to-their-amazon-msk-clusters-with-aws-privatelink/)、[英語](https://aws.amazon.com/blogs/big-data/how-goldman-sachs-builds-cross-account-connectivity-to-their-amazon-msk-clusters-with-aws-privatelink/) | 3 方式を比較。ピアリングと Transit Gateway は CIDR の重複不可で双方向の信頼が前提。PrivateLink は重複可、一方向、特定のリソースだけ。許可リストと承諾を設定 |
| CIDR が重なる VPC の間ではピアリング接続を作れない | [How VPC peering connections work](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html) | 一致または重複する CIDR を持つ VPC 間では作成できない |
| ピアリングは同じネットワークのようにつなぐ | [What is VPC peering?](https://docs.aws.amazon.com/vpc/latest/peering/what-is-vpc-peering.html) | どちらの VPC のインスタンスも、同じネットワーク内にあるように通信できる |
| ピアリングは相手の承認が必要（未契約のアカウントは止まる） | [Accept or reject a VPC peering connection](https://docs.aws.amazon.com/vpc/latest/peering/accept-vpc-peering-connection.html) | 受け入れ側 VPC の所有者が承諾して初めて有効になる |
| Transit Gateway は重複する CIDR をルーティングできず、後からアタッチした VPC のルートは伝播されない | [Amazon VPC attachments in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-vpc-attachments.html) | 同一または重複する CIDR の VPC 間ルーティングは非対応。後からアタッチした側のルートは伝播されない |
| 1:1 NAT などのアドレス変換が必要 | [1:1 NAT in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html)、[How 1:1 NAT works](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat-how-it-works.html) | 重複する CIDR 同士を、アタッチメント単位の CIDR 対応付けで通信させる機能。NAT 用 CIDR の設計が必要 |
| 共有した Transit Gateway へのアタッチは承諾制にできる | [Create a transit gateway](https://docs.aws.amazon.com/vpc/latest/tgw/create-tgw.html) | 自動承諾を有効にしない限り、アカウントをまたぐアタッチメントは承諾または拒否が必要 |
| Transit Gateway とピアリングはネットワーク層の接続。PrivateLink は利用側からだけ接続を始められ、CIDR が重なっていてもよい。利用側の VPC に入口ができる。ALB は NLB のターゲットにする | [AWS PrivateLink（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/aws-privatelink.html) | ピアリングと Transit Gateway は layer-3 の接続向け。PrivateLink は特定のサービスへの一方向のアクセスで、利用側サブネットの ENI が入口。IP の重複可。ALB を NLB のターゲットにして組み合わせられる |
| インターフェイスエンドポイント向けのエンドポイントサービスには NLB を指定する（ALB は直接指定できない） | [Create a service powered by AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html) | エンドポイントサービスには NLB か Gateway Load Balancer が必要。この手順ではロードバランサーのタイプに Network を選ぶ。AZ ごとにサブネットを選び、2 つ以上の AZ を推奨 |
| ALB を NLB のターゲットに登録する | [Use an Application Load Balancer as a target of a Network Load Balancer](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/application-load-balancer-target.html) | ALB の L7 ルーティングと、NLB のエンドポイントサービス（PrivateLink）を組み合わせられる |
| クロスゾーン負荷分散は複数 AZ の入口の代わりにならない | [Share your services through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-share-your-services.html) | クロスゾーンは代替になるが、サービスを置いた AZ が落ちると両方の AZ から使えなくなる。NLB は 2 つ以上の AZ で有効にすることを推奨 |
| 利用側のエンドポイントも複数の AZ に作る | [Access AWS services through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-access-aws-services.html) | 可用性のため、エンドポイントごとに 2 つ以上の AZ を構成することを推奨（AWS サービス向けのページ。仕組みは同じインターフェイスエンドポイント） |
| 既定では誰も使えない。許可したプリンシパルだけが作成できる。承諾しないと使えない。全員許可＋自動承諾は公開と同じ | [Configure an endpoint service](https://docs.aws.amazon.com/vpc/latest/privatelink/configure-endpoint-service.html) | 既定では利用不可で、プリンシパルを許可する。承諾しなければアクセスできない。全員に許可して自動承諾にすると、パブリック IP がなくてもロードバランサーは公開状態になる |
| セキュリティグループの CIDR では相手を見分けられない | [Update the security groups for your Network Load Balancer](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-security-groups.html) | PrivateLink の通信に受信ルールを適用すると、送信元はクライアントのプライベート IP。PrivateLink の通信は重複する IP アドレスから来ることがある。「見分けられない」はこの事実からの帰結 |
| インターネット向けロードバランサーはパブリック IP を持つ | [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html) | ノードがパブリック IP を持ち、DNS 名はパブリック IP に解決される。ALB は 2 つ以上の AZ が必須 |

**ブログと今のドキュメントの違い**

- 記事は 2020 年のもの。2023 年 8 月の追記のとおり、いまの Amazon MSK には PrivateLink を使ったマネージドのマルチ VPC プライベート接続があります（[Amazon MSK multi-VPC private connectivity](https://docs.aws.amazon.com/msk/latest/developerguide/aws-access-mult-vpc.html)）。シナリオは MSK ではなく一般のサービスにしたため、影響しません。
- 記事は Transit Gateway では CIDR を重複できないとしていますが、いまは 1:1 NAT があります。「そのままでは」と限定し、1:1 NAT に触れました。
- 記事が選んだ構成はブローカーごとの NLB（1 つの AZ）です。ここでは一般のサービスなので、ドキュメントの推奨どおり 1 つの NLB を複数の AZ で有効にしました。

**確かめきれなかった点**

- 「ALB は直接指定できない」と明記した文は見つかりませんでした。「NLB か Gateway Load Balancer が必要」という記述からの帰結です。

再確認: ブログ（日本語）、エンドポイントサービスの作成、設定、共有、NLB のセキュリティグループ、Transit Gateway のアタッチメントと 1:1 NAT、ピアリングの仕組み、マルチ VPC ホワイトペーパーを読み直し、記述と一致することを確認（保存コピー）。learnMore の日本語ページ 4 本の題名も確認。NLB の受信ルールは既定で PrivateLink の通信にも適用されるので、「CIDR で許可」の選択肢は成り立つ。教材の変更なし。

### `hybrid-network` REL02-BP02 Provision redundant connectivity between private networks in the cloud and on-premises environments

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 1 本だけの回線は単一障害点。Direct Connect は帯域と遅延が安定し、VPN はインターネットの状態に左右される。VPN は短期間で用意できる | [REL02-BP02（Well-Architected Framework）](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel02-bp02.html) | 1 本の接続は single point of failure。DX は consistent bandwidth と低く予測しやすい遅延、VPN は公衆インターネットを通り、安く早く用意できるがスループットと遅延は internet conditions に依存 |
| VPN は DX の費用を抑えた予備になる。Transit Gateway で終端する | 同上 | VPN を cost-effective backup として使う。Transit Gateway で終端すると複数トンネルで ECMP が使える |
| BGP なら自動で切り替わり、動的ルーティングがないと人が経路を変えるまで予備は使われない | 同上 | BGP が障害時に経路を変える。動的ルーティングなしでは、運用者が手で変えるまで予備は待機のまま |
| 費用を優先するときの構成であること、同じ経路なら DX 側が優先されること | [Reliability（Hybrid Connectivity）](https://docs.aws.amazon.com/whitepapers/latest/hybrid-connectivity/reliability.html) | DX ＋ VPN 予備は費用が最優先のときの有効な構成で、信頼性の水準は下がる。Transit Gateway の優先順位で DX の経路が VPN より優先 |
| Transit Gateway は VPC とオンプレミスをつなぐハブ。VPC の CIDR が伝播し、アタッチした VPC 同士も通信できる。サブネットのルート追加が必要。ルートテーブルで分離できる | [How AWS Transit Gateway works](https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html) | network transit hub。VPC の CIDR はルートテーブルに伝播し、各アタッチメントから他へ届く。サブネットのルートテーブルに経路を足す。アタッチメントは 1 つのルートテーブルに関連付ける。主経路が消えると予備の経路が現れる |
| 性能も落とせない重要な本番環境には、複数の Direct Connect ロケーションへの接続が推奨 | [AWS Direct Connect Resiliency Recommendations](https://aws.amazon.com/directconnect/resiliency-recommendation/) | 本番ワークロードには複数拠点の構成（冗長または非冗長）以外を推奨しない。VPN は 1 Gbps を超える DX の予備としては推奨しない |
| Direct Connect の通信は既定では暗号化されない。MACsec や DX 上の VPN で暗号化できる | [Encryption in AWS Direct Connect](https://docs.aws.amazon.com/directconnect/latest/UserGuide/encryption-in-transit.html) | 転送中の通信は既定で暗号化されない。Site-to-Site VPN との組み合わせ、または MACsec（データセンターから DX ロケーションまで）を使う。MACsec は対応する接続だけ（Hybrid Networking Lens では、一部のロケーションの 10 Gbps 以上の専用接続） |
| LAG は同じデバイスに終端し、高可用性の構成としては推奨されない。帯域を増やすためのもの | [AWS Direct Connect（Hybrid Networking Lens）](https://docs.aws.amazon.com/wellarchitected/latest/hybrid-networking-lens/aws-direct-connect.html) | 帯域が足りないときに LAG を使える。LAG は同じ AWS デバイスのポートだけで構成され、高可用性の戦略としては推奨しない |
| VPC ピアリングは推移的でない。ピアの VPN や Direct Connect は使えない | [How VPC peering connections work](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html) | 推移的なピアリングは非対応。VPC A の VPN や DX を、ピアの VPC B は使えない。B と C の通信には B と C のピアリングが必要 |
| ピアリングは費用が最も小さい（コスト指数 0 の根拠）。VPC が増えると接続の数が増える | [VPC peering（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/vpc-peering.html) | VPC 間接続の中で全体の費用が最も低い。フルメッシュは n(n-1)/2 本。オンプレミス接続は VPC ごとに必要 |
| 仮想プライベートゲートウェイは 1 つの VPC 用。VPN は VPC ごとに接続が必要 | [IPSec VPN（Hybrid Networking Lens）](https://docs.aws.amazon.com/wellarchitected/latest/hybrid-networking-lens/ipsec-vpn.html) | 仮想プライベートゲートウェイで終端すると、つなぐ VPC ごとに別の VPN 接続を作る。Transit Gateway なら 1 本の VPN 接続から複数の VPC に届く |
| 仮想プライベートゲートウェイを DX で使っても VPC 同士はつながらない | [Direct Connect virtual private gateway associations](https://docs.aws.amazon.com/directconnect/latest/UserGuide/virtualgateways.html) | VPC ごとに仮想プライベートゲートウェイが必要。同じ Direct Connect ゲートウェイに関連付けた VPC 間の直接通信は非対応 |
| DX から Transit Gateway へは、Direct Connect ゲートウェイとトランジット仮想インターフェイスでつなぐ | [Direct Connect（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/direct-connect.html)、[Direct Connect virtual interfaces and hosted virtual interfaces](https://docs.aws.amazon.com/directconnect/latest/UserGuide/WorkingWithVirtualInterfaces.html) | Transit VIF で Direct Connect ゲートウェイに Transit Gateway を関連付ける。Transit VIF は Direct Connect ゲートウェイに関連付けた Transit Gateway 用 |

**ブログと今のドキュメントの違い**

- なし（出典はブログではなくドキュメント）。ただし VPN 1 トンネルの帯域は、AWS のページによって 1.25 Gbps と最大 4.9 Gbps の記載が混在するため、本文に数値を書いていません。

**確かめきれなかった点**

- REL02-BP02（Framework 版）の ja_jp URL は英語ページを返したため、出典は日英とも英語 URL です。信頼性の柱（Reliability Pillar）版には日本語ページがありますが、英語版に「過去の参照用」との注記があるため使いませんでした。
- ホワイトペーパー「Direct Connect」の日本語ページは、タイトルが一致することは確認しましたが、正規 URL の表示は確認できていません。
- 模範解答（DX 1 本＋VPN）は REL02-BP02 と Hybrid Connectivity では有効な構成ですが、Resiliency Recommendations は本番には複数拠点だけを推奨しています。題材文に「切断中は遅くなってもよい」、理由文に複数ロケーション推奨を明記して両立させました。

再確認: REL02-BP02、Hybrid Networking Lens（Direct Connect と IPSec VPN）、Direct Connect の仮想プライベートゲートウェイと暗号化、Resiliency Recommendations、VPC ピアリング、Transit Gateway、ホワイトペーパーの Direct Connect、`learnMore` の日本語ページの題名を読み直した。MACsec に「対応する接続で使える」という条件を足した。主回線に VPN を選んだときにも通る説明にするため、「Direct Connect の予備」を「予備」に直した。Hybrid Connectivity の Reliability、ホワイトペーパーの VPC peering、仮想インターフェイスのページは開き直していない。

### `log-analytics` データを最適化する（Amazon Athena ユーザーガイド / Optimize data）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 日付で絞り込むと、昨日のパーティションだけが読み取りの対象になる | Optimize data https://docs.aws.amazon.com/athena/latest/ug/performance-tuning-data-optimization-techniques.html 、Partition your data https://docs.aws.amazon.com/athena/latest/ug/partitions.html | パーティションキーで絞り込むと、一致するパーティションだけを読む。WHERE 句で指定するとそのパーティションだけをスキャンし、性能が上がり費用が下がる |
| パーティションが効くのは、クエリがそのキーで絞り込むとき。種類の多いキーで分けるとファイルが細かくなりがち | Optimize data（同上） | よく使うクエリに合わせてキーを選ぶ。キーが多すぎるとファイルが増え、小さくなりすぎる。種類の多いキー（例はユーザー ID）の検索にはバケット化を案内している |
| Parquet は列指向なので必要な列だけを読める。JSON は行指向 | Optimize data（同上）、Convert input data format in Amazon Data Firehose https://docs.aws.amazon.com/firehose/latest/dev/record-format-conversion.html | 列指向形式では、クエリに必要な列だけを読み込む。Firehose のページは JSON を行指向の形式の例に挙げている |
| 小さなファイルが大量にあるとクエリが遅い。書き込む前にためて大きなファイルにする | Optimize data（同上） | 多数の小さなファイルは性能を下げる。ファイルごとに要求と処理の手間がかかる。対策に、書き込み前に長くためることを挙げている |
| Athena の料金は読み取った量で決まる | Optimize data（同上）、Top 10 Performance Tuning Tips for Amazon Athena https://aws.amazon.com/blogs/big-data/top-10-performance-tuning-tips-for-amazon-athena/ | 展開前にスキャンしたバイト数に対して払う、と圧縮の節にある。ブログの表もスキャン量ごとに費用を並べている |
| Athena はサーバーレスで、払うのは実行したクエリの分だけ。S3 のファイルに SQL を実行する | What is Amazon Athena? https://docs.aws.amazon.com/athena/latest/ug/what-is.html 、When should I use Athena? https://docs.aws.amazon.com/athena/latest/ug/when-should-i-use-ate.html | インフラの管理は不要で、実行したクエリの分だけ払う。S3 のデータへのアドホックな SQL に向く |
| Data Firehose はマネージドサービスで、一定のサイズか時間までためてから配信する。Web サーバーがログを送れる | What is Amazon Data Firehose? https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html | フルマネージド。Buffer Size と Buffer Interval で配信前にためる。送信元の例に Web サーバーのログがある |
| 届く量に合わせて自動で拡張する | Data ingestion methods https://docs.aws.amazon.com/whitepapers/latest/building-data-lakes/data-ingestion-methods.html 、Amazon Data Firehose Quota https://docs.aws.amazon.com/firehose/latest/dev/limits.html | データの量とスループットに合わせて自動で拡張し、継続的な管理は不要。Direct PUT は初期の上限があり、超えると上限を自動で引き上げる。急な増加には再試行と上限の引き上げ申請を案内（そのため、出来事は「1 年で 10 倍」とゆるやかな増加にした） |
| Firehose の料金は、主に取り込んだデータの量で決まる | Data Firehose Pricing https://aws.amazon.com/firehose/pricing/ 、FAQs https://aws.amazon.com/firehose/faqs/ | サービスに取り込んだデータの量に対して払う。初期費用や前払いはない。形式の変換と動的パーティショニングには別の料金があり、動的パーティショニングは S3 に置いたオブジェクトの数でもかかる |
| Firehose で Parquet への変換、日付別や ID 別の保存ができる（選択肢の組み合わせの前提） | Convert input data format（同上）、ExtendedS3DestinationConfiguration https://docs.aws.amazon.com/firehose/latest/APIReference/API_ExtendedS3DestinationConfiguration.html 、Partition streaming data https://docs.aws.amazon.com/firehose/latest/dev/dynamic-partitioning.html | JSON を Parquet か ORC に変換して S3 に保存でき、スキーマは AWS Glue Data Catalog で定義する。S3 のプレフィックスには日時の形式が自動で付く。動的パーティショニングのキーの例は customer_id など |
| Redshift は S3 のファイルを外部テーブルとして読め、読む量は保存の仕方で決まる | External tables for Redshift Spectrum https://docs.aws.amazon.com/redshift/latest/dg/c-spectrum-external-tables.html | 外部テーブルはクラスターの外のデータを参照する。パーティションキーで絞り込むとスキャンする量を減らせる |
| プロビジョニングした Redshift クラスターは、一時停止しない限り料金がかかる | Comparing Amazon Redshift Serverless to a provisioned data warehouse https://docs.aws.amazon.com/redshift/latest/mgmt/serverless-console-comparison.html 、Pausing and resuming a cluster https://docs.aws.amazon.com/redshift/latest/mgmt/rs-mgmt-pause-resume-cluster.html | プロビジョニングでは、一時停止していない間、秒単位で課金される。一時停止中はオンデマンドの課金が止まる |
| Redshift は、大きな表をいくつも結合する分析に向く | When should I use Athena?（同上） | 非常に大きな多数の表を結合するクエリには Redshift を選ぶ、とある |
| 一般的なリレーショナルデータベースは行単位で保存し、1 列の集計でも不要な列を読む | Columnar storage https://docs.aws.amazon.com/redshift/latest/dg/c_columnar_storage_disk_mem_mgmnt.html | 行単位の保存は OLTP に向く。少数の列だけを使うクエリでも、行指向では不要な列を含むブロックまで読む |
| RDS の DB インスタンスは、動いている間は料金がかかる | On-Demand DB instances for Amazon RDS https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_OnDemandDBInstances.html | 利用可能になった時点から課金が始まる。停止中はインスタンス時間の課金はなく、ストレージなどは課金される |
| EC2 のインスタンスは、動いている間は料金がかかる | Purchasing On-Demand Instances https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-on-demand-instances.html | running 状態の秒数に対して払う |

**ブログと今のドキュメントの違い**

- 割り当て例の 2018 年のブログ（Parquet と Kinesis Data Firehose）は出典にしませんでした。設計は今も通用しますが、名称が Amazon Data Firehose に変わり、パーティションと小さなファイルの説明が薄いためです。今のユーザーガイドを出典にしました。
- Redshift の RG ノードでは S3 のデータへのクエリに Spectrum の追加料金がなく、RA3 では追加料金がかかります。教材ではこの料金に触れていません。

**確かめきれなかった点**

- Well-Architected Data Analytics Lens の Best Practice 12.1 は、取得制限で開けませんでした。根拠には使っていません。
- 「RDS for PostgreSQL は行単位で保存する」は、Redshift のドキュメントの「一般的なリレーショナルデータベース」の説明が根拠です。RDS のページで直接は確認していません。

再確認: データの最適化、Firehose の形式変換、概要、クォータ、料金、Athena の用途、Redshift のサーバーレスとの比較、列指向ストレージを読み直した（保存コピー）。learnMore と出典の日本語ページの題名も確認。修正: 合格文「届いたログと実行したクエリの分だけを払う」は S3 の保存料金を無視していたため、サーバーの固定費だけに限定。Firehose の料金に「主に」を追加（変換などの料金があるため）。Redshift の向き先を、ページのとおり「大きな表をいくつも結合する」に修正。

### `rag-support` How Ring scales global customer support with Amazon Bedrock Knowledge Bases（AWS Machine Learning Blog、2026-03-30）

ブログ: https://aws.amazon.com/blogs/machine-learning/how-ring-scales-global-customer-support-with-amazon-bedrock-knowledge-bases/

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| source.note：国や地域をメタデータで絞り込む | 上記ブログ | contentLocale のタグを付け、equals のフィルターで検索する。1 つの集中した仕組みから地域別の内容を返す |
| source.note：版ごとに作って評価してから本番に使う | 上記ブログ | 版ごとに別のナレッジベースを持ち、評価用データセットで検索の正確さと回答の質を版の間で比べる。最もよい版を本番用（Golden）に昇格させる |
| 前の版を残しておけば切り戻せる | 上記ブログ | 以前の版への切り戻しに、最長 30 日間対応する設計（教材に日数は書いていない） |
| 国ごとの環境は、国が増えるたびに費用と手間が増える | 上記ブログ | 地域ごとのインフラを作らないことで、ロケールを 1 つ増やす費用を減らした（割合は教材に書いていない） |
| 質問に近い部分を検索し、質問に添えてモデルへ渡す。検索は意味の近さで選ぶ | How Amazon Bedrock knowledge bases work https://docs.aws.amazon.com/bedrock/latest/userguide/kb-how-it-works.html | 質問をベクトルに変換し、意味の近いチャンクを探し、プロンプトに加えてモデルに送る |
| 検索時に属性でフィルターをかけると、条件に合う文書だけが結果に入る | Configure and customize queries and response generation https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-config.html | 文書の属性にフィルターを適用できる。結果は、指定した条件をすべて満たすものになる。equals などの演算子がある |
| 回答に引用を付けられる | Query a knowledge base and generate responses https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-retrieve-generate.html | 回答は、元データへの引用と一緒に返る |
| 文書を変えても、同期するまで反映されない。同期すると追加や変更が検索の対象になる | Sync your data with your Amazon Bedrock knowledge base https://docs.aws.amazon.com/bedrock/latest/userguide/kb-data-source-sync-ingest.html | ファイルを追加、変更、削除するたびに同期が必要。同期は差分だけを処理する。Aurora 以外のベクトルストアでは、同期の完了後、検索できるまで数分かかる場合がある |
| 評価で、検索の正確さと回答の質を比べられる | Evaluate the performance of RAG sources https://docs.aws.amazon.com/bedrock/latest/userguide/evaluation-kb.html 、Use metrics to understand RAG system performance https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-evaluation-metrics.html | 評価の結果で複数のナレッジベースを比べて選べる。検索と回答の両方に指標がある |
| ファインチューニングは数時間から数日かかり、頻繁に変わる文書に向かない。出典を示せない | Comparing Retrieval Augmented Generation and fine-tuning https://docs.aws.amazon.com/prescriptive-guidance/latest/retrieval-augmented-generation-options/rag-vs-fine-tuning.html | モデルの大きさによって数時間から数日。文書が頻繁に変わる場合はよい方法ではない。回答に出典への参照を付けない |
| 再学習なしで新しい文書を使える | Generative AI options for querying custom documents https://docs.aws.amazon.com/prescriptive-guidance/latest/retrieval-augmented-generation-options/options.html | RAG はモデルを再学習せずに社内の知識を使える |
| 文書をそのままプロンプトに渡す方法は、1 つの文書について尋ねるときに向く | 同上 | 1 つの文書へのアドホックな質問に向き、複数の文書にはうまく合わない |
| 全文を渡すほど入力トークンと料金が増える | GENCOST03-BP01 Optimize prompt token length https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/gencost03-bp01.html | トークン単位の課金では、プロンプトを短くすると処理の費用が下がる |

**ブログと今のドキュメントの違い**

- なし。フィルター、同期、評価の説明は今のドキュメントと合っています。

**確かめきれなかった点**

- 「プロンプトの指示では検索の範囲は絞られない」は、意味の近さで検索してからプロンプトに加える、という流れの説明からの帰結です。ドキュメントにこの一文はありません。
- 「メタデータフィルターは、モデルが学習した知識には使えない」も、フィルターが検索の設定であることからの帰結です。
- ブログは、ファインチューニングや全文をプロンプトに入れる方法と比べていません。この 2 つは教材で足した選択肢で、note にも書きました。
- 評価で壊れた文書の版の点数が下がるのは、教材の筋書きです。実際に見つかるかどうかは、評価用の質問がその文書を対象にしているかで変わります。

再確認: ブログ、同期、検索の設定（フィルター）、RAG の評価、RAG とファインチューニングの比較、カスタム文書への質問方法を読み直した（保存コピー）。learnMore の日本語ページ 4 本の題名も確認（比較のページの題名は「取得拡張生成と微調整の比較」で、リンク名は意味が同じ一般的な訳語にしてある）。修正: 「同期すると、すぐ検索の対象になる」は、同期の完了後に数分かかる場合があるとの記述に合わないため、「すぐ」を削除。

### `batch-spot` Amazon EC2 の購入オプションの選択（AWS 決定ガイド / Choosing a purchasing option for Amazon EC2）

決定ガイド: https://docs.aws.amazon.com/decision-guides/latest/decision-guides/ec2-purchasing-options-aws-how-to-choose.html

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 一定の利用には Savings Plans、変動分にはオンデマンドやスポットを重ねる | 上記決定ガイド | 1 つの購入オプションだけが最適なことはまれで、予測できる分に Savings Plans、変動分にオンデマンドかスポットを重ねる、とある |
| Savings Plans は 1 年または 3 年、1 時間あたりの利用額を約束する割引 | What are Savings Plans? https://docs.aws.amazon.com/savingsplans/latest/userguide/what-is-savings-plans.html 、上記決定ガイド | 1 時間単位で測る利用を 1 年か 3 年約束し、オンデマンドより安くなる |
| 使わなかった約束は別の時間に回せない | Understanding how Savings Plans apply to your usage https://docs.aws.amazon.com/savingsplans/latest/userguide/sp-applying.html | 各時間の約束はその時間にだけ使え、繰り越せない |
| 使わなくても約束した額を払う | AWS Savings Plans: How to Implement an Effective Chargeback Strategy https://aws.amazon.com/blogs/aws-cloud-financial-management/aws-savings-plans-how-to-implement-an-effective-chargeback-strategy/ | 約束を使い切ったかどうかに関係なく固定の費用、とある |
| 原則として途中で解約できない。スポットには適用されない | Compute Savings Plans and Reserved Instances https://docs.aws.amazon.com/savingsplans/latest/userguide/sp-ris.html | 期間中は解約できない。スポットの利用には適用されない。Compute Savings Plans は対象の利用に自動で適用される |
| リザーブドインスタンスは、利用額ではなく構成を約束する 1 年または 3 年の割引 | Amazon EC2 billing and purchasing options https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-purchasing-options.html | インスタンスタイプやリージョンを含む構成を 1 年か 3 年約束する。Savings Plans は 1 時間あたりの利用額を約束する |
| オンデマンドは起動している分だけ払い、いつ止めるかを自分で決める。短期や予測できない仕事に向く | Purchasing On-Demand Instances https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-on-demand-instances.html 、Spot Instances https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-spot-instances.html | running の秒数だけ払い、長期の約束はない。起動や停止は利用者が決める。短期で不規則な、中断できない仕事に勧めている |
| スポットは空き容量で、回収されることがあり、必要な台数がいつもそろうとは限らない | Best practices for Amazon EC2 Spot https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-best-practices.html 、Spot Instances（同上） | 必要な容量を常に得られる保証はない。目標の容量が一時的にそろわないことを許せない用途には勧めていない |
| 容量はインスタンスタイプと AZ の組み合わせごと（キャパシティプール）。複数を指定する | Best practices for Amazon EC2 Spot（同上） | プールの定義は同じタイプと AZ の未使用インスタンス。複数のタイプとすべての AZ を使うことを勧めている |
| Auto Scaling が、回収された分の代わりを起動する | Auto Scaling groups https://docs.aws.amazon.com/autoscaling/ec2/userguide/auto-scaling-groups.html | スポットインスタンスが終了すると、希望する容量を保つために代わりの起動を試みる |
| 仕事を小さく分けるか、途中経過をこまめに保存する。途中経過はインスタンスの外に置く | Prepare for Spot Instance interruptions https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/prepare-for-interruptions.html | キューなどで小さな作業に分けるか、チェックポイントを使う。S3、EBS、DynamoDB など影響を受けない場所に保存する |
| 2 分前に通知が届くが、届く前に止まる場合もある | 同上 | 2 分前の中断通知がある。警告を出す前に中断される可能性もある |
| インスタンスストアのデータは停止や終了で失われる | Data persistence for Amazon EC2 instance store volumes https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-store-lifetime.html | 停止、休止、終了するとデータは残らない |
| 処理中だった区間は、削除されていないのでキューに戻る | Amazon SQS visibility timeout https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html | 受信したメッセージはキューに残り、可視性タイムアウトまでに削除しないと再び受信できる |
| 動画を短い区間に分けて並列に変換できる | SMCOST02-BP02 Implement parallel processing for media tasks https://docs.aws.amazon.com/wellarchitected/latest/streaming-media-lens/smcost02-bp02.html | 独立した区間に分けて多数の小さなワーカー（多くはスポット）で処理する。中断されても、その区間だけを処理し直せばよい |

**ブログと今のドキュメントの違い**

- 出典はブログではなく、今の決定ガイド（英語版の最終更新は 2026-06-22）です。
- 決定ガイドは、リザーブドインスタンスを古い購入オプションとし、Savings Plans への置き換えを一般に勧めています。教材では 2 つの違いだけを説明しました。

- 途中解約は AWS のページどうしで書き方が分かれています。sp-ris は「期間中は解約できない」、決定ガイドの比較表は Compute Savings Plans を「解約不可（条件付きで 7 日以内の返却は可）」、EC2 Instance Savings Plans のすぐに始まるものを「いつでも解約できる」としています。本文は「原則として」と書いています。

**確かめきれなかった点**

- 決定ガイドとベストプラクティスは、ステートレスな Web サーバーもスポットに向く例に挙げています。教材は「台数が足りない時間を許せない Web」という条件を付け、全台をスポットにする場合だけを不合格にしました。
- 変換用のコスト指数（Savings Plans 4、オンデマンド 3）は、毎晩数時間だけ動く前提での順位です。長時間動くなら逆転します。

再確認: 決定ガイド、スポットのベストプラクティスと中断への準備、Savings Plans の適用方法とリザーブドインスタンスとの違いを読み直し、learnMore の日本語版の題名も確認。問題文の「途中で止まっても再開できます」は、再開の方法を選ばせるスロットと重なるため「止まってもかまいません」に直し、解約の書き方の違いを追記した。

### `safe-deploy` Gradual deployments in Amazon ECS with linear and canary strategies

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| カナリアは一部のトラフィックを先に新バージョンへ流し、決めた時間のあと残りをまとめて移す | [Amazon ECS canary deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/canary-deployment.html)、[AWS Containers Blog](https://aws.amazon.com/blogs/containers/gradual-deployments-in-amazon-ecs-with-linear-and-canary-strategies/) | 少しの割合を先に流し、カナリアの段階が終わると残りを一度に移す。影響を一部の利用者に抑えられる |
| ブルー/グリーンは本番のトラフィックを一度に 100% 切り替え、旧環境をしばらく残すので戻すのが速い | [Amazon ECS blue/green service deployments workflow](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/blue-green-deployment-how-it-works.html)、[Amazon ECS blue/green deployments](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-blue-green.html) | 100% を一度に移す（all-at-once）。ベイク時間が終わるまで旧リビジョンが動き続け、戻しやすい |
| ローリング更新はタスクを順番に入れ替える。新バージョンへ流す割合を細かく決められない | [Deploy Amazon ECS services by replacing tasks](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html)、AWS Containers Blog（上記） | 動いているタスクを新しいタスクに置き換える。ブログの比較表では、ローリングのトラフィック制御は「No control」 |
| ローリングで戻すには、前のバージョンのタスクを起動し直す | [How CloudWatch alarms detect Amazon ECS deployment failures](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-alarm-failure.html) | 失敗すると最後に完了したデプロイへロールバックし、そのために新しいデプロイが始まる |
| アラームが ALARM 状態になると、デプロイを失敗とし、ロールバックを有効にしていれば自動で戻す | 同上、[Creating an Amazon ECS canary deployment](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deploy-canary-service.html) | アラームでデプロイを失敗にでき、ロールバックも設定できる。カナリアの作成手順にもアラームと rollback の設定がある |
| 5xx エラーの数と応答時間を指標にする | AWS Containers Blog（上記） | 即時ロールバック用のアラームとして HTTPCode_Target_5XX_Count と TargetResponseTime を挙げている |
| ヘルスチェックが確かめるのは、決まったパスへの応答だけ | [Health checks for Application Load Balancer target groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html) | 設定したパスへ定期的にリクエストを送り、応答コードで判定する |
| 人の監視に頼ると、検知も復旧も遅れる | [OPS04-BP02 Automate testing and rollback](https://docs.aws.amazon.com/wellarchitected/latest/framework/ops04-bp02.html) | 手作業のデプロイ後確認に頼ると、検知と復旧に何時間もかかることがアンチパターンとされている |
| ブルー/グリーンとカナリアは、リリース中に新旧両方のリソースを使う（コスト指数 2。ローリングは 1） | Amazon ECS canary deployments（上記）、[Amazon ECS service deployment controllers and strategies](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_service-options.html) | 評価の間は両方が動き、使うリソースが増える。ローリングは二重の環境の費用を避けたい場合に向く。ブログの比較表でも、ブルー/グリーン、リニア、カナリアの費用は「High (2x resources)」 |
| データベースの変更はアプリの変更と切り離し、追加を先、削除を後にする。新旧でデータベースを共有する | [Best Practices for Managing Data Synchronization and Schema Changes](https://docs.aws.amazon.com/whitepapers/latest/blue-green-deployments/best-practices-for-managing-data-synchronization-and-schema-changes.html) | スキーマの変更をコードの変更と切り離す。先に行う変更は旧バージョンと互換性を保ち、多くは追加。削除すると前のバージョンは動かなくなる |
| 戻すときに備えて、新旧の両方に最新のデータが必要 | 同上 | 両方の環境に最新のデータが必要で、同じデータストアを共有して実現するのが基本 |
| 新旧のバージョンが同時に動けるように変更する | [[DL.ADS.5] Ensure backwards compatibility for data store and schema changes](https://docs.aws.amazon.com/wellarchitected/latest/devops-guidance/dl.ads.5-ensure-backwards-compatibility-for-data-store-and-schema-changes.html) | 変更は、新旧のバージョンが同時に動けるように設計する |

**ブログと今のドキュメントの違い**

- ブログはカナリアでもデプロイサーキットブレーカーを有効にしています。開発者ガイドでは「rolling update (ECS) deployment controller」のサービスだけが対象とされ、一方でカナリアの作成手順には選択肢として出てきます。書き方が分かれているため、本文ではサーキットブレーカーに触れていません。
- アラームのページにも同じ対象の書き方がありますが、カナリアの作成手順（コンソールと CLI）にアラームの設定が載っているので、使えると判断しました。
- ブログは、データベースのスキーマ変更をブルー/グリーンの用途に挙げるだけで、互換性の保ち方は説明していません。この部分はホワイトペーパーをもとに加え、`source.note` に明記しました。

**確かめきれなかった点**

- 「列の名前の変更は旧バージョンから読めなくなる」は、ホワイトペーパーの「削除すると前のバージョンは動かなくなる」を名前の変更に当てはめたものです。
- 「両方の列の値をそろえる」のうち、ホワイトペーパーが方法を挙げているのは、旧バージョンの変更を新しい列へ反映する向き（トリガーや非同期処理）です。新バージョンの変更を古い列へも書く向きは、「戻すときは旧環境にも最新のデータが必要」からの当てはめです。
- 通過率（カナリアで 3% が失敗するなど）は演出用の数値です。
- ホワイトペーパーには日本語版がなく、ja_jp の URL でも英語のページが表示されます。リンク名に「（英語）」と付けました。
- リニアデプロイも影響を抑えられる有効な方法ですが、選択肢には入れていません。

再確認: ブログ、カナリアの説明と作成手順、アラーム、ホワイトペーパーを読み直した。古い列を残すだけでは戻したときに最新の値を読めないため、「両方の列の値をそろえる」を加えた。カナリアも新旧両方の環境を動かすので、コスト要件の「大きな環境を増やさない」を削除。「どの進め方でも同時に動く」に「サービスを止めずにリリースするなら」の条件を付け、5% の要件文を日英でそろえた。
