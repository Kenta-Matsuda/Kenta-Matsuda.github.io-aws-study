/** Keeping tenants' data apart in a multi-tenant SaaS. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const TD_POOL = { slot: 'data', option: 'pool' };
/** The row-level protection only matters when companies share tables: draw it dimmed otherwise. */
const TD_GUARD_UNUSED = { slot: 'guard', when: { not: TD_POOL }, units: { g: 'bypass' } };

export const scenario = {
  id: 'saas-tenant-data',
  genre: 'db',
  level: 'professional',
  exams: ['sap-c03', 'scs-c03', 'saa-c03'],
  title: L('ほかの会社のデータが見えない SaaS', 'A SaaS where no company sees another\'s data'),
  brief: L(
    '企業向けの実験データ管理サービスを、3 人のチームで運営しています。契約しているのは 300 社ほどで、1 社ごとのデータは多くなく、毎月増えています。データは Aurora PostgreSQL に置き、会社ごとの専用環境を求める契約はありません。画面に不具合があっても、利用者がリクエストを書き換えても、ほかの会社のデータが見えない設計を選んでください。',
    'A team of three runs a service that manages experiment data for businesses. About 300 companies have signed up, each with a modest amount of data, and more join every month. The data lives in Aurora PostgreSQL, and no contract asks for a dedicated environment. Choose a design in which no company sees another\'s data, even if a screen has a bug or a user rewrites a request.',
  ),
  source: {
    kind: 'case',
    site: L('Amazon Web Services ブログ', 'AWS Japan Blog (in Japanese)'),
    title: L(
      'アイデミー様の SaaS on AWS 事例：素材業界の研究開発部門向け材料開発のためのデータ蓄積プラットフォーム「Lab Bank」を AWS 上でマルチテナント化',
      'Aidemy\'s SaaS on AWS case: making the materials R&D data platform Lab Bank multi-tenant (our translation of the title)',
    ),
    url: L('https://aws.amazon.com/jp/blogs/news/saas-case-study-aidemy/', 'https://aws.amazon.com/jp/blogs/news/saas-case-study-aidemy/'),
    note: L(
      '研究データを預かる SaaS を 2 名の開発チームでマルチテナント化し、Aurora PostgreSQL の行レベルセキュリティでテナントを分けた事例です。DB の分け方の比較、接続に使うロール、会社の判定方法は、AWS のドキュメントとブログをもとに加えました。会社の設定と出来事は当サイトの創作です。',
      'A two-person development team made a SaaS for research data multi-tenant and separated the tenants with row-level security in Aurora PostgreSQL. The comparison of data models, the role used to connect and the way a company is identified are our additions, based on AWS documentation and another AWS blog post. The company and the events here are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'cluster', kind: 'plain', label: L('Aurora PostgreSQL', 'Aurora PostgreSQL'), short: L('Aurora', 'Aurora'), layers: [4, 4], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'user-a', layer: 0, lane: 1, glyph: 'users', label: L('A 社の利用者', 'User at company A'), short: L('A 社の\n利用者', 'User at\ncompany A') },
    { id: 'who-node', layer: 1, lane: 1, slot: 'who', unit: 'w' },
    { id: 'app', layer: 2, lane: 1, glyph: 'container', label: L('共通のアプリ', 'Shared application'), short: L('共通の\nアプリ', 'Shared\napp') },
    { id: 'guard-node', layer: 3, lane: 1, slot: 'guard', unit: 'g' },
    { id: 'data-a', layer: 4, lane: 0, slot: 'data', unit: 'a', zone: 'cluster' },
    { id: 'data-m', layer: 4, lane: 1, slot: 'data', unit: 'm', zone: 'cluster' },
    { id: 'data-b', layer: 4, lane: 2, slot: 'data', unit: 'b', zone: 'cluster' },
  ],
  slots: [
    {
      id: 'data',
      label: L('データの分け方', 'How data is split'),
      ask: L('300 社のデータを、DB の中でどう分けますか？', 'How do you divide the data of 300 companies in the database?'),
      options: [
        {
          id: 'silo',
          name: L('会社ごとに DB クラスター', 'One DB cluster per company'),
          short: L('会社ごとの\nクラスター', 'Cluster per\ncompany'),
          unitShort: { a: L('A 社の\nクラスター', 'Company A\ncluster'), b: L('B 社の\nクラスター', 'Company B\ncluster') },
          desc: L('契約のたびに専用の DB クラスターを作ります。アプリは会社に合わせて接続先を選びます。', 'A dedicated DB cluster is created for each contract. The application picks the connection for the company.'),
          glyph: 'database',
          attrs: { cost: 5, ops: 3 },
          units: { a: 'active', b: 'active' },
          serve: { work: ['a'], peek: ['a'], forge: ['b'] },
        },
        {
          id: 'pool',
          name: L('同じテーブルに会社 ID の列', 'Shared tables with a company ID column'),
          short: L('共有の\nテーブル', 'Shared\ntables'),
          desc: L('全社の行を同じテーブルに入れ、会社 ID の列で区別します。', 'The rows of all companies go into the same tables, and a company ID column tells them apart.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 0 },
          units: { m: 'active' },
        },
        {
          id: 'schema',
          name: L('会社ごとにスキーマ', 'One schema per company'),
          short: L('会社ごとの\nスキーマ', 'Schema per\ncompany'),
          unitShort: { a: L('A 社の\nスキーマ', 'Company A\nschema'), b: L('B 社の\nスキーマ', 'Company B\nschema') },
          desc: L('1 つの DB の中に会社ごとのスキーマを作り、同じ形のテーブルを置きます。アプリは会社に合わせて参照するスキーマを切り替えます。', 'One database holds a schema for each company, each with its own copy of the tables. The application switches to the schema of the company.'),
          glyph: 'database',
          attrs: { cost: 2, ops: 2 },
          units: { a: 'active', b: 'active' },
          serve: { work: ['a'], peek: ['a'], forge: ['b'] },
        },
      ],
    },
    {
      id: 'guard',
      label: L('行の守り方', 'Row protection'),
      ask: L('同じテーブルに複数の会社の行がある場合、どう守りますか？', 'When several companies share a table, what protects the rows?'),
      options: [
        {
          id: 'where',
          name: L('アプリの SQL に会社 ID の条件を付ける', 'Filter by company ID in the application\'s SQL'),
          short: L('SQL の\n条件', 'SQL\nfilter'),
          desc: L('会社 ID の WHERE 条件を書く決まりにし、コードレビューで漏れを確かめます。', 'The team\'s rule is a WHERE clause on the company ID, and code review looks for omissions.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'rls',
          name: L('行レベルセキュリティ（アプリ専用のロールで接続）', 'Row-level security (connect as an application role)'),
          short: L('RLS\n専用ロール', 'RLS,\napp role'),
          desc: L('会社 ID を比べるポリシーをテーブルに付けます。アプリは、テーブルを所有しない一般のロールで接続します。', 'A policy on each table compares the company ID. The application connects as an ordinary role that does not own the tables.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'active' },
        },
        {
          id: 'rls-owner',
          name: L('行レベルセキュリティ（テーブルの所有者で接続）', 'Row-level security (connect as the table owner)'),
          short: L('RLS\n所有者', 'RLS,\nowner'),
          desc: L('会社 ID を比べるポリシーをテーブルに付けます。アプリは、テーブルを作ったロールのまま接続します。', 'A policy on each table compares the company ID. The application keeps connecting as the role that created the tables.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'active' },
        },
      ],
    },
    {
      id: 'who',
      label: L('会社の判定', 'Identifying the company'),
      ask: L('リクエストがどの会社のものかを、何で決めますか？', 'What decides which company a request belongs to?'),
      options: [
        {
          id: 'url',
          name: L('URL に入れた企業コード', 'Company code in the URL'),
          short: L('URL の\n企業コード', 'Code in\nthe URL'),
          desc: L('会社ごとに違う URL を配ります。アプリはログイン済みかを確かめ、URL の企業コードで会社を決めます。', 'Each company gets its own URL. The application checks that the user is signed in and takes the company from the code in the URL.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 0 },
          units: { w: 'active' },
        },
        {
          id: 'self-claim',
          name: L('検証したトークンの会社 ID（利用者がプロフィールで設定）', 'Company ID in a verified token (set by users in their profile)'),
          short: L('トークン\n自己設定', 'Token,\nself-set'),
          desc: L('Cognito のカスタム属性に会社 ID を持たせ、利用者がプロフィール画面で登録や変更をします。アプリは署名を検証して読みます。', 'A Cognito custom attribute holds the company ID, which users enter and edit on their profile page. The application verifies the signature and reads it.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 0 },
          units: { w: 'active' },
        },
        {
          id: 'fixed-claim',
          name: L('検証したトークンの会社 ID（契約時に運営が設定）', 'Company ID in a verified token (set by you at sign-up)'),
          short: L('トークン\n運営が設定', 'Token,\nset by you'),
          desc: L('Cognito のカスタム属性に会社 ID を持たせ、アプリクライアントには読み取りだけを許可します。アプリは署名を検証して読みます。', 'A Cognito custom attribute holds the company ID, and the app client may only read it. The application verifies the signature and reads it.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { w: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'work', kind: 'request', label: L('ふだんの利用', 'Everyday use'), path: ['user-a', 'who', 'app', 'guard', 'data'] },
    { id: 'peek', kind: 'hostile', label: L('ほかの会社の行の読み取り', 'Reads of other companies\' rows'), path: ['user-a', 'who', 'app', 'guard', 'data'], base: 0 },
    { id: 'forge', kind: 'hostile', label: L('ほかの会社を名乗るリクエスト', 'Requests posing as another company'), path: ['user-a', 'who', 'app', 'guard', 'data'], base: 0 },
  ],
  baseline: {
    rules: [TD_GUARD_UNUSED],
  },
  requirements: [
    {
      id: 'bug',
      pillar: 'security',
      text: L('アプリの SQL に不具合があっても、ほかの会社の行を返さない', 'Return no other company\'s rows even when the application\'s SQL has a bug'),
      check: { event: 'missing-filter', flow: 'peek', min: 1 },
      pass: L('条件が抜けた SQL でも、DB は A 社の行だけを返しました。', 'Even for SQL without the condition, the database returned only company A\'s rows.'),
      fail: L('条件の抜けた SQL が、ほかの会社の行まで返しました。', 'The SQL without the condition returned other companies\' rows too.'),
    },
    {
      id: 'forge',
      pillar: 'security',
      text: L('利用者が、ほかの会社になりすませないようにする', 'Keep users from posing as another company'),
      check: { event: 'posing', flow: 'forge', min: 1 },
      pass: L('利用者は、自分の会社以外のデータを開けませんでした。', 'The user could not open any data but their own company\'s.'),
      fail: L('ログインした利用者が、ほかの会社としてデータを開けました。', 'A signed-in user could open data as another company.'),
    },
    {
      id: 'release',
      pillar: 'operations',
      text: L('会社が増え続けても、テーブルの変更を 1 回で全社に反映できる', 'Roll out a table change to every company in one step, however many companies join'),
      check: { event: 'growth', slot: 'data' },
      pass: L('会社が増えても、DB の変更は 1 回で済みました。', 'However many companies joined, one database change was enough.'),
      fail: L('会社の数だけ DB の変更を繰り返すことになりました。', 'The database change had to be repeated for every company.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（小さな会社ごとに DB を動かさない）', 'Keep the cost index at 3 or below (no database running for every small company)'),
      check: { metric: 'cost', max: 3 },
      pass: L('全社で DB を共有し、コスト指数を目安の範囲に収めました。', 'The companies share a database, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。会社ごとの DB は、使っていない間も費用がかかります。', 'The cost index is over the target. A database per company costs money even while nobody uses it.'),
    },
  ],
  events: [
    {
      id: 'missing-filter',
      icon: 'crash',
      title: L('新しい検索画面で、SQL の条件が抜ける', 'A new search screen forgets the SQL condition'),
      desc: L('急いで追加した検索画面の SQL に、会社 ID の条件が入っていませんでした。レビューでも見落とされ、本番に出ました。', 'The SQL behind a hastily added search screen had no condition on the company ID. Review missed it, and it reached production.'),
      load: { peek: 0.5 },
      rules: [
        {
          ...TD_GUARD_UNUSED,
          verdict: 'warn',
          why: L(
            '会社ごとに分けた構成では、1 つのテーブルに複数の会社の行が入らないため、行の守り方は結果に影響しませんでした。',
            'With the companies kept apart, no table holds rows of more than one company, so this choice made no difference.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'where' },
          verdict: 'bad',
          units: { g: 'exposed' },
          badge: L('条件の抜け', 'No filter'),
          why: L(
            'アプリの WHERE 条件だけに頼ると、1 か所の書き忘れがそのまま情報漏えいになります。共有のテーブルでは、分離を DB 側で強制し、開発者の注意に頼らないようにします。',
            'When WHERE clauses in the application are the only protection, one omission becomes a data leak. With shared tables, let the database enforce the separation instead of relying on each developer\'s care.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'rls-owner' },
          verdict: 'bad',
          units: { g: 'exposed' },
          badge: L('対象外', 'Bypassed'),
          why: L(
            'PostgreSQL の行レベルセキュリティは、既定ではテーブルの所有者に適用されません。ポリシーはあっても、所有者で接続したアプリには効かず、全社の行が返りました。所有者ではないロールで接続するか、FORCE ROW LEVEL SECURITY を設定します。',
            'By default, PostgreSQL row-level security does not apply to the owner of the table. The policy existed but did not affect an application connected as the owner, so every company\'s rows came back. Connect as a role that is not the owner, or set FORCE ROW LEVEL SECURITY.',
          ),
        },
        {
          slot: 'guard',
          verdict: 'good',
          pass: { peek: 0 },
          stop: 'block',
          badge: L('A 社の行だけ', 'A\'s rows only'),
          why: L(
            '行レベルセキュリティのポリシーは、DB が自動で付ける WHERE 条件のように働きます。アプリがセッションに設定した会社 ID と一致する行だけが返るので、SQL の条件が抜けても漏れませんでした。',
            'A row-level security policy works like a WHERE clause that the database adds by itself. Only rows matching the company ID that the application set for the session come back, so the missing condition leaked nothing.',
          ),
        },
        { slot: 'data', when: { option: 'pool' } },
        {
          slot: 'data',
          when: { option: 'schema' },
          verdict: 'good',
          pass: { peek: 0 },
          stop: 'block',
          why: L(
            'アプリは A 社のスキーマだけを見るように接続していたので、条件の抜けた SQL も A 社のテーブルしか読みませんでした。',
            'The application was connected to look only at company A\'s schema, so even the SQL without the condition read only company A\'s tables.',
          ),
        },
        {
          slot: 'data',
          verdict: 'good',
          pass: { peek: 0 },
          stop: 'block',
          why: L(
            '接続先は A 社専用の DB クラスターなので、条件の抜けた SQL でも、ほかの会社のデータはそこにありませんでした。',
            'The connection went to company A\'s own DB cluster, so there was no other company\'s data for the SQL to return.',
          ),
        },
      ],
    },
    {
      id: 'posing',
      icon: 'attack',
      title: L('A 社の利用者が、B 社を名乗ろうとする', 'A user at company A tries to pose as company B'),
      desc: L('正しくログインした A 社の利用者が、リクエストや自分のプロフィールを書き換え、B 社のデータを開こうとしました。', 'A properly signed-in user at company A edits requests and their own profile to open company B\'s data.'),
      load: { forge: 0.5 },
      rules: [
        {
          slot: 'who',
          when: { option: 'url' },
          verdict: 'bad',
          units: { w: 'exposed' },
          badge: L('B 社と判定', 'Taken for B'),
          why: L(
            'URL やリクエストの値は、利用者が自由に書き換えられます。ログインの確認は「誰か」を確かめただけで、「B 社の人か」は確かめていません。認証とテナントの分離は別の問題です。',
            'A user can change anything in a URL or a request. The sign-in check established who they are, not that they belong to company B. Authentication and tenant isolation are separate problems.',
          ),
        },
        {
          slot: 'who',
          when: { option: 'self-claim' },
          verdict: 'bad',
          units: { w: 'exposed' },
          badge: L('B 社と判定', 'Taken for B'),
          why: L(
            '署名の検証でわかるのは、発行されたトークンが改ざんされていないことです。元になる属性を利用者が変更できれば、B 社の会社 ID が入った正しいトークンが発行されます。テナントを表す属性は、変更不可か、アプリクライアントから読み取り専用にします。',
            'Verifying the signature shows that nobody altered the token after it was issued. If users can edit the attribute behind it, they get a valid token that carries company B\'s ID. Make the tenant attribute immutable, or read-only to the app client.',
          ),
        },
        {
          slot: 'who',
          verdict: 'good',
          pass: { forge: 0 },
          stop: 'block',
          badge: L('A 社と判定', 'Taken for A'),
          why: L(
            '会社 ID は署名を検証したトークンから読み、その属性は利用者が変更できません。URL やリクエストを書き換えても、判定は A 社のままでした。',
            'The company ID came from a token with a verified signature, and users cannot change the attribute behind it. Whatever the request said, the user was still company A.',
          ),
        },
        {
          slot: 'guard',
          when: { all: [TD_POOL, { option: 'rls' }, { not: { slot: 'who', option: 'fixed-claim' } }] },
          verdict: 'warn',
          why: L(
            '行レベルセキュリティは、アプリが設定した会社 ID を正しいものとして扱います。判定が B 社なら、B 社の行を返します。会社の判定を間違えると、ここでは止められません。',
            'Row-level security trusts the company ID that the application sets. If that says company B, it returns company B\'s rows. It cannot catch a mistake made when the company is identified.',
          ),
        },
        TD_GUARD_UNUSED,
      ],
    },
    {
      id: 'growth',
      icon: 'grow',
      title: L('契約が 500 社に増え、テーブルに列を足す', 'Growth to 500 companies, and a new column'),
      desc: L('新しい契約が続き、500 社になりました。同じ週に、全社向けの新機能のためテーブルに列を追加します。', 'New contracts bring the total to 500 companies. In the same week, a new feature for everyone needs an extra column.'),
      load: { work: 1.6 },
      rules: [
        TD_GUARD_UNUSED,
        {
          slot: 'data',
          when: { option: 'silo' },
          verdict: 'bad',
          why: L(
            '契約のたびにクラスターを作り、変更も監視も会社の数だけ必要です。データの分離は最も強いので、規制や契約で専用環境が必要な会社や、とても大きな会社に向く方式です。',
            'Every contract needs a new cluster, and changes and monitoring multiply with the number of companies. The separation is the strongest, so this model suits companies that need a dedicated environment by regulation or contract, or very large ones.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'schema' },
          verdict: 'bad',
          impact: { pass: { work: 0.8 }, badge: L('更新の途中', 'Partly updated') },
          why: L(
            '列の追加をスキーマごとに繰り返すため、500 回の変更が必要でした。更新が済むまで、新しい画面を開けない会社が残りました。会社の数がほどほどのときに向く方式です。',
            'The new column had to be added schema by schema, 500 times over. Until that was done, some companies could not open the new screen. This model suits a moderate number of companies.',
          ),
        },
        {
          slot: 'data',
          verdict: 'good',
          why: L(
            '新しい会社は行が増えるだけで、列の追加も 1 回で済みました。小さなテナントが多いときに向く方式です。代わりに会社同士が DB の資源を取り合うので、負荷の偏りを監視し、必要ならテーブルのパーティション化などを検討します。',
            'A new company only adds rows, and the column was added once. This model suits many small tenants. In exchange, companies compete for the same database resources, so watch for uneven load and consider steps such as table partitioning when needed.',
          ),
        },
      ],
    },
  ],
  solution: { data: 'pool', guard: 'rls', who: 'fixed-claim' },
  traps: [
    { pick: { data: 'silo' }, fails: 'release' },
    { pick: { data: 'schema' }, fails: 'release' },
    { pick: { guard: 'where' }, fails: 'bug' },
    { pick: { guard: 'rls-owner' }, fails: 'bug' },
    { pick: { who: 'url' }, fails: 'forge' },
    { pick: { who: 'self-claim' }, fails: 'forge' },
  ],
  learnMore: [
    {
      title: L('ディシジョンマトリックス（マルチテナント SaaS のマネージド PostgreSQL）', 'Decision matrix (managed PostgreSQL for multi-tenant SaaS)'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/matrix.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/matrix.html'),
    },
    {
      title: L('行レベルのセキュリティに関する推奨事項', 'Row-level security recommendations'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html'),
    },
    {
      title: L('マルチテナンシーのセキュリティに関する推奨事項（Amazon Cognito）', 'Multi-tenancy security recommendations (Amazon Cognito)'),
      url: L('https://docs.aws.amazon.com/ja_jp/cognito/latest/developerguide/multi-tenancy-security-recommendations.html', 'https://docs.aws.amazon.com/cognito/latest/developerguide/multi-tenancy-security-recommendations.html'),
    },
  ],
};
