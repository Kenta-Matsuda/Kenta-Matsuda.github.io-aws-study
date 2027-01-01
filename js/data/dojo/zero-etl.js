/** Near real-time analytics on operational data. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const ZE_REDSHIFT = { slot: 'place', option: 'redshift' };
const ZE_ON_AURORA = { not: ZE_REDSHIFT };

/** Only the writer option sends dashboard queries on to the production writer. */
const ZE_ANSWERED_HERE = { slot: 'place', when: { not: { slot: 'place', option: 'writer' } }, pass: { query: 0 }, stop: { query: 'hit' } };
const ZE_CARRY_UNUSED = { slot: 'carry', when: ZE_ON_AURORA, units: { c: 'bypass' } };
const ZE_SHAPE_UNUSED = { slot: 'shape', when: ZE_ON_AURORA, units: { t: 'idle' } };

export const scenario = {
  id: 'zero-etl',
  genre: 'data',
  level: 'associate',
  exams: ['dea-c01', 'saa-c03', 'clf-c02'],
  title: L('本番 DB に負担をかけない売上ダッシュボード', 'A sales dashboard that leaves the production database alone'),
  brief: L(
    'ネットショップの注文は、Amazon Aurora のライターインスタンスに書き込まれます。経営チームは、注文が入って 1 分以内に反映され、過去 3 年分の数億行もその場で集計できるダッシュボードを求めています。データ担当は 2 人だけなので、データを運ぶ仕組みを作り込んで見張り続ける余裕はありません。',
    'Orders of an online shop are written to the writer instance of Amazon Aurora. The management team wants a dashboard that shows an order within a minute and can total three years of data, hundreds of millions of rows, on the spot. There are only two data engineers, so there is no time to build a data pipeline and watch over it.',
  ),
  source: {
    kind: 'case',
    site: L('AWS お客様の導入事例（英語）', 'AWS Customer Case Studies'),
    title: L(
      'Reducing Latency by Over 98% Using Amazon Aurora and Zero-ETL Integration with Pionex US',
      'Reducing Latency by Over 98% Using Amazon Aurora and Zero-ETL Integration with Pionex US',
    ),
    url: L('https://aws.amazon.com/solutions/case-studies/pionex-case-study/', 'https://aws.amazon.com/solutions/case-studies/pionex-case-study/'),
    note: L(
      'Aurora から Redshift への取り込みを zero-ETL 統合に替え、分析の遅れを最大 30 分から 30 秒未満にした Pionex US の事例です。ネットショップという設定、リードレプリカや加工方法との比較、出来事は当サイトの創作です。',
      'Pionex US moved its Aurora data into Redshift with a zero-ETL integration and cut the delay in its analytics from up to 30 minutes to under 30 seconds. The online shop, the comparison with a read replica and other transformations, and the events are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'aurora', kind: 'plain', label: L('注文の本番データベース', 'Production order database'), short: L('本番 DB', 'Production'), layers: [1, 1], lanes: [1, 1] },
  ],
  nodes: [
    { id: 'shoppers', layer: 0, lane: 1, glyph: 'users', label: L('買い物客', 'Shoppers') },
    { id: 'writer', layer: 1, lane: 1, glyph: 'database', label: L('Amazon Aurora のライター', 'Amazon Aurora writer'), short: L('Aurora\nライター', 'Aurora\nwriter'), zone: 'aurora' },
    { id: 'carrier', layer: 2, lane: 1, slot: 'carry', unit: 'c' },
    { id: 'engine', layer: 3, lane: 1, slot: 'place', unit: 'p' },
    { id: 'shaper', layer: 3, lane: 2, slot: 'shape', unit: 't' },
    { id: 'board', layer: 4, lane: 1, glyph: 'report', label: L('売上ダッシュボード', 'Sales dashboard'), short: L('ダッシュ\nボード', 'Dashboard') },
  ],
  links: [
    { from: 'writer', to: 'engine', style: 'replication', when: { slot: 'place', option: 'reader' } },
    { from: 'shaper', to: 'engine', style: 'aux', when: ZE_REDSHIFT },
  ],
  slots: [
    {
      id: 'place',
      label: L('集計する場所', 'Where to total'),
      ask: L('ダッシュボードの SQL を、どこで実行しますか？', 'Where do the dashboard\'s SQL queries run?'),
      options: [
        {
          id: 'reader',
          name: L('同じ Aurora のリードレプリカ', 'A read replica of the same Aurora cluster'),
          short: L('Aurora\nレプリカ', 'Aurora\nreplica'),
          desc: L('クラスターに、今と同じ設定のリードレプリカを 1 台足し、ダッシュボードの接続先にします。', 'One read replica with the same settings as the current instance is added to the cluster, and the dashboard connects to it.'),
          glyph: 'database',
          attrs: { managed: true, readScaling: true, cost: 2, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'redshift',
          name: L('Amazon Redshift', 'Amazon Redshift'),
          short: L('Redshift', 'Redshift'),
          desc: L('注文データを Redshift のデータウェアハウスに入れ、ダッシュボードの接続先にします。', 'The order data goes into a Redshift data warehouse, and the dashboard connects to it.'),
          glyph: 'database',
          attrs: { managed: true, cost: 3, ops: 1 },
          units: { p: 'active' },
        },
        {
          id: 'writer',
          name: L('Aurora のライターインスタンス', 'The Aurora writer instance'),
          short: L('ライターに\n直接', 'Straight to\nthe writer'),
          desc: L('注文を受けているインスタンスに、ダッシュボードも接続します。', 'The dashboard connects to the same instance that takes the orders.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { p: 'bypass' },
        },
      ],
    },
    {
      id: 'carry',
      label: L('データの運び方', 'Moving the data'),
      ask: L('Aurora の注文データを、集計する場所へどう運びますか？', 'How does the order data get from Aurora to where it is totalled?'),
      options: [
        {
          id: 'export',
          name: L('毎晩、S3 に書き出して取り込む', 'Export to S3 every night, then load'),
          short: L('毎晩\n書き出し', 'Nightly\nexport'),
          desc: L('夜間に Aurora のデータを S3 へ書き出し、COPY コマンドで取り込みます。', 'Aurora data is exported to S3 at night and loaded with the COPY command.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'glue',
          name: L('AWS Glue のジョブを 5 分ごとに動かす', 'Run an AWS Glue job every five minutes'),
          short: L('Glue\n5 分ごと', 'Glue every\n5 minutes'),
          desc: L('前回から変わった行を読み取って書き込むジョブを作り、スケジュールで動かします。', 'You write a job that reads the rows changed since the last run and writes them to the destination, and run it on a schedule.'),
          glyph: 'function',
          attrs: { cost: 2, ops: 2 },
          units: { c: 'active' },
        },
        {
          id: 'integration',
          name: L('Aurora の zero-ETL 統合', 'Aurora zero-ETL integration'),
          short: L('zero-ETL\n統合', 'Zero-ETL\nintegration'),
          desc: L('Aurora と Redshift の間に統合を作ります。Aurora の表が、そのままの形で Redshift に複製されます。', 'You create an integration between Aurora and Redshift. The Aurora tables are replicated to Redshift as they are.'),
          glyph: 'link',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'shape',
      label: L('加工する場所', 'Where to transform'),
      ask: L('注文データを、ダッシュボード用の形にどこで加工しますか？', 'Where is the order data shaped for the dashboard?'),
      options: [
        {
          id: 'server',
          name: L('取り込む前に EC2 の変換サーバーで', 'On an EC2 server, before loading'),
          short: L('変換\nサーバー', 'Transform\nserver'),
          desc: L('自作のプログラムが売上を計算し、計算後の表だけを Redshift に入れます。', 'Your own program calculates the sales figures, and only the calculated tables go into Redshift.'),
          glyph: 'compute',
          attrs: { cost: 2, ops: 3 },
          units: { t: 'active' },
        },
        {
          id: 'views',
          name: L('Redshift の別のデータベースにビューを作る', 'Views in another Redshift database'),
          short: L('別 DB の\nビュー', 'Views in\nother DB'),
          desc: L('取り込んだ表はそのまま残し、それを読むビュー（遅延バインドビュー）を別のデータベースに SQL で定義します。', 'The loaded tables stay as they are. Views that read them (late-binding views) are defined with SQL in another database.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { t: 'active' },
        },
        {
          id: 'in-place',
          name: L('Redshift に取り込んだ表を書き換える', 'Update the loaded tables in Redshift'),
          short: L('表を直接\n書き換え', 'Update\nin place'),
          desc: L('取り込んだ表に対して UPDATE 文を定期的に実行し、値をダッシュボード用に直します。', 'UPDATE statements run regularly on the loaded tables and change the values for the dashboard.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { t: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文', 'Orders'), path: ['shoppers', 'writer'] },
    { id: 'changes', kind: 'request', label: L('注文データの反映', 'Order data on its way'), path: ['writer', 'carry', 'place'] },
    { id: 'query', kind: 'request', label: L('ダッシュボードの SQL', 'Dashboard queries'), path: ['board', 'place', 'writer'], base: 0.3 },
  ],
  baseline: {
    rules: [ZE_ANSWERED_HERE, ZE_CARRY_UNUSED, ZE_SHAPE_UNUSED],
  },
  requirements: [
    {
      id: 'orders-safe',
      pillar: 'reliability',
      text: L('重い集計をしても、注文の受付を遅くしない', 'Heavy totals must not slow down the orders'),
      check: { event: 'heavy', when: { not: { slot: 'place', option: 'writer' } }, blame: 'place' },
      pass: L('集計は別の場所で動き、注文の受付には影響しませんでした。', 'The totals ran elsewhere, and the orders were not affected.'),
      fail: L('集計と注文が同じインスタンスを取り合い、注文の受付が遅くなりました。', 'The totals and the orders competed for one instance, and the orders slowed down.'),
    },
    {
      id: 'fast',
      pillar: 'performance',
      text: L('3 年分、数億行の集計を、待たされずに表示する', 'Show totals over three years and hundreds of millions of rows without a long wait'),
      check: { event: 'heavy', flow: 'query', step: 'overall', min: 0.99, maxLatency: 1 },
      pass: L('3 年分の集計も、すぐに表示されました。', 'The three-year totals appeared quickly.'),
      fail: L('3 年分の集計が終わるまで、長く待つことになりました。', 'The three-year totals took a long time.'),
    },
    {
      id: 'fresh',
      pillar: 'operations',
      text: L('注文が入って 1 分以内に、ダッシュボードへ反映する', 'Show an order on the dashboard within a minute'),
      check: { event: 'flash', flow: 'changes', step: 'overall', min: 0.99 },
      pass: L('入ったばかりの注文が、1 分以内にダッシュボードに出ました。', 'New orders showed on the dashboard within a minute.'),
      fail: L('ダッシュボードの売上が古く、入ったばかりの注文が出ませんでした。', 'The dashboard was out of date and did not show the new orders.'),
    },
    {
      id: 'redefine',
      pillar: 'operations',
      text: L('売上の計算方法を変えたら、過去の分も 2 人で作り直せる', 'Two people can rebuild past figures when the sales formula changes'),
      check: { event: 'formula', slot: ['shape'] },
      pass: L('SQL を直すだけで、過去の分も新しい計算方法でそろいました。', 'A change to the SQL was enough to bring past figures in line with the new formula.'),
      fail: L('過去の売上を、新しい計算方法で作り直せませんでした。', 'Past sales could not be rebuilt with the new formula.'),
    },
  ],
  events: [
    {
      id: 'flash',
      icon: 'surge',
      title: L('1 時間限定セールの途中で売上を見る', 'Checking sales in the middle of a one-hour sale'),
      desc: L('セールが始まって 10 分です。経営チームは、今の売れ行きを見て追加の値引きを決めます。', 'The sale started ten minutes ago. The management team looks at current sales to decide on a further discount.'),
      load: { orders: 3, changes: 3 },
      rules: [
        ZE_ANSWERED_HERE,
        ZE_SHAPE_UNUSED,
        {
          ...ZE_CARRY_UNUSED,
          verdict: 'warn',
          why: L(
            'ダッシュボードは Aurora のデータを直接読むので、新しい注文もすぐに見えます。データを運ぶ仕組みは使われませんでした。',
            'The dashboard reads the data in Aurora directly, so new orders are visible at once. The mechanism for moving data was not used.',
          ),
        },
        {
          slot: 'carry',
          when: { option: 'export' },
          verdict: 'bad',
          pass: { changes: 0 },
          stop: { changes: 'stale' },
          badge: L('昨日まで', 'Until yesterday'),
          why: L(
            '夜間の書き出しでは、次に取り込むまで前の晩のデータのままです。セール中の注文は、翌朝まで見えません。',
            'With a nightly export, the data stays as it was last night until the next load. Orders placed during the sale are not visible until the next morning.',
          ),
        },
        {
          slot: 'carry',
          when: { option: 'glue' },
          verdict: 'bad',
          pass: { changes: 0 },
          stop: { changes: 'stale' },
          badge: L('数分前まで', 'Minutes behind'),
          why: L(
            '5 分ごとのジョブなので、次の実行まで新しい注文が反映されず、1 分以内という条件を満たせません。変わった行の見つけ方、失敗したときのやり直し、監視も自分たちで作ることになります。',
            'The job runs every five minutes, so new orders wait for the next run and the one-minute target is missed. Finding changed rows, recovering from failures and monitoring are also yours to build.',
          ),
        },
        {
          slot: 'carry',
          verdict: 'good',
          badge: L('変更を複製', 'Replicating'),
          why: L(
            'zero-ETL 統合は、Aurora に書き込まれた変更を、ほぼリアルタイムで Redshift に複製し続けます。抽出や取り込みのジョブを自分で作ったり、動かし続けたりする必要はありません。',
            'The zero-ETL integration keeps replicating changes from Aurora to Redshift in near real time. There are no extract or load jobs to build or to keep running.',
          ),
        },
      ],
    },
    {
      id: 'heavy',
      icon: 'grow',
      title: L('3 年分の売上を商品別に集計する', 'Totals by product over three years'),
      desc: L('経営会議で、過去 3 年分の注文の明細、数億行を商品別と月別に集計しました。買い物客の注文は、いつもどおり続いています。', 'In a management meeting, three years of order lines, hundreds of millions of rows, are totalled by product and month. Shoppers keep ordering as usual.'),
      load: { query: 3 },
      rules: [
        ZE_CARRY_UNUSED,
        ZE_SHAPE_UNUSED,
        {
          slot: 'place',
          when: { option: 'writer' },
          verdict: 'bad',
          latency: { query: 3 },
          nodes: { writer: 'overload' },
          why: L(
            '集計の SQL が、注文を受けているインスタンスの CPU とメモリを使い、注文の処理まで遅くなりました。一般的なリレーショナルデータベースは行単位でデータを保存するので、数億行から数列だけを足し上げる集計にも時間がかかります。',
            'The totals used the CPU and memory of the instance that takes the orders, and the orders slowed down as well. A typical relational database stores data row by row, so adding up a few columns over hundreds of millions of rows also takes long.',
          ),
        },
        {
          slot: 'place',
          when: { option: 'reader' },
          verdict: 'bad',
          pass: { query: 0 },
          stop: { query: 'hit' },
          latency: { query: 2 },
          units: { p: 'overload' },
          why: L(
            '読み取りをレプリカに移したので、注文への影響は避けられました。しかし、レプリカはライターと同じデータを、同じ行単位の形で読みます。注文 1 件の読み書きには向きますが、数億行から数列だけを足し上げる集計には時間がかかりました。',
            'Moving the reads to a replica kept the orders safe. But the replica reads the same data as the writer, in the same row-by-row form. That suits reading and writing single orders; adding up a few columns over hundreds of millions of rows took a long time.',
          ),
        },
        {
          slot: 'place',
          verdict: 'good',
          pass: { query: 0 },
          stop: { query: 'hit' },
          badge: L('列だけを読む', 'Reads columns'),
          why: L(
            'Redshift は列単位でデータを保存し、複数のノードで並列に処理するので、大量の行の集計に向いています。Aurora とは別の場所で動くため、注文の受付と資源を取り合うこともありません。',
            'Redshift stores data by column and processes it in parallel, which suits totals over many rows. It runs apart from Aurora, so it does not compete with the orders for resources.',
          ),
        },
      ],
    },
    {
      id: 'formula',
      icon: 'update',
      title: L('売上の計算方法が変わる', 'The sales formula changes'),
      desc: L('売上に送料を含めないことになりました。過去 3 年分も、新しい計算方法で見せる必要があります。', 'Shipping fees no longer count as sales. The past three years have to be shown with the new formula too.'),
      rules: [
        ZE_ANSWERED_HERE,
        ZE_CARRY_UNUSED,
        {
          ...ZE_SHAPE_UNUSED,
          verdict: 'warn',
          why: L(
            'Aurora の表を直接読む構成なので、計算方法はダッシュボードの SQL で変えることになります。ここで選んだ Redshift 向けの加工は使われませんでした。',
            'The dashboard reads the Aurora tables directly, so the formula is changed in the dashboard\'s own SQL. The transformation you chose for Redshift was not used.',
          ),
        },
        {
          slot: 'shape',
          when: { all: [{ slot: 'shape', option: 'server' }, { slot: 'carry', option: 'integration' }] },
          verdict: 'bad',
          units: { t: 'idle' },
          badge: L('通らない', 'Not on the path'),
          why: L(
            'zero-ETL 統合は、途中でデータを変換できず、Aurora の表をそのまま複製します。データは変換サーバーを通らないので、新しい計算方法を反映する場所がありません。加工は、Redshift に入った後に行います。',
            'A zero-ETL integration cannot transform data on the way; it replicates the Aurora tables as they are. The data never passes the server, so the new formula is not applied anywhere. The transformation belongs after the data has reached Redshift.',
          ),
        },
        {
          slot: 'shape',
          when: { option: 'server' },
          verdict: 'bad',
          why: L(
            'Redshift には計算後の表しかないので、過去の分は Aurora から 3 年分を取り出し、変換サーバーで計算し直すことになります。元のデータを先に入れておき、後から SQL で加工する形（ELT）なら、取り出し直しは要りません。',
            'Redshift holds only the calculated tables, so the past three years have to be taken out of Aurora again and recalculated on the server. If the original data is loaded first and transformed with SQL afterwards (ELT), nothing has to be extracted again.',
          ),
        },
        {
          slot: 'shape',
          when: { all: [{ slot: 'shape', option: 'in-place' }, { slot: 'carry', option: 'integration' }] },
          verdict: 'bad',
          units: { t: 'down' },
          badge: L('書き込めない', 'Read-only'),
          why: L(
            'zero-ETL 統合の送り先になるデータベースは読み取り専用です。UPDATE は実行できず、その中に表やビューを作ることもできません。加工の結果は、別のデータベースに置きます。',
            'The destination database of a zero-ETL integration is read-only. UPDATE does not run there, and no tables or views can be created in it. Results of a transformation go into another database.',
          ),
        },
        {
          slot: 'shape',
          when: { option: 'in-place' },
          verdict: 'bad',
          why: L(
            '取り込んだ値を上書きして加工していたので、元の値が残っていません。新しい計算方法に必要な値は、Aurora から取り込み直すことになります。',
            'The loaded values had been overwritten, so the original values are gone. What the new formula needs has to be loaded from Aurora again.',
          ),
        },
        {
          slot: 'shape',
          verdict: 'good',
          badge: L('SQL を直す', 'SQL changed'),
          why: L(
            '元の表が Redshift にそのまま残っているので、ビューの SQL を直せば、過去の分も新しい計算になります。zero-ETL の送り先は読み取り専用ですが、別のデータベースに作ったビューから読めます。マテリアライズドビューにすると速く返せますが、次の更新までは前の結果のままです。',
            'The original tables are still in Redshift unchanged, so new SQL in the view applies the new formula to past data as well. The destination of a zero-ETL integration is read-only, but views in another database can read from it. A materialized view would answer faster, but it keeps the earlier result until its next refresh.',
          ),
        },
      ],
    },
  ],
  solution: { place: 'redshift', carry: 'integration', shape: 'views' },
  traps: [
    { pick: { place: 'writer' }, fails: 'orders-safe' },
    { pick: { place: 'reader' }, fails: 'fast' },
    { pick: { carry: 'export' }, fails: 'fresh' },
    { pick: { carry: 'glue' }, fails: 'fresh' },
    { pick: { shape: 'server' }, fails: 'redefine' },
    { pick: { shape: 'in-place' }, fails: 'redefine' },
  ],
  learnMore: [
    {
      title: L('Aurora ゼロ ETL 統合', 'Aurora zero-ETL integrations'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/AuroraUserGuide/zero-etl.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/zero-etl.html'),
    },
    {
      title: L('ゼロ ETL 統合を使用する場合の考慮事項（Amazon Redshift）', 'Considerations when using zero-ETL integrations with Amazon Redshift'),
      url: L('https://docs.aws.amazon.com/ja_jp/redshift/latest/mgmt/zero-etl.reqs-lims.html', 'https://docs.aws.amazon.com/redshift/latest/mgmt/zero-etl.reqs-lims.html'),
    },
    {
      title: L('列指向ストレージ（Amazon Redshift）', 'Columnar storage (Amazon Redshift)'),
      url: L('https://docs.aws.amazon.com/ja_jp/redshift/latest/dg/c_columnar_storage_disk_mem_mgmnt.html', 'https://docs.aws.amazon.com/redshift/latest/dg/c_columnar_storage_disk_mem_mgmnt.html'),
    },
  ],
};
