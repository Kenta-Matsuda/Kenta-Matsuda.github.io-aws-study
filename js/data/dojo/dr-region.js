/** Disaster recovery across two Regions. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const DR_BACKUP = { slot: 'standby', option: 'backup' };
const DR_WARM = { slot: 'standby', option: 'warm' };
const DR_ASYNC = { slot: 'data', option: 'async' };
const DR_AUTO = { slot: 'routing', option: 'auto' };

const DR_WHY_ASYNC = L(
  '更新は非同期で待機側へ複製され続けていたので、リードレプリカを昇格させるだけで、直前に近い状態のデータを使えるようになりました。非同期のため、複製の遅れの分だけ、最後の更新が失われる場合があります。',
  'Updates kept replicating to the standby Region asynchronously, so promoting the read replica was enough to get data close to the last state. Because it is asynchronous, the last updates can be lost, as many as the replication lag.',
);

const DR_WHY_SNAPSHOT = L(
  '復元できるのは、最後にコピーしたスナップショットの時点までです。RPO はバックアップの間隔で決まるので、1 日 1 回のコピーでは、最大で約 1 日分の更新が失われます。',
  'You can only restore to the last snapshot that was copied. The backup interval decides the RPO, so with one copy a day up to about a day of updates is lost.',
);

export const scenario = {
  id: 'dr-region',
  genre: 'resilience',
  level: 'professional',
  exams: ['sap-c03', 'saa-c03', 'soa-c03'],
  title: L('リージョンごと止まる日に備える', 'Ready for the day a whole Region stops'),
  brief: L(
    '1 つのリージョンで動く配送予約システムに、災害対策を加えます。リージョン全体が止まっても、数十分以内に復旧し（RTO）、失う更新は数分以内に抑える（RPO）ことが条件です。普段使わない環境に大きな費用はかけられません。以前、監視の誤報で騒ぎになったため、不要な切り替えも避けたいと考えています。',
    'Add disaster recovery to a delivery booking system that runs in one Region. Even if the whole Region stops, it must be back within tens of minutes (RTO) and lose no more than a few minutes of updates (RPO). There is no budget for a large environment that normally sits unused. A false alarm once caused a scare, so needless failovers must be avoided too.',
  ),
  source: {
    kind: 'case',
    site: L('Amazon Web Services ブログ', 'AWS Architecture Blog'),
    title: L('保険会社がどのように 3 層アプリケーションのディザスタリカバリを実装するか', 'How an insurance company implements disaster recovery of 3-tier applications'),
    url: L(
      'https://aws.amazon.com/jp/blogs/news/how-an-insurance-company-implements-disaster-recovery-of-3-tier-applications/',
      'https://aws.amazon.com/blogs/architecture/how-an-insurance-company-implements-disaster-recovery-of-3-tier-applications/',
    ),
    note: L(
      'パイロットライト、非同期レプリケーション、人の承認を経て Route 53 のヘルスチェックの状態を変える切り替え方を参考にしました。システムの設定、出来事、数値は当サイトの創作です。',
      'We took the pilot light, the asynchronous replication, and the switch that changes a Route 53 health check only after a person approves. The system, the events and the numbers are our own.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'region-a', kind: 'region', label: L('主リージョン', 'Primary Region'), short: L('主リージョン', 'Primary'), layers: [2, 3], lanes: [0, 0] },
    { id: 'region-b', kind: 'region', label: L('待機側のリージョン', 'Standby Region'), short: L('待機側', 'Standby'), layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'dns', layer: 1, lane: 1, slot: 'routing', unit: 'r' },
    { id: 'app-a', layer: 2, lane: 0, glyph: 'compute', label: L('アプリサーバー', 'App servers'), short: L('アプリ\nサーバー', 'App\nservers'), zone: 'region-a' },
    { id: 'app-b', layer: 2, lane: 2, slot: 'standby', unit: 'b', zone: 'region-b' },
    { id: 'db-a', layer: 3, lane: 0, slot: 'data', unit: 'a', zone: 'region-a' },
    { id: 'db-b', layer: 3, lane: 2, slot: 'data', unit: 'b', zone: 'region-b' },
  ],
  links: [
    { from: 'db-a', to: 'db-b', style: 'replication', when: { slot: 'data', option: ['snapshot', 'async'] } },
  ],
  slots: [
    {
      id: 'standby',
      label: L('待機側の環境', 'Standby environment'),
      ask: L('もう 1 つのリージョンに、普段からどこまで用意しておきますか？', 'How much do you keep ready in the second Region?'),
      options: [
        {
          id: 'backup',
          name: L('バックアップと復元', 'Backup and restore'),
          short: L('バックアップ\nと復元', 'Backup and\nrestore'),
          desc: L('待機側には環境を置きません。障害が起きたら、テンプレートからネットワークやサーバーを作り、データを復元します。', 'No environment is kept in the standby Region. After a failure, the network and servers are built from templates and the data is restored.'),
          glyph: 'config',
          attrs: { crossRegion: true, rtoClass: 'hours', cost: 0, ops: 2 },
          units: { b: 'idle' },
        },
        {
          id: 'pilot',
          name: L('パイロットライト', 'Pilot light'),
          short: L('パイロット\nライト', 'Pilot\nlight'),
          desc: L('ネットワークやサーバーの設定を待機側に用意し、アプリサーバーは止めておきます。障害が起きたら起動します。', 'The network and server configuration are in place in the standby Region, with the app servers switched off. They are started after a failure.'),
          glyph: 'compute',
          attrs: { crossRegion: true, rtoClass: 'tensOfMinutes', cost: 1, ops: 1 },
          units: { b: 'standby' },
        },
        {
          id: 'warm',
          name: L('ウォームスタンバイ', 'Warm standby'),
          short: L('ウォーム\nスタンバイ', 'Warm\nstandby'),
          desc: L('規模を小さくした同じ環境を、待機側で常に動かしておきます。障害が起きたら台数を増やします。', 'A smaller copy of the same environment runs in the standby Region all the time. It is scaled up after a failure.'),
          glyph: 'compute',
          attrs: { crossRegion: true, rtoClass: 'minutes', cost: 4, ops: 1 },
          units: { b: 'standby' },
        },
      ],
    },
    {
      id: 'data',
      label: L('データの複製', 'Data replication'),
      ask: L('データベースのデータを、どう複製しますか？', 'How do you replicate the database?'),
      options: [
        {
          id: 'multi-az',
          name: L('Amazon RDS のマルチ AZ 配置', 'Amazon RDS Multi-AZ deployment'),
          short: L('RDS\nマルチ AZ', 'RDS\nMulti-AZ'),
          desc: L('別のアベイラビリティーゾーンのスタンバイへ同期的に複製し、障害時は自動でフェイルオーバーします。', 'Replicates synchronously to a standby in another Availability Zone and fails over to it automatically.'),
          glyph: 'database',
          attrs: { multiAz: true, managed: true, cost: 2, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'snapshot',
          name: L('スナップショットを毎晩、待機側へコピー', 'Nightly snapshot copy to the standby Region'),
          short: L('日次スナップ\nショット', 'Nightly\nsnapshot'),
          unitShort: { a: L('RDS', 'RDS') },
          desc: L('Amazon RDS のスナップショットを 1 日 1 回、待機側のリージョンへコピーします。', 'An Amazon RDS snapshot is copied to the standby Region once a day.'),
          glyph: 'database',
          unitGlyphs: { b: 'backup' },
          attrs: { crossRegion: true, rpoClass: 'hours', managed: true, cost: 1, ops: 1 },
          units: { a: 'active', b: 'idle' },
        },
        {
          id: 'async',
          name: L('待機側にリードレプリカを作成', 'Read replica in the standby Region'),
          short: L('クロスリージョン\nレプリカ', 'Cross-Region\nreplica'),
          unitShort: { a: L('RDS', 'RDS'), b: L('リード\nレプリカ', 'Read\nreplica') },
          desc: L('Amazon RDS のリードレプリカを待機側のリージョンに置き、更新を非同期で複製し続けます。', 'An Amazon RDS read replica in the standby Region receives updates continuously and asynchronously.'),
          glyph: 'database',
          attrs: { crossRegion: true, rpoClass: 'minutes', managed: true, cost: 2, ops: 1 },
          units: { a: 'active', b: 'replica' },
        },
      ],
    },
    {
      id: 'routing',
      label: L('利用者の切り替え方', 'Traffic switch'),
      ask: L('利用者のリクエストを、どうやって待機側へ向けますか？', 'How do you send users to the standby Region?'),
      options: [
        {
          id: 'manual',
          name: L('DNS レコードを手作業で書き換える', 'Edit the DNS records by hand'),
          short: L('DNS を\n手で変更', 'Edit DNS\nby hand'),
          desc: L('障害が起きたら、担当者が手順書を見ながら、Amazon Route 53 のレコードの値を待機側の宛先に変えます。', 'After a failure, an operator follows a runbook and changes the values of the Amazon Route 53 records to the standby Region.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 2 },
          units: { r: 'active' },
        },
        {
          id: 'eip',
          name: L('Elastic IP アドレスを付け替える', 'Move an Elastic IP address'),
          short: L('Elastic IP\n付け替え', 'Move\nElastic IP'),
          desc: L('利用者には固定の Elastic IP アドレスへ接続してもらい、障害が起きたら待機側のサーバーに関連付け直します。', 'Users connect to a fixed Elastic IP address, which is re-associated with a server in the standby Region after a failure.'),
          glyph: 'network',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'auto',
          name: L('Route 53 フェイルオーバー（監視の結果で切り替え）', 'Route 53 failover (follows the monitoring)'),
          short: L('Route 53\n監視で切替', 'Route 53\nby monitor'),
          desc: L('Route 53 のヘルスチェックがアプリの監視用ページを調べ、異常と判定すると待機側を応答します。', 'A Route 53 health check probes the monitoring page of the app, and Route 53 answers with the standby Region when the check fails.'),
          glyph: 'dns',
          attrs: { autoFailover: true, cost: 1, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'gated',
          name: L('Route 53 フェイルオーバー（承認の結果で切り替え）', 'Route 53 failover (follows an approval)'),
          short: L('Route 53\n承認で切替', 'Route 53\nby approval'),
          desc: L('責任者が承認すると復旧の自動処理が進み、最後に Route 53 のヘルスチェックの状態が変わって待機側を応答します。', 'Once the person in charge approves, the recovery automation runs and finally flips a Route 53 health check, so Route 53 answers with the standby Region.'),
          glyph: 'dns',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('予約リクエスト', 'Booking requests'), path: ['users', 'routing', ['app-a', 'standby'], 'data'] },
  ],
  requirements: [
    {
      id: 'false-alarm',
      pillar: 'operations',
      text: L('監視の誤報では、待機側へ切り替えない', 'Do not fail over on a false alarm'),
      check: { event: 'false-alarm', flow: 'req', step: 'overall', min: 0.99 },
      pass: L('主リージョンが動いている間は切り替わらず、利用者への影響はありませんでした。', 'Nothing switched while the primary Region was working, and users were not affected.'),
      fail: L('主リージョンは正常なのに、準備のできていない待機側へ利用者が送られました。', 'Users were sent to a standby Region that was not ready, although the primary Region was fine.'),
    },
    {
      id: 'rto',
      pillar: 'reliability',
      text: L('リージョンが止まっても、数十分以内に復旧する（RTO）', 'Recover within tens of minutes when the Region stops (RTO)'),
      check: { event: 'region-down', flow: 'req', min: 0.95 },
      pass: L('待機側のリージョンで、目標の時間内に受付を再開できました。', 'The standby Region took over within the target time.'),
      fail: L('目標の時間内に復旧できませんでした。待機側の環境、データ、利用者の切り替えの 3 つがそろう必要があります。', 'Recovery missed the target time. The environment, the data and the traffic switch all have to be ready.'),
    },
    {
      id: 'rpo',
      pillar: 'reliability',
      text: L('失う更新を数分以内に抑える（RPO）', 'Lose no more than a few minutes of updates (RPO)'),
      check: { event: 'region-down', slot: 'data' },
      pass: L('更新が待機側に複製され続けていたので、直前に近い状態のデータが残りました。', 'Updates kept replicating to the standby Region, so data close to the last state was there.'),
      fail: L('待機側のリージョンに、直前に近い状態のデータがありませんでした。', 'The standby Region had no data close to the last state.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 4 以下に抑える（使わないサーバーを動かし続けない）', 'Keep the cost index at 4 or below (no idle servers running)'),
      check: { metric: 'cost', max: 4 },
      pass: L('コスト指数を目安の範囲に収めました。', 'The cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。今回の RTO は、待機側のサーバーを普段から動かし続けなくても満たせます。', 'The cost index is over the target. This RTO can be met without keeping standby servers running all the time.'),
    },
  ],
  events: [
    {
      id: 'false-alarm',
      icon: 'crash',
      title: L('監視用ページだけが故障', 'Only the monitoring page breaks'),
      desc: L('設定ミスで、監視用のページだけがエラーを返し始めました。予約の受付は正常です。', 'A configuration mistake makes the monitoring page return errors. Bookings themselves work fine.'),
      rules: [
        {
          slot: 'routing',
          at: 'standby',
          when: { all: [DR_AUTO, DR_WARM, DR_ASYNC] },
          impact: { nodes: { 'app-a': 'idle' }, units: { b: 'ok' } },
        },
        {
          slot: 'routing',
          at: 'standby',
          when: { option: 'auto' },
          verdict: 'bad',
          impact: { pass: 0, nodes: { 'app-a': 'idle' }, units: { b: 'down' } },
          why: L(
            'ヘルスチェックの失敗だけを合図にしたため、予約は受け付けられていたのに、Route 53 は待機側を応答しました。待機側はまだ処理を引き受けられる状態ではなく、リクエストは失敗しました。誤報で切り替わらないように、切り替えの開始は人が判断し、その後の手順を自動化する方法があります。',
            'The failed health check alone was the trigger, so Route 53 answered with the standby Region although bookings were working. That Region was not ready to serve, and requests failed. To keep false alarms from switching you over, let a person start the failover and automate the steps that follow.',
          ),
        },
        {
          slot: 'data',
          when: { all: [DR_AUTO, DR_WARM, DR_ASYNC] },
          blame: 'routing',
          verdict: 'bad',
          impact: { pass: 0.4, serve: ['b'], units: { b: 'ok' } },
          why: L(
            'ヘルスチェックの失敗だけを合図にしたため、予約は受け付けられていたのに、利用者が待機側へ送られました。待機側のサーバーは動いていましたが、データベースは昇格前のリードレプリカなので、更新が失敗しました。',
            'The failed health check alone was the trigger, so users were sent to the standby Region although bookings were working. Its servers were running, but its database was still an unpromoted read replica, so updates failed.',
          ),
        },
        {
          slot: 'routing',
          when: { option: 'gated' },
          verdict: 'good',
          why: L(
            '警報を受けた責任者が、予約の受付は正常だと確認し、承認しませんでした。切り替えの開始を人が判断すると、誤報による不要な切り替えを防げます。',
            'The person in charge got the alert, saw that bookings were working, and did not approve. When a person decides to start the failover, a false alarm does not trigger a needless one.',
          ),
        },
      ],
    },
    {
      id: 'region-down',
      icon: 'outage',
      title: L('主リージョンが全面停止', 'The primary Region goes down'),
      desc: L('大規模な災害で、主リージョンのリソースがすべて使えなくなりました。Route 53 の名前解決は続いていますが、レコードの変更は受け付けられません。', 'A major disaster makes every resource in the primary Region unavailable. Route 53 still answers DNS queries, but record changes are not being accepted.'),
      zoneDown: ['region-a'],
      rules: [
        {
          slot: 'standby',
          when: { all: [DR_BACKUP, DR_ASYNC] },
          verdict: 'bad',
          pass: 0,
          why: L(
            'データは複製されていましたが、待機側にアプリを動かす環境がないため、テンプレートからサーバーなどを作るところから始まりました。バックアップと復元の復旧の目安は時間単位で、数十分の RTO には合いません。',
            'The data was replicated, but the standby Region had no environment to run the app, so recovery started with building the servers and the rest from templates. Backup and restore recovers in hours, which does not fit an RTO of tens of minutes.',
          ),
        },
        {
          slot: 'standby',
          when: { option: 'backup' },
          verdict: 'bad',
          pass: 0,
          why: L(
            '待機側に何もないため、ネットワークやサーバーを作り、データを復元するところから始まりました。バックアップと復元は費用が最も低い一方、復旧の目安は時間単位で、数十分の RTO には合いません。',
            'With nothing in the standby Region, recovery started with building the network and servers and restoring the data. Backup and restore costs the least, but recovery is measured in hours and does not fit an RTO of tens of minutes.',
          ),
        },
        {
          slot: 'standby',
          when: { slot: 'routing', option: 'eip' },
          verdict: 'warn',
          impact: { pass: 0 },
          why: L(
            '待機側のアプリサーバーは用意できましたが、利用者のリクエストが届きませんでした。',
            'The app servers in the standby Region were ready, but user requests never reached them.',
          ),
        },
        {
          slot: 'standby',
          when: { not: DR_ASYNC },
          verdict: 'warn',
          impact: { pass: 0 },
          settled: { units: { b: 'scaled' }, badge: L('サーバーを増強', 'Servers added') },
          why: L(
            'アプリサーバーは用意できましたが、待機側に最新のデータがありません。パイロットライトやウォームスタンバイで RPO を短くするには、データを継続的に複製しておく必要があります。',
            'The app servers were ready, but the standby Region had no current data. For a short RPO, pilot light and warm standby need data that is replicated continuously.',
          ),
        },
        {
          slot: 'standby',
          when: { option: 'pilot' },
          verdict: 'good',
          impact: { pass: 0, badge: L('サーバーを起動中', 'Starting servers') },
          settled: { units: { b: 'scaled' }, badge: L('起動して増強', 'Started and scaled') },
          why: L(
            'データベースは動き続けていて、サーバーの設定も用意済みだったので、アプリサーバーを起動して台数を増やすだけで済みました。パイロットライトの RTO の目安は数十分です。起動するまでリクエストを処理できない点が、ウォームスタンバイとの違いです。',
            'The database was already running and the server configuration was in place, so all that was left was starting and scaling the app servers. The RTO of a pilot light is typically tens of minutes. Unlike a warm standby, it cannot serve requests until the servers are started.',
          ),
        },
        {
          slot: 'standby',
          verdict: 'good',
          impact: { pass: 0, badge: L('台数を追加中', 'Scaling up') },
          settled: { units: { b: 'scaled' }, badge: L('台数を追加', 'Scaled up') },
          why: L(
            '小さな環境がすでに動いているので、台数を増やすだけで引き継げました。パイロットライトより早く復旧できますが、使わない間もサーバーの費用がかかります。',
            'A small environment was already running, so scaling it up was enough. It recovers faster than a pilot light, but its servers cost money even when unused.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'multi-az' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'マルチ AZ 配置は、アベイラビリティーゾーンの障害に備える仕組みです。リージョン全体が止まると、プライマリもスタンバイも使えません。待機側のリージョンには、復旧に使えるデータがありませんでした。',
            'A Multi-AZ deployment protects against the loss of an Availability Zone. When the whole Region stops, the primary and the standby are both unavailable. The standby Region had no data to recover from.',
          ),
        },
        { slot: 'data', when: { all: [{ option: 'snapshot' }, DR_BACKUP] }, verdict: 'bad', why: DR_WHY_SNAPSHOT },
        {
          slot: 'data',
          when: { option: 'snapshot' },
          verdict: 'bad',
          settled: { units: { b: 'ok' }, badge: { b: L('昨夜の時点に復元', 'Restored to last night') } },
          why: DR_WHY_SNAPSHOT,
        },
        {
          slot: 'data',
          verdict: 'good',
          settled: { units: { b: 'promoted' }, badge: { b: L('昇格', 'Promoted') } },
          why: DR_WHY_ASYNC,
        },
        {
          slot: 'routing',
          at: 'standby',
          when: { option: 'eip' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'Elastic IP アドレスは特定のリージョン専用で、別のリージョンへは移せません。同じリージョンの中で別のインスタンスに付け替える使い方はできますが、リージョンをまたぐ切り替えには、DNS フェイルオーバーなど別の仕組みが必要です。',
            'An Elastic IP address belongs to one Region and cannot be moved to another. It can be remapped to another instance within the Region, but a switch between Regions needs another mechanism, such as DNS failover.',
          ),
        },
        {
          slot: 'routing',
          at: 'standby',
          when: { option: 'manual' },
          verdict: 'bad',
          pass: 0,
          why: L(
            'レコードを書き換えられず、リクエストは止まったリージョンへ送られ続けました。レコードの変更は Route 53 のコントロールプレーンの操作で、大規模な障害のときは使えない場合があります。復旧の手順は、ヘルスチェックのようなデータプレーンの機能に頼る設計にします。',
            'The record could not be edited, so requests kept going to the stopped Region. Changing records is a Route 53 control plane operation, which may be unavailable in a large-scale event. Design recovery to rely on data plane functions such as health checks.',
          ),
        },
        {
          slot: 'routing',
          when: { any: [DR_BACKUP, { slot: 'data', option: 'multi-az' }] },
          verdict: 'warn',
          why: L(
            '切り替えの仕組みはありましたが、待機側には、処理を引き継げる環境がまだありません。',
            'The switch was in place, but the standby Region had nothing ready to take over yet.',
          ),
        },
        {
          slot: 'routing',
          when: { option: 'auto' },
          verdict: 'good',
          settled: { badge: L('待機側を応答', 'Answers: standby') },
          why: L(
            'ヘルスチェックが主リージョンの異常を検知し、Route 53 が待機側を応答しました。レコードを書き換えないので、障害中に Route 53 のコントロールプレーンの操作は要りません。',
            'The health check detected the failure of the primary Region and Route 53 answered with the standby Region. No record is edited, so no control plane operation is needed on Route 53 during the outage.',
          ),
        },
        {
          slot: 'routing',
          verdict: 'good',
          impact: { badge: L('責任者が承認', 'Approved') },
          settled: { badge: L('待機側を応答', 'Answers: standby') },
          why: L(
            '責任者の承認後、待機側の準備が終わってからヘルスチェックの状態が変わり、Route 53 が待機側を応答しました。レコードを書き換えないので、障害中に Route 53 のコントロールプレーンの操作は要りません。',
            'After the approval, the health check changed only once the standby Region was ready, and Route 53 then answered with it. No record is edited, so no control plane operation is needed on Route 53 during the outage.',
          ),
        },
      ],
    },
  ],
  solution: { standby: 'pilot', data: 'async', routing: 'gated' },
  traps: [
    { pick: { standby: 'backup' }, fails: 'rto' },
    { pick: { standby: 'warm' }, fails: 'cost' },
    { pick: { data: 'multi-az' }, fails: 'rpo' },
    { pick: { data: 'snapshot' }, fails: 'rpo' },
    { pick: { routing: 'eip' }, fails: 'rto' },
    { pick: { routing: 'manual' }, fails: 'rto' },
    { pick: { routing: 'auto' }, fails: 'false-alarm' },
  ],
  learnMore: [
    {
      title: L('クラウド内での災害対策オプション', 'Disaster recovery options in the cloud'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html', 'https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html'),
    },
    {
      title: L('Amazon Route 53 DNS のベストプラクティス', 'Best practices for Amazon Route 53 DNS'),
      url: L('https://docs.aws.amazon.com/ja_jp/Route53/latest/DeveloperGuide/best-practices-dns.html', 'https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-dns.html'),
    },
    {
      title: L('別の AWS リージョンでのリードレプリカの作成', 'Creating a read replica in a different AWS Region'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/USER_ReadRepl.XRgn.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.XRgn.html'),
    },
  ],
};
