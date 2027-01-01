/** Serverless functions in front of a relational database. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const LR_PROXY = { slot: 'conn', option: 'proxy' };
const LR_TEMP = { slot: 'tx', option: 'temp-table' };
const LR_IAM_SECRET = { all: [LR_PROXY, { slot: 'auth', option: 'iam' }] };

/** A temporary table pins every client connection, so the proxy stops sharing database connections. */
const LR_WHY_PINNED = L(
  '一時テーブルを作ると、RDS Proxy は接続を固定（ピン留め）します。固定された DB 接続はセッションが終わるまでその実行環境の専用になり、コミットしてもほかの実行環境は使い回せません。途中経過は通常のテーブルに書くと、固定を避けられます。',
  'Creating a temporary table makes RDS Proxy pin the connection. A pinned database connection belongs to that one execution environment until the session ends, so others cannot reuse it even after a commit. Writing the intermediate state to an ordinary table avoids the pinning.',
);

export const scenario = {
  id: 'lambda-rdb',
  genre: 'db',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03'],
  title: L('アクセスが増えるとつながらなくなる DB', 'The database that refuses connections when traffic grows'),
  brief: L(
    'チケット販売の API を、1 つの Lambda 関数と RDS for PostgreSQL で動かしています。在庫の照会と注文を受け、注文のときは外部の決済 API も呼びます。発売日だけアクセスが跳ね上がり、DB の「接続数が多すぎる」というエラーが出ています。発売日のアクセスと決済 API の遅れに耐える設計を選んでください。',
    'A ticket shop API runs on one Lambda function and RDS for PostgreSQL. It answers stock lookups and takes orders, and an order also calls an external payment API. Traffic jumps only on release days, and the database then reports too many connections. Choose a design that copes with release days and with a slow payment API.',
  ),
  source: {
    kind: 'pattern',
    site: L('Amazon Web Services ブログ', 'AWS Compute Blog'),
    title: L('AWS Lambda で Amazon RDS Proxy を使用する', 'Using Amazon RDS Proxy with AWS Lambda'),
    url: L('https://aws.amazon.com/jp/blogs/news/using-amazon-rds-proxy-with-aws-lambda/', 'https://aws.amazon.com/blogs/compute/using-amazon-rds-proxy-with-aws-lambda/'),
    note: L(
      'Lambda と DB の間で接続を共有し、関数は IAM 認証でつなぐという構成をもとにしました。トランザクションの区切り方は Amazon RDS のドキュメントに基づいて加えました。出来事と数値は当サイトの創作です。',
      'Based on the design that shares connections between Lambda and the database, with functions connecting through IAM authentication. The question of where transactions end is our addition, based on the Amazon RDS documentation. The events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'fn', kind: 'plain', label: L('Lambda 関数の実行環境', 'Execution environments of the Lambda function'), short: L('Lambda', 'Lambda'), layers: [1, 1], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'fn-a', layer: 1, lane: 0, glyph: 'function', label: L('実行環境 1', 'Environment 1'), zone: 'fn' },
    { id: 'fn-b', layer: 1, lane: 1, glyph: 'function', label: L('実行環境 2', 'Environment 2'), zone: 'fn' },
    { id: 'fn-c', layer: 1, lane: 2, glyph: 'function', label: L('実行環境 3', 'Environment 3'), zone: 'fn' },
    { id: 'tx-node', layer: 2, lane: 0, slot: 'tx', unit: 't' },
    { id: 'conn-node', layer: 2, lane: 1, slot: 'conn', unit: 'c' },
    { id: 'auth-node', layer: 2, lane: 2, slot: 'auth', unit: 'k' },
    { id: 'pay', layer: 3, lane: 0, glyph: 'internet', label: L('外部の決済 API', 'External payment API'), short: L('決済 API', 'Payment API') },
    { id: 'db', layer: 3, lane: 1, glyph: 'database', label: L('RDS for PostgreSQL', 'RDS for PostgreSQL'), short: L('RDS for\nPostgreSQL', 'RDS for\nPostgreSQL') },
  ],
  links: [
    { from: 'tx-node', to: 'pay', style: 'aux' },
    { from: 'tx-node', to: 'conn-node', style: 'aux' },
    { from: 'auth-node', to: 'conn-node', style: 'aux' },
  ],
  slots: [
    {
      id: 'conn',
      label: L('DB への接続の扱い', 'Database connections'),
      ask: L('増え続ける DB 接続を、どう扱いますか？', 'How do you deal with the growing number of database connections?'),
      options: [
        {
          id: 'reuse',
          name: L('ハンドラーの外で接続を開き、使い回す', 'Open the connection outside the handler and reuse it'),
          short: L('直接接続\n（使い回し）', 'Direct\n(reused)'),
          desc: L('関数から DB へ直接つなぎます。接続はハンドラーの外で開き、同じ実行環境の次の呼び出しでも使います。', 'The function connects straight to the database. The connection is opened outside the handler and used again by later invocations in the same environment.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'bypass' },
        },
        {
          id: 'proxy',
          name: L('Amazon RDS Proxy を間に置く', 'Put Amazon RDS Proxy in between'),
          short: L('RDS\nProxy', 'RDS\nProxy'),
          desc: L('関数はプロキシにつなぎ、プロキシが DB との接続をプールします。', 'The function connects to the proxy, and the proxy pools the connections to the database.'),
          glyph: 'hub',
          attrs: { managed: true, cost: 2, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'bigger',
          name: L('発売日に合わせて DB インスタンスを大きくする', 'Size the DB instance for release days'),
          short: L('直接接続\n＋大型 DB', 'Direct +\nlarge DB'),
          desc: L('メモリの多いインスタンスクラスに変え、同時に開ける接続数（max_connections）の上限を引き上げます。関数は直接つなぎます。', 'Moves to an instance class with more memory and raises the limit on open connections (max_connections). The function connects directly.'),
          glyph: 'link',
          attrs: { peakSized: true, cost: 4, ops: 0 },
          units: { c: 'bypass' },
        },
        {
          id: 'limit',
          name: L('予約済み同時実行数で関数の数を抑える', 'Cap the function with reserved concurrency'),
          short: L('直接接続\n＋上限', 'Direct +\ncap'),
          desc: L('関数の同時実行数に上限を設け、DB への接続がそれ以上増えないようにします。', 'Sets a ceiling on concurrent executions, so connections to the database cannot grow beyond it.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'bypass' },
        },
      ],
    },
    {
      id: 'auth',
      label: L('接続の認証', 'Authentication'),
      ask: L('関数は、どうやって DB への接続を認証しますか？', 'How does the function authenticate its database connection?'),
      options: [
        {
          id: 'env',
          name: L('環境変数のパスワード（KMS キーで暗号化）', 'Password in an environment variable (encrypted with a KMS key)'),
          short: L('環境変数', 'Environment\nvariable'),
          desc: L('DB のユーザー名とパスワードを関数の環境変数に設定し、カスタマーマネージドキーで暗号化します。', 'The database user name and password are set as environment variables of the function and encrypted with a customer managed key.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'iam',
          name: L('関数の IAM ロールによる IAM 認証', 'IAM authentication with the function\'s role'),
          short: L('IAM 認証', 'IAM auth'),
          desc: L('関数は IAM ロールで一時的な認証トークンを作ってつなぎます。RDS Proxy と組み合わせるときは、DB のパスワードを Secrets Manager に置き、プロキシに読ませます。', 'The function uses its IAM role to create a short-lived token and connects with it. Combined with RDS Proxy, the database password is kept in Secrets Manager for the proxy to read.'),
          glyph: 'key',
          attrs: { cost: 1, ops: 0 },
          units: { k: 'active' },
        },
        {
          id: 'file',
          name: L('デプロイパッケージ内の設定ファイル', 'Configuration file in the deployment package'),
          short: L('設定\nファイル', 'Config\nfile'),
          desc: L('接続情報を書いた設定ファイルを、関数のコードと同じ非公開リポジトリで管理し、一緒にデプロイします。', 'A file with the connection details is kept in the same private repository as the code and deployed with it.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
      ],
    },
    {
      id: 'tx',
      label: L('決済 API を呼ぶ位置', 'Where the payment call goes'),
      ask: L('注文の処理の中で、決済 API をどこで呼びますか？', 'At which point of the order do you call the payment API?'),
      options: [
        {
          id: 'split',
          name: L('仮の注文をコミットしてから呼ぶ', 'After committing a pending order'),
          short: L('コミット後\nに呼ぶ', 'After\ncommit'),
          desc: L('在庫の確保と仮の注文を通常のテーブルに書いてコミットし、決済の結果は次のトランザクションで書きます。', 'The stock hold and a pending order are written to ordinary tables and committed. The payment result is written in a second transaction.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 1 },
          units: { t: 'active' },
        },
        {
          id: 'one-tx',
          name: L('1 つのトランザクションの途中で呼ぶ', 'In the middle of one transaction'),
          short: L('途中で呼ぶ', 'Inside the\ntransaction'),
          desc: L('在庫の確保、決済、注文の確定を 1 つのトランザクションにまとめ、決済に失敗したらロールバックします。', 'The stock hold, the payment and the final order form one transaction, which is rolled back if the payment fails.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { t: 'active' },
        },
        {
          id: 'temp-table',
          name: L('途中経過を一時テーブルに書いてから呼ぶ', 'After writing to a temporary table'),
          short: L('一時テーブル\nを使う', 'Temporary\ntable'),
          desc: L('PostgreSQL の一時テーブルに途中経過を書いてコミットし、決済が済んだら本番のテーブルへ移します。', 'Intermediate state goes into a PostgreSQL temporary table and is committed. After the payment it is copied to the real tables.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 1 },
          units: { t: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('照会と注文', 'Lookups and orders'), path: ['users', ['fn-a', 'fn-b', 'fn-c'], 'conn', 'db'] },
  ],
  requirements: [
    {
      id: 'surge',
      pillar: 'performance',
      text: L('発売日の急増でも、リクエストを断らずに処理する', 'Serve the release-day surge without turning requests away'),
      check: { event: 'release', flow: 'req', min: 0.95 },
      pass: L('アクセスが急増しても、DB への接続は上限を超えませんでした。', 'Traffic surged, but the database connections stayed within the limit.'),
      fail: L('急増したリクエストの多くが、DB に届きませんでした。', 'Many requests of the surge never reached the database.'),
    },
    {
      id: 'slow-pay',
      pillar: 'reliability',
      text: L('決済 API が遅くなっても、在庫の照会を続ける', 'Keep stock lookups working when the payment API slows down'),
      check: { event: 'slow-payment', flow: 'req', min: 0.95 },
      pass: L('決済を待つ注文があっても、ほかのリクエストは DB を使えました。', 'Orders were waiting for payment, yet other requests could still use the database.'),
      fail: L('決済の遅れが、決済と関係のない照会まで止めました。', 'The slow payment API stopped lookups that have nothing to do with payment.'),
    },
    {
      id: 'secret',
      pillar: 'security',
      text: L('関数の設定にもコードにも DB のパスワードを置かない', 'Keep the database password out of the function\'s settings and code'),
      check: { event: 'rotate', slot: 'auth' },
      pass: L('関数はパスワードを持たないので、交換しても関数の変更は要りませんでした。', 'The function holds no password, so changing it required no change to the function.'),
      fail: L('関数がパスワードを持っていたため、漏れる場所が増え、交換のたびに関数の更新が必要になりました。', 'The function held the password. That is one more place it can leak from, and every change of password means updating the function.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（発売日のためだけに DB を大きくしない）', 'Keep the cost index at 3 or below (no larger database just for release days)'),
      check: { metric: 'cost', max: 3 },
      pass: L('DB の大きさを変えずに、コスト指数を目安の範囲に収めました。', 'The database kept its size, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。発売日に合わせた大きさの DB は、ふだんほとんど使われません。', 'The cost index is over the target. A database sized for release days is mostly idle the rest of the time.'),
    },
  ],
  events: [
    {
      id: 'release',
      icon: 'surge',
      title: L('発売開始：アクセスが 10 倍に', 'Tickets go on sale: ten times the traffic'),
      desc: L('人気公演の発売と同時に、アクセスが通常の 10 倍に増えました。', 'The moment a popular show went on sale, traffic rose to ten times normal.'),
      load: { req: 10 },
      rules: [
        {
          slot: 'conn',
          when: { option: 'reuse' },
          verdict: 'bad',
          pass: 0.3,
          nodes: { db: 'overload' },
          badge: L('接続が上限に', 'At the limit'),
          why: L(
            '接続を使い回せるのは、同じ実行環境の中だけです。Lambda は同時に届いたリクエストの数だけ実行環境を増やすので、DB への接続も同じ数だけ増え、上限（max_connections）に達しました。',
            'A connection is only reused within one execution environment. Lambda adds an environment for every concurrent request, so database connections grew just as fast and hit the limit (max_connections).',
          ),
        },
        {
          slot: 'conn',
          when: { option: 'limit' },
          verdict: 'bad',
          pass: 0.3,
          stop: 'throttle',
          badge: L('上限に到達', 'At the cap'),
          why: L(
            '予約済み同時実行数は、関数がそれ以上スケールしないようにする設定です。DB は守れましたが、上限を超えたリクエストはスロットリングされ、利用者にエラーが返りました。',
            'Reserved concurrency stops the function from scaling past a set number. The database was protected, but requests over the limit were throttled and users saw errors.',
          ),
        },
        {
          slot: 'conn',
          when: { option: 'bigger' },
          verdict: 'warn',
          badge: L('接続が増加', 'More connections'),
          why: L(
            'メモリの多いインスタンスは接続を多く開けるので、今回の急増は処理できました。ただし接続は 1 本ごとにメモリを使い、実行環境と同じ数だけ増える仕組みは変わっていません。発売日以外も、その大きさの料金がかかります。',
            'An instance with more memory can hold more connections, so this surge was served. Each connection still uses memory, though, and their number still follows the number of environments. You also pay for that size on ordinary days.',
          ),
        },
        { slot: 'conn', when: LR_TEMP },
        {
          slot: 'conn',
          verdict: 'good',
          badge: L('接続を共有', 'Sharing'),
          why: L(
            'RDS Proxy は、トランザクションが終わった DB 接続を別のクライアントに使い回します（多重化）。プロキシへの接続が増えても、DB との接続は少ない本数で済みました。接続を開き直す CPU とメモリの負担も減ります。',
            'RDS Proxy hands a database connection to another client once a transaction ends (multiplexing). However many clients connect to the proxy, a smaller number of database connections is enough. It also saves the CPU and memory spent on opening connections.',
          ),
        },
        {
          slot: 'tx',
          at: 'conn',
          when: { all: [{ option: 'temp-table' }, LR_PROXY] },
          verdict: 'bad',
          pass: 0.35,
          units: { c: 'overload' },
          badge: L('接続を固定', 'Pinned'),
          why: LR_WHY_PINNED,
        },
      ],
    },
    {
      id: 'slow-payment',
      icon: 'crash',
      title: L('決済 API の応答が遅くなる', 'The payment API slows down'),
      desc: L('決済会社の障害で、いつもはすぐ返る応答に何十秒もかかるようになりました。在庫の照会は、いつもどおり届いています。', 'A fault at the payment company turns quick answers into waits of tens of seconds. Stock lookups keep arriving as usual.'),
      load: { req: 2 },
      rules: [
        {
          slot: 'conn',
          when: { option: 'reuse' },
          verdict: 'bad',
          pass: 0.4,
          nodes: { db: 'overload' },
          badge: L('接続が上限に', 'At the limit'),
          why: L(
            '決済を待つ間も実行環境はふさがっているため、Lambda は照会のために新しい実行環境を増やしました。実行環境ごとに接続を持つので、DB の接続数も増え続け、上限に達しました。',
            'An environment stays busy while it waits for payment, so Lambda added new ones for the lookups. Each environment holds its own connection, and the database reached its limit.',
          ),
        },
        {
          slot: 'conn',
          when: { option: 'limit' },
          verdict: 'bad',
          pass: 0.4,
          stop: 'throttle',
          badge: L('上限に到達', 'At the cap'),
          why: L(
            '決済を待つ呼び出しが、関数の同時実行数の枠を使い切りました。同じ関数で受けている在庫の照会も、スロットリングされました。',
            'Invocations waiting for payment used up the concurrency of the function. Stock lookups go through the same function, so they were throttled too.',
          ),
        },
        {
          slot: 'conn',
          when: { option: 'bigger' },
          verdict: 'warn',
          why: L(
            '決済待ちの実行環境が接続を持ったまま増えましたが、上限を引き上げていたので、今回は足りました。',
            'Environments waiting for payment kept piling up with their connections, but the raised limit was enough this time.',
          ),
        },
        { slot: 'conn', when: { not: { slot: 'tx', option: 'split' } } },
        {
          slot: 'conn',
          verdict: 'good',
          why: L(
            '決済を待つ実行環境が増えても、トランザクションが終わった DB 接続は RDS Proxy がプールに戻し、照会に使いました。',
            'More and more environments were waiting for payment, but RDS Proxy took back each database connection when its transaction ended and used it for lookups.',
          ),
        },
        {
          slot: 'tx',
          at: 'conn',
          when: { all: [{ option: 'one-tx' }, LR_PROXY] },
          verdict: 'bad',
          pass: 0.3,
          units: { c: 'overload' },
          badge: L('接続待ち', 'Waiting'),
          why: L(
            '1 つのトランザクションの SQL は、すべて同じ DB 接続を使います。コミットするまで接続はプールに戻らないので、決済を待つ注文が接続を占有し、照会は空きを待ったままタイムアウトしました。遅い処理はトランザクションの外に出します。',
            'All SQL in one transaction uses the same database connection, and it does not return to the pool until the commit. Orders waiting for payment held the connections, and lookups timed out waiting for a free one. Keep slow work outside the transaction.',
          ),
        },
        {
          slot: 'tx',
          at: 'conn',
          when: { all: [{ option: 'temp-table' }, LR_PROXY] },
          verdict: 'bad',
          pass: 0.3,
          units: { c: 'overload' },
          badge: L('接続を固定', 'Pinned'),
          why: LR_WHY_PINNED,
        },
        {
          slot: 'tx',
          when: { option: 'one-tx' },
          verdict: 'warn',
          why: L(
            '決済を待つ間もトランザクションが開いたままで、確保した在庫の行のロックを持ち続けることがあります。同じ公演の注文は、その間待たされます。',
            'The transaction stays open while it waits for payment and can keep its locks on the stock rows. Orders for the same show have to wait for them.',
          ),
        },
        {
          slot: 'tx',
          when: { option: 'temp-table' },
          verdict: 'warn',
          why: L(
            '直接つなぐ構成では、接続はもともと実行環境の専用なので、違いは表れません。あとから RDS Proxy を入れると、一時テーブルが接続を固定し、共有の効果が出なくなります。',
            'With direct connections every environment has its own connection anyway, so nothing shows. Add RDS Proxy later and the temporary table pins connections, which cancels the sharing.',
          ),
        },
        {
          slot: 'tx',
          when: LR_PROXY,
          verdict: 'good',
          why: L(
            '決済 API を呼ぶ前にコミットしたので、待っている間は DB 接続を使いませんでした。決済の結果を書けずに終わった注文は「仮」のまま残るので、あとから照合して確定か取り消しを行います。',
            'The commit came before the payment call, so no database connection was in use during the wait. An order that ends before its result is written stays pending, and is checked later and confirmed or cancelled.',
          ),
        },
      ],
    },
    {
      id: 'rotate',
      icon: 'leak',
      title: L('DB のパスワードを急いで交換する', 'The database password must be changed at once'),
      desc: L('委託先のパソコンが盗まれ、DB のパスワードを知られたおそれがあります。その日のうちにパスワードを交換しました。', 'A contractor\'s laptop was stolen and the database password may be known. It was changed the same day.'),
      rules: [
        {
          slot: 'auth',
          at: 'conn',
          when: { option: 'env' },
          verdict: 'bad',
          impact: { pass: 0.3, badge: L('認証エラー', 'Login errors') },
          why: L(
            '環境変数には古いパスワードが残り、関数の設定を更新するまで新しい接続は認証に失敗しました。暗号化していても、関数の設定とキーの権限を持つ人は値を読めます。AWS は、DB の認証情報には環境変数ではなく Secrets Manager を使うことを推奨しています。',
            'The environment variable still held the old password, so new connections failed until the function was updated. Even when encrypted, the value can be read by anyone with access to the function settings and the key. AWS recommends Secrets Manager over environment variables for database credentials.',
          ),
        },
        {
          slot: 'auth',
          at: 'conn',
          when: { option: 'file' },
          verdict: 'bad',
          impact: { pass: 0.3, badge: L('認証エラー', 'Login errors') },
          why: L(
            '設定ファイルを直して関数をデプロイし直すまで、新しい接続は認証に失敗しました。非公開のリポジトリでも、コードを読める人は全員パスワードを読めます。長期の認証情報をソースコードや設定ファイルに置くのは、避けるべき典型例です。',
            'New connections failed until the file was fixed and the function redeployed. Even in a private repository, everyone who can read the code can read the password. Long-term credentials in source code or configuration files are a classic anti-pattern.',
          ),
        },
        {
          slot: 'auth',
          when: LR_IAM_SECRET,
          verdict: 'good',
          why: L(
            '関数は IAM ロールで作った一時的なトークンでプロキシにつなぎ、パスワードは持っていません。DB と Secrets Manager のシークレットを更新するだけで済み、関数は変えずに使えました。',
            'The function connects to the proxy with a short-lived token from its IAM role and never holds the password. Updating the database and the Secrets Manager secret was enough; the function stayed as it was.',
          ),
        },
        {
          slot: 'auth',
          verdict: 'good',
          why: L(
            'RDS for PostgreSQL に直接つなぐ場合も、IAM データベース認証を使えます。関数は一時的なトークンでつなぐため、交換するパスワードを持っていません。',
            'IAM database authentication also works when connecting directly to RDS for PostgreSQL. The function connects with a short-lived token, so it has no password to change.',
          ),
        },
      ],
    },
  ],
  solution: { conn: 'proxy', auth: 'iam', tx: 'split' },
  traps: [
    { pick: { conn: 'reuse' }, fails: 'surge' },
    { pick: { conn: 'limit' }, fails: 'surge' },
    { pick: { conn: 'bigger' }, fails: 'cost' },
    { pick: { auth: 'env' }, fails: 'secret' },
    { pick: { auth: 'file' }, fails: 'secret' },
    { pick: { tx: 'one-tx' }, fails: 'slow-pay' },
    { pick: { tx: 'temp-table' }, fails: 'surge' },
  ],
  learnMore: [
    {
      title: L('Amazon RDS Proxy', 'Amazon RDS Proxy'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/rds-proxy.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html'),
    },
    {
      title: L('RDS Proxy の固定の回避', 'Avoiding pinning an RDS Proxy'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/rds-proxy-pinning.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-pinning.html'),
    },
    {
      title: L('Amazon RDS で AWS Lambda を使用する', 'Using AWS Lambda with Amazon RDS'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/services-rds.html', 'https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html'),
    },
    {
      title: L('MariaDB、MySQL、および PostgreSQL の IAM データベース認証', 'IAM database authentication for MariaDB, MySQL, and PostgreSQL'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonRDS/latest/UserGuide/UsingWithRDS.IAMDBAuth.html', 'https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.IAMDBAuth.html'),
    },
  ],
};
