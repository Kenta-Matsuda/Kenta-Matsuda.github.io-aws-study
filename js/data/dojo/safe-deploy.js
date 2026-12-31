/** Safe release of a container service on Amazon ECS. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const SD_ALARM = { slot: 'detect', option: 'alarm' };
const SD_BLUE_GREEN = { slot: 'strategy', option: 'blue-green' };
const SD_CANARY = { slot: 'strategy', option: 'canary' };
const SD_ROLLING = { slot: 'strategy', option: 'rolling' };

/** After a rollback (or a full rollout) only one version keeps running. */
const SD_BACK = { n: 'idle' };
const SD_FORWARD = { o: 'idle' };

const SD_WHY_SAME_TIME = L(
  '新しい形に変えたデータベースを、旧バージョンは読めません。バージョンを戻しても、エラーは続きました。',
  'The previous version cannot read the changed database, so errors continued even after the rollback.',
);

export const scenario = {
  id: 'safe-deploy',
  genre: 'ops',
  level: 'associate',
  exams: ['dop-c02', 'soa-c03', 'dva-c03'],
  title: L('不具合があっても広がらないリリース', 'A release that contains its own bugs'),
  brief: L(
    'Amazon ECS で動く注文サービスを、新しいバージョンに更新します。テストでは見つからない不具合があっても影響を一部の利用者にとどめ、自動で前のバージョンに戻る構成を選んでください。今回の更新には、データベースの列の名前の変更も含まれます。',
    'You are updating an order service on Amazon ECS. Choose a release design that limits a bug the tests missed to a small share of users and goes back to the previous version by itself. This update also renames a database column.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Containers Blog（英語）', 'AWS Containers Blog'),
    title: L('Gradual deployments in Amazon ECS with linear and canary strategies', 'Gradual deployments in Amazon ECS with linear and canary strategies'),
    url: L(
      'https://aws.amazon.com/blogs/containers/gradual-deployments-in-amazon-ecs-with-linear-and-canary-strategies/',
      'https://aws.amazon.com/blogs/containers/gradual-deployments-in-amazon-ecs-with-linear-and-canary-strategies/',
    ),
    note: L(
      'Amazon ECS のカナリアデプロイと、CloudWatch アラームによる自動ロールバックを参考にしました。データベースの変更の進め方は AWS のホワイトペーパーをもとに加えたもので、注文サービスの設定と出来事、数値は当サイトの創作です。',
      'We took canary deployments in Amazon ECS and automatic rollback with CloudWatch alarms from the article. The database part comes from an AWS whitepaper; the order service, the events and the numbers are our own fiction.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'service', kind: 'plain', label: L('Amazon ECS サービス', 'Amazon ECS service'), short: L('ECS', 'ECS'), layers: [2, 2], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'alb', layer: 1, lane: 1, glyph: 'lb', label: L('Application Load Balancer', 'Application Load Balancer'), short: L('ALB', 'ALB') },
    { id: 'watch', layer: 1, lane: 2, slot: 'detect', unit: 'w' },
    { id: 'old', layer: 2, lane: 0, slot: 'strategy', unit: 'o', zone: 'service' },
    { id: 'new', layer: 2, lane: 2, slot: 'strategy', unit: 'n', zone: 'service' },
    { id: 'db', layer: 3, lane: 1, slot: 'schema', unit: 'd' },
    { id: 'db-copy', layer: 3, lane: 2, slot: 'schema', unit: 'g' },
  ],
  links: [
    { from: 'watch', to: 'new', style: 'aux' },
    { from: 'db', to: 'db-copy', style: 'replication', when: { slot: 'schema', option: 'separate-db' } },
  ],
  slots: [
    {
      id: 'strategy',
      label: L('リリースの進め方', 'Release strategy'),
      ask: L('新しいバージョンへ、どう切り替えますか？', 'How do you move to the new version?'),
      options: [
        {
          id: 'rolling',
          name: L('ローリング更新', 'Rolling update'),
          short: L('ローリング\n更新', 'Rolling\nupdate'),
          unitShort: { o: L('旧\nバージョン', 'Old\nversion'), n: L('新（順に\n入れ替え）', 'New\n(rolling)') },
          desc: L('動いているタスクを、新しいバージョンのタスクに順番に入れ替えます。', 'Running tasks are replaced with tasks of the new version, a few at a time.'),
          glyph: 'container',
          attrs: { cost: 1, ops: 0 },
          units: { o: 'active', n: 'active' },
        },
        {
          id: 'blue-green',
          name: L('ブルー/グリーンデプロイ', 'Blue/green deployment'),
          short: L('ブルー/\nグリーン', 'Blue/\ngreen'),
          unitShort: { o: L('旧\n（ブルー）', 'Old\n(blue)'), n: L('新\n（グリーン）', 'New\n(green)') },
          desc: L('新バージョンの環境を並べて用意し、本番のトラフィックを一度に切り替えます。旧環境はしばらく残します。', 'A second environment runs the new version, and all production traffic moves to it at once. The old one is kept for a while.'),
          glyph: 'container',
          attrs: { cost: 2, ops: 0 },
          units: { o: 'active', n: 'active' },
        },
        {
          id: 'canary',
          name: L('カナリアデプロイ', 'Canary deployment'),
          short: L('カナリア\nデプロイ', 'Canary\ndeploy'),
          unitShort: { o: L('旧\nバージョン', 'Old\nversion'), n: L('新\n（カナリア）', 'New\n(canary)') },
          desc: L('トラフィックの一部を先に新バージョンへ流し、決めた時間が過ぎたら残りをまとめて移します。', 'A share of the traffic goes to the new version first, and the rest moves in one step after a set time.'),
          glyph: 'container',
          attrs: { cost: 2, ops: 0 },
          units: { o: 'active', n: 'active' },
        },
      ],
    },
    {
      id: 'detect',
      label: L('異常の見つけ方', 'Failure detection'),
      ask: L('新しいバージョンの異常を、どう見つけて戻しますか？', 'How do you notice a problem in the new version and go back?'),
      options: [
        {
          id: 'health-check',
          name: L('ロードバランサーのヘルスチェック', 'Load balancer health checks'),
          short: L('ヘルス\nチェック', 'Health\nchecks'),
          desc: L('ALB が決まったパスに定期的にアクセスし、応答したタスクを正常とみなします。', 'The ALB requests a fixed path at regular intervals and treats tasks that respond as healthy.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { w: 'active' },
        },
        {
          id: 'person',
          name: L('担当者がダッシュボードを監視', 'A person watching a dashboard'),
          short: L('担当者が\n監視', 'Person\nwatching'),
          desc: L('担当者がエラー率のグラフを見て、異常があれば手順書に沿って戻します。', 'Someone watches the error-rate graph and follows a runbook to go back if something looks wrong.'),
          glyph: 'users',
          attrs: { cost: 2, ops: 2 },
          units: { w: 'active' },
        },
        {
          id: 'alarm',
          name: L('CloudWatch アラームをデプロイに設定', 'CloudWatch alarms on the deployment'),
          short: L('CloudWatch\nアラーム', 'CloudWatch\nalarms'),
          desc: L('5xx エラーの数と応答時間のアラームをデプロイに関連付け、失敗時のロールバックを有効にします。', 'Alarms on 5xx errors and response time are attached to the deployment, with rollback on failure turned on.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 0 },
          units: { w: 'active' },
        },
      ],
    },
    {
      id: 'schema',
      label: L('データベースの変更', 'Database change'),
      ask: L('列の名前の変更を、どう進めますか？', 'How do you carry out the column rename?'),
      options: [
        {
          id: 'same-time',
          name: L('リリースと同時に列の名前を変更', 'Rename the column with the release'),
          short: L('同時に\n変更', 'Change\ntogether'),
          desc: L('新しいバージョンを出すときに、データベースの列も一度に変更します。作業は 1 回で済みます。', 'The column is renamed at the moment the new version goes out. The work is done in one go.'),
          glyph: 'database',
          attrs: { cost: 0, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'separate-db',
          name: L('新バージョン用のデータベースを複製', 'A copy of the database for the new version'),
          short: L('DB を\n複製', 'Copied\ndatabase'),
          unitShort: { d: L('旧版用\nDB', 'DB for\nold'), g: L('新版用\nDB', 'DB for\nnew') },
          desc: L('リリースの前にデータベースを複製して列の名前を変え、新旧のバージョンが別々に使います。', 'Before the release the database is copied and the column renamed in the copy. Each version uses its own.'),
          glyph: 'database',
          attrs: { cost: 3, ops: 2 },
          units: { d: 'active', g: 'active' },
        },
        {
          id: 'expand-first',
          name: L('先に新しい列を追加し、古い列は後で削除', 'Add the new column first, drop the old one later'),
          short: L('追加が先、\n削除は後', 'Add first,\ndrop later'),
          desc: L('リリースの前に新しい列を追加し、両方の列の値をそろえておきます。古い列は、新バージョンが落ち着いてから消します。', 'The new column is added before the release, and the values in both columns are kept the same. The old one is removed after the new version has settled.'),
          glyph: 'database',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('リクエスト', 'Requests'), path: ['users', 'alb', 'strategy', 'schema'] },
  ],
  baseline: {
    rules: [
      { slot: 'strategy', units: { n: 'idle' } },
      { slot: 'schema', when: { option: 'separate-db' }, units: { g: 'idle' } },
    ],
  },
  requirements: [
    {
      id: 'blast',
      pillar: 'reliability',
      text: L('不具合があっても、失敗するリクエストを全体の 5% 以下にとどめる', 'Keep failed requests at 5% or less when a bug appears'),
      check: { event: 'defect', flow: 'req', step: 'overall', min: 0.95 },
      pass: L('不具合の影響は、ごく一部のリクエストにとどまりました。', 'Only a small part of the requests was affected.'),
      fail: L('多くのリクエストが失敗しました。', 'Many requests failed.'),
    },
    {
      id: 'rollback',
      pillar: 'operations',
      text: L('異常を検知したら、人手を介さずに前のバージョンへ戻す', 'Return to the previous version with no manual action'),
      check: { event: 'defect', slot: ['detect'] },
      pass: L('異常を検知して、自動で前のバージョンに戻りました。', 'The problem was detected and the previous version came back automatically.'),
      fail: L('新しいバージョンの異常を検知して自動で戻す仕組みが働きませんでした。', 'Nothing detected the problem and went back automatically.'),
    },
    {
      id: 'compat',
      pillar: 'reliability',
      text: L('新旧どちらのバージョンも、同じデータを正しく読み書きできる', 'Let both versions read and write the same data correctly'),
      checks: [
        { event: 'release', slot: ['schema'] },
        { event: 'defect', slot: ['schema'] },
      ],
      pass: L('新旧のバージョンが同時に動いても、データの読み書きに問題は出ませんでした。', 'Both versions ran side by side without trouble reading or writing data.'),
      fail: L('データベースの変更が、新旧どちらかのバージョンと合わなくなりました。', 'The database change did not fit one of the two versions.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 4 以下に抑える', 'Keep the cost index at 4 or below'),
      check: { metric: 'cost', max: 4 },
      pass: L('リリース中に増えるリソースを、目安の範囲に収めました。', 'The extra resources during the release stay within the target.'),
      fail: L('コスト指数が目安を超えました。', 'The cost index is over the target.'),
    },
  ],
  events: [
    {
      id: 'release',
      icon: 'update',
      title: L('リリース開始：新旧のバージョンが並ぶ', 'Release starts: two versions side by side'),
      desc: L('新しいバージョンのタスクが起動しました。前のバージョンもまだ本番のリクエストを処理しています。', 'Tasks of the new version have started. The previous version is still handling production requests.'),
      rules: [
        { slot: 'strategy', when: SD_BLUE_GREEN, units: { n: 'standby' }, badge: { n: L('切り替え待ち', 'Not live yet') } },
        {
          slot: 'schema',
          when: { option: 'same-time' },
          verdict: 'bad',
          pass: 0.2,
          why: L(
            '前のバージョンは、名前の変わった列を読めずにエラーになりました。サービスを止めずにリリースするなら、どの進め方でも新旧のバージョンが同時に動く時間があります。旧バージョンと互換性のない変更を、同時に行うことはできません。',
            'The previous version failed because the column it reads had been renamed. Whatever the strategy, a release without downtime has both versions running at the same time, so a change the old version cannot work with must not go out together with it.',
          ),
        },
        {
          slot: 'schema',
          when: { option: 'separate-db' },
          verdict: 'bad',
          why: L(
            '今は動いていますが、データベースを分けると、片方のバージョンが受けた注文はもう片方から見えません。切り替えるときも戻すときも両方に最新のデータが必要なので、データベースは新旧で共有するのが基本です。',
            'It works for now, but with separate databases an order taken by one version is invisible to the other. Both need current data, for the switch and for a rollback, so the usual approach is to share one database.',
          ),
        },
        {
          slot: 'schema',
          verdict: 'good',
          why: L(
            '列を追加しただけなので、前のバージョンも今までどおり動きました。データベースの変更をアプリのリリースと切り離し、追加を先に、削除を後に行うと、新旧が同じデータベースを使えます。',
            'Only a column was added, so the previous version kept working as before. When the database change is separated from the release, with additions first and deletions last, both versions can use the same database.',
          ),
        },
      ],
    },
    {
      id: 'defect',
      icon: 'crash',
      title: L('新バージョンに隠れていた不具合', 'A hidden bug in the new version'),
      desc: L('ヘルスチェックには合格していますが、新しいバージョンでは注文の確定だけが 5xx エラーになります。', 'The new version passes its health checks, but confirming an order returns a 5xx error.'),
      rules: [
        {
          slot: 'strategy',
          when: { all: [SD_CANARY, SD_ALARM] },
          verdict: 'good',
          impact: { pass: 0.97, badge: { n: L('一部だけを処理', 'Small share') } },
          settled: { units: SD_BACK },
          why: L(
            '最初に新バージョンへ流れたのは、トラフィックの一部だけでした。不具合のあるバージョンを使った利用者を一部にとどめながら、本番のトラフィックで異常を見つけられました。',
            'Only a small share of the traffic went to the new version at first. The bug showed up under production traffic while few users were on the faulty version.',
          ),
        },
        {
          slot: 'strategy',
          when: SD_CANARY,
          verdict: 'warn',
          impact: { pass: 0.97, badge: { n: L('一部だけを処理', 'Small share') } },
          settled: { units: SD_FORWARD, badge: { n: L('全体へ拡大', 'All traffic') } },
          why: L(
            '最初の影響は一部にとどまりました。しかし、待っている間に異常を見つけて止める仕組みがなければ、カナリアは予定どおり全体へ進みます。',
            'At first only a small share was affected. But if nothing notices the problem and stops the release during the waiting time, a canary goes on to all traffic as planned.',
          ),
        },
        {
          slot: 'strategy',
          when: { all: [SD_BLUE_GREEN, SD_ALARM] },
          verdict: 'bad',
          impact: { pass: 0.6, units: SD_FORWARD, badge: { n: L('全体を処理', 'All traffic') } },
          settled: { units: SD_BACK },
          why: L(
            'ブルー/グリーンは、本番のトラフィックを一度に 100% 切り替えます。旧環境が残っているので戻すのは速いものの、戻すまでは全員が不具合のあるバージョンを使いました。',
            'Blue/green moves 100% of production traffic at once. Going back is quick because the old environment is still there, but until then everyone was on the faulty version.',
          ),
        },
        {
          slot: 'strategy',
          when: SD_BLUE_GREEN,
          verdict: 'bad',
          impact: { pass: 0.6 },
          units: SD_FORWARD,
          badge: { n: L('全体を処理', 'All traffic') },
          why: L(
            'ブルー/グリーンは、本番のトラフィックを一度に 100% 切り替えます。切り替えた瞬間から、全員が不具合のあるバージョンを使いました。',
            'Blue/green moves 100% of production traffic at once. From that moment everyone was on the faulty version.',
          ),
        },
        {
          slot: 'strategy',
          when: SD_ALARM,
          verdict: 'bad',
          impact: { pass: 0.8, badge: { n: L('入れ替え中', 'Replacing') } },
          settled: { pass: 0.95, units: SD_BACK, badge: { o: L('旧タスクを起動', 'Old tasks back') } },
          why: L(
            'ローリング更新には、新バージョンへ流す割合を細かく決める機能がありません。タスクの入れ替えが進むほど影響が広がり、戻すときも前のバージョンのタスクを起動し直す必要がありました。',
            'A rolling update has no fine control over how much traffic the new version gets. The impact grew as tasks were replaced, and going back meant starting tasks of the previous version again.',
          ),
        },
        {
          slot: 'strategy',
          verdict: 'bad',
          impact: { pass: 0.8, badge: { n: L('入れ替え中', 'Replacing') } },
          settled: { units: SD_FORWARD },
          why: L(
            'ローリング更新には、新バージョンへ流す割合を細かく決める機能がありません。タスクの入れ替えが進むほど、不具合の影響も広がりました。',
            'A rolling update has no fine control over how much traffic the new version gets. The impact grew as more tasks were replaced.',
          ),
        },
        {
          slot: 'detect',
          when: { option: 'alarm' },
          verdict: 'good',
          impact: { badge: L('エラー増を検知', 'Errors rising') },
          settled: { badge: L('自動で戻す', 'Rolled back') },
          why: L(
            '5xx エラーの増加でアラームが ALARM 状態になり、Amazon ECS がデプロイを失敗と判定して、自動で前のバージョンに戻しました。利用者から見た異常を指標にすると、ヘルスチェックではわからない不具合も捉えられます。',
            'The rise in 5xx errors put the alarm into the ALARM state; Amazon ECS marked the deployment as failed and rolled back to the previous version by itself. Metrics that reflect what users see also catch bugs that health checks miss.',
          ),
        },
        {
          slot: 'detect',
          at: 'strategy',
          when: { option: 'person' },
          verdict: 'bad',
          settled: { pass: 0.6 },
          why: L(
            '担当者がグラフの変化に気づき、手作業で戻すまで、不具合のあるバージョンが動き続けました。人の監視に頼ると、検知も復旧も遅れます。',
            'The faulty version kept running until someone noticed the graph and went back by hand. Relying on people to watch delays both detection and recovery.',
          ),
        },
        {
          slot: 'detect',
          at: 'strategy',
          verdict: 'bad',
          settled: { pass: 0.6 },
          why: L(
            'ヘルスチェックが確かめるのは、決まったパスへの応答だけです。注文の確定で起きるエラーは見えないため、タスクは正常とみなされ、リリースはそのまま完了しました。',
            'A health check only tests the response on a fixed path. It cannot see errors in order confirmation, so the tasks counted as healthy and the release simply completed.',
          ),
        },
        {
          slot: 'schema',
          when: { all: [{ option: 'same-time' }, SD_ALARM, SD_BLUE_GREEN] },
          verdict: 'bad',
          settled: { pass: 0.2 },
          why: SD_WHY_SAME_TIME,
        },
        {
          slot: 'schema',
          when: { all: [{ option: 'same-time' }, SD_ALARM] },
          verdict: 'bad',
          pass: 0.2,
          why: SD_WHY_SAME_TIME,
        },
        {
          slot: 'schema',
          when: { all: [{ option: 'same-time' }, { any: [SD_CANARY, SD_ROLLING] }] },
          verdict: 'bad',
          impact: { pass: 0.2 },
          why: L(
            '前のバージョンのタスクが残っている間、名前の変わった列を読めないエラーも続きました。',
            'As long as tasks of the previous version remained, they kept failing on the renamed column.',
          ),
        },
        {
          slot: 'schema',
          when: { all: [{ option: 'separate-db' }, SD_ALARM] },
          verdict: 'bad',
          settled: { pass: 0.96, stop: 'stale', units: { g: 'idle' } },
          why: L(
            '前のバージョンに戻すと、新バージョンが受けた注文は新しいほうのデータベースに残り、前のバージョンからは見えなくなりました。',
            'After the rollback, orders taken by the new version stayed in the new database, where the previous version could not see them.',
          ),
        },
        {
          slot: 'schema',
          when: { all: [{ option: 'expand-first' }, SD_ALARM] },
          verdict: 'good',
          why: L(
            '古い列を残し、値もそろえていたので、前のバージョンに戻してもそのまま動きました。戻せるかどうかは、アプリだけでなくデータベースの形でも決まります。',
            'The old column was still there with current values, so the previous version worked right after the rollback. Whether you can go back depends on the shape of the database, not only on the application.',
          ),
        },
      ],
    },
  ],
  solution: { strategy: 'canary', detect: 'alarm', schema: 'expand-first' },
  traps: [
    { pick: { strategy: 'blue-green' }, fails: 'blast' },
    { pick: { strategy: 'rolling' }, fails: 'blast' },
    { pick: { detect: 'health-check' }, fails: 'rollback' },
    { pick: { detect: 'person' }, fails: 'rollback' },
    { pick: { schema: 'same-time' }, fails: 'compat' },
    { pick: { schema: 'separate-db' }, fails: 'compat' },
  ],
  learnMore: [
    {
      title: L('Amazon ECS カナリアデプロイ', 'Amazon ECS canary deployments'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonECS/latest/developerguide/canary-deployment.html', 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/canary-deployment.html'),
    },
    {
      title: L('CloudWatch アラームが Amazon ECS のデプロイ障害を検出する方法', 'How CloudWatch alarms detect Amazon ECS deployment failures'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonECS/latest/developerguide/deployment-alarm-failure.html', 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-alarm-failure.html'),
    },
    {
      title: L('Amazon ECS サービスデプロイコントローラーと戦略', 'Amazon ECS service deployment controllers and strategies'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonECS/latest/developerguide/ecs_service-options.html', 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_service-options.html'),
    },
    {
      title: L('データ同期とスキーマ変更のベストプラクティス（英語）', 'Best practices for managing data synchronization and schema changes'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/blue-green-deployments/best-practices-for-managing-data-synchronization-and-schema-changes.html', 'https://docs.aws.amazon.com/whitepapers/latest/blue-green-deployments/best-practices-for-managing-data-synchronization-and-schema-changes.html'),
    },
  ],
};
