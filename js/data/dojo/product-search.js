/** Typo-tolerant search next to a DynamoDB catalogue. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const PS_ENGINE = { slot: 'where', option: 'opensearch' };
const PS_SCAN = { slot: 'where', option: 'scan' };
/** Without a separate search index there is nothing to keep in sync: draw that slot dimmed. */
const PS_SYNC_UNUSED = { slot: 'sync', when: { not: PS_ENGINE }, units: { s: 'bypass' } };

export const scenario = {
  id: 'product-search',
  genre: 'db',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'dea-c01'],
  title: L('打ち間違えても見つかる商品検索', 'Product search that forgives typos'),
  brief: L(
    '通販サイトの商品 50 万点を、プロビジョンドモードの DynamoDB テーブルに置いています。商品の表示や注文は商品 ID で読み書きするので、速くて安定しています。ここに、商品名や説明文の言葉で探せて、少し打ち間違えても見つかる検索を加えます。値下げは数分以内に検索結果へ反映し、在庫より多く売らない設計を選んでください。',
    'An online shop keeps 500,000 products in a DynamoDB table in provisioned mode. Product pages and orders read and write by product ID, which is fast and steady. Now you add a search over words in names and descriptions that still finds products when a word is slightly misspelled. Choose a design that shows price cuts in the results within minutes and never sells more than the stock.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Database Blog（英語）', 'AWS Database Blog'),
    title: L(
      'Implementing search on Amazon DynamoDB data using zero-ETL integration with Amazon OpenSearch service',
      'Implementing search on Amazon DynamoDB data using zero-ETL integration with Amazon OpenSearch service',
    ),
    url: L(
      'https://aws.amazon.com/blogs/database/implementing-search-on-amazon-dynamodb-data-using-zero-etl-integration-with-amazon-opensearch-service/',
      'https://aws.amazon.com/blogs/database/implementing-search-on-amazon-dynamodb-data-using-zero-etl-integration-with-amazon-opensearch-service/',
    ),
    note: L(
      'DynamoDB を商品データの置き場所にしたまま、変更を OpenSearch Service へ流して検索させる構成をもとにしました。注文時の在庫の確かめ方と、ほかの案との比較は、DynamoDB などのドキュメントをもとに加えました。出来事と数値は当サイトの創作です。',
      'Based on the design that keeps DynamoDB as the home of the product data and streams changes to OpenSearch Service for search. How an order checks the stock and the comparison with other options are our additions, based on the documentation of DynamoDB and other services. The events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'staff', layer: 0, lane: 2, glyph: 'users', label: L('店舗の担当者', 'Shop staff'), short: L('店舗の\n担当者', 'Shop\nstaff') },
    { id: 'app', layer: 1, lane: 1, glyph: 'function', label: L('サイトの API', 'Shop API') },
    { id: 'where-node', layer: 2, lane: 0, slot: 'where', unit: 'w' },
    { id: 'stock-node', layer: 2, lane: 1, slot: 'stock', unit: 'c' },
    { id: 'sync-node', layer: 3, lane: 0, slot: 'sync', unit: 's' },
    { id: 'table', layer: 3, lane: 1, glyph: 'database', label: L('DynamoDB の商品テーブル', 'DynamoDB product table'), short: L('DynamoDB\n商品', 'DynamoDB\nproducts') },
  ],
  links: [
    { from: 'where-node', to: 'table', style: 'aux', when: { not: PS_ENGINE } },
    { from: 'sync-node', to: 'where-node', style: 'replication', when: PS_ENGINE },
  ],
  slots: [
    {
      id: 'where',
      label: L('検索する場所', 'Where to search'),
      ask: L('商品名や説明文の言葉での検索を、どこで行いますか？', 'What runs the search over names and descriptions?'),
      options: [
        {
          id: 'scan',
          name: L('DynamoDB の Scan とフィルター式', 'DynamoDB Scan with a filter expression'),
          short: L('Scan ＋\nフィルター', 'Scan +\nfilter'),
          desc: L('商品テーブルを Scan し、contains で言葉を含む商品だけを返します。', 'Scans the product table and returns only the products that contain the word.'),
          glyph: 'database',
          attrs: { cost: 3, ops: 0 },
          units: { w: 'active' },
        },
        {
          id: 'opensearch',
          name: L('Amazon OpenSearch Service', 'Amazon OpenSearch Service'),
          short: L('OpenSearch\nService', 'OpenSearch\nService'),
          desc: L('検索用に商品データの写しを持ち、全文検索をそこで行います。', 'Holds a copy of the product data for searching and runs full-text queries on it.'),
          glyph: 'search',
          attrs: { managed: true, cost: 2, ops: 1 },
          units: { w: 'active' },
        },
        {
          id: 'gsi',
          name: L('検索する項目ごとのグローバルセカンダリインデックス', 'A global secondary index per searched attribute'),
          short: L('項目ごとの\nGSI', 'GSI per\nattribute'),
          desc: L('分類やブランドなどの項目ごとに GSI を作り、商品名をソートキーにして Query します。', 'Creates a GSI for category, brand and so on, with the product name as the sort key, and runs Query on it.'),
          glyph: 'database',
          attrs: { cost: 2, ops: 1 },
          units: { w: 'active' },
        },
      ],
    },
    {
      id: 'sync',
      label: L('検索用データへの反映', 'Feeding the search data'),
      ask: L('商品の変更を、検索用のデータへどう反映しますか？', 'How do product changes reach the search data?'),
      options: [
        {
          id: 'dual',
          name: L('アプリが DynamoDB と検索用の両方へ書く', 'The application writes to both stores'),
          short: L('アプリが\n両方へ', 'App writes\nboth'),
          desc: L('商品を更新する処理が、DynamoDB に書いたあと、同じ内容を検索用のデータにも書きます。', 'The code that updates a product writes to DynamoDB and then writes the same change to the search data.'),
          glyph: 'function',
          attrs: { cost: 0, ops: 2 },
          units: { s: 'active' },
        },
        {
          id: 'nightly',
          name: L('S3 へのエクスポートから毎晩作り直す', 'Rebuild nightly from an S3 export'),
          short: L('毎晩\n入れ直し', 'Nightly\nreload'),
          desc: L('夜間にテーブルを Amazon S3 へエクスポートし、検索用のデータを作り直します。', 'Each night the table is exported to Amazon S3 and the search data is rebuilt.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'zero-etl',
          name: L('DynamoDB の zero-ETL 統合', 'DynamoDB zero-ETL integration'),
          short: L('zero-ETL\n統合', 'Zero-ETL'),
          desc: L('OpenSearch Ingestion のパイプラインが既存のデータを取り込み、その後は DynamoDB Streams の変更を反映します。', 'An OpenSearch Ingestion pipeline loads the existing data, then applies the changes from DynamoDB Streams.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'stock',
      label: L('注文時の在庫の確認', 'Stock check at order time'),
      ask: L('注文を受けるとき、在庫を何で確かめますか？', 'What does an order use to check the stock?'),
      options: [
        {
          id: 'result',
          name: L('検索結果に含まれる在庫数', 'The stock count in the search result'),
          short: L('検索結果の\n在庫数', 'Count in\nresults'),
          desc: L('画面に出した検索結果の在庫数が 1 以上なら注文を受け、DynamoDB の在庫を減らします。', 'If the search result on the screen shows one or more, the order is accepted and the stock in DynamoDB is reduced.'),
          glyph: 'search',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'condition',
          name: L('DynamoDB の条件付き書き込み', 'A conditional write in DynamoDB'),
          short: L('条件付き\n書き込み', 'Conditional\nwrite'),
          desc: L('「在庫が 1 以上なら 1 減らす」という条件を付けて、商品の項目を更新します。', 'Updates the product item with a condition: take one away only if the stock is at least one.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'cache',
          name: L('Amazon ElastiCache に置いた在庫数', 'The stock count in Amazon ElastiCache'),
          short: L('キャッシュの\n在庫数', 'Count in\nthe cache'),
          desc: L('在庫数を短い有効期限付きでキャッシュし、1 以上なら注文を受けて、DynamoDB の在庫を減らします。', 'The count is cached with a short expiry. If it is at least one, the order is accepted and the stock in DynamoDB is reduced.'),
          glyph: 'cache',
          attrs: { cost: 1, ops: 1 },
          units: { c: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'search', kind: 'request', label: L('検索', 'Searches'), path: ['users', 'app', 'where'] },
    { id: 'order', kind: 'request', label: L('注文', 'Orders'), path: ['users', 'app', 'stock', 'table'], base: 0.3 },
    { id: 'reflect', kind: 'request', label: L('値下げの反映', 'Price cuts to reflect'), path: ['staff', 'app', 'table', 'sync', 'where'], base: 0, count: false },
  ],
  baseline: {
    rules: [PS_SYNC_UNUSED],
  },
  requirements: [
    {
      id: 'find',
      pillar: 'performance',
      text: L('言葉で探せて、少し打ち間違えても商品が見つかる', 'Find products by words, even slightly misspelled ones'),
      check: { event: 'typos', flow: 'search', min: 0.95 },
      pass: L('打ち間違いを含む検索でも、目当ての商品が見つかりました。', 'Searches with typos still found the right products.'),
      fail: L('言葉での検索や打ち間違いに対応できず、多くの検索が空振りかエラーになりました。', 'The design could not handle word search or typos, and many searches came back empty or failed.'),
    },
    {
      id: 'isolate',
      pillar: 'reliability',
      text: L('検索が増えても、注文を受け付け続ける', 'Keep taking orders while searches increase'),
      check: { event: 'typos', flow: 'order', min: 0.95 },
      pass: L('検索の負荷は、注文が使うテーブルに影響しませんでした。', 'The search load did not affect the table that orders use.'),
      fail: L('検索がテーブルの容量を使い、注文まで失敗しました。', 'Searches used up the capacity of the table, and orders failed too.'),
    },
    {
      id: 'fresh',
      pillar: 'operations',
      text: L('値下げを数分以内に、漏れなく検索結果へ反映する', 'Show every price cut in the results within minutes'),
      check: { event: 'price-cut', flow: 'reflect', min: 0.99 },
      pass: L('値下げは、すべて検索結果に反映されました。', 'Every price cut showed up in the search results.'),
      fail: L('古い価格のままの商品が、検索結果に残りました。', 'Some products kept their old price in the search results.'),
    },
    {
      id: 'oversell',
      pillar: 'reliability',
      text: L('同時に注文が来ても、在庫より多く売らない', 'Never sell more than the stock, even with simultaneous orders'),
      check: { event: 'last-one', slot: 'stock' },
      pass: L('最後の 1 点は 1 人にだけ売れ、ほかの注文は在庫切れとして断りました。', 'The last item went to one buyer, and the other orders were told it was sold out.'),
      fail: L('古い在庫数を信じて、1 点しかない商品を複数の人に売りました。', 'The design trusted an old count and sold a single item to several people.'),
    },
  ],
  events: [
    {
      id: 'typos',
      icon: 'surge',
      title: L('テレビで紹介され、うろ覚えの検索が増える', 'A TV mention brings half-remembered searches'),
      desc: L('商品が番組で紹介され、検索が 4 倍に増えました。「ワイヤレスイヤホン」を「ワイアレスイヤホン」と打つような検索が多く混ざっています。', 'A programme featured one of the products and searches quadrupled. Many of them are misspelled, such as "wireles earphones" for "wireless earphones".'),
      load: { search: 4 },
      rules: [
        PS_SYNC_UNUSED,
        {
          slot: 'where',
          when: { option: 'scan' },
          verdict: 'bad',
          pass: { search: 0.2 },
          stop: 'throttle',
          nodes: { table: 'overload' },
          badge: L('全件を読む', 'Reads it all'),
          why: L(
            'Scan はテーブルの全項目を読み、フィルター式はその後で適用されます。結果が 1 件でも、読み取り容量は読んだ分だけ使います。contains は文字列の一致しか見ないので、打ち間違いも見つけられません。',
            'Scan reads every item in the table and applies the filter expression afterwards. Even one result costs the read capacity of everything that was read. And contains only matches the exact string, so a typo finds nothing.',
          ),
        },
        {
          slot: 'where',
          when: { option: 'gsi' },
          verdict: 'bad',
          pass: { search: 0.3 },
          badge: L('見つからない', 'No match'),
          why: L(
            'Query では、パーティションキーに完全に一致する値が必要で、ソートキーに使える文字の条件は前方一致までです。説明文の途中の言葉や打ち間違いは見つかりません。GSI が向くのは、分類やブランドのように決まった値で絞り込む検索です。',
            'A Query needs an exact value for the partition key, and the most a sort key offers for text is a prefix match. Words inside a description and typos are not found. A GSI suits lookups by a fixed value, such as a category or a brand.',
          ),
        },
        {
          slot: 'where',
          verdict: 'good',
          badge: L('あいまい検索', 'Fuzzy match'),
          why: L(
            'OpenSearch Service は文章を言葉に分けて索引を作るので、説明文の中の言葉でも探せます。あいまい検索を使えば、打ち間違いに近い言葉も見つかります。検索は別のサービスで動くため、商品テーブルの容量を使いません。',
            'OpenSearch Service breaks text into words and indexes them, so words inside a description can be found. Fuzzy queries also match words close to a misspelled one. Search runs in a separate service and uses none of the product table\'s capacity.',
          ),
        },
        {
          slot: 'stock',
          when: PS_SCAN,
          at: 'stock',
          blame: 'where',
          verdict: 'bad',
          pass: { order: 0.4 },
          stop: 'throttle',
          why: L(
            '大きなテーブルの Scan は、プロビジョニングした読み取り容量を使い切ることがあります。注文の前に同じテーブルから商品を読む処理までスロットリングされ、購入に進めない人が出ました。',
            'Scanning a large table can use up its provisioned read capacity. Reading the product before an order goes to the same table, so it was throttled too and some buyers could not go on.',
          ),
        },
      ],
    },
    {
      id: 'price-cut',
      icon: 'update',
      title: L('500 点を値下げする途中で、通信が数分乱れる', 'A network fault in the middle of 500 price cuts'),
      desc: L('夕方のタイムセールで 500 点を値下げしました。更新の途中の数分間、検索用のデータへの書き込みが失敗し続けました。', 'An evening sale cuts the price of 500 products. For a few minutes during the update, writes to the search data keep failing.'),
      load: { reflect: 0.5 },
      rules: [
        {
          slot: 'sync',
          when: { not: PS_ENGINE },
          units: { s: 'bypass' },
          verdict: 'warn',
          why: L(
            'DynamoDB のデータをそのまま検索しているので、写しへの反映は要りません。ただし、言葉で探す検索には向きません。',
            'The search reads DynamoDB\'s own data, so there is no copy to update. It is not suited to searching by words, though.',
          ),
        },
        {
          slot: 'sync',
          when: { option: 'dual' },
          verdict: 'bad',
          pass: { reflect: 0.7 },
          stop: 'stale',
          badge: L('一部が古い', 'Partly stale'),
          why: L(
            '2 つの保存先への書き込みは別々の操作なので、片方だけ失敗することがあります。DynamoDB にだけ書けた商品は、検索結果に古い価格のまま残りました（二重書き込みの問題）。再試行の途中でアプリが止まっても、同じずれが起きます。',
            'Writes to two stores are separate operations, and one of them can fail alone. Where only the DynamoDB write succeeded, the search result kept the old price (the dual-write problem). The same gap appears if the application stops in the middle of a retry.',
          ),
        },
        {
          slot: 'sync',
          when: { option: 'nightly' },
          verdict: 'bad',
          pass: { reflect: 0 },
          stop: 'stale',
          badge: L('昨夜のまま', 'From last night'),
          why: L(
            '検索用のデータは、次に入れ直すまで昨夜の内容のままです。値下げが検索結果に出るのは、セールが終わった後になりました。',
            'The search data stays as it was last night until the next reload. The price cuts appeared in the results after the sale was over.',
          ),
        },
        {
          slot: 'sync',
          verdict: 'good',
          impact: { pass: { reflect: 0.5 }, stop: 'queue', badge: L('変更を保持中', 'Changes held') },
          settled: { badge: L('追いついた', 'Caught up') },
          why: L(
            'アプリは DynamoDB にだけ書き、変更は DynamoDB Streams に残ります。パイプラインがそこから読んで反映するので、書き込みに失敗した間の変更も、後から追いつきました。反映はほぼリアルタイムですが、少し遅れます。ただし、中断が 24 時間を超えると変更を失うことがあります。',
            'The application writes only to DynamoDB, and the changes are kept in DynamoDB Streams. The pipeline reads them from there, so changes made while writes were failing were applied afterwards. Updates are near real time, with a short delay. An interruption of more than 24 hours can lose changes.',
          ),
        },
      ],
    },
    {
      id: 'last-one',
      icon: 'surge',
      title: L('残り 1 点の商品に、注文が同時に届く', 'Several orders at once for the last item'),
      desc: L('番組で紹介された商品が残り 1 点になり、数人がほぼ同時に注文ボタンを押しました。', 'One unit of the featured product is left, and several people press the order button at almost the same time.'),
      load: { order: 1 },
      rules: [
        PS_SYNC_UNUSED,
        {
          slot: 'stock',
          when: { option: 'result' },
          verdict: 'bad',
          pass: { order: 0.4 },
          stop: 'stale',
          badge: L('古い在庫数', 'Old count'),
          why: L(
            '検索結果の在庫数は、検索した時点の写しです。画面を見ている間に売れても変わらないので、全員が「残り 1 点」を信じて注文し、売りすぎました。検索結果は探すために使い、注文は元のデータで確かめます。',
            'The count in a search result is a copy from the moment of the search. It does not change when the item sells while the page is open, so everyone saw one left and the shop oversold. Use the results for finding products and the original data for orders.',
          ),
        },
        {
          slot: 'stock',
          when: { option: 'cache' },
          verdict: 'bad',
          pass: { order: 0.4 },
          stop: 'stale',
          badge: L('古い在庫数', 'Old count'),
          why: L(
            '有効期限が短くても、キャッシュの値が古い時間はあります。同時に届いた注文は、どれも同じ「残り 1 点」を読んで受け付けられました。キャッシュは表示を速くするもので、在庫の最終確認には使えません。',
            'However short the expiry, a cached value is out of date for some of the time. Orders arriving together all read the same one left and were accepted. A cache speeds up display; it cannot make the final decision on stock.',
          ),
        },
        {
          slot: 'stock',
          verdict: 'good',
          badge: L('1 人だけ成功', 'One succeeds'),
          why: L(
            '条件付き書き込みでは、DynamoDB が条件の確認と更新をまとめて行います。最初の注文が在庫を 0 にすると、次からの注文は条件に合わずに失敗するので、在庫切れと答えられました。',
            'With a conditional write, DynamoDB checks the condition and applies the update as one step. Once the first order took the stock to zero, the others failed the condition and were told it was sold out.',
          ),
        },
      ],
    },
  ],
  solution: { where: 'opensearch', sync: 'zero-etl', stock: 'condition' },
  traps: [
    { pick: { where: 'scan' }, fails: 'find' },
    { pick: { where: 'scan' }, fails: 'isolate' },
    { pick: { where: 'gsi' }, fails: 'find' },
    { pick: { sync: 'dual' }, fails: 'fresh' },
    { pick: { sync: 'nightly' }, fails: 'fresh' },
    { pick: { stock: 'result' }, fails: 'oversell' },
    { pick: { stock: 'cache' }, fails: 'oversell' },
  ],
  learnMore: [
    {
      title: L('DynamoDB と Amazon OpenSearch Service のゼロ ETL 統合', 'DynamoDB zero-ETL integration with Amazon OpenSearch Service'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/OpenSearchIngestionForDynamoDB.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/OpenSearchIngestionForDynamoDB.html'),
    },
    {
      title: L('DynamoDB でのデータのクエリとスキャンのベストプラクティス', 'Best practices for querying and scanning data in DynamoDB'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/bp-query-scan.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-query-scan.html'),
    },
    {
      title: L('CQRS パターン', 'CQRS pattern'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/modernization-data-persistence/cqrs-pattern.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-data-persistence/cqrs-pattern.html'),
    },
  ],
};
