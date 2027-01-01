/** Replicating changing business data into a data lake. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const CL_ICEBERG = { slot: 'format', option: 'iceberg-table' };
const CL_APPEND = { slot: 'format', option: 'append' };
const CL_CSV = { slot: 'format', option: 'csv' };

/** Changes wait for the nightly rebuild of the CSV file. */
const CL_CSV_WAITS = { slot: 'format', when: CL_CSV, pass: { changes: 0, edits: 0 }, stop: { changes: 'queue', edits: 'queue' } };
/** The nightly CSV needs no upkeep, and snapshots exist in Iceberg tables only. */
const CL_UPKEEP_UNUSED = {
  slot: 'upkeep',
  when: { any: [CL_CSV, { all: [CL_APPEND, { slot: 'upkeep', option: 'snapshots' }] }] },
  units: { u: 'idle' },
};

export const scenario = {
  id: 'cdc-lake',
  genre: 'data',
  level: 'professional',
  exams: ['dea-c01', 'sap-c03'],
  title: L('更新も削除もある業務データをデータレイクに写す', 'Copy business data with updates and deletes into a data lake'),
  brief: L(
    '予約システムの Amazon Aurora から、S3 のデータレイクへデータを写します。AWS DMS が追加、更新、削除を 1 件ずつ取り出し、Kinesis Data Streams と Amazon Data Firehose を通して S3 に届けます。アナリストは Athena で普通の SELECT を書き、5 分以内の内容で、予約 1 件を最新の 1 行として読みたいと考えています。数か月たっても使い続けられる構成を選んでください。',
    'Data from the Amazon Aurora database of a booking system is copied to a data lake in S3. AWS DMS captures every insert, update and delete, and the changes reach S3 through Kinesis Data Streams and Amazon Data Firehose. Analysts want to write plain SELECT statements in Athena and see each booking as one current row, no more than five minutes old. Choose a design that still works well after several months.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Architecture Blog（英語）', 'AWS Architecture Blog'),
    title: L(
      'How United Airlines streams database changes to Apache Iceberg with Amazon Data Firehose',
      'How United Airlines streams database changes to Apache Iceberg with Amazon Data Firehose',
    ),
    url: L(
      'https://aws.amazon.com/blogs/architecture/how-united-airlines-streams-database-changes-to-apache-iceberg-with-amazon-data-firehose/',
      'https://aws.amazon.com/blogs/architecture/how-united-airlines-streams-database-changes-to-apache-iceberg-with-amazon-data-firehose/',
    ),
    note: L(
      'United Airlines が、Aurora MySQL の変更を DMS、Kinesis Data Streams、Firehose で Iceberg の表に届けた事例です。主キーでの分散、コンパクション、古いスナップショットの削除も記事で勧められています。予約データという設定、出来事、数値は当サイトの創作です。',
      'United Airlines delivers changes from Aurora MySQL to Iceberg tables through DMS, Kinesis Data Streams and Firehose. The article also recommends spreading records by primary key, compaction and expiring old snapshots. The booking data, the events and the numbers here are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'stream', kind: 'plain', label: L('Kinesis Data Streams のシャード', 'Shards of Kinesis Data Streams'), short: L('Kinesis', 'Kinesis'), layers: [2, 2], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'booking-db', layer: 0, lane: 1, glyph: 'database', label: L('予約システムの Aurora', 'Aurora of the booking system'), short: L('予約の\nAurora', 'Booking\nAurora') },
    { id: 'dms', layer: 1, lane: 1, glyph: 'link', label: L('AWS DMS（変更の取り出し）', 'AWS DMS (captures changes)'), short: L('AWS DMS', 'AWS DMS') },
    { id: 'shard-b', layer: 2, lane: 1, slot: 'key', unit: 'b', zone: 'stream' },
    { id: 'shard-a', layer: 2, lane: 0, slot: 'key', unit: 'a', zone: 'stream' },
    { id: 'shard-c', layer: 2, lane: 2, slot: 'key', unit: 'c', zone: 'stream' },
    { id: 'firehose', layer: 3, lane: 1, glyph: 'stream', label: L('Amazon Data Firehose', 'Amazon Data Firehose'), short: L('Data\nFirehose', 'Data\nFirehose') },
    { id: 'table', layer: 4, lane: 1, slot: 'format', unit: 't' },
    { id: 'analysts', layer: 4, lane: 0, glyph: 'report', label: L('アナリスト（Athena）', 'Analysts (Athena)'), short: L('アナリスト\n（Athena）', 'Analysts\n(Athena)') },
    { id: 'care', layer: 4, lane: 2, slot: 'upkeep', unit: 'u' },
  ],
  links: [
    { from: 'care', to: 'table', style: 'aux', when: { all: [CL_ICEBERG, { not: { slot: 'upkeep', option: 'buffer' } }] } },
    { from: 'care', to: 'firehose', style: 'aux', when: { all: [{ not: CL_CSV }, { slot: 'upkeep', option: 'buffer' }] } },
  ],
  slots: [
    {
      id: 'format',
      label: L('S3 での表の形', 'Table in S3'),
      ask: L('取り出した変更を、S3 にどんな形で残しますか？', 'In what form are the captured changes kept in S3?'),
      options: [
        {
          id: 'iceberg-table',
          name: L('Apache Iceberg の表に反映する', 'Apply them to an Apache Iceberg table'),
          short: L('Iceberg\nの表', 'Iceberg\ntable'),
          desc: L('予約番号を一意のキーに指定し、Firehose が追加、更新、削除を Iceberg の表に書き込みます。', 'The booking number is set as the unique key, and Firehose writes inserts, updates and deletes to an Iceberg table.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 1 },
          units: { t: 'active' },
        },
        {
          id: 'append',
          name: L('Parquet ファイルを日付別に追記する', 'Append Parquet files by date'),
          short: L('Parquet\nを追記', 'Parquet,\nappended'),
          desc: L('変更 1 件を 1 行として Parquet に変換し、日付ごとのプレフィックスに書き足します。', 'Each change becomes one row in Parquet, added under a prefix for its date.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 0 },
          units: { t: 'active' },
        },
        {
          id: 'csv',
          name: L('毎晩、表全体の CSV を作り直す', 'Rebuild a CSV file of the whole table nightly'),
          short: L('毎晩\nCSV を更新', 'Nightly\nCSV file'),
          desc: L('1 日分の変更をためておき、夜間のジョブが全件の CSV ファイルを作り直して置き換えます。', 'The changes of a day are collected, and a nightly job rebuilds and replaces a CSV file with every row.'),
          glyph: 'storage',
          attrs: { cost: 3, ops: 2 },
          units: { t: 'active' },
        },
      ],
    },
    {
      id: 'key',
      label: L('シャードへの分け方', 'Split across shards'),
      ask: L('変更を Kinesis のシャードに分けるパーティションキーに、何を使いますか？', 'What is the partition key that spreads the changes across Kinesis shards?'),
      options: [
        {
          id: 'table-name',
          name: L('スキーマと表の名前', 'Schema and table name'),
          short: L('表の名前', 'Table name'),
          unitShort: { a: L('空いた\nシャード', 'Unused\nshard'), b: L('表の名前\nで分ける', 'By table\nname'), c: L('空いた\nシャード', 'Unused\nshard') },
          desc: L('変更があった表の名前をキーにします。同じ表の変更は、同じシャードに入ります。', 'The name of the changed table is the key. Changes to the same table go to the same shard.'),
          glyph: 'stream',
          attrs: { cost: 1, ops: 0 },
          units: { a: 'idle', b: 'active', c: 'idle' },
        },
        {
          id: 'transaction',
          name: L('変更のトランザクション ID', 'Transaction ID of the change'),
          short: L('トランザク\nション ID', 'Transaction\nID'),
          unitShort: { a: L('トランザク\nション ID', 'Transaction\nID'), b: L('トランザク\nション ID', 'Transaction\nID'), c: L('トランザク\nション ID', 'Transaction\nID') },
          desc: L('変更を記録したトランザクションの ID をキーにします。同じトランザクションの変更は、同じシャードに入ります。', 'The ID of the transaction that made the change is the key. Changes of one transaction go to the same shard.'),
          glyph: 'stream',
          attrs: { cost: 1, ops: 0 },
          units: { a: 'active', b: 'active', c: 'active' },
        },
        {
          id: 'primary-key',
          name: L('行の主キー（予約番号）', 'Primary key of the row (booking number)'),
          short: L('主キー', 'Primary key'),
          unitShort: { a: L('主キーで\n分ける', 'By primary\nkey'), b: L('主キーで\n分ける', 'By primary\nkey'), c: L('主キーで\n分ける', 'By primary\nkey') },
          desc: L('変更があった行の主キーをキーにします。同じ予約の変更は、同じシャードに入ります。', 'The primary key of the changed row is the key. Changes to the same booking go to the same shard.'),
          glyph: 'stream',
          attrs: { cost: 1, ops: 0 },
          units: { a: 'active', b: 'active', c: 'active' },
        },
      ],
    },
    {
      id: 'upkeep',
      label: L('ファイルの手入れ', 'Looking after files'),
      ask: L('増え続けるファイルを、どう手入れしますか？', 'How do you look after the growing number of files?'),
      options: [
        {
          id: 'buffer',
          name: L('Firehose のバッファ時間を 1 分から 15 分に延ばす', 'Raise the Firehose buffer interval from 1 to 15 minutes'),
          short: L('バッファ\n15 分', 'Buffer of\n15 minutes'),
          desc: L('Firehose が変更をためる時間を最長にして、書き込みの回数を減らします。', 'Firehose collects changes for the longest possible time, so it writes less often.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'lifecycle',
          name: L('コンパクションと S3 ライフサイクルルール', 'Compaction and an S3 Lifecycle rule'),
          short: L('まとめる＋\nライフサイクル', 'Compact +\nLifecycle'),
          desc: L('AWS Glue Data Catalog が小さなファイルをまとめます。作成から 30 日たったファイルは、S3 のライフサイクルルールで消します。', 'AWS Glue Data Catalog combines small files. Files older than 30 days are removed by an S3 Lifecycle rule.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { u: 'active' },
        },
        {
          id: 'snapshots',
          name: L('コンパクションとスナップショットの保持期限', 'Compaction and snapshot retention'),
          short: L('まとめる＋\n保持期限', 'Compact +\nretention'),
          desc: L('AWS Glue Data Catalog が小さなファイルをまとめます。30 日たったスナップショットは、Glue の保持設定で消します。', 'AWS Glue Data Catalog combines small files. Snapshots older than 30 days are removed by the retention setting of Glue.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { u: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'changes', kind: 'request', label: L('データの変更', 'Changes'), path: ['booking-db', 'dms', 'key', 'firehose', 'format'] },
    { id: 'edits', kind: 'request', label: L('同じ予約への続けての変更', 'Quick changes to one booking'), path: ['booking-db', 'dms', 'key', 'firehose', 'format'], base: 0 },
    { id: 'sql', kind: 'request', label: L('アナリストの SQL', 'Analyst queries'), path: ['analysts', 'format'], base: 0.3 },
  ],
  baseline: {
    rules: [CL_CSV_WAITS, CL_UPKEEP_UNUSED],
  },
  requirements: [
    {
      id: 'current-row',
      pillar: 'reliability',
      text: L('更新や削除があっても、普通の SELECT で予約 1 件が最新の 1 行に見える', 'A plain SELECT shows each booking as one current row, even after updates and deletes'),
      check: { event: 'cancel', flow: 'edits', step: 'overall', min: 0.99 },
      pass: L('続けて起きた変更が正しい順序で 1 行にまとまり、キャンセルした予約が残らない表になりました。', 'The quick changes end up as one row in the right order, and no cancelled booking stays in the table.'),
      fail: L('キャンセルした予約が、表に残ってしまいました。', 'The cancelled booking stayed in the table.'),
    },
    {
      id: 'fresh',
      pillar: 'performance',
      text: L('業務データの変更を、5 分以内にアナリストへ届ける', 'Bring changes to the analysts within five minutes'),
      check: { event: 'cancel', flow: 'sql', step: 'overall', min: 0.99 },
      pass: L('アナリストは、5 分以内の内容を読めました。', 'The analysts read data less than five minutes old.'),
      fail: L('アナリストが読んだのは、5 分より前の古い内容でした。', 'The analysts read data that was more than five minutes old.'),
    },
    {
      id: 'bulk',
      pillar: 'performance',
      text: L('1 つの表に変更が集中しても、遅れずに運ぶ', 'Keep up when the changes pile up in one table'),
      check: { event: 'bulk', flow: 'changes', step: 'overall', min: 0.99 },
      pass: L('1 つの表に集中した変更を、複数のシャードで分けて運びました。', 'The changes to one table were carried by several shards.'),
      fail: L('変更が 1 つのシャードに集中し、運びきれませんでした。', 'The changes piled up in one shard, which could not carry them.'),
    },
    {
      id: 'lasting',
      pillar: 'cost',
      text: L('数か月たっても、表を正しく速く読め、保存するファイルも増えすぎない', 'After months, the table can still be read correctly and fast, and the stored files stay in check'),
      check: { event: 'months', slot: ['upkeep', 'format'] },
      pass: L('数か月たっても表は読め、余分なファイルもたまりませんでした。', 'After several months the table could be read, and no surplus files had piled up.'),
      fail: L('数か月の間に、読むのが遅くなったか、必要なファイルまで失われました。', 'Over the months, reads became slow or files that were still needed got lost.'),
    },
  ],
  events: [
    {
      id: 'cancel',
      icon: 'update',
      title: L('予約の変更から数秒後にキャンセル', 'A booking is changed and cancelled seconds later'),
      desc: L('利用者が座席を変え、その数秒後に予約を取り消しました。業務 DB では、更新と削除が続けて起きています。', 'A traveller changes the seat and cancels the booking a few seconds later. The database records an update and then a delete.'),
      load: { edits: 0.6, sql: 1 },
      rules: [
        {
          slot: 'format',
          when: CL_APPEND,
          verdict: 'bad',
          pass: { edits: 0 },
          badge: L('履歴が並ぶ', 'Every version'),
          why: L(
            'ファイルに書き足すだけなので、最初の予約、座席の変更、キャンセルが別々の行として残り、普通の SELECT では全部が見えます。最新の行だけを選ぶ SQL を毎回書けば計算できますが、履歴をすべて読むことになります。',
            'Files are only added, so the first booking, the seat change and the cancellation stay as separate rows, and a plain SELECT shows them all. SQL that picks the latest row would work, but it has to be written every time and reads the whole history.',
          ),
        },
        {
          slot: 'format',
          when: CL_CSV,
          verdict: 'bad',
          pass: { changes: 0, edits: 0, sql: 0 },
          stop: { changes: 'queue', edits: 'queue', sql: 'stale' },
          badge: L('昨夜の内容', 'Last night\'s'),
          why: L(
            '更新や削除は夜間の作り直しまで反映されず、アナリストは昨夜の内容を読みました。少しの変更でも全件を書き直すので、回数を増やして間に合わせるのも現実的ではありません。',
            'Updates and deletes wait for the nightly rebuild, so the analysts read last night\'s data. Every rebuild rewrites all rows however few have changed, so running it every few minutes is not practical either.',
          ),
        },
        {
          slot: 'format',
          verdict: 'good',
          badge: L('1 件 1 行', 'One row each'),
          why: L(
            'Iceberg の表では、行単位の更新と削除ができます。Firehose は一意のキーで行を見つけ、更新なら古い行を消す印と新しい行を、削除なら消す印を書きます。Athena が読むときに反映するので、普通の SELECT で最新の状態が見えます。',
            'An Iceberg table supports updates and deletes of single rows. Firehose finds the row by its unique key and writes a delete marker, plus a new row for an update. Athena applies them when it reads, so a plain SELECT shows the current state.',
          ),
        },
        {
          slot: 'key',
          when: { all: [{ slot: 'key', option: 'transaction' }, { not: CL_APPEND }] },
          verdict: 'bad',
          pass: { edits: 0 },
          badge: L('順序が入れ替わる', 'Out of order'),
          why: L(
            'Kinesis Data Streams が順序を守るのは、1 つのシャードの中だけです。座席の変更とキャンセルは別のトランザクションなので、別のシャードに入ることがあります。キャンセルが先に反映されると、消したはずの予約が後から書き戻されます。',
            'Kinesis Data Streams keeps the order only within a shard. The seat change and the cancellation are separate transactions, so they can end up in different shards. When the cancellation is applied first, the later update writes the cancelled booking back.',
          ),
        },
        {
          slot: 'key',
          when: { option: 'primary-key' },
          verdict: 'good',
          why: L(
            '同じパーティションキーのレコードは、同じシャードに入ります。主キーをキーにしたので、同じ予約への変更は、起きた順序のまま届きました。',
            'Records with the same partition key go to the same shard. With the primary key as the key, the changes to one booking arrived in the order they happened.',
          ),
        },
        { ...CL_UPKEEP_UNUSED },
        {
          slot: 'upkeep',
          at: 'format',
          when: { option: 'buffer' },
          verdict: 'bad',
          pass: { sql: 0 },
          stop: { sql: 'stale' },
          why: L(
            'Firehose が変更をためている間は、S3 の表に何も書かれません。15 分ためる設定では、5 分以内という条件を満たせませんでした。バッファを長くするとファイルは減りますが、その分だけ届くのが遅れます。',
            'While Firehose is collecting changes, nothing is written to the table in S3. Collecting for 15 minutes breaks the five-minute target. A longer buffer means fewer files, but the data arrives later by the same amount.',
          ),
        },
      ],
    },
    {
      id: 'bulk',
      icon: 'surge',
      title: L('運休で、予約の表に変更が集中する', 'Cancelled services flood the bookings table'),
      desc: L('悪天候で多くの便が運休になり、予約の表だけで、変更がいつもの 10 倍になりました。', 'Bad weather cancels many services, and the bookings table alone sees ten times the usual changes.'),
      load: { changes: 10 },
      rules: [
        {
          slot: 'key',
          when: { option: 'table-name' },
          verdict: 'bad',
          pass: { changes: 0.3 },
          stop: { changes: 'throttle' },
          units: { b: 'overload' },
          badge: { b: L('1 つに集中', 'All in one') },
          why: L(
            '予約の表の変更はキーがすべて同じなので、1 つのシャードに集まります。1 シャードが受け取れる量には上限があり、残りのシャードは空いたままです。シャードを増やしても、この偏りは変わりません。',
            'All changes to the bookings table have the same key and end up in one shard. A shard can take in only so much, and the other shards stay unused. Adding shards does not change this.',
          ),
        },
        {
          slot: 'key',
          when: { option: 'transaction' },
          verdict: 'good',
          why: L(
            'トランザクションごとにキーが変わるので、変更は複数のシャードに分かれ、量の上では運びきれました。',
            'Each transaction has its own key, so the changes were spread over several shards, and the volume could be carried.',
          ),
        },
        {
          slot: 'key',
          verdict: 'good',
          why: L(
            '予約番号は種類が多いので、変更は複数のシャードに分かれました。同じ予約の順序を守りながら、1 つの表への集中にも耐えられます。',
            'There are many different booking numbers, so the changes were spread over several shards. The order within each booking is kept, and a rush on one table is no problem.',
          ),
        },
        CL_CSV_WAITS,
        CL_UPKEEP_UNUSED,
      ],
    },
    {
      id: 'months',
      icon: 'grow',
      title: L('数か月後、ファイルが増え続けている', 'Several months later, the files keep growing'),
      desc: L('変更は休みなく届き、S3 への書き込みが何万回も積み重なりました。アナリストは毎日、表全体を集計しています。', 'Changes have arrived without a break, and tens of thousands of writes to S3 have built up. The analysts total the whole table every day.'),
      load: { sql: 2 },
      rules: [
        {
          slot: 'format',
          when: { all: [CL_APPEND, { slot: 'upkeep', option: 'lifecycle' }] },
          verdict: 'bad',
          latency: { sql: 1 },
          badge: L('古い行が消える', 'Old rows lost'),
          why: L(
            '変更を書き足すだけの表では、30 日より前に予約されて変更のない行は、古いファイルにしかありません。ライフサイクルルールがそのファイルを消したので、有効な予約まで失われました。',
            'In a table that only grows by appending, a booking made more than 30 days ago and never changed exists only in an old file. The Lifecycle rule removed that file, and valid bookings were lost with it.',
          ),
        },
        {
          slot: 'format',
          when: CL_APPEND,
          verdict: 'bad',
          latency: { sql: 2 },
          units: { t: 'overload' },
          why: L(
            '変更のたびに行が増えるだけで、古い行はまとめられず、消えもしません。予約の件数が変わらなくても、読む量と保存する量は増え続けます。',
            'Every change only adds a row; old rows are neither merged nor removed. The amount read and stored keeps growing even if the number of bookings does not.',
          ),
        },
        {
          slot: 'format',
          when: CL_CSV,
          verdict: 'warn',
          pass: { changes: 0 },
          stop: { changes: 'queue' },
          why: L(
            '毎晩置き換えるので、余分なファイルはたまりません。ただし、CSV は行単位の形式で、1 列だけの集計でも全体を読みます。',
            'The file is replaced every night, so no surplus files pile up. But CSV is a row-based format, and even a total over one column reads the whole file.',
          ),
        },
        { ...CL_UPKEEP_UNUSED },
        {
          slot: 'upkeep',
          when: CL_APPEND,
        },
        {
          slot: 'upkeep',
          at: 'format',
          when: { option: 'buffer' },
          verdict: 'bad',
          latency: { sql: 1 },
          why: L(
            '書き込みの回数は減りましたが、たまったファイルはまとめられないままです。更新や削除のたびに書かれる「消す印」のファイルも残り、読むたびに突き合わせる手間が増えていきます。',
            'There are fewer writes, but the files that have piled up are never combined. The delete markers written for every update and delete stay as well, and matching them takes more and more work on each read.',
          ),
        },
        {
          slot: 'upkeep',
          at: 'format',
          when: { option: 'lifecycle' },
          verdict: 'bad',
          pass: { sql: 0 },
          badge: L('ファイルがない', 'Files missing'),
          why: L(
            'ライフサイクルルールは、作成からの日数だけを見てファイルを消します。変更のない予約のファイルは、古くても今の表が使っています。それが消えたので、クエリが失敗しました。Iceberg の表のファイルは、S3 で直接消さず、Iceberg の仕組みで消します。',
            'A Lifecycle rule removes files by age alone. Files with bookings that never change are old but still part of the current table. They were removed, and the queries failed. Files of an Iceberg table are removed through Iceberg, not directly in S3.',
          ),
        },
        {
          slot: 'upkeep',
          verdict: 'good',
          badge: L('まとめて掃除', 'Tidied up'),
          why: L(
            'コンパクションが小さなファイルをまとめるので、読む速さを保てます。Iceberg は書き込みのたびにスナップショットを作り、まとめる前のファイルも、古いスナップショットが使う間は残ります。期限を過ぎたスナップショットと、もう使われないファイルを消すので、保存する量も抑えられます。',
            'Compaction combines small files and keeps reads fast. Iceberg creates a snapshot with every write, and the files from before compaction stay while an old snapshot uses them. Expired snapshots are removed with the files that are no longer needed, so the stored amount stays in check too.',
          ),
        },
      ],
    },
  ],
  solution: { format: 'iceberg-table', key: 'primary-key', upkeep: 'snapshots' },
  traps: [
    { pick: { format: 'append' }, fails: 'current-row' },
    { pick: { format: 'csv' }, fails: 'fresh' },
    { pick: { key: 'table-name' }, fails: 'bulk' },
    { pick: { key: 'transaction' }, fails: 'current-row' },
    { pick: { upkeep: 'buffer' }, fails: 'fresh' },
    { pick: { upkeep: 'lifecycle' }, fails: 'lasting' },
  ],
  learnMore: [
    {
      title: L('Amazon S3 での Iceberg ワークロードの使用（AWS 規範ガイダンス）', 'Using Iceberg workloads in Amazon S3 (AWS Prescriptive Guidance)'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/apache-iceberg-on-aws/best-practices-workloads.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/apache-iceberg-on-aws/best-practices-workloads.html'),
    },
    {
      title: L('考慮事項と制限事項（Firehose から Iceberg の表への配信）', 'Considerations and limitations (Firehose to Iceberg tables)'),
      url: L('https://docs.aws.amazon.com/ja_jp/firehose/latest/dev/apache-iceberg-considerations.html', 'https://docs.aws.amazon.com/firehose/latest/dev/apache-iceberg-considerations.html'),
    },
    {
      title: L('Iceberg テーブルの最適化（AWS Glue）', 'Optimizing Iceberg tables (AWS Glue)'),
      url: L('https://docs.aws.amazon.com/ja_jp/glue/latest/dg/table-optimizers.html', 'https://docs.aws.amazon.com/glue/latest/dg/table-optimizers.html'),
    },
    {
      title: L('AWS Database Migration Service のターゲットとしての Amazon Kinesis Data Streams の使用', 'Using Amazon Kinesis Data Streams as a target for AWS Database Migration Service'),
      url: L('https://docs.aws.amazon.com/ja_jp/dms/latest/userguide/CHAP_Target.Kinesis.html', 'https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Target.Kinesis.html'),
    },
  ],
};
