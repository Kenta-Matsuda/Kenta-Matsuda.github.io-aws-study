/** Moving a whole data center of servers before a fixed date. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

/** Practice nodes: they never answer requests themselves, they only decide how the servers fare. */
const SM_NOT_IN_PATH = { work: [] };
const SM_ON_OLD = { 'old-srv': 'ok', 'new-srv': 'idle' };
const SM_ON_NEW = { 'old-srv': 'idle', 'new-srv': 'ok' };
const SM_ON_BOTH = { 'old-srv': 'ok', 'new-srv': 'ok' };

export const scenario = {
  id: 'server-move',
  genre: 'migrate',
  level: 'associate',
  exams: ['sap-c03', 'soa-c03', 'saa-c03'],
  title: L('データセンターを期限までに閉じる', 'Closing a data center by a fixed date'),
  brief: L(
    '契約が切れる 3 か月後までに、データセンターで動く仮想サーバー 40 台を AWS の EC2 に移します。OS もアプリも今回は変えません。設定の記録が残っていないサーバーも多くあります。業務を止められるのは、切り替え当日の短い時間だけです。期限に間に合い、問題が起きても元に戻せる進め方を選んでください。',
    'The contract of a data center ends in three months, and its 40 virtual servers have to move to Amazon EC2 by then. Neither the operating systems nor the applications change this time. Many of the servers have no record of how they were set up. Business can stop only for a short time on the day of the switch. Choose a way that meets the date and lets you go back if something is wrong.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Transform MGN ユーザーガイド（英語）', 'AWS Transform MGN User Guide'),
    title: L('Best practices for AWS Transform MGN', 'Best practices for AWS Transform MGN'),
    url: L(
      'https://docs.aws.amazon.com/ja_jp/mgn/latest/ug/best_practices_mgn.html',
      'https://docs.aws.amazon.com/mgn/latest/ug/best_practices_mgn.html',
    ),
    note: L(
      '全台を切り替えの 2 週間以上前にテストし、切り替えたインスタンスが正しく動くまで元のサーバーを切り離さないという推奨をもとにしました。会社の設定、台数、出来事は当サイトの創作です。',
      'Based on the advice to test every server at least two weeks ahead and to keep the source servers until the launched cutover instances work as expected. The company, the number of servers and the events are ours.',
    ),
  },
  layers: 3,
  zones: [
    { id: 'dc', kind: 'plain', label: L('データセンター', 'Data center'), short: L('データセンター', 'Data center'), layers: [1, 2], lanes: [0, 0] },
    { id: 'aws', kind: 'plain', label: L('AWS', 'AWS'), short: L('AWS', 'AWS'), layers: [1, 2], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'old-srv', layer: 1, lane: 0, glyph: 'onprem', label: L('元のサーバー 40 台', '40 old servers'), short: L('元の\nサーバー', 'Old\nservers'), zone: 'dc' },
    { id: 'carry-node', layer: 1, lane: 1, slot: 'carry', unit: 'c' },
    { id: 'new-srv', layer: 1, lane: 2, glyph: 'compute', label: L('EC2 インスタンス', 'EC2 instances'), short: L('EC2', 'EC2'), zone: 'aws' },
    { id: 'old-plan', layer: 2, lane: 0, slot: 'old', unit: 'o', zone: 'dc' },
    { id: 'test-plan', layer: 2, lane: 2, slot: 'rehearse', unit: 't', zone: 'aws' },
  ],
  links: [
    { from: 'carry-node', to: 'new-srv', style: 'replication' },
    { from: 'old-plan', to: 'old-srv', style: 'aux' },
    { from: 'test-plan', to: 'new-srv', style: 'aux' },
  ],
  slots: [
    {
      id: 'carry',
      label: L('サーバーの運び方', 'Moving the servers'),
      ask: L('40 台のサーバーを、どうやって EC2 に移しますか？', 'How do the 40 servers get to EC2?'),
      options: [
        {
          id: 'image',
          name: L('VM Import/Export でイメージを取り込む', 'Import images with VM Import/Export'),
          short: L('VM イメージ\nの取り込み', 'VM image\nimport'),
          desc: L('仮想マシンを止めてイメージに書き出し、Amazon S3 へ送って AMI に変換します。', 'Each virtual machine is shut down and exported as an image, which is sent to Amazon S3 and converted to an AMI.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 2 },
          units: { c: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'rebuild',
          name: L('EC2 に OS とアプリを入れ直す', 'Reinstall the OS and applications on EC2'),
          short: L('EC2 に\n入れ直す', 'Reinstall\non EC2'),
          desc: L('新しいインスタンスに OS とアプリをインストールし、いまの設定を調べて同じように設定します。', 'The OS and applications are installed on new instances, and today\'s settings are looked up and applied again.'),
          glyph: 'config',
          attrs: { cost: 1, ops: 3 },
          units: { c: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'mgn',
          name: L('AWS Transform MGN でレプリケーション', 'Replication with AWS Transform MGN'),
          short: L('MGN の\n複製', 'MGN\nreplication'),
          desc: L('各サーバーにエージェントを入れ、ディスクの内容をブロック単位で AWS へ複製し続けます（旧称 AWS Application Migration Service）。', 'An agent on each server keeps replicating its disks to AWS block by block (formerly AWS Application Migration Service).'),
          glyph: 'stream',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { c: 'active' },
          serve: SM_NOT_IN_PATH,
        },
      ],
    },
    {
      id: 'rehearse',
      label: L('テスト起動', 'Test launches'),
      ask: L('EC2 で動くかどうかを、いつ、何台で確かめますか？', 'When, and for how many servers, do you check that they run on EC2?'),
      options: [
        {
          id: 'sample',
          name: L('1 か月前に、代表の 3 台を起動する', 'Launch three typical servers a month ahead'),
          short: L('1 か月前に\n3 台', '3 servers,\n1 month'),
          desc: L('役割の違う 3 台を選び、時間をかけて動作を確かめます。残りは当日に初めて起動します。', 'Three servers with different roles are tested thoroughly. The others are launched for the first time on the day.'),
          glyph: 'search',
          attrs: { cost: 0, ops: 1 },
          units: { t: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'all-early',
          name: L('2 週間前に、40 台すべてを起動する', 'Launch all 40 servers two weeks ahead'),
          short: L('2 週間前に\n全台', 'All, two\nweeks'),
          desc: L('全台をテスト用に起動し、接続とアプリの動作を確かめます。テスト中も元のサーバーで業務を続けます。', 'Every server is launched for a test, and its connections and applications are checked. Business continues on the old servers meanwhile.'),
          glyph: 'search',
          attrs: { cost: 1, ops: 2 },
          units: { t: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'all-late',
          name: L('前日に、40 台すべてを起動する', 'Launch all 40 servers the day before'),
          short: L('前日に\n全台', 'All, the\nday before'),
          desc: L('本番と同じ状態で確かめられるよう、切り替えの前日に全台をまとめて起動します。', 'Every server is launched on the day before the switch, so that the test is as close to the real state as possible.'),
          glyph: 'search',
          attrs: { cost: 1, ops: 2 },
          units: { t: 'active' },
          serve: SM_NOT_IN_PATH,
        },
      ],
    },
    {
      id: 'old',
      label: L('切り替え後の元のサーバー', 'Old servers after the switch'),
      ask: L('EC2 に切り替えた後、元のサーバーをどうしますか？', 'What happens to the old servers after the switch to EC2?'),
      options: [
        {
          id: 'keep',
          name: L('業務を止めて残し、確認が済んだら廃棄する', 'Keep them without work, retire after the checks'),
          short: L('確認まで\n残す', 'Keep until\nchecked'),
          desc: L('元のサーバーへの接続を止めますが、消しません。EC2 で動作を確かめてから業務を再開し、そのあと廃棄します。', 'Connections to the old servers stop, but nothing is erased. Work resumes on EC2 after the checks, and the old servers are retired later.'),
          glyph: 'onprem',
          attrs: { cost: 1, ops: 1 },
          units: { o: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'discard',
          name: L('切り替えたその日に廃棄する', 'Retire them on the day of the switch'),
          short: L('その日に\n廃棄', 'Retire\nsame day'),
          desc: L('EC2 の起動を確認したら、その日のうちに元のサーバーのデータを消して撤去します。', 'Once the EC2 instances have started, the old servers are erased and removed the same day.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { o: 'active' },
          serve: SM_NOT_IN_PATH,
        },
        {
          id: 'parallel',
          name: L('元のサーバーでも業務を受け付け続ける', 'Let the old servers keep taking work too'),
          short: L('両方で\n受け付け', 'Both take\nwork'),
          desc: L('EC2 と元のサーバーの両方につながる状態にし、しばらく並行して使います。', 'Users can reach both the EC2 side and the old servers, and the two run in parallel for a while.'),
          glyph: 'link',
          attrs: { cost: 2, ops: 2 },
          units: { o: 'active' },
          serve: SM_NOT_IN_PATH,
        },
      ],
    },
  ],
  flows: [
    { id: 'work', kind: 'request', label: L('業務のリクエスト', 'Business requests'), path: ['users', ['old-srv', 'new-srv', 'carry', 'rehearse', 'old']] },
    { id: 'data', kind: 'request', label: L('移すデータ', 'Data to move'), path: ['old-srv', 'carry'], base: 0, count: false },
  ],
  baseline: {
    rules: [
      { slot: 'carry', nodes: SM_ON_OLD, units: { c: 'idle' } },
      { slot: 'rehearse', units: { t: 'idle' } },
      { slot: 'old', units: { o: 'idle' } },
    ],
  },
  requirements: [
    {
      id: 'deadline',
      pillar: 'operations',
      text: L('契約が切れる日までに、40 台すべてを移し終える', 'Move all 40 servers before the contract ends'),
      check: { when: { slot: 'carry', option: ['image', 'mgn'] }, event: 'prepare', blame: 'carry' },
      pass: L('40 台を、期限までに移せる見通しが立ちました。', 'All 40 servers are on track for the date.'),
      fail: L('期限が近づいても、移せたのは一部のサーバーだけでした。', 'With the date close, only some of the servers had been moved.'),
    },
    {
      id: 'downtime',
      pillar: 'reliability',
      text: L('移す準備の間も、業務を続けられる', 'Keep business running while the servers are being prepared'),
      check: { event: 'prepare', flow: 'work', step: 'overall', min: 0.99 },
      pass: L('準備の間も、元のサーバーで業務を続けられました。', 'Business went on with the old servers during the preparation.'),
      fail: L('サーバーを移す準備のために、業務が長く止まりました。', 'Business stopped for a long time while the servers were being prepared.'),
    },
    {
      id: 'surprise',
      pillar: 'operations',
      text: L('EC2 で動かないサーバーを、直す時間があるうちにすべて見つける', 'Find every server that fails on EC2 while there is time to fix it'),
      check: { event: 'launch', slot: 'rehearse' },
      pass: L('問題のある 2 台を前もって見つけ、直してから切り替えました。', 'The two faulty servers were found ahead of time and fixed before the switch.'),
      fail: L('問題のある 2 台を、直す時間があるうちに見つけられませんでした。', 'The two faulty servers were not found while there was time to fix them.'),
    },
    {
      id: 'return',
      pillar: 'reliability',
      text: L('切り替え後の確認で問題が出たら、データの食い違いなしに元のサーバーへ戻せる', 'If the checks after the switch fail, go back to the old servers with no conflicting data'),
      check: { event: 'trouble', slot: 'old' },
      pass: L('問題の出たサーバーを、元の環境に戻せました。', 'The server in trouble went back to its old home.'),
      fail: L('正しいデータのまま、元のサーバーに戻すことができませんでした。', 'There was no way back to the old servers with correct data.'),
    },
  ],
  events: [
    {
      id: 'prepare',
      icon: 'transfer',
      title: L('準備の間も、業務は続く', 'Business goes on during the preparation'),
      desc: L('40 台の移行を始めました。元のサーバーは毎日使われ、データも変わり続けています。', 'The move of the 40 servers has begun. The old servers are in use every day, and their data keeps changing.'),
      load: { data: 1 },
      rules: [
        { slot: 'rehearse', units: { t: 'idle' } },
        { slot: 'old', units: { o: 'idle' } },
        {
          slot: 'carry',
          when: { option: 'rebuild' },
          verdict: 'bad',
          nodes: SM_ON_OLD,
          pass: { data: 0.4 },
          badge: L('設定を調査中', 'Searching'),
          why: L(
            '記録のない設定を調べながら 1 台ずつ作り直すので、期限に間に合いません。構成を変えずに速く移すなら、サーバーをそのまま移すリホストが向いています。作り直しや見直しは、移した後でもできます。',
            'Rebuilding the servers one by one, while searching for settings nobody wrote down, will not finish in time. To move fast without changing anything, rehost: move the servers as they are. Improvements can come after the move.',
          ),
        },
        {
          slot: 'carry',
          when: { option: 'image' },
          verdict: 'bad',
          nodes: SM_ON_OLD,
          impact: { pass: { work: 0.5 }, badge: L('停止して書き出し', 'Stopped') },
          why: L(
            '書き出すのは、仮想マシンを止めた時点のイメージです。取り込みが終わるまで元のサーバーを動かすと、その間の変更はイメージに入りません。だから、書き出し、転送、変換の間、業務を止めることになりました。',
            'An export is an image of the virtual machine at the moment it was shut down. If the old server runs on before the import is done, the changes made meanwhile are not in the image. So business had to stop during export, transfer and conversion.',
          ),
        },
        {
          slot: 'carry',
          verdict: 'good',
          nodes: SM_ON_OLD,
          impact: { badge: L('初回の同期', 'First sync') },
          settled: { badge: L('変更を複製中', 'Replicating') },
          why: L(
            'MGN は、元のサーバーを動かしたままディスク全体を AWS へ複製し、その後の変更もブロック単位で送り続けます。切り替えの日に残るのは最後の変更だけなので、業務を止める時間が短くなります。',
            'MGN copies the whole disks to AWS while the old servers keep running, and then keeps sending the changed blocks. On the day of the switch only the last changes remain, so the stop is short.',
          ),
        },
      ],
    },
    {
      id: 'launch',
      icon: 'crash',
      title: L('EC2 で起動しないサーバーが 2 台ある', 'Two servers do not start on EC2'),
      desc: L('40 台のうち 2 台は、古い設定のために EC2 ではアプリが起動しません。切り替えの日を迎えます。', 'On 2 of the 40 servers an old setting keeps the application from starting on EC2. The day of the switch arrives.'),
      rules: [
        { slot: 'carry', units: { c: 'idle' } },
        { slot: 'old', units: { o: 'idle' } },
        {
          slot: 'rehearse',
          when: { option: 'sample' },
          verdict: 'bad',
          impact: { nodes: SM_ON_OLD, badge: L('3 台は合格', '3 passed') },
          settled: { nodes: SM_ON_NEW, pass: { work: 0.7 }, badge: L('2 台が動かない', '2 fail') },
          why: L(
            '代表の 3 台は問題なく動いたので、残りの 2 台の問題には、切り替えの当日まで誰も気付きませんでした。設定はサーバーごとに違うため、テストは全台で行います。',
            'The three typical servers worked, so nobody knew about the other two until the day of the switch. Settings differ from server to server, so every server needs a test.',
          ),
        },
        {
          slot: 'rehearse',
          when: { option: 'all-late' },
          verdict: 'bad',
          impact: { nodes: SM_ON_OLD, badge: L('2 台の問題', '2 fail') },
          settled: { nodes: SM_ON_NEW, pass: { work: 0.7 }, badge: L('修正が未完了', 'Not fixed') },
          why: L(
            '2 台の問題は見つかりましたが、原因を調べて直す時間がなく、翌日の切り替えに間に合いませんでした。AWS は、少なくとも 2 週間前のテストを勧めています。',
            'The two problems were found, but one night was not enough to find the causes and fix them before the switch. AWS recommends testing at least two weeks ahead.',
          ),
        },
        {
          slot: 'rehearse',
          verdict: 'good',
          impact: { nodes: SM_ON_OLD, badge: L('2 台の問題', '2 fail') },
          settled: { nodes: SM_ON_NEW, badge: L('修正済み', 'Fixed') },
          why: L(
            '全台を前もって起動したので、2 台の問題が見つかり、切り替えまでに直せました。テスト用のインスタンスは元のサーバーとは別に動くので、テスト中も業務を続けられます。',
            'Every server was launched ahead of time, so the two problems came to light and were fixed before the switch. Test instances run apart from the old servers, so business can go on during the test.',
          ),
        },
      ],
    },
    {
      id: 'trouble',
      icon: 'update',
      title: L('切り替え直後の確認で、1 台の計算結果が合わない', 'Right after the switch, one server gives wrong results'),
      desc: L('起動はしましたが、1 台の計算結果が元と違います。原因はすぐにはわかりません。この 1 台だけ、いったん元に戻すことにします。', 'It starts, but the results of one server differ from before. The cause is not clear yet. You decide to move just this server back for now.'),
      rules: [
        { slot: 'carry', units: { c: 'idle' } },
        { slot: 'rehearse', units: { t: 'idle' } },
        {
          slot: 'old',
          when: { option: 'discard' },
          verdict: 'bad',
          nodes: { 'old-srv': 'down', 'new-srv': 'ok' },
          pass: { work: 0.7 },
          badge: L('戻せない', 'No way back'),
          why: L(
            '元のサーバーのデータを消したので、戻す先がありません。切り替えたインスタンスが期待どおりに動くとわかるまで、元のサーバーを切り離したり消したりしてはいけません。',
            'The old server had been erased, so there was nothing to go back to. Do not disconnect or erase the source servers until the new instances are known to work as expected.',
          ),
        },
        {
          slot: 'old',
          when: { option: 'parallel' },
          verdict: 'bad',
          nodes: SM_ON_BOTH,
          settled: { pass: { work: 0.8 }, stop: 'stale', badge: L('データが分裂', 'Data differs') },
          why: L(
            '元のサーバーは残っていますが、両方で業務を受け付けたため、更新が EC2 と元のサーバーに分かれて入りました。どちらのデータも完全ではなく、片方に戻すと、もう片方の更新を失います。',
            'The old server still exists, but both sides took work, so some updates went to EC2 and others to the old server. Neither has all the data, and going back to one side loses the updates of the other.',
          ),
        },
        {
          slot: 'old',
          verdict: 'good',
          impact: { nodes: SM_ON_NEW, pass: { work: 0.8 }, badge: L('待機中', 'Waiting') },
          settled: { nodes: SM_ON_BOTH, badge: L('1 台だけ戻す', 'One goes back') },
          why: L(
            '元のサーバーは、切り替えの時点のまま残っています。確認が済むまで業務を再開しなかったので、EC2 側だけにある更新もありません。接続先を戻し、原因を直してから、もう一度切り替えます。',
            'The old server was still there, exactly as it was at the switch. Work had not resumed before the checks, so no updates existed only on EC2. The connections were moved back. Once the cause is fixed, it can be switched again.',
          ),
        },
      ],
    },
  ],
  solution: { carry: 'mgn', rehearse: 'all-early', old: 'keep' },
  traps: [
    { pick: { carry: 'rebuild' }, fails: 'deadline' },
    { pick: { carry: 'image' }, fails: 'downtime' },
    { pick: { rehearse: 'sample' }, fails: 'surprise' },
    { pick: { rehearse: 'all-late' }, fails: 'surprise' },
    { pick: { old: 'discard' }, fails: 'return' },
    { pick: { old: 'parallel' }, fails: 'return' },
  ],
  learnMore: [
    {
      title: L('Best practices for AWS Transform MGN', 'Best practices for AWS Transform MGN'),
      url: L('https://docs.aws.amazon.com/ja_jp/mgn/latest/ug/best_practices_mgn.html', 'https://docs.aws.amazon.com/mgn/latest/ug/best_practices_mgn.html'),
    },
    {
      title: L('移行戦略について', 'About the migration strategies'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/large-migration-guide/migration-strategies.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/large-migration-guide/migration-strategies.html'),
    },
    {
      title: L('VM Import/Export とは', 'What is VM Import/Export?'),
      url: L('https://docs.aws.amazon.com/ja_jp/vm-import/latest/userguide/what-is-vmimport.html', 'https://docs.aws.amazon.com/vm-import/latest/userguide/what-is-vmimport.html'),
    },
  ],
};
