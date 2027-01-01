/** Order, place and aftermath of a Region failover for a ledger. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const CB_TOKYO_RUNNER = { slot: 'runner', option: 'tokyo-flow' };
const CB_NO_RESUME = { slot: 'gap', option: ['wait', 'switchover'] };

const CB_WHY_LAG = L(
  'Aurora Global Database の複製は非同期なので、直前の取引が大阪に届いていないことがあります。',
  'Aurora Global Database replicates asynchronously, so the very last transactions may not have reached Osaka.',
);

export const scenario = {
  id: 'core-banking-region',
  genre: 'resilience',
  level: 'professional',
  exams: ['sap-c03', 'soa-c03', 'dop-c02'],
  title: L('東京が止まった日の銀行の勘定系', 'Core banking on the day Tokyo stops'),
  brief: L(
    '銀行の勘定系を東京リージョンで動かし、大阪リージョンに同じ規模の待機環境を置いています。元帳の DB は Aurora Global Database で、東京から大阪へ複製しています。東京が止まったら、10 分以内に大阪で取引を再開します。切り替えには、確認を含めて数十の作業があります。元帳を壊さずに切り替える手順を選んでください。',
    'A bank runs its core banking system in the Tokyo Region and keeps a standby of the same size in the Osaka Region. The ledger is an Aurora Global Database that replicates from Tokyo to Osaka. If Tokyo stops, transactions must resume in Osaka within ten minutes. The failover takes dozens of steps, checks included. Choose a failover procedure that does not corrupt the ledger.',
  ),
  source: {
    kind: 'case',
    site: L('Amazon Web Services ブログ', 'AWS Japan Blog (Japanese)'),
    title: L('ソニー銀行が勘定系システム全体をAWSに移行', 'Sony Bank moves its entire core banking system to AWS (article in Japanese)'),
    url: L('https://aws.amazon.com/jp/blogs/news/casestudy-sonybank-core-banking-migration/', 'https://aws.amazon.com/jp/blogs/news/casestudy-sonybank-core-banking-migration/'),
    note: L(
      'ソニー銀行が東京をメイン、大阪を災害対策サイトとし、Aurora Global Database で常時複製している構成をもとにしました。切り替えの順番と、手順を大阪側で動かす点は、金融リファレンスアーキテクチャ日本版を扱った AWS の記事によります。障害、取引の差分、数値は当サイトの創作です。',
      'Based on Sony Bank\'s setup: Tokyo as the main site, Osaka as the disaster recovery site, and constant replication with Aurora Global Database. The order of the steps, and running them from Osaka, come from AWS articles on its financial reference architecture for Japan. The failure, the missing transactions and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'tokyo', kind: 'region', label: L('東京リージョン', 'Tokyo Region'), short: L('東京', 'Tokyo'), layers: [1, 3], lanes: [0, 0] },
    { id: 'osaka', kind: 'region', label: L('大阪リージョン', 'Osaka Region'), short: L('大阪', 'Osaka'), layers: [1, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: L('口座の利用者', 'Account holders'), short: L('利用者', 'Customers') },
    { id: 'run-m', layer: 0, lane: 2, slot: 'runner', unit: 'm' },
    { id: 'run-t', layer: 1, lane: 0, slot: 'runner', unit: 't', zone: 'tokyo' },
    { id: 'gate', layer: 1, lane: 1, slot: 'first', unit: 'g' },
    { id: 'run-o', layer: 1, lane: 2, slot: 'runner', unit: 'o', zone: 'osaka' },
    { id: 'app-t', layer: 2, lane: 0, glyph: 'container', label: L('取引アプリ（東京）', 'Transaction app (Tokyo)'), short: L('取引アプリ', 'App'), zone: 'tokyo' },
    { id: 'app-o', layer: 2, lane: 2, glyph: 'container', label: L('取引アプリ（大阪）', 'Transaction app (Osaka)'), short: L('取引アプリ', 'App'), zone: 'osaka', state: 'standby' },
    { id: 'db-t', layer: 3, lane: 0, glyph: 'database', label: L('元帳 DB（東京）', 'Ledger DB (Tokyo)'), short: L('元帳 DB', 'Ledger DB'), zone: 'tokyo' },
    { id: 'gap-node', layer: 3, lane: 1, slot: 'gap', unit: 'x' },
    { id: 'db-o', layer: 3, lane: 2, glyph: 'database', label: L('元帳 DB（大阪）', 'Ledger DB (Osaka)'), short: L('元帳 DB', 'Ledger DB'), zone: 'osaka', state: 'standby' },
  ],
  links: [
    { from: 'db-t', to: 'gap-node', style: 'replication' },
    { from: 'gap-node', to: 'db-o', style: 'replication' },
    { from: 'run-t', to: 'gate', style: 'aux' },
    { from: 'run-o', to: 'gate', style: 'aux' },
    { from: 'run-m', to: 'gate', style: 'aux' },
  ],
  slots: [
    {
      id: 'first',
      label: L('最初の一手', 'First step'),
      ask: L('大阪への切り替えを決めました。最初に何をしますか？', 'You decided to fail over to Osaka. What comes first?'),
      options: [
        {
          id: 'promote',
          name: L('大阪の DB を昇格させる', 'Promote the Osaka database'),
          short: L('DB の\n昇格', 'Promote\nthe DB'),
          desc: L('大阪の DB を書き込めるようにし、そのあとで利用者を大阪へ向けます。', 'The Osaka database becomes writable first, and then customers are sent to Osaka.'),
          glyph: 'database',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'dns',
          name: L('利用者の接続先を大阪に変える', 'Point customers at Osaka'),
          short: L('接続先の\n変更', 'Redirect\ncustomers'),
          desc: L('前もって作っておいた Route 53 のフェイルオーバーで DNS の応答を大阪に変え、そのあとで大阪の DB を昇格させます。', 'Route 53 failover, set up in advance, changes the DNS answers to Osaka first, and then the Osaka database is promoted.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'close',
          name: L('取引の受付を止める', 'Stop taking transactions'),
          short: L('受付の\n閉塞', 'Close the\nintake'),
          desc: L('両リージョンで共有する受付停止のフラグを立て、アプリの書き込みを止めます。接続先の変更と DB の昇格が済んだら、大阪で受付を再開します。', 'A flag shared by both Regions tells the app to stop taking writes. Once customers are redirected and the database is promoted, Osaka opens for business.'),
          glyph: 'gateway',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
      ],
    },
    {
      id: 'runner',
      label: L('切り替えを動かす場所', 'Where the failover runs'),
      ask: L('切り替えの手順を、どこで、どう動かしますか？', 'Where and how does the failover procedure run?'),
      options: [
        {
          id: 'tokyo-flow',
          name: L('東京リージョンのワークフロー', 'A workflow in the Tokyo Region'),
          short: L('東京の\nワークフロー', 'Workflow\nin Tokyo'),
          desc: L('手順を Step Functions で自動化し、ほかの運用ジョブと同じ東京リージョンに置きます。開始は担当者が判断します。', 'The steps are automated with Step Functions and kept in Tokyo with the other operations jobs. An operator decides when to start.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { t: 'active' },
        },
        {
          id: 'osaka-flow',
          name: L('大阪リージョンのワークフロー', 'A workflow in the Osaka Region'),
          short: L('大阪の\nワークフロー', 'Workflow\nin Osaka'),
          desc: L('手順を Step Functions で自動化し、待機側の大阪リージョンに置きます。開始は担当者が判断します。', 'The steps are automated with Step Functions and kept in Osaka, the standby side. An operator decides when to start.'),
          glyph: 'workflow',
          attrs: { crossRegion: true, cost: 1, ops: 1 },
          units: { o: 'active' },
        },
        {
          id: 'runbook',
          name: L('担当者が手順書を見ながら操作', 'Operators following a runbook'),
          short: L('手順書で\n手作業', 'Runbook,\nby hand'),
          desc: L('担当者が大阪リージョンのコンソールを開き、手順書に沿って 1 つずつ操作し、結果を確かめて進めます。', 'Operators open the console of the Osaka Region and carry out the runbook one step at a time, checking each result.'),
          glyph: 'users',
          attrs: { cost: 0, ops: 3 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'gap',
      label: L('届いていない取引', 'Transactions not replicated'),
      ask: L('東京で受け付けたのに、大阪の元帳に届いていない取引をどう扱いますか？', 'How do you treat transactions that Tokyo accepted but that never reached the Osaka ledger?'),
      options: [
        {
          id: 'switchover',
          name: L('スイッチオーバーで切り替える', 'Use a switchover'),
          short: L('スイッチ\nオーバー', 'Switchover'),
          desc: L('東京と大阪の DB を同期させてから役割を入れ替える機能を使い、差分をなくします。', 'The feature that synchronizes the two databases before swapping their roles is used, so that nothing is missing.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 1 },
          units: { x: 'active' },
        },
        {
          id: 'ignore',
          name: L('大阪の元帳を正として続ける', 'Go on with the Osaka ledger as it is'),
          short: L('大阪の\n元帳が正', 'Osaka is\nright'),
          desc: L('大阪の DB をフェイルオーバーで昇格させ、そこにある内容を正しい元帳として業務を続けます。', 'The Osaka database is promoted by failover, and business continues with its contents as the true ledger.'),
          glyph: 'database',
          attrs: { cost: 0, ops: 0 },
          units: { x: 'active' },
        },
        {
          id: 'reconcile',
          name: L('大阪で再開し、あとで突き合わせて補正する', 'Resume in Osaka, then compare and correct'),
          short: L('突き合わせて\n補正', 'Compare,\ncorrect'),
          desc: L('大阪の DB をフェイルオーバーで昇格させて再開します。東京側に残った記録や他行とのやり取りの記録と比べ、足りない取引をあとから計上します。', 'The Osaka database is promoted by failover and business resumes. Missing transactions are found by comparing with the records left in Tokyo and the exchanges with other banks, and posted afterwards.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 2 },
          units: { x: 'active' },
        },
        {
          id: 'wait',
          name: L('東京の復旧を待って再開する', 'Wait for Tokyo to recover'),
          short: L('東京の\n復旧待ち', 'Wait for\nTokyo'),
          desc: L('東京の DB が戻り、すべての取引がそろっていることを確かめてから業務を再開します。', 'Business resumes once the Tokyo database is back and every transaction is confirmed to be there.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { x: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'tokyo', kind: 'request', label: L('東京での取引', 'Transactions in Tokyo'), path: ['users', 'first', 'app-t', 'db-t'] },
    { id: 'osaka', kind: 'request', label: L('大阪での取引', 'Transactions in Osaka'), path: ['users', 'first', 'app-o', 'db-o'], base: 0 },
    { id: 'late', kind: 'hostile', label: L('東京に残る書き込み', 'Writes still reaching Tokyo'), path: ['users', 'first', 'app-t', 'db-t'], base: 0, count: false },
  ],
  requirements: [
    {
      id: 'resume',
      pillar: 'reliability',
      text: L('東京の復旧を待たず、10 分以内に大阪で取引を再開する', 'Resume transactions in Osaka within ten minutes, without waiting for Tokyo'),
      check: { event: 'tokyo-down', flow: 'osaka', min: 0.99 },
      pass: L('東京が止まったまま、大阪で取引を再開しました。', 'Transactions resumed in Osaka while Tokyo was still out.'),
      fail: L('10 分が過ぎても、大阪で取引を再開できませんでした。', 'After ten minutes, transactions had not resumed in Osaka.'),
    },
    {
      id: 'single',
      pillar: 'operations',
      text: L('東京と大阪の元帳の両方に書き込まれる状態を作らない手順にする', 'Use a procedure that never leaves both ledgers taking writes'),
      check: { event: 'tokyo-down', slot: 'first' },
      pass: L('書き込みを受け付ける元帳は、いつも 1 つだけになる手順です。', 'With this procedure only one ledger takes writes at any time.'),
      fail: L('切り替えの途中で、両方の元帳に書き込まれうる手順です。', 'In this procedure both ledgers can take writes during the failover.'),
    },
    {
      id: 'complete',
      pillar: 'reliability',
      text: L('受け付けた取引を、元帳から漏らさない', 'Leave no accepted transaction out of the ledger'),
      check: { event: 'mismatch', slot: 'gap' },
      pass: L('受け付けた取引が、元帳から漏れたままにはなりませんでした。', 'No accepted transaction was left out of the ledger.'),
      fail: L('受け付けた取引の一部が、元帳から漏れたままになる方針です。', 'This policy leaves some accepted transactions missing from the ledger.'),
    },
  ],
  events: [
    {
      id: 'tokyo-down',
      icon: 'outage',
      title: L('東京リージョンで大規模な障害', 'Large outage in the Tokyo Region'),
      desc: L('東京の多くのサービスが使えなくなりました。ただし、アプリの一部はまだ動いていて、断続的に取引を受け付けています。復旧の見込みは立っていません。', 'Many services in Tokyo became unavailable. Parts of the app are still running, though, and accept transactions now and then. Nobody knows when Tokyo will be back.'),
      load: { tokyo: 0, osaka: 1, late: 0.3 },
      rules: [
        // ── runner: does the procedure run, and how fast? ──
        {
          slot: 'runner',
          at: 'first',
          when: { option: 'tokyo-flow' },
          verdict: 'bad',
          pass: { osaka: 0 },
          nodes: { 'run-t': 'down', 'app-t': 'overload' },
          why: L(
            '切り替えの手順が東京リージョンにあるため、東京の障害と一緒に使えなくなりました。復旧の手順は、障害が起きる側のリージョンに依存させません。待機側に置いて、そこから実行します。',
            'The failover procedure lives in Tokyo, so it went down together with Tokyo. A recovery procedure must not depend on the Region that fails: keep it in the standby Region and run it from there.',
          ),
        },
        {
          slot: 'runner',
          at: 'first',
          when: { all: [{ option: 'osaka-flow' }, CB_NO_RESUME] },
          verdict: 'good',
          nodes: { 'app-t': 'overload' },
          why: L(
            '手順は大阪リージョンにあるので、東京が止まっていても動かせました。ただし、DB をどう切り替えるかの方針のために、再開までは進めていません。',
            'The procedure is in Osaka, so it could run with Tokyo down. The policy on how to switch the database kept it from reaching the restart, though.',
          ),
        },
        {
          slot: 'runner',
          at: 'first',
          when: { option: 'osaka-flow' },
          verdict: 'good',
          impact: { pass: { osaka: 0 }, badge: L('切り替え中', 'Switching') },
          settled: { nodes: { 'app-o': 'ok', 'db-o': 'promoted' } },
          nodes: { 'app-t': 'overload' },
          why: L(
            '手順を大阪リージョンに置いていたので、東京の状態に関係なく動かせました。順番と確認を自動化してあるため、途中で迷わず、訓練でも同じ手順を試せます。',
            'The procedure was in Osaka, so it ran no matter what state Tokyo was in. Order and checks are automated, so nobody hesitates halfway, and drills can run the very same steps.',
          ),
        },
        {
          slot: 'runner',
          at: 'first',
          verdict: 'bad',
          pass: { osaka: 0 },
          nodes: { 'app-t': 'overload' },
          badge: L('手作業で対応中', 'Working by hand'),
          why: L(
            '数十の作業を 1 つずつ確かめながら進めたので、10 分に収まりませんでした。手作業は時間がかかり、順番や入力の間違いも起こりやすくなります。手順は自動化し、訓練で試しておきます。',
            'Doing dozens of steps by hand, with a check after each, did not fit into ten minutes. Manual work takes time and invites mistakes in order and input. Automate the steps and try them in drills.',
          ),
        },
        // ── first step ──
        {
          slot: 'first',
          when: { all: [{ option: 'close' }, CB_TOKYO_RUNNER] },
          verdict: 'warn',
          why: L(
            '受付を止めてから切り替える順番は適切です。しかし、手順が動かなかったため、受付は止められていません。',
            'Closing the intake before anything else is the right order. The procedure never ran, though, so the intake was not closed.',
          ),
        },
        {
          slot: 'first',
          when: { option: 'close' },
          verdict: 'good',
          pass: { late: 0 },
          stop: { late: 'block', osaka: 'fail' },
          why: L(
            '先に受付を止めたので、東京の元帳への書き込みが止まりました。この状態で大阪の DB を昇格させれば、書き込まれる元帳は 1 つだけです。Aurora のドキュメントも、フェイルオーバーの前にアプリケーションをオフラインにするよう案内しています。',
            'Closing the intake first stopped writes to the Tokyo ledger. Promoting the Osaka database in this state leaves only one ledger taking writes. The Aurora documentation also says to take applications offline before a failover.',
          ),
        },
        {
          slot: 'first',
          when: { option: 'promote' },
          verdict: 'bad',
          why: L(
            '東京のアプリが受け付けているうちに大阪の DB を昇格させると、両方の元帳に書き込まれるスプリットブレインが起こりえます。Aurora は古いプライマリへの書き込みを止めようとしますが、必ず止められるとは限りません。',
            'Promoting the Osaka database while the Tokyo app still accepts transactions can cause a split brain, with writes going to both ledgers. Aurora tries to stop writes to the old primary, but that is a best effort, not a guarantee.',
          ),
        },
        {
          slot: 'first',
          verdict: 'bad',
          why: L(
            '接続先を変えても、TTL が過ぎるまで古い応答を使う利用者は東京へ書き込み続けます。そのまま大阪の DB を昇格させると、両方の元帳に書き込まれるおそれがあります。昇格の前に大阪へ来た利用者は、まだ書き込めない DB に当たります。',
            'After the change, customers holding the old DNS answer keep writing to Tokyo until the TTL runs out. Promoting the Osaka database in that state risks writes to both ledgers. Customers who reach Osaka before the promotion meet a database that is not writable yet.',
          ),
        },
        // ── what the policy on missing transactions does to the restart ──
        {
          slot: 'gap',
          at: 'first',
          when: { option: 'switchover' },
          verdict: 'bad',
          pass: { osaka: 0 },
          why: L(
            'スイッチオーバーは、両方のリージョンの DB が正常なときに使う、計画的な切り替えの機能です。同期を済ませてから入れ替えるので差分は出ませんが、東京が止まっている今は頼れません。計画外の障害では、フェイルオーバーを使います。',
            'A switchover is for planned changes while the databases in both Regions are healthy. It synchronizes them before swapping, so nothing is lost, but you cannot rely on it with Tokyo down. For an unplanned outage you use a failover.',
          ),
        },
        {
          slot: 'gap',
          at: 'first',
          when: { option: 'wait' },
          verdict: 'bad',
          pass: { osaka: 0 },
          why: L(
            '取引はそろいますが、再開の時刻が東京の復旧しだいになります。大阪に同じ規模の環境があるのに使われず、10 分以内という目標（RTO）を満たせません。',
            'Every transaction will be there, but the restart depends on when Tokyo recovers. The full-size environment in Osaka goes unused, and the recovery time objective (RTO) of ten minutes is missed.',
          ),
        },
      ],
    },
    {
      id: 'mismatch',
      icon: 'transfer',
      title: L('東京で受け付けた振込が、大阪の元帳にない', 'A transfer accepted in Tokyo is not in the Osaka ledger'),
      desc: L('障害の直前に東京で受け付けた振込の一部が、大阪へ複製されていなかったとわかりました。', 'Some transfers that Tokyo accepted just before the outage turn out never to have been replicated to Osaka.'),
      load: { tokyo: 0, osaka: 1 },
      down: ['app-t', 'run-t'],
      rules: [
        {
          slot: 'runner',
          at: 'first',
          when: { any: [CB_TOKYO_RUNNER, CB_NO_RESUME] },
          pass: { osaka: 0 },
        },
        { slot: 'runner', nodes: { 'app-o': 'ok', 'db-o': 'promoted' } },
        {
          slot: 'gap',
          when: { option: 'wait' },
          verdict: 'warn',
          why: L(
            '大阪の元帳を使っていないので、食い違いは問題になりません。その代わり、業務は東京が復旧するまで止まったままです。',
            'The Osaka ledger is not in use, so the difference does no harm. The price is that business stays stopped until Tokyo recovers.',
          ),
        },
        {
          slot: 'gap',
          when: { option: 'switchover' },
          verdict: 'warn',
          why: L(
            '切り替えが終わっていないので、大阪の元帳はまだ使われていません。計画外の障害では、差分が出る前提で補正の手順を用意しておきます。',
            'The switch never completed, so the Osaka ledger is not in use. For unplanned outages, expect a difference and prepare how to correct it.',
          ),
        },
        {
          slot: 'gap',
          when: { all: [{ option: 'reconcile' }, CB_TOKYO_RUNNER] },
          verdict: 'warn',
          why: L(
            '補正の手順は用意していましたが、大阪への切り替えが動いていないので、まだ出番がありません。',
            'The correction was prepared, but the failover to Osaka never ran, so there is nothing to correct yet.',
          ),
        },
        {
          slot: 'gap',
          when: { option: 'reconcile' },
          verdict: 'good',
          badge: L('差分を補正', 'Corrected'),
          why: L(
            `${CB_WHY_LAG.ja}フェイルオーバーのとき、Aurora は東京側のストレージのスナップショットを取ろうとします。復旧後にそれを復元し、ほかの記録とも比べれば、足りない取引を見つけて計上できます。`,
            `${CB_WHY_LAG.en} During the failover Aurora tries to take a snapshot of the old storage volume in Tokyo. Restoring it later and comparing it with other records lets you find the missing transactions and post them.`,
          ),
        },
        {
          slot: 'gap',
          when: CB_TOKYO_RUNNER,
          verdict: 'bad',
          why: L(
            `${CB_WHY_LAG.ja}今回は大阪に切り替わりませんでしたが、大阪の元帳をそのまま正とする方針では、切り替えたときに受け付け済みの振込が消えます。`,
            `${CB_WHY_LAG.en} The failover did not happen this time, but taking the Osaka ledger as the truth would erase accepted transfers whenever it does.`,
          ),
        },
        {
          slot: 'gap',
          verdict: 'bad',
          badge: L('差分が残る', 'Gap remains'),
          why: L(
            `${CB_WHY_LAG.ja}大阪の元帳をそのまま正とすると、利用者には受け付け済みと伝えた振込が消えてしまいます。RPO が秒単位でも、ゼロではありません。`,
            `${CB_WHY_LAG.en} Treating the Osaka ledger as the truth erases transfers that customers were told had been accepted. An RPO measured in seconds is still not zero.`,
          ),
        },
      ],
    },
  ],
  solution: { first: 'close', runner: 'osaka-flow', gap: 'reconcile' },
  traps: [
    { pick: { first: 'promote' }, fails: 'single' },
    { pick: { first: 'dns' }, fails: 'single' },
    { pick: { runner: 'tokyo-flow' }, fails: 'resume' },
    { pick: { runner: 'runbook' }, fails: 'resume' },
    { pick: { gap: 'switchover' }, fails: 'resume' },
    { pick: { gap: 'wait' }, fails: 'resume' },
    { pick: { gap: 'ignore' }, fails: 'complete' },
  ],
  learnMore: [
    {
      title: L('Amazon Aurora Global Database でのスイッチオーバーまたはフェイルオーバーの使用', 'Using switchover or failover in Amazon Aurora Global Database'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html'),
    },
    {
      title: L('復旧プラットフォームとしてのリージョンスイッチの信頼性', 'Reliability of Region switch as a recovery platform'),
      url: L('https://docs.aws.amazon.com/ja_jp/r53recovery/latest/dg/data-and-control-planes-rs.html', 'https://docs.aws.amazon.com/r53recovery/latest/dg/data-and-control-planes-rs.html'),
    },
    {
      title: L('REL13-BP05 復旧を自動化する', 'REL13-BP05 Automate recovery'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_planning_for_recovery_auto_recovery.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_planning_for_recovery_auto_recovery.html'),
    },
  ],
};
