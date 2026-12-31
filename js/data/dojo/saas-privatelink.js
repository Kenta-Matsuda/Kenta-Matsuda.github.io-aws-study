/** One service offered privately to many consumer VPCs. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const SP_PRIVATELINK = { slot: 'link', option: 'privatelink' };
const SP_ALB = { slot: 'front', option: 'alb' };
/** An endpoint service cannot be created on an ALB: this pair never connects anyone. */
const SP_NO_SERVICE = { all: [SP_PRIVATELINK, SP_ALB] };
const SP_LINK_SILENT = { slot: 'link', when: SP_NO_SERVICE };
const SP_WHO_UNUSED = { slot: 'who', when: { any: [{ not: SP_PRIVATELINK }, SP_ALB] }, units: { g: 'idle' } };
const SP_FRONT_DEAD = {
  slot: 'front',
  when: SP_NO_SERVICE,
  pass: { req: 0, added: 0, stranger: 0 },
  units: { a: 'idle', b: 'idle' },
  badge: L('接続できない', 'Not connected'),
};

export const scenario = {
  id: 'saas-privatelink',
  genre: 'network',
  level: 'associate',
  exams: ['saa-c03', 'sap-c03', 'scs-c03'],
  title: L('ほかの会社の VPC にサービスだけを提供する', 'Offer one service, and nothing else, to other companies\' VPCs'),
  brief: L(
    '取引照会のサービスを、多くの契約企業へ提供します。契約企業はそれぞれ別の AWS アカウントと VPC を持ち、IP アドレス範囲は、契約企業同士や自社の VPC と重なることがあります。インターネットに公開せず、契約企業の VPC からこのサービスにだけ届く構成を選んでください。',
    'You offer a transaction lookup service to many customer companies. Each has its own AWS account and VPC, and their IP address ranges can overlap with each other and with yours. Choose a design that stays off the internet and lets the customer VPCs reach this service and nothing else.',
  ),
  source: {
    kind: 'case',
    site: L('Amazon Web Services ブログ', 'AWS Big Data Blog'),
    title: L(
      'ゴールドマンサックスが AWS PrivateLink を使用して、Amazon MSK クラスターへのクロスアカウント接続を構築した方法',
      'How Goldman Sachs builds cross-account connectivity to their Amazon MSK clusters with AWS PrivateLink',
    ),
    url: L(
      'https://aws.amazon.com/jp/blogs/news/how-goldman-sachs-builds-cross-account-connectivity-to-their-amazon-msk-clusters-with-aws-privatelink/',
      'https://aws.amazon.com/blogs/big-data/how-goldman-sachs-builds-cross-account-connectivity-to-their-amazon-msk-clusters-with-aws-privatelink/',
    ),
    note: L(
      'VPC ピアリング、Transit Gateway、AWS PrivateLink を比べ、アドレス範囲の重複と一方向の接続を理由に PrivateLink を選んだ事例です。記事の対象は Amazon MSK ですが、ここでは一般的なサービスに置き換えました。会社の設定と出来事は当サイトの創作です。',
      'The article compares VPC peering, Transit Gateway and AWS PrivateLink, and picks PrivateLink because address ranges may overlap and connections go one way. It is about Amazon MSK; we use a generic service instead. The company and the events here are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [2, 3], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'cust-a', layer: 0, lane: 0, glyph: 'account', label: L('契約企業 A の VPC', 'Customer A\'s VPC'), short: L('契約企業 A', 'Customer A') },
    { id: 'cust-b', layer: 0, lane: 1, glyph: 'account', label: L('契約企業 B の VPC', 'Customer B\'s VPC'), short: L('契約企業 B', 'Customer B') },
    { id: 'stranger', layer: 0, lane: 2, glyph: 'attacker', label: L('契約していないアカウント', 'Account with no contract'), short: L('未契約の\nアカウント', 'Unknown\naccount') },
    { id: 'link-node', layer: 1, lane: 1, slot: 'link', unit: 'c' },
    { id: 'who-node', layer: 1, lane: 2, slot: 'who', unit: 'g' },
    { id: 'front-a', layer: 2, lane: 0, slot: 'front', unit: 'a', zone: 'az-a' },
    { id: 'front-b', layer: 2, lane: 2, slot: 'front', unit: 'b', zone: 'az-b' },
    { id: 'app-a', layer: 3, lane: 0, glyph: 'compute', label: L('サービスのサーバー', 'Service servers'), short: L('サービス', 'Service'), zone: 'az-a' },
    { id: 'internal', layer: 3, lane: 1, glyph: 'database', label: L('社内向けのサーバー', 'Internal servers'), short: L('社内向け\nサーバー', 'Internal\nservers') },
    { id: 'app-b', layer: 3, lane: 2, glyph: 'compute', label: L('サービスのサーバー', 'Service servers'), short: L('サービス', 'Service'), zone: 'az-b' },
  ],
  links: [
    { from: 'who-node', to: 'link-node', style: 'aux', when: { all: [SP_PRIVATELINK, { not: SP_ALB }] } },
  ],
  slots: [
    {
      id: 'link',
      label: L('接続方法', 'Connection'),
      ask: L('契約企業の VPC とサービスを、どうつなぎますか？', 'How do the customer VPCs connect to the service?'),
      options: [
        {
          id: 'peering',
          name: L('VPC ピアリング', 'VPC peering'),
          short: L('VPC\nピアリング', 'VPC\npeering'),
          desc: L('契約企業の VPC ごとにピアリング接続を結び、プライベート IP アドレスで通信します。', 'A peering connection with each customer VPC, using private IP addresses.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 2 },
          units: { c: 'active' },
        },
        {
          id: 'tgw',
          name: L('AWS Transit Gateway', 'AWS Transit Gateway'),
          short: L('Transit\nGateway', 'Transit\nGateway'),
          desc: L('自社の Transit Gateway を契約企業のアカウントと共有し、各社の VPC をアタッチしてもらいます。', 'Your Transit Gateway is shared with the customer accounts, and each customer attaches its VPC.'),
          glyph: 'hub',
          attrs: { cost: 2, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'privatelink',
          name: L('AWS PrivateLink（エンドポイントサービス）', 'AWS PrivateLink (endpoint service)'),
          short: L('AWS\nPrivateLink', 'AWS\nPrivateLink'),
          desc: L('サービスをエンドポイントサービスとして登録し、契約企業は自社の VPC にインターフェイスエンドポイントを作ります。', 'The service is registered as an endpoint service, and customers create interface endpoints in their own VPCs.'),
          glyph: 'link',
          attrs: { managed: true, cost: 2, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'public',
          name: L('パブリックなエンドポイント ＋ IP アドレスの許可リスト', 'Public endpoint with an IP allow list'),
          short: L('公開 ＋\n許可リスト', 'Public +\nallow list'),
          desc: L('ロードバランサーをインターネット向けにし、契約企業のパブリック IP アドレスだけをセキュリティグループで許可します。', 'The load balancer is internet-facing, and its security group allows only the customers\' public IP addresses.'),
          glyph: 'internet',
          attrs: { internetReachable: true, cost: 1, ops: 2 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'front',
      label: L('サービスの入口', 'Service front end'),
      ask: L('サービスのサーバーの前に、何を置きますか？', 'What stands in front of the service servers?'),
      options: [
        {
          id: 'alb',
          name: L('Application Load Balancer（2 つの AZ）', 'Application Load Balancer (two AZs)'),
          short: L('ALB', 'ALB'),
          desc: L('2 つの AZ で有効にした ALB が HTTPS を受け、パスなどの条件でサーバーへ振り分けます。', 'An ALB enabled in two AZs takes HTTPS and routes by path and other conditions.'),
          glyph: 'lb',
          attrs: { multiAz: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'nlb-one',
          name: L('Network Load Balancer（1 つの AZ、クロスゾーン負荷分散）', 'Network Load Balancer (one AZ, cross-zone load balancing)'),
          short: L('NLB\n（1 AZ）', 'NLB\n(one AZ)'),
          desc: L('NLB を 1 つの AZ だけで有効にし、クロスゾーン負荷分散で 2 つの AZ のサーバーへ振り分けます。', 'The NLB is enabled in one AZ and uses cross-zone load balancing to reach servers in two AZs.'),
          glyph: 'lb',
          attrs: { multiAz: false, cost: 1, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'nlb-multi',
          name: L('Network Load Balancer（2 つの AZ）', 'Network Load Balancer (two AZs)'),
          short: L('NLB\n（2 AZ）', 'NLB\n(two AZs)'),
          desc: L('NLB を 2 つの AZ で有効にし、それぞれの AZ のサーバーへ振り分けます。', 'The NLB is enabled in two AZs and forwards to the servers in each.'),
          glyph: 'lb',
          attrs: { multiAz: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'who',
      label: L('接続の許可', 'Who may connect'),
      ask: L('接続の申請を、どう受け入れますか？', 'How do you handle requests to connect?'),
      options: [
        {
          id: 'anyone',
          name: L('すべてのアカウントに許可し、自動で承諾する', 'Allow every account and accept automatically'),
          short: L('自動承諾', 'Auto\naccept'),
          desc: L('申請できるアカウントを限定せず、届いた申請は自動で承諾します。契約の確認はアプリのログインで行います。', 'Any account may ask, and requests are accepted automatically. The application login checks for a contract.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'active' },
        },
        {
          id: 'by-cidr',
          name: L('自動で承諾し、契約企業の CIDR だけをセキュリティグループで許可する', 'Accept automatically and allow only the customers\' CIDRs in a security group'),
          short: L('CIDR で\n許可', 'Allow\nby CIDR'),
          desc: L('どのアカウントの申請も自動で承諾します。ロードバランサーのセキュリティグループで、契約企業の VPC の CIDR からの通信だけを通します。', 'Requests from any account are accepted automatically. The load balancer\'s security group lets in only traffic from the CIDRs of the customers\' VPCs.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'named',
          name: L('契約企業のアカウントだけに許可し、申請を承諾制にする', 'Allow only the customers\' accounts and require acceptance'),
          short: L('アカウント\n＋承諾制', 'Accounts +\nacceptance'),
          desc: L('申請できるプリンシパルに契約企業のアカウントを登録し、届いた申請は 1 件ずつ確認して承諾します。', 'The customers\' accounts are listed as allowed principals, and each request is checked before it is accepted.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('契約企業 A の照会', 'Customer A\'s lookups'), path: ['cust-a', 'link', 'front', ['app-a', 'app-b']] },
    { id: 'added', kind: 'request', label: L('契約企業 B の照会', 'Customer B\'s lookups'), path: ['cust-b', 'link', 'front', ['app-a', 'app-b']], base: 0 },
    { id: 'scan', kind: 'hostile', label: L('社内向けサーバーの探索', 'Scan for internal servers'), path: ['cust-a', 'link', 'internal'], base: 0 },
    { id: 'stranger', kind: 'hostile', label: L('未契約のアカウントからの接続', 'Connections from an unknown account'), path: ['stranger', 'who', 'front'], base: 0 },
  ],
  baseline: {
    rules: [SP_FRONT_DEAD, SP_WHO_UNUSED],
  },
  requirements: [
    {
      id: 'overlap',
      pillar: 'operations',
      text: L('アドレス範囲が重なる契約企業も、アドレスを変えずに接続できる', 'Customers with overlapping address ranges can connect without renumbering'),
      check: { event: 'join', flow: 'added', min: 0.99 },
      pass: L('アドレス範囲が重なったまま、契約企業 B もサービスを使えました。', 'Customer B could use the service with its overlapping address range.'),
      fail: L('契約企業 B は、アドレス範囲が重なったままではサービスに接続できませんでした。', 'Customer B could not connect to the service with its overlapping address range.'),
    },
    {
      id: 'scope',
      pillar: 'security',
      text: L('契約企業の VPC から届くのを、このサービスだけにする', 'Customer VPCs reach this service and nothing else'),
      checks: [
        { event: 'attack', flow: 'scan', min: 1 },
        { event: 'attack', flow: 'req', min: 0.99 },
      ],
      pass: L('契約企業の VPC から社内向けのサーバーへは届かず、サービスだけを使えました。', 'Nothing in the customer VPC could reach the internal servers; only the service was available.'),
      fail: L('サービスだけに届く接続を用意できませんでした。', 'The design did not provide a connection that reaches the service alone.'),
    },
    {
      id: 'private',
      pillar: 'security',
      text: L('インターネットに公開せず、承諾したアカウントだけを接続させる', 'Stay off the internet and connect only accounts you accepted'),
      checks: [
        { event: 'attack', when: { not: { slot: 'link', option: 'public' } }, blame: 'link' },
        { event: 'attack', flow: 'stranger', min: 1 },
        { event: 'attack', flow: 'req', min: 0.99 },
      ],
      provenBy: 'attack',
      pass: L('サービスはインターネットに公開されず、接続できたのは承諾したアカウントだけでした。', 'The service stayed off the internet, and only accepted accounts could connect.'),
      fail: L('非公開のまま、承諾したアカウントだけをつなぐ入口を用意できませんでした。', 'The design did not provide a private entry point for accepted accounts only.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、サービスを提供し続ける', 'Keep the service available when one AZ goes down'),
      check: { event: 'az-down', flow: 'req', min: 0.99 },
      pass: L('AZ-a が停止しても、AZ-b の入口とサーバーで照会を処理しました。', 'With AZ-a down, the front end and servers in AZ-b handled the lookups.'),
      fail: L('AZ-a の停止中、サービスを提供できませんでした。入口からサーバーまで、残った AZ だけで動く必要があります。', 'The service was unavailable during the AZ-a outage. Everything from the front end to the servers has to work from the remaining AZ.'),
    },
  ],
  events: [
    {
      id: 'join',
      icon: 'grow',
      title: L('アドレス範囲が重なる契約企業が加わる', 'A customer with an overlapping address range joins'),
      desc: L('契約企業 B の VPC の CIDR は、サービスを提供する自社の VPC の CIDR と重なっています。', 'The CIDR of customer B\'s VPC overlaps with the CIDR of your VPC that hosts the service.'),
      load: { added: 1 },
      rules: [
        SP_LINK_SILENT,
        SP_WHO_UNUSED,
        {
          slot: 'link',
          when: { option: 'peering' },
          verdict: 'bad',
          pass: { added: 0 },
          why: L(
            'CIDR が重なる VPC の間では、VPC ピアリング接続を作成できません。契約企業 B か自社のどちらかが、アドレスを変えることになります。',
            'A VPC peering connection cannot be created between VPCs whose CIDRs overlap. Either customer B or you would have to renumber.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'tgw' },
          verdict: 'bad',
          pass: { added: 0 },
          why: L(
            'Transit Gateway は、そのままでは CIDR が重なる VPC の間をルーティングできず、あとからアタッチした VPC のルートは伝播されません。つなぐには、1:1 NAT などのアドレス変換を設計して運用する必要があります。',
            'On its own, a Transit Gateway cannot route between VPCs with overlapping CIDRs, and the routes of the VPC attached later are not propagated. Connecting them means designing and running address translation such as 1:1 NAT.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'public' },
          verdict: 'warn',
          why: L(
            'パブリック IP アドレスを宛先と送信元に使うので、VPC の CIDR が重なっていても接続できました。その代わり、入口はインターネットに向いています。',
            'Both ends use public IP addresses, so overlapping VPC CIDRs did not matter. The price is an entry point that faces the internet.',
          ),
        },
        {
          slot: 'link',
          verdict: 'good',
          why: L(
            'PrivateLink では、契約企業の VPC の中に、その VPC のアドレスを持つエンドポイントができ、そこがサービスの入口になります。VPC 同士をルーティングでつながないため、CIDR が重なっていても問題になりません。',
            'With PrivateLink the endpoint sits inside the customer\'s VPC with an address from that VPC, and it is the way in to the service. The two VPCs are not joined by routing, so overlapping CIDRs are not a problem.',
          ),
        },
        {
          ...SP_FRONT_DEAD,
          verdict: 'bad',
          why: L(
            'インターフェイスエンドポイント向けのエンドポイントサービスには、Network Load Balancer を指定します。Application Load Balancer は直接指定できないため、どの契約企業も接続できません。HTTP のルーティングが必要なら、NLB のターゲットに ALB を登録します。',
            'An endpoint service for interface endpoints is built on a Network Load Balancer. An Application Load Balancer cannot be used directly, so no customer can connect. If you need HTTP routing, register the ALB as a target of an NLB.',
          ),
        },
      ],
    },
    {
      id: 'attack',
      icon: 'attack',
      title: L('契約企業のサーバー乗っ取りと、未契約のアカウントからの接続', 'A hijacked customer server and an unknown account'),
      desc: L('乗っ取られた契約企業 A のサーバーが、提供側のほかのサーバーを探し始めました。同時に、サービスの名前を知った未契約のアカウントも接続を試みています。', 'A hijacked server at customer A starts looking for other servers on the provider side. An account with no contract has also learned the service name and tries to connect.'),
      load: { scan: 0.5, stranger: 0.5 },
      rules: [
        { ...SP_LINK_SILENT, pass: { scan: 0 }, stop: 'block' },
        {
          slot: 'link',
          when: { option: 'peering' },
          verdict: 'bad',
          why: L(
            'VPC ピアリングは VPC 同士を同じネットワークのようにつなぐため、サービス以外のサーバーも通信の宛先になりました。ルートやセキュリティグループで絞ることはできますが、設定の漏れがそのまま侵入口になります。',
            'VPC peering joins the VPCs as if they were one network, so servers other than the service became reachable. Routes and security groups can narrow this, but every gap in them is a way in.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'tgw' },
          verdict: 'bad',
          why: L(
            'Transit Gateway は VPC 同士をネットワーク層でつなぐため、サービス以外のサーバーも通信の宛先になりました。社内の VPC をまとめる用途には向きますが、社外に 1 つのサービスだけを見せるには範囲が広すぎます。',
            'A Transit Gateway connects VPCs at the network layer, so servers other than the service became reachable. That suits joining your own VPCs, but it is too broad for showing a single service to outsiders.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'public' },
          verdict: 'bad',
          pass: { scan: 0 },
          stop: 'block',
          why: L(
            '届くのは公開した入口だけで、許可リストにない送信元も止まりました。しかし、入口はパブリック IP アドレスを持ってインターネットに向いたままです。非公開という条件を満たせず、守りは許可リストの管理に頼ることになります。',
            'Only the published entry point was reachable, and sources outside the allow list were stopped. Still, the entry point has public IP addresses and faces the internet. That breaks the requirement to stay private and leaves everything to upkeep of the allow list.',
          ),
        },
        {
          slot: 'link',
          verdict: 'good',
          pass: { scan: 0 },
          stop: 'block',
          why: L(
            'PrivateLink で届くのは、エンドポイントサービスとして公開したサービスだけです。提供側の VPC への経路はできないので、ほかのサーバーは探せません。接続を始められるのも利用側だけで、提供側から契約企業の VPC へは接続できません。',
            'PrivateLink exposes only the service published as an endpoint service. There is no route into the provider\'s VPC, so other servers cannot be found. Only the consumer side can start a connection; the provider cannot connect into the customer\'s VPC.',
          ),
        },
        {
          slot: 'who',
          when: { all: [SP_PRIVATELINK, SP_ALB] },
          units: { g: 'idle' },
          pass: { stranger: 0 },
          stop: 'block',
        },
        {
          slot: 'who',
          when: { not: SP_PRIVATELINK },
          verdict: 'warn',
          units: { g: 'idle' },
          pass: { stranger: 0 },
          stop: 'block',
          why: L(
            '許可するプリンシパルと承諾は、PrivateLink のエンドポイントサービスの設定です。選んだ接続方法では使われず、未契約のアカウントは接続方法そのものの承認や許可リストで止まりました。',
            'Allowed principals and acceptance are settings of a PrivateLink endpoint service. The chosen connection does not use them; its own approval step or allow list stopped the unknown account.',
          ),
        },
        {
          slot: 'who',
          when: { option: 'anyone' },
          verdict: 'bad',
          units: { g: 'exposed' },
          why: L(
            'すべてのプリンシパルに許可して自動で承諾すると、ロードバランサーにパブリック IP アドレスがなくても、公開しているのと同じ状態になります。未契約のアカウントもエンドポイントを作って接続できました。',
            'Allowing every principal and accepting automatically makes the load balancer effectively public, even with no public IP address. The unknown account could create an endpoint and connect.',
          ),
        },
        {
          slot: 'who',
          when: { option: 'by-cidr' },
          verdict: 'bad',
          units: { g: 'exposed' },
          why: L(
            'VPC の CIDR はどのアカウントでも同じものを使えるため、IP アドレスでは契約企業を見分けられません。未契約のアカウントが、契約企業と同じ CIDR の VPC から接続できました。',
            'Any account can use the same VPC CIDR, so an IP address does not identify a customer. The unknown account connected from a VPC with the same CIDR as a customer.',
          ),
        },
        {
          slot: 'who',
          verdict: 'good',
          pass: { stranger: 0 },
          stop: 'block',
          why: L(
            'エンドポイントサービスは既定では誰も使えず、許可したプリンシパルだけがエンドポイントを作れます。承諾制にすると、申請を承諾するまで接続は有効になりません。IP アドレスではなく、アカウントで相手を確かめています。',
            'By default nobody can use an endpoint service; only the principals you allow can create an endpoint. With acceptance required, a connection does not work until you accept the request. The check is on the account, not on an IP address.',
          ),
        },
        {
          ...SP_FRONT_DEAD,
          verdict: 'bad',
          why: L(
            '入口が ALB のためエンドポイントサービスを作れず、契約企業もサービスを使えないままです。',
            'With an ALB in front there is no endpoint service, so the customers still cannot use the service.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('提供側の AZ-a のリソースがすべて使えなくなりました。', 'Every provider resource in AZ-a became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        SP_WHO_UNUSED,
        {
          ...SP_FRONT_DEAD,
          verdict: 'bad',
          why: L(
            '入口が ALB のためエンドポイントサービスを作れず、AZ の障害とは関係なく、サービスは使えないままです。',
            'With an ALB in front there is no endpoint service, so the service stays unusable whether or not an AZ is down.',
          ),
        },
        {
          slot: 'front',
          when: { option: 'nlb-one' },
          verdict: 'bad',
          pass: { req: 0, added: 0 },
          why: L(
            'クロスゾーン負荷分散は振り分け先を広げる仕組みで、入口を増やすものではありません。NLB を有効にした AZ-a が止まると、AZ-b のサーバーが動いていても届かなくなります。',
            'Cross-zone load balancing widens the set of targets; it does not add an entry point. When AZ-a, the only AZ where the NLB is enabled, goes down, the servers in AZ-b keep running but cannot be reached.',
          ),
        },
        {
          slot: 'front',
          when: { option: 'alb' },
          verdict: 'good',
          why: L(
            'ALB を 2 つの AZ で有効にしていたため、AZ-b の入口とサーバーで処理を続けました。',
            'The ALB was enabled in two AZs, so the front end and servers in AZ-b carried on.',
          ),
        },
        {
          slot: 'front',
          verdict: 'good',
          why: L(
            'NLB を 2 つの AZ で有効にしていたため、AZ-b の入口とサーバーで処理を続けました。PrivateLink では、利用側のインターフェイスエンドポイントも複数の AZ のサブネットに作ってもらいます。',
            'The NLB was enabled in two AZs, so the front end and servers in AZ-b carried on. With PrivateLink, ask customers to create their interface endpoints in subnets of more than one AZ too.',
          ),
        },
      ],
    },
  ],
  solution: { link: 'privatelink', front: 'nlb-multi', who: 'named' },
  traps: [
    { pick: { link: 'peering' }, fails: 'overlap' },
    { pick: { link: 'tgw' }, fails: 'scope' },
    { pick: { link: 'public' }, fails: 'private' },
    { pick: { front: 'alb' }, fails: 'overlap' },
    { pick: { front: 'nlb-one' }, fails: 'az' },
    { pick: { who: 'anyone' }, fails: 'private' },
    { pick: { who: 'by-cidr' }, fails: 'private' },
  ],
  learnMore: [
    {
      title: L('AWS PrivateLink を通じてサービスを共有する', 'Share your services through AWS PrivateLink'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/privatelink/privatelink-share-your-services.html', 'https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-share-your-services.html'),
    },
    {
      title: L('エンドポイントサービスを設定する', 'Configure an endpoint service'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/privatelink/configure-endpoint-service.html', 'https://docs.aws.amazon.com/vpc/latest/privatelink/configure-endpoint-service.html'),
    },
    {
      title: L('AWS PrivateLink（マルチ VPC ネットワークのホワイトペーパー）', 'AWS PrivateLink (multi-VPC network whitepaper)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/aws-privatelink.html', 'https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/aws-privatelink.html'),
    },
    {
      title: L('VPC ピアリング接続の仕組み', 'How VPC peering connections work'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/peering/vpc-peering-basics.html', 'https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html'),
    },
  ],
};
