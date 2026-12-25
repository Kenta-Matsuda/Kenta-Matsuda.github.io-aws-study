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

// ─────────────────────────────────────────────────────────────
// 3. Static site for a global audience
// ─────────────────────────────────────────────────────────────

const SG_CF = { slot: 'edge', option: 'cloudfront' };
const SG_READABLE = { slot: 'origin', option: ['public', 'oac'] };
const SG_CACHING = { all: [SG_CF, SG_READABLE, { slot: 'update', attr: 'cacheEffective', is: true }] };

/** Most views are answered from the edge cache (only when there is one and it can be filled). */
const sgEdgeCacheRule = (extra = {}) => ({ slot: 'edge', when: SG_CACHING, pass: { view: 0.2 }, stop: { view: 'hit' }, ...extra });

/** Who may read the bucket. The findings about direct access are only told in the event about it. */
const sgOriginRules = (explainDirect) => [
  {
    slot: 'origin',
    when: { option: 'private-only' },
    verdict: 'bad',
    pass: 0,
    why: L(
      'バケットは非公開で、読み取りを許可するバケットポリシーもありません。利用者からのリクエストも CloudFront からのリクエストも拒否され、サイトを表示できません。',
      'The bucket is private and no bucket policy allows reads. Requests from viewers and from CloudFront alike are denied, so the site cannot be shown.',
    ),
  },
  {
    slot: 'origin',
    when: { all: [{ option: 'oac' }, { not: SG_CF }] },
    verdict: 'bad',
    pass: 0,
    why: L(
      'オリジンアクセスコントロール（OAC）は、指定した CloudFront ディストリビューションからのリクエストだけをバケットに許可する仕組みです。CloudFront を使わない構成では、利用者のリクエストはすべて拒否されます。',
      'Origin access control (OAC) lets only the CloudFront distribution you name read the bucket. Without CloudFront in the design, every viewer request is denied.',
    ),
  },
  explainDirect
    ? {
      slot: 'origin',
      when: { option: 'oac' },
      verdict: 'good',
      pass: { direct: 0 },
      why: L(
        'バケットポリシーが、このディストリビューションの CloudFront からのリクエストだけを許可しています。S3 の URL への直接アクセスは拒否されました。',
        'The bucket policy allows requests only from CloudFront for this distribution. Direct requests to the S3 URL were denied.',
      ),
    }
    : { slot: 'origin', when: { option: 'oac' }, pass: { direct: 0 } },
  ...(explainDirect ? [{
    slot: 'origin',
    when: { option: 'public' },
    verdict: 'bad',
    units: { o: 'exposed' },
    why: L(
      'バケットを公開しているため、S3 の URL を知っていれば誰でも直接ファイルを取得できます。CloudFront 側で行うアクセス制御やログの記録を通らないアクセスを防げません。',
      'The bucket is public, so anyone who knows the S3 URL can fetch files directly. Nothing stops access that bypasses the controls and logging you apply at CloudFront.',
    ),
  }] : []),
];

const sgSilent = (rules) => rules.map(({ why, verdict, ...rest }) => rest);

const STATIC_GLOBAL = {
  id: 'static-global',
  level: 'foundational',
  exams: ['clf-c02', 'saa-c03', 'dva-c03'],
  title: L('世界中に速く届ける静的サイト', 'A static site that is fast everywhere'),
  brief: L(
    '製品サイトの HTML・画像・CSS・JavaScript を Amazon S3 に置き、世界中の利用者に配信します。海外の利用者にも速く表示し、バケットへの直接アクセスは許可せず、ファイルを更新したら古い内容が残らない構成を選んでください。',
    'The HTML, images, CSS and JavaScript of a product site live in Amazon S3 and are served worldwide. Choose a design that stays fast for viewers overseas, allows no direct access to the bucket, and leaves no old content behind after an update.',
  ),
  layers: 3,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: L('世界中の利用者', 'Viewers worldwide'), short: L('利用者', 'Viewers') },
    { id: 'deploy', layer: 1, lane: 0, slot: 'update', unit: 'u' },
    { id: 'cdn', layer: 1, lane: 1, slot: 'edge', unit: 'e' },
    { id: 'direct', layer: 1, lane: 2, glyph: 'attacker', label: L('S3 の URL への直接アクセス', 'Direct requests to the S3 URL'), short: L('直接アクセス', 'Direct access') },
    { id: 'bucket', layer: 2, lane: 1, slot: 'origin', unit: 'o' },
  ],
  links: [
    { from: 'deploy', to: 'bucket', style: 'aux' },
  ],
  slots: [
    {
      id: 'edge',
      label: L('配信の経路', 'Delivery path'),
      ask: L('利用者へどう配信しますか？', 'How does content reach the viewers?'),
      options: [
        {
          id: 'none',
          name: L('S3 から直接配信する', 'Serve straight from S3'),
          short: L('エッジなし', 'No edge'),
          desc: L('利用者は、バケットのあるリージョンの S3 へ直接アクセスします。', 'Viewers connect directly to S3 in the bucket\'s Region.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { e: 'bypass' },
        },
        {
          id: 'cloudfront',
          name: L('Amazon CloudFront', 'Amazon CloudFront'),
          short: L('CloudFront', 'CloudFront'),
          desc: L('世界各地のエッジロケーションにコンテンツをキャッシュし、利用者に近い場所から配信します。', 'Caches content at edge locations around the world and serves each viewer from one nearby.'),
          glyph: 'edge',
          attrs: { edgeCache: true, managed: true, cost: 1, ops: 0 },
          units: { e: 'active' },
        },
        {
          id: 'transfer-accel',
          name: L('Amazon S3 Transfer Acceleration', 'Amazon S3 Transfer Acceleration'),
          short: L('Transfer\nAcceleration', 'Transfer\nAcceleration'),
          desc: L('エッジロケーションを経由して、遠く離れたクライアントとバケットの間のファイル転送を高速化する、バケット単位の機能です。', 'A bucket-level feature that speeds up file transfers over long distances between clients and the bucket by routing them through edge locations.'),
          glyph: 'link',
          attrs: { cost: 1, ops: 0 },
          units: { e: 'active' },
        },
      ],
    },
    {
      id: 'origin',
      label: L('バケットのアクセス許可', 'Bucket access'),
      ask: L('S3 バケットの読み取りを誰に許可しますか？', 'Who may read the S3 bucket?'),
      options: [
        {
          id: 'public',
          name: L('バケットを公開する（全員に読み取りを許可）', 'Public bucket (anyone may read)'),
          short: L('S3\n（公開）', 'S3\n(public)'),
          desc: L('バケットポリシーで、すべての人にオブジェクトの読み取りを許可します。', 'A bucket policy lets everyone read the objects.'),
          glyph: 'storage',
          attrs: { publicRead: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'oac',
          name: L('非公開バケット ＋ オリジンアクセスコントロール（OAC）', 'Private bucket + origin access control (OAC)'),
          short: L('S3\n（OAC）', 'S3\n(OAC)'),
          desc: L('バケットは非公開のままにし、バケットポリシーで CloudFront のディストリビューションからの読み取りだけを許可します。', 'The bucket stays private and its policy allows reads only from the CloudFront distribution.'),
          glyph: 'storage',
          attrs: { privateOrigin: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'private-only',
          name: L('非公開バケット（許可の設定なし）', 'Private bucket (nothing allowed)'),
          short: L('S3\n（非公開）', 'S3\n(private)'),
          desc: L('パブリックアクセスをすべてブロックし、バケットポリシーは追加しません。', 'All public access is blocked and no bucket policy is added.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 0 },
          units: { o: 'active' },
        },
      ],
    },
    {
      id: 'update',
      label: L('更新の反映方法', 'How updates go out'),
      ask: L('ファイルを更新するとき、どう反映しますか？', 'How do you publish a changed file?'),
      options: [
        {
          id: 'overwrite',
          name: L('同じファイル名で上書きする', 'Overwrite files under the same names'),
          short: L('同じ名前で\n上書き', 'Overwrite\nsame name'),
          desc: L('新しいファイルを、同じ名前でバケットにアップロードし直します。', 'New files are uploaded to the bucket under the same names.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'invalidate',
          name: L('上書きして、CloudFront のキャッシュを無効化する', 'Overwrite, then invalidate the CloudFront cache'),
          short: L('上書き ＋\n無効化', 'Overwrite +\ninvalidation'),
          desc: L('アップロードのたびに、更新したパスのキャッシュ無効化（インバリデーション）を実行します。', 'After each upload you run an invalidation for the paths that changed.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 1, ops: 1 },
          units: { u: 'active' },
        },
        {
          id: 'versioned',
          name: L('ファイル名にバージョンを含める', 'Put a version in the file names'),
          short: L('バージョン付き\nファイル名', 'Versioned\nfile names'),
          desc: L('app.v2.js のように名前を変えてアップロードし、ページからの参照先を新しい名前に切り替えます。', 'Files are uploaded under new names such as app.v2.js and the pages are pointed at the new names.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'no-cache',
          name: L('キャッシュを使わない設定にする', 'Turn caching off'),
          short: L('キャッシュ\nなし', 'No\ncaching'),
          desc: L('常に最新のファイルを返すため、CloudFront がコンテンツをキャッシュしないように設定します。', 'So that the latest file is always returned, CloudFront is configured not to cache the content.'),
          glyph: 'config',
          attrs: { cacheEffective: false, freshOnWrite: true, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'view', kind: 'request', label: L('閲覧リクエスト', 'Page views'), path: ['users', 'edge', 'origin'] },
    { id: 'direct', kind: 'hostile', label: L('S3 への直接アクセス', 'Direct access to S3'), path: ['direct', 'origin'], base: 0 },
  ],
  baseline: {
    rules: [sgEdgeCacheRule(), ...sgSilent(sgOriginRules(false))],
  },
  requirements: [
    {
      id: 'fast',
      pillar: 'performance',
      text: L('海外の利用者にも速く表示する（応答時間を「速い」に保つ）', 'Stay fast for viewers overseas (response time stays "fast")'),
      check: { event: 'global', flow: 'view', min: 0.99, maxLatency: 0 },
      pass: L('利用者に近いエッジからコンテンツを返し、遠くの利用者にも速く表示できました。', 'Content was served from edges near the viewers, so it stayed fast far away too.'),
      fail: L('遠くの利用者にコンテンツを速く届けられませんでした。コンテンツを利用者の近くにキャッシュして配信する構成が必要です。', 'Content did not reach distant viewers quickly. It has to be cached and served close to them.'),
    },
    {
      id: 'private',
      pillar: 'security',
      text: L('S3 バケットへの直接アクセスを許可しない', 'Allow no direct access to the S3 bucket'),
      check: { event: 'direct', flow: 'direct', min: 0.99 },
      pass: L('S3 の URL への直接アクセスは拒否されました。', 'Direct requests to the S3 URL were denied.'),
      fail: L('S3 の URL から、CloudFront を通さずにファイルを取得できてしまいました。', 'Files could be fetched from the S3 URL without going through CloudFront.'),
    },
    {
      id: 'fresh',
      pillar: 'operations',
      text: L('ファイルを更新したら、古い内容を配信し続けない', 'After an update, do not keep serving the old content'),
      check: { event: 'update', flow: 'view', min: 0.95 },
      pass: L('更新のあと、新しいファイルが配信されました。', 'After the update the new files were served.'),
      fail: L('更新のあとも、新しいファイルを利用者へ届けられませんでした。', 'After the update the new files did not reach the viewers.'),
    },
  ],
  events: [
    {
      id: 'global',
      icon: 'globe',
      title: L('海外からのアクセスが増える', 'Viewers arrive from overseas'),
      desc: L('製品が海外で紹介され、バケットのあるリージョンから遠い国の利用者が増えました。', 'The product was featured abroad, and many viewers now come from countries far from the bucket\'s Region.'),
      load: { view: 3 },
      rules: [
        { slot: 'edge', when: { all: [SG_CF, { slot: 'origin', option: 'private-only' }] } },
        sgEdgeCacheRule({
          verdict: 'good',
          why: L(
            'CloudFront が、利用者に近いエッジロケーションにコンテンツをキャッシュして配信しました。多くのリクエストはオリジンの S3 まで届かず、エッジから直接応答できます。',
            'CloudFront cached the content at edge locations near the viewers and served it from there. Most requests never reach the S3 origin; the edge answers them directly.',
          ),
        }),
        {
          slot: 'edge',
          when: SG_CF,
          blame: 'update',
          verdict: 'bad',
          latency: 1,
          why: L(
            'キャッシュを使わない設定のため、すべてのリクエストがオリジンのリージョンまで転送されました。コンテンツをエッジに置いて返すという、CloudFront のいちばんの利点を活かせていません。',
            'With caching turned off, every request was forwarded to the origin\'s Region. The main benefit of CloudFront, answering from content held at the edge, goes unused.',
          ),
        },
        {
          slot: 'edge',
          when: { option: 'transfer-accel' },
          verdict: 'bad',
          latency: 1,
          why: L(
            'S3 Transfer Acceleration は、遠く離れたクライアントとバケットの間のファイル転送（世界各地からのアップロードなど）を高速化する機能です。コンテンツをエッジにキャッシュする機能ではないため、閲覧のたびにバケットのあるリージョンまでリクエストが届きます。',
            'S3 Transfer Acceleration speeds up file transfers over long distances between clients and the bucket, such as uploads from around the world. It does not cache content at the edge, so every view still travels to the bucket\'s Region.',
          ),
        },
        {
          slot: 'edge',
          verdict: 'bad',
          latency: 2,
          why: L(
            'バケットのあるリージョンから遠い利用者ほど、応答に時間がかかりました。コンテンツを利用者の近くにキャッシュする仕組みがありません。',
            'The farther a viewer was from the bucket\'s Region, the longer the response took. Nothing caches the content close to the viewers.',
          ),
        },
        ...sgOriginRules(false),
      ],
    },
    {
      id: 'direct',
      icon: 'attack',
      title: L('S3 の URL へ直接アクセスが来る', 'Requests go straight to the S3 URL'),
      desc: L('バケットの URL を知った第三者が、CloudFront を通さずにファイルを取得しようとしています。', 'Someone who learned the bucket URL is trying to fetch files without going through CloudFront.'),
      load: { direct: 1 },
      rules: [
        sgEdgeCacheRule(),
        ...sgOriginRules(true),
      ],
    },
    {
      id: 'update',
      icon: 'update',
      title: L('サイトを更新してデプロイ', 'A new version of the site is deployed'),
      desc: L('CSS と JavaScript を修正して、新しいファイルをバケットに配置しました。', 'The CSS and JavaScript were fixed and the new files were placed in the bucket.'),
      rules: [
        {
          slot: 'update',
          when: { all: [{ not: SG_CF }, { slot: 'origin', option: 'public' }] },
          verdict: 'good',
          why: L(
            'エッジにキャッシュを持たない構成なので、バケットのファイルを更新すれば、次のリクエストから新しい内容が返ります。',
            'Nothing is cached at the edge in this design, so once the file in the bucket changes, the next request gets the new content.',
          ),
        },
        // Nobody can open the site in these designs (the bucket rules say so): no verdict on the update.
        { slot: 'update', when: { not: SG_CF } },
        { slot: 'update', when: { slot: 'origin', option: 'private-only' } },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'overwrite' },
          verdict: 'bad',
          pass: { view: 0.2 },
          stop: { view: 'stale' },
          badge: L('古いキャッシュ', 'Stale cache'),
          why: L(
            '同じファイル名で上書きしただけでは、エッジロケーションは、キャッシュの有効期限が切れるまで古いファイルを返し続けます。',
            'After a plain overwrite under the same name, edge locations keep returning the old file until it expires from their cache.',
          ),
        },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'invalidate' },
          verdict: 'warn',
          impact: { badge: L('キャッシュを無効化', 'Cache invalidated') },
          settled: { pass: { view: 0.2 }, stop: { view: 'hit' } },
          why: L(
            'キャッシュを無効化したので、エッジは次のリクエストで新しいファイルをオリジンから取得しました。ただし AWS は、無効化よりもファイル名にバージョンを含める方法を推奨しています。期限切れを待つ必要がなく、無効化の料金もかからないためです。',
            'The invalidation made the edge fetch the new file from the origin on the next request. AWS recommends versioned file names over invalidation, though: there is no expiry to wait for and no invalidation to pay for.',
          ),
        },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'versioned' },
          verdict: 'good',
          pass: { view: 0.2 },
          stop: { view: 'hit' },
          why: L(
            'ファイル名にバージョンを含めたので、新しいファイルは別のオブジェクトとして、すぐに配信されました。古いキャッシュの期限切れを待つ必要も、無効化の料金も不要です。',
            'Because the version is part of the file name, the new file is a different object and was served right away. There is no old cache entry to wait out and no invalidation to pay for.',
          ),
        },
        {
          slot: 'update',
          verdict: 'warn',
          why: L(
            'キャッシュを使わない設定なので、更新した内容はすぐに返ります。ただし、すべてのリクエストがオリジンまで届く構成のままです。',
            'With caching off, the updated content is returned immediately. Every request still travels to the origin, though.',
          ),
        },
        ...sgOriginRules(false),
      ],
    },
  ],
  solution: { edge: 'cloudfront', origin: 'oac', update: 'versioned' },
  traps: [
    { pick: { update: 'overwrite' }, fails: 'fresh' },
    { pick: { update: 'no-cache' }, fails: 'fast' },
    { pick: { origin: 'public' }, fails: 'private' },
    { pick: { origin: 'private-only' }, fails: 'fast' },
    { pick: { edge: 'transfer-accel', origin: 'public' }, fails: 'fast' },
    { pick: { edge: 'none', origin: 'public' }, fails: 'fast' },
  ],
  learnMore: [
    {
      title: L('Amazon S3 オリジンへのアクセスを制限する（OAC）', 'Restrict access to an Amazon S3 origin (OAC)'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html'),
    },
    {
      title: L('ファイルのバージョニングで CloudFront のコンテンツを更新する', 'Use file versioning to update content with CloudFront'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html'),
    },
    {
      title: L('Amazon S3 Transfer Acceleration', 'Amazon S3 Transfer Acceleration'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/transfer-acceleration.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/transfer-acceleration.html'),
    },
  ],
};

// ─────────────────────────────────────────────────────────────
// 4. Decoupled order intake
// ─────────────────────────────────────────────────────────────

const AO_SQS = { slot: 'link', option: 'sqs' };
const AO_ONE = { slot: 'workers', option: 'one' };
const AO_PEAK = { slot: 'workers', option: 'fixed-peak' };

/** The failure-handling setting only exists on an SQS queue: draw it dimmed otherwise. */
const AO_FAILURE_UNUSED = { slot: 'failure', when: { not: AO_SQS }, units: { h: 'idle' } };

const AO_WHY_BUFFER = L(
  '注文が殺到しても、SQS がメッセージを保持し、ワーカーは自分のペースで取り出しました。受付側と処理側をキューで疎結合にすると、処理が追いつかない間も注文は失われません。',
  'However many orders arrived, SQS held the messages and the workers pulled them at their own pace. With a queue decoupling intake from processing, orders are not lost while processing lags behind.',
);

const AO_WHY_SNS = L(
  'SNS は、発行されたメッセージをすぐに受信側へ配信（プッシュ）します。受信側が受け取れないと配信は失敗し、SNS は配信ポリシーに従って再試行しますが、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
  'SNS pushes each published message to its subscribers at once. When the subscriber cannot take it, the delivery fails; SNS retries according to the delivery policy and then discards the message once the retries are used up (unless the subscription has a dead-letter queue).',
);

const AO_WHY_SYNC = L(
  '同期呼び出しでは、ワーカーが受け取れない注文は、その場でエラーになります。受付と処理の間に、注文を預かっておく場所がありません。',
  'With a synchronous call, an order the workers cannot take fails on the spot. Nothing between intake and processing holds on to it.',
);

const ASYNC_ORDERS = {
  id: 'async-orders',
  level: 'associate',
  exams: ['saa-c03', 'dva-c03', 'sap-c03'],
  title: L('注文を 1 件も失わない受付', 'Order intake that never drops an order'),
  brief: L(
    'EC サイトの注文受付を設計します。受付 API が注文を受け取り、後段のワーカーが在庫の引き当てと決済を行います。セール開始直後の注文の殺到、ワーカーの異常終了、処理できない不正なデータがあっても、注文を失わない構成を選んでください。',
    'Design the order intake of an online shop. An order API accepts orders and workers behind it reserve stock and take payment. Choose a design that loses no order through the rush at the start of a sale, a worker crash, or a malformed message.',
  ),
  layers: 4,
  zones: [],
  nodes: [
    { id: 'customers', layer: 0, lane: 1, glyph: 'users', label: L('購入者', 'Shoppers') },
    { id: 'api', layer: 1, lane: 1, glyph: 'gateway', label: L('注文受付 API', 'Order API'), short: L('受付 API', 'Order API') },
    { id: 'buffer', layer: 2, lane: 1, slot: 'link', unit: 'q' },
    { id: 'handling', layer: 2, lane: 2, slot: 'failure', unit: 'h' },
    { id: 'wk-t', layer: 3, lane: 0, slot: 'workers', unit: 't' },
    { id: 'wk-m', layer: 3, lane: 1, slot: 'workers', unit: 'm' },
    { id: 'wk-b', layer: 3, lane: 2, slot: 'workers', unit: 'b' },
  ],
  links: [
    { from: 'buffer', to: 'handling', style: 'aux', when: AO_SQS },
  ],
  gauges: [
    { id: 'backlog', label: L('キューの滞留', 'Queue backlog') },
  ],
  slots: [
    {
      id: 'link',
      label: L('受付と処理のつなぎ方', 'Link between intake and processing'),
      ask: L('受付 API からワーカーへ、注文をどう渡しますか？', 'How do orders get from the order API to the workers?'),
      options: [
        {
          id: 'sync',
          name: L('受付 API からワーカーを直接呼び出す（同期）', 'The order API calls the workers directly (synchronous)'),
          short: L('直接\n呼び出し', 'Direct\ncall'),
          desc: L('受付 API が、ワーカーの処理が終わるまで待ってから応答します。間に入るサービスはありません。', 'The order API waits for a worker to finish before it answers. Nothing sits in between.'),
          glyph: 'none',
          attrs: { durableQueue: false, cost: 0, ops: 0 },
          units: { q: 'bypass' },
        },
        {
          id: 'sns',
          name: L('Amazon SNS トピックからワーカーへプッシュ配信', 'Amazon SNS topic pushing to the workers'),
          short: L('SNS\nトピック', 'SNS\ntopic'),
          desc: L('受付 API が注文をトピックに発行し、SNS がワーカーの HTTPS エンドポイントへすぐに配信します。', 'The order API publishes each order to a topic and SNS delivers it at once to the workers\' HTTPS endpoint.'),
          glyph: 'topic',
          attrs: { durableQueue: false, managed: true, cost: 1, ops: 0 },
          units: { q: 'active' },
        },
        {
          id: 'sqs',
          name: L('Amazon SQS キュー', 'Amazon SQS queue'),
          short: L('SQS\nキュー', 'SQS\nqueue'),
          desc: L('受付 API が注文をキューに入れ、ワーカーが自分のペースでキューから取り出して処理します。', 'The order API puts each order on a queue and the workers pull from it at their own pace.'),
          glyph: 'queue',
          attrs: { durableQueue: true, managed: true, cost: 1, ops: 0 },
          units: { q: 'active' },
        },
      ],
    },
    {
      id: 'workers',
      label: L('処理ワーカー', 'Workers'),
      ask: L('ワーカーを何台、どう動かしますか？', 'How many workers run, and how?'),
      options: [
        {
          id: 'one',
          name: L('EC2 インスタンス 1 台', 'One EC2 instance'),
          short: L('ワーカー\n× 1', 'Worker\n× 1'),
          desc: L('ワーカーを 1 台だけ常時起動します。', 'A single worker that runs all the time.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'fixed-peak',
          name: L('ピークに合わせた台数を常時起動', 'A fleet sized for the peak, always on'),
          short: L('ワーカー\n（常時）', 'Worker\n(always on)'),
          desc: L('セールのピークを処理できる台数を、常に動かしておきます。台数は自動では変わりません。', 'Enough workers for the sale peak run around the clock. The count never changes by itself.'),
          glyph: 'compute',
          attrs: { peakSized: true, cost: 4, ops: 1 },
          units: { t: 'active', m: 'active', b: 'active' },
        },
        {
          id: 'asg',
          name: L('Auto Scaling グループ（処理待ちの量に応じて増減）', 'Auto Scaling group (follows the work waiting)'),
          short: L('Auto Scaling\nワーカー', 'Auto Scaling\nworkers'),
          desc: L('処理待ちの量に応じてワーカーの台数を増減し、異常なインスタンスは自動で置き換えます。', 'The number of workers follows the amount of work waiting, and unhealthy instances are replaced automatically.'),
          glyph: 'compute',
          attrs: { autoScaling: true, selfHealing: true, backlogScaling: true, cost: 2, ops: 0 },
          units: { t: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'failure',
      label: L('失敗したメッセージの扱い', 'Handling of failed messages'),
      ask: L('キューから受け取ったメッセージを、いつ削除し、失敗したらどうしますか？', 'When is a received message deleted, and what happens when processing fails?'),
      options: [
        {
          id: 'delete-first',
          name: L('受信したらすぐ削除してから処理する', 'Delete each message on receipt, then process it'),
          short: L('受信直後に\n削除', 'Delete on\nreceipt'),
          desc: L('キューから受け取ったメッセージを先に削除し、そのあとで処理します。同じメッセージが再び届くことはありません。', 'A message is deleted right after it is received and processed afterwards. The same message never comes back.'),
          glyph: 'config',
          attrs: { deleteAfterProcess: false, redrive: false, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
        {
          id: 'retry-forever',
          name: L('処理後に削除し、失敗したら何度でも再試行する', 'Delete after processing; retry failures without limit'),
          short: L('無制限に\n再試行', 'Retry\nforever'),
          desc: L('処理が成功してからメッセージを削除します。失敗したメッセージは、成功するか保持期間（最長 14 日）が過ぎるまで、何度でも受信し直します。', 'A message is deleted only after it is processed. A failed message is received again and again until it succeeds or its retention period (14 days at most) ends.'),
          glyph: 'config',
          attrs: { deleteAfterProcess: true, redrive: false, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
        {
          id: 'dlq',
          name: L('処理後に削除し、繰り返し失敗したらデッドレターキューへ', 'Delete after processing; repeated failures go to a dead-letter queue'),
          short: L('デッドレター\nキュー', 'Dead-letter\nqueue'),
          desc: L('処理が成功してからメッセージを削除します。決めた回数（maxReceiveCount）を超えて受信されたメッセージは、デッドレターキューへ移します。', 'A message is deleted only after it is processed. One received more than a set number of times (maxReceiveCount) is moved to a dead-letter queue.'),
          glyph: 'queue',
          attrs: { deleteAfterProcess: true, redrive: true, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文', 'Orders'), path: ['customers', 'api', 'link', 'workers'] },
    { id: 'bad', kind: 'request', label: L('処理できないメッセージ', 'Unprocessable messages'), path: ['api', 'link', 'workers'], base: 0, count: false },
  ],
  baseline: {
    rules: [AO_FAILURE_UNUSED],
  },
  requirements: [
    {
      id: 'no-loss',
      pillar: 'reliability',
      text: L('注文が殺到しても 1 件も失わず、処理の滞留も解消する', 'Lose no order in the rush, and clear the backlog'),
      check: { event: 'burst', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
      pass: L('殺到した注文を 1 件も失わず、滞留させずに処理できました。', 'Every order of the rush was processed; none was lost and no backlog remained.'),
      fail: L('注文の殺到に耐えられませんでした。処理が追いつかない間に注文を預かっておく場所と、処理側を増やす仕組みの両方が必要です。', 'The design did not cope with the rush. It needs both a place to hold orders while processing lags and a way to add processing capacity.'),
    },
    {
      id: 'crash',
      pillar: 'reliability',
      text: L('ワーカーが処理中に止まっても注文を失わず、自動で処理を再開する', 'Lose no order when a worker dies mid-processing, and resume automatically'),
      check: { event: 'crash', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
      pass: L('止まったワーカーが処理していた注文は別のワーカーが引き継ぎ、1 件も失われませんでした。', 'Another worker took over what the dead one was processing; no order was lost.'),
      fail: L('ワーカーの異常終了で、注文が失われたか、処理が止まったままになりました。', 'The crash lost orders or left processing stopped.'),
    },
    {
      id: 'poison',
      pillar: 'operations',
      text: L('処理できないメッセージを隔離し、後から調べられるようにする', 'Set aside messages that cannot be processed so they can be examined later'),
      check: { event: 'poison', slot: ['failure', 'link'] },
      pass: L('処理できないメッセージはデッドレターキューに隔離され、ほかの注文の処理は続きました。', 'The unprocessable message was set aside in the dead-letter queue and other orders kept flowing.'),
      fail: L('処理できないメッセージを隔離できませんでした。', 'The unprocessable message could not be set aside.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（ピーク時の台数を常時動かさない）', 'Keep the cost index at 3 or below (do not run the peak fleet all the time)'),
      check: { metric: 'cost', max: 3 },
      pass: L('必要なときだけワーカーを増やす構成で、コスト指数を目安の範囲に収めました。', 'Workers are added only when needed, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。ピークに合わせた台数を常時動かす構成は、平常時の無駄が大きくなります。', 'The cost index is over the target. A fleet sized for the peak wastes money in normal hours.'),
    },
  ],
  events: [
    {
      id: 'burst',
      icon: 'surge',
      title: L('セール開始：注文が殺到', 'Sale starts: orders pour in'),
      desc: L('セールの開始と同時に、注文が通常の 8 倍に増えました。', 'The moment the sale opened, orders rose to eight times normal.'),
      load: { orders: 8 },
      rules: [
        AO_FAILURE_UNUSED,
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_ONE] },
          verdict: 'good',
          pass: { orders: 0.2 },
          stop: 'queue',
          gauge: { backlog: 1 },
          badge: L('滞留が増加中', 'Backlog growing'),
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_PEAK] },
          verdict: 'good',
          gauge: { backlog: 0.1 },
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { option: 'sqs' },
          verdict: 'good',
          impact: { pass: { orders: 0.35 }, stop: 'queue', gauge: { backlog: 0.8 }, badge: L('注文を保持中', 'Holding orders') },
          settled: { gauge: { backlog: 0.15 } },
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sns' }, AO_PEAK] },
          verdict: 'warn',
          why: L(
            'ワーカーが常にピークを処理できる台数なので、今回は配信に失敗しませんでした。ただし SNS は、受信側のペースに合わせてメッセージを保持しておく仕組みではありません。受信側が処理しきれなくなれば、配信は失敗します。',
            'The fleet is always big enough for the peak, so no delivery failed this time. SNS does not hold messages for a subscriber to take at its own pace, though; once the subscriber cannot keep up, deliveries fail.',
          ),
        },
        { slot: 'link', when: { option: 'sns' }, verdict: 'bad', why: AO_WHY_SNS },
        {
          slot: 'link',
          when: AO_PEAK,
          verdict: 'warn',
          why: L(
            'ワーカーが常にピークを処理できる台数なので、今回は失われませんでした。ただし受付と処理が直接つながっているため、処理側が詰まれば、受付もそのまま失敗します。',
            'The fleet is always big enough for the peak, so nothing was lost this time. Intake and processing are tied together, though: when processing stalls, intake fails with it.',
          ),
        },
        { slot: 'link', verdict: 'bad', why: AO_WHY_SYNC },
        {
          slot: 'workers',
          when: { all: [{ option: 'one' }, AO_SQS] },
          verdict: 'bad',
          latency: 2,
          units: { m: 'overload' },
          why: L(
            'ワーカーが 1 台のままなので、キューの滞留が解消されません。注文は失われていませんが、処理が終わるまでの待ち時間が伸び続けています。',
            'With a single worker the backlog in the queue never clears. No order is lost, but the wait for processing keeps growing.',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'one' },
          verdict: 'bad',
          pass: { orders: 0.2 },
          units: { m: 'overload' },
          why: L(
            '1 台のワーカーでは、殺到した注文を受け取りきれませんでした。',
            'One worker could not take the rush of orders.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, AO_SQS] },
          verdict: 'good',
          impact: { latency: 1, units: { t: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { t: 'scaled', b: 'scaled' }, badge: L('ワーカーを追加', 'Workers added') },
          why: L(
            'キューにたまったメッセージの量をもとに Auto Scaling がワーカーを追加し、滞留を解消しました。待っている仕事の量に合わせて処理側を増減できるのは、キューで疎結合にしているからです。',
            'Auto Scaling added workers based on the amount of messages waiting in the queue and cleared the backlog. Sizing the processing side by the work that is waiting is possible because the queue decouples the two.',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'asg' },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { t: 'scaled', b: 'scaled' } },
          why: L(
            'Auto Scaling がワーカーを追加しましたが、追加が終わるまでの間に届いて処理しきれなかった注文は、預かっておくキューがないため失われました。',
            'Auto Scaling added workers, but orders beyond what the fleet could take before they were ready had no queue to wait in and were lost.',
          ),
        },
        {
          slot: 'workers',
          verdict: 'warn',
          why: L(
            'ピークに合わせた台数を常時動かしているので処理できましたが、平常時はその大半が使われていません。',
            'A fleet sized for the peak handled the rush, but most of it sits unused in normal hours.',
          ),
        },
      ],
    },
    {
      id: 'crash',
      icon: 'crash',
      title: L('ワーカーが処理中に異常終了', 'A worker crashes mid-processing'),
      desc: L('注文を処理していたワーカーが、処理の途中で異常終了しました。', 'A worker that was processing orders crashed in the middle of its work.'),
      rules: [
        AO_FAILURE_UNUSED,
        { slot: 'workers', when: { all: [{ option: 'one' }, AO_SQS] }, units: { m: 'down' } },
        {
          slot: 'workers',
          when: { option: 'one' },
          verdict: 'bad',
          pass: { orders: 0 },
          units: { m: 'down' },
          why: L(
            'ワーカーは 1 台だけで、自動で置き換える仕組みもありません。復旧するまでの注文は、すべて失敗しました。',
            'There is only one worker and nothing replaces it automatically. Every order failed until it was brought back.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, AO_SQS] },
          verdict: 'good',
          impact: { units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループが、異常終了したインスタンスを検知して、新しいインスタンスに置き換えました。',
            'The Auto Scaling group detected the failed instance and replaced it with a new one.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, { slot: 'link', option: 'sns' }] },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループがインスタンスを置き換えましたが、置き換えが終わるまでの間、止まったワーカーへの配信は失敗しました。SNS は配信ポリシーに従って再試行しますが、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
            'The Auto Scaling group replaced the instance, but until that was done, deliveries to the dead worker failed. SNS retries according to the delivery policy and then discards the message once the retries are used up (unless the subscription has a dead-letter queue).',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'asg' },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループがインスタンスを置き換えましたが、置き換えが終わるまでの間、止まったワーカーへ送られた注文は失敗しました。預かっておく場所がないため、失敗した注文はそのまま失われます。',
            'The Auto Scaling group replaced the instance, but until that was done, orders sent to the dead worker failed. With nowhere to wait, a failed order is simply lost.',
          ),
        },
        {
          slot: 'workers',
          verdict: 'warn',
          units: { t: 'down' },
          why: L(
            '残りのワーカーが処理を続けました。ただし、失われた 1 台は自動では補充されません。',
            'The remaining workers kept going. The lost one is not replaced automatically, though.',
          ),
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_ONE] },
          blame: 'workers',
          verdict: 'bad',
          pass: { orders: 0 },
          stop: 'queue',
          latency: 3,
          gauge: { backlog: 1 },
          badge: L('滞留が増加中', 'Backlog growing'),
          why: L(
            'SQS は注文を保持し続けていますが、取り出して処理するワーカーがいません。ワーカーは 1 台だけで、自動で置き換える仕組みもないため、誰かが復旧させるまで注文の処理は止まったままです。',
            'SQS keeps holding the orders, but no worker is left to pull them. There was only one, and nothing replaces it automatically, so processing stays stopped until someone brings it back.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'sqs' },
          verdict: 'good',
          impact: { pass: { orders: 0.6 }, stop: 'queue', gauge: { backlog: 0.5 }, badge: L('注文を保持中', 'Holding orders') },
          settled: { gauge: { backlog: 0.1 } },
          why: L(
            'ワーカーが減っている間も、SQS は注文を保持し続けました。残ったワーカーと置き換わったワーカーが、たまった注文を順に処理しています。',
            'While a worker was missing, SQS kept holding the orders. The remaining and the replacement workers are working through what piled up.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sns' },
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            'ワーカーが応答する前に異常終了したため、SNS はその配信を失敗として扱い、再試行します。しかし SNS はメッセージを保持し続ける仕組みではなく、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
            'The worker died before it answered, so SNS treated the delivery as failed and retries it. SNS does not keep holding messages, though: once the retries are used up, the message is discarded (unless the subscription has a dead-letter queue).',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            '同期呼び出しでは、処理中だった注文は、ワーカーの異常終了と一緒に失われます。やり直しは、呼び出し側で作り込むしかありません。',
            'With a synchronous call, the orders in progress are lost together with the worker. Any retry has to be built into the caller.',
          ),
        },
        { slot: 'failure', when: AO_ONE },
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'delete-first' },
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            'メッセージを受信した直後に削除していたため、処理中だった注文は、ワーカーの異常終了と一緒に失われました。キューにはもう残っていないので、再び配信されることもありません。',
            'The messages were deleted as soon as they were received, so the orders in progress were lost with the worker. They are no longer in the queue, so they will never be delivered again.',
          ),
        },
        {
          slot: 'failure',
          verdict: 'good',
          why: L(
            '処理が終わる前にワーカーが止まったため、メッセージは削除されませんでした。可視性タイムアウトが過ぎると再びキューから受信できるようになり、別のワーカーが処理しました。同じメッセージが 2 回届いても困らないよう、処理はべき等にしておきます。',
            'The worker stopped before it finished, so the message was never deleted. Once the visibility timeout passed it became receivable again and another worker processed it. Make the processing idempotent, because the same message can arrive twice.',
          ),
        },
      ],
    },
    {
      id: 'poison',
      icon: 'poison',
      title: L('処理できないメッセージが届く', 'A message that cannot be processed arrives'),
      desc: L('形式の誤った注文データが届きました。何度処理しても、必ず失敗します。', 'A malformed order arrived. Processing it fails every time.'),
      load: { bad: 0.25 },
      rules: [
        AO_FAILURE_UNUSED,
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'dlq' },
          verdict: 'good',
          pass: { bad: 0 },
          stop: { bad: 'park' },
          sink: { bad: 'handling' },
          why: L(
            '受信された回数が maxReceiveCount を超えたメッセージは、デッドレターキューへ移されました。ほかの注文の処理は止まらず、失敗したメッセージは後から調べて再処理できます。',
            'A message received more times than maxReceiveCount was moved to the dead-letter queue. Other orders kept flowing, and the failed message can be examined and reprocessed later.',
          ),
        },
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'retry-forever' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'loop' },
          sink: { bad: 'buffer' },
          latency: { orders: 1 },
          why: L(
            '失敗したメッセージは、可視性タイムアウトのたびにキューへ戻り、何度も受信されては失敗を繰り返しました。メッセージの保持期間（最長 14 日）が過ぎて削除されるまで、ワーカーの処理能力が無駄に使われ、問題のメッセージだけを取り出して調べることもできません。',
            'The failing message returned to the queue after every visibility timeout and was received and failed again and again. Until its retention period (14 days at most) ends and it is deleted, it keeps wasting worker capacity, and it is never set aside for examination.',
          ),
        },
        {
          slot: 'failure',
          at: 'workers',
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            '受信した直後に削除していたため、処理に失敗したメッセージは、再試行も隔離もされずに失われました。何が届いていたのかを、後から調べることもできません。',
            'The message was deleted on receipt, so when processing failed it was neither retried nor set aside; it was simply lost. There is nothing left to examine afterwards.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sns' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            'ワーカーが 5xx か 429 のエラーを返すと、SNS は配信ポリシーに従って再試行します。それ以外の応答は恒久的な失敗とみなされ、再試行されません。どちらの場合も、サブスクリプションにデッドレターキューを設定しない限り、配信できなかったメッセージは破棄されます。',
            'When the worker returns a 5xx or 429 error, SNS retries the delivery according to the delivery policy. Any other error counts as a permanent failure and is not retried. Either way, unless the subscription has a dead-letter queue, a message that could not be delivered is discarded.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sync' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            '同期呼び出しでは、処理できないリクエストは、呼び出し元にエラーとして返るだけです。失敗したデータを隔離して後から調べる仕組みは、自分で作る必要があります。',
            'With a synchronous call, a request that cannot be processed just returns an error to the caller. Setting the failed data aside for later examination is something you have to build yourself.',
          ),
        },
      ],
    },
  ],
  solution: { link: 'sqs', workers: 'asg', failure: 'dlq' },
  traps: [
    { pick: { link: 'sns' }, fails: 'no-loss' },
    { pick: { link: 'sync' }, fails: 'crash' },
    { pick: { workers: 'one' }, fails: 'no-loss' },
    { pick: { workers: 'fixed-peak' }, fails: 'cost' },
    { pick: { failure: 'delete-first' }, fails: 'crash' },
    { pick: { failure: 'retry-forever' }, fails: 'poison' },
  ],
  learnMore: [
    {
      title: L('Amazon SQS の可視性タイムアウト', 'Amazon SQS visibility timeout'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html'),
    },
    {
      title: L('Amazon SQS のデッドレターキュー', 'Amazon SQS dead-letter queues'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html'),
    },
    {
      title: L('Amazon SQS に基づくスケーリングポリシー', 'Scaling policy based on Amazon SQS'),
      url: L('https://docs.aws.amazon.com/ja_jp/autoscaling/ec2/userguide/as-using-sqs-queue.html', 'https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html'),
    },
    {
      title: L('Amazon SNS メッセージ配信の再試行', 'Amazon SNS message delivery retries'),
      url: L('https://docs.aws.amazon.com/ja_jp/sns/latest/dg/sns-message-delivery-retries.html', 'https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html'),
    },
  ],
};

// ─────────────────────────────────────────────────────────────
// 5. Read-heavy catalogue: caching strategies
// ─────────────────────────────────────────────────────────────

const RH_CACHED = { slot: 'cache', option: 'elasticache' };

/** The caching strategy only exists with ElastiCache: draw it dimmed otherwise. */
const RH_STRATEGY_UNUSED = { slot: 'strategy', when: { not: RH_CACHED }, units: { s: 'idle' } };

const RH_BADGE_DAX = L('RDS では使えない', 'Not for RDS');
const RH_BADGE_STALE = L('古い価格のまま', 'Old prices');

const RH_WHY_DAX = L(
  'DAX（DynamoDB Accelerator）は、DynamoDB と互換性のある、DynamoDB のためのキャッシュサービスです。このシステムのデータは Amazon RDS にあるため、DAX では読み取りをキャッシュできません。',
  'DAX (DynamoDB Accelerator) is a DynamoDB-compatible caching service, built for DynamoDB. The data of this system lives in Amazon RDS, so DAX cannot cache its reads.',
);

const READ_HEAVY = {
  id: 'read-heavy',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03'],
  title: L('読み取りが集中する商品ページ', 'A product page that everyone reads at once'),
  brief: L(
    '商品カタログの API です。リクエストの大半は同じ商品データの読み取りで、データは Amazon RDS にあります。テレビで紹介されて読み取りが急増しても速く応答し、価格を更新したら古い価格を返さない構成を、コストを抑えて選んでください。',
    'This is a product catalogue API. Most requests read the same product data, which lives in Amazon RDS. Choose a design, at low cost, that stays fast when a TV feature multiplies the reads and never returns an old price after an update.',
  ),
  layers: 4,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'app', layer: 1, lane: 1, glyph: 'compute', label: L('アプリケーション', 'Application'), short: L('アプリ', 'App') },
    { id: 'strat', layer: 2, lane: 0, slot: 'strategy', unit: 's' },
    { id: 'cache-node', layer: 2, lane: 1, slot: 'cache', unit: 'c' },
    { id: 'db-s', layer: 3, lane: 0, slot: 'db', unit: 's' },
    { id: 'db-p', layer: 3, lane: 1, slot: 'db', unit: 'p' },
    { id: 'db-r', layer: 3, lane: 2, slot: 'db', unit: 'r' },
  ],
  links: [
    { from: 'strat', to: 'cache-node', style: 'aux', when: RH_CACHED },
    { from: 'db-p', to: 'db-s', style: 'replication', when: { slot: 'db', option: ['multi-az', 'replicas'] } },
    { from: 'db-p', to: 'db-r', style: 'replication', when: { slot: 'db', option: 'replicas' } },
  ],
  slots: [
    {
      id: 'cache',
      label: L('キャッシュ', 'Cache'),
      ask: L('アプリケーションとデータベースの間に、何を置きますか？', 'What sits between the application and the database?'),
      options: [
        {
          id: 'none',
          name: L('キャッシュを使わない', 'No cache'),
          short: L('キャッシュ\nなし', 'No\ncache'),
          desc: L('アプリケーションは、毎回データベースから読み取ります。', 'The application reads from the database every time.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'bypass' },
        },
        {
          id: 'elasticache',
          name: L('Amazon ElastiCache', 'Amazon ElastiCache'),
          short: L('ElastiCache', 'ElastiCache'),
          desc: L('アプリケーションとデータベースの間に置く、インメモリのキャッシュです。アプリケーションは先にキャッシュを調べ、なければデータベースから読み取ります。', 'An in-memory cache between the application and the database. The application checks the cache first and reads from the database on a miss.'),
          glyph: 'cache',
          attrs: { appCache: true, managed: true, cost: 1, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'dax',
          name: L('Amazon DynamoDB Accelerator（DAX）', 'Amazon DynamoDB Accelerator (DAX)'),
          short: L('DAX', 'DAX'),
          desc: L('読み取りを高速化する、マネージドなインメモリキャッシュです。', 'A managed in-memory cache that speeds up reads.'),
          glyph: 'cache',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { c: 'bypass' },
        },
      ],
    },
    {
      id: 'db',
      label: L('データベースの構成', 'Database setup'),
      ask: L('データベース（Amazon RDS）をどう構成しますか？', 'How do you set up the database (Amazon RDS)?'),
      options: [
        {
          id: 'single',
          name: L('現在のまま（DB インスタンス 1 台）', 'Leave it as it is (one DB instance)'),
          short: L('RDS\n（1 台）', 'RDS\n(one)'),
          desc: L('DB インスタンス 1 台で、読み取りも書き込みも処理します。', 'One DB instance handles both reads and writes.'),
          glyph: 'database',
          attrs: { managed: true, cost: 2, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'scale-up',
          name: L('より大きなインスタンスクラスに変更する', 'Move to a larger instance class'),
          short: L('RDS\n（大型）', 'RDS\n(large)'),
          desc: L('DB インスタンスを、ピーク時の読み取りを処理できる大きさに変更します。', 'The DB instance is resized so that it can handle the peak of reads.'),
          glyph: 'database',
          attrs: { peakSized: true, managed: true, cost: 4, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'multi-az',
          name: L('マルチ AZ 配置にする', 'Make it a Multi-AZ deployment'),
          short: L('RDS\nマルチ AZ', 'RDS\nMulti-AZ'),
          unitShort: { p: L('RDS\nプライマリ', 'RDS\nprimary'), s: L('RDS\nスタンバイ', 'RDS\nstandby') },
          desc: L('別の AZ にスタンバイを持ち、データを同期的にレプリケーションします（マルチ AZ DB インスタンスデプロイ）。', 'Keeps a standby in another AZ with synchronous replication (a Multi-AZ DB instance deployment).'),
          glyph: 'database',
          attrs: { multiAz: true, autoFailover: true, managed: true, cost: 3, ops: 0 },
          units: { p: 'active', s: 'standby' },
        },
        {
          id: 'replicas',
          name: L('リードレプリカを追加する', 'Add read replicas'),
          short: L('RDS ＋\nリードレプリカ', 'RDS +\nread replicas'),
          unitShort: { p: L('RDS\nプライマリ', 'RDS\nprimary'), s: L('リード\nレプリカ', 'Read\nreplica'), r: L('リード\nレプリカ', 'Read\nreplica') },
          desc: L('読み取り専用のレプリカを追加し、アプリケーションの読み取りを振り分けます。レプリケーションは非同期です。', 'Read-only replicas are added and the application spreads its reads over them. Replication is asynchronous.'),
          glyph: 'database',
          attrs: { readScaling: true, managed: true, cost: 3, ops: 1 },
          units: { p: 'active', s: 'replica', r: 'replica' },
        },
      ],
    },
    {
      id: 'strategy',
      label: L('キャッシュ戦略', 'Caching strategy'),
      ask: L('キャッシュのデータを、いつ書き込み、いつまで保持しますか？', 'When is data written to the cache, and how long is it kept?'),
      options: [
        {
          id: 'lazy-nottl',
          name: L('遅延読み込みのみ（TTL なし）', 'Lazy loading only (no TTL)'),
          short: L('遅延読み込み\n（TTL なし）', 'Lazy loading\n(no TTL)'),
          desc: L('キャッシュにないときだけデータベースから読み取り、その結果をキャッシュに書き込みます。有効期限は付けません。', 'Data is read from the database only on a cache miss and then written to the cache. No expiry is set.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'lazy-ttl',
          name: L('遅延読み込み ＋ TTL', 'Lazy loading + TTL'),
          short: L('遅延読み込み\n＋ TTL', 'Lazy loading\n+ TTL'),
          desc: L('遅延読み込みに加えて、キャッシュに書き込むデータに有効期限（TTL）を付けます。', 'Lazy loading, plus a time to live (TTL) on everything written to the cache.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'writethrough',
          name: L('ライトスルー ＋ 遅延読み込み ＋ TTL', 'Write-through + lazy loading + TTL'),
          short: L('ライトスルー\n＋ TTL', 'Write-through\n+ TTL'),
          desc: L('データベースへ書き込むたびに、キャッシュのデータも更新します。遅延読み込みと TTL も併用します。', 'Every write to the database also updates the cache. Lazy loading and a TTL are used as well.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'read', kind: 'request', label: L('読み取り', 'Reads'), path: ['users', 'app', 'cache', 'db'], roles: ['active', 'replica'] },
  ],
  baseline: {
    rules: [
      RH_STRATEGY_UNUSED,
      { slot: 'cache', when: { option: 'elasticache' }, pass: { read: 0.15 }, stop: 'hit' },
      { slot: 'cache', when: { option: 'dax' }, badge: RH_BADGE_DAX },
    ],
  },
  requirements: [
    {
      id: 'served',
      pillar: 'reliability',
      text: L('読み取りが 8 倍になっても、エラーにせず処理する', 'Serve reads without errors when they grow eight-fold'),
      check: { event: 'surge', flow: 'read', min: 0.99 },
      pass: L('8 倍の読み取りを、取りこぼさずに処理できました。', 'Eight times the reads were served without dropping any.'),
      fail: L('8 倍の読み取りを処理しきれませんでした。データベースに届く読み取りを減らすか、読み取りを処理できるノードを増やす必要があります。', 'Eight times the reads could not be served. Either fewer reads must reach the database or more nodes must be able to serve them.'),
    },
    {
      id: 'fast',
      pillar: 'performance',
      text: L('読み取りが増えても、応答時間を「速い」に保つ', 'Keep the response time "fast" as reads grow'),
      check: { event: 'surge', flow: 'read', min: 0.99, maxLatency: 0 },
      pass: L('よく読まれるデータをメモリから返し、応答時間を保てました。', 'Frequently read data was returned from memory and the response time held.'),
      fail: L('読み取りが増えると、応答時間を保てませんでした。同じ問い合わせを毎回データベースで実行しない仕組みが必要です。', 'The response time did not hold as reads grew. The same query must not run against the database every time.'),
    },
    {
      id: 'fresh',
      pillar: 'reliability',
      text: L('価格を更新したら、古い価格を返さない', 'After a price change, never return the old price'),
      check: { event: 'price-update', flow: 'read', step: 'overall', min: 0.95 },
      pass: L('価格を更新したあと、古い価格は返されませんでした。', 'No old price was returned after the update.'),
      fail: L('価格を更新したあとも、古い価格が返されました。', 'Old prices were still returned after the update.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える', 'Keep the cost index at 3 or below'),
      check: { metric: 'cost', max: 3 },
      pass: L('コスト指数を目安の範囲に収めました。', 'The cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。データベースを大きくしたり増やしたりする前に、データベースに届く読み取りそのものを減らせないか検討します。', 'The cost index is over the target. Before making the database bigger or adding more of them, consider whether fewer reads could reach it in the first place.'),
    },
  ],
  events: [
    {
      id: 'surge',
      icon: 'surge',
      title: L('テレビで紹介：読み取りが 8 倍に', 'Featured on TV: reads grow eight-fold'),
      desc: L('番組で商品が紹介され、同じ商品ページへの読み取りが通常の 8 倍に増えました。', 'A TV programme featured the product, and reads of the same product pages rose to eight times normal.'),
      load: { read: 8 },
      rules: [
        RH_STRATEGY_UNUSED,
        {
          slot: 'cache',
          when: { option: 'elasticache' },
          verdict: 'good',
          pass: { read: 0.15 },
          stop: 'hit',
          why: L(
            'よく読まれるデータをインメモリのキャッシュから返したので、データベースまで届く読み取りは大きく減りました。同じ問い合わせを、毎回データベースで実行する必要がなくなります。',
            'Frequently read data came straight from the in-memory cache, so far fewer reads reached the database. The same query no longer has to run against the database every time.',
          ),
        },
        { slot: 'cache', when: { all: [{ option: 'dax' }, { slot: 'db', option: ['single', 'multi-az'] }] }, badge: RH_BADGE_DAX },
        { slot: 'cache', when: { option: 'dax' }, verdict: 'bad', badge: RH_BADGE_DAX, why: RH_WHY_DAX },
        { slot: 'db', when: RH_CACHED },
        {
          slot: 'db',
          when: { all: [{ slot: 'cache', option: 'dax' }, { option: ['single', 'multi-az'] }] },
          blame: 'cache',
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            'DAX（DynamoDB Accelerator）は、DynamoDB と互換性のある、DynamoDB のためのキャッシュサービスです。Amazon RDS の読み取りはキャッシュできないため、読み取りはすべてデータベースに届き、処理しきれなくなりました。',
            'DAX (DynamoDB Accelerator) is a DynamoDB-compatible caching service, built for DynamoDB. It cannot cache reads of Amazon RDS, so every read reached the database, which could not keep up.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'replicas' },
          verdict: 'warn',
          latency: 1,
          why: L(
            'リードレプリカへ読み取りを分散して、8 倍の読み取りを処理できました。ただし、同じ問い合わせを毎回データベースで実行するため、メモリから返すキャッシュほど速くは応答できません。',
            'Spreading reads over the read replicas served eight times the load. The same query still runs against a database every time, though, so responses are not as fast as from an in-memory cache.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'scale-up' },
          verdict: 'warn',
          latency: 1,
          why: L(
            '大きなインスタンスクラスに変更したので、8 倍の読み取りを処理しきれました。ただし、ピークに合わせた大きさのインスタンスを常時動かすことになり、同じ問い合わせを毎回データベースで実行する点も変わりません。',
            'The larger instance class served eight times the reads. It means running an instance sized for the peak all the time, though, and the same query still runs against the database every time.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'multi-az' },
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            'マルチ AZ 配置（DB インスタンスデプロイ）のスタンバイは、読み取りを処理できません。可用性を高めるための構成であり、読み取りの性能は上がりません。プライマリに読み取りが集中し、処理しきれなくなりました。',
            'The standby of a Multi-AZ DB instance deployment cannot serve reads. It is there for availability and does nothing for read performance. All reads landed on the primary, which could not keep up.',
          ),
        },
        {
          slot: 'db',
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            '同じデータの読み取りが、すべて 1 台のデータベースに届き、処理しきれなくなりました。',
            'Every read of the same data reached the one database, which could not keep up.',
          ),
        },
      ],
    },
    {
      id: 'price-update',
      icon: 'update',
      title: L('セール価格に更新', 'Prices change for a sale'),
      desc: L('商品の価格をデータベースで更新しました。ページには、すぐに新しい価格が表示される必要があります。', 'Product prices were updated in the database. Pages have to show the new prices right away.'),
      rules: [
        RH_STRATEGY_UNUSED,
        {
          slot: 'strategy',
          at: 'cache',
          when: { option: 'lazy-nottl' },
          verdict: 'bad',
          pass: { read: 0.15 },
          stop: 'stale',
          badge: RH_BADGE_STALE,
          why: L(
            '遅延読み込みだけでは、データベースのデータが変わっても、キャッシュは更新されません。TTL もないため、キャッシュに残っている古い価格が返り続けます。',
            'With lazy loading alone, the cache is not updated when data changes in the database. With no TTL either, the old prices left in the cache keep being returned.',
          ),
        },
        {
          slot: 'strategy',
          at: 'cache',
          when: { option: 'lazy-ttl' },
          verdict: 'bad',
          impact: { pass: { read: 0.15 }, stop: 'stale', badge: RH_BADGE_STALE },
          settled: { pass: { read: 0.15 }, stop: 'hit', badge: L('TTL 切れで読み直し', 'Reloaded after TTL') },
          why: L(
            'TTL を付けたので、古い価格は有効期限が切れた時点で読み直されました。ただし、期限が切れるまでの間は、古い価格が返り続けます。TTL は古いデータが残る時間に上限を設けますが、更新をすぐには反映しません。',
            'Thanks to the TTL, the old prices were reloaded once they expired. Until then, though, the old prices kept being returned. A TTL puts a limit on how long stale data survives; it does not apply an update at once.',
          ),
        },
        {
          slot: 'strategy',
          at: 'cache',
          verdict: 'good',
          pass: { read: 0.15 },
          stop: 'hit',
          why: L(
            'データベースへ書き込むたびにキャッシュも更新する（ライトスルー）ので、キャッシュのデータは常に最新です。遅延読み込みと TTL を組み合わせて、空のノードや、読まれなくなったデータにも備えます。',
            'Every write to the database also updates the cache (write-through), so the data in the cache is always current. Lazy loading and a TTL are combined with it to cover empty nodes and data nobody reads any more.',
          ),
        },
        { slot: 'cache', when: { option: 'dax' }, badge: RH_BADGE_DAX },
        {
          slot: 'db',
          when: { option: 'replicas' },
          verdict: 'warn',
          why: L(
            'リードレプリカへのレプリケーションは非同期のため、更新の直後は、レプリカから古い価格が返ることがあります（結果整合性）。',
            'Replication to read replicas is asynchronous, so right after an update a replica can still return the old price (eventual consistency).',
          ),
        },
      ],
    },
  ],
  solution: { cache: 'elasticache', db: 'single', strategy: 'writethrough' },
  traps: [
    { pick: { cache: 'dax' }, fails: 'fast' },
    { pick: { cache: 'none', db: 'multi-az' }, fails: 'served' },
    { pick: { cache: 'none', db: 'replicas' }, fails: 'fast' },
    { pick: { strategy: 'lazy-nottl' }, fails: 'fresh' },
    { pick: { strategy: 'lazy-ttl' }, fails: 'fresh' },
    { pick: { db: 'scale-up' }, fails: 'cost' },
  ],
  learnMore: [
    {
      title: L('ElastiCache のキャッシュ戦略', 'Caching strategies for ElastiCache'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonElastiCache/latest/dg/Strategies.html', 'https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html'),
    },
    {
      title: L('Amazon RDS のリードレプリカ', 'Amazon RDS read replicas'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/USER_ReadRepl.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html'),
    },
    {
      title: L('Amazon RDS のマルチ AZ DB インスタンスデプロイ', 'Multi-AZ DB instance deployments for Amazon RDS'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html'),
    },
    {
      title: L('DynamoDB Accelerator（DAX）', 'DynamoDB Accelerator (DAX)'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/DAX.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html'),
    },
  ],
};

export const DOJO_SCENARIOS = Object.freeze([
  STATIC_GLOBAL,
  HA_WEB,
  SERVERLESS_API,
  ASYNC_ORDERS,
  READ_HEAVY,
]);

export function getDojoScenario(id) {
  return DOJO_SCENARIOS.find((s) => s.id === id) || null;
}
