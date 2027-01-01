/** Central inspection of VPC-to-VPC and outbound traffic. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const CI_HUB_FW = { slot: 'inspect', option: 'tgw-firewall' };
const CI_LOCAL = { slot: 'egress', option: 'nat-each' };
const CI_PROPAGATE = { slot: 'routes', option: 'propagate' };
const CI_ONE_WAY = { slot: 'routes', option: 'direct-return' };

const CI_SKIP_ALL = L('どの通信も通らない', 'No traffic gets here');
const CI_SKIP_OUT = L('外向きは通らない', 'Outbound skips this');
const CI_SKIP_EAST = L('VPC 間は通らない', 'VPC to VPC skips this');

/** What the firewall on the hub sees depends on the other two slots: show it on the node in every phase. */
const CI_SEES_NOTHING = { slot: 'inspect', when: { all: [CI_HUB_FW, CI_PROPAGATE, CI_LOCAL] }, units: { c: 'bypass' }, badge: CI_SKIP_ALL };
const CI_SEES_OUT = { slot: 'inspect', when: { all: [CI_HUB_FW, CI_PROPAGATE] }, badge: CI_SKIP_EAST };
const CI_SEES_EAST = { slot: 'inspect', when: { all: [CI_HUB_FW, CI_LOCAL] }, badge: CI_SKIP_OUT };
const CI_VIEW = [CI_SEES_NOTHING, CI_SEES_OUT, CI_SEES_EAST];

/** The route tables of this slot point at the firewall on the hub: without it they are not used. */
const CI_ROUTES_UNUSED = { slot: 'routes', when: { not: CI_HUB_FW }, units: { r: 'idle' } };
/** Replies that skip the firewall break outbound connections in every phase. */
const CI_BROKEN_RETURN = { slot: 'routes', at: 'inspect', when: { all: [CI_ONE_WAY, { not: CI_LOCAL }] }, pass: { out: 0.2, added: 0.2 } };

const CI_WHY_RETURN = L(
  '行きはファイアウォールを通り、戻りは通らない非対称ルーティングになりました。Network Firewall は非対称ルーティングに対応しておらず、片方向しか見えない通信のパケットは既定で破棄されます。行きと戻りの両方を同じファイアウォールに通します。',
  'Outgoing packets passed the firewall and replies did not: asymmetric routing. Network Firewall does not support it, and by default packets of a connection it sees in only one direction are dropped. Both directions have to go through the same firewall.',
);

const CI_WHY_FIREWALL = L(
  'Network Firewall は、届いた通信の中身をステートフルに調べ、攻撃のパターンに合う通信や、許可していないドメインへの接続を止めます。Transit Gateway に直接つないだ場合、そこへ通信を向けるのは Transit Gateway の経路表です。',
  'Network Firewall inspects the content of the traffic it receives, statefully, and stops attack patterns and connections to domains that are not allowed. When it is attached to a Transit Gateway, the Transit Gateway route tables decide what reaches it.',
);

const CI_WHY_SHARED = L(
  '新しい VPC を Transit Gateway につなぎ、同じ経路表に関連付けるだけで、同じファイアウォールを使えます。検査用の VPC は AWS が管理するので、自分で作る必要もありません。',
  'Attach a new VPC to the Transit Gateway, associate it with the same route table, and it uses the same firewall. AWS manages the VPC the firewall lives in, so there is no inspection VPC for you to build.',
);

export const scenario = {
  id: 'central-inspection',
  genre: 'network',
  level: 'professional',
  exams: ['ans-c01', 'scs-c03', 'sap-c03'],
  title: L('増え続ける VPC の通信をまとめて検査する', 'Inspect the traffic of a growing set of VPCs in one place'),
  brief: L(
    '部門ごとに作った 20 個の VPC を Transit Gateway でつないでいて、今後も増えます。VPC 同士の通信と、インターネットへ出る通信は、どちらも中身まで検査することになりました。ネットワークの担当者は 2 人です。検査のルールも出口も 1 か所で管理できる構成を選んでください。',
    'Twenty VPCs, one or more per department, are joined by a Transit Gateway, and more are coming. Both VPC to VPC traffic and traffic to the internet now have to be inspected down to their content. The network team is two people. Choose a design in which the inspection rules and the way out are managed in one place.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Networking & Content Delivery Blog（英語）', 'AWS Networking & Content Delivery Blog'),
    title: L(
      'Deployment models for AWS Network Firewall: Transit Gateway attachment and multiple VPC endpoints',
      'Deployment models for AWS Network Firewall: Transit Gateway attachment and multiple VPC endpoints',
    ),
    url: L(
      'https://aws.amazon.com/blogs/networking-and-content-delivery/deployment-models-for-aws-network-firewall-transit-gateway-attachment-and-multiple-vpc-endpoints/',
      'https://aws.amazon.com/blogs/networking-and-content-delivery/deployment-models-for-aws-network-firewall-transit-gateway-attachment-and-multiple-vpc-endpoints/',
    ),
    note: L(
      'Network Firewall を Transit Gateway に直接つなぐ構成と、出口専用の VPC を別に置く点を参考にしました。経路表の誤りの例は、AWS のドキュメントをもとに加えました。会社の設定、出来事、数値は当サイトの創作です。',
      'We took the design that attaches Network Firewall directly to a Transit Gateway and keeps a separate egress VPC. The routing mistakes are our addition, based on AWS documentation. The company, the events and the numbers are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [3, 3], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [3, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'vpc-a', layer: 0, lane: 0, glyph: 'network', label: L('部門 A の VPC', 'Department A\'s VPC'), short: L('部門 A の\nVPC', 'Dept. A\nVPC') },
    { id: 'vpc-new', layer: 0, lane: 1, glyph: 'network', label: L('追加する VPC', 'Added VPCs'), short: L('追加する\nVPC', 'Added\nVPCs') },
    { id: 'hijacked', layer: 0, lane: 2, glyph: 'attacker', label: L('部門 A の乗っ取られたサーバー', 'Hijacked server in department A'), short: L('乗っ取られた\nサーバー', 'Hijacked\nserver') },
    { id: 'tgw', layer: 1, lane: 1, glyph: 'hub', label: L('AWS Transit Gateway', 'AWS Transit Gateway'), short: L('Transit\nGateway', 'Transit\nGateway') },
    { id: 'routes-node', layer: 1, lane: 2, slot: 'routes', unit: 'r' },
    { id: 'inspect-node', layer: 2, lane: 1, slot: 'inspect', unit: 'c' },
    { id: 'nat-a', layer: 3, lane: 0, slot: 'egress', unit: 'a', zone: 'az-a' },
    { id: 'vpc-b', layer: 3, lane: 1, glyph: 'network', label: L('部門 B の VPC', 'Department B\'s VPC'), short: L('部門 B の\nVPC', 'Dept. B\nVPC') },
    { id: 'nat-b', layer: 3, lane: 2, slot: 'egress', unit: 'b', zone: 'az-b' },
    { id: 'internet', layer: 4, lane: 1, glyph: 'internet', label: L('インターネット', 'Internet') },
  ],
  links: [
    { from: 'routes-node', to: 'tgw', style: 'aux' },
  ],
  slots: [
    {
      id: 'inspect',
      label: L('検査の置き場所', 'Inspection point'),
      ask: L('通信の検査を、どこで行いますか？', 'Where is the traffic inspected?'),
      options: [
        {
          id: 'per-vpc',
          name: L('VPC ごとに AWS Network Firewall を作る', 'An AWS Network Firewall in every VPC'),
          short: L('VPC ごとの\nFirewall', 'Firewall\nper VPC'),
          desc: L('それぞれの VPC に 2 つの AZ のファイアウォールを作り、その VPC とインターネットの間の通信を検査します。', 'Each VPC gets its own firewall in two AZs, which inspects traffic between that VPC and the internet.'),
          glyph: 'shield',
          attrs: { managed: true, multiAz: true, cost: 5, ops: 3 },
          units: { c: 'active' },
        },
        {
          id: 'tgw-firewall',
          name: L('AWS Network Firewall を Transit Gateway に直接つなぐ', 'AWS Network Firewall attached to the Transit Gateway'),
          short: L('Network\nFirewall', 'Network\nFirewall'),
          desc: L('ファイアウォールを 1 つ作り、2 つの AZ を指定して Transit Gateway にアタッチします。', 'One firewall, set up in two AZs and attached to the Transit Gateway.'),
          glyph: 'shield',
          attrs: { managed: true, multiAz: true, cost: 3, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'sg-nacl',
          name: L('各 VPC のセキュリティグループとネットワーク ACL を厳しくする', 'Tighter security groups and network ACLs in every VPC'),
          short: L('SG と\nNACL', 'SGs and\nNACLs'),
          desc: L('業務で使うプロトコル、ポート、IP アドレス範囲だけを許可するように、各 VPC の設定を見直します。', 'The settings of every VPC are reviewed to allow only the protocols, ports and IP ranges the business uses.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 2 },
          units: { c: 'bypass' },
        },
      ],
    },
    {
      id: 'routes',
      label: L('Transit Gateway の経路', 'Transit Gateway routes'),
      ask: L('Transit Gateway の経路表を、どう作りますか？', 'How do you set up the Transit Gateway route tables?'),
      options: [
        {
          id: 'direct-return',
          name: L('出口用 VPC の経路表に、各 VPC のルートを伝播させる', 'Propagate every VPC\'s routes to the egress VPC\'s table'),
          short: L('戻りは\n各 VPC へ', 'Replies to\neach VPC'),
          desc: L('VPC から来た通信は、すべて検査の場所へ送ります。インターネットからの戻りは、出口用 VPC の経路表に従って、そのまま各 VPC へ送ります。', 'Everything coming from a VPC goes to the inspection point. Replies from the internet follow the egress VPC\'s table straight to each VPC.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'propagate',
          name: L('VPC 用の経路表に、各 VPC のルートを伝播させる', 'Propagate every VPC\'s routes to the VPCs\' table'),
          short: L('VPC の\nルートも', 'Plus VPC\nroutes'),
          desc: L('VPC 用の経路表に、各 VPC の CIDR へのルートと、検査の場所へ向かうデフォルトルートを置きます。インターネットからの戻りも検査の場所へ送ります。', 'The VPCs\' table holds a route to each VPC\'s CIDR and a default route to the inspection point. Replies from the internet go to the inspection point too.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'default-only',
          name: L('各 VPC のルートは、ファイアウォール用の経路表にだけ伝播させる', 'Propagate every VPC\'s routes to the firewall\'s table only'),
          short: L('デフォルト\nルートのみ', 'Default\nroute only'),
          desc: L('VPC 用と出口用 VPC の経路表には、検査の場所へ向かうデフォルトルートだけを置きます。', 'The tables of the VPCs and of the egress VPC hold nothing but a default route to the inspection point.'),
          glyph: 'config',
          attrs: { centralRouting: true, cost: 0, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'egress',
      label: L('インターネットへの出口', 'Way out to the internet'),
      ask: L('インターネットへの出口を、どこに置きますか？', 'Where is the way out to the internet?'),
      options: [
        {
          id: 'nat-each',
          name: L('各 VPC の中に NAT ゲートウェイ', 'NAT gateways inside every VPC'),
          short: L('VPC ごとの\nNAT', 'NAT\nper VPC'),
          desc: L('それぞれの VPC に、AZ ごとの NAT ゲートウェイとインターネットゲートウェイを置きます。', 'Every VPC has a NAT gateway in each AZ and an internet gateway of its own.'),
          glyph: 'gateway',
          attrs: { multiAz: true, outbound: true, cost: 4, ops: 2 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'nat-one',
          name: L('出口専用の VPC に NAT ゲートウェイ 1 つ', 'One NAT gateway in an egress VPC'),
          short: L('出口 VPC\nNAT × 1', 'Egress VPC\n1 NAT'),
          desc: L('出口専用の VPC を作り、1 つの AZ に置いた NAT ゲートウェイを全 VPC で共有します。', 'A VPC that exists for egress only, with one NAT gateway in one AZ shared by all VPCs.'),
          glyph: 'gateway',
          attrs: { outbound: true, centralRouting: true, cost: 1, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'nat-per-az',
          name: L('出口専用の VPC に AZ ごとの NAT ゲートウェイ', 'A NAT gateway per AZ in an egress VPC'),
          short: L('出口 VPC\nNAT × 2', 'Egress VPC\n2 NATs'),
          desc: L('出口専用の VPC を作り、2 つの AZ に 1 つずつ置いた NAT ゲートウェイを全 VPC で共有します。', 'A VPC that exists for egress only, with a NAT gateway in each of two AZs shared by all VPCs.'),
          glyph: 'gateway',
          attrs: { multiAz: true, outbound: true, centralRouting: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'east', kind: 'request', label: L('部門 A から部門 B への業務通信', 'Department A to department B'), path: ['vpc-a', 'tgw', 'inspect', 'vpc-b'] },
    { id: 'out', kind: 'request', label: L('インターネットへの業務通信', 'Business traffic to the internet'), path: ['vpc-a', 'tgw', 'inspect', 'egress', 'internet'] },
    { id: 'added', kind: 'request', label: L('追加した VPC からインターネットへ', 'Added VPCs to the internet'), path: ['vpc-new', 'tgw', 'inspect', 'egress', 'internet'], base: 0 },
    { id: 'lateral', kind: 'hostile', label: L('部門 B のサーバーへの攻撃', 'Attack on department B\'s servers'), path: ['hijacked', 'tgw', 'inspect', 'vpc-b'], base: 0 },
    { id: 'exfil', kind: 'hostile', label: L('許可していないドメインへの送信', 'Uploads to a domain that is not allowed'), path: ['hijacked', 'tgw', 'inspect', 'egress', 'internet'], base: 0 },
  ],
  baseline: {
    rules: [
      ...CI_VIEW,
      CI_ROUTES_UNUSED,
      CI_BROKEN_RETURN,
    ],
  },
  requirements: [
    {
      id: 'east-west',
      pillar: 'security',
      text: L('VPC 同士の通信を検査し、業務の通信を通しながら攻撃を止める', 'Inspect VPC to VPC traffic: stop attacks, let business traffic through'),
      checks: [
        { event: 'hijack', flow: 'lateral', min: 1 },
        { event: 'hijack', flow: 'east', min: 0.99 },
      ],
      pass: L('部門 B への攻撃はファイアウォールで止まり、業務の通信は続きました。', 'The attack on department B was stopped at the firewall and business traffic carried on.'),
      fail: L('部門 A から部門 B への攻撃が、検査で止まらずに届きました。', 'The attack from department A reached department B without being stopped by inspection.'),
    },
    {
      id: 'outbound',
      pillar: 'security',
      text: L('インターネットへの通信を検査し、許可していないドメインへの接続を止める', 'Inspect traffic to the internet and stop connections to domains that are not allowed'),
      checks: [
        { event: 'hijack', flow: 'exfil', min: 1 },
        { event: 'hijack', flow: 'out', min: 0.99 },
      ],
      pass: L('許可していないドメインへの接続だけが止まり、業務の通信は外へ出られました。', 'Only connections to domains that are not allowed were stopped; business traffic got out.'),
      fail: L('外へ出る通信を、業務に必要なものだけに絞れませんでした。', 'The design did not limit outbound traffic to what the business needs and keep that working.'),
    },
    {
      id: 'one-place',
      pillar: 'operations',
      text: L('VPC が増えても、ファイアウォール、検査のルール、インターネットへの出口を増やさない', 'Adding a VPC adds no firewall, no rule set and no way out to the internet'),
      check: { event: 'grow', slot: ['inspect', 'egress'] },
      pass: L('新しい VPC も、同じファイアウォールと同じ出口を使いました。', 'The new VPCs used the same firewall and the same way out.'),
      fail: L('VPC を追加するたびに、管理するものが増えました。', 'Every added VPC brought more to manage.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、インターネットへの通信を続ける', 'Keep traffic to the internet flowing when one AZ goes down'),
      check: { event: 'az-down', flow: 'out', min: 0.99 },
      pass: L('AZ-a の停止後は、AZ-b の NAT ゲートウェイから通信を続けました。', 'After the AZ-a outage, traffic went on through the NAT gateway in AZ-b.'),
      fail: L('AZ-a の停止中、業務の通信がインターネットへ出られませんでした。', 'Business traffic could not get out to the internet during the AZ-a outage.'),
    },
  ],
  events: [
    {
      id: 'hijack',
      icon: 'attack',
      title: L('部門 A のサーバーが乗っ取られる', 'A server in department A is hijacked'),
      desc: L('乗っ取られたサーバーが、業務で許可しているポートを使って部門 B のサーバーを攻撃し、HTTPS で見知らぬドメインへデータを送ろうとしています。', 'The hijacked server attacks department B over a port the business uses, and tries to upload data over HTTPS to an unknown domain.'),
      load: { lateral: 0.5, exfil: 0.5 },
      rules: [
        {
          slot: 'inspect',
          when: { option: 'sg-nacl' },
          verdict: 'bad',
          units: { c: 'exposed' },
          why: L(
            'セキュリティグループとネットワーク ACL は、プロトコル、ポート、IP アドレスなどで通信を許可する仕組みです。通信の中身や接続先のドメイン名は調べないので、許可したポートを使う攻撃も、HTTPS での持ち出しも通りました。',
            'Security groups and network ACLs allow traffic by protocol, port and IP address. They do not look at its content or at the domain name, so the attack over an allowed port and the upload over HTTPS both went through.',
          ),
        },
        {
          slot: 'inspect',
          when: { option: 'per-vpc' },
          verdict: 'bad',
          pass: { exfil: 0 },
          stop: 'block',
          badge: CI_SKIP_EAST,
          why: L(
            '外へ出る通信は各 VPC のファイアウォールで止まりました。しかし、検査しているのは VPC とインターネットの間だけです。Transit Gateway を通る VPC 同士の通信は検査されず、部門 B への攻撃が届きました。',
            'The firewall in each VPC stopped the upload. It only inspects traffic between that VPC and the internet, though. VPC to VPC traffic over the Transit Gateway was not inspected, and the attack reached department B.',
          ),
        },
        CI_SEES_NOTHING,
        { ...CI_SEES_OUT, verdict: 'good', pass: { exfil: 0 }, stop: 'block', why: CI_WHY_FIREWALL },
        { ...CI_SEES_EAST, verdict: 'good', pass: { lateral: 0 }, stop: 'block', why: CI_WHY_FIREWALL },
        { slot: 'inspect', verdict: 'good', pass: { lateral: 0, exfil: 0 }, stop: 'block', why: CI_WHY_FIREWALL },
        // Before the routes rules: when both let an upload out, the way out is the reason.
        {
          slot: 'egress',
          when: { all: [CI_LOCAL, CI_HUB_FW] },
          verdict: 'bad',
          why: L(
            '外へ出る通信は、その VPC の NAT ゲートウェイから直接インターネットへ出ました。Transit Gateway を通らないため、そこにつないだファイアウォールでは検査できません。',
            'Outbound traffic left through the NAT gateway of its own VPC. It never crossed the Transit Gateway, so the firewall attached there could not inspect it.',
          ),
        },
        {
          ...CI_ROUTES_UNUSED,
          verdict: 'warn',
          why: L(
            'この経路表は、Transit Gateway につないだファイアウォールへ通信を向けるためのものです。選んだ検査の置き場所では働きませんでした。',
            'These route tables steer traffic to a firewall attached to the Transit Gateway. With the chosen inspection point they did nothing.',
          ),
        },
        {
          slot: 'routes',
          at: 'inspect',
          when: { option: 'propagate' },
          verdict: 'bad',
          why: L(
            '経路は、宛先に最も細かく一致するものが選ばれます。部門 B の CIDR へのルートがデフォルトルートより優先され、VPC 同士の通信はファイアウォールを通らずに直接届きました。',
            'The most specific matching route wins. The route to department B\'s CIDR beat the default route, so VPC to VPC traffic went straight there without passing the firewall.',
          ),
        },
        { ...CI_BROKEN_RETURN, verdict: 'bad', why: CI_WHY_RETURN },
        {
          slot: 'routes',
          when: CI_ONE_WAY,
          verdict: 'warn',
          why: L(
            'VPC 同士の通信は、行きも戻りもファイアウォールを通りました。インターネットへの通信は Transit Gateway を通らないため、出口用 VPC の経路表は使われていません。',
            'VPC to VPC traffic passed the firewall in both directions. Traffic to the internet does not cross the Transit Gateway, so the egress VPC\'s table is not used.',
          ),
        },
        {
          slot: 'routes',
          verdict: 'good',
          why: L(
            'VPC から Transit Gateway に届いた通信には、ファイアウォールへの経路しかありません。検査のあと、ファイアウォール用の経路表が宛先の VPC や出口へ送ります。戻りも同じ経路をたどるため、ファイアウォールは通信の両方向を確認できます。',
            'Traffic that reaches the Transit Gateway from a VPC has only one route: to the firewall. After inspection the firewall\'s table sends it on to the other VPC or the way out. Replies take the same route, so the firewall sees both directions.',
          ),
        },
      ],
    },
    {
      id: 'grow',
      icon: 'grow',
      title: L('VPC が 10 個増える', 'Ten more VPCs are added'),
      desc: L('新しいシステムのために VPC が 10 個増えました。どれも同じルールで検査し、インターネットへも出られるようにします。', 'Ten VPCs were added for new systems. All of them need the same inspection rules and access to the internet.'),
      load: { added: 1 },
      rules: [
        {
          slot: 'inspect',
          when: { option: 'per-vpc' },
          verdict: 'bad',
          badge: L('10 個追加', '10 more'),
          why: L(
            '新しい VPC の数だけファイアウォールを作ることになりました。通信量に関係なくかかる料金がファイアウォールごとに発生し、設定や監視の対象も増え続けます。',
            'Each new VPC needed a firewall of its own. Each one has a charge that does not depend on its traffic, and the number to configure and watch keeps growing.',
          ),
        },
        {
          slot: 'inspect',
          when: { option: 'sg-nacl' },
          verdict: 'bad',
          badge: L('10 VPC 分を追加', '10 VPCs more'),
          why: L(
            'ネットワーク ACL はサブネット、セキュリティグループはインスタンスなどのリソースに付ける設定です。VPC が増えるたびに、設定して確認する場所が増えます。',
            'Network ACLs belong to subnets, and security groups to instances and other resources. Every added VPC means more places to configure and check.',
          ),
        },
        CI_SEES_NOTHING,
        { ...CI_SEES_OUT, verdict: 'good', why: CI_WHY_SHARED },
        { ...CI_SEES_EAST, verdict: 'good', why: CI_WHY_SHARED },
        { slot: 'inspect', verdict: 'good', badge: L('同じルールで検査', 'Same rules'), why: CI_WHY_SHARED },
        CI_ROUTES_UNUSED,
        CI_BROKEN_RETURN,
        {
          slot: 'egress',
          when: CI_LOCAL,
          verdict: 'bad',
          why: L(
            '新しい VPC ごとに、NAT ゲートウェイとインターネットゲートウェイを用意することになりました。NAT ゲートウェイは 1 つごとに時間単位の料金がかかり、管理する出口も VPC の数だけ増えます。',
            'Each new VPC needed NAT gateways and an internet gateway. Every NAT gateway has its own hourly charge, and the ways out to manage grow with the number of VPCs.',
          ),
        },
        {
          slot: 'egress',
          verdict: 'good',
          why: L(
            '新しい VPC も、Transit Gateway を通って出口専用の VPC の NAT ゲートウェイを使います。Transit Gateway のデータ処理料金は増えますが、VPC ごとに NAT ゲートウェイを置く必要はありません。',
            'The new VPCs reach the NAT gateways of the egress VPC through the Transit Gateway. That adds Transit Gateway data processing charges, but no VPC needs NAT gateways of its own.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('AZ-a 全体が停止し、そこにある NAT ゲートウェイも使えなくなりました。業務サーバーは AZ-b でも動いています。', 'All of AZ-a went down, including the NAT gateway there. The business servers run in AZ-b as well.'),
      zoneDown: ['az-a'],
      rules: [
        ...CI_VIEW,
        CI_ROUTES_UNUSED,
        { ...CI_BROKEN_RETURN, verdict: 'bad', why: CI_WHY_RETURN },
        {
          slot: 'egress',
          when: { option: 'nat-one' },
          verdict: 'bad',
          pass: { out: 0 },
          why: L(
            'NAT ゲートウェイが AZ-a に 1 つしかないため、すべての VPC が同時に外へ出られなくなりました。出口を 1 か所に集めるときは、その影響が全 VPC に広がります。',
            'The only NAT gateway was in AZ-a, so every VPC lost its way out at once. When the way out is shared, its failure hits all VPCs.',
          ),
        },
        {
          slot: 'egress',
          verdict: 'good',
          impact: { pass: { out: 0.5 }, badge: { b: L('切り替え中', 'Switching') } },
          why: L(
            'NAT ゲートウェイを AZ ごとに置いていたため、AZ-a が止まっても、AZ-b の NAT ゲートウェイから通信を続けました。',
            'With a NAT gateway in each AZ, traffic carried on through the one in AZ-b when AZ-a went down.',
          ),
        },
      ],
    },
  ],
  solution: { inspect: 'tgw-firewall', routes: 'default-only', egress: 'nat-per-az' },
  traps: [
    { pick: { inspect: 'sg-nacl' }, fails: 'outbound' },
    { pick: { inspect: 'per-vpc' }, fails: 'east-west' },
    { pick: { routes: 'propagate' }, fails: 'east-west' },
    { pick: { routes: 'direct-return' }, fails: 'outbound' },
    { pick: { egress: 'nat-each' }, fails: 'outbound' },
    { pick: { egress: 'nat-one' }, fails: 'az' },
  ],
  learnMore: [
    {
      title: L('Transit Gateway にアタッチしたファイアウォールの考慮事項（英語）', 'Considerations for transit gateway-attached firewalls'),
      url: L('https://docs.aws.amazon.com/ja_jp/network-firewall/latest/developerguide/tgw-firewall-considerations.html', 'https://docs.aws.amazon.com/network-firewall/latest/developerguide/tgw-firewall-considerations.html'),
    },
    {
      title: L('AWS Network Firewall での非対称ルーティングの回避（英語）', 'Avoiding asymmetric routing with AWS Network Firewall'),
      url: L('https://docs.aws.amazon.com/ja_jp/network-firewall/latest/developerguide/asymmetric-routing.html', 'https://docs.aws.amazon.com/network-firewall/latest/developerguide/asymmetric-routing.html'),
    },
    {
      title: L('集中 IPv4 出力に NAT ゲートウェイを使用する（マルチ VPC ネットワークのホワイトペーパー）', 'Using the NAT gateway for centralized IPv4 egress (multi-VPC network whitepaper)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/using-nat-gateway-for-centralized-egress.html', 'https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/using-nat-gateway-for-centralized-egress.html'),
    },
  ],
};
