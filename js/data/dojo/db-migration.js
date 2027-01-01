/** Live database migration with a short cutover. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const DM_DUMP = { slot: 'move', option: 'dump' };
const DM_FULL = { slot: 'move', option: 'full-load' };
const DM_CHECKED = { slot: 'verify', option: ['counts', 'dms'] };

/** After the switch the application talks to the new database. */
const DM_ON_NEW = { 'old-db': 'idle', 'new-db': 'ok' };
const DM_BACK_ON_OLD = { 'old-db': 'ok', 'new-db': 'idle' };

const DM_WHY_STALE = L(
  '元のデータベースを残していたので、接続先を戻すことはできました。しかし元のデータは切り替えの時点で止まっていて、その後の注文は新しいデータベースにしかありません。戻ったとたんに、切り替え後の注文が消えて見えます。',
  'The old database was still there, so the application could be pointed back to it. Its data stopped at the switch, though, and the orders since then exist only in the new database. After going back, those orders are missing.',
);

export const scenario = {
  id: 'db-migration',
  genre: 'resilience',
  level: 'associate',
  exams: ['saa-c03', 'sap-c03', 'dea-c01'],
  title: L('止められない DB の引っ越し', 'Moving a database that cannot stop'),
  brief: L(
    '他社クラウドで動く EC サイトの MySQL データベースを、Amazon Aurora MySQL に移します。データが大きく、コピーには何時間もかかりますが、サイトを長く止めることはできません。注文を失わず、切り替えに失敗しても戻れる進め方を選んでください。テーブルの定義とインデックスは、移行先に用意してあります。',
    'Move the MySQL database of an online shop from another cloud to Amazon Aurora MySQL. The data is large and copying takes many hours, but the shop cannot stay down for long. Choose a way that loses no order and lets you go back if the switch fails. The table definitions and indexes already exist on the target.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Database Blog（英語）', 'AWS Database Blog'),
    title: L('Gearing up OLX Autos’ platform by migrating from GCP to AWS using AWS DMS', 'Gearing up OLX Autos’ platform by migrating from GCP to AWS using AWS DMS'),
    url: L(
      'https://aws.amazon.com/blogs/database/gearing-up-olx-autos-platform-by-migrating-from-gcp-to-aws-using-aws-dms/',
      'https://aws.amazon.com/blogs/database/gearing-up-olx-autos-platform-by-migrating-from-gcp-to-aws-using-aws-dms/',
    ),
    note: L(
      'フルロードと変更データキャプチャで先にコピーし、短い停止時間で切り替える進め方と、失敗に備える教訓を参考にしました。DMS のデータ検証と逆向きの複製は AWS のドキュメントに基づきます。出来事と数値は当サイトの創作です。',
      'We took the approach of copying ahead with full load and change data capture, switching in a short window, and the lesson to expect failure. DMS data validation and reverse replication come from AWS documentation. The events and the numbers are our own.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'src', kind: 'plain', label: L('他社クラウド', 'Other cloud'), short: L('移行元', 'Source'), layers: [3, 3], lanes: [0, 0] },
    { id: 'aws', kind: 'plain', label: L('AWS', 'AWS'), short: L('AWS', 'AWS'), layers: [3, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'app', layer: 1, lane: 1, glyph: 'compute', label: L('EC サイト', 'Online shop') },
    { id: 'switch-node', layer: 2, lane: 1, slot: 'cutover', unit: 'c' },
    { id: 'verify-node', layer: 2, lane: 2, slot: 'verify', unit: 'v' },
    { id: 'old-db', layer: 3, lane: 0, glyph: 'database', label: L('元の DB（MySQL）', 'Old DB (MySQL)'), short: L('元の DB\nMySQL', 'Old DB\nMySQL'), zone: 'src' },
    { id: 'move-node', layer: 3, lane: 1, slot: 'move', unit: 'm' },
    { id: 'new-db', layer: 3, lane: 2, glyph: 'database', state: 'standby', label: L('新しい DB（Aurora MySQL）', 'New DB (Aurora MySQL)'), short: L('新しい DB\nAurora', 'New DB\nAurora'), zone: 'aws' },
  ],
  links: [
    { from: 'move-node', to: 'new-db', style: 'replication' },
    { from: 'verify-node', to: 'new-db', style: 'aux', when: DM_CHECKED },
    { from: 'verify-node', to: 'old-db', style: 'aux', when: DM_CHECKED },
  ],
  slots: [
    {
      id: 'move',
      label: L('データの運び方', 'Moving the data'),
      ask: L('元のデータベースのデータを、どうやって移しますか？', 'How do you move the data out of the old database?'),
      options: [
        {
          id: 'dump',
          name: L('サイトを止めて、ダンプとリストア', 'Stop the shop, then dump and restore'),
          short: L('ダンプと\nリストア', 'Dump and\nrestore'),
          desc: L('書き込みを止めてからデータをファイルに書き出し、AWS へ送って新しいデータベースに読み込みます。', 'Writes stop first. The data is exported to files, sent to AWS and loaded into the new database.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 2 },
          units: { m: 'active' },
        },
        {
          id: 'full-load',
          name: L('AWS DMS のフルロード', 'AWS DMS full load'),
          short: L('DMS\nフルロード', 'DMS\nfull load'),
          desc: L('サイトを動かしたまま、AWS Database Migration Service のタスクが既存のデータをコピーします。', 'With the shop running, an AWS Database Migration Service task copies the existing data.'),
          glyph: 'workflow',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'cdc',
          name: L('AWS DMS のフルロードと CDC', 'AWS DMS full load and CDC'),
          short: L('DMS フル\n＋ CDC', 'DMS full\n+ CDC'),
          desc: L('既存のデータをコピーし、続けて変更データキャプチャ（CDC）で、元のデータベースの変更を反映し続けます。', 'The existing data is copied, then change data capture (CDC) keeps applying the changes made on the old database.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 2, ops: 1 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'verify',
      label: L('結果の確かめ方', 'Checking the result'),
      ask: L('データが正しく移ったことを、どう確かめますか？', 'How do you check that the data arrived correctly?'),
      options: [
        {
          id: 'none',
          name: L('タスクの正常終了を確認する', 'Check that the task finished without errors'),
          short: L('終了状態\nの確認', 'Task\nstatus'),
          desc: L('移行の処理がエラーなしで終わったことを確かめて、切り替えに進みます。', 'You confirm that the migration finished without errors and move on to the switch.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { v: 'bypass' },
        },
        {
          id: 'counts',
          name: L('テーブルごとの行数を比べる', 'Compare the row count of each table'),
          short: L('行数の\n比較', 'Row\ncounts'),
          desc: L('両方のデータベースで行数を数え、テーブルごとに一致するかを確かめます。', 'Rows are counted in both databases and compared table by table.'),
          glyph: 'report',
          attrs: { cost: 0, ops: 2 },
          units: { v: 'active' },
        },
        {
          id: 'dms',
          name: L('AWS DMS のデータ検証', 'AWS DMS data validation'),
          short: L('DMS\nデータ検証', 'DMS\nvalidation'),
          desc: L('DMS のデータ検証を有効にし、両方のデータベースの行を照合します。検証だけのタスクも作れます。', 'DMS data validation is turned on and matches the rows of both databases. A validation-only task is possible too.'),
          glyph: 'search',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { v: 'active' },
        },
      ],
    },
    {
      id: 'cutover',
      label: L('切り替え方', 'The switch'),
      ask: L('当日、どのように新しいデータベースへ切り替えますか？', 'How do you switch to the new database on the day?'),
      options: [
        {
          id: 'big-bang',
          name: L('予定時刻に接続先を変え、元の DB を停止', 'Switch at the set time and shut the old DB down'),
          short: L('一斉に\n切り替え', 'Switch\nat once'),
          desc: L('切り替えのための書き込み停止は設けず、予定時刻に接続先を変えます。元のデータベースは、その日のうちに停止して削除します。', 'The connection moves to the new database at the set time, with no write pause for the switch. The old database is shut down and deleted the same day.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'keep-old',
          name: L('書き込みを止めて切り替え、元の DB を残す', 'Pause writes, switch, and keep the old DB'),
          short: L('停止して\n元を残す', 'Pause and\nkeep old'),
          desc: L('書き込みを止め、未反映の変更がなくなるのを待って切り替えます。元のデータベースは、そのままの状態で残します。', 'Writes pause until no change is left to apply, then the connection moves. The old database is kept as it is.'),
          glyph: 'config',
          attrs: { cost: 1, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'reverse',
          name: L('書き込みを止めて切り替え、元の DB へ逆向きに複製', 'Pause writes, switch, and replicate back'),
          short: L('停止して\n逆向き複製', 'Pause and\nreplicate'),
          desc: L('書き込みを止め、未反映の変更がなくなるのを待って切り替えます。その後の変更は、元のデータベースへ複製します。', 'Writes pause until no change is left to apply, then the connection moves. Later changes are replicated to the old database.'),
          glyph: 'config',
          attrs: { cost: 2, ops: 2 },
          units: { c: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文', 'Orders'), path: ['users', 'app', 'cutover', ['old-db', 'new-db']] },
    { id: 'data', kind: 'request', label: L('移行するデータ', 'Data to move'), path: ['old-db', 'move'], base: 0, count: false },
  ],
  requirements: [
    {
      id: 'downtime',
      pillar: 'reliability',
      text: L('コピーの間も注文を受け続け、停止は切り替えの短い時間だけにする', 'Keep taking orders during the copy; stop only briefly for the switch'),
      check: { event: 'copy', flow: 'orders', step: 'overall', min: 0.99 },
      pass: L('コピーの間も、元のデータベースで注文を受け続けました。', 'The old database kept taking orders throughout the copy.'),
      fail: L('コピーが終わるまで、サイトは注文を受け付けられませんでした。', 'The shop could not take orders until the copy was done.'),
    },
    {
      id: 'no-loss',
      pillar: 'reliability',
      text: L('移行の途中に入った注文も、すべて新しい DB に移す', 'Carry over every order made during the migration'),
      checks: [
        { event: 'copy', flow: 'data', step: 'overall', min: 0.99 },
        { event: 'switch-day', slot: 'cutover' },
      ],
      pass: L('移行の途中に入った注文も、すべて新しいデータベースにそろいました。', 'Every order made during the migration reached the new database.'),
      fail: L('移行の途中に入った注文の一部が、新しいデータベースに届きませんでした。', 'Some orders made during the migration never reached the new database.'),
    },
    {
      id: 'correct',
      pillar: 'operations',
      text: L('移したデータの値の違いを、切り替えの前に見つける', 'Find wrong values in the moved data before the switch'),
      check: { event: 'switch-day', slot: 'verify' },
      pass: L('値の違う行を切り替えの前に見つけ、直してから進めました。', 'The rows with wrong values were found and fixed before the switch.'),
      fail: L('値の違う行に気付かないまま、切り替えてしまいました。', 'The switch went ahead with wrong values nobody had noticed.'),
    },
    {
      id: 'rollback',
      pillar: 'reliability',
      text: L('切り替えの後に問題が起きても、注文を失わずに元へ戻せる', 'Go back after the switch without losing orders'),
      check: { event: 'trouble', slot: 'cutover' },
      pass: L('切り替え後の注文も含めて、元のデータベースに戻せました。', 'The shop went back to the old database with the orders made since the switch.'),
      fail: L('注文を失わずに元のデータベースへ戻ることが、できませんでした。', 'There was no way back to the old database without losing orders.'),
    },
  ],
  events: [
    {
      id: 'copy',
      icon: 'transfer',
      title: L('コピー中も注文は入り続ける', 'Orders keep coming during the copy'),
      desc: L('データのコピーが始まりました。何時間もかかる間も、利用者は買い物を続けています。', 'The copy has started. It takes many hours, and customers keep shopping all the while.'),
      load: { data: 1 },
      rules: [
        {
          slot: 'move',
          at: 'cutover',
          when: { option: 'dump' },
          verdict: 'bad',
          pass: { orders: 0 },
          badge: L('書き込みを停止中', 'Writes stopped'),
          why: L(
            'ダンプとリストアでは、書き出し、転送、読み込みがすべて終わるまで切り替えられません。データが大きいほど停止時間が長くなり、その間の注文を受け付けられませんでした。',
            'With dump and restore, the switch has to wait until export, transfer and load are all done. The larger the data, the longer the outage, and no order could be taken meanwhile.',
          ),
        },
        {
          slot: 'move',
          when: { option: 'full-load' },
          verdict: 'bad',
          settled: { pass: { data: 0.4 } },
          why: L(
            'フルロードだけのタスクは、既存のデータを一度コピーして終わります。コピーを始めた後に入った注文や変更は、新しいデータベースに届きません。コピーが終わるまで書き込みを止められる場合に向く方法です。',
            'A full-load-only task copies the existing data once and ends. Orders and changes made after the copy began do not reach the new database. It suits cases where writes can stop until the copy is finished.',
          ),
        },
        {
          slot: 'move',
          verdict: 'good',
          impact: { badge: L('既存データをコピー', 'Copying data') },
          settled: { badge: L('変更を反映中', 'Applying changes') },
          why: L(
            'DMS はフルロードの間に起きた変更も取り込み、コピーの後に新しいデータベースへ反映し続けました。だから、サイトを動かしたまま両方をほぼ同じ状態に保てます。なお、DMS はセカンダリインデックスや外部キーを自動では作らないため、別に用意します。',
            'DMS also captured the changes made during the full load and kept applying them to the new database afterwards. The two databases stay nearly in step while the shop runs. DMS does not create secondary indexes or foreign keys automatically, so prepare them separately.',
          ),
        },
      ],
    },
    {
      id: 'switch-day',
      icon: 'update',
      title: L('切り替え当日、値の違う行がある', 'Switch day, with some wrong values'),
      desc: L('新しいデータベースの一部の行で、値が元と違っています。まだ誰も気付いていません。', 'Some rows in the new database hold values that differ from the original. Nobody has noticed yet.'),
      rules: [
        {
          slot: 'cutover',
          when: { all: [{ option: 'big-bang' }, DM_DUMP] },
          verdict: 'warn',
          nodes: DM_ON_NEW,
          why: L(
            '書き込みを止めたままコピーしていたので、取り残された注文はありませんでした。ただし元のデータベースを消すため、もう戻る場所がありません。',
            'Writes had been stopped during the copy, so no order was left behind. The old database is being deleted, though, so there is nowhere to go back to.',
          ),
        },
        {
          slot: 'cutover',
          when: { option: 'big-bang' },
          verdict: 'bad',
          nodes: DM_ON_NEW,
          impact: { pass: { orders: 0.8 } },
          why: L(
            '書き込みを止めずに切り替えたため、新しいデータベースにまだ反映されていなかった直前の注文が、取り残されました。レプリケーションには遅れがあるので、書き込みを止め、残った変更が反映されるのを待ってから切り替えます。',
            'Writes never stopped, so the last orders that had not been applied to the new database yet were left behind. Replication always lags a little: stop the writes, let the remaining changes apply, and only then switch.',
          ),
        },
        {
          slot: 'cutover',
          when: DM_FULL,
          verdict: 'warn',
          nodes: DM_ON_NEW,
          impact: { pass: { orders: 0.7 }, stop: 'throttle', badge: L('書き込みを停止', 'Writes paused') },
          why: L(
            '書き込みを止めて待ちましたが、変更を運ぶ CDC がないため、コピーの後に入った注文は、待っても届きません。',
            'Writes were paused, but without CDC nothing carries the changes, so orders made after the copy do not arrive however long you wait.',
          ),
        },
        {
          slot: 'cutover',
          when: DM_DUMP,
          verdict: 'good',
          nodes: DM_ON_NEW,
          why: L(
            'コピーのために止めていた書き込みを、新しいデータベースで再開しました。取り残された注文はありません。',
            'The writes that had been stopped for the copy resumed on the new database. No order was left behind.',
          ),
        },
        {
          slot: 'cutover',
          verdict: 'good',
          nodes: DM_ON_NEW,
          impact: { pass: { orders: 0.7 }, stop: 'throttle', badge: L('書き込みを停止', 'Writes paused') },
          why: L(
            '書き込みを短時間だけ止め、CDC の遅れがなくなり、残りの変更が反映されたのを確かめてから切り替えました。大半のデータは先にコピーしてあるので、停止は最後の差分を待つ間だけで済みます。',
            'Writes paused briefly, and the switch happened only after the CDC latency was gone and the remaining changes were applied. Most data had been copied ahead, so the pause lasted only as long as the final changes took.',
          ),
        },
        {
          slot: 'verify',
          when: { option: 'none' },
          verdict: 'bad',
          why: L(
            '処理が正常に終わっても、中身が同じとは限りません。値の違いは誰にも気付かれず、切り替えの後に利用者が見つけました。',
            'A task that finishes without errors does not prove that the contents match. Nobody noticed the wrong values until customers found them after the switch.',
          ),
        },
        {
          slot: 'verify',
          when: { all: [{ option: 'counts' }, DM_FULL] },
          verdict: 'bad',
          why: L(
            '行の数が合わず、コピーの後の注文が届いていないことは分かりました。しかし、行数の比較では、値の違う行は見つかりません。',
            'The counts did not match, which showed that orders made after the copy were missing. Counting rows does not find rows whose values differ, though.',
          ),
        },
        {
          slot: 'verify',
          when: { option: 'counts' },
          verdict: 'bad',
          why: L(
            '行の数は一致していたので、問題なしと判断しました。行数の比較で分かるのは行の過不足だけで、値の違いは見つかりません。',
            'The counts matched, so the data was declared fine. Counting rows finds missing or extra rows, not rows whose values differ.',
          ),
        },
        {
          slot: 'verify',
          when: DM_FULL,
          verdict: 'warn',
          why: L(
            'DMS が両方の行を比べ、値の違う行を不一致として報告しました。ただし、フルロードの後の変更が届いていないので、切り替えの時点では、ほかにも違いが残っています。',
            'DMS compared the rows on both sides and reported the wrong ones as mismatches. Changes made after the full load never arrived, though, so other differences remain at the switch.',
          ),
        },
        {
          slot: 'verify',
          verdict: 'good',
          why: L(
            'DMS のデータ検証は、移行元の行と移行先の対応する行を比べ、違いがあれば報告します。値の違う行が不一致として見つかり、直してから切り替えられました。検証には、主キーか一意のインデックスが必要です。',
            'DMS data validation compares each source row with its counterpart on the target and reports differences. The wrong rows showed up as mismatches and were fixed before the switch. Validation needs a primary key or a unique index.',
          ),
        },
      ],
    },
    {
      id: 'trouble',
      icon: 'crash',
      title: L('翌日、新しい環境で不具合', 'The next day, the new environment fails'),
      desc: L('新しいデータベースで一部の処理が失敗し始めました。原因が分かるまで、元の環境に戻すことにします。', 'Some operations start failing on the new database. You decide to go back until the cause is known.'),
      rules: [
        {
          slot: 'cutover',
          when: { option: 'big-bang' },
          verdict: 'bad',
          pass: { orders: 0.5 },
          nodes: { 'old-db': 'down', 'new-db': 'ok' },
          why: L(
            '元のデータベースを消していたため、戻る場所がありませんでした。原因を直すまで、不具合のある環境で動かし続けるしかありません。',
            'The old database had been deleted, so there was nowhere to go back to. The shop had to keep running on the faulty environment until the cause was fixed.',
          ),
        },
        {
          slot: 'cutover',
          when: { option: 'keep-old' },
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, nodes: DM_ON_NEW },
          settled: { nodes: DM_BACK_ON_OLD, badge: L('古いデータに戻る', 'Back on old data') },
          why: DM_WHY_STALE,
        },
        {
          slot: 'cutover',
          verdict: 'good',
          impact: { pass: { orders: 0.5 }, nodes: DM_ON_NEW },
          settled: { nodes: DM_BACK_ON_OLD, badge: L('元の DB へ戻す', 'Back to old DB') },
          why: L(
            '切り替えの後、向きを逆にした CDC のタスクが、新しいデータベースの変更を元のデータベースへ反映し続けていました。残りの変更が反映されるのを待ってから接続先を戻したので、切り替え後の注文も失わずに再開できました。',
            'After the switch, a CDC task running in the opposite direction kept applying the changes of the new database to the old one. The application was pointed back once the remaining changes had been applied, so the orders made since the switch were kept too.',
          ),
        },
      ],
    },
  ],
  solution: { move: 'cdc', verify: 'dms', cutover: 'reverse' },
  traps: [
    { pick: { move: 'dump' }, fails: 'downtime' },
    { pick: { move: 'full-load' }, fails: 'no-loss' },
    { pick: { verify: 'none' }, fails: 'correct' },
    { pick: { verify: 'counts' }, fails: 'correct' },
    { pick: { cutover: 'big-bang' }, fails: 'no-loss' },
    { pick: { cutover: 'keep-old' }, fails: 'rollback' },
  ],
  learnMore: [
    {
      title: L('AWS DMS を使用した継続的なレプリケーション用のタスクの作成', 'Creating tasks for ongoing replication using AWS DMS'),
      url: L('https://docs.aws.amazon.com/ja_jp/dms/latest/userguide/CHAP_Task.CDC.html', 'https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Task.CDC.html'),
    },
    {
      title: L('AWS DMS データ検証', 'AWS DMS data validation'),
      url: L('https://docs.aws.amazon.com/ja_jp/dms/latest/userguide/CHAP_Validating.html', 'https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Validating.html'),
    },
    {
      title: L('AWS Database Migration Service のベストプラクティス', 'Best practices for AWS Database Migration Service'),
      url: L('https://docs.aws.amazon.com/ja_jp/dms/latest/userguide/CHAP_BestPractices.html', 'https://docs.aws.amazon.com/dms/latest/userguide/CHAP_BestPractices.html'),
    },
    {
      title: L('カットオーバーステージ', 'Cutover stage'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/best-practices-migration-cutover/cutover-stage.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/best-practices-migration-cutover/cutover-stage.html'),
    },
  ],
};
