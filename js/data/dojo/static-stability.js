/** Capacity and recovery paths that need nothing new during an AZ outage. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B, USERS } from './shared.js';

const SS_LAUNCH = { slot: 'detour', option: 'launch-first' };
const SS_HAND = { slot: 'detour', option: 'dns-hand' };
const SS_TWO_AZ = { slot: 'fleet', option: ['half', 'double'] };

const SS_WHY_LAUNCH = L(
  '切り替えの条件が「代わりのサーバーの起動」なので、起動できない間は利用者が AZ-a へ送られ続けました。復旧の手順が EC2 のコントロールプレーンと、残った AZ の空き容量に依存しています。',
  'The switch waits for replacement servers to launch, so while nothing could launch, users kept being sent to AZ-a. The recovery path depends on the EC2 control plane and on spare capacity in the remaining AZs.',
);
const SS_WHY_HAND = L(
  '担当者が気づいてレコードを消すまで、利用者は AZ-a へ送られ続けました。消したあとも、TTL が過ぎるまで DNS リゾルバーは古い答えを返します。DNS レコードの変更はコントロールプレーンの操作なので、復旧の手順に入れないことが推奨されています。',
  'Users kept being sent to AZ-a until someone noticed and removed the record. Even then, DNS resolvers return the old answer until the TTL runs out. Changing DNS records is a control plane operation, which AWS advises keeping out of the recovery path.',
);
const SS_WHY_EXACT = L(
  '残った 4 台では、ピークに必要な 6 台分を処理できません。Auto Scaling は不足分を起動しようとしますが、障害の最中に新しいインスタンスを確保できるとは限りません。必要な台数は、障害の前に起動しておきます。',
  'The four remaining servers cannot handle a peak that needs six. Auto Scaling tries to launch the rest, but new instances may not be available in the middle of a failure. The capacity you need has to be running before it.',
);
const SS_WHY_HALF = L(
  '2 つの AZ に半分ずつ置くと、1 つの AZ を失ったときに半分の 3 台しか残りません。6 台分のピークは処理できず、不足分の起動も間に合いませんでした。',
  'With half the servers in each of two AZs, losing one leaves only three. They cannot handle a peak that needs six, and the missing ones could not be launched in time.',
);

export const scenario = {
  id: 'static-stability',
  genre: 'resilience',
  level: 'associate',
  exams: ['saa-c03', 'sap-c03', 'soa-c03'],
  title: L('AZ が 1 つ消えても遅くならない決済 API', 'A payment API that stays fast when an AZ disappears'),
  brief: L(
    'EC2 で動く決済 API を設計します。ピークの処理には 6 台が必要です。取引の上限額などの設定は設定ストアに置き、営業中にも変えます。ピーク中に AZ が 1 つ止まっても、設定ストアが止まっても、決済を続けられる構成を選んでください。',
    'Design a payment API on EC2. The peak needs six servers. Settings such as the transaction limit live in a settings store and change during business hours. Choose a design that keeps taking payments when an AZ goes down at the peak, and when the settings store goes down.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected フレームワーク', 'AWS Well-Architected Framework'),
    title: L('REL11-BP05 静的安定性を使用してバイモーダル動作を防止する', 'REL11-BP05 Use static stability to prevent bimodal behavior'),
    url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html'),
    note: L(
      '1 つの AZ を失っても足りる台数を先に用意すること、設定を一定の間隔で取得し、失敗したら前回の値を使うことを参考にしました。3 つの AZ なら余分は 5 割という考え方は、Amazon Builders\' Library の「アベイラビリティーゾーンを使用した静的安定性」によります。出来事と台数は当サイトの創作です。',
      'We took two ideas: run enough servers in advance to lose one AZ, and refresh settings at a fixed interval, falling back to the last value. That three AZs need 50 percent extra comes from "Static stability using Availability Zones" in the Amazon Builders\' Library. The events and server counts are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [2, 2], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [2, 2], lanes: [1, 1] },
    { id: 'az-c', kind: 'az', label: L('AZ-c（アベイラビリティーゾーン）', 'AZ-c (Availability Zone)'), short: L('AZ-c', 'AZ-c'), layers: [2, 2], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'detour-node', layer: 1, lane: 1, slot: 'detour', unit: 'd' },
    { id: 'srv-a', layer: 2, lane: 0, slot: 'fleet', unit: 'a', zone: 'az-a' },
    { id: 'srv-b', layer: 2, lane: 1, slot: 'fleet', unit: 'b', zone: 'az-b' },
    { id: 'srv-c', layer: 2, lane: 2, slot: 'fleet', unit: 'c', zone: 'az-c' },
    { id: 'db', layer: 3, lane: 0, glyph: 'database', label: L('決済 DB（マルチ AZ）', 'Payment DB (Multi-AZ)'), short: L('決済 DB', 'Payment DB') },
    { id: 'store', layer: 3, lane: 1, glyph: 'config', label: L('設定ストア', 'Settings store'), short: L('設定ストア', 'Settings\nstore') },
    { id: 'fetch-node', layer: 3, lane: 2, slot: 'fetch', unit: 'f' },
  ],
  links: [
    { from: 'srv-c', to: 'fetch-node', style: 'aux' },
    { from: 'fetch-node', to: 'store', style: 'aux' },
  ],
  slots: [
    {
      id: 'fleet',
      label: L('サーバーの台数', 'Number of servers'),
      ask: L('ピークの時間帯に、どこで何台を動かしておきますか？', 'How many servers run at the peak, and where?'),
      options: [
        {
          id: 'exact',
          name: L('3 つの AZ に 2 台ずつ、Auto Scaling で補充', 'Two in each of three AZs, refilled by Auto Scaling'),
          short: L('2 台ずつ\n（計 6 台）', '2 per AZ\n(6 total)'),
          desc: L('合計 6 台を動かします。サーバーが失われたら、Auto Scaling が正常な AZ で代わりを起動します。', 'Six servers run in total. When servers are lost, Auto Scaling launches replacements in a healthy AZ.'),
          glyph: 'compute',
          attrs: { multiAz: true, autoScaling: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active', c: 'active' },
        },
        {
          id: 'half',
          name: L('2 つの AZ に 3 台ずつ、Auto Scaling で補充', 'Three in each of two AZs, refilled by Auto Scaling'),
          short: L('3 台ずつ\n（計 6 台）', '3 per AZ\n(6 total)'),
          desc: L('合計 6 台を 2 つの AZ で動かします。サーバーが失われたら、Auto Scaling が正常な AZ で代わりを起動します。', 'Six servers run in two AZs. When servers are lost, Auto Scaling launches replacements in a healthy AZ.'),
          glyph: 'compute',
          attrs: { multiAz: true, autoScaling: true, cost: 2, ops: 0 },
          units: { a: 'active', c: 'active' },
        },
        {
          id: 'spare',
          name: L('3 つの AZ に 3 台ずつ', 'Three in each of three AZs'),
          short: L('3 台ずつ\n（計 9 台）', '3 per AZ\n(9 total)'),
          desc: L('合計 9 台を 3 つの AZ で動かします。', 'Nine servers run in three AZs.'),
          glyph: 'compute',
          attrs: { multiAz: true, peakSized: true, cost: 3, ops: 0 },
          units: { a: 'active', b: 'active', c: 'active' },
        },
        {
          id: 'double',
          name: L('2 つの AZ に 6 台ずつ', 'Six in each of two AZs'),
          short: L('6 台ずつ\n（計 12 台）', '6 per AZ\n(12 total)'),
          desc: L('合計 12 台を 2 つの AZ で動かします。', 'Twelve servers run in two AZs.'),
          glyph: 'compute',
          attrs: { multiAz: true, peakSized: true, cost: 4, ops: 0 },
          units: { a: 'active', c: 'active' },
        },
      ],
    },
    {
      id: 'detour',
      label: L('止まった AZ の避け方', 'Steering around a dead AZ'),
      ask: L('AZ が止まったとき、利用者をどうやって別の AZ へ向けますか？', 'When an AZ goes down, what sends users to the other AZs?'),
      options: [
        {
          id: 'dns-hand',
          name: L('AZ ごとの DNS レコードを、担当者が消す', 'One DNS record per AZ, removed by an operator'),
          short: L('DNS を\n手で変更', 'DNS edit\nby hand'),
          desc: L('AZ ごとにロードバランサーと DNS レコード（ヘルスチェックなし）を用意します。障害のときは、担当者が手順書に沿って AZ-a のレコードを消します。', 'Each AZ has its own load balancer and DNS record (without a health check). In a failure, an operator follows the runbook and removes the AZ-a record.'),
          glyph: 'dns',
          attrs: { cost: 1, ops: 2 },
          units: { d: 'active' },
        },
        {
          id: 'alb-health',
          name: L('1 つの ALB のヘルスチェックに任せる', 'Health checks of a single ALB'),
          short: L('ALB の\nヘルスチェック', 'ALB health\nchecks'),
          desc: L('すべての AZ のサーバーを 1 つの ALB に登録します。ALB はヘルスチェックに合格したサーバーへ振り分けます。', 'The servers of every AZ are registered with one ALB, which routes to the servers that pass its health checks.'),
          glyph: 'lb',
          attrs: { multiAz: true, autoFailover: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'launch-first',
          name: L('代わりのサーバーがそろったら、自動で DNS を変える', 'Change DNS automatically once replacements are running'),
          short: L('起動後に\nDNS を変更', 'Launch, then\nedit DNS'),
          desc: L('AZ ごとにロードバランサーと DNS レコード（ヘルスチェックなし）を用意します。障害のときは、自動化した処理が別の AZ で代わりのサーバーを起動し、準備ができてから AZ-a のレコードを消します。', 'Each AZ has its own load balancer and DNS record (without a health check). In a failure, automation launches replacement servers in another AZ and removes the AZ-a record when they are ready.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { d: 'active' },
        },
      ],
    },
    {
      id: 'fetch',
      label: L('設定の読み込み方', 'Reading the settings'),
      ask: L('各サーバーは、設定ストアの内容をいつ読み込みますか？', 'When does each server read the settings store?'),
      options: [
        {
          id: 'interval',
          name: L('一定の間隔で取得し、メモリに持つ', 'At a fixed interval, kept in memory'),
          short: L('一定間隔で\n取得', 'Fixed\ninterval'),
          desc: L('決済とは別に、裏で定期的に取得します。取得に失敗したら、前回の値を使います。', 'The settings are fetched periodically in the background, apart from payments. If a fetch fails, the last value is used.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { f: 'active' },
        },
        {
          id: 'each-time',
          name: L('決済のたびに取得する', 'On every payment'),
          short: L('毎回\n取得', 'Every\npayment'),
          desc: L('決済を 1 件処理するたびに、設定ストアから最新の値を取得します。', 'The latest value is fetched from the settings store for each payment.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { f: 'active' },
        },
        {
          id: 'at-boot',
          name: L('サーバーの起動時に 1 回だけ取得する', 'Once, when the server starts'),
          short: L('起動時に\n1 回', 'Once at\nstartup'),
          desc: L('起動するときに取得した値を、サーバーが止まるまで使い続けます。', 'The value fetched at startup is used until the server stops.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { f: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'pay', kind: 'request', label: L('決済', 'Payments'), path: ['users', 'detour', 'fleet', 'db'] },
  ],
  requirements: [
    {
      id: 'az',
      pillar: 'reliability',
      text: L('ピーク中に 1 つの AZ が止まっても、すぐに普段どおりの決済に戻る', 'After losing one AZ at the peak, payments are soon back to normal'),
      check: { event: 'az-down', flow: 'pay', min: 0.99, maxLatency: 0 },
      pass: L('AZ-a の分は、先に動かしていたサーバーがすぐに引き継ぎました。', 'Servers that were already running took over the share of AZ-a at once.'),
      fail: L('AZ-a が止まっている間、決済の失敗や遅れが続きました。', 'Payments kept failing or slowing down while AZ-a was out.'),
    },
    {
      id: 'store',
      pillar: 'reliability',
      text: L('設定ストアが止まっても、決済を続ける', 'Keep taking payments while the settings store is down'),
      check: { event: 'store-down', flow: 'pay', min: 0.99 },
      pass: L('設定ストアが止まっていても、手元の設定で決済を続けました。', 'Payments went on with the settings at hand while the store was down.'),
      fail: L('設定ストアの停止が、決済の停止になりました。', 'The outage of the settings store became an outage of payments.'),
    },
    {
      id: 'change',
      pillar: 'operations',
      text: L('設定の変更を、サーバーを再起動せずに反映する', 'Apply changed settings without restarting servers'),
      check: { event: 'store-down', when: { not: { slot: 'fetch', option: 'at-boot' } }, blame: 'fetch' },
      pass: L('変更した上限額は、サーバーを再起動しなくても使われました。', 'The new limit was used without restarting any server.'),
      fail: L('変更した上限額が、動いているサーバーに反映されませんでした。', 'The new limit never reached the running servers.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 4 以下に抑える（障害に備える余分を最小にする）', 'Keep the cost index at 4 or below (the least spare capacity that covers a failure)'),
      check: { metric: 'cost', max: 4 },
      pass: L('備えの余分を抑え、コスト指数を目安の範囲に収めました。', 'Spare capacity is kept low and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。2 つの AZ で備えると必要な台数の 2 倍が要りますが、3 つの AZ なら 1.5 倍で足ります。', 'The cost index is over the target. Covering a failure with two AZs takes twice the servers you need; with three AZs, one and a half times is enough.'),
    },
  ],
  events: [
    {
      id: 'az-down',
      icon: 'outage',
      title: L('ピーク中に AZ-a で障害が発生', 'Outage in AZ-a at the peak'),
      desc: L('AZ-a のサーバーがすべて止まりました。残った AZ ではインスタンスの空き容量が足りず、新しいインスタンスを起動できません。', 'Every server in AZ-a stopped. The remaining AZs are short of instance capacity, so no new instance can be launched.'),
      load: { pay: 3 },
      zoneDown: ['az-a'],
      rules: [
        {
          slot: 'detour',
          at: 'fleet',
          when: { all: [{ option: 'dns-hand' }, SS_TWO_AZ] },
          verdict: 'bad',
          impact: { pass: 0.5 },
          settled: { pass: 0.7 },
          why: SS_WHY_HAND,
        },
        {
          slot: 'detour',
          at: 'fleet',
          when: { option: 'dns-hand' },
          verdict: 'bad',
          impact: { pass: 0.67 },
          settled: { pass: 0.8 },
          why: SS_WHY_HAND,
        },
        { slot: 'detour', at: 'fleet', when: { all: [{ option: 'launch-first' }, SS_TWO_AZ] }, verdict: 'bad', pass: 0.5, why: SS_WHY_LAUNCH },
        { slot: 'detour', at: 'fleet', when: { option: 'launch-first' }, verdict: 'bad', pass: 0.67, why: SS_WHY_LAUNCH },
        {
          slot: 'detour',
          at: 'fleet',
          verdict: 'good',
          impact: { pass: 0.9 },
          why: L(
            'AZ-a のサーバーは完全に止まったので、ヘルスチェックに失敗し、ALB の振り分け先から外れました。人の操作も、新しいリソースの作成も要りません。失敗したのは、外れるまでの短い間に AZ-a へ送られた決済だけです。',
            'The AZ-a servers had stopped completely, so they failed health checks and the ALB no longer routed to them. That took no human action and no new resource. Only payments sent to AZ-a in the short time before that failed.',
          ),
        },
        {
          slot: 'fleet',
          when: { all: [{ option: 'exact' }, SS_LAUNCH] },
          verdict: 'bad',
          why: L(
            'AZ-b と AZ-c の 4 台は、自分たちの分で手いっぱいです。AZ-a の分まで引き受ける余裕がなく、代わりのサーバーを起動できなければ立て直せません。',
            'The four servers in AZ-b and AZ-c are busy with their own share. They have no room for the share of AZ-a, so there is no recovery without launching new servers.',
          ),
        },
        {
          slot: 'fleet',
          when: { all: [{ option: 'half' }, SS_LAUNCH] },
          verdict: 'bad',
          why: L(
            'AZ-c の 3 台は、自分たちの分で手いっぱいです。AZ-a の分まで引き受ける余裕がなく、代わりのサーバーを起動できなければ立て直せません。',
            'The three servers in AZ-c are busy with their own share. They have no room for the share of AZ-a, so there is no recovery without launching new servers.',
          ),
        },
        {
          slot: 'fleet',
          when: { all: [{ option: 'exact' }, SS_HAND] },
          verdict: 'bad',
          settled: { pass: 0.75, latency: 2, units: { b: 'overload', c: 'overload' } },
          why: SS_WHY_EXACT,
        },
        {
          slot: 'fleet',
          when: { option: 'exact' },
          verdict: 'bad',
          pass: 0.67,
          latency: 2,
          units: { b: 'overload', c: 'overload' },
          badge: L('台数が足りない', 'Too few servers'),
          why: SS_WHY_EXACT,
        },
        {
          slot: 'fleet',
          when: { all: [{ option: 'half' }, SS_HAND] },
          verdict: 'bad',
          settled: { pass: 0.6, latency: 3, units: { c: 'overload' } },
          why: SS_WHY_HALF,
        },
        {
          slot: 'fleet',
          when: { option: 'half' },
          verdict: 'bad',
          pass: 0.5,
          latency: 3,
          units: { c: 'overload' },
          badge: L('台数が足りない', 'Too few servers'),
          why: SS_WHY_HALF,
        },
        {
          slot: 'fleet',
          when: SS_LAUNCH,
          verdict: 'warn',
          why: L(
            '残った 6 台だけでピークを処理できる余裕がありました。しかし、切り替えが新しいサーバーの起動を待っているため、その余裕は使われませんでした。',
            'The six remaining servers had room for the whole peak. The switch was waiting for new servers to launch, though, so that room went unused.',
          ),
        },
        {
          slot: 'fleet',
          when: { option: 'double' },
          verdict: 'warn',
          why: L(
            '残った 6 台でピークを処理できる台数です。ただし 2 つの AZ で備えると、必要な台数の 2 倍を常に動かすことになります。',
            'The six servers left are enough for the peak. With only two AZs, though, you run twice the servers you need all the time.',
          ),
        },
        {
          slot: 'fleet',
          verdict: 'good',
          why: L(
            '1 つの AZ を失っても 6 台が残り、ピークを処理できる台数です。障害のときに新しく何も作らずに済む、静的安定性のある配置です。3 つの AZ に分けると、余分は必要な台数の 5 割で足ります。',
            'Losing one AZ leaves six servers, enough for the peak. This is static stability: nothing new has to be created during the failure. Spread over three AZs, the spare is only 50 percent of what you need.',
          ),
        },
      ],
    },
    {
      id: 'store-down',
      icon: 'crash',
      title: L('上限額を変えたあと、設定ストアが停止', 'The settings store fails after a limit change'),
      desc: L('取引の上限額を下げて 10 分後、設定ストアが応答しなくなりました。サーバーは動いています。', 'Ten minutes after the transaction limit was lowered, the settings store stopped responding. The servers are still running.'),
      down: ['store'],
      rules: [
        {
          slot: 'fetch',
          at: 'fleet',
          when: { option: 'each-time' },
          verdict: 'bad',
          pass: 0,
          badge: L('設定を取得できない', 'No settings'),
          why: L(
            '決済のたびに設定ストアを呼ぶため、ストアが止まると 1 件も処理できません。値は常に最新ですが、決済の成否が設定ストアの状態で決まる構成です。',
            'Every payment calls the settings store, so with the store down none goes through. The value is always fresh, but the store decides whether payments work at all.',
          ),
        },
        {
          slot: 'fetch',
          when: { option: 'at-boot' },
          verdict: 'bad',
          why: L(
            '設定ストアが止まっても決済は続きました。しかし、動いているサーバーは起動時の値を使い続けるため、下げたはずの上限額が反映されていません。',
            'Payments went on with the store down. The running servers still use the value from startup, though, so the lowered limit is not applied.',
          ),
        },
        {
          slot: 'fetch',
          verdict: 'good',
          why: L(
            '下げた上限額は、ストアが止まる前の定期取得で各サーバーに届いていました。停止後は前回の値で決済を続けます。取得に失敗したらアラームを出すようにして、古い値を使い続けていることに気づけるようにします。',
            'The lowered limit had reached every server in a periodic fetch before the store went down. After that, payments go on with the last value. Raise an alarm when a fetch fails, so that you notice the value is getting old.',
          ),
        },
      ],
    },
  ],
  solution: { fleet: 'spare', detour: 'alb-health', fetch: 'interval' },
  traps: [
    { pick: { fleet: 'exact' }, fails: 'az' },
    { pick: { fleet: 'half' }, fails: 'az' },
    { pick: { fleet: 'double' }, fails: 'cost' },
    { pick: { detour: 'launch-first' }, fails: 'az' },
    { pick: { detour: 'dns-hand' }, fails: 'az' },
    { pick: { fetch: 'each-time' }, fails: 'store' },
    { pick: { fetch: 'at-boot' }, fails: 'change' },
  ],
  learnMore: [
    {
      title: L('静的安定性（AWS 障害分離境界）', 'Static stability (AWS Fault Isolation Boundaries)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/aws-fault-isolation-boundaries/static-stability.html', 'https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/static-stability.html'),
    },
    {
      title: L('REL11-BP04 復旧中はコントロールプレーンではなくデータプレーンを利用する', 'REL11-BP04 Rely on the data plane and not the control plane during recovery'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_withstand_component_failures_avoid_control_plane.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_avoid_control_plane.html'),
    },
    {
      title: L('Application Load Balancer ターゲットグループのヘルスチェック', 'Health checks for Application Load Balancer target groups'),
      url: L('https://docs.aws.amazon.com/ja_jp/elasticloadbalancing/latest/application/target-group-health-checks.html', 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html'),
    },
    {
      title: L('AWS AppConfig エージェントとは', 'What is AWS AppConfig Agent?'),
      url: L('https://docs.aws.amazon.com/ja_jp/appconfig/latest/userguide/appconfig-agent.html', 'https://docs.aws.amazon.com/appconfig/latest/userguide/appconfig-agent.html'),
    },
  ],
};
