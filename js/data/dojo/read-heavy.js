/** Read-heavy catalogue: caching strategies. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const RH_CACHED = { slot: 'cache', option: 'elasticache' };

/** The caching strategy only exists with ElastiCache: draw it dimmed otherwise. */
const RH_STRATEGY_UNUSED = { slot: 'strategy', when: { not: RH_CACHED }, units: { s: 'idle' } };

const RH_BADGE_DAX = L('RDS では使えない', 'Not for RDS');
const RH_BADGE_STALE = L('古い価格のまま', 'Old prices');

const RH_WHY_DAX = L(
  'DAX（DynamoDB Accelerator）は、DynamoDB と互換性のある、DynamoDB のためのキャッシュサービスです。このシステムのデータは Amazon RDS にあるため、DAX では読み取りをキャッシュできません。',
  'DAX (DynamoDB Accelerator) is a DynamoDB-compatible caching service, built for DynamoDB. The data of this system lives in Amazon RDS, so DAX cannot cache its reads.',
);

export const scenario = {
  id: 'read-heavy',
  genre: 'web',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03'],
  title: L('読み取りが集中する商品ページ', 'A product page that everyone reads at once'),
  brief: L(
    '商品カタログの API です。リクエストの大半は同じ商品データの読み取りで、データは Amazon RDS にあります。テレビで紹介されて読み取りが急増しても速く応答し、価格を更新したら古い価格を返さない構成を、コストを抑えて選んでください。',
    'This is a product catalogue API. Most requests read the same product data, which lives in Amazon RDS. Choose a design, at low cost, that stays fast when a TV feature multiplies the reads and never returns an old price after an update.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected パフォーマンス効率の柱', 'AWS Well-Architected Performance Efficiency Pillar'),
    title: L('PERF03-BP05 キャッシュを利用するデータアクセスパターンを実装する', 'PERF03-BP05 Implement data access patterns that utilize caching'),
    url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/performance-efficiency-pillar/perf_data_access_patterns_caching.html', 'https://docs.aws.amazon.com/wellarchitected/latest/performance-efficiency-pillar/perf_data_access_patterns_caching.html'),
    note: L('よく読まれるデータをキャッシュし、更新のしかたと有効期限を決めるという推奨をもとにしました。リードレプリカなどの比較は Amazon RDS のドキュメントに基づきます。出来事と数値は当サイトの創作です。', 'Based on the recommendation to cache frequently read data and to decide how it is refreshed and when it expires. The comparison with read replicas follows the Amazon RDS documentation. The events and numbers are ours.'),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'app', layer: 1, lane: 1, glyph: 'compute', label: L('アプリケーション', 'Application'), short: L('アプリ', 'App') },
    { id: 'strat', layer: 2, lane: 0, slot: 'strategy', unit: 's' },
    { id: 'cache-node', layer: 2, lane: 1, slot: 'cache', unit: 'c' },
    { id: 'db-s', layer: 3, lane: 0, slot: 'db', unit: 's' },
    { id: 'db-p', layer: 3, lane: 1, slot: 'db', unit: 'p' },
    { id: 'db-r', layer: 3, lane: 2, slot: 'db', unit: 'r' },
  ],
  links: [
    { from: 'strat', to: 'cache-node', style: 'aux', when: RH_CACHED },
    { from: 'db-p', to: 'db-s', style: 'replication', when: { slot: 'db', option: ['multi-az', 'replicas'] } },
    { from: 'db-p', to: 'db-r', style: 'replication', when: { slot: 'db', option: 'replicas' } },
  ],
  slots: [
    {
      id: 'cache',
      label: L('キャッシュ', 'Cache'),
      ask: L('アプリケーションとデータベースの間に、何を置きますか？', 'What sits between the application and the database?'),
      options: [
        {
          id: 'none',
          name: L('キャッシュを使わない', 'No cache'),
          short: L('キャッシュ\nなし', 'No\ncache'),
          desc: L('アプリケーションは、毎回データベースから読み取ります。', 'The application reads from the database every time.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'bypass' },
        },
        {
          id: 'elasticache',
          name: L('Amazon ElastiCache', 'Amazon ElastiCache'),
          short: L('ElastiCache', 'ElastiCache'),
          desc: L('アプリケーションとデータベースの間に置く、インメモリのキャッシュです。アプリケーションは先にキャッシュを調べ、なければデータベースから読み取ります。', 'An in-memory cache between the application and the database. The application checks the cache first and reads from the database on a miss.'),
          glyph: 'cache',
          attrs: { appCache: true, managed: true, cost: 1, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'dax',
          name: L('Amazon DynamoDB Accelerator（DAX）', 'Amazon DynamoDB Accelerator (DAX)'),
          short: L('DAX', 'DAX'),
          desc: L('読み取りを高速化する、マネージドなインメモリキャッシュです。', 'A managed in-memory cache that speeds up reads.'),
          glyph: 'cache',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { c: 'bypass' },
        },
      ],
    },
    {
      id: 'db',
      label: L('データベースの構成', 'Database setup'),
      ask: L('データベース（Amazon RDS）をどう構成しますか？', 'How do you set up the database (Amazon RDS)?'),
      options: [
        {
          id: 'single',
          name: L('現在のまま（DB インスタンス 1 台）', 'Leave it as it is (one DB instance)'),
          short: L('RDS\n（1 台）', 'RDS\n(one)'),
          desc: L('DB インスタンス 1 台で、読み取りも書き込みも処理します。', 'One DB instance handles both reads and writes.'),
          glyph: 'database',
          attrs: { managed: true, cost: 2, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'scale-up',
          name: L('より大きなインスタンスクラスに変更する', 'Move to a larger instance class'),
          short: L('RDS\n（大型）', 'RDS\n(large)'),
          desc: L('DB インスタンスを、ピーク時の読み取りを処理できる大きさに変更します。', 'The DB instance is resized so that it can handle the peak of reads.'),
          glyph: 'database',
          attrs: { peakSized: true, managed: true, cost: 4, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'multi-az',
          name: L('マルチ AZ 配置にする', 'Make it a Multi-AZ deployment'),
          short: L('RDS\nマルチ AZ', 'RDS\nMulti-AZ'),
          unitShort: { p: L('RDS\nプライマリ', 'RDS\nprimary'), s: L('RDS\nスタンバイ', 'RDS\nstandby') },
          desc: L('別の AZ にスタンバイを持ち、データを同期的にレプリケーションします（マルチ AZ DB インスタンスデプロイ）。', 'Keeps a standby in another AZ with synchronous replication (a Multi-AZ DB instance deployment).'),
          glyph: 'database',
          attrs: { multiAz: true, autoFailover: true, managed: true, cost: 3, ops: 0 },
          units: { p: 'active', s: 'standby' },
        },
        {
          id: 'replicas',
          name: L('リードレプリカを追加する', 'Add read replicas'),
          short: L('RDS ＋\nリードレプリカ', 'RDS +\nread replicas'),
          unitShort: { p: L('RDS\nプライマリ', 'RDS\nprimary'), s: L('リード\nレプリカ', 'Read\nreplica'), r: L('リード\nレプリカ', 'Read\nreplica') },
          desc: L('読み取り専用のレプリカを追加し、アプリケーションの読み取りを振り分けます。レプリケーションは非同期です。', 'Read-only replicas are added and the application spreads its reads over them. Replication is asynchronous.'),
          glyph: 'database',
          attrs: { readScaling: true, managed: true, cost: 3, ops: 1 },
          units: { p: 'active', s: 'replica', r: 'replica' },
        },
      ],
    },
    {
      id: 'strategy',
      label: L('キャッシュ戦略', 'Caching strategy'),
      ask: L('キャッシュのデータを、いつ書き込み、いつまで保持しますか？', 'When is data written to the cache, and how long is it kept?'),
      options: [
        {
          id: 'lazy-nottl',
          name: L('遅延読み込みのみ（TTL なし）', 'Lazy loading only (no TTL)'),
          short: L('遅延読み込み\n（TTL なし）', 'Lazy loading\n(no TTL)'),
          desc: L('キャッシュにないときだけデータベースから読み取り、その結果をキャッシュに書き込みます。有効期限は付けません。', 'Data is read from the database only on a cache miss and then written to the cache. No expiry is set.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'lazy-ttl',
          name: L('遅延読み込み ＋ TTL', 'Lazy loading + TTL'),
          short: L('遅延読み込み\n＋ TTL', 'Lazy loading\n+ TTL'),
          desc: L('遅延読み込みに加えて、キャッシュに書き込むデータに有効期限（TTL）を付けます。', 'Lazy loading, plus a time to live (TTL) on everything written to the cache.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: false, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'writethrough',
          name: L('ライトスルー ＋ 遅延読み込み ＋ TTL', 'Write-through + lazy loading + TTL'),
          short: L('ライトスルー\n＋ TTL', 'Write-through\n+ TTL'),
          desc: L('データベースへ書き込むたびに、キャッシュのデータも更新します。遅延読み込みと TTL も併用します。', 'Every write to the database also updates the cache. Lazy loading and a TTL are used as well.'),
          glyph: 'config',
          attrs: { cacheEffective: true, freshOnWrite: true, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'read', kind: 'request', label: L('読み取り', 'Reads'), path: ['users', 'app', 'cache', 'db'], roles: ['active', 'replica'] },
  ],
  baseline: {
    rules: [
      RH_STRATEGY_UNUSED,
      { slot: 'cache', when: { option: 'elasticache' }, pass: { read: 0.15 }, stop: 'hit' },
      { slot: 'cache', when: { option: 'dax' }, badge: RH_BADGE_DAX },
    ],
  },
  requirements: [
    {
      id: 'served',
      pillar: 'reliability',
      text: L('読み取りが 8 倍になっても、エラーにせず処理する', 'Serve reads without errors when they grow eight-fold'),
      check: { event: 'surge', flow: 'read', min: 0.99 },
      pass: L('8 倍の読み取りを、取りこぼさずに処理できました。', 'Eight times the reads were served without dropping any.'),
      fail: L('8 倍の読み取りを処理しきれませんでした。データベースに届く読み取りを減らすか、読み取りを処理できるノードを増やす必要があります。', 'Eight times the reads could not be served. Either fewer reads must reach the database or more nodes must be able to serve them.'),
    },
    {
      id: 'fast',
      pillar: 'performance',
      text: L('読み取りが増えても、応答時間を「速い」に保つ', 'Keep the response time "fast" as reads grow'),
      check: { event: 'surge', flow: 'read', min: 0.99, maxLatency: 0 },
      pass: L('よく読まれるデータをメモリから返し、応答時間を保てました。', 'Frequently read data was returned from memory and the response time held.'),
      fail: L('読み取りが増えると、応答時間を保てませんでした。同じ問い合わせを毎回データベースで実行しない仕組みが必要です。', 'The response time did not hold as reads grew. The same query must not run against the database every time.'),
    },
    {
      id: 'fresh',
      pillar: 'reliability',
      text: L('価格を更新したら、古い価格を返さない', 'After a price change, never return the old price'),
      check: { event: 'price-update', flow: 'read', step: 'overall', min: 0.95 },
      pass: L('価格を更新したあと、古い価格は返されませんでした。', 'No old price was returned after the update.'),
      fail: L('価格を更新したあとも、古い価格が返されました。', 'Old prices were still returned after the update.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える', 'Keep the cost index at 3 or below'),
      check: { metric: 'cost', max: 3 },
      pass: L('コスト指数を目安の範囲に収めました。', 'The cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。データベースを大きくしたり増やしたりする前に、データベースに届く読み取りそのものを減らせないか検討します。', 'The cost index is over the target. Before making the database bigger or adding more of them, consider whether fewer reads could reach it in the first place.'),
    },
  ],
  events: [
    {
      id: 'surge',
      icon: 'surge',
      title: L('テレビで紹介：読み取りが 8 倍に', 'Featured on TV: reads grow eight-fold'),
      desc: L('番組で商品が紹介され、同じ商品ページへの読み取りが通常の 8 倍に増えました。', 'A TV programme featured the product, and reads of the same product pages rose to eight times normal.'),
      load: { read: 8 },
      rules: [
        RH_STRATEGY_UNUSED,
        {
          slot: 'cache',
          when: { option: 'elasticache' },
          verdict: 'good',
          pass: { read: 0.15 },
          stop: 'hit',
          why: L(
            'よく読まれるデータをインメモリのキャッシュから返したので、データベースまで届く読み取りは大きく減りました。同じ問い合わせを、毎回データベースで実行する必要がなくなります。',
            'Frequently read data came straight from the in-memory cache, so far fewer reads reached the database. The same query no longer has to run against the database every time.',
          ),
        },
        { slot: 'cache', when: { all: [{ option: 'dax' }, { slot: 'db', option: ['single', 'multi-az'] }] }, badge: RH_BADGE_DAX },
        { slot: 'cache', when: { option: 'dax' }, verdict: 'bad', badge: RH_BADGE_DAX, why: RH_WHY_DAX },
        { slot: 'db', when: RH_CACHED },
        {
          slot: 'db',
          when: { all: [{ slot: 'cache', option: 'dax' }, { option: ['single', 'multi-az'] }] },
          blame: 'cache',
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            'DAX（DynamoDB Accelerator）は、DynamoDB と互換性のある、DynamoDB のためのキャッシュサービスです。Amazon RDS の読み取りはキャッシュできないため、読み取りはすべてデータベースに届き、処理しきれなくなりました。',
            'DAX (DynamoDB Accelerator) is a DynamoDB-compatible caching service, built for DynamoDB. It cannot cache reads of Amazon RDS, so every read reached the database, which could not keep up.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'replicas' },
          verdict: 'warn',
          latency: 1,
          why: L(
            'リードレプリカへ読み取りを分散して、8 倍の読み取りを処理できました。ただし、同じ問い合わせを毎回データベースで実行するため、メモリから返すキャッシュほど速くは応答できません。',
            'Spreading reads over the read replicas served eight times the load. The same query still runs against a database every time, though, so responses are not as fast as from an in-memory cache.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'scale-up' },
          verdict: 'warn',
          latency: 1,
          why: L(
            '大きなインスタンスクラスに変更したので、8 倍の読み取りを処理しきれました。ただし、ピークに合わせた大きさのインスタンスを常時動かすことになり、同じ問い合わせを毎回データベースで実行する点も変わりません。',
            'The larger instance class served eight times the reads. It means running an instance sized for the peak all the time, though, and the same query still runs against the database every time.',
          ),
        },
        {
          slot: 'db',
          when: { option: 'multi-az' },
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            'マルチ AZ 配置（DB インスタンスデプロイ）のスタンバイは、読み取りを処理できません。可用性を高めるための構成であり、読み取りの性能は上がりません。プライマリに読み取りが集中し、処理しきれなくなりました。',
            'The standby of a Multi-AZ DB instance deployment cannot serve reads. It is there for availability and does nothing for read performance. All reads landed on the primary, which could not keep up.',
          ),
        },
        {
          slot: 'db',
          verdict: 'bad',
          pass: { read: 0.35 },
          stop: 'throttle',
          latency: 3,
          units: { p: 'overload' },
          why: L(
            '同じデータの読み取りが、すべて 1 台のデータベースに届き、処理しきれなくなりました。',
            'Every read of the same data reached the one database, which could not keep up.',
          ),
        },
      ],
    },
    {
      id: 'price-update',
      icon: 'update',
      title: L('セール価格に更新', 'Prices change for a sale'),
      desc: L('商品の価格をデータベースで更新しました。ページには、すぐに新しい価格が表示される必要があります。', 'Product prices were updated in the database. Pages have to show the new prices right away.'),
      rules: [
        RH_STRATEGY_UNUSED,
        {
          slot: 'strategy',
          at: 'cache',
          when: { option: 'lazy-nottl' },
          verdict: 'bad',
          pass: { read: 0.15 },
          stop: 'stale',
          badge: RH_BADGE_STALE,
          why: L(
            '遅延読み込みだけでは、データベースのデータが変わっても、キャッシュは更新されません。TTL もないため、キャッシュに残っている古い価格が返り続けます。',
            'With lazy loading alone, the cache is not updated when data changes in the database. With no TTL either, the old prices left in the cache keep being returned.',
          ),
        },
        {
          slot: 'strategy',
          at: 'cache',
          when: { option: 'lazy-ttl' },
          verdict: 'bad',
          impact: { pass: { read: 0.15 }, stop: 'stale', badge: RH_BADGE_STALE },
          settled: { pass: { read: 0.15 }, stop: 'hit', badge: L('TTL 切れで読み直し', 'Reloaded after TTL') },
          why: L(
            'TTL を付けたので、古い価格は有効期限が切れた時点で読み直されました。ただし、期限が切れるまでの間は、古い価格が返り続けます。TTL は古いデータが残る時間に上限を設けますが、更新をすぐには反映しません。',
            'Thanks to the TTL, the old prices were reloaded once they expired. Until then, though, the old prices kept being returned. A TTL puts a limit on how long stale data survives; it does not apply an update at once.',
          ),
        },
        {
          slot: 'strategy',
          at: 'cache',
          verdict: 'good',
          pass: { read: 0.15 },
          stop: 'hit',
          why: L(
            'データベースへ書き込むたびにキャッシュも更新する（ライトスルー）ので、キャッシュのデータは常に最新です。遅延読み込みと TTL を組み合わせて、空のノードや、読まれなくなったデータにも備えます。',
            'Every write to the database also updates the cache (write-through), so the data in the cache is always current. Lazy loading and a TTL are combined with it to cover empty nodes and data nobody reads any more.',
          ),
        },
        { slot: 'cache', when: { option: 'dax' }, badge: RH_BADGE_DAX },
        {
          slot: 'db',
          when: { option: 'replicas' },
          verdict: 'warn',
          why: L(
            'リードレプリカへのレプリケーションは非同期のため、更新の直後は、レプリカから古い価格が返ることがあります（結果整合性）。',
            'Replication to read replicas is asynchronous, so right after an update a replica can still return the old price (eventual consistency).',
          ),
        },
      ],
    },
  ],
  solution: { cache: 'elasticache', db: 'single', strategy: 'writethrough' },
  traps: [
    { pick: { cache: 'dax' }, fails: 'fast' },
    { pick: { cache: 'none', db: 'multi-az' }, fails: 'served' },
    { pick: { cache: 'none', db: 'replicas' }, fails: 'fast' },
    { pick: { strategy: 'lazy-nottl' }, fails: 'fresh' },
    { pick: { strategy: 'lazy-ttl' }, fails: 'fresh' },
    { pick: { db: 'scale-up' }, fails: 'cost' },
  ],
  learnMore: [
    {
      title: L('ElastiCache のキャッシュ戦略', 'Caching strategies for ElastiCache'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonElastiCache/latest/dg/Strategies.html', 'https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html'),
    },
    {
      title: L('Amazon RDS のリードレプリカ', 'Amazon RDS read replicas'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/USER_ReadRepl.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html'),
    },
    {
      title: L('Amazon RDS のマルチ AZ DB インスタンスデプロイ', 'Multi-AZ DB instance deployments for Amazon RDS'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html'),
    },
    {
      title: L('DynamoDB Accelerator（DAX）', 'DynamoDB Accelerator (DAX)'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/DAX.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html'),
    },
  ],
};
