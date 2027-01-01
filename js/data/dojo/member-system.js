/** Replacing a legacy member system function by function. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const MS_APP_URLS = { slot: 'entry', option: 'app-urls' };

/** Which side answers the requests. The login slot only works from the last event on. */
const MS_ON_OLD = { 'old-app': 'ok', 'new-svc': 'idle' };
const MS_ON_BOTH = { 'old-app': 'ok', 'new-svc': 'ok' };
const MS_ON_NEW = { 'old-app': 'idle', 'new-svc': 'ok' };
const MS_LOGIN_WAITS = { slot: 'login', units: { l: 'idle' } };

export const scenario = {
  id: 'member-system',
  genre: 'migrate',
  level: 'professional',
  exams: ['sap-c03', 'saa-c03', 'dva-c03'],
  title: L('会員システムを止めずに作り替える', 'Rebuilding a member system while it runs'),
  brief: L(
    'オンプレミスの古い会員システムを、AWS の新しいサービスに作り替えます。まず会員情報の照会、次にほかの機能、最後にログインを移し、旧システムを停止します。途中の変更は旧システムで受け付け、スマートフォンアプリは、すぐに更新しない利用者もいます。パスワードは独自形式のハッシュで保存されていて、元の値は分かりません。会員に迷惑をかけない進め方を選んでください。',
    'You are replacing an old on-premises member system with new services on AWS. Member lookup moves first, then the other functions, and login last, after which the old system is shut down. Until then changes are made in the old system. Some users do not update the mobile app right away. Passwords are stored as hashes in a home-grown format, and the original values are unknown. Choose a way that does not trouble the members.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS 規範ガイダンス', 'AWS Prescriptive Guidance'),
    title: L('ストラングラーフィグパターン', 'Strangler fig pattern'),
    url: L(
      'https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/strangler-fig.html',
      'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/strangler-fig.html',
    ),
    note: L(
      '旧システムの前にプロキシを置き、機能を 1 つずつ新しいサービスへ移す考え方をもとにしました。データの同期とログイン情報の移行は、AWS DMS と Amazon Cognito のドキュメントに基づきます。会社の設定と出来事は当サイトの創作です。',
      'Based on the idea of placing a proxy in front of the old system and moving functions to new services one by one. Data synchronization and login migration follow the AWS DMS and Amazon Cognito documentation. The company and the events are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'onprem', kind: 'plain', label: L('オンプレミス（旧システム）', 'On premises (old system)'), short: L('旧システム', 'Old system'), layers: [2, 3], lanes: [0, 0] },
    { id: 'aws', kind: 'plain', label: L('AWS（新しいサービス）', 'AWS (new services)'), short: L('AWS', 'AWS'), layers: [2, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'entry-node', layer: 1, lane: 1, slot: 'entry', unit: 'e' },
    { id: 'old-app', layer: 2, lane: 0, glyph: 'onprem', label: L('旧会員システム', 'Old member system'), short: L('旧会員\nシステム', 'Old\nsystem'), zone: 'onprem' },
    { id: 'login-node', layer: 2, lane: 1, slot: 'login', unit: 'l' },
    { id: 'new-svc', layer: 2, lane: 2, glyph: 'function', label: L('新しいサービス', 'New services'), short: L('新しい\nサービス', 'New\nservices'), zone: 'aws' },
    { id: 'old-db', layer: 3, lane: 0, glyph: 'database', label: L('旧 DB', 'Old DB'), zone: 'onprem' },
    { id: 'sync-node', layer: 3, lane: 1, slot: 'sync', unit: 's' },
    { id: 'new-db', layer: 3, lane: 2, glyph: 'database', label: L('新しい DB', 'New DB'), short: L('新しい DB', 'New DB'), zone: 'aws' },
  ],
  links: [
    { from: 'old-app', to: 'old-db', style: 'aux' },
    { from: 'new-svc', to: 'new-db', style: 'aux' },
    { from: 'login-node', to: 'old-app', style: 'aux', when: { slot: 'login', option: ['legacy', 'jit'] } },
  ],
  slots: [
    {
      id: 'entry',
      label: L('新旧の振り分け', 'Routing old and new'),
      ask: L('利用者のリクエストを、旧システムと新しいサービスへどう振り分けますか？', 'How do user requests reach the old system or the new services?'),
      options: [
        {
          id: 'big-bang',
          name: L('全機能がそろってから DNS で一斉に切り替え', 'One DNS switch when every function is ready'),
          short: L('DNS で\n一斉切替', 'One DNS\nswitch'),
          desc: L('全機能を新しいサービスで作り終えてから、週末の夜にドメインの向き先を変えます。切り替え作業は 1 回です。', 'All functions are rebuilt first. Then, one weekend night, the domain is pointed at the new services. There is a single switch.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { e: 'active' },
        },
        {
          id: 'weighted',
          name: L('Route 53 の加重ルーティング', 'Route 53 weighted routing'),
          short: L('加重\nルーティング', 'Weighted\nrouting'),
          desc: L('同じドメイン名に新旧 2 つのレコードを作り、重みを変えて新しいサービスへの割合を増やしていきます。', 'Two records, old and new, share one domain name. Their weights are changed to raise the share of the new services.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { e: 'active' },
        },
        {
          id: 'api-gateway',
          name: L('Amazon API Gateway を前に置く', 'Amazon API Gateway in front'),
          short: L('API\nGateway', 'API\nGateway'),
          desc: L('利用者の接続先を API Gateway にまとめ、URL のパスごとに旧システムか新しいサービスへ送ります。', 'Users connect to API Gateway, which sends each URL path to the old system or to a new service.'),
          glyph: 'gateway',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { e: 'active' },
        },
        {
          id: 'app-urls',
          name: L('アプリが機能ごとに接続先を選ぶ', 'The app picks the address for each function'),
          short: L('アプリが\n選ぶ', 'App\npicks'),
          desc: L('アプリに新旧の URL を組み込み、機能を移すたびに、接続先を変えたアプリを配布します。', 'Both URLs are built into the app. Each time a function moves, a version with the changed address is released.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 2 },
          units: { e: 'active' },
        },
      ],
    },
    {
      id: 'sync',
      label: L('新しい DB への反映', 'Updating the new DB'),
      ask: L('旧システムで変わった会員情報を、新しい DB へどう届けますか？', 'How do changes made in the old system reach the new database?'),
      options: [
        {
          id: 'dual-write',
          name: L('旧システムが両方の DB に書く', 'The old system writes to both databases'),
          short: L('両方の\nDB に書く', 'Write to\nboth'),
          desc: L('旧システムのプログラムを直し、旧 DB に書いた後、続けて新しい DB にも書き込みます。', 'The old program is changed so that, after writing to the old database, it also writes to the new one.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 2 },
          units: { s: 'active' },
        },
        {
          id: 'cdc',
          name: L('AWS DMS で変更を取り込み続ける（CDC）', 'AWS DMS ongoing replication (CDC)'),
          short: L('DMS の\nCDC', 'DMS\nCDC'),
          desc: L('旧 DB のトランザクションログから変更を読み取り、新しい DB に反映し続けます。', 'Changes are read from the transaction log of the old database and applied to the new one continuously.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 2, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'nightly',
          name: L('毎晩、全件をコピーする', 'Copy everything every night'),
          short: L('毎晩\nコピー', 'Nightly\ncopy'),
          desc: L('夜間のバッチ処理で旧 DB の会員情報を書き出し、新しい DB に取り込み直します。', 'A nightly batch exports the member data from the old database and loads it into the new one again.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 1 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'login',
      label: L('ログインの移し方', 'Moving the login'),
      ask: L('会員の ID とパスワードを、どう扱いますか？', 'What happens to the members\' IDs and passwords?'),
      options: [
        {
          id: 'jit',
          name: L('Amazon Cognito のユーザー移行 Lambda トリガー', 'Amazon Cognito with a migrate user Lambda trigger'),
          short: L('移行\nトリガー', 'Migrate\ntrigger'),
          desc: L('新しいユーザープールにいない会員がログインすると、Lambda 関数が旧システムに問い合わせます。', 'When a member who is not in the new user pool logs in, a Lambda function asks the old system.'),
          glyph: 'function',
          attrs: { managed: true, serverless: true, cost: 1, ops: 1 },
          units: { l: 'active' },
        },
        {
          id: 'csv',
          name: L('Amazon Cognito へ CSV で一括インポート', 'Bulk import into Amazon Cognito from CSV'),
          short: L('CSV で\n一括', 'CSV\nimport'),
          desc: L('旧 DB から全会員の属性を CSV に書き出し、新しいユーザープールへ一度に登録します。', 'The attributes of all members are exported to a CSV file and registered in the new user pool at once.'),
          glyph: 'key',
          attrs: { managed: true, cost: 0, ops: 1 },
          units: { l: 'active' },
        },
        {
          id: 'legacy',
          name: L('旧システムの認証を使い続ける', 'Keep using the old system\'s login'),
          short: L('旧認証を\n継続', 'Keep old\nlogin'),
          desc: L('新しいサービスも旧システムの認証処理を呼び出します。会員の情報は移しません。', 'The new services call the login function of the old system too. No member credentials are moved.'),
          glyph: 'onprem',
          attrs: { cost: 2, ops: 2 },
          units: { l: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'member', kind: 'request', label: L('会員情報の照会', 'Member lookup'), path: ['users', 'entry', ['old-app', 'new-svc']] },
    { id: 'other', kind: 'request', label: L('ほかの機能', 'Other functions'), path: ['users', 'entry', ['old-app', 'new-svc']] },
    { id: 'signin', kind: 'request', label: L('ログイン', 'Logins'), path: ['users', 'entry', 'login'], base: 0 },
    { id: 'change', kind: 'request', label: L('旧システムでの変更', 'Changes in the old system'), path: ['old-db', 'sync', 'new-db'], base: 0 },
  ],
  baseline: {
    rules: [
      { slot: 'entry', nodes: MS_ON_OLD },
      MS_LOGIN_WAITS,
    ],
  },
  requirements: [
    {
      id: 'fresh',
      pillar: 'reliability',
      text: L('旧システムで変えた会員情報を、漏れなく、翌朝を待たずに新しい DB へ反映する', 'Bring every change made in the old system to the new database without waiting for the next morning'),
      check: { event: 'changes', slot: 'sync' },
      pass: L('旧システムでの変更が、漏れなく新しい DB に届き続けました。', 'The changes made in the old system kept reaching the new database, with none missing.'),
      fail: L('新しい DB の会員情報が、旧システムと食い違いました。', 'The member data in the new database did not match the old system.'),
    },
    {
      id: 'rollback',
      pillar: 'operations',
      text: L('不具合が出たら、その機能だけをすぐに旧システムへ戻せる', 'When a function has a bug, send just that function back to the old system right away'),
      check: { event: 'bug', slot: 'entry' },
      pass: L('会員情報の照会だけを、すぐに旧システムへ戻せました。', 'Member lookup alone went back to the old system right away.'),
      fail: L('不具合のある機能だけを、すぐに旧システムへ戻すことができませんでした。', 'There was no way to send just the faulty function back right away.'),
    },
    {
      id: 'password',
      pillar: 'operations',
      text: L('ふだん使っている会員が、いまのパスワードのままログインできる', 'Active members can log in with the password they have now'),
      check: { when: { slot: 'login', option: ['jit', 'legacy'] }, event: 'retire', blame: 'login' },
      pass: L('会員は、いまのパスワードのままログインできました。', 'Members logged in with the password they already had.'),
      fail: L('会員全員に、パスワードの再設定を求めることになりました。', 'Every member had to reset the password.'),
    },
    {
      id: 'retire',
      pillar: 'operations',
      text: L('すべて移した後に旧システムを停止しても、利用者に影響しない', 'Shutting down the old system at the end does not affect users'),
      check: { event: 'retire', flow: 'signin', min: 0.99 },
      pass: L('旧システムを停止した後も、会員はログインできています。', 'Members can still log in after the old system was shut down.'),
      fail: L('旧システムを停止すると、ログインできない利用者が出ました。', 'Some users could no longer log in once the old system was shut down.'),
    },
  ],
  events: [
    {
      id: 'changes',
      icon: 'transfer',
      title: L('準備中も、旧システムで住所変更が続く', 'Addresses keep changing in the old system'),
      desc: L('新しい DB に会員情報を用意しました。公開の準備をしている間も旧システムで変更が続き、途中で新しい DB に少しの間つながらなくなりました。', 'The member data is in the new database. While you prepare the launch, changes continue in the old system, and for a short time the new database cannot be reached.'),
      load: { change: 1 },
      rules: [
        { slot: 'entry', nodes: MS_ON_OLD },
        MS_LOGIN_WAITS,
        {
          slot: 'sync',
          when: { option: 'dual-write' },
          verdict: 'bad',
          impact: { pass: { change: 0.6 }, badge: L('片方だけ成功', 'One side only') },
          why: L(
            '旧 DB への書き込みは成功し、新しい DB への書き込みだけが失敗しました。2 つの DB への書き込みは 1 つのトランザクションにならないため、片方だけ失敗すると食い違いが残ります。これが二重書き込みの問題です。',
            'The write to the old database succeeded and only the write to the new one failed. The two writes are not one transaction, so when one of them fails the databases stay different. This is the dual write problem.',
          ),
        },
        {
          slot: 'sync',
          when: { option: 'nightly' },
          verdict: 'bad',
          impact: { pass: { change: 0 }, stop: 'stale', badge: L('夜まで未反映', 'Not until night') },
          settled: { clock: L('翌朝', 'Next morning') },
          why: L(
            '日中の変更は、夜のバッチまで新しい DB に届きません。昼に住所を変えた会員には、翌朝まで古い住所が表示されることになります。',
            'Changes made during the day do not reach the new database until the nightly batch. A member who changes an address at noon would see the old one until the next morning.',
          ),
        },
        {
          slot: 'sync',
          verdict: 'good',
          impact: { latency: 1, badge: L('再接続中', 'Reconnecting') },
          settled: { badge: L('変更を反映中', 'Applying changes') },
          why: L(
            'DMS の CDC は、旧 DB のトランザクションログから確定した変更を読み取ります。一時的につながらなくてもタスクの再開を試み、ログに残った変更を反映しました。旧システムのプログラムを直す必要はありません。反映には遅れがあるので、結果整合性を前提にします。',
            'DMS CDC reads committed changes from the transaction log of the old database. After a temporary loss of connection it tries to restart the task and applies the changes left in the log. The old program needs no change. There is some lag, so plan for eventual consistency.',
          ),
        },
      ],
    },
    {
      id: 'bug',
      icon: 'crash',
      title: L('新しい会員情報の照会に不具合', 'The new member lookup has a bug'),
      desc: L('新しいサービスを公開したところ、会員情報の一部が正しく表示されません。いったん旧システムに戻します。', 'The new service went live, and some member details are shown wrongly. You decide to go back to the old system for now.'),
      rules: [
        {
          slot: 'entry',
          when: { option: 'big-bang' },
          verdict: 'bad',
          impact: { pass: { member: 0.5 }, nodes: MS_ON_NEW, badge: L('全機能が移動', 'All moved') },
          settled: { pass: { member: 0.7, other: 0.7 }, nodes: MS_ON_BOTH, badge: L('全機能を戻す', 'All go back') },
          why: L(
            '全機能を一度に切り替えたので、不具合のない機能も一緒に戻すことになりました。DNS を元に戻しても、リゾルバーのキャッシュの TTL が切れるまでは、古い答えに従うリクエストが新しい側へ届き続けます。',
            'Everything was switched at once, so the healthy functions had to go back too. Even after the DNS record is reverted, requests keep going to the new side until the TTL of the answers cached by resolvers expires.',
          ),
        },
        {
          slot: 'entry',
          when: { option: 'weighted' },
          verdict: 'bad',
          impact: { pass: { member: 0.9, other: 0.8 }, nodes: MS_ON_BOTH, badge: L('一部が新へ', 'Some to new') },
          settled: { nodes: MS_ON_OLD, badge: L('新の重みを 0', 'New weight 0') },
          why: L(
            '加重ルーティングが振り分けるのはドメイン名への問い合わせで、URL のパスは見ません。会員情報の照会しかない新しいサービスに、ほかの機能のリクエストも届いて失敗しました。機能ごとに移すことも戻すこともできません。',
            'Weighted routing splits DNS queries for a domain name; it does not look at the URL path. Requests for other functions reached a new service that only has member lookup, and failed. Functions can be neither moved nor returned one at a time.',
          ),
        },
        {
          slot: 'entry',
          when: MS_APP_URLS,
          verdict: 'bad',
          pass: { member: 0.5 },
          nodes: MS_ON_BOTH,
          badge: L('アプリ更新待ち', 'Needs an update'),
          why: L(
            '接続先はアプリの中にあるので、戻すにもアプリの配布が必要です。利用者が更新するまで、不具合のある新しいサービスを使い続けます。',
            'The address lives in the app, so going back takes another app release. Until users install it, they stay on the faulty new service.',
          ),
        },
        {
          slot: 'entry',
          verdict: 'good',
          impact: { pass: { member: 0.5 }, nodes: MS_ON_BOTH, badge: L('照会だけ新へ', 'Lookup to new') },
          settled: { nodes: MS_ON_OLD, badge: L('照会を旧へ戻す', 'Lookup to old') },
          why: L(
            'API Gateway は、リクエストのパスとメソッドに最もよく一致するルートを選びます。会員情報の照会のルートだけを旧システムへ向け直したので、ほかの機能にも利用者の接続先にも影響はありません。こうして機能を 1 つずつ置き換える進め方を、ストラングラーフィグパターンと呼びます。',
            'API Gateway picks the route that best matches the path and method of a request. Only the lookup route was pointed back to the old system, so neither the other functions nor the address users connect to changed. Replacing functions one by one like this is called the strangler fig pattern.',
          ),
        },
        MS_LOGIN_WAITS,
      ],
    },
    {
      id: 'retire',
      icon: 'update',
      title: L('ログインを移し、旧システムを停止する', 'Login moves, and the old system is shut down'),
      desc: L('不具合を直し、全機能を移し終えました。最後にログインを切り替え、数か月の移行期間の後に旧システムを停止します。', 'The bug is fixed and every function has moved. Login is switched last, and after a transition of several months the old system is shut down.'),
      load: { signin: 1 },
      settled: { duration: 4 },
      rules: [
        {
          slot: 'entry',
          when: MS_APP_URLS,
          verdict: 'bad',
          nodes: MS_ON_NEW,
          settled: { pass: 0.8, badge: L('旧 URL に接続', 'Calling old URL') },
          why: L(
            '更新していないアプリは、組み込まれた古い URL に接続し続けていました。旧システムを停止すると、その利用者は使えなくなります。',
            'Apps that were never updated kept calling the old URL built into them. When the old system was shut down, those users were cut off.',
          ),
        },
        {
          slot: 'entry',
          nodes: MS_ON_NEW,
          verdict: 'good',
          why: L(
            'どの機能の向き先も、新しいサービスになりました。利用者は最初から最後まで同じドメイン名に接続しているので、アプリの更新を待たずに旧システムを外せます。',
            'Every function now points to the new services. Users connected to the same domain name from start to finish, so the old system can be taken out without waiting for app updates.',
          ),
        },
        {
          slot: 'login',
          when: { option: 'csv' },
          verdict: 'bad',
          impact: { pass: { signin: 0.4 }, badge: L('全員が再設定', 'All must reset') },
          why: L(
            'CSV のインポートで既存のパスワードを引き継げるのは、bcrypt など Cognito が対応する形式のハッシュがあるときだけです。独自形式のハッシュは取り込めないので、会員は RESET_REQUIRED の状態で登録され、パスワードの再設定が必要になりました。',
            'A CSV import can carry existing passwords over only when they are hashed in a format Cognito supports, such as bcrypt. The home-grown hashes could not be imported, so members were created in the RESET_REQUIRED state and had to reset their passwords.',
          ),
        },
        {
          slot: 'login',
          when: { option: 'legacy' },
          verdict: 'bad',
          settled: { pass: { signin: 0 }, badge: L('認証できない', 'Cannot log in') },
          why: L(
            'パスワードを確かめる処理が旧システムにしかないため、停止したとたんに誰もログインできなくなりました。この依存が残る限り、旧システムを止められません。',
            'Only the old system can check passwords, so nobody could log in once it was shut down. As long as this dependency remains, the old system cannot be retired.',
          ),
        },
        {
          slot: 'login',
          verdict: 'good',
          impact: { badge: L('初回だけ旧へ', 'First time: old') },
          settled: { badge: L('Cognito で認証', 'Cognito only') },
          why: L(
            'ユーザープールにいない会員がログインすると、Cognito がトリガーを呼び、Lambda 関数が旧システムで ID とパスワードを確かめます。関数が状態を CONFIRMED にして返すと、いまのパスワードのままのユーザーが作られ、次からは Cognito だけで認証できます。移行期間にログインしなかった会員は、停止の前に CSV で取り込み、再設定してもらいます。',
            'When a member who is not in the user pool logs in, Cognito calls the trigger and the Lambda function checks the ID and password with the old system. When the function returns the status CONFIRMED, a user is created who keeps the current password, and from then on Cognito alone is enough. Members who never logged in during the transition are imported from CSV before the shutdown and reset their password.',
          ),
        },
      ],
    },
  ],
  solution: { entry: 'api-gateway', sync: 'cdc', login: 'jit' },
  traps: [
    { pick: { entry: 'big-bang' }, fails: 'rollback' },
    { pick: { entry: 'weighted' }, fails: 'rollback' },
    { pick: { entry: 'app-urls' }, fails: 'retire' },
    { pick: { sync: 'dual-write' }, fails: 'fresh' },
    { pick: { sync: 'nightly' }, fails: 'fresh' },
    { pick: { login: 'csv' }, fails: 'password' },
    { pick: { login: 'legacy' }, fails: 'retire' },
  ],
  learnMore: [
    {
      title: L('ストラングラーフィグパターン', 'Strangler fig pattern'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/strangler-fig.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/strangler-fig.html'),
    },
    {
      title: L('トランザクションアウトボックスパターン（二重書き込みの問題）', 'Transactional outbox pattern (the dual write problem)'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html'),
    },
    {
      title: L('API Gateway で HTTP API のルートを作成する', 'Create routes for HTTP APIs in API Gateway'),
      url: L('https://docs.aws.amazon.com/ja_jp/apigateway/latest/developerguide/http-api-develop-routes.html', 'https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-routes.html'),
    },
    {
      title: L('ユーザー移行の Lambda トリガーを使用したユーザーのインポート', 'Importing users with a user migration Lambda trigger'),
      url: L('https://docs.aws.amazon.com/ja_jp/cognito/latest/developerguide/cognito-user-pools-import-using-lambda.html', 'https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-import-using-lambda.html'),
    },
  ],
};
