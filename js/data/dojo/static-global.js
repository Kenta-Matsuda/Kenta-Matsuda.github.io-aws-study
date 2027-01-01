/** Static site for a global audience. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const SG_CF = { slot: 'edge', option: 'cloudfront' };
const SG_READABLE = { slot: 'origin', option: ['public', 'oac'] };
const SG_CACHING = { all: [SG_CF, SG_READABLE, { slot: 'update', attr: 'cacheEffective', is: true }] };

/** Most views are answered from the edge cache (only when there is one and it can be filled). */
const sgEdgeCacheRule = (extra = {}) => ({ slot: 'edge', when: SG_CACHING, pass: { view: 0.2 }, stop: { view: 'hit' }, ...extra });

/** Who may read the bucket. The findings about direct access are only told in the event about it. */
const sgOriginRules = (explainDirect) => [
  {
    slot: 'origin',
    when: { option: 'private-only' },
    verdict: 'bad',
    pass: 0,
    why: L(
      'バケットは非公開で、読み取りを許可するバケットポリシーもありません。利用者からのリクエストも CloudFront からのリクエストも拒否され、サイトを表示できません。',
      'The bucket is private and no bucket policy allows reads. Requests from viewers and from CloudFront alike are denied, so the site cannot be shown.',
    ),
  },
  {
    slot: 'origin',
    when: { all: [{ option: 'oac' }, { not: SG_CF }] },
    verdict: 'bad',
    pass: 0,
    why: L(
      'オリジンアクセスコントロール（OAC）は、指定した CloudFront ディストリビューションからのリクエストだけをバケットに許可する仕組みです。CloudFront を使わない構成では、利用者のリクエストはすべて拒否されます。',
      'Origin access control (OAC) lets only the CloudFront distribution you name read the bucket. Without CloudFront in the design, every viewer request is denied.',
    ),
  },
  explainDirect
    ? {
      slot: 'origin',
      when: { option: 'oac' },
      verdict: 'good',
      pass: { direct: 0 },
      why: L(
        'バケットポリシーが、このディストリビューションの CloudFront からのリクエストだけを許可しています。S3 の URL への直接アクセスは拒否されました。',
        'The bucket policy allows requests only from CloudFront for this distribution. Direct requests to the S3 URL were denied.',
      ),
    }
    : { slot: 'origin', when: { option: 'oac' }, pass: { direct: 0 } },
  ...(explainDirect ? [{
    slot: 'origin',
    when: { option: 'public' },
    verdict: 'bad',
    units: { o: 'exposed' },
    why: L(
      'バケットを公開しているため、S3 の URL を知っていれば誰でも直接ファイルを取得できます。CloudFront 側で行うアクセス制御やログの記録を通らないアクセスを防げません。',
      'The bucket is public, so anyone who knows the S3 URL can fetch files directly. Nothing stops access that bypasses the controls and logging you apply at CloudFront.',
    ),
  }] : []),
];

const sgSilent = (rules) => rules.map(({ why, verdict, ...rest }) => rest);

export const scenario = {
  id: 'static-global',
  genre: 'web',
  level: 'foundational',
  exams: ['clf-c02', 'saa-c03', 'dva-c03'],
  title: L('世界中に速く届ける静的サイト', 'A static site that is fast everywhere'),
  brief: L(
    '製品サイトの HTML・画像・CSS・JavaScript を Amazon S3 に置き、世界中の利用者に配信します。海外の利用者にも速く表示し、バケットへの直接アクセスは許可せず、ファイルを更新したら古い内容が残らない構成を選んでください。',
    'The HTML, images, CSS and JavaScript of a product site live in Amazon S3 and are served worldwide. Choose a design that stays fast for viewers overseas, allows no direct access to the bucket, and leaves no old content behind after an update.',
  ),
  source: {
    kind: 'pattern',
    site: L('Amazon CloudFront デベロッパーガイド', 'Amazon CloudFront Developer Guide'),
    title: L('安全な静的ウェブサイトの開始方法', 'Get started with a secure static website'),
    url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/getting-started-secure-static-website-cloudformation-template.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/getting-started-secure-static-website-cloudformation-template.html'),
    note: L('非公開の S3 バケットを CloudFront のオリジンアクセスコントロール（OAC）経由で配信する構成をもとにしました。更新の反映方法の比較、出来事、数値は当サイトで加えたものです。', 'Based on the design that serves a private S3 bucket through CloudFront with origin access control (OAC). The comparison of ways to publish updates, the events and the numbers are ours.'),
  },
  layers: 3,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: L('世界中の利用者', 'Viewers worldwide'), short: L('利用者', 'Viewers') },
    { id: 'deploy', layer: 1, lane: 0, slot: 'update', unit: 'u' },
    { id: 'cdn', layer: 1, lane: 1, slot: 'edge', unit: 'e' },
    { id: 'direct', layer: 1, lane: 2, glyph: 'attacker', label: L('S3 の URL への直接アクセス', 'Direct requests to the S3 URL'), short: L('直接アクセス', 'Direct access') },
    { id: 'bucket', layer: 2, lane: 1, slot: 'origin', unit: 'o' },
  ],
  links: [
    { from: 'deploy', to: 'bucket', style: 'aux' },
  ],
  slots: [
    {
      id: 'edge',
      label: L('配信の経路', 'Delivery path'),
      ask: L('利用者へどう配信しますか？', 'How does content reach the viewers?'),
      options: [
        {
          id: 'none',
          name: L('S3 から直接配信する', 'Serve straight from S3'),
          short: L('エッジなし', 'No edge'),
          desc: L('利用者は、バケットのあるリージョンの S3 へ直接アクセスします。', 'Viewers connect directly to S3 in the bucket\'s Region.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { e: 'bypass' },
        },
        {
          id: 'cloudfront',
          name: L('Amazon CloudFront', 'Amazon CloudFront'),
          short: L('CloudFront', 'CloudFront'),
          desc: L('世界各地のエッジロケーションにコンテンツをキャッシュし、利用者に近い場所から配信します。', 'Caches content at edge locations around the world and serves each viewer from one nearby.'),
          glyph: 'edge',
          attrs: { edgeCache: true, managed: true, cost: 1, ops: 0 },
          units: { e: 'active' },
        },
        {
          id: 'transfer-accel',
          name: L('Amazon S3 Transfer Acceleration', 'Amazon S3 Transfer Acceleration'),
          short: L('Transfer\nAcceleration', 'Transfer\nAcceleration'),
          desc: L('エッジロケーションを経由して、遠く離れたクライアントとバケットの間のファイル転送を高速化する、バケット単位の機能です。', 'A bucket-level feature that speeds up file transfers over long distances between clients and the bucket by routing them through edge locations.'),
          glyph: 'link',
          attrs: { cost: 1, ops: 0 },
          units: { e: 'active' },
        },
      ],
    },
    {
      id: 'origin',
      label: L('バケットのアクセス許可', 'Bucket access'),
      ask: L('S3 バケットの読み取りを誰に許可しますか？', 'Who may read the S3 bucket?'),
      options: [
        {
          id: 'public',
          name: L('バケットを公開する（全員に読み取りを許可）', 'Public bucket (anyone may read)'),
          short: L('S3\n（公開）', 'S3\n(public)'),
          desc: L('バケットポリシーで、すべての人にオブジェクトの読み取りを許可します。', 'A bucket policy lets everyone read the objects.'),
          glyph: 'storage',
          attrs: { publicRead: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'oac',
          name: L('非公開バケット ＋ オリジンアクセスコントロール（OAC）', 'Private bucket + origin access control (OAC)'),
          short: L('S3\n（OAC）', 'S3\n(OAC)'),
          desc: L('バケットは非公開のままにし、バケットポリシーで CloudFront のディストリビューションからの読み取りだけを許可します。', 'The bucket stays private and its policy allows reads only from the CloudFront distribution.'),
          glyph: 'storage',
          attrs: { privateOrigin: true, cost: 0, ops: 0 },
          units: { o: 'active' },
        },
        {
          id: 'private-only',
          name: L('非公開バケット（許可の設定なし）', 'Private bucket (nothing allowed)'),
          short: L('S3\n（非公開）', 'S3\n(private)'),
          desc: L('パブリックアクセスをすべてブロックし、バケットポリシーは追加しません。', 'All public access is blocked and no bucket policy is added.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 0 },
          units: { o: 'active' },
        },
      ],
    },
    {
      id: 'update',
      label: L('更新の反映方法', 'How updates go out'),
      ask: L('ファイルを更新するとき、どう反映しますか？', 'How do you publish a changed file?'),
      options: [
        {
          id: 'overwrite',
          name: L('同じファイル名で上書きする', 'Overwrite files under the same names'),
          short: L('同じ名前で\n上書き', 'Overwrite\nsame name'),
          desc: L('新しいファイルを、同じ名前でバケットにアップロードし直します。', 'New files are uploaded to the bucket under the same names.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'invalidate',
          name: L('上書きして、CloudFront のキャッシュを無効化する', 'Overwrite, then invalidate the CloudFront cache'),
          short: L('上書き ＋\n無効化', 'Overwrite +\ninvalidation'),
          desc: L('アップロードのたびに、更新したパスのキャッシュ無効化（インバリデーション）を実行します。', 'After each upload you run an invalidation for the paths that changed.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 1, ops: 1 },
          units: { u: 'active' },
        },
        {
          id: 'versioned',
          name: L('ファイル名にバージョンを含める', 'Put a version in the file names'),
          short: L('バージョン付き\nファイル名', 'Versioned\nfile names'),
          desc: L('app.v2.js のように名前を変えてアップロードし、ページからの参照先を新しい名前に切り替えます。', 'Files are uploaded under new names such as app.v2.js and the pages are pointed at the new names.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'no-cache',
          name: L('キャッシュを使わない設定にする', 'Turn caching off'),
          short: L('キャッシュ\nなし', 'No\ncaching'),
          desc: L('常に最新のファイルを返すため、CloudFront がコンテンツをキャッシュしないように設定します。', 'So that the latest file is always returned, CloudFront is configured not to cache the content.'),
          glyph: 'config',
          attrs: { cacheEffective: false, freshOnWrite: true, cost: 0, ops: 0 },
          units: { u: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'view', kind: 'request', label: L('閲覧リクエスト', 'Page views'), path: ['users', 'edge', 'origin'] },
    { id: 'direct', kind: 'hostile', label: L('S3 への直接アクセス', 'Direct access to S3'), path: ['direct', 'origin'], base: 0 },
  ],
  baseline: {
    rules: [sgEdgeCacheRule(), ...sgSilent(sgOriginRules(false))],
  },
  requirements: [
    {
      id: 'fast',
      pillar: 'performance',
      text: L('海外の利用者にも速く表示する（応答時間を「速い」に保つ）', 'Stay fast for viewers overseas (response time stays "fast")'),
      check: { event: 'global', flow: 'view', min: 0.99, maxLatency: 0 },
      pass: L('利用者に近いエッジからコンテンツを返し、遠くの利用者にも速く表示できました。', 'Content was served from edges near the viewers, so it stayed fast far away too.'),
      fail: L('遠くの利用者にコンテンツを速く届けられませんでした。コンテンツを利用者の近くにキャッシュして配信する構成が必要です。', 'Content did not reach distant viewers quickly. It has to be cached and served close to them.'),
    },
    {
      id: 'private',
      pillar: 'security',
      text: L('S3 バケットへの直接アクセスを許可しない', 'Allow no direct access to the S3 bucket'),
      check: { event: 'direct', flow: 'direct', min: 0.99 },
      pass: L('S3 の URL への直接アクセスは拒否されました。', 'Direct requests to the S3 URL were denied.'),
      fail: L('S3 の URL から、CloudFront を通さずにファイルを取得できてしまいました。', 'Files could be fetched from the S3 URL without going through CloudFront.'),
    },
    {
      id: 'fresh',
      pillar: 'operations',
      text: L('ファイルを更新したら、古い内容を配信し続けない', 'After an update, do not keep serving the old content'),
      check: { event: 'update', flow: 'view', min: 0.95 },
      pass: L('更新のあと、新しいファイルが配信されました。', 'After the update the new files were served.'),
      fail: L('更新のあとも、新しいファイルを利用者へ届けられませんでした。', 'After the update the new files did not reach the viewers.'),
    },
  ],
  events: [
    {
      id: 'global',
      icon: 'globe',
      title: L('海外からのアクセスが増える', 'Viewers arrive from overseas'),
      desc: L('製品が海外で紹介され、バケットのあるリージョンから遠い国の利用者が増えました。', 'The product was featured abroad, and many viewers now come from countries far from the bucket\'s Region.'),
      load: { view: 3 },
      rules: [
        { slot: 'edge', when: { all: [SG_CF, { slot: 'origin', option: 'private-only' }] } },
        sgEdgeCacheRule({
          verdict: 'good',
          why: L(
            'CloudFront が、利用者に近いエッジロケーションにコンテンツをキャッシュして配信しました。多くのリクエストはオリジンの S3 まで届かず、エッジから直接応答できます。',
            'CloudFront cached the content at edge locations near the viewers and served it from there. Most requests never reach the S3 origin; the edge answers them directly.',
          ),
        }),
        {
          slot: 'edge',
          when: SG_CF,
          blame: 'update',
          verdict: 'bad',
          latency: 1,
          why: L(
            'キャッシュを使わない設定のため、すべてのリクエストがオリジンのリージョンまで転送されました。コンテンツをエッジに置いて返すという、CloudFront のいちばんの利点を活かせていません。',
            'With caching turned off, every request was forwarded to the origin\'s Region. The main benefit of CloudFront, answering from content held at the edge, goes unused.',
          ),
        },
        {
          slot: 'edge',
          when: { option: 'transfer-accel' },
          verdict: 'bad',
          latency: 1,
          why: L(
            'S3 Transfer Acceleration は、遠く離れたクライアントとバケットの間のファイル転送（世界各地からのアップロードなど）を高速化する機能です。コンテンツをエッジにキャッシュする機能ではないため、閲覧のたびにバケットのあるリージョンまでリクエストが届きます。',
            'S3 Transfer Acceleration speeds up file transfers over long distances between clients and the bucket, such as uploads from around the world. It does not cache content at the edge, so every view still travels to the bucket\'s Region.',
          ),
        },
        {
          slot: 'edge',
          verdict: 'bad',
          latency: 2,
          why: L(
            'バケットのあるリージョンから遠い利用者ほど、応答に時間がかかりました。コンテンツを利用者の近くにキャッシュする仕組みがありません。',
            'The farther a viewer was from the bucket\'s Region, the longer the response took. Nothing caches the content close to the viewers.',
          ),
        },
        ...sgOriginRules(false),
      ],
    },
    {
      id: 'direct',
      icon: 'attack',
      title: L('S3 の URL へ直接アクセスが来る', 'Requests go straight to the S3 URL'),
      desc: L('バケットの URL を知った第三者が、CloudFront を通さずにファイルを取得しようとしています。', 'Someone who learned the bucket URL is trying to fetch files without going through CloudFront.'),
      load: { direct: 1 },
      rules: [
        sgEdgeCacheRule(),
        ...sgOriginRules(true),
      ],
    },
    {
      id: 'update',
      icon: 'update',
      title: L('サイトを更新してデプロイ', 'A new version of the site is deployed'),
      desc: L('CSS と JavaScript を修正して、新しいファイルをバケットに配置しました。', 'The CSS and JavaScript were fixed and the new files were placed in the bucket.'),
      rules: [
        {
          slot: 'update',
          when: { all: [{ not: SG_CF }, { slot: 'origin', option: 'public' }] },
          verdict: 'good',
          why: L(
            'エッジにキャッシュを持たない構成なので、バケットのファイルを更新すれば、次のリクエストから新しい内容が返ります。',
            'Nothing is cached at the edge in this design, so once the file in the bucket changes, the next request gets the new content.',
          ),
        },
        // Nobody can open the site in these designs (the bucket rules say so): no verdict on the update.
        { slot: 'update', when: { not: SG_CF } },
        { slot: 'update', when: { slot: 'origin', option: 'private-only' } },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'overwrite' },
          verdict: 'bad',
          pass: { view: 0.2 },
          stop: { view: 'stale' },
          badge: L('古いキャッシュ', 'Stale cache'),
          why: L(
            '同じファイル名で上書きしただけでは、エッジロケーションは、キャッシュの有効期限が切れるまで古いファイルを返し続けます。',
            'After a plain overwrite under the same name, edge locations keep returning the old file until it expires from their cache.',
          ),
        },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'invalidate' },
          verdict: 'warn',
          impact: { badge: L('キャッシュを無効化', 'Cache invalidated') },
          settled: { pass: { view: 0.2 }, stop: { view: 'hit' } },
          why: L(
            'キャッシュを無効化したので、エッジは次のリクエストで新しいファイルをオリジンから取得しました。ただし AWS は、無効化よりもファイル名にバージョンを含める方法を推奨しています。期限切れを待つ必要がなく、無効化の料金もかからないためです。',
            'The invalidation made the edge fetch the new file from the origin on the next request. AWS recommends versioned file names over invalidation, though: there is no expiry to wait for and no invalidation to pay for.',
          ),
        },
        {
          slot: 'update',
          at: 'edge',
          when: { option: 'versioned' },
          verdict: 'good',
          pass: { view: 0.2 },
          stop: { view: 'hit' },
          why: L(
            'ファイル名にバージョンを含めたので、新しいファイルは別のオブジェクトとして、すぐに配信されました。古いキャッシュの期限切れを待つ必要も、無効化の料金も不要です。',
            'Because the version is part of the file name, the new file is a different object and was served right away. There is no old cache entry to wait out and no invalidation to pay for.',
          ),
        },
        {
          slot: 'update',
          verdict: 'warn',
          why: L(
            'キャッシュを使わない設定なので、更新した内容はすぐに返ります。ただし、すべてのリクエストがオリジンまで届く構成のままです。',
            'With caching off, the updated content is returned immediately. Every request still travels to the origin, though.',
          ),
        },
        ...sgOriginRules(false),
      ],
    },
  ],
  solution: { edge: 'cloudfront', origin: 'oac', update: 'versioned' },
  traps: [
    { pick: { update: 'overwrite' }, fails: 'fresh' },
    { pick: { update: 'no-cache' }, fails: 'fast' },
    { pick: { origin: 'public' }, fails: 'private' },
    { pick: { origin: 'private-only' }, fails: 'fast' },
    { pick: { edge: 'transfer-accel', origin: 'public' }, fails: 'fast' },
    { pick: { edge: 'none', origin: 'public' }, fails: 'fast' },
  ],
  learnMore: [
    {
      title: L('Amazon S3 オリジンへのアクセスを制限する（OAC）', 'Restrict access to an Amazon S3 origin (OAC)'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html'),
    },
    {
      title: L('ファイルのバージョニングで CloudFront のコンテンツを更新する', 'Use file versioning to update content with CloudFront'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html'),
    },
    {
      title: L('Amazon S3 Transfer Acceleration', 'Amazon S3 Transfer Acceleration'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/transfer-acceleration.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/transfer-acceleration.html'),
    },
  ],
};
