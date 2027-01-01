/** Two VPCs with the same address range that both have to start connections. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const OC_TGW = { slot: 'link', option: 'tgw' };
const OC_BOTH = { slot: 'nat', option: 'one-to-one-both' };
/** Addresses in the two VPCs can be told apart only with a Transit Gateway and a mapping on both sides. */
const OC_WORKS = { all: [OC_TGW, OC_BOTH] };

const OC_ALL_FAIL = { 'to-acquired': 0, 'to-own': 0, added: 0, replaced: 0 };
const OC_NO_ROUTE = L('届かない', 'Not delivered');

/** Translation happens on the Transit Gateway: without one the setting is not used. */
const OC_NAT_UNUSED = { slot: 'nat', when: { not: OC_TGW }, units: { n: 'idle' } };
/** Which address to call matters only once translated addresses exist. */
const OC_NAME_UNUSED = { slot: 'name', when: { not: OC_WORKS }, units: { d: 'bypass' } };

const OC_PEERING = { slot: 'link', when: { option: 'peering' }, pass: OC_ALL_FAIL, units: { c: 'idle' }, badge: L('作成できない', 'Cannot be created') };
const OC_PRIVATELINK = { slot: 'link', when: { option: 'privatelink' }, pass: { 'to-own': 0, added: 0 } };
const OC_ONE_SIDE = { slot: 'nat', at: 'link', when: { option: 'one-to-one-one' }, pass: OC_ALL_FAIL, badge: OC_NO_ROUTE };
const OC_PRIVATE_NAT = { slot: 'nat', at: 'link', when: { option: 'private-nat' }, pass: OC_ALL_FAIL, badge: OC_NO_ROUTE };
const OC_OLD_NAMES = { slot: 'name', when: { option: 'current-names' }, pass: OC_ALL_FAIL, badge: L('自分の VPC へ', 'Stays in its VPC') };

export const scenario = {
  id: 'overlapping-cidr',
  genre: 'network',
  level: 'professional',
  exams: ['ans-c01', 'sap-c03'],
  title: L('買収した会社と IP アドレスが重なっていた', 'The company we bought uses the same IP addresses'),
  brief: L(
    '買収した会社の VPC と自社の VPC をつなぎます。同じリージョンにあり、どちらの CIDR も 10.0.0.0/16 で、今年はアドレスを変えられません。両社合わせて約 200 台のサーバーがさまざまなポートを使い、どちらの側からも接続を始めます。買収先のサーバーはこれからも増えます。',
    'You are connecting the VPC of a company you bought to your own. They are in the same Region, both use 10.0.0.0/16, and no one can change addresses this year. About 200 servers across the two sides use various ports, and connections start from either side. The acquired company keeps adding servers.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Networking & Content Delivery Blog（英語）', 'AWS Networking & Content Delivery Blog'),
    title: L('Introducing 1:1 NAT on AWS Transit Gateway and AWS Cloud WAN', 'Introducing 1:1 NAT on AWS Transit Gateway and AWS Cloud WAN'),
    url: L(
      'https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-11-nat-on-aws-transit-gateway-and-aws-cloud-wan/',
      'https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-11-nat-on-aws-transit-gateway-and-aws-cloud-wan/',
    ),
    note: L(
      '同じ CIDR の VPC を 1:1 NAT でつなぐ方法と、DNS を変換後のアドレスに合わせる点を参考にしました。ほかの選択肢との比較は、同じブログの「Connecting Networks with Overlapping IP Ranges」と AWS のドキュメントによります。会社の設定、出来事、数値は当サイトの創作です。',
      'We took the way to connect VPCs with the same CIDR through 1:1 NAT, and the need to point DNS at the translated addresses. The comparison with other options follows "Connecting Networks with Overlapping IP Ranges" on the same blog and AWS documentation. The company, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'own', kind: 'plain', label: L('自社の VPC（10.0.0.0/16）', 'Your VPC (10.0.0.0/16)'), short: L('自社 10.0.0.0/16', 'Yours 10.0.0.0/16'), layers: [0, 0], lanes: [0, 2] },
    { id: 'acquired', kind: 'plain', label: L('買収先の VPC（10.0.0.0/16）', 'Acquired VPC (10.0.0.0/16)'), short: L('買収先 10.0.0.0/16', 'Acquired 10.0.0.0/16'), layers: [3, 3], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'own-servers', layer: 0, lane: 1, glyph: 'compute', label: L('自社のサーバー', 'Your servers'), short: L('自社の\nサーバー', 'Your\nservers'), zone: 'own' },
    { id: 'name-node', layer: 1, lane: 1, slot: 'name', unit: 'd' },
    { id: 'link-node', layer: 2, lane: 1, slot: 'link', unit: 'c' },
    { id: 'nat-node', layer: 2, lane: 2, slot: 'nat', unit: 'n' },
    { id: 'their-servers', layer: 3, lane: 0, glyph: 'compute', label: L('買収先のサーバー', 'Acquired servers'), short: L('買収先の\nサーバー', 'Acquired\nservers'), zone: 'acquired' },
    { id: 'added-servers', layer: 3, lane: 1, glyph: 'compute', label: L('増えたサーバー', 'Added servers'), short: L('増えた\nサーバー', 'Added\nservers'), zone: 'acquired' },
    { id: 'replaced-servers', layer: 3, lane: 2, glyph: 'compute', label: L('入れ替わったサーバー', 'Replaced servers'), short: L('入れ替えた\nサーバー', 'Replaced\nservers'), zone: 'acquired' },
  ],
  links: [
    { from: 'nat-node', to: 'link-node', style: 'aux', when: OC_TGW },
  ],
  slots: [
    {
      id: 'link',
      label: L('VPC のつなぎ方', 'Joining the VPCs'),
      ask: L('2 つの VPC を、何でつなぎますか？', 'What joins the two VPCs?'),
      options: [
        {
          id: 'peering',
          name: L('VPC ピアリング', 'VPC peering'),
          short: L('VPC\nピアリング', 'VPC\npeering'),
          desc: L('2 つの VPC を直接つなぎ、プライベート IP アドレスで通信します。', 'Joins the two VPCs directly for traffic over private IP addresses.'),
          glyph: 'link',
          attrs: { managed: true, cost: 0, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'privatelink',
          name: L('AWS PrivateLink（エンドポイントサービス）', 'AWS PrivateLink (endpoint services)'),
          short: L('AWS\nPrivateLink', 'AWS\nPrivateLink'),
          desc: L('買収先のサービスを 1 つずつエンドポイントサービスとして登録し、自社の VPC にインターフェイスエンドポイントを作ります。', 'Each service of the acquired company is registered as an endpoint service, and interface endpoints are created in your VPC.'),
          glyph: 'link',
          attrs: { managed: true, cost: 3, ops: 2 },
          units: { c: 'active' },
        },
        {
          id: 'tgw',
          name: L('AWS Transit Gateway', 'AWS Transit Gateway'),
          short: L('Transit\nGateway', 'Transit\nGateway'),
          desc: L('2 つの VPC を 1 つの Transit Gateway にアタッチし、経路表で行き先を決めます。', 'Both VPCs attach to one Transit Gateway, and its route tables decide where traffic goes.'),
          glyph: 'hub',
          attrs: { managed: true, centralRouting: true, cost: 2, ops: 1 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'nat',
      label: L('アドレスの変換', 'Address translation'),
      ask: L('重なっているアドレスを、どう変換しますか？', 'How are the overlapping addresses translated?'),
      options: [
        {
          id: 'private-nat',
          name: L('両方の VPC にプライベート NAT ゲートウェイ', 'A private NAT gateway in both VPCs'),
          short: L('プライベート\nNAT', 'Private\nNAT'),
          desc: L('それぞれの VPC に重ならない CIDR を追加し、そこに NAT ゲートウェイを置きます。外へ出る通信の送信元を、NAT ゲートウェイのアドレスに変えます。', 'Each VPC gets an extra CIDR that does not overlap, with a NAT gateway in it. The source of outgoing traffic becomes the address of the NAT gateway.'),
          glyph: 'gateway',
          attrs: { managed: true, cost: 2, ops: 1 },
          units: { n: 'active' },
        },
        {
          id: 'one-to-one-both',
          name: L('両方の VPC のアタッチメントで 1:1 NAT', '1:1 NAT on the attachments of both VPCs'),
          short: L('1:1 NAT\n（両方）', '1:1 NAT\n(both)'),
          desc: L('自社と買収先の CIDR に、それぞれ重ならない変換後の CIDR を割り当てます。アドレスは 1 つずつ対応し、ポートは変わりません。', 'Your CIDR and the acquired one are each mapped to a translated CIDR that does not overlap. Addresses map one to one and ports stay the same.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { n: 'active' },
        },
        {
          id: 'one-to-one-one',
          name: L('買収先の VPC のアタッチメントだけで 1:1 NAT', '1:1 NAT on the attachment of the acquired VPC only'),
          short: L('1:1 NAT\n（買収先）', '1:1 NAT\n(acquired)'),
          desc: L('買収先の CIDR に、重ならない変換後の CIDR を割り当てます。自社のアドレスは変換しません。', 'The acquired CIDR is mapped to a translated CIDR that does not overlap. Your own addresses are not translated.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { n: 'active' },
        },
      ],
    },
    {
      id: 'name',
      label: L('相手の呼び方', 'How servers call each other'),
      ask: L('サーバーは、相手のサーバーをどのアドレスで呼びますか？', 'Which address do servers use for the other side?'),
      options: [
        {
          id: 'current-names',
          name: L('相手の会社が今使っている DNS 名とレコード', 'The other company\'s existing DNS names and records'),
          short: L('今の\nDNS 名', 'Existing\nDNS names'),
          desc: L('互いの DNS をつなぎ、相手が登録しているレコードをそのまま使います。', 'The two DNS setups are joined, and the records each company already has are used as they are.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'translated-in-config',
          name: L('変換後の IP アドレスを各サーバーの設定に書く', 'Translated IP addresses in each server\'s settings'),
          short: L('設定に IP\nを書く', 'IPs in\nsettings'),
          desc: L('相手のサーバーの変換後のアドレスを調べ、接続する側のサーバーの設定ファイルに書きます。', 'The translated address of each server on the other side is looked up and written in the settings files of the servers that connect to it.'),
          glyph: 'report',
          attrs: { cost: 0, ops: 3 },
          units: { d: 'active' },
        },
        {
          id: 'translated-names',
          name: L('変換後の IP アドレスを返す DNS レコード', 'DNS records that return the translated IP addresses'),
          short: L('変換後の\nDNS 名', 'Translated\nDNS names'),
          desc: L('相手のサーバーの名前に、変換後のアドレスを返すレコードを作り、各サーバーは名前で接続します。', 'Records for the servers on the other side return their translated addresses, and servers connect by name.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'to-acquired', kind: 'request', label: L('自社から買収先へ', 'Yours to acquired'), path: ['own-servers', 'name', 'link', 'their-servers'] },
    { id: 'to-own', kind: 'request', label: L('買収先から自社へ', 'Acquired to yours'), path: ['their-servers', 'name', 'link', 'own-servers'] },
    { id: 'added', kind: 'request', label: L('自社から増えたサーバーへ', 'Yours to added servers'), path: ['own-servers', 'name', 'link', 'added-servers'], base: 0 },
    { id: 'replaced', kind: 'request', label: L('自社から入れ替わったサーバーへ', 'Yours to replaced servers'), path: ['own-servers', 'name', 'link', 'replaced-servers'], base: 0 },
  ],
  baseline: {
    rules: [OC_PEERING, OC_PRIVATELINK, OC_NAT_UNUSED, OC_ONE_SIDE, OC_PRIVATE_NAT, OC_NAME_UNUSED, OC_OLD_NAMES],
  },
  requirements: [
    {
      id: 'to-acquired',
      pillar: 'reliability',
      text: L('アドレスを変えずに、自社のサーバーから買収先のサーバーへ接続できる', 'Your servers can connect to the acquired servers with no one changing addresses'),
      check: { event: 'connect', flow: 'to-acquired', min: 0.99 },
      pass: L('自社から始めた接続が、買収先のサーバーに届きました。', 'Connections started on your side reached the acquired servers.'),
      fail: L('自社から始めた接続は、買収先のサーバーとつながりませんでした。', 'Connections started on your side did not work.'),
    },
    {
      id: 'to-own',
      pillar: 'reliability',
      text: L('買収先のサーバーからも、自社のサーバーへ接続を始められる', 'The acquired servers can start connections to your servers as well'),
      check: { event: 'connect', flow: 'to-own', min: 0.99 },
      pass: L('買収先から始めた接続も、自社のサーバーに届きました。', 'Connections started on the acquired side reached your servers too.'),
      fail: L('買収先から始めた接続は、自社のサーバーとつながりませんでした。', 'Connections started on the acquired side did not work.'),
    },
    {
      id: 'added',
      pillar: 'operations',
      text: L('サーバーが増えても、VPC の間の設定を作り足さずに接続できる', 'Added servers can be reached without adding anything between the VPCs'),
      check: { event: 'change', flow: 'added', min: 0.99 },
      pass: L('増えたサーバーにも、そのまま接続できました。', 'The added servers could be reached as they were.'),
      fail: L('増えたサーバーには、そのままでは接続できませんでした。', 'The added servers could not be reached as they were.'),
    },
    {
      id: 'replaced',
      pillar: 'operations',
      text: L('サーバーが入れ替わって IP アドレスが変わっても、接続する側のサーバーを直さなくてよい', 'When a server is replaced and its IP address changes, the servers that connect to it need no edit'),
      check: { event: 'change', flow: 'replaced', min: 0.99 },
      pass: L('接続する側のサーバーを直さずに、入れ替わったサーバーへ接続できました。', 'The replaced servers were reached with no edit on the servers that connect to them.'),
      fail: L('入れ替わったサーバーに接続できませんでした。', 'The replaced servers could not be reached.'),
    },
  ],
  events: [
    {
      id: 'connect',
      icon: 'transfer',
      title: L('両社のシステムが接続を始める', 'The two companies\' systems start to connect'),
      desc: L('在庫の照会は自社から買収先へ、受注の連携は買収先から自社へと、両方向の接続が始まりました。', 'Connections start in both directions: stock lookups from your side to the acquired company, and order updates from the acquired company to you.'),
      rules: [
        {
          ...OC_PEERING,
          verdict: 'bad',
          why: L(
            'CIDR が重なる VPC の間では、VPC ピアリング接続を作成できません。重ならない CIDR をあとから追加しても、重なる CIDR が残っていれば同じです。',
            'A VPC peering connection cannot be created between VPCs with overlapping CIDRs. Adding a CIDR that does not overlap changes nothing while the overlapping ones remain.',
          ),
        },
        {
          ...OC_PRIVATELINK,
          verdict: 'bad',
          why: L(
            'PrivateLink は CIDR が重なっていても使えるので、自社から買収先のサービスへは接続できました。ただし、接続を始められるのはエンドポイントを作った側だけです。買収先から始める接続には、逆向きのエンドポイントサービスも用意しなければなりません。',
            'PrivateLink works with overlapping CIDRs, so your side could connect to the acquired services. Only the side with the endpoint can start a connection, though. Connections from the acquired side would need endpoint services in the other direction too.',
          ),
        },
        {
          slot: 'link',
          when: OC_WORKS,
          verdict: 'good',
          why: L(
            'Transit Gateway は、変換後の CIDR をそれぞれの VPC への行き先として扱いました。2 つの VPC がルーティングでつながるので、ポートの種類や接続を始める側を選びません。',
            'The Transit Gateway used each translated CIDR as the route to its VPC. The VPCs are joined by routing, so any port works and either side can start a connection.',
          ),
        },
        OC_NAT_UNUSED,
        {
          ...OC_ONE_SIDE,
          verdict: 'bad',
          why: L(
            '買収先のサーバーには、変換されていない 10.0.x.x からの通信として届きました。同じ範囲が自分の VPC にもあるため、返事は VPC の中へ送られ、自社には戻りません。買収先からは、自社のサーバーを指すアドレスもありません。同じ CIDR 同士では、両側の変換が必要です。',
            'Traffic reached the acquired servers from an untranslated 10.0.x.x address. That range exists in their own VPC, so replies stayed inside it and never came back. The acquired side also has no address that points at your servers. Identical CIDRs need translation on both sides.',
          ),
        },
        {
          ...OC_PRIVATE_NAT,
          verdict: 'bad',
          why: L(
            '送信元は重ならないアドレスになりましたが、相手のサーバーを指す重ならないアドレスがありません。プライベート NAT ゲートウェイが変換するのは送信元で、外から始まる接続は受け付けません。重ならないサブネットにロードバランサーを置けば届きますが、サービスごとに用意することになります。',
            'The source became an address that does not overlap, but no such address points at the servers on the other side. A private NAT gateway translates the source and does not accept connections started from outside. Load balancers in the non-overlapping subnets would work, but each service needs its own setup there.',
          ),
        },
        {
          slot: 'nat',
          verdict: 'good',
          why: L(
            'どちらの VPC も、相手からは重ならない CIDR に見えます。1:1 NAT は、出ていく通信の送信元と、入ってくる通信の宛先の両方を変換します。接続の状態を持たないため、どちらの側からも接続を始められます。',
            'Each VPC looks to the other like a CIDR that does not overlap. 1:1 NAT translates both the source of traffic going out and the destination of traffic coming in. It keeps no connection state, so either side can start a connection.',
          ),
        },
        OC_NAME_UNUSED,
        {
          ...OC_OLD_NAMES,
          verdict: 'bad',
          why: L(
            '今のレコードが返すのは、変換前の 10.0.x.x です。自分の VPC にも同じ範囲があるので、通信は VPC の外へ出ません。1:1 NAT は DNS の答えを書き換えないため、レコードを変換後のアドレスに合わせる必要があります。',
            'The existing records return the untranslated 10.0.x.x address. The same range exists in the caller\'s own VPC, so the traffic never leaves it. 1:1 NAT does not rewrite DNS answers, so records have to return the translated addresses.',
          ),
        },
        {
          slot: 'name',
          verdict: 'good',
          why: L(
            '宛先が変換後のアドレスなので、通信は VPC の外へ出て Transit Gateway に届きました。',
            'The destination was a translated address, so traffic left the VPC and reached the Transit Gateway.',
          ),
        },
      ],
    },
    {
      id: 'change',
      icon: 'grow',
      title: L('買収先のサーバーが増え、入れ替わる', 'The acquired company adds and replaces servers'),
      desc: L('買収先が新しいサーバーを 20 台増やし、古いサーバー 10 台を新しいものに入れ替えました。入れ替えたサーバーは IP アドレスが変わりました。', 'The acquired company added 20 servers and replaced 10 old ones. The replaced servers have new IP addresses.'),
      load: { added: 1, replaced: 1 },
      rules: [
        {
          ...OC_PEERING,
          verdict: 'bad',
          why: L('ピアリング接続を作成できないため、どのサーバーにも届かないままです。', 'The peering connection cannot be created, so no server can be reached.'),
        },
        {
          ...OC_PRIVATELINK,
          verdict: 'bad',
          why: L(
            'この方式で届くのは、エンドポイントサービスとして登録したサービスだけです。増えたサーバーのサービスは、登録してエンドポイントを作るまで使えませんでした。入れ替わったサーバーは、ロードバランサーのターゲットを更新すれば同じエンドポイントから使えます。',
            'This setup reaches only services registered as endpoint services. Services on the added servers were unavailable until they were registered and given endpoints. Replaced servers stay behind the same endpoint once the load balancer targets are updated.',
          ),
        },
        { slot: 'link', when: OC_WORKS },
        OC_NAT_UNUSED,
        {
          ...OC_ONE_SIDE,
          verdict: 'bad',
          why: L('自社のアドレスが変換されていないため、どのサーバーからも返事が戻らないままです。', 'Your addresses are still not translated, so replies from every server go astray.'),
        },
        {
          ...OC_PRIVATE_NAT,
          verdict: 'bad',
          why: L('増えたサーバーにも、入れ替わったサーバーにも、自社から指定できるアドレスがありません。', 'Neither the added nor the replaced servers have an address that your side can use.'),
        },
        {
          slot: 'nat',
          verdict: 'good',
          why: L(
            'VPC の CIDR をまるごと対応付けているので、増えたサーバーにも、決まった変換後のアドレスが最初からあります。サーバーごとの設定は要りません。',
            'The whole CIDR of the VPC is mapped, so an added server has a fixed translated address from the start. Nothing is set up per server.',
          ),
        },
        OC_NAME_UNUSED,
        {
          ...OC_OLD_NAMES,
          verdict: 'bad',
          why: L('名前が変換前のアドレスを返すため、通信は自分の VPC から出ないままです。', 'The names return untranslated addresses, so traffic still never leaves the VPC.'),
        },
        {
          slot: 'name',
          when: { option: 'translated-in-config' },
          verdict: 'bad',
          pass: { replaced: 0 },
          badge: L('古い IP のまま', 'Old IPs'),
          why: L(
            '接続する側の設定には、入れ替わる前のサーバーの変換後のアドレスが残っていました。接続するすべてのサーバーで、設定を探して直すことになります。',
            'The settings of the connecting servers still held the translated addresses of the old machines. Each server that connects has to be found and edited.',
          ),
        },
        {
          slot: 'name',
          verdict: 'good',
          impact: { pass: { replaced: 0.5 }, badge: L('レコードを更新中', 'Updating records') },
          why: L(
            '入れ替わったサーバーは、DNS のレコードを新しい変換後のアドレスに直すだけで済みました。接続する側のサーバーは、同じ名前を使い続けられます。',
            'For a replaced server it was enough to point its DNS record at the new translated address. The servers that connect keep using the same name.',
          ),
        },
      ],
    },
  ],
  solution: { link: 'tgw', nat: 'one-to-one-both', name: 'translated-names' },
  traps: [
    { pick: { link: 'peering' }, fails: 'to-acquired' },
    { pick: { link: 'privatelink' }, fails: 'to-own' },
    { pick: { nat: 'private-nat' }, fails: 'to-own' },
    { pick: { nat: 'one-to-one-one' }, fails: 'to-acquired' },
    { pick: { name: 'current-names' }, fails: 'to-acquired' },
    { pick: { name: 'translated-in-config' }, fails: 'replaced' },
  ],
  learnMore: [
    {
      title: L('AWS Transit Gateway の 1:1 NAT', '1:1 NAT in AWS Transit Gateway'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/tgw/tgw-nat.html', 'https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html'),
    },
    {
      title: L('プライベート NAT ゲートウェイ（マルチ VPC ネットワークのホワイトペーパー）', 'Private NAT Gateway (multi-VPC network whitepaper)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/private-nat-gateway.html', 'https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/private-nat-gateway.html'),
    },
    {
      title: L('VPC ピアリング接続の仕組み', 'How VPC peering connections work'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/peering/vpc-peering-basics.html', 'https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html'),
    },
  ],
};
