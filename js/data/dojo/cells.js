/** Limiting how many customers one failure can reach. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

/** Designs in which each customer belongs to one isolated copy of the system. */
const CE_SPLIT = { slot: 'split', option: ['copies', 'per-customer'] };
const CE_SHARED = { not: CE_SPLIT };
/** Only the application is rolled back, so the databases carry no badge. */
const CE_ROLLING = L('切り戻し中', 'Rolling back');
const CE_ROLLED = L('切り戻し済み', 'Rolled back');
const CE_ROLLING_ALL = { a1: CE_ROLLING, a2: CE_ROLLING, a3: CE_ROLLING };
const CE_ROLLED_BACK_ALL = { a1: CE_ROLLED, a2: CE_ROLLED, a3: CE_ROLLED };
const CE_ROUTER_UNUSED = { slot: 'router', when: CE_SHARED, units: { r: 'bypass' } };

export const scenario = {
  id: 'cells',
  genre: 'resilience',
  level: 'professional',
  exams: ['sap-c03', 'dop-c02'],
  title: L('1 社の不具合を全社に広げない SaaS', 'A SaaS where one customer\'s trouble stays with a few'),
  brief: L(
    '勤怠管理の SaaS を数千社に提供しています。先日、A 社の巨大な一括登録で DB が詰まり、全社の打刻が止まりました。リリースの不具合も、いつも全社に届いています。1 つの不具合の影響を一部の顧客にとどめ、費用も大きくは増やさない構成を選んでください。',
    'You run a time-tracking SaaS for thousands of companies. Recently a huge bulk import by company A jammed the database, and clock-ins stopped for everyone. Every faulty release reaches every customer too. Choose a design that keeps one failure to a few customers without a large rise in cost.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected セルベースアーキテクチャのガイダンス（英語）', 'AWS Well-Architected (guidance on cell-based architecture)'),
    title: L('What is a cell-based architecture?', 'What is a cell-based architecture?'),
    url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/what-is-a-cell-based-architecture.html', 'https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/what-is-a-cell-based-architecture.html'),
    note: L(
      '状態を共有しない独立した組（セル）を並べること、振り分けの層をできるだけ薄くすること、組ごとに順番にリリースすることを参考にしました。サービスの設定、出来事、数値は当サイトの創作です。',
      'We took three ideas: independent copies (cells) that share no state, a routing layer kept as thin as possible, and releases that go out cell by cell. The service, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'cust-a', layer: 0, lane: 0, glyph: 'account', label: L('A 社', 'Company A') },
    { id: 'cust-b', layer: 0, lane: 1, glyph: 'account', label: L('B 社', 'Company B') },
    { id: 'cust-c', layer: 0, lane: 2, glyph: 'account', label: L('C 社', 'Company C') },
    { id: 'router-node', layer: 1, lane: 1, slot: 'router', unit: 'r' },
    { id: 'release-node', layer: 1, lane: 2, slot: 'release', unit: 'v' },
    { id: 'app-1', layer: 2, lane: 0, slot: 'split', unit: 'a1' },
    { id: 'app-2', layer: 2, lane: 1, slot: 'split', unit: 'a2' },
    { id: 'app-3', layer: 2, lane: 2, slot: 'split', unit: 'a3' },
    { id: 'db-1', layer: 3, lane: 0, slot: 'split', unit: 'd1' },
    { id: 'db-2', layer: 3, lane: 1, slot: 'split', unit: 'd2' },
    { id: 'db-3', layer: 3, lane: 2, slot: 'split', unit: 'd3' },
  ],
  links: [
    { from: 'app-1', to: 'db-1', style: 'aux', when: CE_SPLIT },
    { from: 'app-2', to: 'db-2', style: 'aux' },
    { from: 'app-3', to: 'db-3', style: 'aux', when: CE_SPLIT },
    { from: 'app-1', to: 'db-2', style: 'aux', when: CE_SHARED },
    { from: 'app-3', to: 'db-2', style: 'aux', when: CE_SHARED },
    { from: 'release-node', to: 'app-3', style: 'aux' },
  ],
  slots: [
    {
      id: 'split',
      label: L('システムの分け方', 'How to divide the system'),
      ask: L('アプリと DB を、どう分けますか？', 'How do you divide the application and the database?'),
      options: [
        {
          id: 'more-azs',
          name: L('全社で共有し、3 つの AZ に広げる', 'Shared by all customers, spread over three AZs'),
          short: L('3 つの AZ\nで共有', 'Shared,\n3 AZs'),
          unitShort: { a1: L('AZ-a の\nアプリ', 'App in\nAZ-a'), a2: L('AZ-b の\nアプリ', 'App in\nAZ-b'), a3: L('AZ-c の\nアプリ', 'App in\nAZ-c'), d2: L('共有 DB', 'Shared DB') },
          desc: L('アプリを 3 つの AZ に置き、DB はマルチ AZ にします。すべての顧客が同じアプリと DB を使います。', 'The app runs in three AZs and the database is Multi-AZ. All customers use the same app and database.'),
          glyph: 'compute',
          unitGlyphs: { d2: 'database' },
          attrs: { multiAz: true, cost: 2, ops: 0 },
          units: { a1: 'active', a2: 'active', a3: 'active', d2: 'active' },
        },
        {
          id: 'by-function',
          name: L('機能ごとのサービスに分け、DB は共有', 'Services per function, one shared database'),
          short: L('機能ごとに\n分割', 'Split by\nfunction'),
          unitShort: { a1: L('打刻\nサービス', 'Clock-in\nservice'), a2: L('登録\nサービス', 'Import\nservice'), a3: L('集計\nサービス', 'Report\nservice'), d2: L('共有 DB', 'Shared DB') },
          desc: L('打刻、登録、集計を別々のサービスにし、それぞれ独立に増減できるようにします。データは 1 つの DB に置きます。', 'Clock-ins, imports and reports become separate services that scale on their own. The data stays in one database.'),
          glyph: 'container',
          unitGlyphs: { d2: 'database' },
          attrs: { multiAz: true, cost: 2, ops: 1 },
          units: { a1: 'active', a2: 'active', a3: 'active', d2: 'active' },
        },
        {
          id: 'copies',
          name: L('アプリと DB の組を複数作り、顧客を割り当てる', 'Several sets of app and database, each serving some customers'),
          short: L('アプリと\nDB の組', 'App + DB\nsets'),
          unitShort: {
            a1: L('組 1\nアプリ', 'Set 1\napp'), a2: L('組 2\nアプリ', 'Set 2\napp'), a3: L('組 3\nアプリ', 'Set 3\napp'),
            d1: L('組 1\nDB', 'Set 1\nDB'), d2: L('組 2\nDB', 'Set 2\nDB'), d3: L('組 3\nDB', 'Set 3\nDB'),
          },
          desc: L('同じ構成の組を並べ、数百社ずつ割り当てます。A 社は組 1、B 社は組 2、C 社は組 3 です。', 'Identical sets run side by side, each with a few hundred companies. A is on set 1, B on set 2 and C on set 3.'),
          glyph: 'compute',
          unitGlyphs: { d1: 'database', d2: 'database', d3: 'database' },
          attrs: { multiAz: true, cost: 3, ops: 1 },
          units: { a1: 'active', a2: 'active', a3: 'active', d1: 'active', d2: 'active', d3: 'active' },
          serve: { 'req-a': ['a1'], 'req-b': ['a2'], 'req-c': ['a3'] },
        },
        {
          id: 'per-customer',
          name: L('顧客ごとに専用のアプリと DB を作る', 'A dedicated app and database for every customer'),
          short: L('1 社ごとに\n専用', 'One per\ncustomer'),
          unitShort: {
            a1: L('A 社専用\nアプリ', 'App\nfor A'), a2: L('B 社専用\nアプリ', 'App\nfor B'), a3: L('C 社専用\nアプリ', 'App\nfor C'),
            d1: L('A 社専用\nDB', 'DB\nfor A'), d2: L('B 社専用\nDB', 'DB\nfor B'), d3: L('C 社専用\nDB', 'DB\nfor C'),
          },
          desc: L('契約した会社ごとに、専用のアプリと DB を 1 組ずつ用意します。', 'Each company that signs up gets its own app and database.'),
          glyph: 'compute',
          unitGlyphs: { d1: 'database', d2: 'database', d3: 'database' },
          attrs: { multiAz: true, cost: 5, ops: 3 },
          units: { a1: 'active', a2: 'active', a3: 'active', d1: 'active', d2: 'active', d3: 'active' },
          serve: { 'req-a': ['a1'], 'req-b': ['a2'], 'req-c': ['a3'] },
        },
      ],
    },
    {
      id: 'router',
      label: L('振り分けの層', 'Routing layer'),
      ask: L('顧客の要求を、担当のアプリへどう届けますか？', 'How does a request reach the app that serves the customer?'),
      options: [
        {
          id: 'thin',
          name: L('顧客 ID で行き先を選んで渡す', 'Look up the customer ID and pass the request on'),
          short: L('行き先を\n選ぶだけ', 'Look up,\npass on'),
          desc: L('顧客 ID と行き先の対応表をメモリに持ち、要求の中身は処理せずに渡します。', 'It keeps the map from customer ID to destination in memory and passes requests on without processing them.'),
          glyph: 'lb',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'gateway',
          name: L('共通の処理もまとめて行う', 'Do the common processing here as well'),
          short: L('共通処理も\n担当', 'Shared\nlogic too'),
          desc: L('行き先を選ぶほかに、入力の検査やファイルの取り込みなど、全社に共通の処理をこの層で行います。', 'Besides choosing the destination, this layer does the work common to all customers, such as checking input and importing files.'),
          glyph: 'gateway',
          attrs: { cost: 1, ops: 2 },
          units: { r: 'active' },
        },
        {
          id: 'relay',
          name: L('どこでも受け付け、担当へ転送する', 'Accept anywhere and forward to the right one'),
          short: L('受けてから\n転送', 'Accept,\nforward'),
          desc: L('ロードバランサーで均等に配ります。担当でない要求を受けたアプリは、担当のアプリを呼び出して結果を返します。', 'A load balancer spreads requests evenly. An app that gets a request for another set calls that set and returns its result.'),
          glyph: 'hub',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'release',
      label: L('リリースの進め方', 'How to release'),
      ask: L('新しいバージョンを、どの順番で本番に出しますか？', 'In what order does a new version go to production?'),
      options: [
        {
          id: 'all-at-once',
          name: L('検証環境で試してから、すべてに同時に出す', 'Test in staging, then release everywhere at once'),
          short: L('一斉に\nリリース', 'All at\nonce'),
          desc: L('検証環境のテストに合格したら、本番のすべてのサーバーを同じ時間に入れ替えます。', 'Once the tests in staging pass, all production servers are replaced in the same window.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { v: 'active' },
        },
        {
          id: 'canary-all',
          name: L('すべてのサーバー群で、まず 1 割だけ入れ替える', 'Replace 10 percent of every server group first'),
          short: L('全体の\n1 割から', '10% of\neach'),
          desc: L('どのサーバー群でも 1 割を新しいバージョンにし、問題がなければ残りを入れ替えます。', 'In every group, one server in ten gets the new version. If all is well, the rest follow.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { v: 'active' },
        },
        {
          id: 'set-by-set',
          name: L('1 組ずつ、確認しながら出す', 'One set at a time, checking in between'),
          short: L('1 組ずつ', 'Set by\nset'),
          desc: L('1 つの組に出して様子を見てから、次の組へ進みます。', 'The new version goes to one set, is watched for a while, and then goes to the next.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 1 },
          units: { v: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req-a', kind: 'request', label: L('A 社の利用', 'Company A'), path: ['cust-a', 'router', 'split'] },
    { id: 'req-b', kind: 'request', label: L('B 社の利用', 'Company B'), path: ['cust-b', 'router', 'split'] },
    { id: 'req-c', kind: 'request', label: L('C 社の利用', 'Company C'), path: ['cust-c', 'router', 'split'] },
  ],
  baseline: {
    rules: [CE_ROUTER_UNUSED],
  },
  requirements: [
    {
      id: 'noisy',
      pillar: 'reliability',
      text: L('A 社の処理で何かが詰まっても、B 社と C 社は使い続けられる', 'When company A jams something, companies B and C can keep working'),
      checks: [
        { event: 'bulk', flow: 'req-b', min: 0.99 },
        { event: 'bulk', flow: 'req-c', min: 0.99 },
      ],
      pass: L('影響は一部の顧客にとどまり、B 社と C 社は普段どおり使えました。', 'The trouble stayed with a few customers. B and C worked as usual.'),
      fail: L('A 社が起こした混雑が、B 社と C 社にも広がりました。', 'The jam caused by company A spread to B and C.'),
    },
    {
      id: 'bug',
      pillar: 'operations',
      text: L('不具合のあるリリースを、一部の顧客に届いた時点で止める', 'Stop a faulty release while it has reached only some customers'),
      checks: [
        { event: 'release', flow: 'req-b', step: 'overall', min: 0.99 },
        { event: 'release', flow: 'req-c', step: 'overall', min: 0.99 },
      ],
      pass: L('不具合は最初に出した先で見つかり、B 社と C 社には届きませんでした。', 'The bug was caught at the first stop and never reached B or C.'),
      fail: L('不具合のあるバージョンが、B 社と C 社にも届きました。', 'The faulty version reached B and C as well.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 4 以下に抑える（数千社に専用の環境は持たない）', 'Keep the cost index at 4 or below (no dedicated environment for thousands of customers)'),
      check: { metric: 'cost', max: 4 },
      pass: L('複数の顧客で環境を分け合い、コスト指数を目安の範囲に収めました。', 'Customers share environments, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。1 社ごとに専用の環境を持つと、まとめて使う効率が失われ、管理する環境も数千になります。', 'The cost index is over the target. With a dedicated environment per customer you lose the economy of scale and have thousands of environments to manage.'),
    },
  ],
  events: [
    {
      id: 'bulk',
      icon: 'poison',
      title: L('A 社が巨大な一括登録を実行', 'Company A runs a huge bulk import'),
      desc: L('通常の数百倍の行を含むファイルを A 社が登録し、取り込みの処理と DB への書き込みが詰まりました。', 'Company A imported a file with hundreds of times the usual rows, which jammed the import processing and the database writes.'),
      rules: [
        {
          slot: 'split',
          when: { option: 'more-azs' },
          verdict: 'bad',
          pass: 0.2,
          units: { d2: 'overload' },
          why: L(
            'AZ を増やすと AZ の障害には強くなりますが、全社が同じ DB を使うことは変わりません。A 社の書き込みで DB が詰まると、どの AZ のアプリも同じように待たされます。',
            'More AZs protect against an AZ outage, but every customer still shares one database. When company A jams it, the app waits in every AZ alike.',
          ),
        },
        {
          slot: 'split',
          when: { option: 'by-function' },
          verdict: 'bad',
          pass: 0.3,
          units: { d2: 'overload' },
          why: L(
            'サービスを分けても、状態を持つ DB が 1 つなら、そこで全社がつながっています。登録サービスが DB を詰まらせ、打刻サービスも止まりました。影響を区切るには、DB も含めて分ける必要があります。',
            'The services are separate, but with a single database behind them all customers still meet there. The import service jammed it and clock-ins stopped as well. To contain a failure, the database has to be divided too.',
          ),
        },
        {
          slot: 'split',
          when: { option: 'per-customer' },
          verdict: 'good',
          pass: { 'req-a': 0.2 },
          units: { a1: 'overload', d1: 'overload' },
          why: L(
            '詰まったのは A 社専用の DB だけです。影響の範囲は最も小さくなりますが、数千社分の環境を動かして運用することになります。',
            'Only company A\'s own database jammed. This is the smallest scope of impact, at the price of running an environment for each of thousands of companies.',
          ),
        },
        {
          slot: 'split',
          verdict: 'good',
          pass: { 'req-a': 0.2 },
          units: { a1: 'overload', d1: 'overload' },
          why: L(
            'アプリから DB まで組ごとに独立し、状態を共有していません。詰まったのは組 1 の DB だけで、ほかの組の DB は動き続けました。組が 10 あれば、1 つの組の障害で影響を受けるのは約 1 割です。この独立した組をセルと呼びます。',
            'Each set is independent from the app down to the database and shares no state. Only the database of set 1 jammed; the others kept running. With ten sets, a failure in one touches about a tenth of the customers. Such an independent set is called a cell.',
          ),
        },
        {
          ...CE_ROUTER_UNUSED,
          verdict: 'warn',
          why: L(
            'すべての顧客の行き先が同じなので、この層で影響を分けることはできませんでした。',
            'Every customer goes to the same place, so this layer could not separate anyone.',
          ),
        },
        {
          slot: 'router',
          when: { option: 'gateway' },
          verdict: 'bad',
          pass: 0.4,
          units: { r: 'overload' },
          why: L(
            '全社が通る層でファイルの取り込みまで行うため、A 社の処理でこの層が詰まりました。振り分けの層は、すべての組に共通の故障点です。業務の処理は組の中に置き、この層は行き先を選ぶだけにします。',
            'File imports run in a layer that every customer passes through, so company A jammed that layer. Routing is a point of failure common to all sets. Keep business logic inside the sets and let this layer only choose the destination.',
          ),
        },
        {
          slot: 'router',
          at: 'split',
          when: { option: 'relay' },
          verdict: 'bad',
          pass: { 'req-b': 0.6, 'req-c': 0.6 },
          units: { a2: 'overload', a3: 'overload' },
          why: L(
            '組 2 と組 3 も A 社の要求を受け取り、詰まった組 1 の応答を待ち続けて手がふさがりました。組どうしが呼び出し合うと、1 つの組の障害がほかの組に伝わります。',
            'Sets 2 and 3 also received requests from company A and got stuck waiting for the jammed set 1. When sets call each other, a failure in one spreads to the rest.',
          ),
        },
        {
          slot: 'router',
          verdict: 'good',
          why: L(
            '行き先を選ぶだけの薄い層なので、A 社のファイルの中身に影響されませんでした。すべての顧客が通る層ほど、仕事を減らして壊れにくくします。',
            'The layer only picks a destination, so the contents of company A\'s file did not affect it. The more customers pass through a layer, the less work it should do.',
          ),
        },
      ],
    },
    {
      id: 'release',
      icon: 'update',
      title: L('リリースした新バージョンに不具合', 'The new version has a bug'),
      desc: L('検証環境では見つからなかった不具合で、新しいバージョンのサーバーが要求の処理に失敗します。', 'A bug that staging did not reveal makes servers on the new version fail requests.'),
      rules: [
        CE_ROUTER_UNUSED,
        {
          slot: 'release',
          at: 'split',
          when: { option: 'all-at-once' },
          verdict: 'bad',
          impact: { pass: 0.1 },
          settled: { pass: 0.5, badge: CE_ROLLING_ALL },
          why: L(
            'すべてのサーバーが同時に新しいバージョンになり、全社で失敗しました。検証環境のテストでは、本番のデータや負荷でだけ起きる不具合を見つけきれません。',
            'Every server moved to the new version at once, so all customers saw failures. Tests in staging cannot catch every bug that appears only with production data and load.',
          ),
        },
        {
          slot: 'release',
          at: 'split',
          when: { option: 'canary-all' },
          verdict: 'bad',
          impact: { pass: 0.9 },
          settled: { badge: CE_ROLLED_BACK_ALL },
          why: L(
            '1 割の段階で異常を見つけ、切り戻せました。しかし、その 1 割はどの顧客の行き先にも混ざっていたので、すべての顧客で要求の一部が失敗しました。失敗の割合は減らせても、影響を受ける顧客の範囲は絞れません。',
            'The problem showed up at the first tenth and was rolled back. That tenth was mixed in everywhere, though, so every customer saw some requests fail. This lowers the share of failures, but not the number of customers affected.',
          ),
        },
        {
          slot: 'release',
          at: 'split',
          blame: 'split',
          when: CE_SHARED,
          verdict: 'bad',
          impact: { pass: 0.1 },
          settled: { pass: 0.5, badge: CE_ROLLING_ALL },
          why: L(
            '全社が同じ環境を使っているので、順番に出す単位がありません。1 組ずつのつもりでも、全社への一斉リリースと同じ結果になりました。',
            'All customers use the same environment, so there is nothing to release one by one. It ended like a release to everyone at once.',
          ),
        },
        {
          slot: 'release',
          at: 'split',
          when: { slot: 'split', option: 'per-customer' },
          verdict: 'warn',
          impact: { pass: { 'req-a': 0.2 } },
          settled: { badge: { a1: CE_ROLLED } },
          why: L(
            '不具合は最初の A 社だけで止まりました。ただし、数千の環境に 1 つずつ出すので、行き渡るまでに時間がかかります。',
            'The bug stopped at company A, the first in line. With thousands of environments to update one by one, though, a release takes long to reach everyone.',
          ),
        },
        {
          slot: 'release',
          at: 'split',
          verdict: 'good',
          impact: { pass: { 'req-a': 0.2 } },
          settled: { badge: { a1: CE_ROLLED } },
          why: L(
            '最初の組 1 で異常を見つけて切り戻したので、ほかの組には届きませんでした。組に分けた効果は、利用者の処理だけでなく、リリースの不具合にも働きます。',
            'The problem showed up in set 1, the first in line, and was rolled back before it reached the others. Dividing into sets contains faulty releases as well as faulty requests.',
          ),
        },
      ],
    },
  ],
  solution: { split: 'copies', router: 'thin', release: 'set-by-set' },
  traps: [
    { pick: { split: 'more-azs' }, fails: 'noisy' },
    { pick: { split: 'by-function' }, fails: 'noisy' },
    { pick: { split: 'per-customer' }, fails: 'cost' },
    { pick: { router: 'gateway' }, fails: 'noisy' },
    { pick: { router: 'relay' }, fails: 'noisy' },
    { pick: { release: 'all-at-once' }, fails: 'bug' },
    { pick: { release: 'canary-all' }, fails: 'bug' },
  ],
  learnMore: [
    {
      title: L('REL10-BP03 バルクヘッドアーキテクチャを使用して影響範囲を制限する', 'REL10-BP03 Use bulkhead architectures to limit scope of impact'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_fault_isolation_use_bulkhead.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_fault_isolation_use_bulkhead.html'),
    },
    {
      title: L('Cell deployment（英語）', 'Cell deployment'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-deployment.html', 'https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-deployment.html'),
    },
    {
      title: L('Cell sizing（英語）', 'Cell sizing'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-sizing.html', 'https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/cell-sizing.html'),
    },
  ],
};
