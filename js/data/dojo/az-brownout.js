/** One Availability Zone degrades without going down. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B, USERS } from './shared.js';

const AB_AZ_C = { label: L('AZ-c（アベイラビリティーゾーン）', 'AZ-c (Availability Zone)'), short: L('AZ-c', 'AZ-c') };

const AB_HEALTH = { slot: 'detect', option: 'health' };
const AB_SHIFT = { slot: 'escape', option: 'shift' };
const AB_REGION = { slot: 'escape', option: 'region' };
const AB_ANY = { slot: 'calls', option: 'any' };
const AB_RETRY = { slot: 'calls', option: 'retry' };
const AB_SAME = { slot: 'calls', option: 'same' };
/** Operating practices: requests never run through these nodes. */
const AB_NOT_IN_PATH = { ra: [], rb: [], rc: [] };
const AB_ALL_ZONES = { ra: ['a', 'b', 'c'], rb: ['a', 'b', 'c'], rc: ['a', 'b', 'c'] };

const AB_SICK = { 'web-a': 'overload' };
const AB_AWAY = { 'web-a': 'idle' };
const AB_GONE = { 'web-a': 'idle', 'web-b': 'idle', 'web-c': 'idle' };
const AB_LOST_ANY = { ra: 0.7, rb: 0.7, rc: 0.7 };

const AB_WHY_ANY = L(
  'AZ-b と AZ-c で受けたリクエストも、約 3 回に 1 回は AZ-a の在庫サーバーを呼びます。サービス間の呼び出しが AZ をまたぐと、1 つの AZ の不調がすべての AZ に広がります。',
  'Requests that arrived in AZ-b and AZ-c also call a stock server in AZ-a about one time in three. When calls between services cross AZs, trouble in one AZ spreads to all of them.',
);

const AB_WHY_INNER = L(
  '入口を移しても、AZ-b と AZ-c から AZ-a の在庫サーバーへの呼び出しは残りました。内部の NLB でもゾーンシフトを始めて、ようやく影響がなくなりました。',
  'After the front door had moved, AZ-b and AZ-c were still calling stock servers in AZ-a. The trouble ended only when a zonal shift was started on the internal NLB as well.',
);

export const scenario = {
  id: 'az-brownout',
  genre: 'resilience',
  level: 'professional',
  exams: ['sap-c03', 'soa-c03', 'dop-c02'],
  title: L('1 つの AZ だけ調子が悪い日', 'The day one AZ is unwell'),
  brief: L(
    '3 つの AZ で動く EC サイトです。入口の ALB は、受けたリクエストを同じ AZ の Web サーバーだけに送ります。Web サーバーは、内部の NLB を通して在庫サーバーを呼びます。1 つの AZ を失っても残りの 2 つで足りる台数を、普段から動かしています。別リージョンには、データを非同期で複製した待機環境もあります。1 つの AZ が完全には止まらず、遅くなってエラーが混じる場合に備えた構成を選んでください。',
    'An online shop runs in three AZs. The ALB at the front sends each request only to web servers in the AZ that received it. Web servers call stock servers through an internal NLB. Enough servers always run for two AZs to carry the load if one is lost. Another Region holds a standby environment with asynchronously replicated data. Choose a design for the case where an AZ does not go down but becomes slow and returns some errors.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Networking & Content Delivery Blog（英語）', 'AWS Networking & Content Delivery Blog'),
    title: L('Using cross-zone load balancing with zonal shift', 'Using cross-zone load balancing with zonal shift'),
    url: L(
      'https://aws.amazon.com/blogs/networking-and-content-delivery/using-cross-zone-load-balancing-with-zonal-shift/',
      'https://aws.amazon.com/blogs/networking-and-content-delivery/using-cross-zone-load-balancing-with-zonal-shift/',
    ),
    note: L(
      'AZ ごとの指標と複合アラームで 1 つの AZ の不調を見つけ、ゾーンシフトで避ける考え方をもとにしました。呼び出しを AZ の中にとどめる設計は、Amazon Builders\' Library の静的安定性の記事に基づきます。会社の設定、出来事、数値は当サイトの創作です。',
      'We took the idea of finding trouble in one AZ with per-AZ metrics and composite alarms, and avoiding it with a zonal shift. Keeping calls inside an AZ follows the static stability article in the Amazon Builders\' Library. The company, events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [2, 3], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [2, 3], lanes: [1, 1] },
    { id: 'az-c', kind: 'az', ...AB_AZ_C, layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'detect-node', layer: 1, lane: 0, slot: 'detect', unit: 'd' },
    { id: 'alb', layer: 1, lane: 1, glyph: 'lb', label: L('Application Load Balancer', 'Application Load Balancer'), short: L('ALB', 'ALB') },
    { id: 'escape-node', layer: 1, lane: 2, slot: 'escape', unit: 'e' },
    { id: 'web-a', layer: 2, lane: 0, glyph: 'compute', label: L('Web サーバー', 'Web servers'), short: L('Web', 'Web'), zone: 'az-a' },
    { id: 'web-b', layer: 2, lane: 1, glyph: 'compute', label: L('Web サーバー', 'Web servers'), short: L('Web', 'Web'), zone: 'az-b' },
    { id: 'web-c', layer: 2, lane: 2, glyph: 'compute', label: L('Web サーバー', 'Web servers'), short: L('Web', 'Web'), zone: 'az-c' },
    { id: 'stock-a', layer: 3, lane: 0, slot: 'calls', unit: 'a', zone: 'az-a' },
    { id: 'stock-b', layer: 3, lane: 1, slot: 'calls', unit: 'b', zone: 'az-b' },
    { id: 'stock-c', layer: 3, lane: 2, slot: 'calls', unit: 'c', zone: 'az-c' },
  ],
  links: [
    { from: 'detect-node', to: 'alb', style: 'aux' },
    { from: 'escape-node', to: 'alb', style: 'aux', when: AB_SHIFT },
  ],
  slots: [
    {
      id: 'calls',
      label: L('在庫サーバーの呼び出し', 'Calls to stock servers'),
      ask: L('Web サーバーは、どの AZ の在庫サーバーを呼びますか？', 'Stock servers in which AZ do the web servers call?'),
      options: [
        {
          id: 'any',
          name: L('すべての AZ に均等に送る', 'Spread calls evenly over all AZs'),
          short: L('在庫\n全 AZ へ', 'Stock\nany AZ'),
          desc: L('内部の NLB でクロスゾーン負荷分散を有効にし、全 AZ の在庫サーバーへ分散します。', 'Cross-zone load balancing is turned on for the internal NLB, which spreads calls over the stock servers of all AZs.'),
          glyph: 'container',
          attrs: { cost: 1, ops: 0 },
          units: { a: 'active', b: 'active', c: 'active' },
          serve: AB_ALL_ZONES,
        },
        {
          id: 'same',
          name: L('同じ AZ の中だけで呼ぶ', 'Call only within the same AZ'),
          short: L('在庫\n同じ AZ', 'Stock\nsame AZ'),
          desc: L('クロスゾーン負荷分散を無効にし、DNS のアフィニティで、自分の AZ にある NLB のアドレスを使います。', 'Cross-zone load balancing is off, and DNS affinity makes each server use the NLB address in its own AZ.'),
          glyph: 'container',
          attrs: { cost: 0, ops: 1 },
          units: { a: 'active', b: 'active', c: 'active' },
          serve: { ra: ['a'], rb: ['b'], rc: ['c'] },
        },
        {
          id: 'retry',
          name: L('すべての AZ に送り、失敗したら再試行する', 'Spread over all AZs and retry on failure'),
          short: L('在庫\n再試行', 'Stock\nretries'),
          desc: L('全 AZ の在庫サーバーへ分散し、タイムアウトやエラーになった呼び出しは、もう一度送ります。', 'Calls are spread over the stock servers of all AZs, and a call that times out or fails is sent again.'),
          glyph: 'container',
          attrs: { cost: 1, ops: 1 },
          units: { a: 'active', b: 'active', c: 'active' },
          serve: AB_ALL_ZONES,
        },
      ],
    },
    {
      id: 'detect',
      label: L('不調の見つけ方', 'Spotting the trouble'),
      ask: L('AZ の不調を、何で見つけますか？', 'What tells you that an AZ is unwell?'),
      options: [
        {
          id: 'health',
          name: L('ALB のヘルスチェック', 'ALB health checks'),
          short: L('ヘルス\nチェック', 'Health\nchecks'),
          desc: L('各サーバーの確認用ページへ定期的にアクセスし、応答しないサーバーを振り分けから外します。', 'A check page on each server is requested at regular intervals, and servers that do not answer are taken out.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { d: 'active' },
          serve: AB_NOT_IN_PATH,
        },
        {
          id: 'site',
          name: L('サイト全体のエラー率のアラーム', 'An alarm on the error rate of the whole site'),
          short: L('全体の\nエラー率', 'Site error\nrate'),
          desc: L('ALB が受けた全リクエストのうち、エラーになった割合を CloudWatch で監視します。', 'CloudWatch watches the share of failed requests among everything the ALB receives.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 1 },
          units: { d: 'active' },
          serve: AB_NOT_IN_PATH,
        },
        {
          id: 'zonal',
          name: L('AZ ごとの指標を比べる複合アラーム', 'A composite alarm that compares the AZs'),
          short: L('AZ 別の\n複合アラーム', 'Alarm\nper AZ'),
          desc: L('エラー率と応答時間を AZ ごとに測り、1 つの AZ の値だけが悪いときに鳴るアラームを作ります。', 'Error rate and response time are measured per AZ, and an alarm fires when only one AZ stands out.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 2 },
          units: { d: 'active' },
          serve: AB_NOT_IN_PATH,
        },
      ],
    },
    {
      id: 'escape',
      label: L('不調からの逃がし方', 'Getting away from it'),
      ask: L('不調な AZ がわかったら、どう対応しますか？', 'What do you do once you know which AZ is unwell?'),
      options: [
        {
          id: 'region',
          name: L('別リージョンの待機環境へ切り替える', 'Fail over to the standby Region'),
          short: L('別リージョン\nへ', 'Other\nRegion'),
          desc: L('待機側のデータベースを昇格させ、DNS で利用者を別リージョンへ向けます。', 'The standby database is promoted, and DNS points users to the other Region.'),
          glyph: 'dns',
          attrs: { crossRegion: true, cost: 3, ops: 3 },
          units: { e: 'active' },
          serve: AB_NOT_IN_PATH,
        },
        {
          id: 'replace',
          name: L('AZ-a のサーバーを順番に入れ替える', 'Replace the servers in AZ-a one by one'),
          short: L('サーバーを\n入れ替え', 'Replace\nservers'),
          desc: L('不調なサーバーを終了し、Auto Scaling に代わりのインスタンスを起動させます。', 'The struggling servers are terminated, and Auto Scaling launches new instances in their place.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { e: 'active' },
          serve: AB_NOT_IN_PATH,
        },
        {
          id: 'shift',
          name: L('ロードバランサーでゾーンシフトを開始する', 'Start a zonal shift on the load balancer'),
          short: L('ゾーン\nシフト', 'Zonal\nshift'),
          desc: L('Amazon Application Recovery Controller（ARC）で、AZ を 1 つと期限を指定し、トラフィックをほかの AZ へ移します。事前に有効にしておきます。', 'In Amazon Application Recovery Controller (ARC) you name one AZ and an expiry, and its traffic moves to the other AZs. It is enabled beforehand.'),
          glyph: 'lb',
          attrs: { managed: true, cost: 0, ops: 1 },
          units: { e: 'active' },
          serve: AB_NOT_IN_PATH,
        },
      ],
    },
  ],
  flows: [
    { id: 'ra', kind: 'request', label: L('AZ-a で受けたリクエスト', 'Requests received in AZ-a'), path: ['users', ['alb', 'detect', 'escape'], 'web-a', 'calls'] },
    { id: 'rb', kind: 'request', label: L('AZ-b で受けたリクエスト', 'Requests received in AZ-b'), path: ['users', ['alb', 'detect', 'escape'], 'web-b', 'calls'] },
    { id: 'rc', kind: 'request', label: L('AZ-c で受けたリクエスト', 'Requests received in AZ-c'), path: ['users', ['alb', 'detect', 'escape'], 'web-c', 'calls'] },
  ],
  baseline: {
    rules: [
      { slot: 'escape', units: { e: 'idle' } },
    ],
  },
  requirements: [
    {
      id: 'contain',
      pillar: 'reliability',
      text: L('AZ-b と AZ-c で受けたリクエストは、AZ-a が不調でも失敗させない', 'Requests received in AZ-b and AZ-c do not fail because AZ-a is unwell'),
      checks: [
        { event: 'brownout', flow: 'rb', step: 'overall', min: 0.99 },
        { event: 'brownout', flow: 'rc', step: 'overall', min: 0.99 },
      ],
      pass: L('失敗したのは、AZ-a で受けたリクエストだけでした。', 'Only requests received in AZ-a failed.'),
      fail: L('AZ-a の不調で、ほかの AZ で受けたリクエストまで失敗しました。', 'The trouble in AZ-a made requests in the other AZs fail too.'),
    },
    {
      id: 'speed',
      pillar: 'performance',
      text: L('AZ-b と AZ-c で受けたリクエストの応答を遅くしない', 'Requests received in AZ-b and AZ-c do not become slow'),
      checks: [
        { event: 'brownout', flow: 'rb', step: 'overall', maxLatency: 1 },
        { event: 'brownout', flow: 'rc', step: 'overall', maxLatency: 1 },
      ],
      pass: L('AZ-b と AZ-c の応答時間は変わりませんでした。', 'Response times in AZ-b and AZ-c did not change.'),
      fail: L('AZ-a の応答を待つため、ほかの AZ のリクエストも遅くなりました。', 'Requests in the other AZs became slow as well, waiting for AZ-a.'),
    },
    {
      id: 'notice',
      pillar: 'operations',
      text: L('不調に気付き、どの AZ の問題かまで、アラームでわかる', 'An alarm shows the trouble and which AZ it is in'),
      check: { event: 'brownout', slot: 'detect' },
      pass: L('アラームで、AZ-a だけの不調だとわかりました。', 'The alarm showed that only AZ-a was in trouble.'),
      fail: L('どの AZ の問題なのか、アラームではわかりませんでした。', 'No alarm told you which AZ had the problem.'),
    },
    {
      id: 'evade',
      pillar: 'reliability',
      text: L('受け付けた注文を失わずに、不調な AZ を避けて処理を続ける', 'Keep serving away from the unwell AZ, without losing accepted orders'),
      checks: [
        { event: 'respond', flow: 'ra', min: 0.99 },
        { event: 'respond', slot: 'escape' },
      ],
      pass: L('AZ-a を避け、残りの 2 つの AZ で処理を続けました。', 'The shop carried on in the other two AZs, away from AZ-a.'),
      fail: L('AZ-a を避けられないか、受け付けた注文の一部を失いました。', 'AZ-a could not be avoided, or some accepted orders were lost.'),
    },
  ],
  events: [
    {
      id: 'brownout',
      icon: 'crash',
      title: L('AZ-a だけ応答が遅れ、エラーが混じる', 'AZ-a alone slows down and returns errors'),
      desc: L('AZ-a のネットワークの一部で、通信が遅れたり失われたりしています。サーバーは動いていて、軽い確認用ページには応答します。', 'In part of the AZ-a network, traffic is delayed or lost. The servers are running and still answer the light check page.'),
      rules: [
        {
          slot: 'calls',
          when: { option: 'any' },
          verdict: 'bad',
          pass: AB_LOST_ANY,
          units: { a: 'overload' },
          why: AB_WHY_ANY,
        },
        {
          slot: 'calls',
          when: AB_RETRY,
          verdict: 'bad',
          pass: { ra: 0.8 },
          latency: 2,
          units: { a: 'overload' },
          badge: { a: L('再試行が増加', 'More retries') },
          why: L(
            '再試行で多くの呼び出しは成功しました。しかし、AZ-a の応答を待ってから送り直すので、どの AZ のリクエストも遅くなります。再試行は呼び出しの数も増やし、不調なサーバーの負荷を高めます。',
            'Retries saved many of the calls. But each one first waits for AZ-a and is then sent again, so requests become slow in every AZ. Retries also add calls and put more load on servers that are already struggling.',
          ),
        },
        {
          slot: 'calls',
          verdict: 'good',
          pass: { ra: 0.6 },
          units: { a: 'overload' },
          why: L(
            '入口から在庫サーバーまでが 1 つの AZ の中で完結するので、失敗は AZ-a で受けたリクエストにとどまりました。この作り方を、アベイラビリティーゾーンの独立性（AZ 独立性）と呼びます。',
            'From the front door to the stock server, each request stays inside one AZ, so failures were limited to requests received in AZ-a. This design is called Availability Zone independence.',
          ),
        },
        {
          slot: 'detect',
          when: { option: 'health' },
          verdict: 'bad',
          badge: L('すべて正常', 'All healthy'),
          why: L(
            'サーバーが止まればヘルスチェックで外せますが、今回は確認用ページに応答できるので、合格のままでした。利用者には異常なのに監視からは正常に見える障害を、グレー障害と呼びます。',
            'Health checks take out servers that stop. These still answered the check page, so they stayed healthy. A failure that users feel but monitoring does not see is called a gray failure.',
          ),
        },
        {
          slot: 'detect',
          when: { option: 'site' },
          verdict: 'bad',
          badge: L('原因は不明', 'Cause unknown'),
          why: L(
            'エラーが増えたことはわかりましたが、全体の数字からは、アプリの不具合なのか 1 つの AZ の問題なのか区別できません。調査に時間がかかり、対応が遅れます。',
            'It showed that errors had increased. A figure for the whole site cannot tell a bug in the application from trouble in one AZ, though, so the investigation delays the response.',
          ),
        },
        {
          slot: 'detect',
          when: { not: AB_SAME },
          verdict: 'warn',
          badge: L('差が小さい', 'Small gap'),
          why: L(
            'AZ ごとに測っていたので、AZ-a が最も悪いことはわかりました。ただし、呼び出しが AZ をまたぐため、ほかの AZ の数字も一緒に悪くなり、見分けにくくなっています。',
            'The per-AZ figures showed that AZ-a was the worst. Because calls cross AZs, though, the figures of the other AZs got worse too, and the difference was harder to see.',
          ),
        },
        {
          slot: 'detect',
          verdict: 'good',
          badge: L('AZ-a だけ異常', 'AZ-a only'),
          why: L(
            'AZ-a のエラー率と応答時間だけが悪化したので、アラームが鳴りました。アプリの不具合なら全 AZ で同時に悪くなるため、AZ の問題だとすぐに判断できます。',
            'Only the error rate and response time of AZ-a stood out, so the alarm fired. A bug in the application would hurt all AZs at once, so it was clear right away that the AZ was the problem.',
          ),
        },
        { slot: 'escape', units: { e: 'idle' }, nodes: AB_SICK },
      ],
    },
    {
      id: 'respond',
      icon: 'update',
      title: L('AZ-a の不調が続き、対応を始める', 'The trouble in AZ-a goes on, and you respond'),
      desc: L('回復の見通しは立っていません。見つけた情報をもとに、決めておいた対応を始めます。', 'Nobody knows when it will recover. You start the response you had decided on, with what monitoring tells you.'),
      rules: [
        {
          slot: 'detect',
          when: { option: 'health' },
          verdict: 'bad',
          pass: { ra: 0.6 },
          badge: L('すべて正常', 'All healthy'),
          why: L(
            '監視では正常なままなので、対応が始まりませんでした。利用者からの問い合わせで気付くまで、AZ-a のリクエストは失敗し続けます。',
            'Monitoring still said everything was fine, so no response began. Requests in AZ-a keep failing until complaints from users reach you.',
          ),
        },
        {
          slot: 'detect',
          when: { option: 'site' },
          verdict: 'warn',
          impact: { badge: L('AZ を調査中', 'Investigating') },
          why: L(
            'AZ ごとの数字を手作業で調べ、AZ-a の問題だと突き止めてから対応を始めました。その間、利用者への影響が続きました。',
            'People had to look up the figures per AZ by hand and trace the trouble to AZ-a before the response could begin. Users were affected all the while.',
          ),
        },
        {
          slot: 'escape',
          when: AB_HEALTH,
          units: { e: 'idle' },
          nodes: AB_SICK,
        },
        {
          slot: 'escape',
          when: { option: 'region' },
          verdict: 'bad',
          impact: { nodes: AB_SICK, pass: { ra: 0.6, rb: 0.9, rc: 0.9 }, badge: L('切り替え中', 'Switching') },
          settled: { nodes: AB_GONE, pass: 0, stop: 'hit', badge: L('注文が欠落', 'Orders lost') },
          why: L(
            '複製が非同期なので、待機側に届いていなかった直前の注文が失われました。正常な 2 つの AZ まで捨てることになり、元のリージョンへ戻すときもデータを合わせ直す必要があります。1 つの AZ の不調には大きすぎる対応です。',
            'Replication is asynchronous, so the last orders that had not reached the standby were lost. Two healthy AZs were given up too, and data has to be reconciled again on the way back. It is too large a response to trouble in one AZ.',
          ),
        },
        {
          slot: 'escape',
          when: { option: 'replace' },
          verdict: 'bad',
          nodes: AB_SICK,
          impact: { pass: { ra: 0.6 } },
          settled: { pass: { ra: 0.6 }, badge: L('また AZ-a に起動', 'AZ-a again') },
          why: L(
            '悪いのはサーバーではなく AZ のネットワークです。Auto Scaling は AZ の間で台数をそろえようとするので、代わりのインスタンスも AZ-a に起動し、同じ影響を受けました。',
            'The network of the AZ is at fault, not the servers. Auto Scaling tries to keep the AZs balanced, so the new instances launched in AZ-a again and suffered in the same way.',
          ),
        },
        {
          slot: 'escape',
          verdict: 'good',
          impact: { nodes: AB_SICK, pass: { ra: 0.6 }, badge: L('シフト開始', 'Shifting') },
          settled: { nodes: AB_AWAY, pass: { ra: 0 }, stop: 'hit', badge: L('AZ-b と c へ', 'To AZ-b, c') },
          why: L(
            'ゾーンシフトで、ロードバランサーの AZ-a のアドレスが DNS の応答から外れ、新しい接続は AZ-b と AZ-c に向かいました。原因がわかる前に始められ、いつでも取り消せます。残りの AZ に足りる台数が前もってあるので、スケールアウトを待つ必要もありません（静的安定性）。',
            'The zonal shift removed the AZ-a address of the load balancer from DNS, and new connections went to AZ-b and AZ-c. It can start before the cause is known and can be canceled at any time. The other AZs already had enough servers, so there was no need to wait for scaling out (static stability).',
          ),
        },
        {
          slot: 'calls',
          when: { all: [AB_RETRY, AB_SHIFT, { not: AB_HEALTH }] },
          verdict: 'warn',
          impact: { units: { a: 'overload' }, latency: 2 },
          settled: { units: { a: 'idle' }, badge: { a: L('NLB もシフト', 'NLB shifted') } },
          why: AB_WHY_INNER,
        },
        {
          slot: 'calls',
          when: { all: [AB_ANY, AB_SHIFT, { not: AB_HEALTH }] },
          verdict: 'warn',
          units: { a: 'overload' },
          impact: { pass: { rb: 0.8, rc: 0.8 } },
          settled: { units: { a: 'idle' }, badge: { a: L('NLB もシフト', 'NLB shifted') } },
          why: AB_WHY_INNER,
        },
        {
          slot: 'calls',
          when: { all: [AB_ANY, { any: [AB_HEALTH, { not: AB_REGION }] }] },
          verdict: 'bad',
          units: { a: 'overload' },
          pass: AB_LOST_ANY,
          why: AB_WHY_ANY,
        },
        {
          slot: 'calls',
          when: { all: [AB_RETRY, { any: [AB_HEALTH, { not: AB_REGION }] }] },
          units: { a: 'overload' },
          latency: 2,
        },
        {
          slot: 'calls',
          when: { all: [AB_REGION, { not: AB_HEALTH }] },
          impact: { units: { a: 'overload' } },
          settled: { units: { a: 'idle', b: 'idle', c: 'idle' } },
        },
        {
          slot: 'calls',
          when: { all: [AB_SHIFT, { not: AB_HEALTH }] },
          verdict: 'good',
          impact: { units: { a: 'overload' } },
          settled: { units: { a: 'idle' } },
          why: L(
            '入口のトラフィックを AZ-a から移しただけで、AZ-a の在庫サーバーへの呼び出しもなくなりました。AZ ごとに独立していると、1 か所の操作で AZ を丸ごと避けられます。',
            'Moving the front door away from AZ-a was enough to end the calls to its stock servers too. When AZs are independent, one action takes the whole AZ out of use.',
          ),
        },
        {
          slot: 'calls',
          units: { a: 'overload' },
        },
      ],
    },
  ],
  solution: { calls: 'same', detect: 'zonal', escape: 'shift' },
  traps: [
    { pick: { calls: 'any' }, fails: 'contain' },
    { pick: { calls: 'retry' }, fails: 'speed' },
    { pick: { detect: 'health' }, fails: 'notice' },
    { pick: { detect: 'site' }, fails: 'notice' },
    { pick: { escape: 'replace' }, fails: 'evade' },
    { pick: { escape: 'region' }, fails: 'evade' },
  ],
  learnMore: [
    {
      title: L('ARC のゾーンシフト', 'Zonal shift in ARC'),
      url: L('https://docs.aws.amazon.com/ja_jp/r53recovery/latest/dg/arc-zonal-shift.html', 'https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-shift.html'),
    },
    {
      title: L('Network Load Balancer', 'Network Load Balancers'),
      url: L('https://docs.aws.amazon.com/ja_jp/elasticloadbalancing/latest/network/network-load-balancers.html', 'https://docs.aws.amazon.com/elasticloadbalancing/latest/network/network-load-balancers.html'),
    },
    {
      title: L('REL11-BP05 静的安定性を使用してバイモーダル動作を防止する', 'REL11-BP05 Use static stability to prevent bimodal behavior'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_withstand_component_failures_static_stability.html'),
    },
  ],
};
