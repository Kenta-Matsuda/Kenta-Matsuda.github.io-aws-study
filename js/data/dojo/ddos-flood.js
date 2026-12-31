/** HTTP flood against a public web application. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const DF_CF = { slot: 'front', option: 'cloudfront' };
const DF_WAF = { slot: 'filter', option: 'waf' };
const DF_OPEN = { slot: 'origin', option: 'open' };
/** The locked-down origins accept CloudFront only: with another front door nobody gets in. */
const DF_CUT_OFF = { all: [{ not: DF_CF }, { not: DF_OPEN }] };

const DF_BLOCKED_ORIGIN = { slot: 'origin', when: DF_CUT_OFF, pass: { req: 0, attack: 0, direct: 0 } };

/** The application is swamped: most real users get errors. */
const DF_SWAMPED = { pass: { req: 0.3 }, stop: { req: 'throttle' }, nodes: { app: 'overload' }, badge: L('処理しきれない', 'Overwhelmed') };

const DF_WAF_STEPS = {
  impact: { pass: { attack: 0.3 }, latency: { req: 1 }, badge: L('攻撃を検知中', 'Detecting') },
  settled: { pass: { attack: 0 }, badge: L('攻撃を遮断', 'Attack blocked') },
};

const DF_WHY_WAF = L(
  'AWS WAF は HTTP リクエストを検査します。レートベースのルールが送信元ごとのリクエスト数を数えて多すぎるものを止め、DDoS 対策のマネージドルールが疑わしいリクエストにチャレンジを返します。検知までに少し時間がかかる場合がありますが、正規の利用者は使い続けられました。',
  'AWS WAF inspects HTTP requests. The rate-based rule counts requests per source and stops those that send too many, and the managed rules against DDoS challenge suspicious requests. Detection can take a moment, but real users could keep working.',
);

export const scenario = {
  id: 'ddos-flood',
  genre: 'security',
  level: 'associate',
  exams: ['scs-c03', 'saa-c03', 'sap-c03'],
  title: L('大量リクエスト攻撃に耐える Web アプリ', 'A web app that withstands a request flood'),
  brief: L(
    'イベント予約サイトを、Application Load Balancer（ALB）と EC2 で公開しています。多数の IP アドレスから大量の HTTP リクエストを送りつけられても、正規の利用者が使い続けられるようにします。入口を避けて ALB を直接狙う攻撃にも備えてください。',
    'An event booking site runs on an Application Load Balancer (ALB) and EC2. Real users must be able to keep using it while many IP addresses flood it with HTTP requests. Prepare as well for attackers who skip the front door and go straight for the ALB.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Architecture Blog（英語）', 'AWS Architecture Blog'),
    title: L('How Scale to Win uses AWS WAF to block DDoS events', 'How Scale to Win uses AWS WAF to block DDoS events'),
    url: L('https://aws.amazon.com/blogs/architecture/how-scale-to-win-uses-aws-waf-to-block-ddos-events/', 'https://aws.amazon.com/blogs/architecture/how-scale-to-win-uses-aws-waf-to-block-ddos-events/'),
    note: L(
      'Scale to Win 社が、ALB の前に CloudFront と AWS WAF を置き、マネージドプレフィックスリストと秘密のヘッダーで ALB への直接アクセスを防いだ事例をもとにしています。VPC オリジンの選択肢、出来事、数値は当サイトで加えたものです。',
      'Based on how Scale to Win put CloudFront and AWS WAF in front of its ALB and used the managed prefix list plus a secret header to stop direct access. The VPC origin option, the events and the numbers are our additions.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 0, glyph: 'users', label: USERS },
    { id: 'bots', layer: 0, lane: 2, glyph: 'attacker', label: L('大量のリクエストを送る攻撃者', 'Attackers flooding the site'), short: L('攻撃者', 'Attackers') },
    { id: 'guard', layer: 1, lane: 0, slot: 'filter', unit: 'f' },
    { id: 'door', layer: 1, lane: 1, slot: 'front', unit: 'd' },
    { id: 'bypass', layer: 1, lane: 2, glyph: 'attacker', label: L('ALB を直接狙う攻撃者', 'Attackers going straight for the ALB'), short: L('直接攻撃', 'Direct attack') },
    { id: 'alb', layer: 2, lane: 1, slot: 'origin', unit: 'o' },
    { id: 'app', layer: 3, lane: 1, glyph: 'compute', label: L('アプリサーバー（EC2）', 'Application servers (EC2)'), short: L('アプリ\n（EC2）', 'App\n(EC2)') },
  ],
  links: [
    { from: 'guard', to: 'door', style: 'aux', when: { all: [DF_CF, DF_WAF] } },
    { from: 'guard', to: 'alb', style: 'aux', when: { all: [{ not: { all: [DF_CF, DF_WAF] } }, { slot: 'filter', option: ['waf', 'nacl'] }] } },
    { from: 'guard', to: 'app', style: 'aux', when: { slot: 'filter', option: 'scale-out' } },
  ],
  slots: [
    {
      id: 'front',
      label: L('サイトの入口', 'Front door'),
      ask: L('利用者のリクエストを、どこで最初に受けますか？', 'Where do user requests arrive first?'),
      options: [
        {
          id: 'alb-only',
          name: L('ALB で直接受ける', 'Straight to the ALB'),
          short: L('前段なし', 'Nothing'),
          desc: L('サイトのドメイン名を ALB に向けます。AWS WAF を使う場合は ALB に関連付けます。', 'The site\'s domain name points at the ALB. If AWS WAF is used, it is associated with the ALB.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { d: 'bypass' },
        },
        {
          id: 'accelerator',
          name: L('AWS Global Accelerator', 'AWS Global Accelerator'),
          short: L('Global\nAccelerator', 'Global\nAccelerator'),
          desc: L('固定の IP アドレスを入口にし、近くのエッジロケーションから AWS のネットワークを通して ALB へ届けます。AWS WAF を使う場合は ALB に関連付けます。', 'Static IP addresses are the entry point, and traffic travels from a nearby edge location to the ALB over the AWS network. If AWS WAF is used, it is associated with the ALB.'),
          glyph: 'link',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'cloudfront',
          name: L('Amazon CloudFront', 'Amazon CloudFront'),
          short: L('CloudFront', 'CloudFront'),
          desc: L('エッジロケーションでリクエストを受け、キャッシュにないものを ALB へ転送します。AWS WAF を使う場合は CloudFront に関連付けます。', 'Edge locations take the requests and forward what is not cached to the ALB. If AWS WAF is used, it is associated with CloudFront.'),
          glyph: 'edge',
          attrs: { edgeCache: true, managed: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
      ],
    },
    {
      id: 'filter',
      label: L('攻撃への対処', 'Answer to the flood'),
      ask: L('大量のリクエストに、何で対処しますか？', 'What deals with the flood of requests?'),
      options: [
        {
          id: 'nacl',
          name: L('ネットワーク ACL で攻撃元を拒否', 'Deny the attackers in a network ACL'),
          short: L('ネットワーク\nACL', 'Network\nACL'),
          desc: L('攻撃元の IP アドレスを調べ、ALB のサブネットのネットワーク ACL に拒否ルールを追加します。', 'You look up the attacking IP addresses and add deny rules to the network ACL of the ALB\'s subnets.'),
          glyph: 'network',
          attrs: { cost: 0, ops: 3 },
          units: { f: 'active' },
        },
        {
          id: 'shield-std',
          name: L('AWS Shield Standard', 'AWS Shield Standard'),
          short: L('Shield\nStandard', 'Shield\nStandard'),
          desc: L('追加料金なしで自動的に有効になっている DDoS 保護です。ほかの設定は追加しません。', 'The DDoS protection that is on automatically at no extra charge. Nothing else is configured.'),
          glyph: 'shield',
          attrs: { managed: true, cost: 0, ops: 0 },
          units: { f: 'active' },
        },
        {
          id: 'scale-out',
          name: L('Auto Scaling の最大台数を増やす', 'Raise the Auto Scaling maximum'),
          short: L('台数を\n増やす', 'Scale\nout'),
          desc: L('Auto Scaling グループの最大台数を大きくし、届いたリクエストをすべて処理できるようにします。', 'The Auto Scaling group may grow much larger, so that it can process every request that arrives.'),
          glyph: 'compute',
          attrs: { autoScaling: true, cost: 4, ops: 1 },
          units: { f: 'active' },
        },
        {
          id: 'waf',
          name: L('AWS WAF のルール', 'AWS WAF rules'),
          short: L('AWS WAF', 'AWS WAF'),
          desc: L('レートベースのルールと、DDoS 対策のマネージドルールを設定します。', 'A rate-based rule and the managed rules against DDoS are configured.'),
          glyph: 'shield',
          attrs: { inspectsHttp: true, managed: true, cost: 1, ops: 1 },
          units: { f: 'active' },
        },
      ],
    },
    {
      id: 'origin',
      label: L('ALB の受け付け方', 'What the ALB accepts'),
      ask: L('ALB は、どこからの通信を受け付けますか？', 'Whose traffic does the ALB accept?'),
      options: [
        {
          id: 'open',
          name: L('インターネット全体から受け付ける', 'The whole internet'),
          short: L('ALB\n（公開）', 'ALB\n(open)'),
          desc: L('インターネット向けの ALB を使い、セキュリティグループですべての送信元を許可します。', 'An internet-facing ALB whose security group allows every source.'),
          glyph: 'lb',
          attrs: { internetReachable: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'prefix-list',
          name: L('CloudFront の IP アドレスだけを許可', 'Only CloudFront\'s IP addresses'),
          short: L('ALB\n（IP 制限）', 'ALB\n(IP limit)'),
          desc: L('セキュリティグループで、CloudFront のマネージドプレフィックスリストからの通信だけを許可します。', 'The security group allows only the CloudFront managed prefix list.'),
          glyph: 'lb',
          attrs: { cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'secret-header',
          name: L('CloudFront の IP アドレスと秘密のヘッダー', 'CloudFront\'s IP addresses and a secret header'),
          short: L('ALB（IP＋\nヘッダー）', 'ALB (IP +\nheader)'),
          desc: L('プレフィックスリストに加え、自社の CloudFront が付ける秘密のヘッダーがないリクエストを ALB のルールで拒否します。', 'On top of the prefix list, an ALB rule rejects requests without the secret header that your CloudFront distribution adds.'),
          glyph: 'lb',
          attrs: { cost: 0, ops: 1 },
          units: { o: 'active' },
        },
        {
          id: 'vpc-origin',
          name: L('CloudFront の VPC オリジン', 'CloudFront VPC origin'),
          short: L('ALB（VPC\nオリジン）', 'ALB (VPC\norigin)'),
          desc: L('内部向けの ALB をプライベートサブネットに置き、セキュリティグループで自社の CloudFront からの通信だけを許可します。', 'An internal ALB sits in private subnets and its security group allows only your CloudFront distributions.'),
          glyph: 'lb',
          attrs: { privateOrigin: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('正規のリクエスト', 'Real requests'), path: ['users', 'front', 'origin', 'app'] },
    { id: 'attack', kind: 'hostile', label: L('攻撃のリクエスト', 'Attack requests'), path: ['bots', 'front', 'origin', 'app'], base: 0 },
    { id: 'direct', kind: 'hostile', label: L('ALB への直接攻撃', 'Direct attack on the ALB'), path: ['bypass', 'origin', 'app'], base: 0 },
  ],
  baseline: {
    rules: [DF_BLOCKED_ORIGIN],
  },
  requirements: [
    {
      id: 'users',
      pillar: 'reliability',
      text: L('大量のリクエストを受けている間も、正規の利用者が使い続けられる', 'Real users can keep using the site during the flood'),
      check: { event: 'flood', flow: 'req', min: 0.95, maxLatency: 1 },
      pass: L('攻撃が続いていても、正規の利用者のリクエストを処理できました。', 'Requests of real users were served even though the attack went on.'),
      fail: L('正規の利用者がサイトを使えなくなりました。', 'Real users could no longer use the site.'),
    },
    {
      id: 'edge',
      pillar: 'security',
      text: L('攻撃のリクエストを、リージョンに届く前にエッジで止める', 'Stop attack requests at the edge, before they reach the Region'),
      checks: [
        { when: DF_CF, blame: 'front' },
        { when: DF_WAF, blame: 'filter' },
      ],
      provenBy: 'flood',
      pass: L('CloudFront に関連付けた AWS WAF が、エッジでリクエストを検査して遮断しました。', 'AWS WAF, associated with CloudFront, inspected and blocked requests at the edge.'),
      fail: L('攻撃のリクエストをエッジで遮断できない構成です。エッジで HTTP を受ける入口と、リクエストの中身を検査する仕組みの両方が必要です。', 'This design cannot block attack requests at the edge. It takes both an entry point that handles HTTP at the edge and something that inspects the requests.'),
    },
    {
      id: 'direct',
      pillar: 'security',
      text: L('入口を避けて ALB を直接狙う攻撃を、アプリに届かせない', 'Keep attacks that skip the front door from reaching the application'),
      check: { event: 'direct', flow: 'direct', min: 0.99 },
      pass: L('ALB を直接狙ったリクエストは、アプリに届きませんでした。', 'Requests sent straight to the ALB did not reach the application.'),
      fail: L('ALB を直接狙ったリクエストが、アプリに届きました。', 'Requests sent straight to the ALB reached the application.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（攻撃を処理するためにサーバーを増やさない）', 'Keep the cost index at 3 or below (do not add servers just to process an attack)'),
      check: { metric: 'cost', max: 3 },
      pass: L('コスト指数を目安の範囲に収めました。', 'The cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。攻撃のリクエストまで処理すると、その分のサーバーの費用がかかります。', 'The cost index is over the target. Processing attack requests as well means paying for the servers that do it.'),
    },
  ],
  events: [
    {
      id: 'flood',
      icon: 'attack',
      title: L('多数の IP アドレスから HTTP フラッド', 'HTTP flood from many IP addresses'),
      desc: L('数千の IP アドレスから、検索語を毎回変えたリクエストが検索ページに押し寄せました。一見、正規のリクエストと同じ形をしています。', 'Thousands of IP addresses hammer the search page with a different search term each time. The requests look just like real ones.'),
      load: { attack: 6 },
      rules: [
        {
          ...DF_BLOCKED_ORIGIN,
          verdict: 'bad',
          why: L(
            'この ALB は CloudFront からの通信だけを受け付けます。CloudFront を使わない構成では送信元が条件に合わず、正規の利用者も ALB につながりません。',
            'This ALB accepts traffic from CloudFront only. Without CloudFront in the design no source meets that condition, so real users cannot reach the ALB either.',
          ),
        },
        // Nothing gets in: no verdict on parts that never came into play.
        { slot: 'filter', when: DF_CUT_OFF },
        { slot: 'front', when: DF_CUT_OFF },
        { slot: 'filter', at: 'front', when: { all: [{ option: 'waf' }, DF_CF] }, verdict: 'good', ...DF_WAF_STEPS, why: DF_WHY_WAF },
        { slot: 'filter', at: 'origin', when: { option: 'waf' }, verdict: 'good', ...DF_WAF_STEPS, why: DF_WHY_WAF },
        {
          slot: 'filter',
          at: 'origin',
          when: { all: [{ option: 'nacl' }, DF_CF] },
          verdict: 'bad',
          ...DF_SWAMPED,
          why: L(
            'CloudFront を通ったリクエストは、CloudFront 側の IP アドレスから ALB に届きます。攻撃元の IP アドレスを拒否するネットワーク ACL のルールには当てはまらず、攻撃は素通りしました。',
            'Requests that come through CloudFront reach the ALB from CloudFront\'s own IP addresses. Network ACL rules that deny the attackers\' addresses never match, so the attack went straight through.',
          ),
        },
        {
          slot: 'filter',
          at: 'origin',
          when: { option: 'nacl' },
          verdict: 'bad',
          ...DF_SWAMPED,
          pass: { req: 0.3, attack: 0.9 },
          why: L(
            'ネットワーク ACL は、わかっている少数の IP アドレスを拒否するときに使えます。しかしルール数には上限があり、数千の攻撃元を 1 つずつ登録する方法では追いつきません。リクエストの頻度や中身で見分けることもできません。',
            'A network ACL works for denying a few known IP addresses. The number of rules is limited, though, so listing thousands of sources one by one cannot keep up, and a network ACL cannot judge requests by their rate or content.',
          ),
        },
        {
          slot: 'filter',
          at: 'origin',
          when: { option: 'shield-std' },
          verdict: 'bad',
          ...DF_SWAMPED,
          why: L(
            'Shield Standard が防ぐのは、よくあるネットワーク層とトランスポート層（レイヤー 3 と 4）の DDoS 攻撃です。HTTP フラッドはアプリケーション層（レイヤー 7）の攻撃なので、リクエストを検査する AWS WAF のルールが必要です。',
            'Shield Standard defends against common DDoS attacks at the network and transport layers (3 and 4). An HTTP flood is an application layer (layer 7) attack, which takes AWS WAF rules that inspect the requests.',
          ),
        },
        {
          slot: 'filter',
          at: 'origin',
          verdict: 'warn',
          impact: { pass: { req: 0.4 }, stop: { req: 'throttle' }, latency: { req: 1 }, nodes: { app: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { latency: { req: 1 }, nodes: { app: 'scaled' } },
          why: L(
            '台数が増えるまではエラーが出ましたが、増えた後は正規の利用者のリクエストも処理できました。ただし攻撃のリクエストは止まっていません。それを処理するサーバーの費用がかかり、攻撃がさらに増えれば台数も増やし続けることになります。',
            'Real users got errors until more servers were added, and were served again after that. The attack itself was not stopped, though: you pay for the servers that process it, and if it grows, the fleet has to grow with it.',
          ),
        },
        {
          slot: 'front',
          when: { all: [DF_CF, DF_WAF] },
          verdict: 'good',
          why: L(
            'CloudFront がエッジロケーションでリクエストを受け、関連付けた AWS WAF がその場で検査しました。攻撃のリクエストは、リージョンの ALB に届く前に止まります。',
            'CloudFront took the requests at edge locations, where the associated AWS WAF inspected them. Attack requests stop before they reach the ALB in the Region.',
          ),
        },
        {
          slot: 'front',
          when: DF_CF,
          verdict: 'warn',
          why: L(
            'CloudFront はキャッシュにあるコンテンツをエッジで返せますが、毎回条件が変わる検索はキャッシュで応答できず、ALB へ転送されます。攻撃かどうかを見分ける AWS WAF を組み合わせる必要があります。',
            'CloudFront can answer from its cache at the edge, but searches that differ every time are not in the cache and are forwarded to the ALB. It needs AWS WAF alongside it to tell attacks apart.',
          ),
        },
        {
          slot: 'front',
          when: { all: [{ option: 'accelerator' }, DF_WAF] },
          verdict: 'warn',
          why: L(
            'Global Accelerator もエッジロケーションで通信を受けますが、AWS WAF を関連付けられるのは後ろの ALB です。攻撃のリクエストは、リージョンの ALB まで届いてから検査されます。',
            'Global Accelerator also takes traffic at edge locations, but AWS WAF can only be associated with the ALB behind it. Attack requests are inspected after they have reached the ALB in the Region.',
          ),
        },
        {
          slot: 'front',
          when: DF_WAF,
          verdict: 'warn',
          why: L(
            'AWS WAF は ALB にも関連付けられるので、攻撃は遮断できました。ただし攻撃のリクエストは、すべてリージョンの ALB まで届いています。CloudFront に関連付けた AWS WAF なら、処理能力が CloudFront のエッジに合わせて拡張されます。',
            'AWS WAF can be associated with an ALB too, so the attack was blocked. Every attack request still reaches the ALB in the Region, though. AWS WAF on CloudFront scales with the capacity of the CloudFront edge.',
          ),
        },
      ],
    },
    {
      id: 'direct',
      icon: 'attack',
      title: L('ALB を直接狙う攻撃に切り替わる', 'The attackers go straight for the ALB'),
      desc: L('攻撃者が ALB の DNS 名を突き止めました。ALB へ直接送るほか、攻撃者自身の CloudFront ディストリビューションのオリジンに ALB を指定する手口も使います。', 'The attackers found the DNS name of the ALB. They send requests straight to it, and also point a CloudFront distribution of their own at it.'),
      load: { direct: 4 },
      rules: [
        DF_BLOCKED_ORIGIN,
        {
          slot: 'origin',
          when: { all: [{ option: 'open' }, DF_CF] },
          verdict: 'bad',
          latency: { req: 2 },
          units: { o: 'exposed' },
          nodes: { app: 'overload' },
          why: L(
            'ALB がインターネット全体から通信を受け付けるため、攻撃者は CloudFront を避けて ALB に直接接続できました。CloudFront で行う検査や制限は、この経路では働きません。',
            'The ALB accepts traffic from the whole internet, so the attackers went around CloudFront and connected to it directly. Whatever is inspected or limited at CloudFront does not apply on this path.',
          ),
        },
        // AWS WAF sits on the ALB itself here: see the filter rule below.
        { slot: 'origin', when: { all: [{ option: 'open' }, DF_WAF] } },
        {
          slot: 'origin',
          when: { option: 'open' },
          verdict: 'bad',
          latency: { req: 2 },
          units: { o: 'exposed' },
          nodes: { app: 'overload' },
          why: L(
            'ALB がインターネット全体から通信を受け付け、リクエストを検査する仕組みもないため、直接送られた攻撃がそのままアプリに届きました。',
            'The ALB accepts traffic from the whole internet and nothing inspects the requests, so the attack sent straight to it reached the application.',
          ),
        },
        {
          slot: 'origin',
          when: { option: 'prefix-list' },
          verdict: 'bad',
          pass: { direct: 0.5 },
          latency: { req: 1 },
          units: { o: 'exposed' },
          why: L(
            'ALB に直接送られた通信は防げました。しかしマネージドプレフィックスリストには CloudFront 全体の IP アドレスが含まれるため、攻撃者自身のディストリビューションを経由したリクエストは通ります。自社のディストリビューションからの通信かどうかも確かめる必要があります。',
            'Traffic sent directly to the ALB was stopped. The managed prefix list covers the IP addresses of CloudFront as a whole, though, so requests through the attackers\' own distribution get in. The design also has to verify that a request comes from your distribution.',
          ),
        },
        {
          slot: 'origin',
          when: { option: 'secret-header' },
          verdict: 'good',
          pass: { direct: 0 },
          why: L(
            'プレフィックスリストが CloudFront 以外からの通信を止め、秘密のヘッダーの確認が他人のディストリビューションからのリクエストを止めました。ヘッダーの値は認証情報と同じように扱い、定期的に変更します。',
            'The prefix list stopped traffic from anywhere but CloudFront, and the secret header check stopped requests from someone else\'s distribution. Treat the header value like a credential and rotate it periodically.',
          ),
        },
        {
          slot: 'origin',
          verdict: 'good',
          pass: { direct: 0 },
          why: L(
            'ALB はプライベートサブネットにあり、インターネットからは到達できません。セキュリティグループが自社の CloudFront ディストリビューションからの通信だけを許可しているので、他人のディストリビューションからも届きません。',
            'The ALB sits in private subnets and cannot be reached from the internet. Its security group allows only your CloudFront distributions, so someone else\'s distribution cannot reach it either.',
          ),
        },
        {
          slot: 'filter',
          at: 'origin',
          when: { all: [{ option: 'waf' }, DF_OPEN, { not: DF_CF }] },
          verdict: 'good',
          pass: { direct: 0 },
          why: L(
            'AWS WAF を ALB に関連付けているので、どの経路で ALB に届いたリクエストも検査の対象になり、攻撃は遮断されました。',
            'AWS WAF is associated with the ALB itself, so requests are inspected whichever way they arrive, and the attack was blocked.',
          ),
        },
      ],
    },
  ],
  solution: { front: 'cloudfront', filter: 'waf', origin: 'vpc-origin' },
  traps: [
    { pick: { filter: 'shield-std' }, fails: 'users' },
    { pick: { filter: 'nacl' }, fails: 'users' },
    { pick: { filter: 'scale-out' }, fails: 'cost' },
    { pick: { front: 'alb-only', origin: 'open' }, fails: 'edge' },
    { pick: { front: 'accelerator', origin: 'open' }, fails: 'edge' },
    { pick: { origin: 'open' }, fails: 'direct' },
    { pick: { origin: 'prefix-list' }, fails: 'direct' },
  ],
  learnMore: [
    {
      title: L('AWS Shield Standard の概要', 'AWS Shield Standard overview'),
      url: L('https://docs.aws.amazon.com/ja_jp/waf/latest/developerguide/ddos-standard-summary.html', 'https://docs.aws.amazon.com/waf/latest/developerguide/ddos-standard-summary.html'),
    },
    {
      title: L('AWS WAF のレートベースのルールステートメント', 'Using rate-based rule statements in AWS WAF'),
      url: L('https://docs.aws.amazon.com/ja_jp/waf/latest/developerguide/waf-rule-statement-type-rate-based.html', 'https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html'),
    },
    {
      title: L('Application Load Balancer へのアクセスを制限する', 'Restrict access to Application Load Balancers'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html'),
    },
    {
      title: L('VPC オリジンを使用したアクセス制限', 'Restrict access with VPC origins'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html'),
    },
  ],
};
