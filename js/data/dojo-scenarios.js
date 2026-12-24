/**
 * Architecture Dojo (アーキテクチャ道場) — scenario data.
 *
 * Each scenario is plain data interpreted by js/dojoEngine.js: a diagram with
 * slots, the options for each slot (with machine-readable attributes), the
 * events that hit the design and the rules that say what each kind of design
 * does under each event. Text is bilingual: L(ja, en).
 *
 * Authoring rules (see docs/issues/architecture-dojo.md):
 *  - State only well-established AWS behaviour. No prices, quotas or exact
 *    timings; cost is a relative index.
 *  - A rule's `why` must explain the mechanism in the words an exam would use.
 *  - `solution` must earn three stars and every entry of `traps` must fail the
 *    requirement it names (tests/architecture-dojo.spec.mjs brute-forces both).
 *  - This is a teaching model. Numbers such as "70% served while scaling out"
 *    illustrate a behaviour; they are not measurements.
 */

const L = (ja, en) => ({ ja, en });

const AZ_A = { label: L('AZ-a（アベイラビリティーゾーン）', 'AZ-a (Availability Zone)'), short: L('AZ-a', 'AZ-a') };
const AZ_B = { label: L('AZ-b（アベイラビリティーゾーン）', 'AZ-b (Availability Zone)'), short: L('AZ-b', 'AZ-b') };

const USERS = L('利用者', 'Users');

// ─────────────────────────────────────────────────────────────
// 1. Highly available three-tier web application
// ─────────────────────────────────────────────────────────────

const HA_WEB = {
  id: 'ha-web',
  level: 'associate',
  exams: ['saa-c03', 'soa-c03', 'dva-c03'],
  title: L('止まらない 3 層 Web アプリ', 'A three-tier web app that stays up'),
  brief: L(
    '社内の受注システムを AWS に移します。利用者 → ロードバランサー → アプリサーバー → データベースの 3 層構成です。1 つのアベイラビリティーゾーン（AZ）が止まっても動き続け、キャンペーン時のアクセス急増にも耐える構成を選んでください。',
    'You are moving an internal order system to AWS: users, a load balancer, application servers and a database. Choose a design that keeps running when one Availability Zone (AZ) goes down and copes with the traffic surge of a sales campaign.',
  ),
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [2, 3], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'alb', layer: 1, lane: 1, glyph: 'lb', label: L('Application Load Balancer', 'Application Load Balancer'), short: L('ALB', 'ALB') },
    { id: 'app-a', layer: 2, lane: 0, slot: 'compute', unit: 'a', zone: 'az-a' },
    { id: 'app-b', layer: 2, lane: 2, slot: 'compute', unit: 'b', zone: 'az-b' },
    { id: 'sess', layer: 2, lane: 1, slot: 'session', unit: 'r' },
    { id: 'db-a', layer: 3, lane: 0, slot: 'data', unit: 'a', zone: 'az-a' },
    { id: 'db-b', layer: 3, lane: 2, slot: 'data', unit: 'b', zone: 'az-b' },
  ],
  links: [
    { from: 'app-a', to: 'sess', style: 'aux', when: { slot: 'session', attr: 'stateless', is: true } },
    { from: 'app-b', to: 'sess', style: 'aux', when: { slot: 'session', attr: 'stateless', is: true } },
    { from: 'db-a', to: 'db-b', style: 'replication', when: { slot: 'data', option: ['rds-multi-az', 'rds-replica'] } },
  ],
  slots: [
    {
      id: 'compute',
      label: L('アプリサーバー', 'App servers'),
      ask: L('アプリサーバーをどう配置しますか？', 'How do you place the application servers?'),
      options: [
        {
          id: 'one-big',
          name: L('大きな EC2 インスタンス 1 台', 'One large EC2 instance'),
          short: L('EC2 × 1\n（大型）', 'EC2 × 1\n(large)'),
          desc: L('ピーク時の負荷を見込んだ大きなインスタンスを 1 台だけ起動します。構成は最も単純です。', 'A single instance sized for peak load. The simplest setup.'),
          glyph: 'compute',
          attrs: { multiAz: false, autoScaling: false, peakSized: true, cost: 4, ops: 1 },
          units: { a: 'active' },
        },
        {
          id: 'asg-one-az',
          name: L('Auto Scaling グループ（1 つの AZ）', 'Auto Scaling group (one AZ)'),
          short: L('Auto Scaling\n（1 AZ）', 'Auto Scaling\n(one AZ)'),
          desc: L('負荷に応じて台数を増減します。サブネットは 1 つの AZ だけを指定します。', 'Adds and removes instances with load. Only one AZ\'s subnet is configured.'),
          glyph: 'compute',
          attrs: { multiAz: false, autoScaling: true, selfHealing: true, cost: 2, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'two-fixed',
          name: L('2 つの AZ に 1 台ずつ（台数固定）', 'One instance in each of two AZs (fixed)'),
          short: L('EC2\n（台数固定）', 'EC2\n(fixed count)'),
          desc: L('2 つの AZ に 1 台ずつ手動で起動します。台数は自動では変わりません。', 'One instance launched by hand in each of two AZs. The count never changes by itself.'),
          glyph: 'compute',
          attrs: { multiAz: true, autoScaling: false, cost: 2, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'asg-multi-az',
          name: L('Auto Scaling グループ（2 つの AZ）', 'Auto Scaling group (two AZs)'),
          short: L('Auto Scaling\n（2 AZ）', 'Auto Scaling\n(two AZs)'),
          desc: L('2 つの AZ のサブネットを指定し、負荷に応じて台数を増減します。', 'Subnets in two AZs are configured, and the instance count follows the load.'),
          glyph: 'compute',
          attrs: { multiAz: true, autoScaling: true, selfHealing: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'session',
      label: L('セッションの保存先', 'Session store'),
      ask: L('ログイン状態（セッション）をどこに保存しますか？', 'Where do you keep the login session?'),
      options: [
        {
          id: 'local',
          name: L('各インスタンスのメモリ', 'Memory of each instance'),
          short: L('インスタンス\nのメモリ', 'Instance\nmemory'),
          desc: L('アプリサーバーのメモリにセッションを保持します。追加のサービスは不要です。', 'Sessions live in the memory of the application server. No extra service is needed.'),
          glyph: 'none',
          attrs: { stateless: false, cost: 0, ops: 0 },
          units: { r: 'bypass' },
        },
        {
          id: 'sticky',
          name: L('ALB のスティッキーセッション', 'ALB sticky sessions'),
          short: L('スティッキー\nセッション', 'Sticky\nsessions'),
          desc: L('同じ利用者のリクエストを同じインスタンスへ送り続けます。セッションはそのインスタンスのメモリに残ります。', 'Requests from the same user keep going to the same instance. The session stays in that instance\'s memory.'),
          glyph: 'none',
          attrs: { stateless: false, cost: 0, ops: 0 },
          units: { r: 'bypass' },
        },
        {
          id: 'dynamodb',
          name: L('Amazon DynamoDB', 'Amazon DynamoDB'),
          short: L('DynamoDB', 'DynamoDB'),
          desc: L('セッションを DynamoDB のテーブルに保存し、どのインスタンスからも読み書きします。', 'Sessions are stored in a DynamoDB table that every instance reads and writes.'),
          glyph: 'database',
          attrs: { stateless: true, managed: true, multiAz: true, cost: 1, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'data',
      label: L('データベース', 'Database'),
      ask: L('データベースをどう構成しますか？', 'How do you set up the database?'),
      options: [
        {
          id: 'rds-single',
          name: L('Amazon RDS（シングル AZ）', 'Amazon RDS (Single-AZ)'),
          short: L('RDS\nシングル AZ', 'RDS\nSingle-AZ'),
          desc: L('DB インスタンスを 1 つの AZ に配置します。自動バックアップは利用できます。', 'One DB instance in one AZ. Automated backups are available.'),
          glyph: 'database',
          attrs: { multiAz: false, autoFailover: false, managed: true, cost: 2, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'rds-multi-az',
          name: L('Amazon RDS（マルチ AZ 配置）', 'Amazon RDS (Multi-AZ deployment)'),
          short: L('RDS\nマルチ AZ', 'RDS\nMulti-AZ'),
          unitShort: { a: L('RDS\nプライマリ', 'RDS\nprimary'), b: L('RDS\nスタンバイ', 'RDS\nstandby') },
          desc: L('別の AZ にスタンバイを持ち、データを同期的にレプリケーションします。', 'Keeps a standby in another AZ and replicates data to it synchronously.'),
          glyph: 'database',
          attrs: { multiAz: true, autoFailover: true, managed: true, cost: 3, ops: 0 },
          units: { a: 'active', b: 'standby' },
        },
        {
          id: 'rds-replica',
          name: L('Amazon RDS ＋ 別の AZ にリードレプリカ', 'Amazon RDS + read replica in another AZ'),
          short: L('RDS ＋\nリードレプリカ', 'RDS +\nread replica'),
          unitShort: { a: L('RDS\nプライマリ', 'RDS\nprimary'), b: L('リード\nレプリカ', 'Read\nreplica') },
          desc: L('別の AZ のリードレプリカへ非同期でレプリケーションします。読み取りを分散でき、レプリカを手動で昇格させることもできます。', 'Replicates asynchronously to a read replica in another AZ. It can take read traffic and can be promoted by hand.'),
          glyph: 'database',
          attrs: { multiAz: false, autoFailover: false, readScaling: true, managed: true, cost: 3, ops: 1 },
          units: { a: 'active', b: 'replica' },
        },
        {
          id: 'ec2-db',
          name: L('EC2 上に自分で構築したデータベース', 'Self-managed database on EC2'),
          short: L('EC2 上の\nデータベース', 'Database\non EC2'),
          desc: L('EC2 にデータベースをインストールして運用します。設定の自由度は高い一方、パッチ適用・バックアップ・冗長化は自分で設計します。', 'You install and run the database on EC2. Full control, but patching, backups and redundancy are yours to design.'),
          glyph: 'database',
          attrs: { multiAz: false, autoFailover: false, managed: false, cost: 2, ops: 3 },
          units: { a: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('リクエスト', 'Requests'), path: ['users', 'alb', 'compute', 'data'] },
  ],
  requirements: [
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、人手を介さずにサービスを継続する', 'Keep serving, with no manual action, when one AZ goes down'),
      check: { event: 'az-down', flow: 'req', min: 0.99 },
      pass: L('AZ-a が停止しても、もう一方の AZ でアプリとデータベースが処理を引き継ぎました。', 'When AZ-a went down, the application and the database carried on in the other AZ.'),
      fail: L('AZ-a の停止でサービスが止まりました。各層を複数の AZ に配置し、自動で切り替わる仕組みが必要です。', 'The AZ-a outage stopped the service. Every tier needs to span AZs and switch over automatically.'),
    },
    {
      id: 'spike',
      pillar: 'performance',
      text: L('アクセスが通常の 5 倍になっても処理を続ける', 'Keep up when traffic grows to five times normal'),
      check: { event: 'spike', flow: 'req', min: 0.95 },
      pass: L('負荷に合わせて台数が増え、5 倍のアクセスを処理できました。', 'Capacity followed the load and the five-fold traffic was served.'),
      fail: L('5 倍のアクセスを処理しきれませんでした。負荷に応じて台数を増減する仕組みが必要です。', 'The five-fold traffic could not be served. Capacity has to follow the load.'),
    },
    {
      id: 'session',
      pillar: 'reliability',
      text: L('インスタンスが失われても、利用者のログイン状態（セッション）を保つ', 'Keep users logged in when an instance is lost'),
      check: { event: 'az-down', slot: 'session' },
      pass: L('セッションをインスタンスの外に置いたので、どのインスタンスが失われてもログイン状態は保たれました。', 'Sessions live outside the instances, so losing any instance did not log anyone out.'),
      fail: L('失われたインスタンスが持っていたセッションが消え、その利用者はログインし直しになりました。', 'Sessions held by the lost instances disappeared and those users had to log in again.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 6 以下に抑える（ピーク時の容量を常時確保しない）', 'Keep the cost index at 6 or below (do not run peak capacity all the time)'),
      check: { metric: 'cost', max: 6 },
      pass: L('必要なときだけ容量を増やす構成で、コスト指数を目安の範囲に収めました。', 'Capacity is added only when needed, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。ピークに合わせた容量を常時動かす構成は、平常時の無駄が大きくなります。', 'The cost index is over the target. Running peak capacity around the clock wastes money in normal hours.'),
    },
  ],
  events: [
    {
      id: 'spike',
      icon: 'surge',
      title: L('キャンペーン開始：アクセスが 5 倍に', 'Campaign starts: traffic grows five-fold'),
      desc: L('告知メールの配信直後から、アクセスが通常の 5 倍に増えました。', 'Right after the announcement email went out, traffic rose to five times normal.'),
      load: { req: 5 },
      rules: [
        {
          slot: 'compute',
          when: { attr: 'autoScaling', is: true },
          verdict: 'good',
          impact: { pass: 0.7, stop: 'throttle', units: { a: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { a: 'scaled', b: 'scaled' }, badge: L('台数を追加', 'Instances added') },
          why: L(
            'Auto Scaling が負荷の増加を検知してインスタンスを追加しました。追加が終わるまでの短い間は一部のリクエストを処理しきれませんでしたが、その後は安定して処理できました。開始時刻がわかっている急増なら、スケジュールに基づくスケーリングで事前に増やしておけます。',
            'Auto Scaling detected the load and added instances. For the short time until they were ready some requests were not served; after that the load was handled steadily. For a surge with a known start time, scheduled scaling can add capacity in advance.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'peakSized', is: true },
          verdict: 'warn',
          why: L(
            'ピークを見込んだ大きなインスタンスなので、急増は処理できました。ただし平常時もその大きさの料金を払い続けることになります。',
            'The instance is sized for the peak, so it handled the surge. The price is paying for that size during normal hours too.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          pass: 0.4,
          stop: 'throttle',
          units: { a: 'overload', b: 'overload' },
          why: L(
            '台数が固定のため、5 倍のアクセスを処理しきれませんでした。負荷に応じて台数を増減する Auto Scaling が必要です。',
            'With a fixed number of instances the five-fold traffic could not be served. Auto Scaling is needed to follow the load.',
          ),
        },
        {
          slot: 'session',
          when: { option: 'sticky' },
          verdict: 'warn',
          why: L(
            'スティッキーセッションでは既存の利用者が元のインスタンスに固定されるため、追加したインスタンスへ負荷が移りにくくなります。',
            'With sticky sessions existing users stay pinned to their instance, so load moves to newly added instances only slowly.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('アベイラビリティーゾーン A のリソースがすべて使えなくなりました。', 'Every resource in Availability Zone A became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        {
          slot: 'compute',
          when: { option: 'one-big' },
          verdict: 'bad',
          pass: 0,
          why: L(
            '1 台のインスタンスは単一障害点です。そのインスタンスがある AZ-a が停止し、アプリ全体が止まりました。',
            'A single instance is a single point of failure. Its AZ went down and took the whole application with it.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'multiAz', is: false },
          verdict: 'bad',
          pass: 0,
          why: L(
            'Auto Scaling グループに指定したサブネットが AZ-a だけなので、AZ-a が停止すると代わりのインスタンスを起動する場所がありません。',
            'The Auto Scaling group only has a subnet in AZ-a, so when AZ-a is down there is nowhere to launch replacements.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'autoScaling', is: false },
          verdict: 'warn',
          latency: 1,
          units: { b: 'overload' },
          why: L(
            'AZ-b の 1 台で処理は続きました。ただし失われた 1 台は自動では補充されず、残った 1 台に負荷が集中しています。',
            'The instance in AZ-b kept serving. The lost one is not replaced automatically, though, so all the load now sits on a single instance.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'good',
          impact: { latency: 1 },
          settled: { units: { b: 'scaled' }, badge: { b: L('不足分を起動', 'Replacement launched') } },
          why: L(
            'ALB がヘルスチェックに失敗した AZ-a のインスタンスへの振り分けをやめ、Auto Scaling が正常な AZ に不足分のインスタンスを起動しました。',
            'The ALB stopped routing to the AZ-a instances that failed health checks, and Auto Scaling launched the missing capacity in the healthy AZ.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'rds-single' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'シングル AZ の DB インスタンスは、その AZ が停止すると使えなくなります。バックアップから別の AZ へ復元することはできますが、人手と時間がかかります。',
            'A Single-AZ DB instance is unavailable while its AZ is down. It can be restored from backup into another AZ, but that takes manual work and time.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'rds-replica' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'リードレプリカへは自動でフェイルオーバーしません。昇格は手動で、アプリの接続先の切り替えも必要です。レプリケーションは非同期なので、直前の更新が失われる可能性もあります。',
            'There is no automatic failover to a read replica. Promotion is manual and the application must be pointed at the new instance. Replication is asynchronous, so the latest writes may be lost too.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ec2-db' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'EC2 上に自分で構築したデータベースには、別の AZ へ自動で切り替える仕組みがありません。冗長化とフェイルオーバーは自分で構築して運用する必要があります。',
            'A database you run yourself on EC2 has no built-in failover to another AZ. Redundancy and failover are yours to build and operate.',
          ),
        },
        {
          slot: 'data',
          verdict: 'good',
          impact: { pass: 0, badge: { b: L('フェイルオーバー中', 'Failing over') } },
          settled: { units: { b: 'promoted' }, badge: { b: L('プライマリに昇格', 'Promoted to primary') } },
          why: L(
            'マルチ AZ 配置では、プライマリに障害が起きると別の AZ のスタンバイへ自動でフェイルオーバーします。切り替えの間だけ短時間つながりませんが、エンドポイントは変わらないのでアプリの設定変更は不要です。',
            'In a Multi-AZ deployment a failure of the primary triggers an automatic failover to the standby in another AZ. Connections drop briefly during the switch, but the endpoint stays the same, so the application needs no change.',
          ),
        },
        {
          slot: 'session',
          at: 'compute',
          when: { option: 'local' },
          verdict: 'bad',
          impact: { pass: 0.5 },
          why: L(
            'AZ-a のインスタンスのメモリにあったセッションは、インスタンスと一緒に失われました。その利用者はログインし直しになります。',
            'Sessions held in the memory of the AZ-a instances were lost with them. Those users have to log in again.',
          ),
        },
        {
          slot: 'session',
          at: 'compute',
          when: { option: 'sticky' },
          verdict: 'bad',
          impact: { pass: 0.5 },
          why: L(
            'スティッキーセッションは同じインスタンスへ送り続ける仕組みで、セッションを守る仕組みではありません。そのインスタンスが失われるとセッションも失われます。',
            'Sticky sessions keep sending a user to the same instance; they do not protect the session. When that instance is lost, so is the session.',
          ),
        },
        {
          slot: 'session',
          verdict: 'good',
          why: L(
            'セッションはインスタンスの外（DynamoDB）にあるため、AZ-a のインスタンスが失われても、残ったインスタンスが同じセッションを読み出せました。',
            'Sessions live outside the instances, in DynamoDB, so the remaining instances could read the same sessions after AZ-a was lost.',
          ),
        },
      ],
    },
  ],
  solution: { compute: 'asg-multi-az', session: 'dynamodb', data: 'rds-multi-az' },
  traps: [
    { pick: { data: 'rds-replica' }, fails: 'az' },
    { pick: { data: 'rds-single' }, fails: 'az' },
    { pick: { compute: 'asg-one-az' }, fails: 'az' },
    { pick: { compute: 'two-fixed' }, fails: 'spike' },
    { pick: { session: 'sticky' }, fails: 'session' },
    { pick: { compute: 'one-big' }, fails: 'cost' },
  ],
  learnMore: [
    {
      title: L('Amazon RDS のマルチ AZ 配置', 'Multi-AZ deployments for Amazon RDS'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html'),
    },
    {
      title: L('信頼性の柱（AWS Well-Architected）設計原則', 'Reliability pillar design principles (AWS Well-Architected)'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reliability-pillar/design-principles.html', 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/design-principles.html'),
    },
  ],
};

// ─────────────────────────────────────────────────────────────
// 2. Serverless API: pay per use, scale with requests
// ─────────────────────────────────────────────────────────────

const REGIONAL = {
  label: L('リージョンのサービス（複数の AZ での運用は AWS が担当）', 'Regional services (AWS runs them across AZs)'),
  short: L('リージョンのサービス', 'Regional services'),
};

const BADGE_PAY_PER_USE = L('従量課金', 'Pay per use');
const BADGE_FIXED_COST = L('固定費が発生', 'Fixed cost');

const SERVERLESS_API = {
  id: 'serverless-api',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'clf-c02'],
  title: L('使われた分だけ払う API', 'An API you pay for only when it is used'),
  brief: L(
    '社内向けの小さな API を新しく作ります。普段のリクエストは少なく、深夜はほぼゼロですが、月次の締め日には一気に 10 倍に増えます。サーバーの管理は最小限にし、使われていない時間のコストを抑え、急増にも AZ の障害にも耐える構成を選んでください。',
    'You are building a small internal API. Traffic is light, close to zero at night, and jumps ten-fold on the monthly closing day. Choose a design with as little server management as possible that costs little while unused and copes with both the surge and an AZ outage.',
  ),
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [1, 3], lanes: [0, 0] },
    { id: 'regional', kind: 'plain', ...REGIONAL, layers: [1, 3], lanes: [1, 1] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [1, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'front-r', layer: 1, lane: 1, slot: 'front', unit: 'r', zone: 'regional' },
    { id: 'front-a', layer: 1, lane: 0, slot: 'front', unit: 'a', zone: 'az-a' },
    { id: 'fn-r', layer: 2, lane: 1, slot: 'compute', unit: 'r', zone: 'regional' },
    { id: 'cmp-a', layer: 2, lane: 0, slot: 'compute', unit: 'a', zone: 'az-a' },
    { id: 'cmp-b', layer: 2, lane: 2, slot: 'compute', unit: 'b', zone: 'az-b' },
    { id: 'data-r', layer: 3, lane: 1, slot: 'data', unit: 'r', zone: 'regional' },
    { id: 'data-a', layer: 3, lane: 0, slot: 'data', unit: 'a', zone: 'az-a' },
  ],
  slots: [
    {
      id: 'front',
      label: L('API の入口', 'API front door'),
      ask: L('API のリクエストをどこで受けますか？', 'What receives the API requests?'),
      options: [
        {
          id: 'apigw',
          name: L('Amazon API Gateway', 'Amazon API Gateway'),
          short: L('API\nGateway', 'API\nGateway'),
          desc: L('API の公開・認可・スロットリングを担うマネージドサービスです。サーバーの管理は不要で、料金は受け取った API 呼び出しに応じてかかります。', 'A managed service that publishes, authorizes and throttles APIs. No servers to manage; you pay for the API calls it receives.'),
          glyph: 'gateway',
          attrs: { serverless: true, managed: true, multiAz: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'alb',
          name: L('Application Load Balancer', 'Application Load Balancer'),
          short: L('ALB', 'ALB'),
          desc: L('リクエストをバックエンドへ振り分けるロードバランサーです。Lambda 関数をターゲットにすることもできます。稼働している時間に対して料金がかかります。', 'A load balancer that distributes requests to the backend. It can also target Lambda functions. It is charged for the time it runs.'),
          glyph: 'lb',
          attrs: { managed: true, multiAz: true, cost: 1, ops: 0, idleCost: 1 },
          units: { r: 'active' },
        },
        {
          id: 'ec2-proxy',
          name: L('EC2 上のリバースプロキシ（1 台）', 'Reverse proxy on one EC2 instance'),
          short: L('EC2\nプロキシ', 'EC2\nproxy'),
          desc: L('EC2 インスタンスにプロキシソフトウェアを入れて、自分で運用します。', 'Proxy software that you install and run yourself on an EC2 instance.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 2, idleCost: 1 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'compute',
      label: L('処理の実行基盤', 'Compute'),
      ask: L('API の処理をどこで実行しますか？', 'Where does the API code run?'),
      options: [
        {
          id: 'lambda',
          name: L('AWS Lambda', 'AWS Lambda'),
          short: L('Lambda', 'Lambda'),
          desc: L('リクエストが来たときだけコードを実行します。サーバーの管理は不要で、料金はリクエスト数と実行時間に対してかかります。', 'Runs your code only when a request arrives. No servers to manage; you pay per request and for execution time.'),
          glyph: 'function',
          attrs: { serverless: true, autoScaling: true, multiAz: true, managed: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'fargate',
          name: L('Amazon ECS（AWS Fargate）で常時 2 タスク', 'Amazon ECS on AWS Fargate, two tasks always on'),
          short: L('Fargate\nタスク', 'Fargate\ntask'),
          desc: L('コンテナを 2 つの AZ で常時動かし、負荷に応じてタスク数を増減します。サーバーの管理は不要ですが、コンテナイメージの保守は必要です。', 'Containers run in two AZs all the time and the task count follows the load. No servers to manage, but the container image is yours to maintain.'),
          glyph: 'container',
          attrs: { autoScaling: true, multiAz: true, selfHealing: true, managed: true, cost: 2, ops: 1, idleCost: 2 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'ec2-asg',
          name: L('EC2 Auto Scaling グループ（2 つの AZ）', 'EC2 Auto Scaling group (two AZs)'),
          short: L('Auto Scaling\n（EC2）', 'Auto Scaling\n(EC2)'),
          desc: L('EC2 インスタンスを 2 つの AZ で常時動かし、負荷に応じて台数を増減します。OS のパッチ適用は自分で行います。', 'EC2 instances run in two AZs all the time and the count follows the load. Patching the OS is your job.'),
          glyph: 'compute',
          attrs: { autoScaling: true, multiAz: true, selfHealing: true, cost: 2, ops: 2, idleCost: 2 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'ec2-one',
          name: L('EC2 インスタンス 1 台', 'One EC2 instance'),
          short: L('EC2 × 1', 'EC2 × 1'),
          desc: L('小さなインスタンスを 1 台だけ常時起動します。', 'A single small instance that runs all the time.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 2, idleCost: 1 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'data',
      label: L('データストア', 'Data store'),
      ask: L('データをどこに保存しますか？', 'Where is the data stored?'),
      options: [
        {
          id: 'ddb-ondemand',
          name: L('Amazon DynamoDB（オンデマンドモード）', 'Amazon DynamoDB (on-demand mode)'),
          short: L('DynamoDB\nオンデマンド', 'DynamoDB\non-demand'),
          desc: L('読み書きの容量を事前に指定しません。料金は実際に行った読み書きのリクエストに対してかかります。', 'No read or write capacity to specify in advance. You pay for the read and write requests you actually make.'),
          glyph: 'database',
          attrs: { serverless: true, autoScaling: true, multiAz: true, managed: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'ddb-provisioned',
          name: L('Amazon DynamoDB（プロビジョンドモード・容量固定）', 'Amazon DynamoDB (provisioned mode, fixed capacity)'),
          short: L('DynamoDB\n容量固定', 'DynamoDB\nfixed capacity'),
          desc: L('平常時に合わせた読み書きの容量を固定で指定します（Auto Scaling は設定しません）。', 'Read and write capacity is fixed at the level of a normal day (auto scaling is not configured).'),
          glyph: 'database',
          attrs: { multiAz: true, managed: true, cost: 1, ops: 1, idleCost: 1 },
          units: { r: 'active' },
        },
        {
          id: 'rds-small',
          name: L('Amazon RDS（小さな DB インスタンス 1 台）', 'Amazon RDS (one small DB instance)'),
          short: L('RDS\n（小型）', 'RDS\n(small)'),
          desc: L('使い慣れたリレーショナルデータベースを、小さな DB インスタンス 1 台（シングル AZ）で動かします。', 'A familiar relational database on one small Single-AZ DB instance.'),
          glyph: 'database',
          attrs: { managed: true, cost: 2, ops: 1, idleCost: 2 },
          units: { a: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('API リクエスト', 'API requests'), path: ['users', 'front', 'compute', 'data'] },
  ],
  requirements: [
    {
      id: 'spike',
      pillar: 'performance',
      text: L('リクエストが通常の 10 倍になっても処理を続ける', 'Keep up when requests grow to ten times normal'),
      check: { event: 'spike', flow: 'req', min: 0.95 },
      pass: L('リクエストの急増に容量が追従し、10 倍のリクエストを処理できました。', 'Capacity followed the surge and the ten-fold traffic was served.'),
      fail: L('10 倍のリクエストを処理しきれませんでした。入口・処理・データのどこか 1 か所でも容量が固定だと、そこがボトルネックになります。', 'The ten-fold traffic could not be served. If any one of the front door, compute or data has fixed capacity, that part becomes the bottleneck.'),
    },
    {
      id: 'idle',
      pillar: 'cost',
      text: L('リクエストがない時間に固定費を発生させない（アイドル時のコスト指数 0）', 'No fixed cost while there are no requests (idle cost index 0)'),
      check: { metric: 'idleCost', max: 0 },
      provenBy: 'idle',
      pass: L('どのコンポーネントも使った分に応じた課金で、リクエストがない時間の固定費はありません。', 'Every component is billed by use, so nothing accrues while there are no requests.'),
      fail: L('リクエストがない時間にも料金がかかり続けるコンポーネントがあります。', 'Some components keep costing money while there are no requests.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、人手を介さずにサービスを継続する', 'Keep serving, with no manual action, when one AZ goes down'),
      check: { event: 'az-down', flow: 'req', min: 0.99 },
      pass: L('AZ-a が停止しても、API は応答し続けました。', 'The API kept answering while AZ-a was down.'),
      fail: L('AZ-a の停止で API が止まりました。1 つの AZ にしかないコンポーネントが単一障害点になっています。', 'The AZ-a outage stopped the API. A component that lives in a single AZ is a single point of failure.'),
    },
    {
      id: 'ops',
      pillar: 'operations',
      text: L('サーバーの OS・台数・容量を自分で管理しない（運用負荷指数 0）', 'Manage no server OS, fleet size or capacity yourself (operations index 0)'),
      check: { metric: 'ops', max: 0 },
      pass: L('サーバーも容量も管理しない構成です。', 'There are no servers and no capacity to manage.'),
      fail: L('自分で管理するサーバーや容量が残っています。', 'There are still servers or capacity that you manage yourself.'),
    },
  ],
  events: [
    {
      id: 'spike',
      icon: 'surge',
      title: L('月次の締め日：リクエストが 10 倍に', 'Monthly closing day: requests grow ten-fold'),
      desc: L('締め処理が始まり、リクエストが通常の 10 倍に増えました。', 'Closing has started and requests rose to ten times normal.'),
      load: { req: 10 },
      rules: [
        {
          slot: 'front',
          when: { option: 'ec2-proxy' },
          verdict: 'bad',
          pass: 0.5,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '1 台のプロキシサーバーにすべてのリクエストが集中し、ボトルネックになりました。台数も大きさも、負荷に合わせて自動では変わりません。',
            'Every request went through one proxy server, which became the bottleneck. Neither its size nor the number of servers follows the load.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          impact: { latency: 1, badge: L('実行環境を追加中', 'Adding environments') },
          settled: { units: { r: 'scaled' }, badge: L('同時実行数を拡大', 'Concurrency scaled up') },
          why: L(
            'Lambda は、リクエストが増えるとその分だけ実行環境を自動で増やして同時に処理します。容量を事前に用意する必要はありません。新しい実行環境を初期化する間（コールドスタート）は応答が少し遅くなることがあり、同時実行数にはアカウントのクォータがあります。',
            'Lambda adds execution environments automatically as requests increase and runs them concurrently, so no capacity has to be prepared in advance. Responses can be a little slower while new environments initialize (cold starts), and concurrency is subject to an account quota.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'autoScaling', is: true },
          verdict: 'good',
          impact: { pass: 0.6, stop: 'throttle', units: { a: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { a: 'scaled', b: 'scaled' }, badge: L('容量を追加', 'Capacity added') },
          why: L(
            'Auto Scaling が負荷の増加を検知して、タスクやインスタンスを追加しました。追加した分が使えるようになるまでの間は、一部のリクエストを処理しきれませんでした。',
            'Auto scaling detected the load and added tasks or instances. Until the new capacity was ready, some requests could not be served.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          pass: 0.2,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '1 台のインスタンスでは、10 倍のリクエストを処理しきれませんでした。負荷に応じて容量を増やす仕組みがありません。',
            'One instance could not serve ten times the requests. Nothing adds capacity as the load grows.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-ondemand' },
          verdict: 'good',
          why: L(
            'オンデマンドモードのテーブルは、容量を事前に指定しなくても、リクエスト量に応じて読み書きを処理します。ただし、過去のピークの 2 倍を大きく超える急増では、一時的にスロットリングされることがあります。',
            'A table in on-demand mode serves reads and writes as the request volume changes, with no capacity to specify in advance. A surge far beyond double the previous peak can still be throttled for a while.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-provisioned' },
          verdict: 'bad',
          pass: 0.3,
          stop: 'throttle',
          units: { r: 'overload' },
          why: L(
            'プロビジョンドモードでは、指定した読み書きの容量が足りないと、リクエストがスロットリングされます。平常時に合わせて固定した容量では、10 倍のアクセスを処理できません。Auto Scaling を設定するか、オンデマンドモードを使います。',
            'In provisioned mode, requests are throttled when the capacity you specified is not enough. Capacity fixed at the level of a normal day cannot serve ten times the traffic. Configure auto scaling or use on-demand mode.',
          ),
        },
        {
          slot: 'data',
          when: { slot: 'compute', option: 'lambda' },
          verdict: 'bad',
          pass: 0.4,
          units: { a: 'overload' },
          why: L(
            'Lambda の実行環境が増えると、その数だけデータベースへの接続が開かれます。小さな DB インスタンスの接続数を使い切り、新しい接続が失敗しました。Lambda から RDS を使うときは、RDS Proxy で接続をプールして共有します。',
            'As Lambda adds execution environments, each opens its own database connections. The small DB instance ran out of connections and new ones failed. When Lambda uses RDS, pool and share connections with RDS Proxy.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          pass: 0.5,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '小さな DB インスタンス 1 台が、10 倍の負荷のボトルネックになりました。DB インスタンスの大きさは、負荷に合わせて自動では変わりません。',
            'One small DB instance became the bottleneck under ten times the load. The size of a DB instance does not change automatically with load.',
          ),
        },
      ],
    },
    {
      id: 'idle',
      icon: 'idle',
      title: L('深夜：リクエストがほとんど来ない', 'Late night: almost no requests'),
      desc: L('利用者が帰宅し、リクエストがほぼゼロになりました。この時間にも料金がかかるのはどれでしょうか。', 'Everyone has gone home and requests are close to zero. Which parts still cost money?'),
      load: { req: 0.1 },
      rules: [
        {
          slot: 'front',
          when: { option: 'apigw' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'API Gateway は、受け取った API 呼び出しの数とデータ転送量に応じた従量課金です。API が使われていない時間の固定費はありません。',
            'API Gateway is billed for the API calls it receives and the data transferred out. There is no fixed cost while the API is not in use.',
          ),
        },
        {
          slot: 'front',
          when: { option: 'alb' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'Application Load Balancer は、リクエストが来なくても、稼働している時間に対して料金がかかります。',
            'An Application Load Balancer is charged for every hour it runs, whether or not requests arrive.',
          ),
        },
        {
          slot: 'front',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'プロキシ用の EC2 インスタンスは、リクエストを処理していなくても、起動している時間に対して料金がかかります。',
            'The proxy\'s EC2 instance is charged for the time it runs, even when it handles no requests.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'Lambda の料金は、リクエスト数と実行時間に対してかかります。コードが実行されていない間は、料金が発生しません。',
            'Lambda is priced per request and for execution time. Nothing is charged while your code is not running.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'fargate' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'Fargate のタスクは、起動してから停止するまで、割り当てた vCPU とメモリに対して料金がかかります。リクエストが来ない深夜も、タスクを動かしている限り費用が発生します。',
            'A Fargate task is charged for its vCPU and memory from the moment it starts until it stops. Through the quiet night, tasks that keep running keep costing money.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'EC2 インスタンスは、リクエストを処理していなくても、起動している時間に対して料金がかかります。',
            'EC2 instances are charged for the time they run, even when they handle no requests.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-ondemand' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'オンデマンドモードでは、実際に行った読み書きのリクエストに対して料金がかかるので、使われていない容量の心配がありません（保存しているデータには、別にストレージ料金がかかります）。',
            'In on-demand mode you pay for the read and write requests you actually make, so there is no idle capacity to worry about (stored data is billed separately as storage).',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-provisioned' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'プロビジョンドモードでは、実際に使ったかどうかに関係なく、指定した読み書きの容量に対して料金がかかります。',
            'In provisioned mode you pay for the read and write capacity you specified, whether or not it is used.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'DB インスタンスは、クエリが来なくても、起動している時間に対して料金がかかります。',
            'A DB instance is charged for the time it runs, even when no queries arrive.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('AZ-a のリソースがすべて使えなくなりました。', 'Every resource in AZ-a became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        {
          slot: 'front',
          when: { option: 'ec2-proxy' },
          verdict: 'bad',
          pass: 0,
          why: L(
            '1 台のプロキシサーバーは単一障害点です。そのサーバーがある AZ-a が停止し、API 全体に到達できなくなりました。',
            'A single proxy server is a single point of failure. Its AZ went down and the whole API became unreachable.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          why: L(
            'Lambda は関数を複数の AZ で実行するため、1 つの AZ で障害が起きてもイベントを処理し続けられます。AZ を意識した配置や切り替えの作業は不要です。',
            'Lambda runs your function in multiple AZs, so it keeps processing events when one AZ has an outage. There is no AZ placement or failover for you to handle.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'multiAz', is: true },
          verdict: 'good',
          impact: { latency: 1 },
          settled: { units: { b: 'scaled' }, badge: { b: L('不足分を起動', 'Replacement launched') } },
          why: L(
            '正常な AZ で動いているタスクやインスタンスが処理を続け、失われた分は正常な AZ に自動で起動し直されました。',
            'The tasks or instances in the healthy AZ kept serving, and the lost capacity was launched again automatically in the healthy AZ.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          pass: 0,
          why: L(
            '1 台のインスタンスは単一障害点です。そのインスタンスがある AZ-a が停止し、API の処理が止まりました。',
            'A single instance is a single point of failure. Its AZ went down and the API stopped.',
          ),
        },
        {
          slot: 'data',
          when: { option: ['ddb-ondemand', 'ddb-provisioned'] },
          verdict: 'good',
          why: L(
            'DynamoDB は、リージョン内の複数の AZ にデータを自動でレプリケーションします。1 つの AZ の障害では、データも読み書きも失われません。',
            'DynamoDB replicates your data automatically across multiple AZs in the Region. Losing one AZ costs neither the data nor the ability to read and write.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          pass: 0,
          why: L(
            'シングル AZ の DB インスタンスは、その AZ が停止すると使えなくなります。',
            'A Single-AZ DB instance is unavailable while its AZ is down.',
          ),
        },
      ],
    },
  ],
  solution: { front: 'apigw', compute: 'lambda', data: 'ddb-ondemand' },
  traps: [
    { pick: { compute: 'fargate' }, fails: 'idle' },
    { pick: { compute: 'ec2-asg' }, fails: 'ops' },
    { pick: { front: 'alb' }, fails: 'idle' },
    { pick: { front: 'ec2-proxy' }, fails: 'az' },
    { pick: { data: 'ddb-provisioned' }, fails: 'spike' },
    { pick: { data: 'rds-small' }, fails: 'az' },
  ],
  learnMore: [
    {
      title: L('Lambda 関数のスケーリングと同時実行', 'Lambda function scaling and concurrency'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/lambda-concurrency.html', 'https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html'),
    },
    {
      title: L('DynamoDB のキャパシティモード（オンデマンドとプロビジョンド）', 'DynamoDB capacity modes (on-demand and provisioned)'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/capacity-mode.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html'),
    },
    {
      title: L('Lambda で Amazon RDS を使う（RDS Proxy）', 'Using Lambda with Amazon RDS (RDS Proxy)'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/services-rds.html', 'https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html'),
    },
    {
      title: L('DynamoDB の耐障害性', 'Resilience in Amazon DynamoDB'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/disaster-recovery-resiliency.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/disaster-recovery-resiliency.html'),
    },
  ],
};

export const DOJO_SCENARIOS = Object.freeze([
  HA_WEB,
  SERVERLESS_API,
]);

export function getDojoScenario(id) {
  return DOJO_SCENARIOS.find((s) => s.id === id) || null;
}
