# アーキテクチャ道場: 出典と根拠

道場の問題（`js/data/dojo/<id>.js`）ごとに、もとにした AWS の記事と、技術的な記述の根拠をまとめた記録です。
問題を直すときは、ここにあるページを開き直して確かめ、この表も更新してください。書き方のルールは [architecture-dojo.md](architecture-dojo.md) にあります。

- 2027-01-01 から 02 に、作成とは別の担当（どちらも AI）が、正解と落とし穴の根拠になるページを読み直しました。人による確認はまだです。
- ページは要約つきの取得ツールで読みました。保存されたコピー（多くは 2026 年 10〜12 月）の場合があります。
- AWS Summit Japan の「アーキテクチャ道場」は、参加レポートでお題を確かめ、題材の候補にしました。公式のスライドは取得できず読んでいないので、
  技術的な根拠は AWS のブログとドキュメントだけにしています。

## 先に作った 5 問（もとにしたページだけを確認）

| 問題 | もとにした内容 | ページ | 確かめた内容 |
| --- | --- | --- | --- |
| `static-global` | 非公開の S3 バケットを OAC で CloudFront だけに読ませ、エッジから配信する | <https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/getting-started-secure-static-website-cloudformation-template.html> | S3、CloudFront、OAC の構成で、S3 から直接ではなく CloudFront 経由だけで開ける |
| `ha-web` | 各層を複数の AZ に置き、ロードバランサーと Auto Scaling とマルチ AZ のデータベースを使う | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_fault_isolation_multiaz_region_system.html> | 本番のワークロードを 2 つ以上の AZ で動かし、別の AZ で自動的に置き換える。RDS はマルチ AZ レプリケーションを有効にする |
| `read-heavy` | よく読まれるデータをキャッシュし、有効期限で新しさと負荷の釣り合いを取る | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/perf_data_access_patterns_caching.html> | アクセスパターンに合うキャッシュ戦略を選び、すべてのデータに TTL などの無効化の方法を決める。ElastiCache を挙げている |
| `serverless-api` | API Gateway、Lambda、DynamoDB の組み合わせ | <https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/restful-microservices.html> | API Gateway が受け、Lambda が処理し、DynamoDB が保存する参照アーキテクチャ。日本語の URL でも本文は英語 |
| `async-orders` | 耐久性の高いキューを挟んで疎結合にする | <https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_loosely_coupled_system.html> | 直接のやりとりではなく Amazon SQS のような中間の層でつなぐ。デッドレターキューの記述はないため、その部分は SQS のドキュメントに基づくと note に書いた |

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

## 2027-01 に足した 40 問

### `video-upload` Patterns for building an API to upload files to Amazon S3

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の説明（source.note）。API 経由と S3 へ直接送る方法の比較 | [Patterns for building an API to upload files to Amazon S3](https://aws.amazon.com/blogs/compute/patterns-for-building-an-api-to-upload-files-to-amazon-s3/) | API Gateway をプロキシにすると 10 MB まで。署名付き URL なら API は URL を作るだけで、10 MB の上限を避けられる。5 GB を超えるにはマルチパートが必要 |
| API Gateway の REST API は 10 MB まで。引き上げ不可 | [Quotas for configuring and running a REST API in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html) | ペイロードサイズ 10 MB、引き上げはできない |
| Lambda の同期呼び出しは 6 MB まで。引き上げ不可 | [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) | 同期呼び出しのリクエストとレスポンスは各 6 MB。注記があるもの以外は変更できない |
| 署名付き URL は、AWS の認証情報がない人に期限付きでアップロードを許す | [Uploading objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html) | 相手に認証情報や権限がなくてもアップロードできる。作った人の権限の範囲に限られ、時間の制限がある |
| URL を知っている人はだれでも使える | [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) | 署名付き URL は、持っている人に権限を与えるベアラートークンなので、適切に守る |
| 署名付き URL をパートごとに発行する | [Uploading large objects to Amazon S3 using multipart upload and transfer acceleration](https://aws.amazon.com/blogs/compute/uploading-large-objects-to-amazon-s3-using-multipart-upload-and-transfer-acceleration/) | パートごとに署名付き URL を取得して並列に送る。失敗したパートだけ送り直す |
| 1 回の PUT は 5 GB まで | [Uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html) | 1 回の PUT で送れるオブジェクトは 5 GB まで |
| 失敗したパートだけを送り直せる。100 MB 以上で推奨。未完了のパートにも料金がかかり、ライフサイクルルールで消せる | [Uploading and copying objects using multipart upload in Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) | 途切れたパートだけ再送すればよく、最初からやり直さない。不安定な回線では再開のために使う。100 MB 以上で推奨。完了か中止をするまで、パートの保存料金がかかる。AbortIncompleteMultipartUpload のルールを推奨 |
| 1 回の PUT では、途切れると最初から送り直し | 同上 | 「不安定な回線ではマルチパートで送り直しを避ける」という説明の裏返し |
| Transfer Acceleration は長い距離の転送を速くする機能で、再開の機能ではない | [Configuring fast, secure file transfers using Amazon S3 Transfer Acceleration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/transfer-acceleration.html) | エッジロケーションで受け、最適化された経路で S3 へ送る。追加のデータ転送料金がかかる場合がある。再開についての記述はない |
| 動画をサーバーで中継するとボトルネックと費用になる | [Implementing secure file uploads to Amazon S3 at the edge: Choosing the right pattern](https://aws.amazon.com/blogs/networking-and-content-delivery/implementing-secure-file-uploads-to-amazon-s3-at-the-edge-choosing-the-right-pattern/) | アプリケーションサーバーを経由するアップロードは、性能のボトルネックとインフラ費用の増加を招く |
| S3 はリクエストの増加に合わせて自動で拡張し、途中で 503 が返ることがある | [Best practices design patterns: optimizing Amazon S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html) | 高いリクエスト率へ自動で拡張する。拡張は段階的で、その間 503（Slow Down）が出ることがある |
| 新しいファイルを自動で検査する。S3 に保存された後に始まる。結果は EventBridge に届く | [How does Malware Protection for S3 work?](https://docs.aws.amazon.com/guardduty/latest/ug/how-malware-protection-for-s3-gdu-works.html) | アップロードされると GuardDuty がダウンロードして検査する。結果を EventBridge に送り、有効にしていればタグを付ける。CompleteMultipartUpload も対象 |
| 結果のイベントを Lambda で受けて処理できる | [Monitoring S3 object scans with Amazon EventBridge](https://docs.aws.amazon.com/guardduty/latest/ug/monitor-with-eventbridge-s3-malware-protection.html) | 検査結果が既定のイベントバスに届き、Lambda などのターゲットへ送れる |
| 脅威のあるファイルの扱い（削除、隔離、TBAC）は利用者が決める | [Remediating a potentially malicious S3 object](https://docs.aws.amazon.com/guardduty/latest/ug/compromised-s3object-malware-protection-gdu.html) | TBAC でアクセスを制限する。不要なら削除するか、隔離用バケットへ移す |
| タグが NO_THREATS_FOUND でない読み取りを拒否する。タグの書き換えも禁止する | [Using tag-based access control (TBAC) with Malware Protection for S3](https://docs.aws.amazon.com/guardduty/latest/ug/tag-based-access-s3-malware-protection.html) | 例のポリシーは、タグが NO_THREATS_FOUND でない GetObject を拒否し、GuardDuty 以外による GuardDutyMalwareScanStatus タグの変更を拒否する |
| 3 GB の動画も検査できる | [Quotas in Malware Protection for S3](https://docs.aws.amazon.com/guardduty/latest/ug/malware-protection-s3-quotas-guardduty.html) | 検査する S3 オブジェクトの最大サイズは 100 GB（本文には数値を書いていない） |

**ブログと今のドキュメントの違い**

- ブログ（2023 年）はオブジェクトの最大サイズを 5 TB としています。今のドキュメントは 50 TB です。本文では触れていません。

**確かめきれなかった点**

- 「拡張子と Content-Type は送る側が自由に付けられる」は、署名付き URL のページで送信側が Content-Type ヘッダーを指定していることからの帰結で、この文のままの記述は見つけていません。

再確認: 元記事、API Gateway と Lambda のクォータ、GuardDuty の TBAC と検査の仕組みのページを読み直し、正解と理由は変更なし。日本語を 2 か所直した（「ファイルの読み取りを拒否」「上限にかかりません」）。S3 のマルチパートアップロードのページも読み、記述どおりと確かめた。

### `live-score` Real-time live sports updates with AWS AppSync

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとにした構成（source.note） | [Real-time live sports updates with AWS AppSync](https://aws.amazon.com/blogs/mobile/appsync-real-time-live-sports/) | 提供元のデータを Kinesis Data Streams で受け、Lambda が変換して AppSync のミューテーションを呼び、DynamoDB に保存して購読者へ通知する。ミューテーションは IAM（Lambda の実行ロール）だけに許し、API キーは問い合わせと購読に使う |
| ミューテーションをきっかけに、購読している利用者へ WebSocket で送る。接続と規模の拡大は AppSync が受け持つ | [Using subscriptions for real-time data applications in AWS AppSync](https://docs.aws.amazon.com/appsync/latest/devguide/aws-appsync-real-time-data.html) | サブスクリプションはミューテーションへの応答として起動する。WebSocket 接続は自動で確立、維持され、接続とスケーリングの要件は AppSync が管理する |
| 購読が届けるのは、つながっている間の更新。切断から戻ったら、購読を再開し、届いた更新をためてから状態を読み、そのあとに反映する | [Using Delta Sync operations on versioned data sources in AWS AppSync](https://docs.aws.amazon.com/appsync/latest/devguide/tutorial-delta-sync.html) | Delta Sync は購読を自動で再開してイベントをキューにため、ベースクエリか差分クエリを実行し、キューのイベントを反映してから通常の購読に戻る。オフライン中に逃したイベントは、問い合わせで補う |
| ポーリングは空の呼び出しが多く、届くまでに遅れがある。WebSocket はリアルタイムに近い | [Managing backend requests and frontend notifications in serverless web apps](https://aws.amazon.com/blogs/compute/managing-backend-requests-and-frontend-notifications-in-serverless-web-apps/) | 「空の呼び出し」が多くなりうる。データが用意できてから通知までに遅れがある |
| API Gateway はアカウントとリージョンごとに毎秒のリクエスト数に上限があり、超えると 429 | [Throttle requests to your HTTP APIs for better throughput in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-throttling.html) | アカウント内の全 API について、リージョンごとに定常とバーストの上限がある。超えるとスロットリングし、429 Too Many Requests を返すことがある |
| API キーはアプリに組み込む値で、公開してよい API 向け。書き込みは IAM で分けられる | [Configuring authorization and authentication to secure your GraphQL APIs](https://docs.aws.amazon.com/appsync/latest/devguide/security-authz.html) | API キーはアプリケーションにハードコードする値。開発用か、公開 API を出しても安全な場合に推奨。複数の認可モードを使い、ディレクティブでフィールドごとに分けられる |
| Lambda はシャードごとに順番どおり読み、記録が届くとすぐに関数を呼ぶ | [Using Lambda to process records from Amazon Kinesis Data Streams](https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html) | シャード内は順番どおりに処理する。既定では、記録があればすぐに関数を呼び出す。標準のイテレーターでは基本 1 秒に 1 回ポーリングする |
| 記録はストリームに保存され、あとから読める。書いてから 1 秒以内に読める | [What is Amazon Kinesis Data Streams?](https://docs.aws.amazon.com/streams/latest/dev/introduction.html) | 書き込まれたレコードを保持し、リアルタイムに読めるようにする。書き込みから取得までは通常 1 秒未満 |
| WebSocket サーバーを複数台にすると、サーバー間でメッセージを配る仕組みが要る | [How to build a chat application with Amazon ElastiCache for Redis](https://aws.amazon.com/blogs/database/how-to-build-a-chat-application-with-amazon-elasticache-for-redis/) | 各サーバーは接続の一部だけを持つので、ほかのサーバーの利用者へ届けるにはアプリケーション同士の連携が必要。Redis の Pub/Sub に切り出す例を示している |
| AppSync にはクォータがあり、大きな試合の前に確認する | [AWS AppSync endpoints and quotas](https://docs.aws.amazon.com/general/latest/gr/appsync.html) | 1 秒あたりの送信メッセージ数や接続数などのクォータがあり、引き上げを申請できる（本文に数値は書いていない） |

**ブログと今のドキュメントの違い**

- ブログは 2021 年のものです。今は、スキーマなしで WebSocket の配信だけを使える [AWS AppSync Events](https://docs.aws.amazon.com/appsync/latest/eventapi/event-api-welcome.html) もあります。得点の状態を保存し、問い合わせと購読を組み合わせるシナリオなので、記事と同じ GraphQL API（サブスクリプション）にしました。
- ブログにはプッシュ通知の構成（Amazon Pinpoint）もありますが、使っていません。

**確かめきれなかった点**

- 切断中の更新があとから届かないことは、「購読が切断中のイベントを再送する」という記述がどこにもなく、Delta Sync が差分クエリで補う作りであることから判断しました。「届かない」と直接書いた文は見つけていません。
- すべての記録を読み直すと遅い、という結果は、記録の件数と画面の作りによります。数千件という設定と遅さの程度はシナリオの創作です。

再確認: 元記事、AppSync のサブスクリプション、Delta Sync、認可のページを読み直し、正解と理由は変更なし。英語の題名の Push は答え（プッシュ配信）を示すので外した。EC2 の WebSocket を選んだときにも合うように、切断中の説明を「サブスクリプション」から「サーバーから送られるのは」に変えた。API Gateway のスロットリングのページも読み、記述どおりと確かめた。

### `live-stream` How TVNZ streamed the FIFA World Cup 2026™ at national scale on AWS

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の説明（source.note） | [How TVNZ streamed the FIFA World Cup 2026™ at national scale on AWS](https://aws.amazon.com/blogs/media/how-tvnz-streamed-the-fifa-world-cup-2026-at-national-scale-on-aws/) | TVNZ はニュージーランドの国営放送局。MediaLive の STANDARD チャンネル（独立した 2 つのパイプライン）、MediaPackage v2、CloudFront を使う。キャッシュは再生リスト 3 秒、断片 86,400 秒。Origin Shield で MediaPackage を守る |
| 標準チャンネルは 2 つのパイプラインが同時に出力する。単一パイプラインは止まると出力も止まる | [Implementing pipeline redundancy](https://docs.aws.amazon.com/medialive/latest/ug/plan-redundancy-mode.html) | 両方のパイプラインが入力を取り込み、出力する。片方が失敗すると、下流はもう一方に切り替えられる。単一パイプラインが失敗すると、MediaLive は出力を止める |
| 2 つのパイプラインは別々の AZ にある | [SMREL02-BP01 Design processing workflows with redundancy and automatic error recovery](https://docs.aws.amazon.com/wellarchitected/latest/streaming-media-lens/smrel02-bp01.html) | 標準チャンネルを、異なる AZ にまたがる二重パイプライン構成で配置する |
| MediaPackage は 2 つの入力を受け、使っている側が途切れると自動で切り替える | [Live input redundancy AWS Elemental MediaPackage processing flow](https://docs.aws.amazon.com/mediapackage/latest/ug/what-is-flow-ir.html) | 一方を使い、もう一方も受け続ける。使っている側の断片が欠けると、自動でもう一方へ切り替わる |
| 再生リストは短く、断片は長くキャッシュする。断片は作られた後に変わらない | [SMCOST01-BP02 Optimize content delivery using edge caching and just-in-time packaging](https://docs.aws.amazon.com/wellarchitected/latest/streaming-media-lens/smcost01-bp02.html) | 断片は作成後に変わらないので、長い TTL でキャッシュできる。ビヘイビアを分け、生配信の再生リストは 1 から 3 秒 |
| ビヘイビアを再生リスト用と断片用に分ける。古い内容を返さないように短い TTL にする | [Deliver video streaming with CloudFront and AWS Media Services](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/live-streaming.html) | エンドポイントごとに 2 つのキャッシュビヘイビアを作る。最小 TTL は 5 秒以下にして、古い内容の配信を防ぐ |
| MediaPackage が 1 秒間に受けられる要求の数には上限がある | [Quotas in AWS Elemental MediaPackage](https://docs.aws.amazon.com/mediapackage/latest/userguide/quotas.html) | エンドポイントごとの要求数は引き上げできないクォータ（断片は毎秒 500、再生リストは毎秒 10,000）。CDN を正しく設定した場合の目安とされている。本文に数値は書いていない |
| 視聴者が各地にいると、リージョン別エッジキャッシュがそれぞれ配信元へ取りに行く。Origin Shield は要求をまとめ、最小 1 回にする | [Use Amazon CloudFront Origin Shield](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html) | 地域が分かれると、各リージョン別エッジキャッシュが同じ内容を配信元に要求しうる。Origin Shield を通すと、キャッシュにない同じオブジェクトへの要求がまとまり、配信元へは最小 1 件。用途に生配信のジャストインタイムパッケージングを挙げている |
| オリジンフェイルオーバーは、エラーのときなどに 2 つ目へ送り直す仕組みで、負荷を分け合う機能ではない | [Optimize high availability with CloudFront origin failover](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/high_availability_origin_failover.html) | すべての要求をまずプライマリへ送る。プライマリが設定したステータスコードを返すか、接続できないか、時間切れのときだけセカンダリへ送る |
| 「どの要求もまず 1 つ目へ届く」とは書かない | [Media quality-aware resiliency](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/media-quality-score.html) | MediaPackage v2 の配信元 2 つのオリジングループで品質スコアを有効にすると、スコアの高い配信元へ送る。同点ならプライマリ。負荷の分散ではない |

**ブログと今のドキュメントの違い**

- 断片のキャッシュ時間は、記事では 1 日、Streaming Media Lens では生配信の場合「断片の長さ」です。シナリオは記事に合わせて 1 日としました。断片は作成後に変わらないので、長くしても古い内容にはなりません。「再生リストは短く、断片はそれより長く」という考え方はどちらも同じです。

**確かめきれなかった点**

- Origin Shield がない場合に配信元がどこまで負荷に耐えるかは、構成と規模によります。上限に達して映像が止まるという結果は、シナリオの創作です。クォータのページには、超えたときの動作は書かれていません。
- MediaPackage の自動切り替えの説明は v1 と v2 の両方のユーザーガイドで確かめました（[v2 のページ](https://docs.aws.amazon.com/mediapackage/latest/userguide/what-is-flow-ir.html)）。使っている側の断片が欠けると自動で切り替わる点は同じです。

再確認: 元記事、Origin Shield、Media quality-aware resiliency、MediaLive の冗長性、MediaPackage v2 の入力冗長性、SMREL02-BP01 を読み直した。「どの要求もまず 1 つ目へ届く」は品質スコアを有効にすると正しくないため削除。既定の構成でも足りると読まれないように、要件に「配信元への要求を抑えながら」を加えた。SMCOST01-BP02 と MediaPackage v2 のクォータも読み、Origin Shield がない場合の説明を、根拠のない「応答が遅れる」から、要求数の上限に達することへ変えた。

### `order-and-notify` トランザクションアウトボックスパターン（Transactional outbox pattern）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| データベースの保存と通知は別々の書き込みなので、片方だけが成功すると食い違う | [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) | 更新だけ成功すると下流は変更を知らず、通知だけが送られるとデータが壊れうる（dual write の問題） |
| 注文の行と送信待ちの行を 1 つのトランザクションで書くと、両方が残るか両方が取り消される | 同上 | 業務のテーブルと outbox テーブルを同じトランザクションで更新し、どちらかが失敗すれば全体がロールバックされる |
| 別のプロセスが送信待ちの行を読み、SQS が受け付けたら消す。確定した行だけを読み、ロールバックされた分は通知しない | 同上 | 別サービスが outbox を定期的に読み、SQS の応答が成功なら削除する。読むのは確定したトランザクションの行だけ |
| 送る側が同じ通知を重ねて送ることがあるので、受け手をべき等にし、処理済みの通知を記録する | 同上、[REL04-BP04 Make mutating operations idempotent](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html) | 処理済みメッセージを追跡して受け手をべき等にすることを推奨。受け手はトークンを記録し、重複したトークンのメッセージを無視する |
| ID の記録と出荷の登録を同じトランザクションで行う | REL04-BP04（上記） | トークンの記録と変更操作をまとめて、トランザクションなどの並行性制御で整合性と原子性を保つ |
| 受信したメッセージは削除するまでキューに残り、可視性タイムアウトが過ぎると再び受信できる | [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html) | 受信後は一時的に見えなくなるだけで、時間内に削除しないと再び見えるようになり、別のコンシューマーが受け取れる |
| 同じメッセージが 2 回届いても困らない処理にする | [Amazon SQS at-least-once delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html) | まれに同じメッセージをもう一度受け取ることがあるため、アプリをべき等に設計する |
| FIFO の重複排除が効くのは、同じ重複排除 ID で 5 分以内に送られたとき | [Using the message deduplication ID in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/using-messagededuplicationid-property.html)、[Outage recovery scenarios in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/designing-for-outage-recovery-scenarios.html) | 重複排除の期間は 5 分。過ぎてから送り直すと新しいメッセージとして扱われ、重複しうる |
| FIFO キューでも、削除しなかったメッセージは可視性タイムアウト後に再び処理されうる | [FIFO queue delivery logic in Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-understanding-logic.html)、Outage recovery scenarios（上記） | 削除されないメッセージは可視性タイムアウトが切れると再び見え、別のコンシューマーが処理して重複処理になりうる |
| 再試行は一時的なエラー向き。間隔を広げ、回数に上限を設ける | [REL05-BP03 Control and limit retry calls](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html) | 再試行は一時的な失敗から回復するためのもので、指数バックオフと試行回数の上限を組み合わせる |

**ブログと今のドキュメントの違い**

- なし（ブログは使っていません）。元のページのサンプルは FIFO キューを使い、「厳密に 1 回処理したいなら FIFO」とも書いています。停止復旧のページには FIFO でも重複しうる条件が書かれているので、出来事を「受け手が削除の前に落ちる」にして、FIFO だけでは防げない場面に限定しました。

**確かめきれなかった点**

- 「送ってから保存する」順番の問題点（送った通知はロールバックで取り消せない、送れない間は保存へ進めない）は、ページにある「更新に失敗したのに通知が送られた場合」の説明からの論理的な帰結です。受付が止まる点は、ページにそのままの記述はありません。
- 「夜間の突き合わせ」はページにない比較用の選択肢です。遅れは選択肢の定義（毎晩 1 回）から決まります。
- EventBridge Pipes や DynamoDB Streams を使う方法（CDC）もありますが、リレーショナルデータベースに限った問題なので、選択肢に入れていません。

再確認: Transactional outbox、FIFO の配信ロジック、停止復旧シナリオのページを読み直し、正解と理由は変更なし。標準キューは順序を保証しないので「順番に送りました」を「まとめて送りました」に変えた。要件「片方だけが残らない」と「送る人がいません」の日本語を直した。

### `long-report` Managing Asynchronous Workflows with a REST API

題名と設定を「20 分」から「2 時間」に変えました。Lambda 関数のタイムアウトの上限は 2026 年 11 月に 15 分から 30 分へ延び、20 分の計算は Lambda 関数 1 つで終わるためです。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとにした考え方（source.note） | [Managing Asynchronous Workflows with a REST API](https://aws.amazon.com/blogs/architecture/managing-asynchronous-workflows-with-a-rest-api/) | 例は作成に時間がかかる PDF レポート。API はすぐに応答し、裏で Step Functions と Lambda が作り、クライアントは状態を問い合わせて S3 の URL（pdfUri）を受け取る。ポーリング、Webhook、WebSocket を比べている |
| REST API の統合タイムアウトは既定で最長 29 秒。リージョン API とプライベート API は 29 秒を超えられるが、スロットリングのクォータを下げる必要が出ることがある。ペイロードは 10 MB まで | [Quotas for configuring and running a REST API in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html) | 既定の範囲は 50 ms から 29 秒。エッジ最適化 API は引き上げ不可。引き上げは、リージョン単位のスロットルクォータの引き下げを伴うことがある。ペイロードサイズ 10 MB、引き上げ不可 |
| 「通常の応答」で 10 MB まで | [Stream the integration response for your proxy integrations in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/response-transfer-mode.html) | 既定はバッファー。応答ストリーミングにすると 10 MB を超えられる（最長 15 分）。このシナリオの選択肢は JSON に埋め込む通常の応答と明記した |
| Lambda 関数は最長 30 分。Lambda マネージドインスタンスの非同期呼び出しは最長 90 分 | [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)、[Announcing 30-minute timeout for on-demand AWS Lambda Event Functions](https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/) | 1,800 秒（30 分）。マネージドインスタンスの非同期とイベントソースマッピング（一部を除く）は 5,400 秒（90 分） |
| Fargate のタスクには Lambda のような実行時間の上限がない。続けて計算する処理に向く | [AWS Fargate or AWS Lambda?](https://docs.aws.amazon.com/decision-guides/latest/fargate-or-lambda/fargate-or-lambda.html) | Fargate のコンテナには実行時間の厳格な上限がない。継続的な計算が必要な処理には Fargate を勧める |
| Step Functions がタスクを起動し、終わりを待つ | [Run Amazon ECS or Fargate tasks with Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/connect-ecs.html) | `ecs:runTask.sync` はタスクを起動し、完了を待つ。LaunchType に FARGATE を指定できる |
| 失敗したタスクを Retry で起動し直す | [Handling errors in Step Functions workflows](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html) | Retry に最大回数と間隔を指定し、States.TaskFailed などに一致したら再試行する |
| 署名付き URL は期限付きでダウンロードを許す。S3 のオブジェクトは既定で非公開 | [Sharing objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html) | 既定ではすべて非公開。署名付き URL で、期限付きのダウンロードを許可する |
| 期限内なら URL を持つ人はだれでも使える。期限が切れると使えない | [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) | 持っている人に権限を与えるベアラートークン。指定した期間だけ有効で、リクエストの時点で期限を確かめる |

**ブログと今のドキュメントの違い**

- ブログは 2021 年のものです。例の処理は Lambda で動かしています。2 時間の連続した計算は Lambda では終わらないので、実行場所を Fargate に替えました。
- ドキュメント同士にも差があります。Fargate と Lambda の比較ガイドには、まだ「15 分まで」と書かれています。クォータのページと発表の記事（2026 年 11 月）に合わせて 30 分としました。どちらの値でも正解は変わりません。
- Lambda の durable functions は最長 1 年の処理を組めますが（同じ比較ガイド）、手順に分けて進める仕組みです。連続した計算には Fargate が向くと書かれています。「途中で区切れない」という条件で対象から外れます。

**確かめきれなかった点**

- API Gateway の統合タイムアウトを最大でどこまで引き上げられるかは、ドキュメントに見つかりませんでした。本文では上限の長さに触れず、「画面を閉じて接続が切れると、結果を受け取る相手がいなくなる」ことを失敗の理由にしています。
- 公開バケットのファイルは URL を知った人ならだれでも開ける、という記述は、公開（全員に読み取りを許可）の意味そのものなので、個別の引用はしていません。

再確認: 元記事、API Gateway と Lambda のクォータ、Fargate と Lambda の比較ガイドを読み直し、正解は変更なし。月末の説明「どれも計算が終わる前に切れる」を「時間切れや切断で途切れる」に直し、タイムアウトを引き上げた場合にも合うようにした。Fargate とサイズの上限の日本語を直した。

### `bulk-files` How CyberGRX cut ML processing time from 8 days to 56 minutes with AWS Step Functions Distributed Map

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| CyberGRX が、以前は約 8 日かかっていた計算を分散マップで並行して動かし、約 22 万 7 千社分を 56 分で終えた | [How CyberGRX cut ML processing time ...](https://aws.amazon.com/blogs/aws/how-cybercrx-cut-ml-processing-time-from-8-days-to-56-minutes-with-aws-step-functions-distributed-map/) | 最後の構成で約 227,000 社を 56 分で処理。約 8 日は最初の構成（約 150,000 社）の時間。分散マップの前は 40 並行の制限のため複数のステートマシンを並べていた。DB の接続と失敗の扱いは記事にない |
| インラインモードで並行して動くのは最大 40 件。前の手順から JSON 配列を受け取る。1 件の失敗で Map 全体が失敗し、ほかも止まる | [Using Map state in Inline mode in Step Functions workflows](https://docs.aws.amazon.com/step-functions/latest/dg/state-map-inline.html) | 最大 40 の同時反復。各反復の履歴は親の実行履歴に加わる。いずれかの反復が失敗すると Map ステートが失敗し、すべて止まる |
| ステートの入力は 256 KiB まで、標準ワークフローの実行履歴は 25,000 件までで、達すると実行が失敗する | [Step Functions service quotas](https://docs.aws.amazon.com/step-functions/latest/dg/service-quotas.html) | 入力・出力は 256 KiB。履歴が 25,000 イベントに達すると実行は失敗する |
| 分散モードは S3 の一覧を読み、1 件ずつを別の実行履歴を持つ子ワークフローにする。256 KiB、25,000 件、40 並行を超えるときに使う | [Using Map state in Distributed mode ...](https://docs.aws.amazon.com/step-functions/latest/dg/state-map-distributed.html) | 各反復は独自の履歴を持つ子ワークフローとして動く。この 3 つの条件が選ぶ目安 |
| MaxConcurrency を指定しないと最大 10,000 件が並行して動く。後ろのサービスの容量を超えないようにする | 同上 | 省略または 0 なら制限せず 10,000 の子ワークフローを並行実行。下流の AWS サービスの容量を超えない値を勧めている |
| 多数の関数がデータベースにつなぐと、接続を使い切る | [Using AWS Lambda with Amazon RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html)、[Planning where to use RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-planning.html) | 接続を共有しないと、高い同時実行で接続を使い切りうる。「too many connections」エラーや、Lambda の多数の接続が RDS Proxy を検討する場面 |
| Lambda 関数には実行時間の上限があり、20 万件の順番処理は終わらない | [Configure Lambda Event Function timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html) | 上限は 1,800 秒（30 分）。Managed Instances の非同期呼び出しなどで 5,400 秒 |
| 許容する失敗の割合は既定で 0%。100% なら失敗で実行が失敗しない。超えると実行が失敗する | Using Map state in Distributed mode（上記） | ToleratedFailurePercentage の既定は 0。100 なら子の失敗で Map Run は失敗しない。超えると States.ExceedToleratedFailureThreshold |
| ResultWriter は失敗した分の入力を S3 に分けて書き出し、そこからやり直せる | [ResultWriter (Map)](https://docs.aws.amazon.com/step-functions/latest/dg/input-output-resultwriter.html) | 状態ごとに SUCCEEDED / FAILED / PENDING のファイルに分ける。入力、出力、ARN、状態を含む。FAILED は失敗からの復旧に使う |
| 実行が失敗で終わったあと、redrive で失敗した子ワークフローをやり直せる | [Redriving Map Runs in Step Functions executions](https://docs.aws.amazon.com/step-functions/latest/dg/redrive-map-run.html) | 親ワークフローを redrive すると、失敗・タイムアウトした子ワークフローがやり直される |

計算（当サイトの数値）: 20 万件 × 20 秒 ÷ 250 = 16,000 秒（約 4 時間 27 分）、÷ 100 = 40,000 秒（約 11 時間）、÷ 40 = 100,000 秒（約 28 時間）。接続は 1 関数 1 本で、割り当ては 300 本。

**ブログと今のドキュメントの違い**

- 大きな違いはありません。40 並行、25,000 件、10,000 並行は今のドキュメントでも同じです。
- 記事の URL は `cybercrx` ですが、本文の社名は CyberGRX です。

**確かめきれなかった点**

- 許容範囲内の失敗があって成功で終わった実行は、redrive の対象として書かれていません。そのため「壊れたファイルが 3 個」の場面では redrive と書かず、S3 に書き出した分だけを計算し直すと説明し、redrive は実行が失敗した場面だけで使いました。
- RDS Proxy で接続をまとめる方法もありますが、選択肢に入れていません。「1 つの関数は接続を 1 本使う」と選択肢の説明に書きました。
- インラインモードを複数のステートマシンに分ける方法（CyberGRX の途中の構成）は扱っていません。

再確認: 事例の記事、分散モード、インラインモード、クォータ、ResultWriter、redrive（2 ページ）、Lambda のタイムアウトを読み直した。8 日と 56 分は会社数が違うため source.note を書き直した。1 つの Lambda 関数が時間切れになった場合、実行は失敗として終わり異常に気づけるので、「成功として終わらせない」の要件では不合格にせず warn に変え、合否の文も合わせた。

### `ranking` 株式会社セガ、グローバル展開タイトル『ソニックランブル パーティ』を少人数チームで支える Amazon DynamoDB / Amazon ElastiCache Serverless for Valkey 活用事例

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| セガは集計にソート済みセットを使い、スコアを DynamoDB にも保存し、世界公開の前に両方の容量を引き上げた | [『ソニックランブル パーティ』の事例](https://aws.amazon.com/jp/blogs/news/sonic-rumble-party-dynamodb-elasticache/) | ライブの集計と配信は ElastiCache（Sorted Set）、スコアはユーザーデータとして DynamoDB にも永続化。公開前に Warm Throughput と最低 ECPU を引き上げ、ECPU は公開後に戻した |
| ソート済みセットはスコアが入るたびに並べ替える。ZADD で登録し、ZREVRANK で自分の順位がわかる | [Common ElastiCache Use Cases and How ElastiCache Can Help](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/elasticache-use-cases.html) | 要素を加えるたびに、リアルタイムで正しい順番に入る。ZADD と ZREVRANK の例がある |
| SQL の COUNT で順位を出すと、インデックスがあっても行数とともに遅くなり、結果はキャッシュしにくい | [Build a real-time gaming leaderboard with Amazon ElastiCache for Redis](https://aws.amazon.com/blogs/database/building-a-real-time-gaming-leaderboard-with-amazon-elasticache-for-redis/) | 5,000 万件で、インデックスがあっても平均 35 秒。スコアが絶えず変わるのでキャッシュしにくい |
| スコア順の GSI は、上位の取り出しに向く | [Using Global Secondary Indexes in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.html) | ゲーム名とスコアの GSI をクエリすると、スコアの降順で返る |
| 全員を 1 つのキーにまとめたランキング用 GSI では、書き込みが 1 つのパーティションに集中する | [『ソニックランブル パーティ』の事例](https://aws.amazon.com/jp/blogs/news/sonic-rumble-party-dynamodb-elasticache/) | 単一のパーティションキーに多数のプレイヤーの書き込みが集中し、ホットになりやすいという課題があった |
| クエリで数えると、数えた項目の分だけ読み取りが増える | [Other aspects of working with the Query operation in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.Other.html) | 消費する容量は読んだ項目の数と大きさで決まる。1 MB を超えると複数回のクエリが必要で、Count は途中までの数になる |
| スナップショットから新しいキャッシュを作れる | [Snapshot and restore](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/backups.html) | スナップショットはその時点のデータとメタデータ。新しいキャッシュを作って復元する。サーバーレスキャッシュも対象 |
| オンデマンドモードがすぐに受け止めるのは過去のピークの 2 倍まで。30 分以内に超えるとスロットリングが起きうる | [DynamoDB on-demand capacity mode](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/on-demand-capacity-mode.html) | 同じ内容。超える場合は事前のウォーミングか、30 分以上かけて増やすことを勧めている |
| ウォームスループットは、すぐに受け止められる読み書きの量で、事前に上げられる | [Understanding DynamoDB warm throughput](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/warm-throughput.html) | 同じ内容。上げたあとは下げられない |
| ElastiCache Serverless は段階的に拡張する。最小値は 60 分以上前に上げる。最小値の分は使わなくても課金される | [Scaling ElastiCache Serverless clusters](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Scaling-serverless.html) | Valkey 8.0 では 2〜3 分ごとに 2 倍。ピークの 60 分以上前に最小値を設定する。下げる変更はすぐに反映される |

**ブログと今のドキュメントの違い**

- セガの事例は 2026-08-19 の日本語記事です。英語版は見つからなかったので、英語の題名は当サイトの訳だと書きました。
- リーダーボードのブログ（2019 年、2024 年更新）は Redis と Redis 用ノードの例です。シナリオは今のドキュメントとセガの事例に合わせて ElastiCache Serverless for Valkey にしました。

**確かめきれなかった点**

- ElastiCache には、書き込みをマルチ AZ のログに残す耐久性の設定があります（[Configuring durability](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Durability.Configuring.html)）。ノードの障害だけなら「ElastiCache だけに置く」も成り立ちうるので、出来事を「誤った操作でキャッシュのデータがすべて消える」にしました。
- ElastiCache Serverless には 1 スロットあたりの上限（30,000 ECPU/秒）もあります。1 つのソート済みセットは 1 つのスロットに載るので、とても大きなランキングでは分割が必要になることがあります。本文では扱っていません。
- 「GSI は自分の順位を返さない」は、クエリの機能からの帰結で、ページに同じ文はありません。セガの事例には、DynamoDB のランキング用インデックスを分割して集計する使い方もあります。
- 記事には、スコアを両方へ同時に書くかどうかは書かれていません。「試合ごとに書く」は当サイトの設定です。

再確認: セガの事例、ElastiCache のユースケース、Serverless のスケーリング、オンデマンドモード、ウォームスループット、リーダーボードのブログを読み直した。GSI が合わない理由に、事例にある「書き込みが 1 つのパーティションに集中する」を加えた。

### `lambda-rdb` Using Amazon RDS Proxy with AWS Lambda（AWS Lambda で Amazon RDS Proxy を使用する）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| source.note の内容。Lambda が広がると DB 接続が増えすぎる。プロキシが接続プールを持つ。関数には IAM 認証を推奨 | [ブログ（英語）](https://aws.amazon.com/blogs/compute/using-amazon-rds-proxy-with-aws-lambda/)、[日本語訳](https://aws.amazon.com/jp/blogs/news/using-amazon-rds-proxy-with-aws-lambda/) | 接続が多いと DB のメモリと CPU を使う。プロキシが仲介してプールを管理する。認証情報は Secrets Manager に置き、プロキシが IAM ロールで読む。IAM 認証を推奨（コードに資格情報を埋め込まない） |
| 同時に届いたリクエストごとに実行環境が増え、処理中の実行環境はほかのリクエストを処理できない | [Understanding Lambda Event Function scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html) | 同時リクエストごとに別の実行環境を用意する。処理が終わるまでその環境は busy |
| ハンドラーの外で開いた接続は、同じ実行環境の次の呼び出しで使い回せる | [Best practices for working with AWS Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html)、[Lambda の実行環境](https://docs.aws.amazon.com/us_en/lambda/latest/dg/lambda-runtime-environment.html) | DB 接続はハンドラーの外で初期化し、同じインスタンスの後続の呼び出しで再利用する |
| 予約済み同時実行数は上限としても働き、超えるとスロットリングされる。DB 接続の保護にも使える | [Configuring reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)、[Lambda scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html) | 上限と下限の両方の役目。下流の DB 接続を守る用途に使える。上限に達するとスロットリング |
| max_connections の既定値はインスタンスのメモリに応じて決まり、接続はメモリを使う | [Quotas and constraints for Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Limits.html) | PostgreSQL の既定値は DBInstanceClassMemory から計算。接続はメモリを使い、上げすぎるとメモリ不足になりうる。接続の開閉が多いなら RDS Proxy を推奨 |
| RDS Proxy は、トランザクションが終わった接続を別のクライアントに使い回す（多重化）。DB との接続は少なくて済み、開閉の CPU とメモリも減る | [RDS Proxy concepts and terminology](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html)、[Amazon RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html) | 既定でトランザクションごとに再利用。多くのクライアント接続に対し、DB への接続は少なく保つ |
| 1 つのトランザクションの SQL は同じ DB 接続を使い、終わるまで返らない | [RDS Proxy concepts and terminology](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html) | 1 つのトランザクション内の文は常に同じ接続を使い、終わると別のセッションが使える |
| 空きの接続がないときは待ち、時間が過ぎるとエラーになる | [RDS Proxy connection considerations](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-connections.md) | ConnectionBorrowTimeout は、プールに空きがないときに待つ時間。過ぎるとタイムアウトエラー |
| 一時テーブルを作ると接続が固定（ピン留め）され、セッションが終わるまで共有できない | [Avoiding pinning an RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-pinning.html) | PostgreSQL では一時テーブルの作成が固定の原因の 1 つ。固定されると、以後のトランザクションも同じ接続を使い、ほかのクライアントは使えない |
| 遅い処理をトランザクションの外に出す。開いたままのトランザクションはロックを持ち続けることがある | [Tuning RDS for PostgreSQL with proactive insights](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Tuning_proactive_insights.html) | idle in transaction はロックを持ち、ほかのクエリを妨げることがある。長い処理を多く含むなら複数のトランザクションに分ける |
| DB の認証情報は、環境変数ではなく Secrets Manager を推奨 | [Working with Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars.html) | 推奨の記述あり |
| カスタマーマネージドキーで暗号化しても、キーを使える人は環境変数を見られる | [Securing Lambda environment variables](https://docs.aws.amazon.com/lambda/latest/dg/configuration-envvars-encryption.html) | カスタマーマネージドキーの場合、キーにアクセスできる利用者だけが表示と管理をできる |
| 長期の認証情報をソースコードや設定ファイルに置くのは避けるべき例 | [SEC02-BP03](https://docs.aws.amazon.com/wellarchitected/latest/framework/sec02-bp03.html) | よくあるアンチパターンに、ソースコードと設定ファイルへの保存がある。環境変数も漏れやすく、交換しにくいとある |
| RDS Proxy は関数の IAM 認証を受け、DB のパスワードは Secrets Manager から読む | [RDS Proxy concepts and terminology](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html)、[Setting up database credentials for RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-secrets-arns.html) | 標準の IAM 認証の説明どおり。シークレットが DB と一致しない間は接続に失敗し、シークレットを更新すれば直る |
| パスワードの交換は DB とシークレットの両方を更新する | [Rotate AWS Secrets Manager secrets](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotating-secrets.html) | ローテーションは、シークレットと DB の両方の認証情報を更新すること |
| 直接つなぐ場合も IAM データベース認証を使え、パスワードは要らない | [IAM database authentication](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.IAMDBAuth.html) | PostgreSQL に対応。パスワードの代わりに認証トークンを使う（有効期間は 15 分） |

**ブログと今のドキュメントの違い**

- 記事は 2019 年のプレビュー時点の内容で、対応エンジンとリージョンの制限は今は当てはまりません。RDS for PostgreSQL は対応済みです。
- 今は、プロキシから DB までも IAM 認証にする方法（end-to-end）があります。ここでは記事と同じ Secrets Manager を使う方法にし、「RDS Proxy と組み合わせるときは、パスワードを Secrets Manager に置き、プロキシに読ませる」という選択肢の構成として書きました。

**確かめきれなかった点**

- 「外部 API をトランザクションの中で呼ばない」とそのまま書いた AWS のページは見つかりませんでした。「トランザクションの間は接続が返らない」「長い処理は分ける」の 2 つからの帰結です。
- パスワードを交換した後もプロキシが動き続けることを直接書いた文はありません。シークレットを更新すれば接続できる、という記述からの帰結です。

再確認: RDS Proxy の仕組み、固定の回避、Lambda と RDS、環境変数の暗号化を読み直した。end-to-end の IAM 認証なら Secrets Manager は要らないので、IAM 認証の説明を「必ずそうなる」と読めない文に直した。

### `product-search` Implementing search on Amazon DynamoDB data using zero-ETL integration with Amazon OpenSearch service

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| source.note の内容。DynamoDB を元のデータにし、変更を OpenSearch Service へ流して検索する | [ブログ](https://aws.amazon.com/blogs/database/implementing-search-on-amazon-dynamodb-data-using-zero-etl-integration-with-amazon-opensearch-service/) | 検索には表記ゆれや打ち間違いへの対応が必要。PITR のエクスポートで初期データを入れ、DynamoDB Streams の変更を OpenSearch Ingestion が取り込む。オートコンプリートは打ち間違いも許容できる |
| Scan は全項目を読み、フィルター式は後から適用される。結果が少なくても読み取り容量は同じ | [Scanning tables in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html) | フィルター式は Scan の完了後、結果を返す前に適用。消費する容量はフィルターの有無で変わらない |
| 大きなテーブルの Scan はプロビジョニングした容量を使い切り、同じテーブルのほかのリクエストがスロットリングされることがある | [Best practices for querying and scanning data](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-query-scan.html) | 1 回の操作で容量を使い切ることがある。同じテーブルの重要なリクエストで ProvisionedThroughputExceeded が起きやすくなる |
| Query はパーティションキーの完全一致が必要で、文字の条件は前方一致まで | [Key condition expressions for the Query operation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.KeyConditionExpressions.html) | パーティションキーは等価条件。ソートキーは比較演算子、BETWEEN、begins_with だけ |
| OpenSearch Service は文章を言葉に分けて索引を作り、あいまい検索ができる | [Building search experiences for JSON data with Amazon OpenSearch Service](https://aws.amazon.com/blogs/database/building-search-experiences-for-json-data-with-amazon-opensearch-service/) | アナライザーがテキストをトークンに分ける。multi_match に fuzziness を指定する例がある |
| zero-ETL 統合：既存データはエクスポートで取り込み、その後は Streams の変更をほぼリアルタイムに反映。中断しても続きから再開する。24 時間を超える中断では変更を失うことがある | [DynamoDB zero-ETL integration with Amazon OpenSearch Service](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/OpenSearchIngestionForDynamoDB.html) | 記述どおり。テーブルの読み書き容量は使わない。エラーの退避先に DLQ を使える |
| 2 つのシステムへの書き込み（二重書き込み）は、片方が失敗すると不整合になる。DynamoDB Streams で変更を捕まえる方法がある | [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) | dual write の定義と、CDC として DynamoDB Streams を使う例 |
| 条件付き書き込みは最新の項目に対して条件を確かめ、合わなければ失敗する。条件の確認と更新は 1 つの操作 | [Working with items and attributes in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html) | 条件は最新の版に対して評価される。基本の書き込み操作はアトミック。同時に更新する 2 人の例では、後の人の更新が失敗する |
| 検索用の写しを分ける設計（learnMore の CQRS） | [CQRS pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-data-persistence/cqrs-pattern.html) | 更新側と検索側を分けるパターン。検索側で結果整合が許されるときに向き、DynamoDB Streams で別の DB に流す例がある |

**ブログと今のドキュメントの違い**

- なし。記事は 2026 年 2 月のもので、DynamoDB のドキュメントと一致します。

**確かめきれなかった点**

- 元の記事は Scan や GSI の限界、二重書き込みを扱っていない。選択肢の比較は当サイトの追加で、source.note に書いた。
- DynamoDB は 2026 年 8 月にベクトル検索（[発表ブログ](https://aws.amazon.com/blogs/aws/amazon-dynamodb-now-supports-real-time-vector-search-at-any-scale/)）に対応した。埋め込みの類似検索で、記事に全文検索やあいまい検索への対応の記述はない。選択肢には入れていない。

- contains が完全一致の部分文字列だけを見ること、キャッシュと検索結果の在庫数が古くなることは、仕組みからの帰結です。キャッシュの例は特定のページを引いていません。
- 日本語の打ち間違い（ワイアレス）が実際に当たるかは、アナライザーとあいまい検索の設定によります。「あいまい検索を使えば」と書きました。

再確認: 独立レビューが zero-ETL のドキュメント、元の記事、DynamoDB のベクトル検索の発表を読み直した。値下げの出来事の日本語（失敗する書き込みの対象があいまいだった）と、source.note の「当サイトの追加」の範囲を直した。

### `flash-sale-stock` Implement resource counters with Amazon DynamoDB

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 残数の条件、二重計上を防ぐ目印の項目、カウンターの分割という考え方 | [Implement resource counters with Amazon DynamoDB](https://aws.amazon.com/blogs/database/implement-resource-counters-with-amazon-dynamodb/) | 条件式でしきい値を守る方法、一意の ID の項目を同じトランザクションで作る方法（marker item）、番号付きのキーに分ける書き込みシャーディングを説明している |
| 1 つのパーティションは 1 秒に 1,000 書き込みユニット、3,000 読み取りユニットまで | [Best practices for designing and using partition keys effectively in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html) | 各パーティションの最大は 3,000 読み取りユニット/秒と 1,000 書き込みユニット/秒 |
| 上限を超えるとスロットリングされる。テーブルの容量を増やしても、オンデマンドモードでも変わらない | [Key range throughput exceeded (hot partitions)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/throttling-key-range-limit-exceeded-mitigation.html) | テーブル全体の容量に関係なく起き、プロビジョンドとオンデマンドの両方が対象。書き込みシャーディングを勧めている |
| キーに番号を付けて書き込みを分散する。読むときは全部のキーを読んで合計する | [Using write sharding to distribute workloads evenly in your DynamoDB table](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html) | 乱数の接尾辞で書き込みを広げる。全体を読むには、すべての接尾辞をクエリして結果をまとめる |
| 選んだアイテムが 0 なら別のアイテムを試す | Implement resource counters（上記） | 分割した一部が空になったら、別の分割を試す必要があると書かれている |
| 発売前にテーブル全体の容量を引き上げておく | [Understanding DynamoDB warm throughput](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/warm-throughput.html) | 予定されたピークの前に、課金モードを変えずにウォームスループットを上げられる |
| DAX は読み取り用のキャッシュで、書き込みは DynamoDB まで届く。強い整合性の読み取りはキャッシュしない | [DAX and DynamoDB consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)、[Evaluating the suitability of DAX for your use cases](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/evaluate-dax-suitability.html) | ライトスルーで書き込みを DynamoDB へ同期的に渡す。強い整合性の読み取りは DynamoDB へ渡し、結果をキャッシュしない。書き込みが中心の処理では効果が限られる |
| 条件を満たさないとトランザクション全体が取り消される。競合でも取り消され、アプリが再試行する | [Amazon DynamoDB Transactions: How it works](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) | すべて成功するか、何も起きないか。競合時は TransactionCanceledException。SDK は取り消されたトランザクションを再試行しない。1 項目につき 2 回分の書き込みを消費する |
| クライアントトークンが有効なのは 10 分間。目印の項目には時間の制限がない | 同上、Implement resource counters（上記） | トークンは完了後 10 分間有効。10 分より長い再試行には目印の項目を使う方法を勧めている |
| UpdateItem の増減（アトミックカウンター）はべき等でない | [Working with items and attributes in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html) | 呼ぶたびに値が変わる。過不足が許されない場面には向かない |
| 読んでから条件なしで書き戻すと、ほかの更新が消える | 同上 | 条件を付けない同時更新では、先の更新が失われる例がある |
| Streams の変更を Lambda で受けて別の項目を更新すると、数秒の遅れで反映される | [Using Global Secondary Indexes for materialized aggregation queries in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-gsi-aggregation.html) | 変更が Streams に流れ、Lambda が集計の項目を更新する。遅れは通常は数秒で、ほぼリアルタイム |
| 題材は 2022 年の AWS Summit（日本、オンライン）のアーキテクチャ道場のお題 | AWS のページではなく、参加レポート [【レポート】アーキテクチャ道場！(AWS-51)](https://dev.classmethod.jp/articles/aws-summit-japan-online-2022-aws-51/) | お題は数量限定スニーカーのオンラインセール。抽選なし、在庫を超えた確保は不可。在庫の分割、状態の別テーブル、Streams と Lambda での同期が解説された |

計算（当サイトの数値）: 1 秒 5,000 件 ÷ 20 キー = 250 件/秒。トランザクションで 2 倍になっても 500 書き込みユニット/秒で、上限の 1,000 に収まる。

**ブログと今のドキュメントの違い**

- 大きな違いは見つかりませんでした。クライアントトークンの 10 分、トランザクションの 2 倍の消費は、ブログとドキュメントで一致しています。
- ブログは 2023 年のもので、ウォームスループット（事前の引き上げ）には触れていません。ドキュメントをもとに加えました。

**確かめきれなかった点**

- アーキテクチャ道場の内容は、第三者の参加レポートで確かめたものです。AWS の資料は見ていません。レポートでは在庫の状態の読み取りに DAX を使っていますが、ここでは「数秒だけ持つキャッシュ」とだけ書きました。
- 「1 分ごとに集計」は比較用の選択肢で、ページにはありません。遅れは定義（1 分ごと）から決まります。要件の「売り切れから数秒」で外しています。
- 20 個のキーが実際に別々のパーティションに載るかは、DynamoDB の割り当て次第です。本文は「どのキーも上限に収まった」とだけ書きました。

再確認: カウンターのブログ、トランザクション、DAX の整合性、パーティションキーの設計、キー範囲のスロットリングを読み直した。1 秒 5,000 件なら 3,000 足は 1 秒ほどで売り切れ、「数秒後」「15 分後」の再送では残数の条件だけでも防げてしまうため、「すぐに送り直し、在庫はまだ残っている」という出来事に変えた。題材のセッションは、今回も AWS のページでは確かめられていない（検索で見つかったのは同じ参加レポート）。

### `saas-tenant-data` アイデミー様の SaaS on AWS 事例（Lab Bank のマルチテナント化）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の説明（source.note）：研究データを預かる SaaS を 2 名の開発チームでマルチテナント化し、Aurora PostgreSQL の行レベルセキュリティでテナントを分離 | [ブログ（日本語だけ）](https://aws.amazon.com/jp/blogs/news/saas-case-study-aidemy/) | Aurora for PostgreSQL の Row Level Security でテナント分離を実装。2 名の開発チームが 3 週間でインフラ環境を構築。機密性の高い研究データを扱う。DB の分け方の比較、会社の判定方法、Cognito の記述はない |
| 300 社の小さなテナントには共有テーブル（プール）が向く。スキーマ分割はほどほどの数、DB を分けるのは専用環境が必要な場合やとても大きなテナント | [Decision matrix](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/matrix.html) | プールは「テナント数が多く、1 テナントのデータが少ない」とき。スキーマ分割は「中くらいの数と量」。サイロは分離と資源の制御が重要な要件のとき、または非常に大きく性能に敏感なテナント |
| コストの順（クラスター分割 > スキーマ分割 > 共有テーブル） | 同上 | インフラコストは、サイロが最高、ブリッジは中くらい、プールが最低 |
| 変更の展開は、サイロではインスタンスごと、スキーマ分割ではスキーマごと、プールでは 1 回 | 同上 | Change deployment effort の行のとおり |
| プールではテナント同士が資源を取り合う。表のパーティション化を検討する | 同上 | Cross-tenant resource impact は Heavy。性能の維持にテーブルのパーティション化やシャーディングを挙げている |
| 専用の DB は分離が強く、規制や顧客の要求があるときに選ばれる。会社ごとの用意と運用の手間が増える | [PostgreSQL silo model](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/silo.html) | 厳しいセキュリティと規制の制約が採用の主な理由。オンボーディング、監視、管理の負担が増える |
| WHERE 条件だけに頼ると漏れが起きうる。RLS は DB が管理する自動の WHERE 条件のように働く | [Multi-tenant data isolation with PostgreSQL Row Level Security](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security/) | プールでは、すべての SQL に正しい WHERE があることを期待するやり方になりがち。RLS のポリシーは自動の WHERE 条件と考えられる |
| 分離を DB 側で強制し、開発者の負担にしない。会社 ID は実行時の変数としてアプリが設定する | [Row-level security recommendations](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html) | プールモデルでは RLS が必要。分離の強制を DB に集め、開発者の負担をなくす。列の値を、アプリが設定した実行時の変数と比べる |
| RLS は既定でテーブルの所有者に適用されない。所有者ではないロールで接続するか FORCE ROW LEVEL SECURITY を使う | [Multi-tenant data isolation with PostgreSQL Row Level Security](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security/) | 所有者は既定で制限されない。FORCE ROW LEVEL SECURITY で適用できる。アプリは所有者ではないロールで接続する |
| 認証とテナントの分離は別の問題 | [Tenant isolation（SaaS Architecture Fundamentals）](https://docs.aws.amazon.com/whitepapers/latest/saas-architecture-fundamentals/tenant-isolation.html) | 認証と認可があっても、ほかのテナントのリソースにアクセスできてしまうことがある |
| トークンの署名を検証すると改ざんがわかる | [Verifying JSON web tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html) | 書き換えられたトークンは、公開鍵による署名の比較で一致しない |
| アプリクライアントに書き込み権限があると、利用者が自分の属性を変更できる。カスタム属性は ID トークンに入る | [Working with user attributes](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-attributes.html) | WriteAttributes を指定しないアプリクライアントは全属性に書き込め、利用者は UpdateUserAttributes で自分の値を変えられる。ID トークンには読み取り可能な属性が入る |
| テナントを表す属性は、変更不可か読み取り専用にする | [Multi-tenancy security recommendations](https://docs.aws.amazon.com/cognito/latest/developerguide/multi-tenancy-security-recommendations.html)、[Custom-attribute multi-tenancy best practices](https://docs.aws.amazon.com/cognito/latest/developerguide/custom-attribute-based-multi-tenancy.html) | テナントを識別する属性は immutable か読み取り専用にし、アプリクライアントには読み取りだけを許可する |

**ブログと今のドキュメントの違い**

- なし。アイデミーの記事は 2025 年、RLS の記事は 2020 年ですが、RLS の記事の内容は今の AWS 規範ガイダンスでも推奨されています。

**確かめきれなかった点**

- Cognito のドキュメントは、テナント間の強い分離が必要な場合はカスタム属性が最適ではないとも書いています（ユーザープールやアプリクライアントを分ける方式がある）。ここでは、カスタム属性は会社の判定に使い、データの分離は行レベルセキュリティが受け持つ構成なので、セキュリティの推奨事項と矛盾しないと判断しました。
- スキーマ分割で「アプリが A 社のスキーマだけを見る」は、アプリがスキーマを正しく切り替えることが前提です。選択肢の説明に書きました。

再確認: アイデミーの事例、ディシジョンマトリックス、行レベルセキュリティのブログ、Cognito の推奨事項とカスタム属性のページを読み直した。シナリオの変更はなし。

### `file-server` Direct Supply bolsters availability migrating to Amazon FSx for Windows File Server

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の事実：介護業界向けの企業が、フェイルオーバーに人手が必要だったファイルサーバー製品から FSx for Windows File Server へ DataSync で移した | Direct Supply bolsters availability migrating to Amazon FSx for Windows File Server https://aws.amazon.com/blogs/storage/direct-supply-bolsters-availability-migrating-to-amazon-fsx-for-windows-file-server/ | 元は AWS Marketplace の NAS 製品で、フェイルオーバーは手動。マルチ AZ が選定の条件。DataSync のタスクで先に同期し、短い停止時間に重要なデータを同期した |
| FSx for Windows File Server は SMB に対応し、Active Directory に参加する。ファイルとフォルダ単位の Windows の ACL を使える。更新やバックアップは FSx が行う。社内から Direct Connect で使える | What is FSx for Windows File Server? https://docs.aws.amazon.com/fsx/latest/WindowsGuide/what-is.html | SMB のネイティブ対応、Active Directory による認証、ACL によるアクセス制御、ソフトウェアの更新と障害の検出、オンプレミスからの利用が書かれている |
| EFS は NFS でマウントし、Windows では使えない | Use Amazon EFS with Amazon EC2 Linux instances https://docs.aws.amazon.com/en_us/AWSEC2/latest/WindowsGuide/AmazonEFS.html / What is Amazon Elastic File System? https://docs.aws.amazon.com/efs/latest/ug/whatisefs.html | 「Amazon EFS is not supported on Windows instances」と明記。EFS のプロトコルは NFSv4 |
| Windows のクライアントには、SMB に対応した FSx for Windows File Server を選ぶ | Choosing an AWS storage service https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-storage-service.html | Windows のクライアントの選択肢として FSx for Windows File Server を挙げ、SMB の対応を説明している |
| リージョン型の EFS は複数の AZ にデータを保存する | Features of Amazon EFS https://docs.aws.amazon.com/efs/latest/ug/features.html | Regional のファイルシステムは複数の AZ に冗長に保存する |
| マルチ AZ は 2 つの AZ にファイルサーバーを持ち、AZ の間で同期的に複製し、AZ の障害や優先側の停止で自動的にフェイルオーバーする。DNS 名は変わらない。シングル AZ は 1 つの AZ の中の 1 台とボリュームからなる | Availability and durability: Single-AZ and Multi-AZ file systems https://docs.aws.amazon.com/fsx/latest/WindowsGuide/high-availability-multiAZ.html | 左の内容がそのまま書かれている |
| DataSync で先に大部分を運び、利用を止めた後にもう一度タスクを実行して差分を同期する。NTFS の ACL も運べる | Migrating existing files to FSx for Windows File Server using AWS DataSync https://docs.aws.amazon.com/fsx/latest/WindowsGuide/migrate-files-to-fsx-datasync.html | 切り替え時間を短くするための手順として書かれている。ACL のコピーにも対応 |
| 切り替えでは、書き込むクライアントを切り離し、最後の同期をし、SPN を移し、DNS の CNAME を新しいファイルシステムへ向ける | Cutting over operations to Amazon FSx for Windows File Server https://docs.aws.amazon.com/fsx/latest/WindowsGuide/cutover-to-fsx.html | 3 つの段階と、SPN は 1 つのコンピューターオブジェクトにしか付けられないこと |
| DNS エイリアスを使うと、ツールやアプリを直さずに元の名前を使い続けられる。Kerberos には SPN が必要 | Managing DNS aliases https://docs.aws.amazon.com/fsx/latest/WindowsGuide/managing-dns-aliases.html | 左の内容がそのまま書かれている |

ブログと今のドキュメントの違い

- なし。記事は元の名前を残す方法に詳しく触れていないため、切り替え方は FSx のドキュメントに合わせた。

確かめきれなかった点

- シングル AZ のページには「AZ の障害で使えなくなる」と直接は書かれていない。1 つの AZ の中にだけあり、別の AZ にスタンバイがないことから言える内容にした。
- ドライブの割り当てだけを変えるとリンクが切れること、新旧の並行利用でデータが分かれることは、選択肢の前提から言えることで、ページの根拠はない。
- EFS でも、Windows から使うためのサードパーティー製品などの方法は調べていない。要件を「SMB で開き、いまのアクセス権のまま」として対象外にした。

再確認: 独立レビューが元の記事、可用性、カットオーバー、DataSync での移行、DNS エイリアス、EFS（Windows は対象外）の各ページを読み直した。事実の誤りはなし。EFS と段階的な移行を組み合わせたときの「元のサーバーを止められない」が、次の出来事の「元のサーバーは片付けた」と食い違うため、月曜の朝の様子だけを書く文に直した。

### `server-move` Best practices for AWS Transform MGN

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 切り替えの少なくとも 2 週間前にテストする。全台を前もってテストする。切り替えたインスタンスが期待どおりに動くまで、元のサーバーを切り離さない | Best practices for AWS Transform MGN https://docs.aws.amazon.com/mgn/latest/ug/best_practices_mgn.html | 「at least two weeks before」「Perform a test for every server in advance」「Do not archive or disconnect the source server ... until your launched cutover instance in AWS is working as expected」 |
| MGN は元のサーバーをブロック単位で継続的にレプリケーションし、EC2 で起動できるように変換する。切り替えの停止時間は短い | What Is AWS Transform MGN? https://docs.aws.amazon.com/mgn/latest/ug/what-is-mgn.html | continuous block-level replication、minimal downtime、変換サーバーの説明 |
| 旧称は AWS Application Migration Service | AWS Application Migration Service is now AWS Transform MGN https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/ | 名前の変更を知らせるページ |
| テスト中も元のサーバーの複製は続き、テスト用インスタンスは別に起動する | Launching test instances https://docs.aws.amazon.com/mgn/latest/ug/launching-test-servers.html | テストの後もレプリケーションは続く。変更はテスト用インスタンスではなくステージング側へ送られる |
| VM Import/Export は、VM を止めて書き出したイメージを取り込む | Configurations to export VMs from your virtualization environment https://docs.aws.amazon.com/vm-import/latest/userguide/prepare-vm-image.html / What is VM Import/Export? https://docs.aws.amazon.com/vm-import/latest/userguide/what-is-vmimport.html | 「Shut down your VM before exporting it」。VM のイメージを EC2 に取り込む機能 |
| 変更せずに移すのがリホスト。大規模な移行では、まず移し、作り直しや見直しは後にする | About the migration strategies https://docs.aws.amazon.com/prescriptive-guidance/latest/large-migration-guide/migration-strategies.html | rehost の定義と、移行の後にモダナイズするという推奨 |

ブログと今のドキュメントの違い

- なし（ブログは使っていない）。サービス名は 2026 年 6 月に AWS Transform MGN に変わったので、今の名前を使い、旧称を選択肢の説明に添えた。エージェントレスのレプリケーションは終了予定のため、エージェント方式だけを扱った。

確かめきれなかった点

- MGN のベストプラクティスには「2 週間前」と「1 週間前」の両方の記述がある。「少なくとも 2 週間前」を採った（Launching test instances のページも 2 週間前）。
- 「取り込みが終わるまで元を動かすと、その間の変更はイメージに入らない」は、止めた時点のイメージであることから言える内容。ページに直接の文はない。
- OS とアプリの入れ直しが期限に間に合わないことは、問題文の前提（40 台、記録なし、3 か月）による。
- MGN の ja_jp のページは、本文もタイトルも英語のまま。リンクの題名も英語にした。

再確認: 独立レビューが MGN のベストプラクティス、概要、テスト起動、VM の書き出し、移行戦略の各ページを読み直した。VM Import/Export を公平に比べられるよう、問題文を「仮想サーバー」にした。「業務を再開する前の確認」を出来事の文から「確認が済むまで残す」の説明へ移し、両方で受け付ける案の説明との食い違いをなくした。

### `member-system` ストラングラーフィグパターン（AWS 規範ガイダンス）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 一括移行は変革のリスクと事業の中断を招く。プロキシを前に置き、URL に応じて旧システムか新しいサービスへ送り、機能を 1 つずつ移す。全機能を移したら旧システムを廃止できる | Strangler fig pattern https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/strangler-fig.html | big bang migration のリスク、proxy layer が API URL をもとに振り分けること、API Gateway をプロキシに使う例、廃止の手順が書かれている |
| オンプレミスの旧システムの前に API Gateway を置く構成 | Seamlessly migrate on-premises legacy workloads using a strangler pattern https://aws.amazon.com/blogs/architecture/seamlessly-migrate-on-premises-legacy-workloads-using-a-strangler-pattern/ | API Gateway をファサードにし、オンプレミスと VPC のサービスを同じ入口の後ろに置く。利用者のインターフェイスは変わらない |
| API Gateway は、パスとメソッドに最もよく一致するルートを選び、統合先へ送る | Create routes for HTTP APIs in API Gateway https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-routes.html | ルートは HTTP メソッドとリソースパスからなり、バックエンドへ振り分ける。most-specific match の順で選ぶ |
| 加重ルーティングは、ドメイン名（サブドメイン名）ごとに割合を決める。重みを 0 にすると送らなくなる | Weighted routing https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-weighted.html | 1 つのドメイン名かサブドメイン名に複数のリソースを結び付け、割合を選ぶ。パスを条件にする記述はない |
| DNS を変えても、リゾルバーのキャッシュの TTL が切れるまで古い答えが使われる | I changed DNS settings, but they haven't taken effect https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/troubleshooting-new-dns-settings-not-in-effect.html | TTL の時間が過ぎるまで、リゾルバーは古い値を返し続ける |
| 2 つのシステムへの書き込みは、片方だけ失敗するとデータが食い違う（二重書き込みの問題）。CDC は代わりの方法になる | Transactional outbox pattern https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html | dual write operation の定義と、一方の失敗で inconsistent data になること。代わりに change data capture を挙げている |
| DMS の CDC は、移行元のトランザクションログを読んで変更を反映し続ける。遅れがある | Creating tasks for ongoing replication using AWS DMS https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Task.CDC.html | エンジンの API でトランザクションログから変更を読む。リアルタイムではなく、遅れに SLA はなく、数分以上になることもある |
| 旧システムのプログラムを直さずに変更を取り出せる。結果整合性を前提にする | Modernize legacy databases using event sourcing and CQRS with AWS DMS https://aws.amazon.com/blogs/database/modernize-legacy-databases-using-event-sourcing-and-cqrs-with-aws-dms/ | DMS なら移行元のシステムを変更せずに済む。非同期なので結果整合性を許容する必要がある |
| 一時的につながらなくても、DMS はタスクの再開を試みる | Error handling task settings https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Tasks.CustomizingTasks.TaskSettings.ErrorHandling.html | 環境エラーのとき、RecoverableErrorCount と間隔の設定に従ってタスクを再開する。既定では、実行中の接続断は 9 回まで再試行する |
| CSV のインポートでは、既定でパスワードは入らず RESET_REQUIRED になる。対応する形式（bcrypt など）のハッシュがあれば引き継げる | Importing users into user pools from a CSV file https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-using-import-tool.html | 既定の動作と、BCRYPT / SCRYPT / ARGON2ID / PBKDF2_SHA256 のハッシュを取り込めること、その場合は CONFIRMED になること |
| ユーザープールにいない利用者がサインインするとトリガーが呼ばれ、関数が確かめた後にユーザーが作られる。CONFIRMED を返すと、いまのパスワードを使い続けられる | Migrate user Lambda trigger https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-migrate-user.html / Importing users with a user migration Lambda trigger https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-import-using-lambda.html | 呼ばれる条件、関数の成功後にユーザーが作られること、finalUserStatus の意味 |
| 移行期間にログインしなかった会員は残るので、CSV で取り込む | Approaches for migrating users to Amazon Cognito user pools https://aws.amazon.com/blogs/security/approaches-for-migrating-users-to-amazon-cognito-user-pools/ | よく使う利用者はログイン時に移し、残りは一括で取り込む組み合わせを勧めている |

ブログと今のドキュメントの違い

- Cognito の移行のブログは「CSV ではパスワードを移せず、全員が再設定する」と書いているが、今のドキュメントでは、対応する形式のパスワードハッシュを取り込める。そこで「独自形式のハッシュで保存されている」という前提を問題文に入れ、CSV で再設定になる理由をドキュメントに合わせた。
- CSV で取り込んだ後にメールや SMS のワンタイムパスワードでサインインする方法もある（再設定は不要）。要件を「いまのパスワードのままログインできる」とし、対象外にした。
- ストラングラーフィグのページにある AWS Migration Hub Refactor Spaces は、新規の受け付けを終えているため使っていない。

確かめきれなかった点

- 「DMS が再開した後に、ログに残った変更を反映する」は、CDC の仕組み（ログから読む）と再開の設定を合わせた説明。ログの保持期間が足りない場合や、再試行の上限に達した場合は人手が必要になる（本文では「再開を試み」と書いた）。
- 「接続先がアプリの中にあると、戻すにもアプリの配布が必要」は、選択肢の前提から言えることで、ページの根拠はない。

再確認: 独立レビューが CSV インポート、ユーザー移行トリガー、DMS のエラー処理、ストラングラーフィグの各ページを読み直した。トリガーの finalUserStatus は既定で RESET_REQUIRED なので、いまのパスワードを使い続けられるのは関数が CONFIRMED を返すとき、という条件を説明に加えた。

### `cart-peak` ZOZOTOWN のショッピングカート移行プロジェクトを支えた Amazon DynamoDB（How Amazon DynamoDB supported ZOZOTOWN's shopping cart migration project）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例の説明（source.note）と、ストリーム＋ワーカー、人気商品のストリーム、条件付き書き込みの構成。人気商品の判定に DynamoDB を使う。Web サーバーは受付の後で結果を問い合わせる。時間切れの要求は後から実行しない | [ブログ（日本語）](https://aws.amazon.com/jp/blogs/news/how-amazon-dynamodb-supported-zozotowns-shopping-cart-migration-project/)、[英語](https://aws.amazon.com/blogs/database/how-amazon-dynamodb-supported-zozotowns-shopping-cart-migration-project/) | セールで特定の在庫データにアクセスが集中し、オンプレミスの DB が高負荷になっていた。DB の処理の前に Kinesis Data Streams を置き、人気商品とそれ以外でストリームを分けた。状態は DynamoDB で管理し、条件付き書き込みで処理済みなら後続を飛ばす。時間切れの印を付け、後から処理しない条件も入れている。Web サーバーはポーリングで結果を得る |
| 同じレコードが 2 回以上届くことがある（送信側の再送、受信側の引き継ぎ）。受け取る側をべき等にする | [Handle duplicate records](https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html) | 送信側がタイムアウトして再送すると同じ内容のレコードが 2 つできる。受信側はワーカーの終了、増減、シャードの分割や結合、デプロイで、最後のチェックポイントから読み直す |
| 同じパーティションキーのレコードは必ず同じシャードに入る | [Terminology and concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html)、[Split a shard](https://docs.aws.amazon.com/streams/latest/dev/kinesis-using-sdk-java-resharding-split.html) | パーティションキーでシャードが決まる。同じキーは同じハッシュ値になり、シャードはハッシュ値の範囲を受け持つ。分割は範囲を 2 つに分けるだけ |
| 条件付き書き込みは最新の項目に対して条件を確かめ、合わなければ失敗する。条件の確認と更新は 1 つの操作 | [Working with items and attributes in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html) | 条件は最新の版に対して評価される。同時に更新する 2 人の例では、後の人の更新が失敗する |
| レコードは保持期間の間ストリームに残る | [Change the data retention period](https://docs.aws.amazon.com/streams/latest/dev/kinesis-extended-retention.html) | 既定で 24 時間、最長 365 日保存する |
| 後段の処理能力が足りないときは、間で受け止めて流量を抑える。混む要求と混まない要求を同じ列に入れない。時間切れの要求は実行しない | [REL05-BP04 Fail fast and limit queues](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_fail_fast.html) | 要求が多すぎて失敗するサービスでは、キューで要求を受け止める。多くの種類の要求を 1 つのキューに混ぜるのはアンチパターン。古くなった要求は捨てる |

**ブログと今のドキュメントの違い**

- なし。記事は 2022 年のもので、使っている仕組みは今のドキュメントと一致します。

**確かめきれなかった点**

- 記事のパーティションキーは、状態管理テーブルのパーティションキーと同じ値で、商品 ID ではない。商品 ID をキーにする設定は当サイトの追加（source.note に書いた）。

- 記事は、シャードを増やす案、Web サーバーを増やす案、先に状態を読む案を比べていません。この 3 つの選択肢は当サイトの追加です（source.note に書きました）。
- シャードを増やしたとき「そのシャードに入ったほかの商品が待たされる」は、同じキーが同じシャードに集まるという記述からの帰結です。
- キューで受ける案（Amazon SQS）も成り立つため、誤りの選択肢には入れていません。

再確認: 独立レビューが日本語の記事、重複レコードのページ、REL05-BP04 を読み直した。source.note に商品 ID の設定が当サイトの追加であることを書き、「届いた要求をそのまま実行する」の説明を、ストリームを選ばなかったときも正しい文に直した。

### `static-stability` REL11-BP05 静的安定性を使用してバイモーダル動作を防止する

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとにした考え方：1 つの AZ を失っても負荷を処理できる台数を、障害の前に各 AZ に用意する。障害中に別の AZ で起動して回復しようとするのは避ける | [REL11-BP05](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html)、[日本語版](https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html) | 1 つの AZ が取り除かれても処理できる台数を各 AZ に用意する、とある。アンチパターンは「障害の範囲に関係なくリソースを用意できると考える」「障害中に動的にリソースを得ようとする」。障害時の起動に頼る構成は安いが、AZ 障害のような大規模な障害では効果が下がる。障害の影響を受けていない AZ に十分なリソースがあることにも依存する |
| 一定の間隔で設定を取得し、失敗したら前回の値を使い、アラームを出す | 同上 | 一定の間隔でいつも設定を更新し、呼び出しが失敗したら前にキャッシュした値を使ってアラームを出す、とある |
| 3 つの AZ なら余分は 5 割。AZ が増えると余分は減る（2 つの AZ なら 2 倍になるのは計算による） | [Static stability using Availability Zones](https://builder.aws.com/content/3K9SiqiJ369TGkkGzqPM95BuYWI/static-stability-using-availability-zones)、[日本語版](https://aws.amazon.com/jp/builders-library/static-stability-using-availability-zones/)、[REL11-BP05](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html) | 3 つの AZ を使うと 50% の余分を持つ。AZ を増やすと、静的安定性のために追加で必要なコンピューティングが減る |
| 復旧の手順が EC2 のコントロールプレーンに依存する | [Static stability（AWS Fault Isolation Boundaries）](https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/static-stability.html)、[REL11-BP04](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel11-bp04.html) | Auto Scaling に置き換えを任せると、新しいインスタンスを起動する EC2 のコントロールプレーンへの依存ができる。残りの AZ に先に用意しておけば、その依存を復旧の経路から外せる |
| 新しいインスタンスを起動できないことがある | [Troubleshoot Amazon EC2 instance launch issues](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/troubleshooting-launch.html) | 要求を満たすオンデマンドの空き容量がないと InsufficientInstanceCapacity エラーになる |
| Auto Scaling が正常な AZ で代わりを起動する | [Auto Scaling benefits for application architecture](https://docs.aws.amazon.com/autoscaling/ec2/userguide/auto-scaling-benefits.html) | 1 つの AZ が使えなくなると、別の AZ でインスタンスを起動して補うことができる |
| ALB はヘルスチェックに合格したターゲットだけへ送る。失敗が続くと外す | [Health checks for Application Load Balancer target groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html) | 各ノードは、有効な AZ の正常なターゲットだけへ送る。連続した失敗がしきい値に達すると外す |
| DNS レコードの変更はコントロールプレーンの操作で、復旧の手順に入れないことが推奨されている | [REL11-BP04](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_avoid_control_plane.html) | 「トラフィックの切り替えに DNS レコードの変更を使う」ことがアンチパターンに挙がっている。Route 53 の管理 API はコントロールプレーン |
| レコードを変えても TTL が過ぎるまで古い答えが返る | [I changed DNS settings, but they haven't taken effect](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/troubleshooting-new-dns-settings-not-in-effect.html) | TTL の時間が過ぎるまで、DNS リゾルバーは古い値を返し続ける |
| 設定をメモリに持ち、裏で定期的に取得する仕組み（learnMore） | [What is AWS AppConfig Agent?](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-agent.html)、[EC2 での使い方](https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-integration-ec2.html) | メモリ内のキャッシュから返し、決めた間隔で非同期に取得する。裏での取得に失敗したときは、エラーを記録して少し後にやり直す |

ブログと今のドキュメントの違い

- なし。Builders' Library の英語版は aws.amazon.com/builders-library から builder.aws.com へ転送される。検証で使える URL は aws.amazon.com だけなので、`source` は両方の考え方が書かれた REL11-BP05 にし、Builders' Library は note で名前を挙げた。

確かめきれなかった点

- REL11-BP04 には URL が 2 つあり、`rel11-bp04.html` の日本語版は題名が英語のままだった。learnMore は日本語に訳されている `rel_withstand_component_failures_avoid_control_plane.html` を使った。
- 「決済のたびに設定ストアを呼ぶと、ストアの停止で決済も止まる」「起動時だけ読むと再起動まで変わらない」は、選択肢の定義からの帰結で、そのまま書いたページはない。

再確認: REL11-BP05、REL11-BP04、Builders' Library（日本語版）、Auto Scaling benefits を読み直した。切り替わるまでの短い失敗があるため、要件を「すぐに普段どおりの決済に戻る」に直した。ALB のヘルスチェックで避けられる条件（サーバーが完全に止まった）を明記した。Fault Isolation Boundaries、EC2 の起動エラー、TTL、AppConfig のページは開き直していない。

### `slow-dependency` サーキットブレーカーパターン

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとにした考え方：失敗やタイムアウトがしきい値を超えたら呼び出しを止めてすぐ応答し、ときどき試して、成功したら戻す | [Circuit breaker pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html)、[日本語版](https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html) | 閉じている間は通常どおり呼び、失敗を数える。しきい値を超えると呼ばずにすぐ失敗を返す。定期的に成功するかを試し、成功したら閉じる。相手の遅さで呼び出し側がタイムアウトする場面に向く |
| 代わりの応答を返し、注文をためてあとで処理する | [REL05-BP01](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp01.html)、[同（日本語訳のある URL）](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_graceful_degradation.html) | ハードな依存をソフトな依存に変え、依存先が不調でも中心の機能を続ける。代わりのデータや簡略な応答を返す、書き込みをキューにためて受け付けを続ける、という手順がある |
| 応答を待つ間はスレッドや接続がふさがり、長いタイムアウトほど長くふさがる。台数を増やしても、遅い相手への待ちは減らない | [Timeouts, retries, and backoff with jitter](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter)、Circuit breaker pattern | 遅い要求はリソースを長く占有し、サーバーのスレッド、接続、メモリが尽きることがある。タイムアウトが長すぎると効果が薄れる。同期呼び出しでは、応答を待ち続けてリソースを消費し、失敗やタイムアウトが連鎖する。台数の部分はここからの帰結 |
| 再試行は、間隔を延ばし（エクスポネンシャルバックオフ）、ばらつかせ（ジッター）、回数に上限を設ける。過負荷のときの再試行は負荷を増やす | [REL05-BP03](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html)、[同（日本語訳のある URL）](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_limit_retries.html) | 3 つを組み合わせる。ジッターは、多くのクライアントが同時に再試行するのを防ぐ。飽和した相手への再試行は、苦しんでいるリソースに負荷を足す |
| 複数の層で再試行すると掛け算で増え、リトライストームになる。1 つの層だけで行う | 同上、Timeouts, retries, and backoff with jitter | 試行は足し算ではなく掛け算で増え、1 つの要求が数十回の呼び出しになりうる。再試行はちょうど 1 つの層に置く。Builders' Library の例は 5 層で 3 回ずつなら 243 倍 |
| タイムアウトは「実行されなかった」証拠ではない。べき等でない操作の再試行は支払いを二重にする | Timeouts, retries, and backoff with jitter、REL05-BP03 | タイムアウトは副作用が起きなかったことを示さない。べき等でない操作の再試行は、支払い、レコード、メッセージを重複させうる |
| 繰り返す要求には同じべき等性トークンを使う。サービスは最初と同じ応答を返す | [REL04-BP04 Make mutating operations idempotent](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html)、[日本語版](https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html) | 要求を繰り返すときは同じトークンを使う。応答を受け取れなかったクライアントは、同じトークンで安全に送り直せる。送信ごとに新しいキーを作る方法が失敗するのは、この定義の帰結 |
| 時刻で見分ける方法は不正確 | 同上 | べき等性のキーに時刻を使うことはアンチパターン。時計のずれや、同じ時刻を使う複数のクライアントで不正確になる。「金額と時刻」は当サイトの選択肢 |

ブログと今のドキュメントの違い

- サーキットブレーカーの「呼び出しを止める状態」を、規範ガイダンスは OPEN、REL05-BP01 の旧 URL のページは closed と書いている。混乱を避けるため、本文では状態の名前を使っていない。

確かめきれなかった点

- REL05-BP01 と BP03 は URL が 2 つずつあり、`rel05-bp01.html` と `rel05-bp03.html` の日本語版は題名が英語のまま。learnMore は日本語に訳されている URL を使った。REL05-BP01 の題名は長いので、リンクでは前半（グレースフルデグラデーションを実装する / Implement graceful degradation）に縮めた。
- 決済サービスがべき等性のキーに対応していることは、選択肢の説明に書いた設定で、どの決済サービスにも当てはまるわけではない。

再確認: Circuit breaker pattern、REL05-BP01、REL05-BP03、REL04-BP04、Builders' Library を読み直し、記述と合うことを確かめた。「ライブラリー」を「ライブラリ」にそろえた。「掛け算で増える」と 243 倍の例は Builders' Library の記述で、REL05-BP03 の learnMore の URL のページにはこの言葉がない（再試行が重なって増える、とだけある）。

### `az-brownout` Using cross-zone load balancing with zonal shift

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| AZ ごとの指標（エラー率、応答時間）を測り、影響があること、ほかの AZ から外れていることなどを、複合アラームで組み合わせて AZ の不調を見つける。ゾーンシフトは、その AZ のロードバランサーの IP アドレスを DNS から外す | Using cross-zone load balancing with zonal shift https://aws.amazon.com/blogs/networking-and-content-delivery/using-cross-zone-load-balancing-with-zonal-shift/ | AZ ごとの指標が前提になること、3 つの信号と複合アラーム、ゾーンシフトの動作 |
| ヘルスチェックに合格したまま利用者に影響が出る障害をグレー障害と呼ぶ。対処にゾーンシフトを使える | Detecting gray failures with outlier detection in Amazon CloudWatch Contributor Insights https://aws.amazon.com/blogs/mt/detecting-gray-failures-with-outlier-detection-in-amazon-cloudwatch-contributor-insights/ | グレー障害の定義、ロードバランサーと EC2 のチェックからは正常に見える例、AZ を避けるゾーンシフト |
| ALB のゾーンシフトは、クロスゾーン負荷分散が有効でも無効でも使える。事前に有効にする | Application Load Balancers（ARC）https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.resource-types.app-load-balancers.html | 両方の構成に対応。有効にする手順 |
| 内部の NLB でもゾーンシフトを使える。クロスゾーンが有効でも、対象の AZ のターゲットへの新しい接続を止める | Network Load Balancers（ARC）https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.resource-types.network-load-balancers.html | インターネット向けと内部の両方に対応。クロスゾーンが有効なときの動作 |
| ゾーンシフトは期限を決めて始め、いつでも取り消せる。残りの AZ に前もって容量を用意する | Zonal shift in ARC https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.html（引用は ja_jp のページで確認） | 有効期限、キャンセル、プリスケールの記述 |
| NLB は、DNS のアフィニティ（availability_zone_affinity）で同じ AZ のアドレスを使わせることができ、クロスゾーン負荷分散は既定で無効 | Network Load Balancers https://docs.aws.amazon.com/elasticloadbalancing/latest/network/network-load-balancers.html（引用は ja_jp のページで確認） | dns_record.client_routing_policy の 3 つの値と、クロスゾーンの既定値 |
| 呼び出しを AZ の中にとどめる設計を、アベイラビリティーゾーンの独立性と呼ぶ。2 つのサービスを通るとき、不調な AZ を避けられる確率は、同じ AZ の中で呼ぶと 2/3、全 AZ に分散すると 4/9 | アベイラビリティーゾーンを使用した静的安定性 https://aws.amazon.com/jp/builders-library/static-stability-using-availability-zones/ （英語版は https://builder.aws.com/content/3K9SiqiJ369TGkkGzqPM95BuYWI/static-stability-using-availability-zones へ転送される） | Availability Zone independence という呼び方、同じ AZ のエンドポイントを呼ぶ構成、2/3 と 4/9 の確率（「AZ-b で受けた要求の約 3 回に 1 回が AZ-a を呼ぶ」は、3 つの AZ に均等に分ける設定からの計算）、前もって容量を持つこと |
| 障害の最中に新しいインスタンスを起動することに頼らず、1 つの AZ を失っても足りる台数を前もって置く（静的安定性） | REL11-BP05 Use static stability to prevent bimodal behavior https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html | 左の内容がそのまま書かれている |
| Auto Scaling は AZ の間で台数をそろえようとし、最も台数の少ない AZ に新しいインスタンスを起動する | Auto Scaling benefits for application architecture https://docs.aws.amazon.com/autoscaling/ec2/userguide/auto-scaling-benefits.html | 左の内容がそのまま書かれている |
| 再試行は、不調なサーバーの負荷を増やすことがある | REL05-BP03 Control and limit retry calls https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html | 飽和したシステムへの再試行が、その負荷をさらに増やすこと |

ブログと今のドキュメントの違い

- 今のドキュメントでは、クロスゾーン負荷分散が有効でも無効でもゾーンシフトを使える。「無効にしないと使えない」とは書いていない。
- もとにしたブログは、クロスゾーン負荷分散を有効にしたままゾーンシフトを使う利点（台数の偏りに強い）も説明している。ここでは「AZ-b と AZ-c で受けたリクエストを巻き込まない」という要件があるため、サービス間の呼び出しは同じ AZ の中を正解にした。全 AZ に分散した設計でも、NLB のゾーンシフトで避けられることを結果の文に入れた。

確かめきれなかった点

- 呼び出しが AZ をまたぐと、AZ ごとの指標の差が小さくなるという説明は、全 AZ のリクエストが AZ-a を呼ぶことから言える内容。ブログの記述は、AZ ごとの監視用リクエストについてのもの。
- 再試行で応答が遅くなることは、タイムアウトを待ってから送り直す動作から言える内容。ページには応答時間の記述がない。
- 別リージョンへの切り替えで直前の注文を失うことは、問題文の前提（非同期の複製）による。

再確認: もとのブログ、ARC の 3 ページ（ALB、NLB、Zonal shift in ARC）、NLB のページ、Builders' Library（日本語版）、REL11-BP05、Auto Scaling benefits を読み直した。ゾーンシフトは DNS から外す仕組みで、既存の接続は閉じるまで残るため、「新しいリクエスト」を「新しい接続」に直した。ヘルスチェックの説明に、サーバーが止まれば外せるという条件を足し、ヘルスチェックが正解の static-stability と食い違わないようにした。2/3 の確率の説明（同じ AZ で呼ぶ場合の値）を訂正した。

### `cells` What is a cell-based architecture?

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとにした考え方：状態を共有しない独立した組（セル）が、それぞれ一部の要求を担当する。セルが 10 あれば、1 つの障害の影響は約 1 割 | [What is a cell-based architecture?](https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/what-is-a-cell-based-architecture.html) | 各セルは独立し、ほかのセルと状態を共有せず、要求の一部を担当する。10 のセルで 100 の要求を処理していれば、1 つのセルの障害で 90% の要求は影響を受けない。セルは「独立して動くのに必要なものをすべて持つ、完結したワークロード」 |
| 共有 DB があると影響を区切れない（AZ を増やす、機能ごとに分ける） | 同上、[REL10-BP03](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_fault_isolation_use_bulkhead.html)、[日本語版](https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_fault_isolation_use_bulkhead.html) | セルの間で状態やコンポーネントを共有しない（ルーターの層を除く）。共有はアンチパターン。「全社が同じ DB を使うと A 社の負荷が全社に及ぶ」はその帰結 |
| 振り分けの層はできるだけ薄くし、複雑な業務処理を置かない。全セルに共通の層で、同じようには分割できない | 同上の 2 ページ | 要求を正しいセルへ送ることだけを担う「できるだけ薄い層」。ルーターの層はセル間で共有されるため、複数のセルに影響しないよう、できるだけ単純にし、複雑なビジネスロジックを避ける。業務処理を足すことはアンチパターン |
| セルどうしが呼び出し合うと、障害が伝わる | REL10-BP03 | セル間のやり取りは依存関係を作り、障害分離の効果を弱めるので、避けるか最小限にする |
| 全セルへ同時に出さず、順番に出す。異常があれば切り戻し、影響を受ける顧客を減らす | [Cell deployment](https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-deployment.html)、REL10-BP03 | 1 つまたは複数のセルずつ出し、異常の兆しがあれば切り戻すことで、影響を受ける顧客の数を減らせる。全セルに同時に適用することはアンチパターン。分離の効果は、利用者の処理だけでなく、新機能や修正のデプロイにも働く |
| 分け方を細かくすると影響は小さくなるが、規模の効果が減り、管理する数が増える（顧客ごとの専用環境） | [Cell sizing](https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-sizing.html) | 小さいセルは障害の影響が小さい。大きいセルは規模の経済が働き、運用しやすい。小さくするほど、管理するワークロードの複製が増える |

ブログと今のドキュメントの違い

- なし（もとはガイダンスと Well-Architected フレームワーク）。

確かめきれなかった点

- このガイダンスの ja_jp の URL は、開いた 3 ページとも英語の題名で表示された。題名は英語のままにし、（英語）と付けた。
- 「全サーバー群の 1 割から入れ替えると、切り戻せても、どの顧客にも一部の失敗が出る」をそのまま書いたページはない。セル単位で出すという推奨と、選択肢の定義からの帰結。要件に「一部の顧客に届いた時点で止める」と書いて、この方法を外している。
- 「顧客ごとの専用環境」がコストで不利なことは Cell sizing の規模の経済からの帰結。指数 5 は当サイトの目安。

再確認: What is a cell-based architecture?、REL10-BP03、Cell deployment、Cell sizing を読み直した。1 割ずつの入れ替えだけ切り戻しが描かれず不公平だったので、切り戻したうえで「影響を受ける顧客の範囲は絞れない」と説明するように直した。切り戻しの表示はアプリだけに付けた（DB は切り戻さない）。

### `core-banking-region` ソニー銀行が勘定系システム全体をAWSに移行

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとの事例：東京をメイン、大阪に同等の災害対策環境。Aurora Global Database で常時複製 | [Amazon Web Services ブログ](https://aws.amazon.com/jp/blogs/news/casestudy-sonybank-core-banking-migration/) | 東京をメインサイトとし、同等の環境を大阪に災害対策サイトとして置く。平常時は Aurora Global Database で東京から大阪へ常時複製。東京全体の被災時はシステム全体を大阪へ切り替え、DB の切り替えから接続先の変更までを短時間で行う仕組み |
| 最初に受付を閉塞し、接続先を変え、DB を切り替え、最後に大阪で閉塞を解除する。フラグは両リージョンで共有 | [金融リファレンスアーキテクチャ日本版 v1.3 アップデート](https://aws.amazon.com/jp/blogs/news/bleafsi-update-v1-3-0/) | 元帳の不整合を避けるため、Step 1 で東京のアプリを閉塞して更新を止める。フラグは DynamoDB Global Tables に置く。Step 2 で DNS により大阪へ向け、Step 3 で DB を切り替え、Step 4 で大阪の閉塞を解除する。全体は約 5 分で、Step Functions で自動化 |
| 手順は大阪リージョンで動かす。開始は人が判断する | [builders.flash](https://aws.amazon.com/jp/builders-flash/202410/button-to-switch-region/) | 障害の影響を受けていない大阪リージョンでステートマシンを実行する。ボタンを押すと Step Functions が動く |
| 復旧の手順を、障害が起きる側のリージョンに依存させない | [Reliability of Region switch as a recovery platform](https://docs.aws.amazon.com/r53recovery/latest/dg/data-and-control-planes-rs.html)、[REL13-BP05](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_planning_for_recovery_auto_recovery.html) | Region switch の計画は、有効にする側（待機側）のリージョンから実行し、問題が起きているリージョンに依存しないようにする。障害で使えない仕組みに復旧を頼ることはアンチパターン |
| 手作業は時間がかかり、間違いが起こりやすい。自動化して訓練する | [REL13-BP05 Automate recovery](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_planning_for_recovery_auto_recovery.html) | コンソールでの手作業に頼る復旧はアンチパターン。自動化の利点は、より厳しい RTO と RPO を満たせること、人為ミスによる失敗が減ること。自動化はテストする。「数十の作業がある」「10 分に収まらない」は創作 |
| フェイルオーバーの前にアプリケーションをオフラインにする | [Using switchover or failover in Amazon Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html) | プライマリへの書き込みを防ぐため、アプリケーションをオフラインにする、とある |
| 東京が書き込みを受け付けたまま昇格させるとスプリットブレインが起こりうる。Aurora による古いプライマリの書き込み停止はベストエフォート | 同上 | マネージドフェイルオーバーは書き込みを止めようとする（write fencing）が、ベストエフォートなので、古いプライマリが一時的に書き込みを受け付け、スプリットブレインになる可能性がある |
| 接続先を変えても TTL が過ぎるまで古い応答が使われる | [I changed DNS settings, but they haven't taken effect](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/troubleshooting-new-dns-settings-not-in-effect.html) | TTL が過ぎるまで DNS リゾルバーは古い値を返す |
| スイッチオーバーは両方が正常なときの計画的な切り替えで、同期してから入れ替える（RPO 0）。計画外の障害はフェイルオーバー | Aurora の同じページ | 計画的な作業向けで、すべてのクラスターと関連サービスが正常であることが前提。ほかの変更の前に同期するので RPO は 0。フェイルオーバーは計画外の停止からの復旧用で、RPO は通常、秒単位の 0 でない値 |
| 複製は非同期で、直前の取引が届いていないことがある。Aurora は古いストレージのスナップショットを取ろうとし、そこから足りないデータを取り出せる | 同上 | 昇格の前にすべてのトランザクションが複製されているとは限らない。障害時点の古いストレージボリュームのスナップショットを試み、それを復元して不足データを回復できる |

ブログと今のドキュメントの違い

- 矛盾はない。リージョンの切り替えをまとめて動かす機能として、今は Application Recovery Controller の Region switch がある。シナリオは記事のとおり Step Functions にし、learnMore で Region switch を案内した（日本語版の題名は「復旧プラットフォームとしてのリージョンスイッチの信頼性」）。

確かめきれなかった点

- 事例の記事には、閉塞の順番、手順を動かす場所、差分の補正は書かれていない。順番と場所は上の 2 つの記事、差分の補正は Aurora のドキュメントによる。`source.note` にもそう書いた。
- 「ほかの記録（他行とのやり取りなど）と比べる」は業務上の一般的な方法で、AWS のページには書かれていない。

再確認: もとの事例、BLEA for FSI v1.3、builders.flash、Aurora のページを読み直した。手作業が 10 分に収まらない理由が問題文になかったので、「数十の作業がある」と問題文に足した。DNS の選択肢に「前もって作っておいた Route 53 のフェイルオーバー」と書き、DNS レコードの変更を復旧の手順に入れないとする dr-region、static-stability とそろえた。振込の出来事の日本語を直した。Region switch、REL13-BP05、TTL のページは開き直していない。

### `vendor-access` 混乱する代理問題

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 監視会社の別の顧客が ARN を登録すると、監視会社があなたのロールを使ってしまう。ロールの ARN は秘密ではない | 混乱する代理問題 https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/confused-deputy.html / The confused deputy problem https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html | 監視会社 Example Corp の例。別の顧客が ARN を知るか推測する。ARN は「秘密ではない」 |
| 外部 ID は顧客ごとに一意で、信頼ポリシーの条件に書く。ARN を知られても、送られる外部 ID が違うので防げる | 同上 | 監視会社の顧客の間で一意でなければならない。別の顧客は、監視会社が送る外部 ID を変えられない |
| IAM ユーザーや長期の認証情報を渡さず、ロールと一時的な認証情報を使う。信頼ポリシーで相手のアカウントを指定する。外部 ID は秘密ではない | Access to AWS accounts owned by third parties https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html（日本語版の題名も確認） | 「IAM ユーザーと長期の認証情報を渡さない」。プリンシパルに第三者のアカウント ID を指定。AWS は外部 ID を秘密として扱わない |
| 長期のアクセスキーは相手のシステムに広がり、どこにあるか見えない。同じ外部 ID の使い回しはアンチパターン。権限は最小権限にする | SEC03-BP05 Share resources securely with a third party https://docs.aws.amazon.com/wellarchitected/latest/framework/sec03-bp05.html | ロールと一時的な認証情報が望ましい姿。複数の顧客で同じ外部 ID を使うのはアンチパターン。/ja_jp/ の URL でも本文は英語なので、learnMore には入れていない |
| 仕事に必要な操作だけを許可する（最小権限） | Security best practices in IAM https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html（日本語版の題名も確認） | タスクに必要な権限だけを付与する。長期ではなく一時的な認証情報を使う |
| 許可していない操作は既定で拒否される | The difference between explicit and implicit denies https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_AccessPolicyLanguage_Interplay.html | IAM プリンシパルは既定でアクセスを拒否され、明示的な許可が要る |

ブログと今のドキュメントの違い

- なし（ブログは使っていません）。

確かめきれなかった点

- 外部 ID を誰が決めるかは、ページによって書き方が違います（IAM ユーザーガイドは第三者、Well-Architected は「どちらが作るかを決める」）。教材では問わず、「あなたの契約だけに割り当てられた」と書きました。
- 「すべてのサービスの読み取り」は特定の AWS マネージドポリシーの名前を出さず、「保存されているデータも含む」と選択肢の中で決めています。
- 漏れたパスワードやアクセスキーで入れることは、長期の認証情報の性質からの推論です（送信元 IP などの条件を付けない場合）。

再確認: confused-deputy と SEC03-BP05 を読み直し、外部 ID（顧客ごとに一意、秘密ではない）、ARN、長期の認証情報の説明は一致しました。概要文の「自社」があいまいだった点と、ロールを作らない設計でも「あなたのロールの ARN」と出る出来事の題名、外部 ID を使わない設計でも「外部 ID を保存」と言い切る説明を直しました。

### `workforce-access` AWS IAM Identity Center（AWS Prescriptive Guidance）

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 既存の IdP を IAM Identity Center に接続するのが推奨。ID は 1 か所で管理する。緊急用のアクセスも用意する | AWS IAM Identity Center https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture-identity-management/workforce-iam-identity-center.html | 外部 IdP の利用を推奨。複数のソースを維持せず 1 か所で管理するのがベストプラクティス。標準のディレクトリも既定の ID ソースとして使える。/ja_jp/ の URL でも本文は英語なので、出典は英語版にした |
| SCIM でユーザーとグループを IdP から同期する | Provision users and groups from an external identity provider using SCIM https://docs.aws.amazon.com/singlesignon/latest/userguide/provision-automatically.html（日本語版の題名も確認） | SCIM v2.0 で自動プロビジョニング。反映の間隔は IdP が決める。グループの同期に対応しない IdP もある |
| 中央の IdP なら、退職者を無効にすると連携先の AWS へのアクセスも止まる | SEC02-BP04 Rely on a centralized identity provider https://docs.aws.amazon.com/wellarchitected/latest/framework/sec_identities_identity_provider.html | 退職時に IdP で自動的に無効になり、連携システムへのアクセスが取り消される。複数のシステムで手作業の削除や更新を行うのはアンチパターン。通常の操作に IAM ユーザーは要らなくなる |
| IdP で無効にすると新しいサインインができない | Revoke user access https://docs.aws.amazon.com/singlesignon/latest/userguide/revoke-user-permissions.html | ID ソース側で無効にすると、新しいアクセスポータルのセッションを作れない |
| サインイン済みのセッションは期限まで残る場合がある | Understanding authentication sessions in IAM Identity Center https://docs.aws.amazon.com/singlesignon/latest/userguide/authconcept.html | IAM ロールのセッションは独立していて、設定した期間（最大 12 時間）が終わるまで続く。グループの変更は、外部 IdP の同期のあとに反映される |
| 許可セットはユーザーやグループに割り当てるひな形で、各アカウントに IAM ロールが作られる | Manage AWS accounts with permission sets https://docs.aws.amazon.com/singlesignon/latest/userguide/permissionsetsconcept.html（日本語版の題名も確認） | 割り当てると各アカウントに IAM Identity Center が管理するロールを作る。最小権限の許可セットを使うよう案内 |
| 権限はグループに割り当てる。グループの出入りで権限が付き、外れる | Users, groups, and provisioning in IAM Identity Center https://docs.aws.amazon.com/singlesignon/latest/userguide/users-groups-provisioning.html / SEC02-BP06 Employ user groups and attributes https://docs.aws.amazon.com/wellarchitected/2025-02-25/framework/sec_identities_groups_attributes.html | 個人ではなくグループに権限を与えると、追加や削除に合わせて権限が変わる。個人単位の管理はアンチパターン |
| IdP の停止に備え、緊急用の専用アカウントに少数の IAM ユーザーを MFA つきで用意する。1 人に 1 つなら CloudTrail で本人が分かる。定期的にテストし、使用を監視する | SEC03-BP03 Establish emergency access process https://docs.aws.amazon.com/wellarchitected/latest/framework/sec_permissions_emergency_process.html（日本語版の題名も確認） | 障害の種類 1（IdP が使えない）への備え。各アカウントのロールを事前に作る。普段と同じ仕組みに依存する非常経路はアンチパターン |
| 直接フェデレーションは IAM Identity Center の停止への備えで、IdP には依存する | Set up emergency access to the AWS Management Console https://docs.aws.amazon.com/singlesignon/latest/userguide/emergency-access.html（日本語版の題名も確認） | IAM のデータプレーンと外部 IdP が使えることが前提。IdP に依存したくない場合は break-glass アクセスを検討するよう案内 |
| ルートユーザーを共有すると、誰が使ったかを特定しにくい | 上の SEC03-BP03 / Root user best practices for your AWS account https://docs.aws.amazon.com/IAM/latest/UserGuide/root-user-best-practices.html | 共有のユーザーなので、保管庫のログから誰が取り出したかを調べる必要がある。ルートの認証情報は、業務上どうしても必要な人以外と共有しない。メンバーアカウントのルートの認証情報は一元管理で削除できる |

ガイダンスと今のドキュメントの違い

- 規範ガイダンスは「1 つのリージョンでだけ有効にできる」と書いていますが、今のユーザーガイドには追加リージョンへのフェイルオーバーのページがあります（検索結果で題名だけ確認）。リージョンの話は教材に入れていません。

確かめきれなかった点

- SEC03-BP03 は、専用アカウントのルートユーザーを厳重に保管して使う方法も選択肢に挙げています。教材の不正解は「80 アカウント分のルートユーザーを運用チームで共有」で、「誰が操作したかを追える」という要件で落としています。
- アカウントごとの IAM ユーザーやグループが社内 IdP と連動しないことは、仕組みからの推論です。「複数のシステムで手作業の削除が要る」という SEC02-BP04 の記述と合います。
- SEC02-BP06 は日付つきの版を開きました。

再確認: SEC03-BP03、emergency-access、authconcept を読み直し、正解と各不正解の理由は一致しました。共有ユーザーの説明の誤り（「部署の全員分を変える」。パスワードは 1 つなので、変えて全員に伝え直す）と、緊急用 IAM ユーザーと矛盾する「AWS 側に長期のパスワードはありません」を直しました。

### `compromised-ec2` How to automate incident response in the AWS Cloud for EC2 instances

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 先に証拠（EBS スナップショット、Systems Manager でのメモリ取得など）を取り、インスタンスプロファイルを外し、調査用の最小権限のものを使い、隔離用セキュリティグループに移す | How to automate incident response in the AWS Cloud for EC2 instances https://aws.amazon.com/blogs/security/how-to-automate-incident-response-in-aws-cloud-for-ec2-instances/ | 2020-10 公開。データ収集のあとに、終了保護、プロファイルの取り外し、最小権限のプロファイルでの収集、受信も送信もない隔離用グループへの移動を行う。別の対応専用アカウントをベストプラクティスとして推奨（デモは同じアカウント） |
| セキュリティグループを変えても追跡中の接続は切れず、タイムアウトまで許可される。ネットワーク ACL はステートレスで、拒否を加えると既存の接続も切れる | Amazon EC2 security group connection tracking https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-connection-tracking.html（日本語版の題名と文も確認） | 「すぐに中断されない」「すぐに止めるにはサブネットのネットワーク ACL を使える」。追跡されない接続は、ルールの変更ですぐに切れる |
| 隔離用セキュリティグループは特定の宛先だけを許可し、ほかは外す。既存の追跡中の接続は終わらない | Remediating a potentially compromised Amazon EC2 instance https://docs.aws.amazon.com/guardduty/latest/ug/compromised-ec2.html（日本語版の題名も確認） | 隔離用グループの作り方と、既存の接続は切れないという注記。活動を止められない場合は終了して置き換えることも推奨 |
| 隔離用セキュリティグループに加えてネットワーク ACL で既存の接続を切る。証拠は調査専用アカウントへ移す。メモリは動いているインスタンスの上でしか取れない | Forensics account https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture-cyber-forensics/forensics-account.html | ルールをすべて外したあと、ネットワーク ACL で既存の接続を中断できると例示。揮発性データの取得はインスタンスの上でしかできない。別アカウントは証拠の完全性を保つのに役立つ |
| 再起動、停止、終了でメモリは消える。終了するとルートボリュームは既定で削除される | Amazon EC2 instance state changes https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html（日本語版の題名も確認） | 比較表で RAM は「消去」。ルートボリュームは停止では残り、終了では既定で削除（DeleteOnTermination で変えられる） |
| 一時的な認証情報は有効期限まで使える | Disabling permissions for temporary security credentials https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html | 「期限が切れるまで有効」。権限はリクエストのたびに評価されるので、ロール側で拒否すれば止まる。反映に数分かかる場合がある |
| ロールのセッションを取り消すと、指定時刻より前に発行された認証情報がすべて拒否される | Revoke IAM role temporary security credentials https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html（日本語版の題名も確認） | AWSRevokeOlderSessions というインラインポリシーが付く。ロールの全利用者に効く。取り消したあとに引き受けた分には効かない |
| IMDSv2 は、メタデータから認証情報を盗まれにくくする仕組み。メタデータの認証情報は一時的なもの | Add defense in depth against open firewalls, reverse proxies, and SSRF vulnerabilities with enhancements to the EC2 Instance Metadata Service https://aws.amazon.com/blogs/security/defense-in-depth-open-firewalls-reverse-proxies-ssrf-vulnerabilities-ec2-instance-metadata-service/ | 公開されたプロキシや SSRF などからメタデータを読まれるのを防ぐ。セッショントークンが必要になる |

ブログと今のドキュメントの違い

- ブログの隔離はセキュリティグループだけです。今のドキュメントは、追跡中の接続は切れないと明記しているため、ネットワーク ACL を加えました。
- ブログはプロファイルを外すところまでです。発行済みの認証情報の無効化は IAM のドキュメントで補いました。
- ブログは証拠の収集を先に行います。この教材は「攻撃者との通信をすぐに止める」という要件のため、切り離しを先にし、インスタンスは動かしたまま証拠を取る流れにしました。

確かめきれなかった点

- IMDSv2 を必須にしても発行済みの認証情報が無効にならないことは、「有効期限まで使える」という記述からの推論です。そのまま書いたページは開いていません。
- 調査用の宛先だけを許可するネットワーク ACL で Systems Manager などが動くことは、構成によります。教材では「調査に使う宛先だけを許可」とだけ書きました。
- 本番アカウントで権限を得た攻撃者が証拠を削除できることは、同じアカウントに置く場合の推論です。

再確認: security-group-connection-tracking、GuardDuty の compromised-ec2、id_roles_use_revoke-sessions、forensics-account を読み直し、一致しました。追跡されない接続はルールの変更ですぐ切れるため、「この接続も追跡中だった」と条件を明記しました。メモリは「動いているサーバーの上でしか取得できない」をやめ、「止めると消える」という理由に直しました。

### `data-perimeter` Establishing a data perimeter on AWS: Allow only trusted identities to access company data

確認日: 2027-01-01。WebFetch（要約つき取得。保存コピーの場合あり）で開いたページだけを載せています。

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 意図しないアクセスの 3 つの例（ポリシーの設定ミス、AWS サービスを介した書き込み、VPC 内での個人の認証情報）と対策 | Establishing a data perimeter on AWS: Allow only trusted identities to access company data https://aws.amazon.com/blogs/security/establishing-a-data-perimeter-on-aws-allow-only-trusted-identities-to-access-company-data/ | 2022-11 公開、2024-11 に RCP と aws:SourceOrgID を追加して更新。RCP で aws:PrincipalOrgID と aws:PrincipalIsAWSService、代理問題に aws:SourceOrgID、ネットワーク側に VPC エンドポイントポリシーを使う。例は VPC フローログ |
| 目的ごとに使うポリシーの種類と条件キー（RCP、SCP、VPC エンドポイントポリシー。aws:PrincipalOrgID、aws:ResourceOrgID、aws:PrincipalIsAWSService、aws:SourceOrgID）。AWS 所有のリソースには例外が要る場合がある | Establish permissions guardrails using data perimeters https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_data-perimeters.html | 「信頼できる ID だけがリソースへ」は RCP、「信頼できる ID だけがネットワークから」と「信頼できるリソースだけへネットワークから」は VPC エンドポイントポリシー。AWS 所有のリソースへのアクセスを許可する必要がある場合もある |
| RCP はリソースの権限の上限を決め、組織の外のプリンシパルにも適用される。メンバーアカウントが対象 | Resource control policies (RCPs) https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html | プリンシパルが同じ組織かどうかに関係なく、メンバーアカウントのリソースへのアクセスに影響する。許可は与えない。管理アカウントのリソースとサービスにリンクされたロールには効かない。S3 は対応サービス |
| 明示的な拒否は許可より優先する | Policy evaluation logic https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html / RCP evaluation https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps_evaluation.html | どのポリシーの明示的な拒否も許可を上書きする。ルートから対象アカウントまでのどの RCP でも拒否できる |
| SCP は組織の外の ID に効かない | Service control policies (SCPs) https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html | 影響するのは組織のアカウントが管理する IAM ユーザーとロールだけ。組織外のアカウント B にバケットポリシーで許可した例で、SCP は B の利用者に適用されないと説明 |
| SCP は AWS サービスのプリンシパルに適用されない。RCP では制限できる | Perimeter overview（Building A Data Perimeter on AWS） https://docs.aws.amazon.com/whitepapers/latest/building-a-data-perimeter-on-aws/perimeter-overview.html | SCP はサービスにリンクされたロールにもサービスプリンシパルにも適用されない。RCP はサービスプリンシパルのアクセスの制限に使える |
| 特定のアカウントやサービスプリンシパルだけを許可するバケットポリシーは、パブリックと判定されない。組織全体で有効化できる（4 つの設定をまとめて） | Blocking public access to your Amazon S3 storage https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html | 固定値（AWS プリンシパル、サービスプリンシパルなど）だけに許可するポリシーは非パブリック。組織のポリシーでは 4 つの設定をまとめて有効か無効にする |
| 既定のエンドポイントポリシーはすべてのアクセスを許可する。エンドポイントポリシーは、どのプリンシパルが使えるかを制御する | Control access to VPC endpoints using endpoint policies https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-access.html | 既定は full access。ID ベースやリソースベースのポリシーを置き換えるものではない |
| インターネットへの出口なしで S3 を使える。セキュリティグループで S3 のプレフィックスリストを指定できる | Gateway endpoints for Amazon S3 https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html | インターネットゲートウェイも NAT も不要。セキュリティグループのルールにプレフィックスリスト ID を書ける |
| セキュリティグループのルールはプロトコル、ポート、宛先で決まる | Security group rules https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html | ルールの要素はプロトコル、ポート範囲、送信元または宛先 |
| aws:PrincipalOrgID だけの条件は AWS サービスのアクセスも止める。aws:PrincipalIsAWSService はサービスプリンシパルの直接の呼び出しを見分ける | AWS global condition context keys https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html | 注記で、PrincipalOrgID の条件は CloudTrail の配信など AWS サービスも止めると説明し、PrincipalIsAWSService を案内している |
| サービス間の混乱した代理問題と、aws:SourceOrgID による対策（RCP の例あり） | The confused deputy problem https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html | サービスプリンシパルを条件なしで信頼すると、バケット名を知った別のアカウントの分も受け取ってしまう。RCP の例は aws:SourceOrgID、aws:SourceAccount の Null 条件、aws:PrincipalIsAWSService を使う |
| VPC フローログは配信サービスのプリンシパルが書き込む | Amazon S3 bucket permissions for flow logs https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs-s3-permissions.html | プリンシパルは delivery.logs.amazonaws.com。aws:SourceAccount と aws:SourceArn での制限を推奨 |

ブログと今のドキュメントの違い

- ブログの VPC エンドポイントポリシーは ID の条件だけを示しています（リソースの条件は連載の別の記事の範囲）。IAM ユーザーガイドに合わせて、aws:ResourceOrgID の条件も加えました。

確かめきれなかった点

- バケットポリシーの全文を書き換えると前の拒否文も消える、という部分は、この教材の出来事の設定です（出典なし）。
- 社員の IAM ポリシーが個人の AWS アカウントの認証情報に効かないことは、IAM の仕組みからの推論です。ブログの 3 つ目の例と合います。
- VPC フローログの呼び出しに aws:SourceOrgID が付くことは、ブログの例（フローログを所有する組織の ID と説明）と、別の記事 Use scalable controls for AWS services accessing your resources（https://aws.amazon.com/blogs/security/use-scalable-controls-for-aws-services-accessing-your-resources/ 。delivery.logs.amazonaws.com のバケットポリシーの例）で確かめました。AWS global condition context keys の該当の節は、取得が途中で切れて読めていません。

再確認: 出典のブログ、confused-deputy、RCP、S3 のブロックパブリックアクセスのページと、aws:SourceOrgID の記事を読み直し、仕組みの説明はどれも一致しました（AWS global condition context keys は取得上限のため未確認）。概要文の不自然な言い回しだけを直しました。

### `global-udp` Reach more players using AWS Global Accelerator

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとの記事の考え方と JoyCity の紹介（source.note） | [Reach more players using AWS Global Accelerator](https://aws.amazon.com/blogs/gametech/reach-more-players-using-aws-global-accelerator/)（2020-08）、[Well-Architecting online applications with CloudFront and AWS Global Accelerator](https://aws.amazon.com/blogs/networking-and-content-delivery/well-architecting-online-applications-with-cloudfront-and-aws-global-accelerator/)（2022-07） | エッジロケーションで AWS のネットワークに入れる、固定 IP、複数リージョン、正常性による切り替え、トラフィックダイヤル、TCP と UDP の両方に対応。JoyCity は試験でタイムアウトが 8 分の 1 になり、遅延が 150 ミリ秒以上下がったとある |
| Global Accelerator は、近いエッジロケーションで受けて AWS のグローバルネットワークで運ぶ。固定のエニーキャスト IP アドレスを持つ。UDP も扱う | [How AWS Global Accelerator works](https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-how-it-works.html)、[AWS Global Accelerator FAQs](https://aws.amazon.com/global-accelerator/faqs/) | 利用者に最も近いエッジロケーションから AWS のグローバルネットワークに入る。UDP のパケットをエッジで中継する。FAQ はゲームなど HTTP 以外の用途に適すると説明 |
| リージョンが増えても固定 IP アドレスは変わらない | [AWS Global Accelerator FAQs](https://aws.amazon.com/global-accelerator/faqs/) | 利用者は同じ IP に接続するので、あとからリージョンを足しても接続の仕方は変わらない。固定の IP アドレスは許可リストの用途にも向く（Well-Architecting の記事） |
| 異常なエンドポイントを外し、新しい接続を正常なエンドポイントへ送る。DNS のキャッシュに左右されない | [How AWS Global Accelerator works](https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-how-it-works.html)、[FAQs](https://aws.amazon.com/global-accelerator/faqs/) | 異常と判断すると、新しい接続をすぐ別のエンドポイントへ送る。確立済みの接続はアイドルタイムアウトまで元のエンドポイントに残る。クライアントのキャッシュ設定に依存しない |
| トラフィックダイヤルは、リージョンのエンドポイントグループへ送る割合を決める。0 にすると止まる。新しい接続にだけ効く | [Endpoint groups for standard accelerators](https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoint-groups.html)、[Use traffic dials to adjust traffic flow to Regions](https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoint-groups-traffic-dial.html) | 割合は、そのグループへ向かう通信に対して適用。アップグレードや保守のときは 0 にしてそのリージョンへの通信を止め、終わったら上げる。新しい接続だけに適用される |
| レイテンシールーティングは、DNS の答えで遅延の小さいリージョンを選ぶ。答えはリージョンごとのアドレス | [Latency-based routing](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-latency.html) | 利用者にとって遅延が最も小さいリージョンのレコードを選び、その値（ロードバランサーの IP アドレスなど）を返す |
| DNS の答えは残るので、切り替えや重みの変更がすぐには全員に届かない | [Best practices for Amazon Route 53 DNS](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-dns.html)、[FAQs](https://aws.amazon.com/global-accelerator/faqs/) | リゾルバーは TTL の間レコードをキャッシュする。FAQ は、端末やリゾルバーが長く残すことがあり、変更が届くまでの時間が読めないと説明 |
| CloudFront が受けるのは HTTP や WebSocket。ゲーム独自の UDP には向かない | [Use WebSockets with CloudFront distributions](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/distribution-working-with.websockets.html)、[Well-Architecting の記事](https://aws.amazon.com/blogs/networking-and-content-delivery/well-architecting-online-applications-with-cloudfront-and-aws-global-accelerator/) | WebSocket は TCP の上のプロトコルで、HTTP の接続から始まる。記事は、CloudFront は HTTP(S)、Global Accelerator はレイヤー 4 なので任意の TCP/UDP と整理 |
| ALB のリスナーは HTTP と HTTPS だけ | [Listeners for your Application Load Balancers](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-listeners.html) | Protocols: HTTP, HTTPS |
| NLB は UDP のリスナーを作れる | [Listeners for your Network Load Balancers](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-listeners.html) | Protocols: TCP, TLS, UDP, TCP_UDP, QUIC, TCP_QUIC |
| WebSocket API は双方向で、接続を保つ | [Overview of WebSocket APIs in API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api-overview.html) | クライアントとバックエンドの双方向の通信。persistent connection を張り、バックエンドからもメッセージを送れる |

ブログと今のドキュメントの違い
- 記事は 2020 年のもので、エッジロケーションの数が古い。数は書いていない。

確かめきれなかった点
- 割り当ては「事例（JoyCity）」だったが、記事の中の JoyCity の記述は試験の結果の 2 点だけで、構成は説明していない。そのため `kind` を `pattern` にした。
- 「CloudFront は UDP を中継できない」と明記した文は見つからなかった。HTTP と WebSocket を対象にした説明と、FAQ やブログの使い分けからの帰結。HTTP/3 は UDP を使うため、「ゲーム独自の形式の UDP」と限定して書いた。
- 続いている対戦の通信は、リージョン障害のあともアイドルタイムアウトまで元のエンドポイントに残る。要件と出来事を「新しい対戦」に限定した。

再確認: もとの記事、トラフィックダイヤル、Global Accelerator の FAQ、ALB のリスナー、CloudFront の対応プロトコル（ナレッジセンター: HTTP、HTTPS、WebSocket）を読み直した。CloudFront や ALB が独自形式の UDP に対応したという発表は検索で見つからなかった。提携先が今の IP アドレスを登録済みだと、Global Accelerator の導入でアドレスが変わり正解と矛盾するため、「これから登録し、そのあとは変えられない」に直した。

### `hybrid-dns` Set up DNS resolution for hybrid networks in a multi-account AWS environment

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| エンドポイントを共有 VPC に集め、転送ルールとプライベートホストゾーンをほかのアカウントの VPC に関連付ける。規模が大きいときは Route 53 Profiles を使う | [Set up DNS resolution for hybrid networks in a multi-account AWS environment](https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/set-up-dns-resolution-for-hybrid-networks-in-a-multi-account-aws-environment.html) | Shared Services VPC にインバウンドとアウトバウンドのエンドポイントを置く。転送ルールは共有して各 VPC に関連付ける。Basic setup は Profiles なし、Enhanced setup は Profiles で運用を簡単にする |
| VPC の DNS アドレス（CIDR の先頭 ＋ 2）は、VPN や Direct Connect でつながる社内からは使えない | [DNS（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/dns.html)、[Understanding Amazon DNS](https://docs.aws.amazon.com/vpc/latest/userguide/AmazonDNS-concepts.html) | +2 のリゾルバーは not reachable from on-premises networks using VPN or Direct Connect。アドレスは VPC のプライマリ CIDR の先頭 ＋ 2 |
| インバウンドエンドポイントは、VPC のサブネットの中に問い合わせ用の IP アドレスを作る。社内の DNS サーバーがそこへ転送し、VPC Resolver が答える | [How DNS resolvers on your network forward DNS queries to Resolver endpoints](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-overview-forward-network-to-vpc.html) | 指定した IP アドレスごとに ENI ができる。社内のリゾルバーは対象のドメイン名の問い合わせをその IP アドレスへ転送する。サービス名は Route 53 VPC Resolver |
| IP アドレスは 2 つ以上必要で、2 つ以上の AZ に分ける。社内の DNS サーバーはそれらを転送先にする | [High availability for Resolver endpoints](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-resolver-endpoint-high-availability.html) | 社内のリゾルバーの転送先として少なくとも 2 つの IP アドレスが必要。冗長性のため 2 つ以上の AZ で指定する |
| 転送ルールに一致する問い合わせだけがアウトバウンドエンドポイントから社内へ送られる。ルールを共有すると、ほかのアカウントの VPC も同じエンドポイントを使える | [Considerations when creating inbound and outbound endpoints](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-choose-vpc.html) | ルールは使うアウトバウンドエンドポイントを指定する。ルールを共有するとエンドポイントも間接的に共有される。1 つのリージョンに 1 つのアウトバウンドエンドポイントを作り、ルールを共有するのが推奨 |
| ルールは VPC に関連付けて使う。TGW でつないだだけでは DNS の設定は使われない | 同上、[DNS（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/dns.html) | ルールは RAM で共有し、各アカウントの VPC に関連付ける。スポーク VPC が出口用 VPC とつながっている必要はない（ルールの関連付けとネットワーク接続は別のこと） |
| アカウントごとにエンドポイントを作ると、料金と管理の手間が増える | [DNS（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/dns.html) | すべての VPC にエンドポイントを作るのは推奨しない。エンドポイントごとに時間単位の料金がかかり、管理の負担も増える |
| Route 53 Profiles は、プライベートホストゾーンや転送ルールをまとめ、AWS RAM で共有して VPC に関連付けられる | [What are Amazon Route 53 Profiles?](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/profiles.html)、[Using Amazon Route 53 Profiles for scalable multi-account AWS environments](https://aws.amazon.com/blogs/networking-and-content-delivery/using-amazon-route-53-profiles-for-scalable-multi-account-aws-environments/) | プライベートホストゾーン、Resolver ルール、DNS Firewall のルールグループなどを関連付けられる。変更は関連付けた VPC すべてに届く。同じリージョンのアカウントへ RAM で共有する |
| DHCP オプションセットで、VPC のサーバーが使う DNS サーバーを変えられる | [DHCP option set concepts](https://docs.aws.amazon.com/vpc/latest/userguide/DHCPOptionSetConcepts.html) | Domain name servers は、ネットワークインターフェイスが名前解決に使う DNS サーバー。既定は AmazonProvidedDNS で、独自の DNS サーバーを指定したセットを作れる |
| VPC Resolver を使わない場合、プライベートホストゾーンの名前を引くには、その DNS サーバーから VPC の DNS へ転送する必要がある | [Considerations when working with a private hosted zone](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/hosted-zone-private-considerations.html)、[Understanding Amazon DNS](https://docs.aws.amazon.com/vpc/latest/userguide/AmazonDNS-concepts.html) | 独自の DNS サーバーを使うときは、プライベートな名前の問い合わせを Amazon の DNS サーバーへ送るように設定する。Resolver を使わないなら、独自のサーバーが名前を解決しなければならない |
| 転送ルールに一致しない AWS 内の名前は、VPC Resolver がプライベートホストゾーンから答える | 同上 | 同じドメイン名にルールとプライベートホストゾーンがあればルールが優先。ルールがなければ、最も細かく一致するゾーンで答える |

ブログと今のドキュメントの違い
- もとのパターンと VPC ユーザーガイドは「Route 53 Resolver」、Route 53 のデベロッパーガイドは「Route 53 VPC Resolver」と書いている。新しい名前に合わせた。

確かめきれなかった点
- 「プライベートホストゾーンに写した社内の名前は自動では更新されない」は、手作業で登録するという選択肢の定義から言えること。ページの引用ではない。
- 1 つの AZ だけにエンドポイントを作れるかは、ページによって書き方が違う（must とも should とも読める）。そのため、誤りの選択肢は「2 つの AZ に作るが、社内の DNS に 1 つの IP アドレスだけを登録する」にした。
- 社内の DNS サーバーが 2 つの転送先をどう切り替えるかは、その DNS サーバーの実装による。「応答しなくなると、もう一方へ問い合わせる」という一般的な動きで書いた。

再確認: もとのパターン、DNS（マルチ VPC ホワイトペーパー）、Resolver エンドポイントの高可用性、Route 53 Profiles、プライベートホストゾーンの考慮事項を読み直した。本文の変更なし。

### `central-inspection` Deployment models for AWS Network Firewall: Transit Gateway attachment and multiple VPC endpoints

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| Network Firewall は Transit Gateway に直接アタッチできる。検査用の VPC は AWS が管理し、自分で作らなくてよい。1 つのファイアウォールとして一元管理する | [Deployment models for AWS Network Firewall: Transit Gateway attachment and multiple VPC endpoints](https://aws.amazon.com/blogs/networking-and-content-delivery/deployment-models-for-aws-network-firewall-transit-gateway-attachment-and-multiple-vpc-endpoints/)（2026-08） | 専用の inspection VPC を用意して管理する必要がなくなる。VPC、ENI、サブネット、内部の経路は AWS が管理。比較表では VPC 間もインターネット向けも Supported、管理は 1 つの Network Firewall で行う |
| 出口には、NAT ゲートウェイとインターネットゲートウェイを置いた別の VPC が要る | 同上 | AWS 管理の検査用 VPC には NAT ゲートウェイを置けない。一元的な出口には separate centralized egress VPC が必要 |
| VPC ごとにファイアウォールを作る分散型は、VPC の数だけファイアウォールが要り、通信量に関係なくかかる料金がそれぞれに発生する。VPC 間の検査には使わない | 同上 | 分散型は 10 VPC なら 10 個。通信量によらない時間単位のエンドポイント料金が 1 つずつ。比較表の East-West は Distributed が Not supported |
| 多くの利用者には Transit Gateway への直接アタッチが最も単純 | [Choosing the right inspection architecture for AWS Network Firewall](https://aws.amazon.com/blogs/networking-and-content-delivery/choosing-the-right-inspection-architecture-for-aws-network-firewall/)（2026-09） | For most customers, Transit Gateway Native Attachment が最も単純な運用モデル。VPC 用（pre-inspection）と検査後用（post-inspection）の経路表を分ける |
| アタッチしたファイアウォールへは Transit Gateway の経路表で通信を向ける。アプライアンスモードは常に有効。AZ は Transit Gateway で有効な AZ から選ぶ | [Considerations for transit gateway-attached firewalls](https://docs.aws.amazon.com/network-firewall/latest/developerguide/tgw-firewall-considerations.html) | VPC の経路表ではなく Transit Gateway の経路表で送る。Appliance mode is always enabled。同じ AZ で構成する |
| 最も細かく一致する経路が選ばれる。アタッチメントは 1 つの経路表に関連付け、経路は複数の経路表に伝播できる。VPC の CIDR が伝播する | [How AWS Transit Gateway works](https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html) | 評価順は、まず宛先に最も具体的に一致するプレフィックス。association は 1 つ、propagation は 1 つ以上の経路表へ |
| 非対称ルーティングには対応していない。行きと戻りを同じファイアウォールに通す | [Avoiding asymmetric routing with AWS Network Firewall](https://docs.aws.amazon.com/network-firewall/latest/developerguide/asymmetric-routing.html) | Network Firewall doesn't support asymmetric routing。Transit Gateway の経路表は行きも戻りもファイアウォールのアタッチメントへ向ける |
| 片方向しか見えない通信のパケットは既定で破棄される | [Troubleshooting general issues in AWS Network Firewall](https://docs.aws.amazon.com/network-firewall/latest/developerguide/troubleshooting-general-issues.html) | 非対称に転送されたパケットにはストリーム例外ポリシーが適用され、既定の動作は drop |
| Network Firewall は通信の中身をステートフルに調べ、攻撃のパターンを検知できる | [Working with stateful rule groups](https://docs.aws.amazon.com/network-firewall/latest/developerguide/stateful-rule-groups-ips.html)、[Filter network traffic using AWS Network Firewall](https://docs.aws.amazon.com/vpc/latest/userguide/network-firewall.html) | Suricata 互換の IPS ルール。ルールに応じてペイロードまで調べる（DPI）。ステートフルなファイアウォールで、侵入検知と防止のサービス |
| 許可したドメインだけに接続を絞れる（HTTPS でも） | [Stateful domain list rule groups](https://docs.aws.amazon.com/network-firewall/latest/developerguide/stateful-rule-groups-domain-names.html) | HTTPS は TLS の SNI、HTTP は Host ヘッダーで判断。許可リストと拒否リストがある。ほかの VPC の通信も対象にするには HOME_NET を設定する |
| セキュリティグループはプロトコル、ポート、送信元や宛先で許可する。インスタンスなどのリソースに付ける | [Control traffic to your AWS resources using security groups](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html)、[Infrastructure security in Amazon VPC](https://docs.aws.amazon.com/vpc/latest/userguide/infrastructure-security.html) | ルールには source / destination、port range、protocol を指定。インスタンスの単位で働き、許可だけを書く |
| ネットワーク ACL はサブネットに付き、プロトコル、ポート、CIDR で許可や拒否をする | [Network ACL rules](https://docs.aws.amazon.com/vpc/latest/userguide/nacl-rules.html)、[Control subnet traffic with network access control lists](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html) | ルールの要素は protocol、port range、source / destination の CIDR。サブネットに関連付ける |
| 出口を 1 つの VPC に集めると NAT ゲートウェイの数を減らせる。Transit Gateway のデータ処理料金は増える。NAT ゲートウェイは時間単位の料金がかかる | [Using the NAT gateway for centralized IPv4 egress](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/using-nat-gateway-for-centralized-egress.html) | スポークごとに置くと高くなりうる（1 つごとに hourly charge）。一元化すると Transit Gateway のデータ処理料金が加わる。通信量が非常に多い VPC では、VPC 内に置くほうが安いこともある |
| 一元化した出口でも AZ ごとに NAT ゲートウェイを置く。AZ が止まると、もう一方の AZ を通る | 同上 | 高可用性のため AZ ごとに 1 つ。NAT ゲートウェイだけが使えないときは、その AZ を通る通信が落ちることがある。AZ 全体が使えないと、すべての通信がもう一方の AZ の Transit Gateway と NAT ゲートウェイを通る |

ブログと今のドキュメントの違い
- なし（もとの記事は 2026 年 8 月）。

確かめきれなかった点
- VPC ごとのファイアウォールでも、VPC 内の経路を工夫すれば VPC 間の通信を通せる可能性がある。記事の比較表が Not supported としているため、選択肢の説明を「その VPC とインターネットの間を検査する」と限定した。要件「ファイアウォールを増やさない」でも落ちる。
- 「戻りは直接」の設計で失われる割合（80%）は演出。既定の drop に基づき、ほとんど通らないとした。
- 1 つのファイアウォールに複数の VPC エンドポイントを関連付ける方式は、有力な別解なので選択肢に入れていない。
- learnMore の最初の 2 本は、日本語の URL でも本文が英語（2026 年 11 月時点の保存コピー）。題名に（英語）と付けた。

再確認: もとの記事、Choosing the right inspection architecture、TGW アタッチの考慮事項、非対称ルーティング、トラブルシューティング（既定は drop）、NAT の一元化、[network function attachments](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nf-fw.html) を読み直した（ファイアウォールのアタッチメント自体は伝播に対応せず、そこへの経路は静的ルートで作る。本文のデフォルトルートと矛盾しない）。AZ-a の出来事を「NAT ゲートウェイが使えない」から「AZ-a 全体が停止」に直した。NAT ゲートウェイだけの障害では、AZ ごとに置いていてもその AZ の通信が落ちることがあるとホワイトペーパーにあるため。

### `overlapping-cidr` Introducing 1:1 NAT on AWS Transit Gateway and AWS Cloud WAN

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| Transit Gateway の 1:1 NAT は、アタッチメントごとに CIDR を CIDR へ対応させる。アドレスは 1 つずつ対応し、ポートは変わらない。買収などで重なったアドレスをつなぐ用途がある | [1:1 NAT in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html)、[Introducing 1:1 NAT on AWS Transit Gateway and AWS Cloud WAN](https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-11-nat-on-aws-transit-gateway-and-aws-cloud-wan/)（2026-11） | static, stateless な変換。ホスト部はそのまま、ポートも変わらない。用途として M&A による重複を挙げ、アドレスの変更は不要と説明。元の CIDR と変換後の CIDR は同じプレフィックス長 |
| 出ていく通信の送信元と入ってくる通信の宛先の両方を変換し、どちらの側からも接続を始められる | [1:1 NAT in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html) | 1 つのルールが SNAT と DNAT の両方に働く。接続の状態に依存せず、ほかのネットワークから変換後のアドレスへ接続を始めることもできる |
| CIDR が同じ 2 つの VPC では、片側だけの変換では動かない。返事が自分の VPC の中へ送られる | [How 1:1 NAT works in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat-how-it-works.html)、同じブログ | Translating only one side doesn't work when the CIDRs are identical。変換しない側は自分の CIDR 内のアドレスへ返事を送り、VPC の経路表がローカルに届ける |
| 変換後の CIDR が VPC への行き先になる | [Routing behavior for 1:1 NAT in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat-routing.html)、[How AWS Transit Gateway works](https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html) | ルールの元の CIDR が VPC の CIDR と同じなら、伝播したルートが変換後の CIDR への system ルートに置き換わる。例は、どちらも 10.0.0.0/16 の VPC を 10.11.0.0/16 と 10.12.0.0/16 に変換している。経路の評価順にも System routes (1:1 NAT) がある |
| 1:1 NAT は DNS の答えを書き換えない。レコードを変換後のアドレスに合わせる | 同じブログ | IP アドレスだけを変換し、DNS の応答は書き換えない。有効にする前にレコードを変換後のアドレスに直す。元のアドレスを引くクライアントは接続できなくなる |
| CIDR が重なると VPC ピアリング接続を作れない。重ならない CIDR を追加しても同じ | [How VPC peering connections work](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html) | 一致または重複する CIDR の VPC 間では作れない。複数の CIDR があり、どれか 1 つでも重なれば、使うのが重ならない側だけでも作れない |
| PrivateLink は CIDR が重なっていてもよい。接続を始められるのは利用側だけ。サービスごとに公開する | [AWS PrivateLink（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/aws-privatelink.html)、[Connecting Networks with Overlapping IP Ranges](https://aws.amazon.com/blogs/networking-and-content-delivery/connecting-networks-with-overlapping-ip-ranges/)（2022-06、2026-06 更新） | 利用側 VPC からだけ、特定のサービスへの一方向の接続を始められる。アプリごとに NLB とエンドポイントサービスを作る。ブログも、提供側から利用側へは接続を始められないと説明 |
| プライベート NAT ゲートウェイは送信元を変換し、外から始まる接続を受け付けない | [NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html) | インスタンスの送信元を NAT ゲートウェイのプライベート IP に変える。ほかの VPC からの unsolicited inbound connections は受けられず、接続は NAT ゲートウェイのある VPC の中から始める |
| 重ならないサブネットにロードバランサーを置けば、プライベート NAT ゲートウェイでもつながる | [Private NAT Gateway（マルチ VPC ホワイトペーパー）](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/private-nat-gateway.html) | 重ならないセカンダリ CIDR のサブネットを追加し、送信元は NAT ゲートウェイ、宛先はロードバランサーが変換する。間は Transit Gateway でつなぐ |

ブログと今のドキュメントの違い
- 割り当てのメモは「プライベート NAT ゲートウェイ ＋ 重ならないサブネットのロードバランサー」を正解にしていた。2026 年 10 月 23 日に Transit Gateway の 1:1 NAT が発表され（ブログは 11 月）、「双方から始める」「ポートが多い」「サーバーが増える」という条件には、こちらが直接当てはまる。そのため正解と出典をこのブログに変えた。
- ホワイトペーパーの Private NAT Gateway のページは、CIDR が重なるネットワークは Transit Gateway ではつなげないと書いている。1:1 NAT より前の説明と判断し、新しいドキュメントに合わせた。
- VPC Lattice は、重なる CIDR をつなぐ有力な別の方法として元のブログにある。誤りの選択肢にはしていない。

確かめきれなかった点
- 「サーバーが入れ替わったら、DNS のレコードを 1 か所直すだけで済む」「設定ファイルに書くと全サーバーを直す」は、設計から言えること。ページの引用ではない。
- プライベート NAT ゲートウェイとロードバランサーの組み合わせは、この状況でも動く。選択肢の範囲は NAT ゲートウェイだけで、`why` でロードバランサーを足せば届くと補った。

再確認: 1:1 NAT を What's New（2026-10-23、Transit Gateway のある全商用リージョンで利用可）、tgw-nat、tgw-nat-how-it-works、tgw-nat-routing、元のブログで読み直し、両側の変換が必要なこと、ステートレスで双方向なこと、/16 同士の例、DNS を書き換えないことを確認した。NAT ゲートウェイ、VPC ピアリング、Connecting Networks with Overlapping IP Ranges も再確認。発表時期を 11 月から 10 月に訂正。問題文の「双方の約 200 台」を「両社合わせて約 200 台」に直した。PrivateLink には、ロードバランサーなしで使える[リソースエンドポイント](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-access-resources.html)もあるため（接続を始められるのが利用側だけなのは同じ）「PrivateLink で届くのは」を「この方式で届くのは」に限定した。

### `zero-etl` Reducing Latency by Over 98% Using Amazon Aurora and Zero-ETL Integration with Pionex US（AWS お客様の導入事例）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例：zero-ETL 統合に替え、分析の遅れを最大 30 分から 30 秒未満にした | Reducing Latency by Over 98% Using Amazon Aurora and Zero-ETL Integration with Pionex US https://aws.amazon.com/solutions/case-studies/pionex-case-study/ | 以前は最大 30 分の遅れがあった。Aurora MySQL と Amazon Redshift の zero-ETL 統合を選び、全体の遅れは約 30 分から 30 秒未満になった |
| zero-ETL 統合は、Aurora の変更をほぼリアルタイムで Redshift に届けるフルマネージドの仕組み | Aurora zero-ETL integrations https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/zero-etl.html | Aurora に書き込まれたトランザクションデータを、near real-time で分析先に届けるフルマネージドのソリューション。パイプラインの状態を監視し、可能なら問題から回復する |
| 途中で変換はできず、そのまま複製される。加工は Redshift に入った後に行う | Considerations when using zero-ETL integrations with Amazon Redshift https://docs.aws.amazon.com/redshift/latest/mgmt/zero-etl.reqs-lims.html | 複製中の変換には対応していない。データは元のまま複製される。複製後に Redshift で変換できる |
| 送り先のデータベースは読み取り専用で、表やビューを作れない | 同上 | 送り先のデータベースは読み取り専用。表、ビュー、マテリアライズドビューは作れない |
| 別のデータベースに作ったビュー（遅延バインドビュー、マテリアライズドビュー）から、複製した表を読める。通常のビューは作れない | Limitations（クロスデータベースクエリ） https://docs.aws.amazon.com/redshift/latest/dg/cross-database_limitation.html 、Querying replicated data in Amazon Redshift https://docs.aws.amazon.com/redshift/latest/mgmt/zero-etl-using.querying-and-creating-materialized-views.html | ほかのデータベースのオブジェクトに対して作れるのは、遅延バインドビューとマテリアライズドビューだけ。後者のページには、zero-ETL の送り先を読むマテリアライズドビューの例がある |
| ビューは読むたびに SQL を実行する | CREATE VIEW https://docs.aws.amazon.com/redshift/latest/dg/r_CREATE_VIEW.html | ビューは実体化されず、参照されるたびに定義のクエリが実行される |
| マテリアライズドビューは、次の更新まで前の結果のまま | Refreshing a materialized view https://docs.aws.amazon.com/redshift/latest/dg/materialized-view-refresh.html | 元の表が変わっても内容は変わらず、更新で反映する。自動更新の間隔は 60 秒から 24 時間で、指定しないと 300 秒。このため、正解の選択肢をマテリアライズドビューから遅延バインドビューに変えた（1 分以内という要件と合わなかった） |
| Redshift は列単位で保存し、大量の行から数列を集計する処理に向く。行単位の保存は、1 件ずつの読み書きに向く | Columnar storage https://docs.aws.amazon.com/redshift/latest/dg/c_columnar_storage_disk_mem_mgmnt.html | 行単位の保存は OLTP（1 件の全列を読み書き）に、列単位の保存は数列を大量の行から読むデータウェアハウスの処理に最適 |
| Redshift は複数のノードで並列に処理する | Architecture components of an Amazon Redshift data warehouse https://docs.aws.amazon.com/prescriptive-guidance/latest/query-best-practices-redshift/data-warehouse-arch-components.html | MPP の構成で、複数のコンピュートノードがデータの一部ずつに同じ処理を並列に実行する |
| リードレプリカは読み取りを引き受け、ライターと同じデータを見る。新しい注文もすぐに見える | Replication with Amazon Aurora https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Replication.html | レプリカは読み取り専用で、読み取りの分散に使う。クラスターボリュームを共有し、遅れはふつう 100 ミリ秒よりずっと短い（書き込みが多いと増えることがある） |
| Glue のスケジュールは 5 分より短くできない（選択肢を 5 分ごとにした理由） | Time-based schedules for jobs and crawlers https://docs.aws.amazon.com/glue/latest/dg/monitor-data-warehouse-schedule.html | スケジュールの最小の間隔は 5 分 |

ブログと今のドキュメントの違い
- 導入事例は「数秒で更新」と書くが、ドキュメントは near real-time とだけ書く。本文は「ほぼリアルタイム」とし、秒数は書いていない。「1 分以内」という要件は、事例の「30 秒未満」に余裕を持たせた創作。

確かめきれなかった点
- 1 分以内の反映はドキュメントが保証する値ではない（複製の遅れは書き込みの量などで変わる）。
- Aurora 自体が行単位で保存すると書いたページは開いていない。本文は「一般的なリレーショナルデータベース」とした。
- 「変換サーバーや上書きだと、過去の分を Aurora から取り直す」は、シナリオの構成（計算後の表だけを残す、上書きする）からの説明。
- 送り先で UPDATE が失敗することは、「送り先のデータベースは読み取り専用」という記述からの説明。UPDATE を名指しした文はなかった（履歴モードの表では、TRUNCATE や無効になった行の削除についての例外がある）。
- Aurora MySQL にはパラレルクエリ（大量の行の分析クエリを速くする機能）がある。リードレプリカの選択肢は「今と同じ設定」とし、この機能は使わない前提にした。
再確認: zero-ETL の考慮事項、複製データのクエリ、クロスデータベースの制限、CREATE VIEW、マテリアライズドビューの更新、Aurora zero-ETL、Aurora MySQL のパラレルクエリ、導入事例を読み直した。加工の正解をマテリアライズドビューから遅延バインドビューに変え、更新までの遅れを解説に加えた。リードレプリカを「今と同じ設定」とした。

### `cdc-lake` How United Airlines streams database changes to Apache Iceberg with Amazon Data Firehose（AWS Architecture Blog）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例：Aurora MySQL の変更を DMS、Kinesis Data Streams、Firehose で Iceberg の表に届ける。主キーでの分散、コンパクション、古いスナップショットの削除を勧める | How United Airlines streams database changes to Apache Iceberg with Amazon Data Firehose https://aws.amazon.com/blogs/architecture/how-united-airlines-streams-database-changes-to-apache-iceberg-with-amazon-data-firehose/ | 変更を数分以内に分析者へ届けることが目的。DMS が変更を取り出し、Firehose が追加、更新、削除を適用する。ファイルの手入れには Glue Data Catalog の自動コンパクションか Athena の OPTIMIZE、古いスナップショットには VACUUM を勧めている |
| Firehose は一意のキーで行を見つけ、更新は「消す印」と新しい行、削除は「消す印」を書く。読むときに反映される | 同上、Set up the Firehose stream https://docs.aws.amazon.com/firehose/latest/dev/apache-iceberg-stream.html 、Considerations and limitations https://docs.aws.amazon.com/firehose/latest/dev/apache-iceberg-considerations.html | 更新と削除には一意のキーの設定が必要。更新では delete file に続けて挿入する。merge-on-read で、クエリエンジンが読むときに今の行を求める |
| 操作を指定しない書き込みは、行として追加されるだけ | Set up the Firehose stream（同上） | 操作の指定がないと insert になり、届いたレコードを新しい行として足し、重複も残る（Iceberg の場合の説明。Parquet の追記についての記述は、ファイルを足すだけという構成からの説明） |
| 表の名前をキーにすると 1 シャードに集中し、ほかのシャードは空く。主キーなら分散し、行ごとの順序も保てる | United Airlines の記事（同上）、Using Amazon Kinesis Data Streams as a target for AWS Database Migration Service https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Target.Kinesis.html | 記事：既定のスキーマ名と表名のキーでは、残りのシャードが空いたままで、1 シャードの上限に縛られる。主キーに変えると負荷が分散し、行ごとの順序も保たれる。DMS では schema-table、primary-key、transaction-id などを選べる |
| トランザクション ID をキーにすると、同じトランザクションの変更が同じシャードに入る | Using Amazon Kinesis Data Streams as a target（同上） | transaction-id では、同じトランザクションのレコードが同じパーティションに入る |
| 1 シャードが受け取れる量には上限があり、どのシャードに入るかはパーティションキーで決まる | Kinesis Data Streams terminology and concepts https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html | シャードごとに書き込みの上限がある。パーティションキーのハッシュで入るシャードが決まる（文中では数値を書かない） |
| バッファを長くすると、ファイルは減り、届くのは遅れる。最長は 15 分 | Set up the Firehose stream（同上） | バッファ間隔は 0〜900 秒。長くすると S3 への書き込みが減りファイルも大きくなるが、遅延は増える |
| 小さなファイルや「消す印」のファイルがたまると読み取りが遅くなる。コンパクションでまとめる | Considerations and limitations（同上）、Self-managed maintenance https://docs.aws.amazon.com/prescriptive-guidance/latest/apache-iceberg-on-aws/self-managed-maintenance.html | 書き込みのたびにスナップショット、データファイル、delete file ができ、ファイルが多いと読み取り性能に影響する。delete file を反映してまとめると、読むときの手間がなくなる |
| Glue Data Catalog は Iceberg の表を自動でコンパクションし、保持期限を過ぎたスナップショットと関連ファイルを消せる | Optimizing Iceberg tables https://docs.aws.amazon.com/glue/latest/dg/table-optimizers.html | 自動コンパクションの設定がある。スナップショット保持の設定で、古いスナップショットとそのファイルを消し、保存量を抑える |
| まとめる前のファイルも、古いスナップショットが使う間は残る | Self-managed maintenance（同上） | 明示的に期限切れにするまで、すべてのスナップショットが残り、元のデータファイルも残り続ける |
| Iceberg の表のファイルを S3 側で直接消すと、表が壊れてクエリが失敗する | Using Iceberg workloads in Amazon S3 https://docs.aws.amazon.com/prescriptive-guidance/latest/apache-iceberg-on-aws/best-practices-workloads.html | 古いファイルの削除には Iceberg の API だけを使うよう勧めている。Iceberg 以外の方法でファイルを上書きや削除すると、表の破損とクエリの失敗につながる |

ブログと今のドキュメントの違い
- なし（2026 年 11 月の記事）。

確かめきれなかった点
- S3 ライフサイクルルールを名指しした記述は見つからなかった。上のページは「Iceberg 以外の方法での削除」と書いているので、それに含まれると判断した。ルールが作成からの日数でファイルを消すことは、シナリオの選択肢の設定。
- DMS の `primary-key` の値の表記は、ページ内でゆれがある（`primary-key` / `primary-key-type`）。設定値は本文に書いていない。
- CSV を毎晩作り直す構成の短所（全件の書き直し）は、構成からの説明。
再確認: United Airlines の記事、Firehose の Iceberg の設定と考慮事項、DMS の Kinesis ターゲット、Glue のテーブル最適化（コンパクション、注意事項を含む）、Iceberg の規範ガイダンスを読み直した。バッファの選択肢を「1 分から 15 分に延ばす」とし、ほかの選択肢では 1 分であることを示した。不自然な日本語を 1 か所直した。Glue の自動コンパクションが delete file も取り込むかは、開いた Glue のページでは確かめられなかった（本文は小さなファイルをまとめるとだけ書いている）。

### `stream-event-time` How Delivery Hero rebuilt real-time ad measurement with Apache Flink（AWS Big Data Blog）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 事例：発生時刻での集計、Flink の状態での重複除去、生データの S3 保存を取り入れた | How Delivery Hero rebuilt real-time ad measurement with Apache Flink https://aws.amazon.com/blogs/big-data/how-delivery-hero-rebuilt-real-time-ad-measurement-with-apache-flink/ | 旧システムは処理した時刻で集計し、取り込みの遅れや順序の入れ替わりで結果がずれていた。新システムはイベント時刻とウォーターマークを使う。複合キーで 30 時間分の既読イベントを状態に持って重複を除く。生イベントは届いた時点で S3 に Avro で保存する |
| 処理時刻は Flink を動かすマシンの時計、イベント時刻は端末で起きた時刻 | Track events in Managed Service for Apache Flink using the DataStream API https://docs.aws.amazon.com/managed-flink/latest/java/how-time.html | Processing Time は処理を実行するマシンのシステム時刻。Event Time は各イベントが発生元のデバイスで起きた時刻 |
| 処理時刻で集計すると、Flink の処理が遅れたときにも数がずれる | Delivery Hero の記事（同上） | 処理した時刻で枠に入れていたため、取り込みが遅れたり順序が乱れたりすると結果がずれた |
| Kinesis から読んだイベントの時刻は、既定ではストリームに届いたおおよその時刻 | Maintain best practices for Managed Service for Apache Flink applications https://docs.aws.amazon.com/managed-flink/latest/java/best-practices.html | 既定のタイムスタンプは Kinesis が決めた approximate arrival time。イベント時刻を使うにはウォーターマーク戦略も要る |
| ウォーターマークを一定時間遅らせて、遅れた記録を待つ | 同上、Krones real-time production line monitoring with Amazon Managed Service for Apache Flink https://aws.amazon.com/blogs/big-data/krones-real-time-production-line-monitoring-with-amazon-managed-service-for-apache-flink/ | forBoundedOutOfOrderness は「イベント時刻 − 指定した長さ」でウォーターマークを出す。ウォーターマークはイベント時刻の進み具合を表す仕組みで、許す遅れを設定すると遅延データを待つ長さが決まる |
| 長く待つほど取りこぼしは減り、結果は遅くなる | How PostNL processes billions of IoT events with Amazon Managed Service for Apache Flink https://aws.amazon.com/blogs/big-data/how-postnl-processes-billions-of-iot-events-with-amazon-managed-service-for-apache-flink/ 、A side-by-side comparison of Apache Spark and Apache Flink for common streaming use cases https://aws.amazon.com/blogs/big-data/a-side-by-side-comparison-of-apache-spark-and-apache-flink-for-common-streaming-use-cases/ | 接続が切れた機器は記録をためて、後でまとめて送る。長く待つと出力の遅延が増える。ウォーターマークより遅いデータは無視される |
| 送信側の再試行で同じ記録が 2 件になり、シーケンス番号は別になる。記録の中に一意の ID を入れる | Handle duplicate records https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html 、Kinesis Data Streams terminology and concepts https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html | 応答を受け取れずに送り直すと、同じ中身でシーケンス番号の違う 2 件になる。厳密さが必要なら主キーを記録に埋め込み、後で重複を除く。シーケンス番号は書き込み後に Kinesis Data Streams が付ける |
| 1 件ごとに外部 DB へ問い合わせると、Flink は返事を待ち、DB に負荷が集中する。状態に持てば外部への問い合わせは不要 | Common streaming data enrichment patterns in Amazon Managed Service for Apache Flink https://aws.amazon.com/blogs/big-data/common-streaming-data-enrichment-patterns-in-amazon-managed-service-for-apache-flink/ 、Delivery Hero の記事（同上） | 同期の問い合わせは 1 件ごとに応答を待つ。外部への問い合わせは外部システムに重い読み取り負荷を生む。状態に置けば低遅延で高スループット。旧システムは重複除去のキーなどを DB に置き、1 件ごとに読み書きしていた |
| 状態に TTL を付けて、古い ID を消す | Unbounded state growth https://docs.aws.amazon.com/managed-flink/latest/java/troubleshooting-rt-stateleaks.html | TTL を設定しないと状態が増え続ける原因になる。state time-to-live で古いデータを自動で消せる |
| Flink のスナップショットはアプリの状態のバックアップで、続きから再開するためのもの。1 日に数回作る | Manage application backups using snapshots https://docs.aws.amazon.com/managed-flink/latest/java/how-snapshots.html 、best-practices（同上） | スナップショットはアプリの状態のバックアップ（Flink の savepoint）。復元すると保存した状態から処理を再開する。1 日に数回の作成を勧めている |
| Kinesis Data Streams の保持期間は既定で 24 時間。延ばすと追加料金 | Change the data retention period https://docs.aws.amazon.com/streams/latest/dev/kinesis-extended-retention.html | 既定は 24 時間、最大 365 日。24 時間を超える設定には追加料金がかかる |
| 元の記録を読み直して、対象の期間を集計し直せる | Delivery Hero の記事（同上） | ロジックの誤りが見つかると、元の入力から対象の期間を再処理し、同じ結果を得られる |

ブログと今のドキュメントの違い
- なし（2026 年 9 月の記事）。

確かめきれなかった点
- 「イベント時刻なら読み直しても同じ時間帯に入る」「処理時刻なら今の時間帯に入る」は、時刻の定義からの説明。記事は「決定論的に再処理する」とだけ書いている。
- 集計 DB の自動バックアップとスナップショットに 1 件ごとの記録がないことは、シナリオの設定（集計 DB には合計だけが入る）による。
- 事例の重複除去の期間（30 時間）と違い、ここでは 1 日とした（創作）。
再確認: Delivery Hero の記事、Flink の時刻の説明、スナップショット、Kinesis の重複レコードのページを読み直した。やり直しの合格文から「正しく」を外した（届いた時刻で集計する構成でも表示され、注意の解説と食い違うため）。保持期間、TTL、ウォーターマークのページは開き直していない。

### `usage-metering` Build a fault-tolerant, serverless data aggregation pipeline with exactly-once processing（AWS Database Blog）

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| もとの構成：Kinesis Data Streams、Lambda、DynamoDB で重複なく集計する。題材は金融取引のリスク | Build a fault-tolerant, serverless data aggregation pipeline with exactly-once processing https://aws.amazon.com/blogs/database/build-a-fault-tolerant-serverless-data-aggregation-pipeline-with-exactly-once-processing/ | 条件付きの書き込みで重複と順序の乱れを防ぎ、複数の Lambda 関数で先に集計してから、1 つの DynamoDB トランザクションで合計に足す。バッチのハッシュを重複の判定に使う。題材は取引のリスク値の集計 |
| 利用記録は API の処理から切り離して集計側へ渡す。同期の結合だと、集計側の失敗が API に広がる | REL04-BP02 Implement loosely coupled dependencies https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_loosely_coupled_system.html 、Building a Third-Party SaaS Metering and Billing Integration on AWS https://aws.amazon.com/blogs/apn/building-a-third-party-saas-metering-and-billing-integration-on-aws/ | すぐに応答が要らないやり取りは非同期が向く。間に SQS や Kinesis などの耐久性のある層を置く。疎結合は 1 つの部品の障害をほかへ広げない。SaaS の記事でも、アプリは請求イベントを発行するだけで、集計は別の仕組みが行う |
| Kinesis Data Streams は保持期間の間レコードを残し、後から読める | Change the data retention period https://docs.aws.amazon.com/streams/latest/dev/kinesis-extended-retention.html | 既定で 24 時間保存し、最大 365 日まで延ばせる |
| 同じ記録が 2 回処理されることがある。Lambda のイベントソースマッピングは少なくとも 1 回の処理 | Using Lambda to process records from Amazon Kinesis Data Streams https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html 、Handle duplicate records https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html | 各イベントを少なくとも 1 回処理し、重複が起こりうるので、コードをべき等にするよう強く勧めている。送信側の再試行でも同じ中身の 2 件ができる。主キーを記録に埋め込み、後で重複を除く |
| ID は記録を作る側が付ける。受け取る側で付けると見分けられない | REL04-BP04 Make mutating operations idempotent https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html | トークンはクライアントや発行側が作ってリクエストやメッセージに含める。受け取る側は、受け取ったトークンを記録して重複を無視する |
| 条件付き書き込みで、同じキーがない場合だけ書く。2 回目は失敗する | Working with items and attributes in DynamoDB https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html | 同じプライマリキーの項目がない場合だけ PutItem を成功させる例がある。条件を満たさない書き込みはエラー（ConditionalCheckFailedException）になる |
| UpdateItem での加算（アトミックカウンター）はやり直すと 2 回足されることがある | 同上 | 更新はべき等ではなく、失敗時に再試行すると 2 回更新するおそれがある。数え過ぎや数え漏れが許されない用途には適さない |
| 1 つの項目への書き込みは分散できず、上限を超えるとスロットリングされる | DynamoDB burst and adaptive capacity https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html | 1 パーティションは毎秒 1,000 書き込みを超えるとスロットリングが起きる。1 つの項目にアクセスが集中しても、出せるのは 1 パーティションの上限（1,000 WCU）まで。文中では数値を書かず、問題文で「1 テナントで 1 秒に数千件」とした |
| 加算と処理済みの印を 1 つのトランザクションで書く。両方書かれるか、両方書かれない。印がすでにあれば取り消される | Amazon DynamoDB Transactions: How it works https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html | TransactWriteItems はすべて成功するか、すべて成功しないか。Put と Update に条件を付けられる。1 つでも条件を満たさないとトランザクション全体が取り消される |

ブログと今のドキュメントの違い
- ブログは、合計への加算が 2 回適用されるのを防ぐために ClientRequestToken を使う。このトークンが有効なのは 10 分間なので、ここでは期間に左右されない「処理済みの印」を条件付きで同じトランザクションに書く形に変えた（印に条件付き書き込みを使う考え方は、ブログの前段の処理と同じ）。

確かめきれなかった点
- 「夜間に全件を読むと、月末に近づくほど読み取り量と費用が増える」は、読む件数が増えることからの説明。
- 「受け取るたびに UUID を作ると条件がいつも成り立つ」は、UUID が毎回変わることからの説明。REL04-BP04 は発行側がトークンを作るとだけ書いている。
- 利用記録をキーごとに分けて保存すれば書き込みが分散する、とは本文に書いていない。
再確認: もとの記事、DynamoDB のバーストとアダプティブキャパシティ、項目の操作（アトミックカウンター）、Lambda と Kinesis のページを読み直した。シナリオの変更はなし。REL04-BP02、REL04-BP04、トランザクションのページは開き直していない。

### `infer-heavy` Amazon SageMaker AI の推論オプション

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| リアルタイム推論は低レイテンシー向けの常設エンドポイント。通常の応答は 60 秒、ペイロードは 25 MB まで | [Inference options in Amazon SageMaker AI](https://docs.aws.amazon.com/sagemaker/latest/dg/deploy-model-options.html)、[InvokeEndpoint](https://docs.aws.amazon.com/sagemaker/latest/APIReference/API_runtime_InvokeEndpoint.html) | 「25 MB」「通常の応答は 60 秒、ストリーミングの応答は 8 分」。InvokeEndpoint でもコンテナは 60 秒以内に応答する必要がある |
| サーバーレス推論は 60 秒、4 MB まで。使った分だけの料金で、断続的なトラフィック向け | 同上（deploy-model-options） | 「4 MB」「60 秒」「アイドル時間には払わない」 |
| サーバーレス推論は GPU を使えず、依頼がなければ 0 になり、需要に応じてコンピューティングを起動する | [Deploy models with Amazon SageMaker Serverless Inference](https://docs.aws.amazon.com/sagemaker/latest/dg/serverless-endpoints.html)、[Supported features](https://docs.aws.amazon.com/sagemaker/latest/dg/model-deploy-feature-matrix.html) | サポートされない機能の一覧に GPU がある。リクエストがない間は 0 までスケールダウンする。機能表でもサーバーレスの GPU 欄は空欄、リアルタイム・バッチ・非同期は対応 |
| バッチ変換は、先にそろった大量のデータをオフラインで処理する方式。結果は S3 に保存される | deploy-model-options、[Batch transform for inference with Amazon SageMaker AI](https://docs.aws.amazon.com/sagemaker/latest/dg/batch-transform.html) | 「データが事前に利用可能」「常設のエンドポイントが不要」「GB 単位、処理時間は何日にも及ぶ」。出力は指定した S3 の場所 |
| バッチ変換のインスタンスはジョブの開始時に起動する | batch-transform.html | ジョブが始まると SageMaker AI がコンピューティングインスタンスを起動し、処理を分配する |
| バッチ変換ジョブの状態の変化は EventBridge に送られる | [Events that Amazon SageMaker AI sends to Amazon EventBridge](https://docs.aws.amazon.com/sagemaker/latest/dg/automating-sagemaker-with-eventbridge.html) | SageMaker Transform Job State Change。失敗時は FailureReason を含む |
| 非同期推論は依頼をキューに入れる。1 GB、1 時間まで。入力は S3 に置いて場所を渡し、結果は S3 に保存される | [Asynchronous inference](https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference.html) | 同じ内容。応答には ID と出力の場所だけが入る |
| 依頼ごとに処理したいなら非同期、まとめて処理したいならバッチ変換 | [Model Hosting FAQs](https://docs.aws.amazon.com/sagemaker/latest/dg/hosting-faqs.html) | 非同期推論は「届いた順に処理する必要がある」大きなペイロードや長い処理に向く。まとめて処理するならバッチ変換 |
| 0 台の間に届いた依頼はキューで待つ。ApproximateBacklogSizePerInstance を目標値に保つ。HasBacklogWithoutCapacity のアラームで 0 台から起動する。ないと、待ちが目標値を超えるまで 0 台のまま | [Autoscale an asynchronous endpoint](https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference-autoscale.html) | MinCapacity を 0 にする例、ターゲット追跡の指標、任意のステップスケーリングの説明がそのまま載っている |
| キューで待てるのは最長 6 時間 | [invoke-endpoint-async](https://docs.aws.amazon.com/cli/latest/reference/sagemaker-runtime/invoke-endpoint-async.html) | request-ttl-seconds の既定値は 21,600 秒（6 時間）で、上限も 21,600 秒。超えると期限切れになる |
| 時刻で台数の範囲を変えられる | [PutScheduledAction](https://docs.aws.amazon.com/autoscaling/application/APIReference/API_PutScheduledAction.html) | sagemaker:variant:DesiredInstanceCount が対象にあり、cron などで最小と最大の容量を変える |
| リアルタイム推論でも推論コンポーネントを使えば 0 台にできるが、起動までの呼び出しはエラーになる | [Scale an endpoint to zero instances](https://docs.aws.amazon.com/sagemaker/latest/dg/endpoint-auto-scaling-zero-instances.html) | 推論コンポーネントがあるエンドポイントだけが対象。起動には数分かかり、その間の呼び出しはエラー |
| 非同期推論は成功と失敗を SNS トピックへ通知できる。S3 を繰り返し確認する方法もある | [Check prediction results](https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference-check-predictions.html)、[Create an Endpoint Configuration](https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference-create-endpoint-create-endpoint-config.html) | SuccessTopic と ErrorTopic。S3 の出力を繰り返し読みに行くコード例もある |

learnMore と source の日本語版・英語版は両方開き、ページの見出しがリンクの題名と合うことを確かめた（非同期推論、非同期エンドポイントをオートスケールする、予測結果をチェックする、Amazon SageMaker AI の推論オプション）。

ブログと今のドキュメントの違い: なし（ドキュメントだけを使った）。非同期推論のページは「ほかのホスト方式と違って 0 台にできる」と書くが、別のページではリアルタイムのエンドポイントも推論コンポーネントを使えば 0 台にできるため、両方に合う書き方にした。

確かめきれなかった点:
- バッチ変換で数百 MB のファイルを 1 件として渡すときの分割やストリーミングの設定は、省略した。
- 「あとで自分から見に来る使い方なら問い合わせで足りる」は long-report の正解と合わせるための説明で、特定のページの記述ではない。
- 「画面を閉じると接続や問い合わせが止まる」は一般的な Web アプリの動きで、AWS のページの記述ではない。
- 依頼の集中を 1 時間以内にさばけるかは、最大台数とクォータによる（この問題では十分とした）。

再確認: Inference options、Autoscale an asynchronous endpoint、Scale an endpoint to zero instances、メンテナンス中のサービスの一覧を読み直し、上限と 0 台からの起動の説明が今も正しいことを確かめた。題名の「数分」を本文に合わせて「10 分」にした。問い合わせ（ポーリング）の「なぜ」を、問い合わせを正解とする long-report と矛盾しない説明に変えた。文言を 2 か所直した。

### `llm-cost` Effective cost optimization strategies for Amazon Bedrock

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| モデルの選び方、プロンプトキャッシュ、バッチ推論を取り上げた | [Effective cost optimization strategies for Amazon Bedrock](https://aws.amazon.com/blogs/machine-learning/effective-cost-optimization-strategies-for-amazon-bedrock/)（2025-06-10） | 最大のモデルがいつも必要とは限らない、同じ文脈を繰り返すときはキャッシュ、すぐに返事が要らない処理はバッチへ、と勧めている |
| バッチ推論は S3 のファイルで多数のプロンプトを渡し、非同期で実行して結果を S3 に出す | [Process multiple prompts with batch inference](https://docs.aws.amazon.com/bedrock/latest/userguide/batch-inference.html) | 同じ内容 |
| バッチ推論はオンデマンドより安い。大量で急がない処理向け。空いた容量で動き、完了は保証されない | [Capacity and Performance](https://docs.aws.amazon.com/bedrock/latest/userguide/capacity-limits-cost-optimization.html)、上のブログ | 急がない大量処理向けで、オンデマンドより安い。オンデマンドが優先され、ジョブの完了は保証されない。タイムアウトは既定 24 時間、最長 168 時間。ブログは「一部のモデルで」とするので、「対応するモデルの場合」とした |
| オンデマンドで同時に送りすぎるとスロットリングされることがある | Capacity and Performance、[Quotas for Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas.html) | オンデマンドの各ティアにスロットリングのリスクがある。推論はトークン数などのクォータで制御される |
| Reserved Tier は 1 か月または 3 か月の契約で、安定した大量の処理に向く。使わない時間の分も払う | Capacity and Performance、[Service tiers for optimizing performance and cost](https://docs.aws.amazon.com/bedrock/latest/userguide/service-tiers-inference.html) | 「一貫して大量の処理」向け。契約期間は 1 か月か 3 か月。1 分あたり 1,000 トークンの処理量ごとに固定の料金で、月ごとに請求される |
| 指定しなければ Standard ティアで処理される。待てる処理には割引のある Flex ティアもある | [Service tiers for optimizing performance and cost](https://docs.aws.amazon.com/bedrock/latest/userguide/service-tiers-inference.html) | service_tier を省くと Standard になる。Flex は長い処理時間を許せるワークロード（内容の要約など）向けで、割引がある |
| 1 つの文書への質問なら全文を渡す方法が使え、多くの文書から探すなら RAG が向く | [Generative AI options for querying custom documents](https://docs.aws.amazon.com/prescriptive-guidance/latest/retrieval-augmented-generation-options/options.html) | 文書をプロンプトに渡す方法は 1 つの文書への質問に向き、複数の文書にはうまく合わない |
| プロンプトキャッシュは、先頭からチェックポイントまでが同じときに効く。先頭が変わると外れる。変わらない内容を前、変わる内容を後ろに置く | [Prompt caching for faster model inference](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html) | 接頭辞の変更はキャッシュミスになる。変わらない内容を先に置き、その後ろにチェックポイントを置く |
| キャッシュの読み取りは通常の入力より安い。書き込みはモデルによって通常より高い。応答も速くなる。有効期間は当たるたびに延びる | 同上、[GENCOST03-BP03](https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/gencost03-bp03.html) | キャッシュしたトークンは割引の料金。書き込みは未キャッシュの入力より高い場合がある。TTL はヒットのたびに戻る |
| 用途ごとに必要な基準を決め、満たす中から最も費用対効果の高いモデルを選ぶ。小さいモデルから試す。簡単な処理は小さいモデルへ | [GENCOST01-BP01](https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/gencost01-bp01.html) | 最低限の性能要件を決め、満たすモデルを挙げ、最も費用対効果の高いものを選ぶ。許容の基準は用途で変わる |
| 使わない部分を削れば入力トークンが減る | 上のブログ | 不要な文脈や繰り返しを除いてトークンを減らす。必要な情報まで削ることは勧めていない |

learnMore: prompt-caching と batch-inference は日本語版の見出しを確かめた（「モデル推論を高速化するためのプロンプトキャッシュ」「バッチ推論を使用して複数のプロンプトを処理する」）。GENCOST01-BP01 は ja_jp の URL でも英語の本文なので（英語）と付けた。

ブログと今のドキュメントの違い:
- 容量の契約は、ブログでは Provisioned Throughput、今のドキュメントの容量のページでは Reserved Tier。今のページに合わせた。
- キャッシュの有効期間は、ブログでは 5 分。今のドキュメントではモデルによって違うので、時間は書いていない。

確かめきれなかった点:
- 一部のモデルは、指定しなくても自動（暗黙的）にキャッシュが働くことがある。「毎回全文」は「キャッシュを使いません」と明記した。
- 急がない処理には Flex ティアという選び方もある。選択肢には入れず、オンデマンドの選択肢を Standard ティアと明記し、「なぜ」で Flex に触れた。
- 「小型では難しい質問に失敗した」「要約は小型で足りた」は、この問題の設定。

再確認: Capacity and Performance、Service tiers、Prompt caching、もとのブログ、Generative AI options for querying custom documents を読み直した。Flex ティアは要約にも勧められていて、「オンデマンド」だけでは誤りと言い切れないため、選択肢を Standard ティアに限定した。規程集は 1 冊と明記し、RAG を正解とする rag-support との違いを「なぜ」に足した。料金の説明を入力の料金に限り、難しい質問の例と、利用者と質問の増え方の書き方を直した。

### `model-release` MLREL04-BP02 Use an appropriate deployment and testing strategy

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| デプロイ方法の使い分け。シャドーは利用者に影響を与えずに新しいモデルを試す。影響の大きい用途に向く | [MLREL04-BP02](https://docs.aws.amazon.com/wellarchitected/latest/machine-learning-lens/mlrel04-bp02.html) | 新しいモデルを本番と並べて動かし、その予測は使わない。不正検知のような用途ではカナリアやシャドーを検討する。モデルレジストリで系統、承認状態、デプロイの履歴を管理する |
| シャドーテストは入力の写しを新しい版へ送り、利用者に返すのは本番の版の応答だけ。新しい版の応答は記録して比べられる | [Shadow tests](https://docs.aws.amazon.com/sagemaker/latest/dg/shadow-tests.html)、[Validation of models in production](https://docs.aws.amazon.com/sagemaker/latest/dg/model-validation.html) | 同じ内容。応答は破棄か記録を選べる |
| A/B テストでは、各リクエストがどちらか 1 つの版に送られ、その応答が呼び出し元に返る | Validation of models in production | 同じ内容 |
| A/B テストは結果がすぐ返る場合に、シャドーは結果がすぐ返らない場合に向く。シャドーは別のインスタンスで動く | [MLOps deployment best practices…](https://aws.amazon.com/blogs/machine-learning/mlops-deployment-best-practices-for-real-time-inference-model-serving-endpoints-with-amazon-sagemaker/)（2023-02-21） | A/B はモデルの出力を業務の指標に直接結び付けられる場合、シャドーはその閉じたフィードバックがない場合に使う |
| カナリアは一部のトラフィックで試し、待機期間に CloudWatch アラームが鳴らなければ残りを移す。例に挙がる指標はエラーと遅延 | [Use canary traffic shifting](https://docs.aws.amazon.com/sagemaker/latest/dg/deployment-guardrails-blue-green-canary.html)、[Auto-Rollback Configuration and Monitoring](https://docs.aws.amazon.com/sagemaker/latest/dg/deployment-guardrails-configuration.html) | アラームが鳴るとロールバック、鳴らなければ全部を移す。例は Invocation4XXErrors、Invocation5XXErrors、ModelLatency |
| モデルレジストリは版、評価などのメタデータ、承認状態を管理する | [Model Registration Deployment with Model Registry](https://docs.aws.amazon.com/sagemaker/latest/dg/model-registry.html)、[Update the Details of a Model Version](https://docs.aws.amazon.com/sagemaker/latest/dg/model-registry-details.html) | 版の管理、学習の指標などのメタデータ、系統、承認状態、CI/CD。アクティビティに承認状態の変更が残る |
| 承認状態を変えると CI/CD が配置する。Rejected に変えると、承認済みの前の版を配置するようにできる | [Update the Approval Status of a Model](https://docs.aws.amazon.com/sagemaker/latest/dg/model-registry-approve.html) | PendingManualApproval から Approved で配置を開始。Approved から Rejected で、Approved の最新版を配置する（SageMaker AI のプロジェクトテンプレートの動き）。そのため why は「するようにしてありました」とした |
| CPU、エラー、遅延はエンドポイントの動きを示す指標で、予測の正しさは含まない | [Amazon SageMaker AI metrics in Amazon CloudWatch](https://docs.aws.amazon.com/sagemaker/latest/dg/monitoring-cloudwatch.html) | Invocation4XXErrors、Invocation5XXErrors、ModelLatency、CPUUtilization など。精度の指標は一覧にない |
| データドリフトは、入力の統計的な性質が学習時から変わること。分布を基準と比べ、しきい値を超えたら CloudWatch アラームで知らせる | [MLPERF06-BP03 Evaluate data drift](https://docs.aws.amazon.com/wellarchitected/latest/machine-learning-lens/mlperf06-bp03.html) | PSI などの指標で差を測り、しきい値とアラームを設定し、必要に応じて再学習する |
| ずれの測定は入力だけでできる。精度の計算には正解が必要 | [Amazon SageMaker Model Monitor availability change](https://docs.aws.amazon.com/sagemaker/latest/dg/model-monitor-availability-change.html) | 特徴量ごとの PSI などでドリフトを検出する。モデルの品質の指標は、正解が手に入ったときに計算して CloudWatch に発行する |

learnMore: model-validation、model-registry-approve、model-monitor-availability-change は日本語版の見出しを確かめた。Machine Learning Lens の 2 ページは ja_jp の URL でも英語の本文なので、（英語）と付けた。

ブログと今のドキュメントの違い:
- MLPERF06-BP03 と MLREL04-BP02 は Model Monitor と Clarify を勧めているが、どちらも新規の利用者には提供されていない（メンテナンス中のサービスの一覧でも 2026-06-30 に告知）。選択肢には名前を出さず、代わりの方法を示すページを learnMore に入れた。

確かめきれなかった点:
- シャドーテストの記録を数週間後の正解と突き合わせる作業は、自分で作る前提。専用の機能があるとは書いていない。
- チャットの承認や手元からの配置が困る理由は一般的な考え方で、特定のページの記述ではない。

再確認: MLREL04-BP02、Update the Approval Status of a Model、Shadow tests、Model Monitor availability change、メンテナンス中のサービスの一覧を読み直した。シャドーテストとモデルレジストリに提供終了の告知はなく、変更した箇所はない。

### `agent-approval` Build human-in-the-loop multi-agent workflows with Amazon Bedrock AgentCore

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| source.note: Amazon Finance Technology、銀行口座の開設手続き、取り消せない操作だけを人が承認、待つ間は実行を残さない | [Build human-in-the-loop multi-agent workflows with Amazon Bedrock AgentCore](https://aws.amazon.com/blogs/machine-learning/build-human-in-the-loop-multi-agent-workflows-with-amazon-bedrock-agentcore/)（2026-12-15） | 銀行への書類提出と口座の正式な記録の更新という 2 つの取り消せない操作だけを担当者が承認する。待っている項目は DynamoDB に残り、実行は開いたままにしない。人の関わり方は間違いの代償で決める |
| エージェントが読んだ書類に仕込まれた指示が、動作を変えることがある（間接プロンプトインジェクション） | [AGENTSEC08-BP01](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentsec08-bp01.html) | 取得した内容もコンテキストの一部になり、埋め込まれた指示は直接の入力と同じくらい動作に影響する |
| プロンプトの禁止事項には守らせる力がない。モデルの判断は確率的。必ず守らせる制御はエージェントの推論の外に置く。重大な操作は人が最終判断。承認が多すぎると反射的に承認するようになる | [Four security principles for agentic AI systems](https://aws.amazon.com/blogs/security/four-security-principles-for-agentic-ai-systems/)（2026-04-02） | LLM は確率的な推論エンジンで、セキュリティを強制する仕組みではない。推論ループの外の決定的な制御を使う。すべてに承認を求めると、承認は反射的になる |
| 見張り役の AI も同じ書類にだまされることがある | [AGENTSEC04-BP02 Human-in-the-loop for critical decisions](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentsec04-bp02.html) | リスクの分類を、評価対象と同じ信頼できない内容に触れる LLM に任せてはいけない。決定的なロジックで行う |
| AgentCore Gateway を通る呼び出しは、エージェントのコードの外で Cedar のポリシーと照合される。許可したものだけが通る | [Policy in Amazon Bedrock AgentCore](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy.html)、[Core concepts](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-core-concepts.html) | エージェントの実装に関係なく一貫した決定的な適用。既定は拒否、forbid が優先。ポリシーは「誰が、どのツールを、どのゲートウェイで、どの条件で」を書く（提出ツールを承認後の処理だけに許すのは、この「誰が」による） |
| ツールの呼び出しは実行前にポリシーで認可する。エージェント自身の判断に頼るのは避けるべき例 | [AGENTSEC02-BP01](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentsec02-bp01.html) | 同じ内容。影響の大きいツールには人の承認を挟む |
| 操作を影響の大きさと取り消せるかどうかで分け、取り消せない操作だけ承認。期限を決め、別の承認者か安全な側へ | [AGENTREL02-BP05](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentrel02-bp05.html)、AGENTSEC04-BP02 | 自律、通知、承認の 3 段階。一律の確認は避けるべき例。返事がないときは別の承認者へ回すか、安全な既定（通常は操作を止める） |
| AgentCore Runtime のセッションは microVM で最長 8 時間、Instances で最長 14 日。メモリの状態はセッションと一緒に消える | [Use isolated sessions for agents](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html) | 同じ内容。停止後も残すには、セッションストレージや AgentCore Memory などを使う |
| Step Functions のコールバックは、人の承認を最長 1 年待てる | [Discover service integration patterns in Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html) | タスクトークンが返るまで、実行の上限である 1 年まで待てる |

learnMore: Agentic AI Lens の 2 ページは、ja_jp の URL でも英語の本文が表示される（見出しは英語版と同じ）。題名に（英語）と付けた。policy.html は日本語版がある（見出し「Amazon Bedrock AgentCore のポリシー: エージェントのインタラクションを制御する」）。

ブログと今のドキュメントの違い:
- 割り当てでは承認者の不在は 1 週間だったが、Instances のセッションは最長 14 日続くので、どちらでも成り立つ 3 週間にした。
- ブログの事例がゲートウェイの Policy で提出を止めているとは書かれていない。ツール呼び出しの判定は Agentic AI Lens に基づくと note に書いた。

確かめきれなかった点:
- 「見張り役が今回は見逃した」「承認の中身を見なくなって提出の確認も甘くなる」は、上の記述から作った場面で、必ずそうなるわけではない。
- AWS Summit Japan 2026 のアーキテクチャ道場には、問題の中で触れていない。

再確認: もとのブログ、Use isolated sessions for agents、AgentCore の Policy の Core concepts、AGENTREL02-BP05 を読み直し、note、セッションの寿命、ポリシーの判定の単位、期限切れの扱いが今も正しいことを確かめた。事実の変更はなく、日本語を 3 か所直した。AGENTSEC04-BP02 と Four security principles も確かめた。

### `s3-tiering` How AppsFlyer reduced its data lake cost with Amazon S3 Intelligent-Tiering

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| AppsFlyer は 30 日で Standard-IA へ移すルールをやめ、Intelligent-Tiering に切り替えた（`source.note`） | [How AppsFlyer reduced its data lake cost with Amazon S3 Intelligent-Tiering](https://aws.amazon.com/blogs/storage/how-appsflyer-reduced-its-data-lake-cost-with-amazon-s3-intelligent-tiering/) | GDPR の削除依頼で古いデータの読み取りが増え、Standard-IA の取り出し料金に上限がなくなった。取り出し料金のない Intelligent-Tiering に移した |
| Standard-IA は保存料金が低く、読むたびに取り出し料金がかかる。月 1 回ほどしか読まないデータ向け | [Understanding and managing Amazon S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html) | 長く置き、たまに（月 1 回）読むデータ向け。GB ごとの取り出し料金がかかる |
| S3 Standard には取り出し料金がない | 同上 | 比較表で、取り出し料金の記載があるのは IA と Glacier の各クラス |
| Intelligent-Tiering は、読まれ方が分からない、または変わるデータ向け。取り出し料金はなく、オブジェクトごとの監視料金がかかる | 同上 | 読まれ方が不明または変化するデータの費用を抑えるのに理想的なクラス。取り出し料金なし、監視と自動化の料金あり |
| 30 日続けて読まれないと低頻度の階層へ、90 日でさらに低い階層へ移り、読まれると高頻度の階層へ戻る。どれもすぐ読める | [How S3 Intelligent-Tiering works](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intelligent-tiering-overview.html) | 30 日で Infrequent Access、90 日で Archive Instant Access。アクセスすると Frequent Access へ自動で戻る。ミリ秒で読める。時間のかかるアーカイブ階層は任意で有効にする |
| 128 KB 未満のオブジェクトは自動で移らない（そのため、題材を数 MB 以上のファイルにした） | 同上 | 128 KB 未満は監視されず、常に Frequent Access の階層に置かれる |
| Deep Archive は復元してからでないと読めず、時間単位で待つ。低い料金で長期に保存するためのクラス | Understanding and managing Amazon S3 storage classes（上記） | 低コストの長期保存とアーカイブ向け。先に復元が必要で、リアルタイムには読めない。年 1 回も読まず、取り出しに数時間かかるデータ向け |
| Glacier Instant Retrieval は復元が要らず、ミリ秒で読める。取り出し料金がある | 同上 | 四半期に 1 回ほど読むアーカイブ向けで、ミリ秒でアクセスできる |
| ログを 90 日で Glacier Instant Retrieval へ移し、約 5 年で削除する | [Reducing petabyte-scale S3 storage costs with evidence-based lifecycle rules](https://aws.amazon.com/blogs/storage/reducing-petabyte-scale-s3-storage-costs-with-evidence-based-lifecycle-rules/) | 90 日を過ぎたログの読み取りがごくわずかだったため、90 日で移し、1,825 日で削除するルールにした。ミリ秒で読めることが条件だった |
| 読まれ方を測ってから日数を決める。1〜2 日の結果では判断せず、30 日以上観察する | 同上、[Amazon S3 analytics – Storage Class Analysis](https://docs.aws.amazon.com/AmazonS3/latest/userguide/analytics-storage-class.html) | 最初の 24〜48 時間の結果で動かないよう注意し、45 日を超えて観察した。分析は、作成からの日数の区分ごとに、30 日以上の読み取りを観察する |

**ブログと今のドキュメントの違い**

- AppsFlyer の記事（2020 年）では Intelligent-Tiering の階層は 2 つです。今は、90 日読まれないデータが移る Archive Instant Access が加わっています。本文は今のドキュメントに合わせました。

**確かめきれなかった点**

- ストレージクラス分析が推奨を出すのは、Standard から Standard-IA への移行だけです。Glacier Instant Retrieval への日数を決めるのに使うのは、ログの記事の方法です。選択肢では「S3 の分析機能」とだけ書き、推奨が出るとは書いていません。
- クラスごとの保存料金の順位は、ストレージクラスのページには書かれていません。料金表も開いていないため、Deep Archive は「保存料金の低い長期アーカイブ用のクラス」とだけ書きました。コスト指数は当サイトの相対的な目安です。
- 取り出し料金が節約分を上回るかどうかは読む量によるため、「大きくなることがあります」と書きました。
- ゲージと「3 倍」などの数値は当サイトの設定です。
再確認: AppsFlyer の記事、ライフサイクルルールの記事、ストレージクラスの一覧、ストレージクラス分析のページを読み直し、記述と合うことを確かめた。「2 日間測る」の解説の日本語を自然な形に直した。Intelligent-Tiering の階層はストレージクラスの一覧で確かめた。

### `golden-image` OPS05-BP05 Perform patch management

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| 変更しないサーバーを優先し、修正済みのイメージから起動し直す。置き換えられないサーバーではその場での適用が選択肢になる（`source.note`、選択肢、3 日後の攻撃） | [OPS05-BP05 Perform patch management](https://docs.aws.amazon.com/wellarchitected/latest/framework/ops_dev_integ_patch_mgmt.html) | イミュータブルな基盤で、正常と確かめた状態をデプロイするのが望ましい。できない場合は、その場での適用が残る手段。イメージのパイプラインには EC2 Image Builder、管理対象のシステムには Patch Manager を挙げている |
| Image Builder は、修正を含むイメージを自動で作り、テストしてから配布する | [What is Image Builder?](https://docs.aws.amazon.com/imagebuilder/latest/userguide/what-is-image-builder.html) | パイプラインで更新と OS の修正を自動化できる。設定したテストがすべて成功したときだけ配布する |
| 同じイメージから起動した台は同じ中身になる。起動時に外部の配布元へつながらないと、増やした台が働けない | [Create immutable servers using EC2 Image Builder and AWS CodePipeline](https://aws.amazon.com/blogs/mt/create-immutable-servers-using-ec2-image-builder-aws-codepipeline/) | イミュータブルに扱うインスタンスは常に AMI の正確な複製になる。例として、販売キャンペーン中に外部の Yum リポジトリへ届かず、新しい台が稼働しなかった話を載せている |
| イメージに入れておくと起動が速くなる。起動時の大きなダウンロードはスケーリングを遅くする | [Prebaking vs. bootstrapping AMIs](https://docs.aws.amazon.com/whitepapers/latest/overview-deployment-options/prebaking-vs.-bootstrapping-amis.html) | 起動時の導入は、依存関係やダウンロードが大きいとデプロイとスケーリングを遅くする。AMI に組み込むと起動から稼働までが速くなる |
| Auto Scaling が起動する台は、起動テンプレートのイメージから作られる。テンプレートを更新しても、動いている台は変わらない | [UpdateAutoScalingGroup](https://docs.aws.amazon.com/autoscaling/ec2/APIReference/API_UpdateAutoScalingGroup.html)、[Updating AMIs for Auto Scaling groups](https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-walk-patch-windows-ami-autoscaling.html) | 新しいインスタンスだけが新しい設定になり、既存のものは起動したときの設定で動き続ける。修正済みの AMI をグループに設定する手順では、既存の台を終了するか、自然な増減を待つ方法を挙げている |
| 一部で止めて確認できる（チェックポイント）。全台を一度に置き換える設定もできる | [How an instance refresh works in an Auto Scaling group](https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-overview.html) | チェックポイントで指定した時間だけ止まり、問題があれば取り消しやロールバックができる。最小正常率を 0% にすると全台を一度に置き換える |
| CloudWatch アラームが ALARM 状態になると、自動で前の設定に戻せる | [Undo changes with a manual or auto rollback](https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html) | 自動ロールバックを有効にし、アラームを指定すると、ALARM 状態で展開済みの分を更新前の設定に戻す。戻せるのは進行中の更新だけ |
| 事前のテストで見つからない不具合もあるので、一部から始める | 同上、How an instance refresh works（上記） | チェックポイントで展開を確かめ、問題があれば戻す使い方を説明している |
| インスタンスを終了すると、ルートボリュームは既定で削除される | [Preserve data when an instance is terminated](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/preserving-volumes-on-termination.html) | 起動時に付けたルートボリュームの既定は「削除」。設定で変えられる |
| スナップショットに残るのは、取った時点までのデータ | [CreateSnapshot](https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_CreateSnapshot.html) | コマンドを出した時点でボリュームに書き込まれていたデータだけが含まれる |

**ブログと今のドキュメントの違い**

- イミュータブルなサーバーの記事（2021 年）は CloudFormation のローリング更新を使っています。ここでは、チェックポイントと自動ロールバックのある今の「インスタンスの更新」を使いました。

**確かめきれなかった点**

- 「前の設定で起動し直しても、スクリプトがまた最新版を取り込む」は、選択肢の「毎回最新版を入れる」という設定からの当てはめです。バージョンを固定するスクリプトなら起きません。
- ロールバックには、番号で指定した起動テンプレートのバージョンなどの条件があります。本文では触れていません。
- 通過率（全台同時で 50% など）と「3 日以内」は当サイトの設定です。

再確認: OPS05-BP05、インスタンスの更新の概要とロールバック、Updating AMIs for Auto Scaling groups（日本語版）、イミュータブルなサーバーの記事を読み直した。本文の変更なし。

### `alarm-noise` Alarming on SLOs in Amazon Search with CloudWatch Application Signals – Part 1

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| Amazon の商品検索のチームが、SLO のバーンレートを長短 2 つの期間で見る考え方を説明した（`source.note`） | [Alarming on SLOs in Amazon Search with CloudWatch Application Signals – Part 1](https://aws.amazon.com/blogs/mt/alarming-on-slos-in-amazon-search-with-cloudwatch-application-signals-part-1/) | 商品検索は 40 を超えるバックエンドのサービスからなる。しきい値とデータポイント数で決める従来のアラームの弱点を挙げ、バーンレートと長短 2 つの期間を組み合わせる方法を説明している |
| 深夜のボットによる短いエラーの増加は、自然に収まっても担当者を呼び出してしまう | 同上 | 深夜の検知されていないボットのアクセスによるエラーの急増と、自然に回復しても呼び出される例を「対応のしようがないアラーム」として挙げている |
| エラーバジェットは許される失敗の量。バーンレートはそれを使う速さで、1 なら期間の終わりに使い切る | 同上、[Service level objectives (SLOs)](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-ServiceLevelObjectives.html) | リクエストベースの SLO では、目標を満たしたまま許される非準拠のリクエストの量。バーンレートは消費の速さを目標との比で示す。1 は期間ちょうどで使い切る |
| 短い期間だけでは、小さな乱れでもアラームが出ることがある | ブログ（同上） | 5 分の期間だけだと、SLO を脅かさない出来事でも鳴る |
| 長い期間だけでは、復旧してもなかなか元に戻らず、次の障害が隠れる | ブログ（同上） | 1 時間の期間だけだと、戻るまで 1 時間以上かかり、新しい障害が隠れることがある |
| 長い期間と短い期間の両方を超えたときだけ知らせる。短い期間は「今も続いているか」を確かめる | Service level objectives (SLOs)（上記） | 長い期間と、その 1/12 の短い期間のバーンレートを複合アラームで組み合わせると、今も続いている状況だけで知らせを受けられる。例は 1 時間と 5 分 |
| 大きな障害なら、長い期間の値でも期間の終わりを待たずにしきい値を超える | ブログ（同上） | 深刻な障害では、予算の消費がしきい値を超えた時点ですぐに鳴る。10% が失敗すると 99.9% の目標ではバーンレートは 100 |
| アラームは状態が変わったときに通知する | [Using Amazon CloudWatch alarms](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Alarms.html) | アクションは状態が変わったときだけ実行される。例外は Auto Scaling のアクション |
| 複合アラームは、ほかのアラームの状態から自分の状態を決める。元のアラームにアクションを付けず、複合アラームだけで通知できる | [Composite alarms](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-combining.html) | ブール論理で組み合わせる。まとめたレベルだけでアクションを取り、通知が重ならないようにする例がある。SNS へ通知できる |
| SNS から電話を直接かける機能はない。呼び出しツールにつなぐ | [Amazon SNS event destinations](https://docs.aws.amazon.com/sns/latest/dg/sns-event-destinations.html) | 人への通知先は SMS、メール、プッシュ通知、チャット、PagerDuty。音声の電話は一覧にない |
| サーバーが正常でも、依存先の不調で利用者は失敗する。利用者から見た指標を見張る | [REL11-BP01 Monitor all components of the workload to detect failures](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel11-bp01.html) | サーバー群が健全でも、下流の依存先が壊れて購入できないことがある。利用者の体験の指標を CPU などと並べて扱う |
| アラームが多すぎると、担当者は無視するようになる | 同上、[REL11-BP06 Send notifications when events impact availability](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel11-bp06.html) | 多すぎるアラームは疲れを生み、無視される。対応すべき状態に対応する少数のアラームに絞る |
| 平均は異常を隠すことがある | [Metrics concepts](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html) | パーセンタイルの説明で、平均を見ていると異常が隠れることがあると書いている |
| 急がない異常は、呼び出さずにチケットにする方法もある | ブログ（同上） | 速い消費は呼び出し、3 日で 10% の消費はチケット、という目安を紹介している |

**ブログと今のドキュメントの違い**

- なし。ブログの題名にあるダッシュは、サイトの決まりに合わせてハイフンで書きました。

**確かめきれなかった点**

- ブログの比較対象はしきい値のアラーム（エラーと応答時間）で、CPU 使用率は出てきません。CPU との比較は REL11-BP01 をもとに加え、`source.note` に書きました。
- 「すぐに返るエラーでは平均の応答時間は上がらない」は、出来事の設定として置いたものです（応答時間の平均の計算からそうなります）。
- REL11-BP01 の日本語版はまだなく、ja_jp の URL でも英語のページが表示されます。リンク名に「（英語）」と付けました。
- Application Signals は、5xx を失敗、4xx を成功として可用性を計算します。本文では触れていません。

再確認: もとのブログ、Using Amazon CloudWatch alarms、Composite alarms、Amazon SNS event destinations、REL11-BP01（ja_jp）を読み直した。SNS が電話をかけるように読めたため、SNS につないだ呼び出しツールがかけると書き直した。英語のページである REL11-BP01 のリンク名を英語の題名にした。Service level objectives (SLOs) の定義と 1/12 の期間も確かめた。

### `pipeline-accounts` Building a cross-account CI/CD pipeline for single-tenant SaaS solutions

| 記述 | 出典（AWS） | 確かめた内容 |
| --- | --- | --- |
| ツール用アカウントのパイプラインから、ロールの引き受けとカスタマーマネージドキーで顧客ごとのアカウントへ届ける（`source.note`） | [Building a cross-account CI/CD pipeline for single-tenant SaaS solutions](https://aws.amazon.com/blogs/devops/cross-account-ci-cd-pipeline-single-tenant-saas/) | 架空の ISV の例。各テナントのアカウントに、ツール用アカウントが引き受けるロールを置く。同じ版を複数のアカウントへ並行して届ける |
| 同じソースでも、ビルドを繰り返すと違いが入る。一度だけビルドし、同じ成果物を届ける | [Anti-patterns for continuous delivery](https://docs.aws.amazon.com/wellarchitected/latest/devops-guidance/anti-patterns-for-continuous-delivery.html)、[SEC11-BP07 Deploy software programmatically](https://docs.aws.amazon.com/wellarchitected/latest/framework/sec11-bp07.html) | build once, deploy many の原則。複数回のビルドは、設定やコンポーネントの版の違いを生み、検証で出なかった障害の原因になる。作り直すと、本番では検証したものと違う成果物が動く |
| 環境ごとの設定は成果物の外に置き、デプロイのときに渡す | SEC11-BP07（上記） | 環境固有の設定は成果物に入れず、デプロイ時や実行時に読む |
| 手作業のデプロイは遅れ、誤り、環境の違いのもとになる | Anti-patterns for continuous delivery（上記） | 一貫性を欠き、人の誤りが増え、届けるのが遅くなる |
| CodePipeline が既定で使うのは AWS マネージドキー（aws/s3）。別アカウントのリソースを使うにはカスタマーマネージドキーが必要 | [Configure server-side encryption for artifacts stored in Amazon S3 for CodePipeline](https://docs.aws.amazon.com/codepipeline/latest/userguide/S3-artifact-encryption.html) | 既定は aws/s3 の SSE-KMS。別アカウントのリソースを使うパイプラインには、カスタマーマネージドキーの使用が必要 |
| AWS マネージドキーのキーポリシーは変更できず、別アカウントからは使えない | [AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html) | キーポリシーは見られるが変更できない。このキーで暗号化したリソースを別アカウントと共有できない |
| 別アカウントの KMS キーを使うには、キーポリシーと IAM ポリシーの両方で許可する | [Allowing users in other accounts to use a KMS key](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-modifying-external-accounts.html) | どちらか一方では足りず、両方の変更が必要 |
| バケットポリシーとキーの許可は別に必要 | [Create a pipeline in CodePipeline that uses resources from another AWS account](https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html) | バケットポリシー、KMS キー、ロールの信頼ポリシーと許可ポリシーをそれぞれ設定する |
| デプロイのアクションが本番側のロールを引き受ける。信頼する相手は、アカウント全体よりサービスロールに絞る | 同上 | アクションの roleArn に別アカウントのロールを指定する。アカウントのルートをサービスロールの ARN に置き換えるよう案内し、ルートは必要以上に広いと書いている |
| 信頼ポリシーでアカウントを許可すると、そのアカウントで許可を受けたどのロールでも引き受けられる | [AWS JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html) | アカウントへの許可は権限の委任で、ルートユーザーに限らない。そのアカウントの管理者が ID に許可を与える |
| アクセスキーは期限がなく、無効にするまで使える。ロールの認証情報は一時的 | [SEC02-BP02 Use temporary credentials](https://docs.aws.amazon.com/wellarchitected/latest/framework/sec02-bp02.html) | 期限がないため、一度漏れると見つけて取り消すまで使われる。ロールを引き受けると一時的な認証情報が発行される |

**ブログと今のドキュメントの違い**

- ブログ（2020 年）は CodeCommit を使っています。ここではソースの置き場所に触れていません。
- KMS キーは今は AWS RAM でも共有できます（[Sharing KMS keys with AWS RAM](https://docs.aws.amazon.com/kms/latest/developerguide/key-sharing-ram.html)）。この場合も RAM がキーポリシーを作り、AWS マネージドキーは対象外なので、答えは変わりません。

**確かめきれなかった点**

- 「設定にあったのはロールの ARN だけで、秘密の情報ではない」は、引き受けられる相手を信頼ポリシーが決めることからの説明です。
- 盗まれた開発者のロールが CI/CD の設定を読めることは、出来事の設定です（出来事の説明文に明記しました）。
- ライブラリのバージョンを固定していないことも、出来事の設定です（同じく明記しました）。
- パイプラインそのものや、そのソースが乗っ取られた場合は扱っていません。
- Anti-patterns for continuous delivery の日本語版はまだなく、ja_jp の URL でも英語のページが表示されます。リンク名に「（英語）」と付けました。

再確認: pipelines-create-cross-account、S3-artifact-encryption、key-policy-modifying-external-accounts を読み直し、一致しました。復号できず何も届かない設計でも「そのまま本番に使いました」と出る合格文、IAM ユーザーや手作業の選択肢と合わない「本番側のロール」という表現、出来事に書かれていなかった 2 つの前提（ライブラリのバージョンが固定されていない、盗まれたロールが設定を読める）、不自然な日本語を直しました。
