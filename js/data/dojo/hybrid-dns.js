/** Name resolution in both directions between on premises and many AWS accounts. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const HD_DHCP = { slot: 'outbound', option: 'dhcp' };
const HD_COPY = { slot: 'outbound', option: 'copy' };

/** With every query sent to the on-premises DNS, what is shared with the other accounts is not consulted. */
const HD_SHARE_UNUSED = { slot: 'share', when: HD_DHCP, units: { s: 'bypass' } };
/** The DNS address of a VPC answers only inside that VPC. */
const HD_NO_ENTRY = { slot: 'inbound', when: { option: 'vpc-address' }, pass: { inq: 0 }, badge: L('答えが返らない', 'No answer') };

export const scenario = {
  id: 'hybrid-dns',
  genre: 'network',
  level: 'associate',
  exams: ['ans-c01', 'sap-c03', 'saa-c03'],
  title: L('社内と AWS で互いの名前を引けるようにする', 'Look up each other\'s names between the office and AWS'),
  brief: L(
    '社内ネットワークと AWS は専用線でつながり、IP アドレスでの通信はできています。次は、社内から AWS のサーバーを、AWS から社内のサーバーを、名前で呼べるようにします。AWS のアカウントは部門ごとに分かれ、今後も増えます。共有 VPC は 2 つの AZ を使い、DNS は 1 つのチームが管理します。',
    'The office network and AWS are joined by a dedicated line, and traffic by IP address already works. Next, the office needs to reach AWS servers by name, and AWS needs to reach office servers by name. Each department has its own AWS account, and more are coming. The shared VPC uses two AZs, and one team runs DNS.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS 規範ガイダンス', 'AWS Prescriptive Guidance'),
    title: L(
      'マルチアカウント AWS 環境でハイブリッドネットワークの DNS 解決を設定する',
      'Set up DNS resolution for hybrid networks in a multi-account AWS environment',
    ),
    url: L(
      'https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/patterns/set-up-dns-resolution-for-hybrid-networks-in-a-multi-account-aws-environment.html',
      'https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/set-up-dns-resolution-for-hybrid-networks-in-a-multi-account-aws-environment.html',
    ),
    note: L(
      '共有 VPC にエンドポイントを集め、転送ルールとプライベートホストゾーンをほかのアカウントへ配る構成をもとにしました。会社の設定と出来事は当サイトの創作です。',
      'Based on the pattern that keeps the endpoints in a shared VPC and distributes forwarding rules and private hosted zones to other accounts. The company and the events are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [1, 1], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [1, 1], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'office', layer: 0, lane: 1, glyph: 'onprem', label: L('社内の DNS とサーバー', 'Office DNS and servers'), short: L('社内', 'Office') },
    { id: 'in-a', layer: 1, lane: 0, slot: 'inbound', unit: 'a', zone: 'az-a' },
    { id: 'out-node', layer: 1, lane: 1, slot: 'outbound', unit: 'o' },
    { id: 'in-b', layer: 1, lane: 2, slot: 'inbound', unit: 'b', zone: 'az-b' },
    { id: 'resolver', layer: 2, lane: 1, glyph: 'dns', label: L('Route 53 VPC Resolver（VPC の DNS）', 'Route 53 VPC Resolver (DNS of the VPC)'), short: L('VPC\nResolver', 'VPC\nResolver') },
    { id: 'app', layer: 3, lane: 0, glyph: 'compute', label: L('共有 VPC のサーバー', 'Servers in the shared VPC'), short: L('共有 VPC の\nサーバー', 'Shared VPC\nservers') },
    { id: 'share-node', layer: 3, lane: 1, slot: 'share', unit: 's' },
    { id: 'zone', layer: 3, lane: 2, glyph: 'config', label: L('プライベートホストゾーン（AWS 側の名前）', 'Private hosted zone (names on the AWS side)'), short: L('AWS 側の\n名前', 'AWS\nnames') },
    { id: 'other', layer: 4, lane: 1, glyph: 'account', label: L('加わったアカウントの VPC', 'VPC of an added account'), short: L('別アカウント\nの VPC', 'Another\naccount') },
  ],
  slots: [
    {
      id: 'inbound',
      label: L('社内から AWS への入口', 'Way in from the office'),
      ask: L('社内の DNS サーバーは、AWS 側の名前の問い合わせをどこへ転送しますか？', 'Where do the office DNS servers forward queries for AWS names?'),
      options: [
        {
          id: 'vpc-address',
          name: L('VPC の DNS アドレス（CIDR の先頭 ＋ 2）', 'The DNS address of the VPC (base of the CIDR plus two)'),
          short: L('VPC の\nDNS アドレス', 'VPC DNS\naddress'),
          desc: L('VPC には最初から DNS サーバーのアドレスがあります。社内の DNS サーバーの転送先に、そのアドレスを登録します。', 'Every VPC comes with a DNS server address. The office DNS servers are set to forward to it.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 0 },
          units: { a: 'bypass' },
        },
        {
          id: 'both-ips',
          name: L('インバウンドエンドポイント（2 つの IP アドレスを登録）', 'Inbound endpoint (both IP addresses registered)'),
          short: L('インバウンド\nIP × 2', 'Inbound\n2 IPs'),
          desc: L('2 つの AZ に 1 つずつ、問い合わせを受ける IP アドレスを作ります。社内の DNS サーバーには、両方を転送先として登録します。', 'One IP address that takes queries is created in each of two AZs. The office DNS servers are set to forward to both.'),
          glyph: 'gateway',
          attrs: { multiAz: true, managed: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'one-ip',
          name: L('インバウンドエンドポイント（1 つの IP アドレスを登録）', 'Inbound endpoint (one IP address registered)'),
          short: L('インバウンド\nIP × 1', 'Inbound\n1 IP'),
          desc: L('2 つの AZ に 1 つずつ、問い合わせを受ける IP アドレスを作ります。社内の DNS サーバーには、AZ-a の IP アドレスを転送先として登録します。', 'One IP address that takes queries is created in each of two AZs. The office DNS servers are set to forward to the one in AZ-a.'),
          glyph: 'gateway',
          attrs: { multiAz: false, managed: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'idle' },
        },
      ],
    },
    {
      id: 'outbound',
      label: L('AWS から社内への問い合わせ', 'Queries from AWS to the office'),
      ask: L('AWS のサーバーは、社内の名前をどうやって引きますか？', 'How do servers on AWS look up office names?'),
      options: [
        {
          id: 'rules',
          name: L('アウトバウンドエンドポイントと転送ルール', 'Outbound endpoint with forwarding rules'),
          short: L('転送\nルール', 'Forward\nrules'),
          desc: L('社内のドメイン名を転送ルールに登録します。一致する問い合わせは、2 つの AZ に作ったアウトバウンドエンドポイントから社内の DNS サーバーへ送られます。', 'The office domain name goes into a forwarding rule. Matching queries are sent to the office DNS servers through an outbound endpoint set up in two AZs.'),
          glyph: 'config',
          attrs: { multiAz: true, managed: true, cost: 2, ops: 1 },
          units: { o: 'active' },
          serve: { local: [] },
        },
        {
          id: 'dhcp',
          name: L('DHCP オプションセットで社内の DNS サーバーを指定', 'Office DNS servers set in the DHCP option sets'),
          short: L('DHCP で\n社内 DNS へ', 'DHCP to\noffice DNS'),
          desc: L('すべての VPC の DHCP オプションセットに、社内の DNS サーバーを登録します。サーバーは名前の問い合わせを社内の DNS サーバーへ送ります。', 'The office DNS servers are entered in the DHCP option set of every VPC. Servers send their name queries to them.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { o: 'active' },
        },
        {
          id: 'copy',
          name: L('社内の名前を、プライベートホストゾーンに登録する', 'Office names entered in a private hosted zone'),
          short: L('社内の\n名前を登録', 'Names\nentered'),
          desc: L('社内のドメイン名のプライベートホストゾーンを作り、社内のサーバーの名前と IP アドレスを担当者が登録します。', 'A private hosted zone is created for the office domain, and the team enters the names and IP addresses of the office servers.'),
          glyph: 'report',
          attrs: { managed: true, cost: 0, ops: 3 },
          units: { o: 'active' },
          serve: { local: [] },
        },
      ],
    },
    {
      id: 'share',
      label: L('ほかのアカウントへの広げ方', 'Reaching the other accounts'),
      ask: L('ほかのアカウントの VPC でも、同じ名前を引けるようにするには？', 'How do VPCs in other accounts get the same name resolution?'),
      options: [
        {
          id: 'per-account',
          name: L('アカウントごとに、同じ DNS の設定一式を作る', 'The same DNS setup built in every account'),
          short: L('アカウント\nごとに作成', 'Built per\naccount'),
          desc: L('各アカウントの VPC に、エンドポイントやルール、プライベートホストゾーンを 1 組ずつ作ります。', 'Each account\'s VPC gets its own endpoints, rules and private hosted zones.'),
          glyph: 'config',
          attrs: { cost: 5, ops: 3 },
          units: { s: 'active' },
        },
        {
          id: 'associate',
          name: L('共有 VPC の DNS の設定を、各アカウントの VPC にも関連付ける', 'The shared VPC\'s DNS setup associated with every account\'s VPC'),
          short: L('設定を\n関連付け', 'Associate\nsetup'),
          desc: L('Route 53 Profiles に設定をまとめ、AWS Resource Access Manager（AWS RAM）で共有します。各アカウントの VPC をそのプロファイルに関連付けます。', 'The setup is grouped in a Route 53 Profile and shared with AWS Resource Access Manager (AWS RAM). Each account\'s VPC is associated with that Profile.'),
          glyph: 'link',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'network-only',
          name: L('各アカウントの VPC を、Transit Gateway で共有 VPC につなぐ', 'Every account\'s VPC joined to the shared VPC by a Transit Gateway'),
          short: L('Transit\nGateway', 'Transit\nGateway'),
          desc: L('ネットワークをつなぎ、共有 VPC と通信できるようにします。DNS の設定は共有 VPC だけに置きます。', 'The networks are joined so that the VPCs can talk to the shared VPC. The DNS setup stays in the shared VPC only.'),
          glyph: 'hub',
          attrs: { cost: 2, ops: 1 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'inq', kind: 'request', label: L('社内から AWS の名前を問い合わせ', 'Office asks for AWS names'), path: ['office', 'inbound', 'resolver', 'zone'] },
    { id: 'outq', kind: 'request', label: L('AWS から社内の名前を問い合わせ', 'AWS asks for office names'), path: ['app', 'resolver', 'outbound', 'office'] },
    { id: 'others', kind: 'request', label: L('別アカウントから社内の名前を問い合わせ', 'Another account asks for office names'), path: ['other', 'share', 'resolver', 'outbound', 'office'], base: 0 },
    { id: 'local', kind: 'request', label: L('AWS から AWS の名前を問い合わせ', 'AWS asks for AWS names'), path: ['app', ['resolver', 'outbound'], 'zone'], base: 0 },
  ],
  baseline: {
    rules: [HD_NO_ENTRY, HD_SHARE_UNUSED],
  },
  requirements: [
    {
      id: 'both-ways',
      pillar: 'operations',
      text: L('社内からも AWS からも相手の名前を引け、社内のサーバーの IP アドレスが変わっても正しく答える', 'Both sides can look up the other\'s names, and answers stay right when office servers change IP address'),
      checks: [
        { event: 'moves', flow: 'inq', min: 0.99 },
        { event: 'moves', flow: 'outq', min: 0.99 },
      ],
      pass: L('どちらの向きでも名前を引け、移転した社内サーバーも新しいアドレスで見つかりました。', 'Names could be looked up in both directions, and the moved office servers were found at their new addresses.'),
      fail: L('相手の名前を引けないか、古い IP アドレスが返る問い合わせがありました。', 'Some queries got no answer, or got an old IP address.'),
    },
    {
      id: 'accounts',
      pillar: 'operations',
      text: L('アカウントが増えても、エンドポイントや DNS の記録を作り足さずに同じ名前を引ける', 'Added accounts get the same names without building more endpoints or DNS records'),
      check: { event: 'moves', slot: 'share' },
      pass: L('加わったアカウントのために、エンドポイントや DNS の記録を作り足す必要はありませんでした。', 'The added accounts needed no endpoints or DNS records of their own.'),
      fail: L('加わったアカウントのために、DNS の設定を作り足す必要がありました。', 'The added accounts needed DNS setup of their own.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、社内から AWS の名前を引ける', 'The office can still look up AWS names when one AZ goes down'),
      check: { event: 'az-down', flow: 'inq', min: 0.99 },
      pass: L('AZ-a が停止しても、AZ-b の入口が問い合わせを受けました。', 'With AZ-a down, the way in through AZ-b took the queries.'),
      fail: L('AZ-a の停止中、社内から AWS の名前を引けませんでした。', 'The office could not look up AWS names during the AZ-a outage.'),
    },
    {
      id: 'independent',
      pillar: 'reliability',
      text: L('社内との回線が切れても、AWS の中では AWS の名前を引ける', 'AWS names still resolve inside AWS when the line to the office is cut'),
      check: { event: 'line-cut', flow: 'local', min: 0.99 },
      pass: L('回線が切れている間も、AWS の中の名前解決は続きました。', 'Name resolution inside AWS carried on while the line was down.'),
      fail: L('回線が切れると、AWS の中の名前まで引けなくなりました。', 'When the line was cut, even AWS names stopped resolving inside AWS.'),
    },
  ],
  events: [
    {
      id: 'moves',
      icon: 'grow',
      title: L('アカウントが増え、社内のサーバーも移転する', 'Accounts are added and office servers move'),
      desc: L('新しい部門のアカウントが 5 つ加わりました。同じ週に、社内のサーバーの半分が別の建物へ移り、IP アドレスが変わりました。社内の DNS は更新済みです。', 'Five department accounts were added. In the same week half of the office servers moved to another building and got new IP addresses. The office DNS is up to date.'),
      load: { others: 1 },
      rules: [
        {
          ...HD_NO_ENTRY,
          verdict: 'bad',
          why: L(
            'VPC の DNS アドレスは、VPC の中からの問い合わせにだけ答えます。専用線や VPN でつながっていても、社内からの問い合わせには答えません。外から届く入口として、インバウンドエンドポイントを作ります。',
            'The DNS address of a VPC only answers queries from inside the VPC. It does not answer the office, even over a dedicated line or VPN. An inbound endpoint provides the way in from outside.',
          ),
        },
        {
          slot: 'inbound',
          verdict: 'good',
          why: L(
            'インバウンドエンドポイントは、VPC のサブネットの中に問い合わせ用の IP アドレスを作ります。社内の DNS サーバーが AWS 側のドメイン名の問い合わせをそこへ転送し、VPC Resolver が答えました。',
            'An inbound endpoint creates IP addresses for queries inside the subnets of the VPC. The office DNS servers forwarded queries for the AWS domain there, and VPC Resolver answered.',
          ),
        },
        {
          slot: 'outbound',
          when: HD_COPY,
          verdict: 'bad',
          pass: { outq: 0.5, others: 0.5 },
          stop: 'stale',
          badge: L('古いアドレス', 'Old addresses'),
          why: L(
            'プライベートホストゾーンに登録した社内の名前は、社内の DNS とは別の写しです。自動では更新されないため、移転したサーバーについて古い IP アドレスを返しました。',
            'Office names entered in a private hosted zone are a copy, separate from the office DNS. Nothing updates it automatically, so it returned the old IP addresses of the servers that moved.',
          ),
        },
        {
          slot: 'outbound',
          when: HD_DHCP,
          verdict: 'warn',
          why: L(
            '社内の DNS サーバーが直接答えるので、新しいアドレスを引けました。ただし、AWS の中の名前も含めて、すべての問い合わせを社内の DNS サーバーが受けることになります。',
            'The office DNS servers answered directly, so the new addresses were found. They now take every query, though, including those for names inside AWS.',
          ),
        },
        {
          slot: 'outbound',
          verdict: 'good',
          why: L(
            '転送ルールに一致した問い合わせだけが、アウトバウンドエンドポイントから社内の DNS サーバーへ送られます。答えるのは元の DNS サーバーなので、アドレスが変わっても写しを直す必要がありません。',
            'Only queries that match the forwarding rule go through the outbound endpoint to the office DNS servers. The original servers answer, so there is no copy to correct when an address changes.',
          ),
        },
        {
          slot: 'share',
          when: { all: [{ option: 'per-account' }, HD_DHCP] },
          verdict: 'bad',
          units: { s: 'bypass' },
          why: L(
            '社内の名前は DHCP オプションセットの設定だけで引けましたが、同じ DNS の設定一式をアカウントの数だけ作ることになりました。料金も、変更のときに直す場所も、アカウントの数だけ増えます。',
            'The DHCP option sets alone were enough to look up office names, yet the same DNS setup was still built once per account. Charges, and the places to edit for each change, grow with the number of accounts.',
          ),
        },
        {
          ...HD_SHARE_UNUSED,
          verdict: 'warn',
          why: L(
            'DHCP オプションセットで社内の DNS サーバーを直接使うため、社内の名前を引くときに、この設定は使われませんでした。',
            'The DHCP option sets send queries straight to the office DNS servers, so this setup was not used to look up office names.',
          ),
        },
        {
          slot: 'share',
          when: { option: 'network-only' },
          verdict: 'bad',
          pass: { others: 0 },
          why: L(
            '転送ルールやプライベートホストゾーンは、関連付けた VPC からの問い合わせにだけ使われます。Transit Gateway で通信できるようにしても、DNS の設定は引き継がれません。',
            'Forwarding rules and private hosted zones apply only to queries from the VPCs they are associated with. A Transit Gateway carries traffic between VPCs, but it does not pass on their DNS setup.',
          ),
        },
        {
          slot: 'share',
          when: { option: 'per-account' },
          verdict: 'bad',
          impact: { pass: { others: 0 }, badge: L('5 組を作成中', 'Building 5 sets') },
          why: L(
            '同じ設定を 5 組作り終えるまで、新しいアカウントは社内の名前を引けませんでした。エンドポイントの料金も、変更のときに直す場所も、アカウントの数だけ増えます。',
            'The new accounts could not look up office names until five more copies of the setup were built. Endpoint charges, and the places to edit for each change, grow with the number of accounts.',
          ),
        },
        {
          slot: 'share',
          verdict: 'good',
          why: L(
            '転送ルールやプライベートホストゾーンは、ほかのアカウントの VPC にも関連付けられます。Route 53 Profiles でまとめて共有すれば、加わった VPC を関連付けるだけで同じ名前を引け、エンドポイントは共有 VPC のものを使えます。',
            'Forwarding rules and private hosted zones can be associated with VPCs in other accounts. Grouped and shared in a Route 53 Profile, they work in an added VPC as soon as it is associated, and the endpoints stay in the shared VPC.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('共有 VPC の AZ-a にあるリソースがすべて使えなくなりました。', 'Every resource of the shared VPC in AZ-a became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        {
          ...HD_NO_ENTRY,
          verdict: 'bad',
          why: L(
            'AZ の障害とは関係なく、社内からの問い合わせには答えが返らないままです。',
            'With or without an AZ outage, queries from the office still get no answer.',
          ),
        },
        {
          slot: 'inbound',
          when: { option: 'one-ip' },
          verdict: 'bad',
          pass: { inq: 0 },
          why: L(
            'AZ-b にも入口の IP アドレスがありましたが、社内の DNS サーバーは AZ-a のものしか知りません。AZ-a が止まると転送先がなくなりました。2 つ以上の AZ の IP アドレスを、どれも転送先に登録しておきます。',
            'AZ-b had an IP address for queries too, but the office DNS servers only knew the one in AZ-a. When AZ-a went down they had nowhere to forward to. Register the IP addresses of at least two AZs.',
          ),
        },
        {
          slot: 'inbound',
          verdict: 'good',
          impact: { pass: { inq: 0.5 }, badge: { b: L('切り替え中', 'Switching') } },
          why: L(
            '社内の DNS サーバーは、2 つの AZ にある IP アドレスを両方とも転送先に登録していました。AZ-a の IP アドレスが応答しなくなると、AZ-b の IP アドレスへ問い合わせました。',
            'The office DNS servers had the IP addresses of both AZs registered. When the one in AZ-a stopped answering, they asked the one in AZ-b.',
          ),
        },
        HD_SHARE_UNUSED,
      ],
    },
    {
      id: 'line-cut',
      icon: 'outage',
      title: L('社内との回線が切れる', 'The line to the office is cut'),
      desc: L('工事の事故で、社内と AWS をつなぐ専用線が切れました。AWS の中だけで完結する業務は続けます。', 'A construction accident cut the dedicated line between the office and AWS. Work that stays inside AWS has to go on.'),
      load: { inq: 0, outq: 0, local: 1 },
      down: ['office'],
      rules: [
        {
          slot: 'outbound',
          when: HD_DHCP,
          verdict: 'bad',
          pass: { local: 0 },
          badge: L('応答なし', 'No answer'),
          why: L(
            'すべての問い合わせを社内の DNS サーバーへ送っていたため、回線が切れると、AWS の中の名前まで引けなくなりました。AWS の中の名前解決が、社内の DNS サーバーと回線に頼る構成です。',
            'Every query went to the office DNS servers, so when the line was cut even names inside AWS could not be looked up. Name resolution inside AWS depended on the office DNS servers and the line.',
          ),
        },
        {
          slot: 'outbound',
          when: HD_COPY,
          verdict: 'good',
          why: L(
            'VPC のサーバーは VPC Resolver に問い合わせるため、回線が切れても AWS の中の名前は引けました。',
            'Servers in the VPC ask VPC Resolver, so names inside AWS still resolved with the line down.',
          ),
        },
        {
          slot: 'outbound',
          verdict: 'good',
          why: L(
            '社内へ転送されるのは、転送ルールに一致する問い合わせだけです。AWS の中の名前は VPC Resolver がプライベートホストゾーンから答えるため、回線の切断に影響されませんでした。',
            'Only queries that match the forwarding rule go to the office. VPC Resolver answers for names inside AWS from the private hosted zone, so the cut did not affect them.',
          ),
        },
        HD_SHARE_UNUSED,
      ],
    },
  ],
  solution: { inbound: 'both-ips', outbound: 'rules', share: 'associate' },
  traps: [
    { pick: { inbound: 'vpc-address' }, fails: 'both-ways' },
    { pick: { inbound: 'one-ip' }, fails: 'az' },
    { pick: { outbound: 'dhcp' }, fails: 'independent' },
    { pick: { outbound: 'copy' }, fails: 'both-ways' },
    { pick: { share: 'network-only' }, fails: 'accounts' },
    { pick: { share: 'per-account' }, fails: 'accounts' },
  ],
  learnMore: [
    {
      title: L('ネットワークの DNS リゾルバーが DNS クエリを Resolver エンドポイントに転送する方法', 'How DNS resolvers on your network forward DNS queries to Resolver endpoints'),
      url: L('https://docs.aws.amazon.com/ja_jp/Route53/latest/DeveloperGuide/resolver-overview-forward-network-to-vpc.html', 'https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver-overview-forward-network-to-vpc.html'),
    },
    {
      title: L('Resolver エンドポイントの高可用性', 'High availability for Resolver endpoints'),
      url: L('https://docs.aws.amazon.com/ja_jp/Route53/latest/DeveloperGuide/best-practices-resolver-endpoint-high-availability.html', 'https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-resolver-endpoint-high-availability.html'),
    },
    {
      title: L('DNS（マルチ VPC ネットワークのホワイトペーパー）', 'DNS (multi-VPC network whitepaper)'),
      url: L('https://docs.aws.amazon.com/ja_jp/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/dns.html', 'https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/dns.html'),
    },
  ],
};
