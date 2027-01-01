/** Outbound paths of private subnets: internet and Amazon S3. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const VE_NAT_PATH = { slot: 'bucket', option: 'same-exit' };
const VE_PUBLIC = { slot: 'exit', option: 'public-ip' };
const VE_ONE_NAT = { slot: 'exit', option: 'nat-one' };
/** An endpoint policy has nothing to attach to without a VPC endpoint: traffic simply passes. */
const VE_POLICY_UNUSED = { slot: 'guard', when: { all: [{ option: 'endpoint-policy' }, VE_NAT_PATH] }, units: { g: 'bypass' } };

export const scenario = {
  id: 'vpc-egress',
  genre: 'network',
  level: 'associate',
  exams: ['saa-c03', 'soa-c03', 'scs-c03'],
  title: L('プライベートサブネットから外へ出る道', 'Ways out of a private subnet'),
  brief: L(
    '2 つの AZ のプライベートサブネットで、画像処理サーバーが動いています。サーバーはインターネットから更新プログラムを取得し、大量のログと画像を同じリージョンの Amazon S3 に保存します。外から接続されず、AZ 障害に耐え、データが増えても費用が膨らまない経路を選んでください。',
    'Image processing servers run in private subnets in two AZs. They download updates from the internet and store large volumes of logs and images in Amazon S3 in the same Region. Choose paths that nobody outside can connect through, that survive an AZ outage, and whose cost does not balloon as data grows.',
  ),
  source: {
    kind: 'pattern',
    site: L('Amazon VPC ユーザーガイド', 'Amazon VPC User Guide'),
    title: L('例: プライベートサブネットにサーバーがある VPC および NAT', 'Example: VPC with servers in private subnets and NAT'),
    url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/userguide/vpc-example-private-subnets-nat.html', 'https://docs.aws.amazon.com/vpc/latest/userguide/vpc-example-private-subnets-nat.html'),
    note: L(
      '2 つの AZ のプライベートサブネット、AZ ごとの NAT ゲートウェイ、S3 のゲートウェイエンドポイントという構成をもとにしました。リージョン NAT ゲートウェイとエンドポイントポリシーは、別のドキュメントをもとに加えています。出来事と数値は当サイトの創作です。',
      'We took the layout of private subnets in two AZs, a NAT gateway per AZ and a gateway endpoint for S3. Regional NAT gateways and endpoint policies come from other documentation pages. The events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [0, 1], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [0, 1], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'app-a', layer: 0, lane: 0, glyph: 'compute', label: L('画像処理サーバー', 'Image servers'), short: L('サーバー', 'Servers'), zone: 'az-a' },
    { id: 'app-b', layer: 0, lane: 2, glyph: 'compute', label: L('画像処理サーバー', 'Image servers'), short: L('サーバー', 'Servers'), zone: 'az-b' },
    { id: 'exit-a', layer: 1, lane: 0, slot: 'exit', unit: 'a', zone: 'az-a' },
    { id: 'exit-b', layer: 1, lane: 2, slot: 'exit', unit: 'b', zone: 'az-b' },
    { id: 'path', layer: 1, lane: 1, slot: 'bucket', unit: 'p' },
    { id: 'guard-node', layer: 2, lane: 1, slot: 'guard', unit: 'g' },
    { id: 'internet', layer: 3, lane: 0, glyph: 'internet', label: L('インターネット', 'Internet'), short: L('インター\nネット', 'Internet') },
    { id: 'own', layer: 3, lane: 1, glyph: 'storage', label: L('自社の S3 バケット', 'Your S3 buckets'), short: L('自社の\nバケット', 'Your\nbuckets') },
    { id: 'foreign', layer: 3, lane: 2, glyph: 'storage', label: L('社外の S3 バケット', 'Outside S3 bucket'), short: L('社外の\nバケット', 'Outside\nbucket') },
  ],
  slots: [
    {
      id: 'exit',
      label: L('インターネットへの出口', 'Exit to the internet'),
      ask: L('サーバーは、どこを通ってインターネットへ出ますか？', 'How do the servers get out to the internet?'),
      options: [
        {
          id: 'public-ip',
          name: L('サーバーにパブリック IP を付け、インターネットゲートウェイへ', 'Public IPs on the servers, through an internet gateway'),
          short: L('パブリック\nIP', 'Public\nIPs'),
          desc: L('サブネットのルートをインターネットゲートウェイに向け、各サーバーにパブリック IPv4 アドレスを割り当てます。受信はセキュリティグループで制限します。', 'The subnets route to an internet gateway and every server gets a public IPv4 address. Security groups restrict inbound traffic.'),
          glyph: 'internet',
          attrs: { internetReachable: true, outbound: true, cost: 0, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'nat-one',
          name: L('NAT ゲートウェイ 1 つを 2 つの AZ で共有', 'One NAT gateway shared by two AZs'),
          short: L('NAT\n（共有）', 'NAT\n(shared)'),
          desc: L('AZ-a のパブリックサブネットに NAT ゲートウェイを 1 つ置き、両方の AZ のサブネットからルートを向けます。', 'One NAT gateway in a public subnet in AZ-a, with routes from the subnets of both AZs.'),
          glyph: 'gateway',
          attrs: { outbound: true, managed: true, cost: 1, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'nat-each',
          name: L('AZ ごとに NAT ゲートウェイ（ゾーン）', 'A zonal NAT gateway in each AZ'),
          short: L('NAT\n（AZ ごと）', 'NAT\n(per AZ)'),
          desc: L('AZ ごとにパブリックサブネットと NAT ゲートウェイを置き、各サブネットから同じ AZ の NAT ゲートウェイへルートを向けます。', 'Each AZ has a public subnet with a NAT gateway, and each private subnet routes to the one in its own AZ.'),
          glyph: 'gateway',
          attrs: { multiAz: true, outbound: true, managed: true, cost: 2, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'nat-regional',
          name: L('リージョン NAT ゲートウェイ', 'A regional NAT gateway'),
          short: L('リージョン\nNAT', 'Regional\nNAT'),
          desc: L('VPC に 1 つ作り、すべてのサブネットから同じ ID へルートを向けます。ワークロードがある AZ へ自動で広がります。', 'One per VPC; every subnet routes to the same ID. It expands automatically to the AZs that have workloads.'),
          glyph: 'gateway',
          attrs: { multiAz: true, outbound: true, managed: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'bucket',
      label: L('S3 への経路', 'Path to S3'),
      ask: L('ログと画像は、どこを通って S3 へ送りますか？', 'Which path do logs and images take to S3?'),
      options: [
        {
          id: 'same-exit',
          name: L('インターネットへの出口をそのまま使う', 'Use the same exit as internet traffic'),
          short: L('出口を\n共用', 'Same\nexit'),
          desc: L('S3 専用の経路は作らず、更新プログラムの取得と同じ出口から S3 の公開エンドポイントへ送ります。', 'No path just for S3. Data goes to the public S3 endpoint through the same exit as the updates.'),
          glyph: 'none',
          attrs: { cost: 3, ops: 0 },
          units: { p: 'bypass' },
        },
        {
          id: 'interface',
          name: L('S3 のインターフェイスエンドポイント', 'Interface endpoint for S3'),
          short: L('インターフェイス\nエンドポイント', 'Interface\nendpoint'),
          desc: L('2 つの AZ のサブネットに、プライベート IP アドレスを持つエンドポイントを作ります。オンプレミスからも使えます。', 'Endpoints with private IP addresses in subnets of two AZs. On-premises clients can use them too.'),
          glyph: 'link',
          attrs: { multiAz: true, managed: true, cost: 2, ops: 1 },
          units: { p: 'active' },
        },
        {
          id: 'gateway',
          name: L('S3 のゲートウェイエンドポイント', 'Gateway endpoint for S3'),
          short: L('ゲートウェイ\nエンドポイント', 'Gateway\nendpoint'),
          desc: L('サブネットのルートテーブルに、S3 のプレフィックスリスト宛てのルートを追加します。同じ VPC の中から使います。', 'Adds a route for the S3 prefix list to the subnets\' route tables. For use from within the VPC.'),
          glyph: 'gateway',
          attrs: { multiAz: true, managed: true, cost: 0, ops: 0 },
          units: { p: 'active' },
        },
      ],
    },
    {
      id: 'guard',
      label: L('書き込み先の制限', 'Limit on destinations'),
      ask: L('S3 への書き込みを、どこで制限しますか？', 'Where do you restrict writes to S3?'),
      options: [
        {
          id: 'default',
          name: L('追加の制限はしない（既定のまま）', 'No extra restriction (defaults)'),
          short: L('既定の\nまま', 'Defaults'),
          desc: L('バケットもエンドポイントも、作成したときのポリシーのまま使います。', 'Buckets and endpoints keep the policies they were created with.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'bypass' },
        },
        {
          id: 'bucket-policy',
          name: L('自社バケットのバケットポリシーで、アクセス元を限定する', 'Limit sources in the bucket policy of your own buckets'),
          short: L('バケット\nポリシー', 'Bucket\npolicy'),
          desc: L('自社のバケットに、この VPC のサーバーが使う経路以外からのアクセスを拒否するポリシーを付けます。', 'Your buckets get a policy that denies access except over the path used by the servers in this VPC.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'endpoint-policy',
          name: L('VPC エンドポイントのポリシーで、書き込み先を限定する', 'Limit destinations in the VPC endpoint policy'),
          short: L('エンドポイント\nポリシー', 'Endpoint\npolicy'),
          desc: L('VPC エンドポイントのポリシーで、自社のバケットへのアクセスだけを許可します。', 'The VPC endpoint policy allows access only to your own buckets.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'patch', kind: 'request', label: L('更新プログラムの取得', 'Update downloads'), path: [['app-a', 'app-b'], 'exit', 'internet'] },
    { id: 'logs', kind: 'request', label: L('ログと画像の保存', 'Logs and images to S3'), path: [['app-a', 'app-b'], 'bucket', 'guard', 'own'] },
    { id: 'probe', kind: 'hostile', label: L('外部からの接続', 'Connections from outside'), path: ['internet', 'exit', ['app-a', 'app-b']], base: 0 },
    { id: 'leak', kind: 'hostile', label: L('社外バケットへの書き出し', 'Writes to an outside bucket'), path: ['app-b', 'bucket', 'guard', 'foreign'], base: 0 },
  ],
  baseline: {
    rules: [VE_POLICY_UNUSED],
  },
  requirements: [
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、残った AZ から更新の取得と S3 への保存を続ける', 'Keep downloading updates and storing to S3 from the other AZ when one AZ goes down'),
      checks: [
        { event: 'az-down', flow: 'patch', min: 0.99 },
        { event: 'az-down', flow: 'logs', min: 0.99 },
      ],
      pass: L('AZ-a が停止しても、AZ-b のサーバーは外への通信を続けました。', 'With AZ-a down, the servers in AZ-b kept their outbound paths.'),
      fail: L('AZ-b のサーバーは動いているのに、外へ出る道が AZ-a と一緒に失われました。', 'The servers in AZ-b were running, but their way out was lost together with AZ-a.'),
    },
    {
      id: 'inbound',
      pillar: 'security',
      text: L('インターネットからサーバーへ、接続を始められないようにする', 'Nobody on the internet can start a connection to the servers'),
      check: { event: 'attack', flow: 'probe', min: 1 },
      pass: L('外から始まる接続は、サーバーまで届きませんでした。', 'Connections started from outside never reached the servers.'),
      fail: L('外から始まった接続が、サーバーまで届きました。', 'Connections started from outside reached the servers.'),
    },
    {
      id: 'leak',
      pillar: 'security',
      text: L('S3 への経路を使って、社外のバケットへデータを書き出せないようにする', 'The path to S3 cannot be used to write data to outside buckets'),
      check: { event: 'attack', flow: 'leak', min: 1 },
      pass: L('自社のバケット以外への書き込みは、エンドポイントで拒否されました。', 'The endpoint denied writes to any bucket but your own.'),
      fail: L('社外のバケットへデータが書き出されました。通信の出口側で、書き込み先を限定する必要があります。', 'Data was written to an outside bucket. Destinations have to be limited on the way out.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('S3 への転送量が増えても、NAT ゲートウェイやエンドポイントの処理料金を増やさない', 'More data to S3 does not raise NAT gateway or endpoint processing charges'),
      check: { event: 'volume', slot: 'bucket' },
      pass: L('S3 への通信は、NAT ゲートウェイも、処理量に応じて課金されるエンドポイントも通りませんでした。', 'S3 traffic went through neither a NAT gateway nor an endpoint that charges for data processed.'),
      fail: L('S3 へ送る量に比例して、途中で処理するサービスの料金が増えました。', 'Charges for the service in the middle grew with every byte sent to S3.'),
    },
  ],
  events: [
    {
      id: 'volume',
      icon: 'surge',
      title: L('S3 へ送るデータが 6 倍に', 'Data sent to S3 grows six-fold'),
      desc: L('高解像度の画像を扱い始め、S3 に保存するデータが 6 倍に増えました。', 'High-resolution images arrived, and the data stored in S3 grew six-fold.'),
      load: { logs: 6 },
      rules: [
        VE_POLICY_UNUSED,
        {
          slot: 'bucket',
          when: { all: [VE_NAT_PATH, VE_PUBLIC] },
          verdict: 'warn',
          why: L(
            'サーバーがインターネットゲートウェイへ直接出ているため、NAT ゲートウェイの処理料金はかかりませんでした。ただし、その前提は全サーバーにパブリック IP アドレスを付けていることです。',
            'The servers go straight to the internet gateway, so there is no NAT gateway processing charge. That only holds because every server has a public IP address.',
          ),
        },
        {
          slot: 'bucket',
          when: VE_NAT_PATH,
          verdict: 'bad',
          why: L(
            'NAT ゲートウェイには、時間あたりの料金に加えて、処理したデータ量に応じた料金がかかります。S3 へ送るデータもすべて NAT ゲートウェイを通るため、量が増えた分だけ料金が増えました。',
            'A NAT gateway charges per hour and also for the data it processes. All data to S3 passes through it, so the charge grew with the volume.',
          ),
        },
        {
          slot: 'bucket',
          when: { option: 'interface' },
          verdict: 'bad',
          why: L(
            'S3 のインターフェイスエンドポイントは、AZ ごとの時間料金と、処理したデータ量に応じた料金がかかります。オンプレミスなど VPC の外から S3 を使うときの選択肢で、同じリージョンの VPC の中からなら、追加料金のないゲートウェイエンドポイントで足ります。',
            'An interface endpoint for S3 charges per hour in each AZ and for the data it processes. It is the choice for reaching S3 from outside the VPC, such as from on premises. From a VPC in the same Region, a gateway endpoint does the job at no additional charge.',
          ),
        },
        {
          slot: 'bucket',
          verdict: 'good',
          why: L(
            'S3 宛ての通信は、ルートテーブルのプレフィックスリストのルートに従ってゲートウェイエンドポイントへ向かいます。このルートはインターネット向けの既定のルートより具体的なので優先され、NAT ゲートウェイを通りません。ゲートウェイエンドポイントに追加料金はありません。',
            'Traffic to S3 follows the prefix list route in the route table to the gateway endpoint. That route is more specific than the default route to the internet, so it wins and the traffic bypasses the NAT gateway. A gateway endpoint has no additional charge.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('AZ-a のリソースがすべて使えなくなりました。AZ-b のサーバーは動いています。', 'Every resource in AZ-a became unavailable. The servers in AZ-b are still running.'),
      zoneDown: ['az-a'],
      rules: [
        VE_POLICY_UNUSED,
        {
          slot: 'exit',
          when: { option: 'nat-one' },
          verdict: 'bad',
          pass: { patch: 0 },
          why: L(
            'ゾーンの NAT ゲートウェイは、作成した AZ の中だけで冗長化されています。AZ-a が止まると、それを共有していた AZ-b のサーバーもインターネットへ出られなくなります。AZ をまたぐ通信なので、平常時もデータ転送料金が余分にかかります。',
            'A zonal NAT gateway is redundant only within the AZ where it was created. When AZ-a goes down, the servers in AZ-b that share it lose internet access too. Traffic that crosses AZs to reach it also adds data transfer charges on normal days.',
          ),
        },
        {
          slot: 'exit',
          when: { option: 'public-ip' },
          verdict: 'warn',
          why: L(
            'インターネットゲートウェイは冗長化された可用性の高いコンポーネントなので、AZ-b のサーバーは外へ出られました。ただし、サーバーをインターネットに直接つないでいます。',
            'An internet gateway is a redundant, highly available component, so the servers in AZ-b could still get out. The servers sit directly on the internet, though.',
          ),
        },
        {
          slot: 'exit',
          when: { option: 'nat-each' },
          verdict: 'good',
          why: L(
            'AZ-b のサーバーは同じ AZ の NAT ゲートウェイを使っていたため、影響を受けませんでした。AZ ごとに NAT ゲートウェイを置き、同じ AZ へルートを向けるのが、ゾーンの NAT ゲートウェイで可用性を高める基本です。',
            'The servers in AZ-b use the NAT gateway in their own AZ, so they were not affected. One NAT gateway per AZ, with routes that stay in the AZ, is the standard way to make zonal NAT gateways resilient.',
          ),
        },
        {
          slot: 'exit',
          verdict: 'good',
          why: L(
            'リージョン NAT ゲートウェイは、ワークロードがある AZ へ自動で広がります。すでに AZ-b にも広がっていたため、ルートを変えずに通信を続けました。新しい AZ へ広がるまでは、既存の AZ を経由して処理されます。',
            'A regional NAT gateway expands automatically to the AZs that have workloads. It already covered AZ-b, so traffic continued with no route change. Until it has expanded to a new AZ, that AZ\'s traffic is processed in an existing one.',
          ),
        },
        {
          slot: 'bucket',
          when: { all: [VE_NAT_PATH, VE_ONE_NAT] },
          blame: 'exit',
          verdict: 'bad',
          pass: { logs: 0 },
          why: L(
            'S3 への通信も同じ NAT ゲートウェイを通っていたため、AZ-b からのログと画像の保存も止まりました。',
            'S3 traffic used the same NAT gateway, so storing logs and images from AZ-b stopped as well.',
          ),
        },
        {
          slot: 'bucket',
          when: { all: [{ not: VE_NAT_PATH }, VE_ONE_NAT] },
          verdict: 'good',
          why: L(
            'S3 への通信は NAT ゲートウェイを通らないため、NAT ゲートウェイが失われても、AZ-b からの保存は続きました。',
            'S3 traffic does not use the NAT gateway, so storing from AZ-b continued even though the NAT gateway was lost.',
          ),
        },
      ],
    },
    {
      id: 'attack',
      icon: 'attack',
      title: L('外からの接続と、社外への持ち出し', 'A way in from outside, and data on its way out'),
      desc: L('設定ミスで、サーバーのセキュリティグループが広く受信を許可していました。さらに、AZ-b のサーバーで動いた不正なプログラムが、同じリージョンにある社外の S3 バケットへデータを書き出そうとしています。', 'By mistake, the servers\' security group allows wide inbound access. On top of that, a malicious program on a server in AZ-b tries to write data to someone else\'s S3 bucket in the same Region.'),
      load: { probe: 0.5, leak: 0.5 },
      rules: [
        {
          slot: 'exit',
          when: { option: 'public-ip' },
          verdict: 'bad',
          units: { a: 'exposed', b: 'exposed' },
          why: L(
            'インターネットゲートウェイは双方向です。パブリック IP アドレスを持つサーバーには外からも接続を始められるため、セキュリティグループの設定ミスがそのまま侵入口になりました。',
            'An internet gateway works in both directions. Anyone outside can start a connection to a server with a public IP address, so the security group mistake became a way in.',
          ),
        },
        {
          slot: 'exit',
          verdict: 'good',
          pass: { probe: 0 },
          stop: 'block',
          why: L(
            'NAT ゲートウェイは、サーバーから始まる通信だけを通します。外から接続を始めることはできないため、セキュリティグループに誤りがあってもサーバーには届きませんでした。',
            'A NAT gateway only carries connections that the servers start. Nothing outside can initiate one, so the servers stayed out of reach despite the security group mistake.',
          ),
        },
        {
          ...VE_POLICY_UNUSED,
          verdict: 'bad',
          why: L(
            'エンドポイントポリシーは VPC エンドポイントに付けるものです。S3 への通信がエンドポイントを通っていないため、ポリシーを付ける場所がなく、社外のバケットへの書き込みも通りました。',
            'An endpoint policy is attached to a VPC endpoint. S3 traffic does not go through one here, so there is nothing to attach the policy to, and the write to the outside bucket went through.',
          ),
        },
        {
          slot: 'guard',
          when: { all: [{ option: 'default' }, VE_NAT_PATH] },
          verdict: 'bad',
          why: L(
            'S3 への通信は宛先を選ばずに外へ出ていくため、社外のバケットへの書き込みも止まりませんでした。',
            'Traffic to S3 leaves without any check on the destination, so the write to the outside bucket was not stopped.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'default' },
          verdict: 'bad',
          why: L(
            'VPC エンドポイントの既定のポリシーは、フルアクセスを許可します。エンドポイントを作っただけでは、社外のバケットへの書き込みは止まりません。',
            'The default VPC endpoint policy allows full access. Creating the endpoint alone does not stop writes to outside buckets.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'bucket-policy' },
          verdict: 'bad',
          why: L(
            'バケットポリシーが守るのは、そのポリシーを付けた自社のバケットです。社外のバケットへの書き込みには働きません。持ち出しを防ぐには、通信の出口側で書き込み先を絞ります。',
            'A bucket policy protects the bucket it is attached to, which is your own. It has no say over writes to someone else\'s bucket. To stop data leaving, limit the destination on the way out.',
          ),
        },
        {
          slot: 'guard',
          verdict: 'good',
          pass: { leak: 0 },
          stop: 'block',
          why: L(
            'エンドポイントポリシーで自社のバケットだけを許可していたため、社外のバケットへの書き込みは拒否されました。効くのはこのエンドポイントを通る通信だけなので、インターネット向けの通信には別の対策が必要です。AWS のサービスが使うバケットにもアクセスするなら、それも許可に加えます。',
            'The endpoint policy allows only your own buckets, so the write to the outside bucket was denied. It covers only traffic that goes through this endpoint; traffic to the internet needs its own controls. If the servers also need buckets used by AWS services, allow those too.',
          ),
        },
      ],
    },
  ],
  solution: { exit: 'nat-each', bucket: 'gateway', guard: 'endpoint-policy' },
  traps: [
    { pick: { exit: 'nat-one' }, fails: 'az' },
    { pick: { exit: 'public-ip' }, fails: 'inbound' },
    { pick: { bucket: 'same-exit' }, fails: 'cost' },
    { pick: { bucket: 'interface' }, fails: 'cost' },
    { pick: { guard: 'default' }, fails: 'leak' },
    { pick: { guard: 'bucket-policy' }, fails: 'leak' },
  ],
  learnMore: [
    {
      title: L('NAT ゲートウェイの基本', 'NAT gateway basics'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/userguide/nat-gateway-basics.html', 'https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html'),
    },
    {
      title: L('自動マルチ AZ 拡張用のリージョン NAT ゲートウェイ', 'Regional NAT gateways for automatic multi-AZ expansion'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/userguide/nat-gateways-regional.html', 'https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html'),
    },
    {
      title: L('Amazon S3 のゲートウェイエンドポイント', 'Gateway endpoints for Amazon S3'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/privatelink/vpc-endpoints-s3.html', 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html'),
    },
    {
      title: L('エンドポイントポリシーを使用して VPC エンドポイントへのアクセスを制御する', 'Control access to VPC endpoints using endpoint policies'),
      url: L('https://docs.aws.amazon.com/ja_jp/vpc/latest/privatelink/vpc-endpoints-access.html', 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-access.html'),
    },
  ],
};
