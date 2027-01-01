/** A stream in front of an on-premises stock database. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const CP_STREAM = { slot: 'gate', option: 'stream' };
const CP_SEPARATE = { slot: 'hot', option: 'separate' };
/** Without a stream there is nothing to divide: draw that choice dimmed. */
const CP_HOT_UNUSED = { slot: 'hot', when: { not: CP_STREAM }, units: { h: 'idle' } };
/** With a stream of their own, popular items no longer go through the shared one. */
const CP_ROUTE = { slot: 'gate', when: { all: [CP_STREAM, CP_SEPARATE] }, serve: { hot: [] } };

const CP_WHY_STREAM = L(
  'Web サーバーは投入をストリームに書くだけで、急増はストリームが受け止めました。レコードは保持期間の間残り、ワーカーは DB が耐えられる速さで取り出します。利用者には受付番号を返し、画面から処理の結果を問い合わせます。',
  'The web servers only write each request to the stream, which absorbed the surge. Records stay there for the retention period, and the workers take them at a pace the database can bear. The user gets a receipt number, and the page asks for the result.',
);

export const scenario = {
  id: 'cart-peak',
  genre: 'migrate',
  level: 'professional',
  exams: ['sap-c03', 'saa-c03', 'dva-c03'],
  title: L('セールで詰まるカート投入', 'Add-to-cart that jams during a sale'),
  brief: L(
    '通販サイトを段階的に AWS へ移しています。Web サーバーは移しましたが、在庫は社内のデータベースにあり、ほかのシステムも使うため、今年は変えられません。セールが始まると人気商品の「カートに入れる」が集中し、データベースが高負荷になってエラーが出ます。データベースを変えずに、投入を受け止める設計を選んでください。結果を画面に出すまで、数秒待たせてもかまいません。',
    'An online shop is moving to AWS step by step. The web servers have moved, but the stock is still in an on-premises database that other systems use, and it cannot change this year. When a sale starts, everyone adds the popular items to their carts, the database overloads and errors appear. Choose a design that absorbs the rush without changing the database. Users may wait a few seconds for the result.',
  ),
  source: {
    kind: 'case',
    site: L('Amazon Web Services ブログ', 'AWS Database Blog'),
    title: L('ZOZOTOWN のショッピングカート移行プロジェクトを支えた Amazon DynamoDB', 'How Amazon DynamoDB supported ZOZOTOWN\'s shopping cart migration project'),
    url: L(
      'https://aws.amazon.com/jp/blogs/news/how-amazon-dynamodb-supported-zozotowns-shopping-cart-migration-project/',
      'https://aws.amazon.com/blogs/database/how-amazon-dynamodb-supported-zozotowns-shopping-cart-migration-project/',
    ),
    note: L(
      'オンプレミスの DB の前に Kinesis Data Streams を置き、人気商品のストリームを分け、DynamoDB の条件付き書き込みで重複した処理を防いだ事例です。商品 ID でシャードに分ける設定と、ほかの案との比較は、AWS のドキュメントをもとに加えました。出来事と数値は当サイトの創作です。',
      'In this case, Kinesis Data Streams was placed in front of an on-premises database, popular items got a stream of their own, and DynamoDB conditional writes prevented duplicate processing. Using the product ID as the partition key and the comparison with other options are our additions, based on AWS documentation. The events and numbers are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'aws', kind: 'plain', label: L('AWS', 'AWS'), layers: [1, 3], lanes: [0, 2] },
    { id: 'office', kind: 'plain', label: L('オンプレミス', 'On premises'), layers: [4, 4], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'fans', layer: 0, lane: 0, glyph: 'users', label: L('人気商品を買う人', 'Buyers of popular items'), short: L('人気商品を\n買う人', 'Popular\nitems') },
    { id: 'others', layer: 0, lane: 2, glyph: 'users', label: L('ほかの商品を買う人', 'Buyers of other items'), short: L('ほかの商品\nを買う人', 'Other\nitems') },
    { id: 'web', layer: 1, lane: 1, glyph: 'compute', label: L('Web サーバー', 'Web servers'), zone: 'aws' },
    { id: 'hot-node', layer: 2, lane: 0, slot: 'hot', unit: 'h', zone: 'aws' },
    { id: 'gate-node', layer: 2, lane: 1, slot: 'gate', unit: 'g', zone: 'aws' },
    { id: 'dup-node', layer: 3, lane: 1, slot: 'dup', unit: 'd', zone: 'aws' },
    { id: 'db', layer: 4, lane: 1, glyph: 'onprem', label: L('在庫データベース', 'Stock database'), short: L('在庫 DB', 'Stock DB'), zone: 'office' },
  ],
  links: [
    { from: 'hot-node', to: 'gate-node', style: 'aux', when: { all: [CP_STREAM, { not: CP_SEPARATE }] } },
  ],
  slots: [
    {
      id: 'gate',
      label: L('受付と DB の間', 'Between intake and database'),
      ask: L('カートに入れる要求を、DB へどう渡しますか？', 'How do add-to-cart requests reach the database?'),
      options: [
        {
          id: 'direct',
          name: L('Web サーバーから DB を直接呼ぶ', 'Web servers call the database directly'),
          short: L('直接\n呼び出し', 'Direct\ncall'),
          desc: L('要求のたびに DB の在庫処理を呼び、終わるのを待って結果を返します。失敗したら間隔を空けて再試行します。', 'Every request calls the stock procedure in the database, waits for it and returns the result. Failures are retried after a pause.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'bypass' },
        },
        {
          id: 'more-web',
          name: L('Web サーバーを Auto Scaling で増やす', 'Add web servers with Auto Scaling'),
          short: L('直接 ＋\nWeb 増設', 'Direct +\nmore web'),
          desc: L('負荷に応じて Web サーバーの台数を増やし、各サーバーが DB を直接呼びます。', 'The number of web servers follows the load, and each one calls the database directly.'),
          glyph: 'compute',
          attrs: { autoScaling: true, cost: 2, ops: 0 },
          units: { g: 'bypass' },
        },
        {
          id: 'stream',
          name: L('Amazon Kinesis Data Streams とワーカー', 'Amazon Kinesis Data Streams and workers'),
          short: L('ストリーム\n＋ワーカー', 'Stream +\nworkers'),
          desc: L('商品 ID をパーティションキーにしてストリームへ書き、ワーカーが決めた速さで取り出して DB を呼びます。', 'Requests are written to a stream with the product ID as the partition key. Workers read them at a set pace and call the database.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { g: 'active' },
        },
      ],
    },
    {
      id: 'hot',
      label: L('人気商品の扱い', 'Popular items'),
      ask: L('要求が集中する人気商品を、ストリームでどう扱いますか？', 'How does the stream deal with items that everyone wants?'),
      options: [
        {
          id: 'shards',
          name: L('同じストリームのシャードを増やす', 'Add shards to the same stream'),
          short: L('シャードを\n追加', 'More\nshards'),
          desc: L('全商品を 1 つのストリームで受け、セールの前にシャードの数を増やします。', 'All items share one stream, and the number of shards is raised before the sale.'),
          glyph: 'config',
          attrs: { cost: 2, ops: 1 },
          units: { h: 'idle' },
        },
        {
          id: 'separate',
          name: L('人気商品を別のストリームに分ける', 'Put popular items on a separate stream'),
          short: L('人気商品の\nストリーム', 'Popular-item\nstream'),
          desc: L('人気商品の一覧を DynamoDB に置き、Web サーバーが送り先のストリームを選びます。ワーカーもストリームごとに分けます。', 'A list of popular items is kept in DynamoDB, and the web servers pick the stream from it. Each stream has its own workers.'),
          glyph: 'stream',
          attrs: { cost: 1, ops: 1 },
          units: { h: 'active' },
        },
        {
          id: 'same',
          name: L('全商品を同じストリームで受ける', 'Keep all items on one stream'),
          short: L('1 つの\nストリーム', 'One\nstream'),
          desc: L('商品を区別せず、届いた順に 1 つのストリームへ書きます。', 'Items are not told apart; everything is written to one stream as it arrives.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { h: 'idle' },
        },
      ],
    },
    {
      id: 'dup',
      label: L('2 回届いたときの処理', 'When a request arrives twice'),
      ask: L('同じ要求が 2 回届いたとき、どう防ぎますか？', 'What happens when the same request arrives twice?'),
      options: [
        {
          id: 'conditional',
          name: L('条件付き書き込みで状態を変えてから実行する', 'Change the status with a conditional write, then run'),
          short: L('条件付き\n書き込み', 'Conditional\nwrite'),
          desc: L('DynamoDB の状態を「待ち」から「処理中」へ、「待ち」のときだけという条件を付けて更新します。更新できたら DB を呼びます。', 'The status in DynamoDB is changed from waiting to running, on the condition that it is still waiting. If the update succeeds, the database is called.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 1 },
          units: { d: 'active' },
        },
        {
          id: 'check-first',
          name: L('状態を読んでから実行し、終わったら書く', 'Read the status, run, then write it'),
          short: L('状態を\n確認', 'Check\nstatus'),
          desc: L('DynamoDB の状態を強い整合性で読み、「済み」でなければ DB を呼びます。終わったら「済み」と書きます。', 'The status is read from DynamoDB with strong consistency. Unless it says done, the database is called, and then done is written.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 1 },
          units: { d: 'active' },
        },
        {
          id: 'as-is',
          name: L('届いた要求をそのまま実行する', 'Run every request as it arrives'),
          short: L('そのまま\n実行', 'Run\nas is'),
          desc: L('届いた要求ごとに DB を呼び、カートの数量を増やします。状態は記録しません。', 'Every request that arrives calls the database and adds to the cart. No status is recorded.'),
          glyph: 'function',
          attrs: { cost: 0, ops: 0 },
          units: { d: 'bypass' },
        },
      ],
    },
  ],
  flows: [
    { id: 'normal', kind: 'request', label: L('ほかの商品の投入', 'Other items'), path: ['others', 'web', 'gate', 'dup', 'db'] },
    { id: 'hot', kind: 'request', label: L('人気商品の投入', 'Popular items'), path: ['fans', 'web', ['hot', 'gate'], 'dup', 'db'] },
    { id: 'twice', kind: 'hostile', label: L('2 回目の同じ要求', 'Second copy of a request'), path: ['web', 'gate', 'dup', 'db'], base: 0 },
  ],
  baseline: {
    rules: [CP_ROUTE, CP_HOT_UNUSED],
  },
  requirements: [
    {
      id: 'absorb',
      pillar: 'reliability',
      text: L('投入が集中しても、DB をあふれさせず、要求を失わない', 'Lose no request in the rush, and do not overload the database'),
      checks: [
        { event: 'sale', flow: 'hot', step: 'overall', min: 0.99 },
        { event: 'sale', flow: 'normal', step: 'overall', min: 0.99 },
      ],
      pass: L('急増した要求を預かり、DB には一定の速さで渡しました。', 'The surge was held, and the database received it at a steady pace.'),
      fail: L('集中した要求がそのまま DB に届き、多くがエラーになりました。', 'The rush went straight to the database, and many requests ended in errors.'),
    },
    {
      id: 'others',
      pillar: 'performance',
      text: L('人気商品の混雑で、ほかの商品を買う人を待たせない', 'Do not make buyers of other items wait behind the popular ones'),
      check: { event: 'sale', flow: 'normal', min: 0.99, maxLatency: 1 },
      pass: L('人気商品に要求が並んでいても、ほかの商品はすぐカートに入りました。', 'Popular items had a queue, but other items went into the cart at once.'),
      fail: L('ほかの商品を買う人まで、人気商品の混雑に巻き込まれました。', 'Buyers of other items were caught in the jam around the popular ones.'),
    },
    {
      id: 'once',
      pillar: 'reliability',
      text: L('同じ要求が 2 回届いても、カートには 1 回だけ入れる', 'Add to the cart once, even if the same request arrives twice'),
      check: { event: 'redelivery', flow: 'twice', min: 1 },
      pass: L('2 回目の要求は実行されず、カートの数量は正しいままでした。', 'The second copy was not run, and the quantity in the cart stayed right.'),
      fail: L('2 回目の要求も実行され、頼んだ数より多くカートに入りました。', 'The second copy ran too, and the cart held more than the user asked for.'),
    },
  ],
  events: [
    {
      id: 'sale',
      icon: 'surge',
      title: L('セール開始：人気商品に要求が集中', 'Sale starts: everyone wants the same item'),
      desc: L('限定スニーカーの発売と同時に、カートに入れる要求が通常の 10 倍に増えました。その大半が 1 つの商品に向かっています。', 'Limited sneakers go on sale and add-to-cart requests rise to ten times normal. Most of them are for a single product.'),
      load: { normal: 2, hot: 8 },
      rules: [
        {
          slot: 'gate',
          when: { option: 'direct' },
          verdict: 'bad',
          pass: 0.3,
          nodes: { db: 'overload' },
          badge: L('応答待ち', 'Waiting'),
          why: L(
            '急増がそのまま DB に届き、同じ在庫の行を更新する処理が重なって、DB が高負荷になりました。直接呼ぶ構成では、DB の処理能力を超えた要求を預かる場所がありません。再試行は、DB への要求をさらに増やします。',
            'The surge went straight to the database, where updates to the same stock row piled up and overloaded it. With direct calls, nothing holds the requests that exceed what the database can do. Retries only add to the load.',
          ),
        },
        {
          slot: 'gate',
          when: { option: 'more-web' },
          verdict: 'bad',
          pass: 0.2,
          nodes: { db: 'overload', web: 'scaled' },
          badge: L('DB が限界', 'DB at limit'),
          why: L(
            '詰まっているのは DB なので、Web サーバーを増やすと DB を同時に呼ぶ数が増え、かえって苦しくなりました。スケールできない後段があるときは、前段を増やすのではなく、間で受け止めて流す量を抑えます。',
            'The bottleneck is the database, so more web servers meant more simultaneous calls and made things worse. When something behind you cannot scale, do not grow the front; hold requests in between and limit the flow.',
          ),
        },
        {
          slot: 'gate',
          when: CP_SEPARATE,
          verdict: 'good',
          serve: { hot: [] },
          badge: L('一定の速さ', 'Steady pace'),
          why: CP_WHY_STREAM,
        },
        {
          slot: 'gate',
          verdict: 'good',
          impact: { pass: { hot: 0.5 }, stop: 'queue', badge: L('要求を保持中', 'Holding') },
          settled: { badge: L('一定の速さ', 'Steady pace') },
          why: CP_WHY_STREAM,
        },
        {
          slot: 'hot',
          when: { not: CP_STREAM },
          verdict: 'warn',
          units: { h: 'idle' },
          why: L(
            '受付と DB の間にストリームがないため、この設定は使われませんでした。',
            'There is no stream between intake and the database, so this setting had no effect.',
          ),
        },
        {
          slot: 'hot',
          at: 'gate',
          when: { option: 'same' },
          verdict: 'bad',
          latency: { normal: 3, hot: 1 },
          why: L(
            '人気商品の要求がストリームを埋め、同じシャードに入ったほかの商品は、その後ろに並びました。混む商品と混まない商品が列を共有すると、1 つの混雑が全体の待ち時間になります。',
            'Requests for the popular item filled the stream, and other items in the same shard lined up behind them. When busy and quiet items share a line, one jam becomes everybody\'s wait.',
          ),
        },
        {
          slot: 'hot',
          at: 'gate',
          when: { option: 'shards' },
          verdict: 'bad',
          latency: { normal: 2, hot: 1 },
          why: L(
            '同じパーティションキーのレコードは、必ず同じシャードに入ります。シャードを増やしても 1 つの商品は 1 つのシャードに集中したままで、そのシャードに入ったほかの商品が待たされました。シャードを増やして効くのは、多くのキーに散らばった負荷です。',
            'Records with the same partition key always go to the same shard. However many shards there are, one product still lands on one of them, and other items in that shard had to wait. More shards help when the load is spread over many keys.',
          ),
        },
        {
          slot: 'hot',
          verdict: 'good',
          latency: { hot: 1 },
          impact: { pass: { hot: 0.5 }, stop: 'queue' },
          badge: L('ここだけ混雑', 'Jam stays here'),
          why: L(
            '混雑は人気商品のストリームの中にとどまり、ほかの商品は別のストリームと別のワーカーですぐに処理されました。人気商品のワーカーだけ流量を変えることもできます。',
            'The jam stayed inside the stream for popular items, while other items went through their own stream and workers at once. The pace of the popular-item workers can also be set separately.',
          ),
        },
      ],
    },
    {
      id: 'redelivery',
      icon: 'crash',
      title: L('同じ要求が、2 つの処理に渡る', 'One request reaches two processes'),
      desc: L('社内への回線が数秒乱れ、送信のやり直しと処理の引き継ぎが重なりました。同じ「カートに入れる」が、2 つの処理にほぼ同時に渡っています。', 'The line to the data centre falters for a few seconds, causing resends and handovers. The same add-to-cart request reaches two processes at almost the same time.'),
      load: { twice: 0.5 },
      rules: [
        CP_ROUTE,
        CP_HOT_UNUSED,
        {
          slot: 'dup',
          when: { option: 'as-is' },
          verdict: 'bad',
          units: { d: 'exposed' },
          badge: L('2 回とも実行', 'Ran twice'),
          why: L(
            '送信側の再送や受信側の引き継ぎがあると、同じ要求が 2 回以上届くことがあります。1 つ増やす処理をそのまま 2 回実行したので、カートには 2 つ入りました。受け取る側をべき等にしておく必要があります。',
            'The same request can arrive more than once when a sender resends it or another consumer takes over. Adding one was run twice, so the cart held two. The receiving side has to be idempotent.',
          ),
        },
        {
          slot: 'dup',
          when: { option: 'check-first' },
          verdict: 'bad',
          pass: { twice: 0.5 },
          stop: 'block',
          units: { d: 'exposed' },
          badge: L('すり抜け', 'Slipped by'),
          why: L(
            '強い整合性で読んでも、読んでから「済み」と書くまでの間に、もう一方の処理も「まだ済んでいない」と読めます。時間差があれば防げますが、ほぼ同時に届いた分は両方が実行しました。',
            'Even with a strongly consistent read, the other process can also read not done in the gap before done is written. Copies that came later were stopped, but those arriving at almost the same time both ran.',
          ),
        },
        {
          slot: 'dup',
          verdict: 'good',
          pass: { twice: 0 },
          stop: 'block',
          badge: L('1 回だけ実行', 'Ran once'),
          why: L(
            '条件付き書き込みは、条件の確認と更新を DynamoDB がまとめて行います。先に「処理中」へ変えた 1 つだけが DB を呼び、もう一方は条件に合わず飛ばされました。「処理中」で止まった要求は時間切れとして扱い、後から実行されないようにします。',
            'With a conditional write, DynamoDB checks the condition and updates the item as one step. Only the process that changed the status to running first called the database; the other failed the condition and was skipped. Requests stuck in running are marked as timed out so that they do not run later.',
          ),
        },
      ],
    },
  ],
  solution: { gate: 'stream', hot: 'separate', dup: 'conditional' },
  traps: [
    { pick: { gate: 'direct' }, fails: 'absorb' },
    { pick: { gate: 'more-web' }, fails: 'absorb' },
    { pick: { hot: 'same' }, fails: 'others' },
    { pick: { hot: 'shards' }, fails: 'others' },
    { pick: { dup: 'as-is' }, fails: 'once' },
    { pick: { dup: 'check-first' }, fails: 'once' },
  ],
  learnMore: [
    {
      title: L('重複レコードを処理する（Kinesis Data Streams）', 'Handle duplicate records (Kinesis Data Streams)'),
      url: L('https://docs.aws.amazon.com/ja_jp/streams/latest/dev/kinesis-record-processor-duplicates.html', 'https://docs.aws.amazon.com/streams/latest/dev/kinesis-record-processor-duplicates.html'),
    },
    {
      title: L('REL05-BP04 フェイルファストとキューの制限', 'REL05-BP04 Fail fast and limit queues'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_mitigate_interaction_failure_fail_fast.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_fail_fast.html'),
    },
    {
      title: L('DynamoDB での項目と属性の操作', 'Working with items and attributes in DynamoDB'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/WorkingWithItems.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html'),
    },
  ],
};
