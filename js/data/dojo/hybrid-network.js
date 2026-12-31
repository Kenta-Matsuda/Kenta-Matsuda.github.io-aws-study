/** Hybrid network: a head office and a growing number of VPCs. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const HN_VPN = { slot: 'main', option: 'vpn' };
const HN_LAG = { slot: 'main', option: 'dx-lag' };

export const scenario = {
  id: 'hybrid-network',
  genre: 'network',
  level: 'professional',
  exams: ['sap-c03', 'saa-c03', 'soa-c03'],
  title: L('本社と増え続ける VPC をつなぐ', 'Connect head office to a growing set of VPCs'),
  brief: L(
    '本社のデータセンターと AWS をつなぎます。昼は業務システムの通信、夜は毎日決まった時間内に終える大量のデータ転送があります。主回線が切れても業務の通信は自動で続ける必要がありますが、その間は遅くなってもかまいません。VPC は今後も増え、VPC 同士も通信します。',
    'Connect a head office data center to AWS. Business traffic runs by day, and a large transfer has to finish within a fixed window every night. When the main line is cut, business traffic must continue automatically, though it may be slower meanwhile. More VPCs will be added, and they talk to each other too.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected フレームワーク（英語）', 'AWS Well-Architected Framework'),
    title: L(
      'REL02-BP02 Provision redundant connectivity between private networks in the cloud and on-premises environments',
      'REL02-BP02 Provision redundant connectivity between private networks in the cloud and on-premises environments',
    ),
    url: L('https://docs.aws.amazon.com/wellarchitected/latest/framework/rel02-bp02.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel02-bp02.html'),
    note: L(
      'Direct Connect を主回線、Transit Gateway で終端する Site-to-Site VPN を予備とし、BGP で切り替える考え方をもとにしました。会社の設定、出来事、数値は当サイトの創作です。',
      'We took the idea of Direct Connect as the main line, a Site-to-Site VPN ending on a Transit Gateway as the backup, and BGP to switch between them. The company, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'aws', kind: 'region', label: L('AWS リージョン', 'AWS Region'), layers: [2, 3], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'office', layer: 0, lane: 1, glyph: 'onprem', label: L('本社のデータセンター', 'Head office data center'), short: L('本社', 'Head\noffice') },
    { id: 'line-main', layer: 1, lane: 0, slot: 'main', unit: 'm' },
    { id: 'line-backup', layer: 1, lane: 2, slot: 'backup', unit: 'b' },
    { id: 'hub', layer: 2, lane: 1, slot: 'join', unit: 'h', zone: 'aws' },
    { id: 'vpc-first', layer: 3, lane: 0, glyph: 'network', label: L('最初の VPC', 'First VPC'), zone: 'aws' },
    { id: 'vpc-new', layer: 3, lane: 2, glyph: 'network', label: L('追加する VPC', 'Added VPCs'), zone: 'aws' },
  ],
  slots: [
    {
      id: 'main',
      label: L('主回線', 'Main line'),
      ask: L('ふだん使う回線をどれにしますか？', 'Which line carries the everyday traffic?'),
      options: [
        {
          id: 'vpn',
          name: L('AWS Site-to-Site VPN（インターネット経由）', 'AWS Site-to-Site VPN (over the internet)'),
          short: L('Site-to-Site\nVPN', 'Site-to-Site\nVPN'),
          desc: L('既存のインターネット回線の上に、IPsec で暗号化したトンネルを張ります。短期間で始められます。', 'IPsec encrypted tunnels over the existing internet line. Quick to set up.'),
          glyph: 'vpn',
          attrs: { cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'dx',
          name: L('AWS Direct Connect 接続 1 本', 'One AWS Direct Connect connection'),
          short: L('Direct\nConnect', 'Direct\nConnect'),
          desc: L('Direct Connect ロケーションを経由する専用のネットワーク接続を 1 本引きます。', 'One dedicated network connection through a Direct Connect location.'),
          glyph: 'link',
          attrs: { dedicated: true, cost: 3, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'dx-lag',
          name: L('AWS Direct Connect 接続 2 本を LAG で束ねる', 'Two AWS Direct Connect connections in a LAG'),
          short: L('Direct\nConnect LAG', 'Direct\nConnect LAG'),
          desc: L('同じ Direct Connect ロケーションの 2 本の接続を、リンクアグリゲーショングループ（LAG）で 1 本の回線として扱います。', 'Two connections at the same Direct Connect location, treated as one line through a link aggregation group (LAG).'),
          glyph: 'link',
          attrs: { dedicated: true, cost: 5, ops: 1 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'backup',
      label: L('予備の経路', 'Backup path'),
      ask: L('主回線が切れたときのために、何を用意しますか？', 'What do you prepare for the day the main line is cut?'),
      options: [
        {
          id: 'none',
          name: L('予備は用意しない', 'No backup'),
          short: L('予備なし', 'No backup'),
          desc: L('主回線だけで運用し、切れたら回線事業者の復旧を待ちます。', 'Run on the main line only and wait for the carrier to repair a cut.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { b: 'idle' },
        },
        {
          id: 'vpn-manual',
          name: L('Site-to-Site VPN を静的ルートで用意し、手動で切り替える', 'Site-to-Site VPN with static routes, switched by hand'),
          short: L('VPN\n（手動切替）', 'VPN\n(manual)'),
          desc: L('別のインターネット回線に VPN を用意しておきます。主回線が切れたら、担当者が手順書に沿って経路を書き換えます。', 'A VPN on a separate internet line. When the main line is cut, an operator changes the routes by following a runbook.'),
          glyph: 'vpn',
          attrs: { cost: 1, ops: 2 },
          units: { b: 'standby' },
        },
        {
          id: 'vpn-bgp',
          name: L('Site-to-Site VPN を BGP の動的ルーティングで用意する', 'Site-to-Site VPN with BGP dynamic routing'),
          short: L('VPN\n（BGP）', 'VPN\n(BGP)'),
          desc: L('別のインターネット回線に VPN を常時張っておき、主回線と VPN の両方で BGP を使って経路を交換します。', 'A VPN that is always up on a separate internet line. Both lines exchange routes with BGP.'),
          glyph: 'vpn',
          attrs: { autoFailover: true, cost: 1, ops: 1 },
          units: { b: 'standby' },
        },
        {
          id: 'dx-second',
          name: L('主回線とは別経路の Direct Connect 接続 1 本（BGP）', 'One Direct Connect connection on a separate route (BGP)'),
          short: L('別経路の\nDirect Connect', 'Separate\nDirect Connect'),
          desc: L('主回線が通らない Direct Connect ロケーションから接続を 1 本引き、BGP で経路を交換します。', 'One connection through a Direct Connect location the main line does not use, exchanging routes with BGP.'),
          glyph: 'link',
          attrs: { autoFailover: true, dedicated: true, cost: 3, ops: 1 },
          units: { b: 'standby' },
        },
      ],
    },
    {
      id: 'join',
      label: L('VPC のつなぎ方', 'Joining the VPCs'),
      ask: L('回線と複数の VPC を、どうつなぎますか？', 'How do the lines and the VPCs come together?'),
      options: [
        {
          id: 'peering',
          name: L('最初の VPC に回線をつなぎ、ほかの VPC とは VPC ピアリング', 'Lines end in the first VPC; VPC peering to the others'),
          short: L('VPC\nピアリング', 'VPC\npeering'),
          desc: L('回線は最初の VPC で受けます。VPC が増えるたびに、最初の VPC や通信相手の VPC とピアリング接続を結びます。', 'The lines end in the first VPC. Each added VPC gets a peering connection to the first VPC and to any VPC it talks to.'),
          glyph: 'link',
          attrs: { transitive: false, cost: 0, ops: 2 },
          units: { h: 'active' },
        },
        {
          id: 'per-vpc',
          name: L('VPC ごとに仮想プライベートゲートウェイを置く', 'A virtual private gateway for each VPC'),
          short: L('VPC ごとの\nゲートウェイ', 'Gateway\nper VPC'),
          desc: L('各 VPC に仮想プライベートゲートウェイをアタッチし、VPC ごとに本社との接続を設定します。', 'Each VPC gets its own virtual private gateway, and its connection to the head office is set up VPC by VPC.'),
          glyph: 'gateway',
          attrs: { transitive: false, cost: 1, ops: 3 },
          units: { h: 'active' },
        },
        {
          id: 'tgw',
          name: L('AWS Transit Gateway', 'AWS Transit Gateway'),
          short: L('Transit\nGateway', 'Transit\nGateway'),
          desc: L('回線と VPC を 1 つの Transit Gateway にアタッチします。Direct Connect とは、Direct Connect ゲートウェイとトランジット仮想インターフェイスでつなぎます。', 'The lines and the VPCs attach to one Transit Gateway. Direct Connect reaches it through a Direct Connect gateway and a transit virtual interface.'),
          glyph: 'hub',
          attrs: { transitive: true, centralRouting: true, managed: true, cost: 2, ops: 1 },
          units: { h: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'biz', kind: 'request', label: L('業務の通信', 'Business traffic'), path: ['office', ['main', 'backup'], 'join', 'vpc-first'] },
    { id: 'bulk', kind: 'request', label: L('夜間の大量転送', 'Nightly bulk transfer'), path: ['office', ['main', 'backup'], 'join', 'vpc-first'], base: 0 },
    { id: 'added', kind: 'request', label: L('本社から追加 VPC へ', 'Head office to added VPCs'), path: ['office', ['main', 'backup'], 'join', 'vpc-new'], base: 0 },
    { id: 'between', kind: 'request', label: L('VPC 同士の通信', 'VPC to VPC'), path: ['vpc-first', 'join', 'vpc-new'], base: 0 },
  ],
  requirements: [
    {
      id: 'nightly',
      pillar: 'performance',
      text: L('夜間の大量転送を、毎晩決まった時間内に終える', 'Finish the large nightly transfer within its window every night'),
      check: { event: 'nightly', flow: 'bulk', min: 0.95, maxLatency: 1 },
      pass: L('専用の接続で帯域が安定し、転送は時間内に終わりました。', 'The dedicated connection gave steady bandwidth and the transfer finished in time.'),
      fail: L('転送が時間内に終わらない夜がありました。帯域が安定した回線が必要です。', 'On some nights the transfer missed its window. It needs a line with steady bandwidth.'),
    },
    {
      id: 'cut',
      pillar: 'reliability',
      text: L('主回線が切れても、人手を介さずに業務の通信を続ける', 'Keep business traffic going, with no manual action, when the main line is cut'),
      check: { event: 'cut', flow: 'biz', min: 0.99 },
      pass: L('主回線が切れると、通信は自動で予備の経路へ移りました。', 'When the main line was cut, traffic moved to the backup path automatically.'),
      fail: L('主回線の切断で業務の通信が止まりました。独立した予備の経路と、自動で切り替える仕組みが必要です。', 'The cut stopped business traffic. It takes an independent backup path and an automatic way to switch to it.'),
    },
    {
      id: 'grow',
      pillar: 'operations',
      text: L('VPC が増えても、本社とも VPC 同士とも通信できる', 'Added VPCs can reach the head office and the other VPCs'),
      checks: [
        { event: 'grow', flow: 'added', min: 0.99 },
        { event: 'grow', flow: 'between', min: 0.99 },
      ],
      pass: L('追加した VPC をハブにつなぐだけで、本社とも、ほかの VPC とも通信できました。', 'Attaching the new VPCs to the hub was enough to reach the head office and the other VPCs.'),
      fail: L('追加した VPC に、通信できない相手が残りました。経由先をまたぐ（推移的な）ルーティングができるハブが必要です。', 'The added VPCs could not reach everyone. This takes a hub that supports transitive routing.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 6 以下に抑える（遅くなってもよい予備に、主回線並みの費用をかけない）', 'Keep the cost index at 6 or below (do not pay main-line cost for a backup that may be slower)'),
      check: { metric: 'cost', max: 6 },
      pass: L('回線の費用を抑え、コスト指数を目安の範囲に収めました。', 'Spending on lines is modest, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。求められている水準に対して、回線の費用が大きすぎます。', 'The cost index is over the target. The lines cost more than the stated needs justify.'),
    },
  ],
  events: [
    {
      id: 'nightly',
      icon: 'transfer',
      title: L('夜間の大量転送が始まる', 'The nightly transfer starts'),
      desc: L('1 日分のデータを、朝までに AWS へ送ります。毎晩、同じ量が流れます。', 'A day of data has to reach AWS by morning. The same volume flows every night.'),
      load: { biz: 0.5, bulk: 3 },
      rules: [
        {
          slot: 'main',
          when: HN_VPN,
          verdict: 'bad',
          pass: { bulk: 0.6 },
          stop: 'throttle',
          latency: { bulk: 2 },
          units: { m: 'overload' },
          why: L(
            'Site-to-Site VPN はインターネットを通るため、スループットと遅延が、その時々のインターネットの状態に左右されます。毎晩決まった時間内に大量のデータを送り終える用途には向きません。',
            'A Site-to-Site VPN crosses the internet, so its throughput and latency depend on conditions there. That does not suit a large transfer that has to finish in a fixed window every night.',
          ),
        },
        {
          slot: 'main',
          verdict: 'good',
          why: L(
            'Direct Connect は専用のネットワーク接続なので、帯域と遅延が安定し、大量の転送を計画どおりに終えられました。ただし、通信は既定では暗号化されません。必要なら、Direct Connect の上に張る VPN や、対応する接続で使える MACsec を組み合わせます。',
            'Direct Connect is a dedicated network connection with consistent bandwidth and latency, so the transfer finished as planned. Its traffic is not encrypted by default; if you need encryption, add a VPN over Direct Connect, or MACsec on connections that support it.',
          ),
        },
      ],
    },
    {
      id: 'cut',
      icon: 'outage',
      title: L('主回線が切れる', 'The main line is cut'),
      desc: L('工事の事故で、主回線が通る経路が切断されました。主回線は復旧するまで使えません。', 'A construction accident severed the route of the main line. The line is unusable until it is repaired.'),
      down: ['line-main'],
      rules: [
        {
          slot: 'main',
          when: HN_LAG,
          verdict: 'warn',
          why: L(
            'LAG で束ねた接続は、AWS 側では同じデバイスに終端します。LAG は帯域を増やす仕組みで、高可用性のための構成としては推奨されていません。経路や設備が別の接続が必要です。',
            'Connections in a LAG end on the same device on the AWS side. A LAG adds bandwidth and is not recommended as a high-availability strategy. It takes a connection over a different route and different equipment.',
          ),
        },
        {
          slot: 'backup',
          when: { option: 'none' },
          verdict: 'bad',
          pass: 0,
          why: L(
            '主回線が単一障害点になっていました。別の経路がないため、復旧するまで本社と AWS の通信はすべて止まります。',
            'The main line was a single point of failure. With no other path, all traffic between the head office and AWS stops until it is repaired.',
          ),
        },
        {
          slot: 'backup',
          when: { option: 'vpn-manual' },
          verdict: 'bad',
          pass: 0,
          badge: L('切り替え待ち', 'Waiting for switch'),
          why: L(
            '予備の回線はありましたが、動的ルーティングを使っていないため、担当者が経路を書き換えるまで通信は移りません。その間、業務は止まったままです。',
            'The backup line was there, but without dynamic routing no traffic moves to it until an operator changes the routes. Business traffic stays down until then.',
          ),
        },
        {
          slot: 'backup',
          when: { option: 'vpn-bgp' },
          verdict: 'good',
          impact: { pass: 0.6, units: { b: 'promoted' }, badge: L('切り替え中', 'Switching') },
          settled: { latency: 1, units: { b: 'promoted' }, badge: L('予備で通信中', 'On backup') },
          why: L(
            'BGP が主回線の経路の消失を検知し、通信を VPN へ自動で移しました。VPN は費用を抑えた予備になりますが、性能はインターネットの状態に左右されます。性能も落とせない重要な本番環境には、複数の Direct Connect ロケーションへの接続が推奨されています。',
            'BGP noticed that the main route was gone and moved traffic to the VPN automatically. A VPN is a cost-effective backup, but its performance depends on the internet. For critical production workloads that cannot accept that, connections at more than one Direct Connect location are recommended.',
          ),
        },
        {
          slot: 'backup',
          verdict: 'good',
          impact: { pass: 0.8, units: { b: 'promoted' }, badge: L('切り替え中', 'Switching') },
          settled: { units: { b: 'promoted' }, badge: L('予備で通信中', 'On backup') },
          why: L(
            '別経路の Direct Connect へ、BGP が通信を自動で移しました。帯域も安定していますが、切断中は遅くなってもよいという今回の条件に対しては、費用が大きくなります。',
            'BGP moved traffic to the Direct Connect connection on the separate route automatically. Bandwidth stays steady too, but that is a high price when slower traffic during a cut is acceptable.',
          ),
        },
      ],
    },
    {
      id: 'grow',
      icon: 'grow',
      title: L('新しい VPC が次々に加わる', 'New VPCs keep arriving'),
      desc: L('新しいシステムのために、アドレス範囲が重ならない VPC が 10 個加わりました。どれも本社や、ほかの VPC と通信します。', 'Ten VPCs with address ranges that do not overlap were added for new systems. All of them talk to the head office and to other VPCs.'),
      load: { added: 1, between: 1 },
      rules: [
        {
          slot: 'join',
          when: { option: 'peering' },
          verdict: 'bad',
          pass: { added: 0 },
          why: L(
            'VPC ピアリングは推移的なルーティングに対応していません。ピアリングした VPC から、最初の VPC につながる VPN や Direct Connect を使って本社へ抜けることはできません。VPC 同士の通信も、組み合わせごとにピアリング接続が必要です。',
            'VPC peering does not support transitive routing. A peered VPC cannot use the VPN or Direct Connect of the first VPC to reach the head office. Traffic between VPCs also needs a peering connection for every pair.',
          ),
        },
        {
          slot: 'join',
          when: { option: 'per-vpc' },
          verdict: 'bad',
          pass: { between: 0 },
          impact: { pass: { added: 0, between: 0 }, badge: L('接続を設定中', 'Setting up') },
          why: L(
            '仮想プライベートゲートウェイは 1 つの VPC のための出入口です。本社との接続は VPC の数だけ設定が増え、VPN なら接続そのものが VPC ごとに必要です。VPC 同士の通信もこの構成ではつながりません。',
            'A virtual private gateway serves a single VPC. The setup toward the head office is repeated for every VPC, and with a VPN each VPC needs a connection of its own. This design does not connect the VPCs to each other either.',
          ),
        },
        {
          slot: 'join',
          verdict: 'good',
          why: L(
            'Transit Gateway は、VPC と回線をまとめてつなぐハブです。新しい VPC をアタッチしてルートを設定すれば、本社ともほかの VPC とも通信でき、回線側を作り直す必要はありません。通信させたくない組み合わせは、Transit Gateway のルートテーブルを分けて制御します。',
            'A Transit Gateway is a hub for VPCs and lines. Attach a new VPC, set its routes, and it reaches the head office and the other VPCs with no new line. Separate Transit Gateway route tables keep apart any VPCs that should not talk.',
          ),
        },
      ],
    },
  ],
  solution: { main: 'dx', backup: 'vpn-bgp', join: 'tgw' },
  traps: [
    { pick: { main: 'vpn' }, fails: 'nightly' },
    { pick: { main: 'dx-lag', backup: 'none' }, fails: 'cut' },
    { pick: { main: 'dx-lag' }, fails: 'cost' },
    { pick: { backup: 'vpn-manual' }, fails: 'cut' },
    { pick: { backup: 'dx-second' }, fails: 'cost' },
    { pick: { join: 'peering' }, fails: 'grow' },
    { pick: { join: 'per-vpc' }, fails: 'grow' },
  ],
  learnMore: [
    {
      title: L('AWS Transit Gateway の仕組み', 'How AWS Transit Gateway works'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/tgw/how-transit-gateways-work.html', 'https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html'),
    },
    {
      title: L('AWS Direct Connect（マルチ VPC ネットワークのホワイトペーパー）', 'Direct Connect (multi-VPC network whitepaper)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/direct-connect.html', 'https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/direct-connect.html'),
    },
    {
      title: L('VPC ピアリング接続の仕組み', 'How VPC peering connections work'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/peering/vpc-peering-basics.html', 'https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html'),
    },
    {
      title: L('AWS Direct Connect での暗号化', 'Encryption in AWS Direct Connect'),
      url: L('https://docs.aws.amazon.com/ja_jp/directconnect/latest/UserGuide/encryption-in-transit.html', 'https://docs.aws.amazon.com/directconnect/latest/UserGuide/encryption-in-transit.html'),
    },
  ],
};
