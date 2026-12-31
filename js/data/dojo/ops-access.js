/** Administrator access and credentials for private servers. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const OA_KEYS = { slot: 'role', option: ['keys-file', 'keys-rotated'] };
const OA_SSH = { option: ['ssh-open', 'bastion'] };

export const scenario = {
  id: 'ops-access',
  genre: 'security',
  level: 'associate',
  exams: ['soa-c03', 'scs-c03', 'saa-c03'],
  title: L('鍵もパスワードも置かないサーバー運用', 'Running servers without stored keys or passwords'),
  brief: L(
    'プライベートサブネットの EC2 サーバーで社内システムを動かしています。管理者はサーバーに入って調査し、アプリはデータベースと Amazon S3 を使います。管理用のポートを開けず、認証情報をファイルに残さず、誰が何をしたかを後から確認できる構成を選んでください。',
    'An internal system runs on EC2 servers in private subnets. Administrators log in to investigate, and the application uses a database and Amazon S3. Choose a design that opens no management port, leaves no credentials in files, and shows afterwards who did what.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected フレームワーク（英語）', 'AWS Well-Architected Framework'),
    title: L('SEC06-BP03 Reduce manual management and interactive access', 'SEC06-BP03 Reduce manual management and interactive access'),
    url: L('https://docs.aws.amazon.com/wellarchitected/latest/framework/sec06-bp03.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/sec06-bp03.html'),
    note: L(
      'SSH のポートを閉じて Session Manager を使い、操作のログを残すという推奨をもとにしています。認証情報の部分は同じフレームワークの SEC02-BP03 で補い、出来事は当サイトで作りました。',
      'Based on its advice to close the SSH port, use Session Manager and log the activity. The part on credentials draws on SEC02-BP03 of the same framework, and the events are ours.',
    ),
  },
  layers: 3,
  zones: [],
  nodes: [
    { id: 'admins', layer: 0, lane: 0, glyph: 'users', label: L('管理者', 'Administrators'), short: L('管理者', 'Admins') },
    { id: 'scanner', layer: 0, lane: 1, glyph: 'attacker', label: L('開いているポートを探す攻撃者', 'Attacker scanning for open ports'), short: L('ポート探索', 'Port scan') },
    { id: 'thief', layer: 0, lane: 2, glyph: 'attacker', label: L('漏えいした情報を使う攻撃者', 'Attacker with leaked files'), short: L('漏えい情報\nの悪用', 'Leaked\nfiles') },
    { id: 'path', layer: 1, lane: 0, slot: 'access', unit: 'a' },
    { id: 'vault', layer: 1, lane: 1, slot: 'secret', unit: 's' },
    { id: 'grant', layer: 1, lane: 2, slot: 'role', unit: 'r' },
    { id: 'server', layer: 2, lane: 0, glyph: 'compute', label: L('EC2 サーバー', 'EC2 servers'), short: L('サーバー\n（EC2）', 'Servers\n(EC2)') },
    { id: 'db', layer: 2, lane: 1, glyph: 'database', label: L('データベース', 'Database') },
    { id: 'files', layer: 2, lane: 2, glyph: 'storage', label: L('Amazon S3 のデータ', 'Data in Amazon S3'), short: L('S3 の\nデータ', 'Data\nin S3') },
  ],
  links: [
    { from: 'server', to: 'db', style: 'aux' },
    { from: 'vault', to: 'server', style: 'aux' },
    { from: 'grant', to: 'vault', style: 'aux', when: { slot: 'secret', option: ['parameter', 'secrets-manager'] } },
  ],
  slots: [
    {
      id: 'access',
      label: L('管理者の接続方法', 'Administrator access'),
      ask: L('管理者は、サーバーにどう接続しますか？', 'How do administrators connect to the servers?'),
      options: [
        {
          id: 'ssh-open',
          name: L('インターネットから SSH で接続', 'SSH from the internet'),
          short: L('SSH\n（直接）', 'SSH\n(direct)'),
          desc: L('サーバーをパブリックサブネットに移し、SSH のポートを許可します。管理者は共有の秘密鍵で接続します。', 'The servers move to a public subnet and the SSH port is allowed. Administrators connect with a shared private key.'),
          glyph: 'internet',
          attrs: { internetReachable: true, cost: 0, ops: 2 },
          units: { a: 'active' },
        },
        {
          id: 'bastion',
          name: L('踏み台サーバーから SSH で接続', 'SSH through a bastion host'),
          short: L('踏み台\nサーバー', 'Bastion\nhost'),
          desc: L('パブリックサブネットに踏み台サーバーを 1 台置き、そこからサーバーに入ります。管理者は共有の秘密鍵で接続します。', 'One bastion host in a public subnet is the way in to the servers. Administrators connect with a shared private key.'),
          glyph: 'compute',
          attrs: { internetReachable: true, cost: 1, ops: 3 },
          units: { a: 'active' },
        },
        {
          id: 'session',
          name: L('Session Manager（ログの保存先なし）', 'Session Manager (no log destination)'),
          short: L('Session\nManager', 'Session\nManager'),
          desc: L('AWS Systems Manager の機能で接続し、使える人を IAM で決めます。セッションログの保存先は設定しません。', 'Administrators connect through this AWS Systems Manager tool, and IAM decides who may use it. No destination is set for session logs.'),
          glyph: 'gateway',
          attrs: { managed: true, cost: 0, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'session-logged',
          name: L('Session Manager（ログを S3 に保存）', 'Session Manager (logs kept in S3)'),
          short: L('Session Mgr\n＋ログ', 'Session Mgr\n+ logs'),
          desc: L('AWS Systems Manager の機能で接続し、使える人を IAM で決めます。セッションログを S3 バケットに保存します。', 'Administrators connect through this AWS Systems Manager tool, and IAM decides who may use it. Session logs are stored in an S3 bucket.'),
          glyph: 'gateway',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'secret',
      label: L('DB のパスワード', 'Database password'),
      ask: L('アプリが使うデータベースのパスワードを、どこに置きますか？', 'Where does the application\'s database password live?'),
      options: [
        {
          id: 'config-file',
          name: L('サーバーの設定ファイル', 'Configuration file on the server'),
          short: L('設定\nファイル', 'Config\nfile'),
          desc: L('接続先と一緒に設定ファイルへ書き、アプリが起動時に読み込みます。', 'It is written in the configuration file next to the endpoint, and the application reads it at startup.'),
          glyph: 'config',
          attrs: { secretRotation: false, cost: 0, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'parameter',
          name: L('Parameter Store の SecureString', 'SecureString in Parameter Store'),
          short: L('Parameter\nStore', 'Parameter\nStore'),
          desc: L('AWS KMS で暗号化して保存し、アプリが実行時に取得します。変更が必要なときは手作業で更新します。', 'It is stored encrypted with AWS KMS and the application fetches it at run time. Changes are made by hand when needed.'),
          glyph: 'key',
          attrs: { managed: true, secretRotation: false, cost: 0, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'secrets-manager',
          name: L('AWS Secrets Manager', 'AWS Secrets Manager'),
          short: L('Secrets\nManager', 'Secrets\nManager'),
          desc: L('暗号化して保存し、アプリが実行時に取得します。週 1 回のローテーションを設定します。', 'It is stored encrypted and the application fetches it at run time. Rotation is set to run once a week.'),
          glyph: 'key',
          attrs: { managed: true, secretRotation: true, cost: 1, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'role',
      label: L('サーバーの AWS 権限', 'AWS permissions'),
      ask: L('サーバーのアプリに、AWS を操作する権限をどう渡しますか？', 'How does the application on the servers get its AWS permissions?'),
      options: [
        {
          id: 'keys-file',
          name: L('アクセスキーを設定ファイルに書く', 'Access key in the configuration file'),
          short: L('アクセス\nキー', 'Access\nkey'),
          desc: L('アプリ用の IAM ユーザーを作り、そのアクセスキーをサーバーの設定ファイルに書きます。', 'You create an IAM user for the application and write its access key in the configuration file on the servers.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'keys-rotated',
          name: L('アクセスキーを定期的に交換する', 'Access key, replaced regularly'),
          short: L('キーを\n定期交換', 'Key, often\nreplaced'),
          desc: L('アプリ用の IAM ユーザーのアクセスキーを設定ファイルに書き、90 日ごとに新しいキーへ交換します。', 'The access key of the application\'s IAM user is written in the configuration file and replaced with a new one every 90 days.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 2 },
          units: { r: 'active' },
        },
        {
          id: 'instance-role',
          name: L('IAM ロールをインスタンスに付ける', 'IAM role on the instance'),
          short: L('IAM\nロール', 'IAM\nrole'),
          desc: L('必要な権限を持つ IAM ロールを、インスタンスプロファイルで EC2 に関連付けます。', 'An IAM role with the permissions needed is attached to EC2 through an instance profile.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'admin', kind: 'request', label: L('管理者の操作', 'Administrator work'), path: ['admins', 'access', 'server'], base: 0.5 },
    { id: 'scan', kind: 'hostile', label: L('管理用ポートへの接続', 'Connections to the management port'), path: ['scanner', 'access'], base: 0 },
    { id: 'db-login', kind: 'hostile', label: L('漏れた情報での DB 接続', 'Database logins with leaked data'), path: ['thief', 'secret', 'db'], base: 0 },
    { id: 'aws-call', kind: 'hostile', label: L('漏れた情報での AWS 操作', 'AWS calls with leaked data'), path: ['thief', 'role', 'files'], base: 0 },
  ],
  requirements: [
    {
      id: 'ports',
      pillar: 'security',
      text: L('インターネットから届く管理用のポートを 1 つも開けない', 'Open no management port that the internet can reach'),
      check: { event: 'scan', flow: 'scan', min: 0.99 },
      pass: L('インターネットから接続できる管理用のポートはありませんでした。', 'There was no management port to connect to from the internet.'),
      fail: L('インターネットから、管理用のポートに接続できました。', 'A management port could be reached from the internet.'),
    },
    {
      id: 'db-password',
      pillar: 'security',
      text: L('設定ファイルや古いメモが漏えいしても、データベースに入られない', 'A leaked configuration file or old note does not open the database'),
      check: { event: 'leak', flow: 'db-login', min: 0.99 },
      pass: L('漏えいした情報では、データベースに接続できませんでした。', 'The leaked data did not open the database.'),
      fail: L('漏えいした情報をもとに、データベースに接続されました。', 'The leaked data led to a login to the database.'),
    },
    {
      id: 'aws-keys',
      pillar: 'security',
      text: L('ファイルが漏えいしても、AWS を操作されない', 'A leaked file does not allow AWS calls'),
      check: { event: 'leak', flow: 'aws-call', min: 0.99 },
      pass: L('漏えいしたファイルに、AWS の認証情報はありませんでした。', 'The leaked files held no AWS credentials.'),
      fail: L('漏えいしたアクセスキーで、S3 のデータを読み取られました。', 'The leaked access key was used to read the data in S3.'),
    },
    {
      id: 'audit',
      pillar: 'operations',
      text: L('誰が、どのサーバーで、どんなコマンドを実行したかを確認できる', 'Show who ran which commands on which server'),
      check: { event: 'audit', slot: 'access' },
      pass: L('接続した人と実行したコマンドを、記録から示せました。', 'The records showed who connected and which commands they ran.'),
      fail: L('誰がどんなコマンドを実行したかを、記録から示せませんでした。', 'The records could not show who ran which commands.'),
    },
  ],
  events: [
    {
      id: 'scan',
      icon: 'attack',
      title: L('開いているポートを探される', 'Someone scans for open ports'),
      desc: L('攻撃者が、インターネットから接続できる SSH のポートを自動で探しています。', 'An attacker is automatically looking for SSH ports that can be reached from the internet.'),
      load: { scan: 2 },
      rules: [
        {
          slot: 'access',
          when: { option: 'ssh-open' },
          verdict: 'bad',
          units: { a: 'exposed' },
          why: L(
            'SSH のポートをインターネットに開けているため、誰でも接続を試せます。鍵が漏れたり、SSH の弱点を突かれたりすれば、サーバーにそのまま入られます。',
            'The SSH port is open to the internet, so anyone can try to connect. A leaked key or a weakness in SSH would lead straight into the servers.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'bastion' },
          verdict: 'bad',
          units: { a: 'exposed' },
          why: L(
            '踏み台を使うと、サーバー自体はインターネットから隠せます。しかし踏み台には SSH のポートが開いたままで、パッチの適用や鍵の管理も続ける必要があります。',
            'A bastion hides the servers themselves from the internet. The bastion still has its SSH port open, though, and it needs patching and key management like any other server.',
          ),
        },
        {
          slot: 'access',
          verdict: 'good',
          pass: { scan: 0 },
          why: L(
            'Session Manager では、サーバー側の SSM Agent が HTTPS で AWS に接続するため、受信ポートを開ける必要がありません。踏み台も SSH 鍵も不要で、使える人は IAM ポリシーで決めます。',
            'With Session Manager, the SSM Agent on the server connects out to AWS over HTTPS, so no inbound port has to be open. There is no bastion and no SSH key, and IAM policies decide who may connect.',
          ),
        },
      ],
    },
    {
      id: 'leak',
      icon: 'leak',
      title: L('設定ファイルとメモが漏えい', 'Configuration files and a note leak'),
      desc: L('サーバーの最新の設定ファイル一式と、先月の作業で書き留めたデータベースのパスワードのメモが流出しました。攻撃者は、社内ネットワークに入り込んでこれを試しています。', 'The current configuration files of the servers leaked, together with a note of the database password written down during work last month. The attacker has got into the internal network and is trying them.'),
      load: { 'db-login': 0.5, 'aws-call': 0.5 },
      rules: [
        {
          slot: 'secret',
          when: { option: 'config-file' },
          verdict: 'bad',
          nodes: { db: 'exposed' },
          why: L(
            'パスワードが設定ファイルに平文で書かれていたため、ファイルを手に入れた攻撃者がそのまま使えました。パスワードはファイルから外し、実行時に保管先から取得します。',
            'The password was in the configuration file in plain text, so whoever got the file could use it. Take it out of the file and fetch it from a secret store at run time.',
          ),
        },
        {
          slot: 'secret',
          when: OA_KEYS,
          blame: 'role',
          verdict: 'bad',
          nodes: { db: 'exposed' },
          why: L(
            'パスワードは設定ファイルにありませんでしたが、パスワードを取得できるアクセスキーが書かれていました。攻撃者はアプリと同じ権限で保管先を読み、今のパスワードを手に入れました。',
            'The password was not in the configuration file, but an access key that can fetch it was. With the same permissions as the application, the attacker read the current password from the store.',
          ),
        },
        {
          slot: 'secret',
          when: { option: 'parameter' },
          verdict: 'bad',
          nodes: { db: 'exposed' },
          why: L(
            '設定ファイルからは漏れませんでしたが、先月のメモのパスワードがまだ有効でした。Parameter Store には、認証情報を自動でローテーションする機能がありません。データベースの認証情報には Secrets Manager が推奨されています。',
            'Nothing leaked from the configuration file, but the password in last month\'s note was still valid. Parameter Store has no automatic credential rotation, and AWS recommends Secrets Manager for database credentials.',
          ),
        },
        {
          slot: 'secret',
          verdict: 'good',
          pass: { 'db-login': 0 },
          why: L(
            'Secrets Manager のローテーションは、保管している値とデータベースのパスワードを一緒に更新します。先月のメモのパスワードはもう使えません。アプリは実行時に今の値を取得するので、ファイルにも残りません。',
            'Rotation in Secrets Manager updates the stored value and the password in the database together, so the password in last month\'s note no longer works. The application fetches the current value at run time, so no file holds it either.',
          ),
        },
        {
          slot: 'role',
          when: { option: 'keys-file' },
          verdict: 'bad',
          nodes: { files: 'exposed' },
          why: L(
            'IAM ユーザーのアクセスキーは、無効にするまで使える長期的な認証情報です。手に入れた人は、サーバーの外からでも同じ権限で AWS を操作できます。',
            'The access key of an IAM user is a long-term credential that works until it is revoked. Whoever holds it can call AWS with the same permissions, even from outside the server.',
          ),
        },
        {
          slot: 'role',
          when: { option: 'keys-rotated' },
          verdict: 'bad',
          nodes: { files: 'exposed' },
          why: L(
            '定期的に交換しても、今のキーが設定ファイルにある以上、漏れたキーは次の交換まで使えます。EC2 では、キーを配らずに IAM ロールの一時的な認証情報を使えます。',
            'Even with regular replacement the current key is in the configuration file, so a leaked key works until the next change. On EC2 you can use the temporary credentials of an IAM role instead of handing out keys.',
          ),
        },
        {
          slot: 'role',
          verdict: 'good',
          pass: { 'aws-call': 0 },
          why: L(
            'IAM ロールを使うと、インスタンスに一時的な認証情報が渡され、期限が切れる前に自動で更新されます。アクセスキーを設定ファイルに書く必要がないので、ファイルが漏れても AWS は操作できません。',
            'With an IAM role the instance receives temporary credentials that are renewed automatically before they expire. No access key has to be written in the configuration file, so the leaked file does not allow any AWS call.',
          ),
        },
      ],
    },
    {
      id: 'audit',
      icon: 'update',
      title: L('監査で操作の記録を求められる', 'An audit asks for activity records'),
      desc: L('先週の設定変更について、誰が、どのサーバーで、どんなコマンドを実行したのかを示すよう求められました。', 'The auditors want to see who ran which commands on which server for last week\'s configuration change.'),
      rules: [
        {
          slot: 'access',
          when: OA_SSH,
          verdict: 'bad',
          why: L(
            '全員が同じ秘密鍵で接続しているため、記録が残っていても、誰の操作かを区別できません。コマンドを記録する仕組みも自分で作る必要があります。',
            'Everyone connects with the same private key, so even where records exist they cannot tell people apart. Recording the commands is also something you would have to build yourself.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'session' },
          verdict: 'bad',
          why: L(
            'CloudTrail に残るのは、誰がいつセッションを開始したかという API の記録です。実行したコマンドを残すには、セッションログの保存先（S3 または CloudWatch Logs）を設定しておく必要があります。',
            'CloudTrail holds the API record: who started a session, and when. To keep the commands that were run, a destination for session logs (S3 or CloudWatch Logs) has to be configured beforehand.',
          ),
        },
        {
          slot: 'access',
          verdict: 'good',
          why: L(
            'IAM で認証した利用者ごとのセッション開始が CloudTrail に、コマンドとその出力が S3 のセッションログに残っていました。Session Manager を通した SSH やポート転送では、内容はログに残らない点に注意します。',
            'CloudTrail showed which IAM-authenticated person started each session, and the session logs in S3 held the commands and their output. Note that the content is not logged when SSH or port forwarding runs through Session Manager.',
          ),
        },
      ],
    },
  ],
  solution: { access: 'session-logged', secret: 'secrets-manager', role: 'instance-role' },
  traps: [
    { pick: { access: 'ssh-open' }, fails: 'ports' },
    { pick: { access: 'bastion' }, fails: 'ports' },
    { pick: { access: 'session' }, fails: 'audit' },
    { pick: { secret: 'config-file' }, fails: 'db-password' },
    { pick: { secret: 'parameter' }, fails: 'db-password' },
    { pick: { role: 'keys-file' }, fails: 'aws-keys' },
    { pick: { role: 'keys-rotated' }, fails: 'aws-keys' },
  ],
  learnMore: [
    {
      title: L('AWS Systems Manager Session Manager', 'AWS Systems Manager Session Manager'),
      url: L('https://docs.aws.amazon.com/ja_jp/systems-manager/latest/userguide/session-manager.html', 'https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html'),
    },
    {
      title: L('Amazon S3 を使用してセッションデータをログ記録する', 'Logging session data using Amazon S3'),
      url: L('https://docs.aws.amazon.com/ja_jp/systems-manager/latest/userguide/session-manager-logging-s3.html', 'https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-logging-s3.html'),
    },
    {
      title: L('データベースのシークレットの自動ローテーションを設定する', 'Set up automatic rotation for database secrets'),
      url: L('https://docs.aws.amazon.com/ja_jp/secretsmanager/latest/userguide/rotate-secrets_turn-on-for-db.html', 'https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_turn-on-for-db.html'),
    },
    {
      title: L('EC2 のアプリケーションに IAM ロールでアクセス許可を付与する', 'Use an IAM role to grant permissions to applications on EC2 instances'),
      url: L('https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html'),
    },
  ],
};
