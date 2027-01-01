/** Metering the usage of a SaaS product for billing. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const UM_SYNC = { slot: 'send', option: 'sync' };
const UM_LOG = { slot: 'send', option: 'daily-log' };

/** With a daily log collection, usage records wait on the servers and reach nothing until the night. */
const UM_LOG_WAITS = { slot: 'send', when: UM_LOG, pass: { usage: 0 }, stop: { usage: 'queue' } };
const UM_NIGHTLY_WAITS = { slot: 'total', when: { option: 'nightly' }, pass: { usage: 0 }, stop: { usage: 'queue' } };

export const scenario = {
  id: 'usage-metering',
  genre: 'data',
  level: 'professional',
  exams: ['dea-c01', 'dva-c03', 'sap-c03'],
  title: L('SaaS の利用量を正しく数えて請求する', 'Count SaaS usage correctly and bill for it'),
  brief: L(
    'API を提供する SaaS で、呼び出し 1 回ごとに利用記録を作り、契約企業（テナント）ごとの合計に応じて請求します。呼び出しは全体で 1 秒に数万件、最も大きなテナントだけで数千件です。利用記録は DynamoDB に保存し、テナントは利用量の画面で合計を見ます。利用量を数える側に問題が起きても API は止めません。多く請求することも、少なく請求することも許されません。',
    'Your SaaS product is an API. Each call creates a usage record, and every customer company (tenant) is billed by its total. There are tens of thousands of calls a second, and several thousand from the largest tenant alone. Usage records are kept in DynamoDB, and tenants see their totals on a usage page. A problem on the counting side must not stop the API. Billing too much and billing too little are both unacceptable.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Database Blog（英語）', 'AWS Database Blog'),
    title: L(
      'Build a fault-tolerant, serverless data aggregation pipeline with exactly-once processing',
      'Build a fault-tolerant, serverless data aggregation pipeline with exactly-once processing',
    ),
    url: L(
      'https://aws.amazon.com/blogs/database/build-a-fault-tolerant-serverless-data-aggregation-pipeline-with-exactly-once-processing/',
      'https://aws.amazon.com/blogs/database/build-a-fault-tolerant-serverless-data-aggregation-pipeline-with-exactly-once-processing/',
    ),
    note: L(
      'Kinesis Data Streams、Lambda、DynamoDB で、条件付き書き込み、小計、トランザクションを組み合わせて重複なく集計する構成を参考にしました。記事の題材は金融取引のリスクの集計で、SaaS の請求への置き換えと、出来事や数値は当サイトの創作です。',
      'We took the combination of conditional writes, subtotals and transactions on Kinesis Data Streams, Lambda and DynamoDB, which counts without duplicates. The article totals the risk of financial trades; the move to SaaS billing, the events and the numbers are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'metering', kind: 'plain', label: L('利用量を数える側', 'Counting side'), short: L('集計側', 'Counting'), layers: [3, 4], lanes: [1, 1] },
  ],
  nodes: [
    { id: 'tenants', layer: 0, lane: 1, glyph: 'users', label: L('契約企業（テナント）', 'Customer companies (tenants)'), short: L('テナント', 'Tenants') },
    { id: 'api', layer: 1, lane: 1, glyph: 'compute', label: L('SaaS の API サーバー', 'SaaS API servers'), short: L('API', 'API') },
    { id: 'send-node', layer: 2, lane: 1, slot: 'send', unit: 's' },
    { id: 'records', layer: 3, lane: 1, slot: 'dedupe', unit: 'd', zone: 'metering' },
    { id: 'totals', layer: 4, lane: 1, slot: 'total', unit: 't', zone: 'metering' },
    { id: 'page', layer: 3, lane: 2, glyph: 'report', label: L('利用量の画面', 'Usage page'), short: L('利用量の\n画面', 'Usage\npage') },
  ],
  slots: [
    {
      id: 'send',
      label: L('記録の送り方', 'Sending records'),
      ask: L('API サーバーは、利用記録をどうやって集計側へ渡しますか？', 'How do the API servers hand usage records to the counting side?'),
      options: [
        {
          id: 'kinesis',
          name: L('Amazon Kinesis Data Streams に送る', 'Send to Amazon Kinesis Data Streams'),
          short: L('Kinesis Data\nStreams', 'Kinesis Data\nStreams'),
          desc: L('API サーバーは記録をストリームに入れて応答を返します。集計側の Lambda 関数が、後からストリームを読みます。', 'The API server puts the record into a stream and replies. A Lambda function on the counting side reads the stream afterwards.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 2, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'sync',
          name: L('API の処理の中で DynamoDB に書き込む', 'Write to DynamoDB inside the API call'),
          short: L('処理の中で\n書き込み', 'Write in\nthe call'),
          desc: L('API サーバーが利用記録をテーブルに書き込み、成功を確かめてから応答を返します。書き込めなければ、呼び出しはエラーになります。', 'The API server writes the usage record to the table, checks that this worked, and then replies. If the write fails, the call returns an error.'),
          glyph: 'none',
          attrs: { cost: 1, ops: 0 },
          units: { s: 'bypass' },
        },
        {
          id: 'daily-log',
          name: L('サーバーのログに書き、1 日 1 回集める', 'Write to server logs, collected once a day'),
          short: L('ログを\n1 日 1 回', 'Logs, once\na day'),
          desc: L('API サーバーは利用記録をログファイルに書きます。夜間のバッチがログを集めて、集計側に渡します。', 'The API servers write usage records to log files. A nightly batch collects the logs and passes them to the counting side.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 2 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'dedupe',
      label: L('二重計上の防ぎ方', 'No double counting'),
      ask: L('同じ利用記録が 2 回届いたら、どう扱いますか？', 'What happens when the same usage record arrives twice?'),
      options: [
        {
          id: 'trust',
          name: L('届いた記録をそのまま保存する', 'Store every record that arrives'),
          short: L('そのまま\n保存', 'Store\nas is'),
          desc: L('記録は 1 回ずつ届くものとして、到着した順に新しい項目として DynamoDB に保存します。', 'Records are assumed to arrive once each, and each arrival is stored in DynamoDB as a new item.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'receiver-id',
          name: L('受け取った側が ID を付けて保存する', 'The receiver adds an ID and stores it'),
          short: L('受信側の ID\nで保存', 'ID from\nreceiver'),
          desc: L('保存する直前に一意の ID（UUID）を作り、それをキーにして、まだない場合だけ DynamoDB に書き込みます。', 'A unique ID (UUID) is created just before storing, and the record is written to DynamoDB under that key only if the key does not exist yet.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'caller-id',
          name: L('API サーバーが付けた ID で保存する', 'Store under the ID set by the API server'),
          short: L('送信側の ID\nで保存', 'ID from\nsender'),
          desc: L('API サーバーが呼び出しごとに一意の ID を記録に入れます。それをキーにして、まだない場合だけ DynamoDB に書き込みます。', 'The API server puts a unique ID for each call into the record. The record is written to DynamoDB under that key only if the key does not exist yet.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active' },
        },
      ],
    },
    {
      id: 'total',
      label: L('合計の更新', 'Updating totals'),
      ask: L('テナントごとの合計を、どうやって更新しますか？', 'How are the totals per tenant updated?'),
      options: [
        {
          id: 'each',
          name: L('1 件ごとに合計へ 1 を足す', 'Add 1 to the total for each record'),
          short: L('1 件ずつ\n加算', 'Add one\nby one'),
          desc: L('テナントごとに合計の項目を 1 つ持ち、記録が保存されるたびに UpdateItem で値を増やします。', 'Each tenant has one item with its total, and UpdateItem increases it whenever a record is stored.'),
          glyph: 'function',
          attrs: { cost: 2, ops: 0 },
          units: { t: 'active' },
        },
        {
          id: 'subtotal',
          name: L('小計を作ってから合計に足す', 'Make subtotals, then add them to the total'),
          short: L('小計して\n加算', 'Subtotal,\nthen add'),
          desc: L('新しく保存された記録をまとめて小計します。合計への加算と「この束は処理済み」という印を、1 つのトランザクションで書き込みます。', 'Newly stored records are subtotalled in batches. The addition to the total and a mark saying "this batch is done" are written in one transaction.'),
          glyph: 'function',
          attrs: { cost: 1, ops: 1 },
          units: { t: 'active' },
        },
        {
          id: 'nightly',
          name: L('毎晩、全件を数え直す', 'Count all records again every night'),
          short: L('毎晩\n数え直す', 'Recount\nnightly'),
          desc: L('夜間のバッチが、今月の利用記録をすべて読んで合計を作り直します。', 'A nightly batch reads all usage records of the month and builds the totals anew.'),
          glyph: 'function',
          attrs: { cost: 2, ops: 1 },
          units: { t: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'calls', kind: 'request', label: L('API の呼び出し', 'API calls'), path: ['tenants', 'api', 'send'] },
    { id: 'usage', kind: 'request', label: L('利用記録', 'Usage records'), path: ['api', 'send', 'dedupe', 'total'] },
    { id: 'repeat', kind: 'request', label: L('2 回目に届いた記録', 'Records arriving a second time'), path: ['api', 'send', 'dedupe', 'total'], base: 0, count: false },
    { id: 'view', kind: 'request', label: L('合計の表示', 'Views of the total'), path: ['page', 'total'], base: 0 },
  ],
  baseline: {
    rules: [UM_LOG_WAITS, UM_NIGHTLY_WAITS],
  },
  requirements: [
    {
      id: 'api-up',
      pillar: 'reliability',
      text: L('利用量を数える側が止まっても、API は応答を返し続ける', 'The API keeps answering when the counting side is down'),
      check: { event: 'outage', flow: 'calls', step: 'overall', min: 0.99 },
      pass: L('集計側が止まっている間も、API は応答を返し続けました。', 'The API kept answering while the counting side was down.'),
      fail: L('集計側の停止に巻き込まれて、API までエラーになりました。', 'The outage of the counting side took the API down with it.'),
    },
    {
      id: 'once',
      pillar: 'reliability',
      text: L('同じ記録が 2 回届いても、利用量は 1 回分だけ数える', 'Count usage once even when a record arrives twice'),
      check: { event: 'retry', flow: 'repeat', step: 'overall', min: 0.99 },
      pass: L('2 回目に届いた記録を見分け、利用量は 1 回分だけになりました。', 'The second arrival was recognised and the usage was counted once.'),
      fail: L('同じ記録を 2 回分の利用として数え、多く請求しました。', 'One record was counted as two uses, and the tenant was billed too much.'),
    },
    {
      id: 'big-tenant',
      pillar: 'performance',
      text: L('1 つのテナントの利用が急増しても、合計の更新が追いつく', 'Keep up with the totals when one tenant\'s usage jumps'),
      check: { event: 'burst', flow: 'usage', step: 'overall', min: 0.99 },
      pass: L('利用が急増しても、記録は途中で詰まりませんでした。', 'The records did not get stuck during the jump in usage.'),
      fail: L('1 つのテナントの合計に書き込みが集中し、更新が追いつきませんでした。', 'Writes piled up on the total of one tenant, and the updates could not keep up.'),
    },
    {
      id: 'fresh',
      pillar: 'operations',
      text: L('テナントが、数分前までの利用量を画面で見られる', 'Tenants see their usage up to a few minutes ago'),
      check: { event: 'burst', flow: 'view', step: 'overall', min: 0.99 },
      pass: L('数分前までの利用量が、画面に出ました。', 'The page showed the usage up to a few minutes ago.'),
      fail: L('画面に出たのは昨日までの利用量で、今日の急増がわかりませんでした。', 'The page showed usage up to yesterday, and today\'s jump was not visible.'),
    },
  ],
  events: [
    {
      id: 'outage',
      icon: 'crash',
      title: L('設定ミスで、集計側への書き込みが失敗する', 'A wrong setting makes writes on the counting side fail'),
      desc: L('利用量のテーブルの権限を変更したときに誤りがあり、30 分間、利用記録を書き込めませんでした。', 'A mistake in a permission change on the usage tables blocked all writes of usage records for 30 minutes.'),
      rules: [
        {
          slot: 'send',
          when: UM_SYNC,
          verdict: 'bad',
          impact: { pass: { calls: 0, usage: 0 }, nodes: { records: 'down', totals: 'down' }, badge: L('書き込み失敗', 'Write failed') },
          settled: {},
          why: L(
            'API の処理が利用記録の書き込みを待つ同期の結合なので、書き込みの失敗がそのまま API のエラーになりました。すぐに結果が要らない処理は、ストリームやキューを挟んで非同期にすると、片方の障害がもう片方に広がりません。',
            'The API call waits for the usage record to be written. With this synchronous coupling, the failed write became an API error. When no immediate result is needed, a stream or queue in between makes the step asynchronous and keeps a failure on one side from spreading to the other.',
          ),
        },
        {
          slot: 'send',
          when: UM_LOG,
          verdict: 'good',
          pass: { usage: 0 },
          stop: { usage: 'queue' },
          impact: { nodes: { records: 'down', totals: 'down' } },
          why: L(
            'API はログファイルに書くだけなので、集計側の問題は API に影響しませんでした。',
            'The API only writes to a log file, so the problem on the counting side did not reach it.',
          ),
        },
        {
          slot: 'send',
          verdict: 'good',
          impact: { pass: { usage: 0 }, stop: { usage: 'queue' }, nodes: { records: 'down', totals: 'down' }, badge: L('記録をためる', 'Holding records') },
          settled: { badge: L('続きから処理', 'Catching up') },
          why: L(
            'API はストリームに記録を入れるだけなので、集計側の問題に巻き込まれません。Kinesis Data Streams は保持期間の間レコードを残すので、直った後に続きから読み、30 分間の分も数えられました。',
            'The API only puts records into the stream, so the problem on the counting side did not reach it. Kinesis Data Streams keeps records for the retention period, so once the setting was fixed, reading went on from where it had stopped and the 30 minutes were counted too.',
          ),
        },
        { ...UM_NIGHTLY_WAITS },
      ],
    },
    {
      id: 'retry',
      icon: 'transfer',
      title: L('同じ利用記録が 2 回届く', 'The same usage record arrives twice'),
      desc: L('一部の利用記録で、1 回目の書き込みの応答が届かず、送り直しが起きました。1 回目も、実際には成功しています。', 'For some usage records the reply to the first write was lost, so they were sent again. The first write had in fact succeeded.'),
      load: { repeat: 0.6 },
      rules: [
        UM_LOG_WAITS,
        {
          slot: 'dedupe',
          when: { option: 'trust' },
          verdict: 'bad',
          pass: { repeat: 0 },
          sink: { repeat: 'totals' },
          badge: L('2 件に増えた', 'Two items'),
          why: L(
            '送信の再試行や、Lambda 関数のやり直しがあると、同じ記録が 2 回処理されることがあります。Lambda のイベントソースマッピングも「少なくとも 1 回」の処理なので、2 回届く前提で、やり直しても結果が変わらない（べき等な）書き込みにします。',
            'When a send or a Lambda function is retried, the same record can be processed twice. A Lambda event source mapping also processes each event at least once. Expect second arrivals and make the write idempotent, so that repeating it changes nothing.',
          ),
        },
        {
          slot: 'dedupe',
          when: { option: 'receiver-id' },
          verdict: 'bad',
          pass: { repeat: 0 },
          sink: { repeat: 'totals' },
          badge: L('別の ID が付く', 'A new ID'),
          why: L(
            '受け取るたびに新しい ID を作るので、同じ記録でも 1 回目と 2 回目で ID が変わります。「まだない場合だけ書く」という条件は、いつも成り立ってしまいます。ID は、送り直しても変わらないように、記録を作る側が付けます。',
            'A new ID is created on every arrival, so the same record gets a different ID the second time. The condition "only if it does not exist" is always met. The ID has to come from the side that creates the record, so that it stays the same when the record is sent again.',
          ),
        },
        {
          slot: 'dedupe',
          verdict: 'good',
          pass: { repeat: 0 },
          stop: { repeat: 'hit' },
          badge: L('2 回目は書かない', 'Not written'),
          why: L(
            'ID は API サーバーが記録に入れたものなので、送り直しても同じです。DynamoDB の条件付き書き込みで「このキーがまだない場合だけ書く」と指定したので、2 回目の書き込みは失敗し、二重に数えませんでした。',
            'The API server put the ID into the record, so it is the same when the record is sent again. The conditional write in DynamoDB says "write only if this key does not exist", so the second write failed and nothing was counted twice.',
          ),
        },
        {
          slot: 'total',
          when: { all: [{ slot: 'total', option: 'subtotal' }, { slot: 'dedupe', option: 'caller-id' }] },
          verdict: 'good',
          why: L(
            '集計の途中で失敗して同じ束をやり直しても、合計は増えません。加算と処理済みの印はトランザクションで両方とも書かれるか、両方とも書かれないかのどちらかで、印があれば 2 回目の加算は取り消されます。',
            'Even if counting fails halfway and the same batch is run again, the total does not grow. The transaction writes both the addition and the mark, or neither, and a mark that already exists cancels the second addition.',
          ),
        },
        { ...UM_NIGHTLY_WAITS },
      ],
    },
    {
      id: 'burst',
      icon: 'surge',
      title: L('最も大きなテナントの呼び出しが 10 倍に', 'Ten times the calls from the largest tenant'),
      desc: L('テナントのプログラムの不具合で、呼び出しが急に増えました。担当者が、今日の利用量を画面で確かめます。', 'A fault in the tenant\'s program makes its calls jump. Someone there opens the usage page to check today\'s usage.'),
      load: { calls: 10, usage: 10, view: 0.5 },
      rules: [
        {
          ...UM_LOG_WAITS,
          badge: L('夜まで待つ', 'Waits for night'),
        },
        {
          slot: 'send',
          when: UM_SYNC,
          verdict: 'warn',
          latency: { calls: 1 },
          why: L(
            '利用記録の書き込みにかかる時間が、API の応答時間にそのまま加わっています。',
            'The time it takes to write the usage record is added to the response time of every API call.',
          ),
        },
        {
          slot: 'send',
          verdict: 'good',
          why: L(
            '急に増えた記録は、いったんストリームに入ります。集計側は、自分のペースで複数のレコードをまとめて読めます。',
            'The sudden extra records go into the stream first. The counting side reads them at its own pace, several records at a time.',
          ),
        },
        {
          slot: 'total',
          when: { all: [UM_LOG, { not: { slot: 'total', option: 'nightly' } }] },
          pass: { view: 0 },
          stop: { view: 'stale' },
          blame: 'send',
          verdict: 'bad',
          why: L(
            '利用記録は、夜間のバッチが集めるまでサーバーのログに残ったままです。合計の更新をどれだけ速くしても、今日の利用量は明日まで画面に出ません。',
            'The usage records stay in the server logs until the nightly batch collects them. However fast the totals are updated, today\'s usage does not show until tomorrow.',
          ),
        },
        {
          slot: 'total',
          when: { option: 'each' },
          verdict: 'bad',
          pass: { usage: 0.3 },
          stop: { usage: 'throttle' },
          units: { t: 'overload' },
          badge: L('1 項目に集中', 'One hot item'),
          why: L(
            '同じテナントの記録は、すべて 1 つの項目を更新します。DynamoDB には 1 つのパーティションで受けられる書き込みに上限があり、1 つの項目への書き込みは、テーブルの容量を増やしても分散できません。上限を超えた更新はスロットリングされました。また、UpdateItem での加算は、やり直すと 2 回足されることがあり、請求のような用途には向きません。',
            'Every record of a tenant updates the same item. DynamoDB limits the writes that one partition can take, and writes to a single item cannot be spread out by giving the table more capacity. Updates beyond the limit were throttled. An increment with UpdateItem can also be applied twice when it is retried, which does not suit billing.',
          ),
        },
        {
          slot: 'total',
          when: { option: 'nightly' },
          verdict: 'bad',
          pass: { usage: 0, view: 0 },
          stop: { usage: 'queue', view: 'stale' },
          why: L(
            '合計は前の晩に作ったものなので、今日の急増は画面に出ませんでした。さらに、毎晩その月の記録を最初からすべて読むので、月末に近づくほど読み取りの量と費用が増えます。',
            'The total was built the night before, so today\'s jump did not show. Each night also reads all records of the month from the start, so the amount read and its cost grow towards the end of the month.',
          ),
        },
        {
          slot: 'total',
          verdict: 'good',
          badge: L('小計を加算', 'Adds subtotals'),
          why: L(
            '多くの記録を先に小計したので、合計の項目への書き込みは、束ごとに 1 回で済みました。1 つのテナントに集中しても、同じ項目への書き込みは大きく減ります。',
            'Many records were subtotalled first, so the item with the total was written only once per batch. Even with one tenant causing the load, far fewer writes go to the same item.',
          ),
        },
      ],
    },
  ],
  solution: { send: 'kinesis', dedupe: 'caller-id', total: 'subtotal' },
  traps: [
    { pick: { send: 'sync' }, fails: 'api-up' },
    { pick: { send: 'daily-log' }, fails: 'fresh' },
    { pick: { dedupe: 'trust' }, fails: 'once' },
    { pick: { dedupe: 'receiver-id' }, fails: 'once' },
    { pick: { total: 'each' }, fails: 'big-tenant' },
    { pick: { total: 'nightly' }, fails: 'fresh' },
  ],
  learnMore: [
    {
      title: L('疎結合の依存関係を実装する（Well-Architected REL04-BP02）', 'Implement loosely coupled dependencies (Well-Architected REL04-BP02)'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_loosely_coupled_system.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_loosely_coupled_system.html'),
    },
    {
      title: L('変更操作をべき等にする（Well-Architected REL04-BP04）', 'Make mutating operations idempotent (Well-Architected REL04-BP04)'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html'),
    },
    {
      title: L('DynamoDB バーストキャパシティとアダプティブキャパシティ', 'DynamoDB burst and adaptive capacity'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html'),
    },
    {
      title: L('Amazon DynamoDB Transactions: 仕組み', 'Amazon DynamoDB Transactions: How it works'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/transaction-apis.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html'),
    },
  ],
};
