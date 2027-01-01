/** A UDP game for players all over the world, served from two Regions. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const GU_GA = { slot: 'entry', option: 'global-accelerator' };
const GU_DNS = { slot: 'entry', option: 'latency-dns' };
const GU_CF = { slot: 'entry', option: 'cloudfront' };
const GU_NLB = { slot: 'front', option: 'nlb' };
/** UDP packets get through only when neither the entry nor the front end insists on HTTP. */
const GU_PLAYABLE = { all: [{ not: GU_CF }, GU_NLB] };

const GU_NONE = { play: 0, partner: 0 };
const GU_NO_UDP = L('UDP を受けない', 'Does not take UDP');
const GU_CF_STOPS = { slot: 'entry', when: { option: 'cloudfront' }, pass: GU_NONE, badge: GU_NO_UDP };
const GU_FRONT_UNREACHED = { slot: 'front', when: GU_CF, units: { a: 'idle', b: 'idle' } };
const GU_FRONT_STOPS = { slot: 'front', when: { not: { option: 'nlb' } }, pass: GU_NONE, badge: GU_NO_UDP };
/** Region B opens in the second event. */
const GU_B_NOT_OPEN = { slot: 'front', units: { b: 'idle' }, nodes: { 'servers-b': 'idle' }, badge: { b: L('準備中', 'Not open yet') } };
const GU_SHIFT_UNUSED = { slot: 'shift', when: { not: GU_PLAYABLE }, units: { s: 'idle' } };

const GU_WHY_CF = L(
  'CloudFront が受け付けるのは、HTTP や WebSocket などの通信です。ゲームが独自の形式で送る UDP パケットは中継できないため、対戦が始まりません。',
  'CloudFront takes HTTP, WebSocket and similar traffic. It cannot relay UDP packets in a game\'s own format, so no match starts.',
);

export const scenario = {
  id: 'global-udp',
  genre: 'network',
  level: 'associate',
  exams: ['saa-c03', 'ans-c01', 'sap-c03'],
  title: L('世界中の対戦ゲームの遅延を減らす', 'Cut the lag of a game played around the world'),
  brief: L(
    '世界中のプレイヤーが遊ぶ対戦ゲームです。端末とサーバーは独自の形式の UDP でやり取りします。サーバーは今リージョン A だけにあり、これからリージョン B を開きます。提携先の施設は、接続先の IP アドレスをこれからファイアウォールに登録します。一度登録すると、リージョンが増えても変えられません。',
    'This is a competitive game with players all over the world. Devices and servers exchange UDP packets in the game\'s own format. The servers run in Region A today, and Region B is about to open. Partner venues will soon register the IP addresses they connect to in their firewalls. Once registered, these cannot be changed, even when a Region is added.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS for Games Blog（英語）', 'AWS for Games Blog'),
    title: L('Reach more players using AWS Global Accelerator', 'Reach more players using AWS Global Accelerator'),
    url: L(
      'https://aws.amazon.com/blogs/gametech/reach-more-players-using-aws-global-accelerator/',
      'https://aws.amazon.com/blogs/gametech/reach-more-players-using-aws-global-accelerator/',
    ),
    note: L(
      'ゲームの通信を利用者に近い場所で AWS のネットワークに入れ、固定の IP アドレスと割合の調整で複数のリージョンを使う考え方をもとにしました。記事は、JoyCity が試したところタイムアウトが減り、遅延も下がったと紹介しています。ゲームの設定、出来事、数値は当サイトの創作です。',
      'Based on the idea of taking game traffic onto the AWS network close to the player, and using several Regions behind fixed IP addresses with an adjustable share of traffic. The article mentions that JoyCity saw fewer timeouts and lower latency in a test. The game, the events and the numbers here are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'region-a', kind: 'region', label: L('リージョン A', 'Region A'), layers: [2, 3], lanes: [0, 0] },
    { id: 'region-b', kind: 'region', label: L('リージョン B（新規）', 'Region B (new)'), short: L('リージョン B', 'Region B'), layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'players', layer: 0, lane: 1, glyph: 'users', label: L('世界中のプレイヤー', 'Players worldwide'), short: L('プレイヤー', 'Players') },
    { id: 'partner', layer: 0, lane: 2, glyph: 'onprem', label: L('提携先の施設', 'Partner venues'), short: L('提携先', 'Partners') },
    { id: 'entry-node', layer: 1, lane: 1, slot: 'entry', unit: 'e' },
    { id: 'shift-node', layer: 1, lane: 2, slot: 'shift', unit: 's' },
    { id: 'front-a', layer: 2, lane: 0, slot: 'front', unit: 'a', zone: 'region-a' },
    { id: 'front-b', layer: 2, lane: 2, slot: 'front', unit: 'b', zone: 'region-b' },
    { id: 'servers-a', layer: 3, lane: 0, glyph: 'compute', label: L('ゲームサーバー', 'Game servers'), short: L('ゲーム\nサーバー', 'Game\nservers'), zone: 'region-a' },
    { id: 'servers-b', layer: 3, lane: 2, glyph: 'compute', label: L('ゲームサーバー', 'Game servers'), short: L('ゲーム\nサーバー', 'Game\nservers'), zone: 'region-b' },
  ],
  links: [
    { from: 'shift-node', to: 'entry-node', style: 'aux', when: GU_PLAYABLE },
  ],
  slots: [
    {
      id: 'entry',
      label: L('世界からの入口', 'Worldwide entry point'),
      ask: L('世界中のプレイヤーの通信を、どこで受けますか？', 'Where does traffic from players around the world come in?'),
      options: [
        {
          id: 'latency-dns',
          name: L('Amazon Route 53 のレイテンシールーティング', 'Amazon Route 53 latency-based routing'),
          short: L('Route 53\n（レイテンシー）', 'Route 53\n(latency)'),
          desc: L('DNS が、端末から見て遅延の小さいリージョンのアドレスを答えます。端末はそのアドレスへ直接接続します。', 'DNS answers with the address of the Region that has the lowest latency for the device, and the device connects to it directly.'),
          glyph: 'dns',
          attrs: { managed: true, cost: 0, ops: 1 },
          units: { e: 'active' },
        },
        {
          id: 'global-accelerator',
          name: L('AWS Global Accelerator', 'AWS Global Accelerator'),
          short: L('Global\nAccelerator', 'Global\nAccelerator'),
          desc: L('固定の IP アドレスをエッジロケーションから広告し、通信を各リージョンのエンドポイントへ送ります。', 'Announces fixed IP addresses from edge locations and sends traffic to endpoints in the Regions.'),
          glyph: 'edge',
          attrs: { managed: true, autoFailover: true, cost: 2, ops: 0 },
          units: { e: 'active' },
        },
        {
          id: 'cloudfront',
          name: L('Amazon CloudFront', 'Amazon CloudFront'),
          short: L('CloudFront', 'CloudFront'),
          desc: L('エッジロケーションでリクエストを受け、必要に応じてオリジンへ取りに行きます。', 'Takes requests at edge locations and goes to the origin when needed.'),
          glyph: 'edge',
          attrs: { managed: true, edgeCache: true, cost: 2, ops: 0 },
          units: { e: 'active' },
        },
      ],
    },
    {
      id: 'front',
      label: L('リージョン側の受け口', 'Front end in each Region'),
      ask: L('各リージョンで、ゲームサーバーの前に何を置きますか？', 'What stands in front of the game servers in each Region?'),
      options: [
        {
          id: 'nlb',
          name: L('Network Load Balancer', 'Network Load Balancer'),
          short: L('NLB', 'NLB'),
          desc: L('接続の単位で、複数の AZ のサーバーへ振り分けます。', 'Spreads connections over servers in several AZs.'),
          glyph: 'lb',
          attrs: { managed: true, multiAz: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'alb',
          name: L('Application Load Balancer', 'Application Load Balancer'),
          short: L('ALB', 'ALB'),
          desc: L('リクエストの単位で、パスやヘッダーを見て、複数の AZ のサーバーへ振り分けます。', 'Spreads requests over servers in several AZs, looking at paths and headers.'),
          glyph: 'lb',
          attrs: { managed: true, multiAz: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'websocket-api',
          name: L('Amazon API Gateway の WebSocket API', 'Amazon API Gateway WebSocket API'),
          short: L('WebSocket\nAPI', 'WebSocket\nAPI'),
          desc: L('端末との接続を保ち、サーバーと端末のどちらからもメッセージを送れます。', 'Keeps a connection to each device, so that either side can send messages.'),
          glyph: 'gateway',
          attrs: { managed: true, multiAz: true, serverless: true, cost: 3, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'shift',
      label: L('リージョン B への移し方', 'Moving players to Region B'),
      ask: L('新しいリージョン B へ、プレイヤーをどう移しますか？', 'How do you move players to the new Region B?'),
      options: [
        {
          id: 'all-at-once',
          name: L('近くのプレイヤーを一度に移す', 'Move all nearby players at once'),
          short: L('一度に\n移す', 'All at\nonce'),
          desc: L('リージョン B を開き、近くにいるプレイヤーを最初から全員受け入れます。問題が出たら、リージョン B を入口から外します。', 'Region B opens and takes every nearby player from the start. If there is trouble, Region B is removed from the entry point.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'weighted-dns',
          name: L('Route 53 の加重ルーティングで割合を変える', 'Change the share with Route 53 weighted routing'),
          short: L('DNS の\n重み付け', 'DNS\nweights'),
          desc: L('今の入口とリージョン B の受け口を同じ名前で登録し、重みで割合を決めます。問題が出たら、リージョン B の重みを 0 にします。', 'Today\'s entry point and the front end of Region B share one name, and weights set the split. If there is trouble, the weight of Region B goes to 0.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'traffic-dial',
          name: L('エンドポイントグループのトラフィックダイヤルを上げていく', 'Turn up the traffic dial of the endpoint group'),
          short: L('トラフィック\nダイヤル', 'Traffic\ndial'),
          desc: L('リージョン B が受け入れる割合を、小さい値から上げていきます。問題が出たら 0 にします。', 'The share that Region B accepts starts small and is raised step by step. If there is trouble, it goes to 0.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'play', kind: 'request', label: L('プレイヤーの対戦の通信', 'Players\' match traffic'), path: ['players', 'entry', 'front', ['servers-a', 'servers-b']] },
    { id: 'partner', kind: 'request', label: L('提携先からの対戦の通信', 'Match traffic from partners'), path: ['partner', 'entry', 'front', ['servers-a', 'servers-b']], base: 0.5 },
  ],
  baseline: {
    rules: [GU_CF_STOPS, GU_FRONT_UNREACHED, GU_FRONT_STOPS, GU_B_NOT_OPEN, GU_SHIFT_UNUSED],
  },
  requirements: [
    {
      id: 'lag',
      pillar: 'performance',
      text: L('遠くの国からでも、混雑する時間帯に遅延を小さく保つ', 'Keep lag low for distant players, even at busy hours'),
      check: { event: 'evening', flow: 'play', min: 0.99, maxLatency: 1 },
      pass: L('混雑する時間帯も、遠くのプレイヤーの遅延は小さいままでした。', 'Lag stayed low for distant players at the busy hour too.'),
      fail: L('混雑する時間帯に、遠くのプレイヤーが快適に対戦できませんでした。', 'Distant players could not play comfortably at the busy hour.'),
    },
    {
      id: 'fixed-ip',
      pillar: 'operations',
      text: L('リージョンが増えても、提携先は許可リストを変えずに接続できる', 'Partners can connect without changing their allow lists when a Region is added'),
      check: { event: 'open-b', flow: 'partner', min: 0.99 },
      pass: L('提携先は、登録済みの IP アドレスのまま接続できました。', 'Partners connected with the IP addresses they had already registered.'),
      fail: L('今の許可リストのままでは、接続できない提携先が出ました。', 'With their allow lists as they were, some partners could not connect.'),
    },
    {
      id: 'rollout',
      pillar: 'operations',
      text: L('新しいリージョンに問題があっても、影響を一部にとどめてすぐ戻せる', 'If the new Region has a problem, limit who is affected and back out quickly'),
      check: { event: 'open-b', flow: 'play', step: 'overall', min: 0.95 },
      pass: L('影響は少数のプレイヤーにとどまり、すぐにリージョン A へ戻せました。', 'Only a few players were affected, and they were soon back in Region A.'),
      fail: L('リージョン B を開いたとき、対戦を続けられないプレイヤーが多く出ました。', 'When Region B opened, many players could not keep playing.'),
    },
    {
      id: 'region-loss',
      pillar: 'reliability',
      text: L('リージョン A が止まったら、新しい対戦をすぐにリージョン B で始められる', 'When Region A fails, new matches can start in Region B right away'),
      check: { event: 'region-down', flow: 'play', min: 0.99 },
      pass: L('新しい対戦は、同じ IP アドレスのままリージョン B で始まりました。', 'New matches started in Region B behind the same IP addresses.'),
      fail: L('リージョン A が止まったあと、新しい対戦を始められないプレイヤーが残りました。', 'After Region A failed, some players could not start new matches.'),
    },
  ],
  events: [
    {
      id: 'evening',
      icon: 'globe',
      title: L('世界大会の夜、インターネットが混雑する', 'The night of a world tournament, the internet is congested'),
      desc: L('世界大会で対戦が 3 倍に増えました。途中のインターネットも混雑する時間帯です。', 'A world tournament tripled the number of matches, at an hour when the internet in between is congested.'),
      load: { play: 3 },
      rules: [
        { ...GU_CF_STOPS, verdict: 'bad', why: GU_WHY_CF },
        {
          slot: 'entry',
          when: { all: [GU_DNS, GU_NLB] },
          verdict: 'bad',
          latency: 2,
          why: L(
            'レイテンシールーティングは、DNS の答えで接続先のリージョンを選ぶだけです。通信そのものは、端末からリージョンまでインターネットを通ります。遠くのプレイヤーほど、途中の混雑の影響を受けました。',
            'Latency-based routing only picks the Region in the DNS answer. The traffic itself still crosses the internet all the way from the device to the Region, so distant players felt the congestion most.',
          ),
        },
        {
          slot: 'entry',
          when: { all: [GU_GA, GU_NLB] },
          verdict: 'good',
          why: L(
            'Global Accelerator は、プレイヤーに近いエッジロケーションで通信を受け、そこから AWS のグローバルネットワークで運びます。インターネットを通る区間が短くなり、TCP だけでなく UDP でも効果があります。',
            'Global Accelerator takes traffic in at the edge location closest to the player and carries it over the AWS global network from there. Less of the trip is on the internet, and that helps UDP as well as TCP.',
          ),
        },
        GU_FRONT_UNREACHED,
        {
          ...GU_FRONT_STOPS,
          when: { option: 'alb' },
          verdict: 'bad',
          why: L(
            'ALB のリスナーが受け付けるプロトコルは HTTP と HTTPS です。独自の形式の UDP パケットは受け取れません。UDP を扱うロードバランサーは Network Load Balancer です。',
            'The listeners of an ALB take HTTP and HTTPS. They cannot receive UDP packets in the game\'s own format. The load balancer for UDP is a Network Load Balancer.',
          ),
        },
        {
          ...GU_FRONT_STOPS,
          when: { option: 'websocket-api' },
          verdict: 'bad',
          why: L(
            'WebSocket API は双方向にやり取りできますが、使えるのは WebSocket の接続だけです。独自の形式の UDP パケットは受け取れません。',
            'A WebSocket API can send messages both ways, but only over WebSocket connections. It cannot receive UDP packets in the game\'s own format.',
          ),
        },
        {
          ...GU_B_NOT_OPEN,
          verdict: 'good',
          why: L(
            'NLB には UDP のリスナーを作れます。HTTP のリクエストとして読み取るわけではないので、独自の形式のパケットもゲームサーバーへ渡せます。',
            'An NLB can have UDP listeners. It does not read the traffic as HTTP requests, so packets in the game\'s own format reach the game servers.',
          ),
        },
        GU_SHIFT_UNUSED,
      ],
    },
    {
      id: 'open-b',
      icon: 'update',
      title: L('リージョン B を開いた直後に不具合', 'Region B opens and has a fault'),
      desc: L('リージョン B へプレイヤーを移し始めたところ、そこのゲームサーバーだけで対戦が途切れる不具合が見つかりました。直すまでリージョン A に戻します。', 'As players started to move to Region B, matches kept dropping on the game servers there. Players have to go back to Region A until it is fixed.'),
      rules: [
        { ...GU_CF_STOPS, verdict: 'bad', why: L('リージョンを増やしても、CloudFront は UDP の対戦の通信を受け付けないままです。', 'Adding a Region changes nothing: CloudFront still does not take the UDP match traffic.') },
        {
          slot: 'entry',
          when: { all: [GU_DNS, GU_NLB] },
          verdict: 'bad',
          pass: { partner: 0.5 },
          why: L(
            'DNS が答えるのは、リージョンごとに違う受け口の IP アドレスです。リージョン B のアドレスは提携先の許可リストにないため、そちらへ案内された提携先はファイアウォールで止まりました。',
            'DNS answers with the front end\'s IP addresses, which differ in each Region. Those of Region B are not on the partners\' allow lists, so partners directed there were stopped by their own firewalls.',
          ),
        },
        {
          slot: 'entry',
          when: { all: [GU_GA, GU_NLB, { not: { slot: 'shift', option: 'weighted-dns' } }] },
          verdict: 'good',
          why: L(
            'Global Accelerator の固定の IP アドレスは、後ろのリージョンが増えても変わりません。提携先は許可リストを直さずに済みました。',
            'The fixed IP addresses of Global Accelerator do not change when a Region is added behind them. Partners had nothing to edit in their allow lists.',
          ),
        },
        GU_FRONT_UNREACHED,
        { ...GU_FRONT_STOPS, verdict: 'bad', why: L('リージョンを増やしても、この受け口は UDP の対戦の通信を受け付けないままです。', 'Adding a Region changes nothing: this front end still does not take the UDP match traffic.') },
        GU_SHIFT_UNUSED,
        {
          slot: 'shift',
          at: 'front',
          when: { all: [{ option: 'traffic-dial' }, GU_DNS] },
          blame: 'entry',
          verdict: 'bad',
          pass: { play: 0.6 },
          why: L(
            'トラフィックダイヤルは Global Accelerator のエンドポイントグループの設定です。レイテンシールーティングの入口では使えないため、近くのプレイヤーが一度にリージョン B へ移り、不具合の影響を受けました。',
            'The traffic dial is a setting of a Global Accelerator endpoint group. It is not available behind latency-based routing, so nearby players moved to Region B all at once and ran into the fault.',
          ),
        },
        {
          slot: 'shift',
          at: 'front',
          when: { option: 'traffic-dial' },
          verdict: 'good',
          impact: { pass: { play: 0.95 }, badge: { b: L('一部だけ受け入れ', 'Takes a small share') } },
          settled: { badge: { b: L('割合を 0 に', 'Share set to 0') } },
          why: L(
            'リージョン B が受け入れる割合を小さくしていたので、影響は一部で済みました。ダイヤルを 0 にすると、新しい通信はリージョン A へ向かいます。IP アドレスは変わらず、端末に残った DNS の答えにも左右されません。',
            'Region B accepted only a small share, so few players were affected. With the dial at 0, new traffic goes to Region A. The IP addresses do not change, so DNS answers cached on devices make no difference.',
          ),
        },
        {
          slot: 'shift',
          at: 'front',
          when: { option: 'weighted-dns' },
          verdict: 'bad',
          pass: { play: 0.9, partner: 0.9 },
          why: L(
            '割合は少しずつ変えられましたが、重みを 0 にしても、端末や途中の DNS サーバーに残った答えが使われる間はリージョン B へ接続し続けました。リージョン B の受け口は別の IP アドレスなので、そちらへ案内された提携先も接続できません。',
            'The share could be changed step by step, but after the weight went to 0 devices kept connecting to Region B for as long as they and DNS servers on the way used the cached answer. The front end of Region B also has other IP addresses, so partners directed there could not connect.',
          ),
        },
        {
          slot: 'shift',
          at: 'front',
          verdict: 'bad',
          impact: { pass: { play: 0.6 } },
          settled: { badge: { b: L('入口から外す', 'Removed') } },
          why: L(
            '近くのプレイヤーを最初から全員受け入れたため、リージョン B を外すまでの間、その全員が不具合の影響を受けました。割合を小さく始めていれば、影響する人数を抑えられます。',
            'Every nearby player was moved from the start, so all of them ran into the fault until Region B was removed. Starting with a small share would have limited how many were affected.',
          ),
        },
      ],
    },
    {
      id: 'region-down',
      icon: 'outage',
      title: L('リージョン A で大きな障害', 'A major outage in Region A'),
      desc: L('不具合を直し、リージョン B も入口に登録して運用を始めました。その後リージョン A が使えなくなり、プレイヤーは新しい対戦を始めようとしています。', 'The fault was fixed, and Region B was registered with the entry point and put into service. Now Region A becomes unavailable, and players try to start new matches.'),
      zoneDown: ['region-a'],
      rules: [
        { ...GU_CF_STOPS, verdict: 'bad', why: L('リージョンの障害とは関係なく、UDP の対戦の通信は受け付けられないままです。', 'With or without a Region outage, the UDP match traffic is still not accepted.') },
        {
          slot: 'entry',
          when: { all: [GU_DNS, GU_NLB] },
          verdict: 'bad',
          impact: { pass: { play: 0.5, partner: 0.5 } },
          settled: { pass: { play: 0.8, partner: 0.5 } },
          why: L(
            'ヘルスチェックを設定すれば、DNS の答えはリージョン B に切り替わります。しかし、端末や途中の DNS サーバーに残った古い答えが使われる間、そのプレイヤーは止まったリージョン A に接続し続けます。',
            'With health checks configured, the DNS answer switches to Region B. Until devices and DNS servers on the way drop the cached answer, though, those players keep trying the failed Region A.',
          ),
        },
        {
          slot: 'entry',
          when: { all: [GU_GA, GU_NLB] },
          verdict: 'good',
          impact: { pass: { play: 0.5, partner: 0.5 }, badge: L('切り替え中', 'Switching') },
          why: L(
            'Global Accelerator はエンドポイントの正常性を監視し、異常とわかると、新しい接続を正常なリージョン B へ送ります。プレイヤーが使う IP アドレスは同じなので、DNS の切り替わりを待つ必要がありません。',
            'Global Accelerator watches the health of its endpoints and, once one is unhealthy, sends new connections to the healthy Region B. Players use the same IP addresses, so there is no DNS change to wait for.',
          ),
        },
        GU_FRONT_UNREACHED,
        { ...GU_FRONT_STOPS, verdict: 'bad', why: L('リージョンの障害とは関係なく、この受け口は UDP の対戦の通信を受け付けないままです。', 'With or without a Region outage, this front end still does not take the UDP match traffic.') },
        GU_SHIFT_UNUSED,
      ],
    },
  ],
  solution: { entry: 'global-accelerator', front: 'nlb', shift: 'traffic-dial' },
  traps: [
    { pick: { entry: 'cloudfront' }, fails: 'lag' },
    { pick: { entry: 'latency-dns' }, fails: 'region-loss' },
    { pick: { front: 'alb' }, fails: 'lag' },
    { pick: { front: 'websocket-api' }, fails: 'lag' },
    { pick: { shift: 'weighted-dns' }, fails: 'rollout' },
    { pick: { shift: 'all-at-once' }, fails: 'rollout' },
  ],
  learnMore: [
    {
      title: L('AWS Global Accelerator の働き', 'How AWS Global Accelerator works'),
      url: L('https://docs.aws.amazon.com/ja_jp/global-accelerator/latest/dg/introduction-how-it-works.html', 'https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-how-it-works.html'),
    },
    {
      title: L('AWS Global Accelerator の標準アクセラレーターのエンドポイントグループ', 'Endpoint groups for standard accelerators in AWS Global Accelerator'),
      url: L('https://docs.aws.amazon.com/ja_jp/global-accelerator/latest/dg/about-endpoint-groups.html', 'https://docs.aws.amazon.com/global-accelerator/latest/dg/about-endpoint-groups.html'),
    },
    {
      title: L('Network Load Balancer のリスナー', 'Listeners for your Network Load Balancers'),
      url: L('https://docs.aws.amazon.com/ja_jp/elasticloadbalancing/latest/network/load-balancer-listeners.html', 'https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-listeners.html'),
    },
  ],
};
