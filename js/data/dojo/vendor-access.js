/** Giving a monitoring company access to an AWS account. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const VA_ROLE = { slot: 'how', option: 'role' };
/** An external ID is a condition in a role's trust policy: with an IAM user there is nowhere to put it. */
const VA_MIX_UNUSED = { slot: 'mix', when: { not: VA_ROLE }, units: { m: 'idle' } };

export const scenario = {
  id: 'vendor-access',
  genre: 'security',
  level: 'associate',
  exams: ['scs-c03', 'saa-c03', 'sap-c03'],
  title: L('監視サービスの会社にアカウントを見せる', 'Letting a monitoring company see your account'),
  brief: L(
    '社外の監視サービスと契約しました。監視会社の AWS アカウントからあなたのアカウントに接続し、Amazon CloudWatch のメトリクスを読む仕組みです。監視会社には、ほかにも多くの顧客がいます。監視に必要な情報だけを、安全に見せる方法を選んでください。',
    'You signed up with an outside monitoring service. The company connects from its own AWS account to yours and reads Amazon CloudWatch metrics. It has many other customers too. Choose a safe way to show it only what the monitoring needs.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS IAM ユーザーガイド', 'AWS IAM User Guide'),
    title: L('混乱する代理問題', 'The confused deputy problem'),
    url: L(
      'https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/confused-deputy.html',
      'https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html',
    ),
    note: L(
      'ほかの会社にアカウントの監視を任せるときの、外部 ID の例をもとにしています。認証情報の渡し方と権限の範囲は AWS Well-Architected フレームワークで補い、出来事は当サイトで作りました。',
      'Based on its external ID example, in which another company monitors your account. How to hand over access and how much to grant come from the AWS Well-Architected Framework, and the events are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'vendor-acct', kind: 'plain', label: L('監視会社のアカウント', 'Account of the monitoring company'), short: L('監視会社', 'Monitoring company'), layers: [1, 1], lanes: [1, 1] },
    { id: 'mine', kind: 'plain', label: L('あなたのアカウント', 'Your account'), short: L('あなたのアカウント', 'Your account'), layers: [2, 4], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'rival', layer: 0, lane: 0, glyph: 'attacker', label: L('監視会社の別の顧客', 'Another customer of the monitoring company'), short: L('別の顧客', 'Another\ncustomer') },
    { id: 'thief', layer: 0, lane: 2, glyph: 'attacker', label: L('情報を盗んだ攻撃者', 'Attacker with stolen information'), short: L('攻撃者', 'Attacker') },
    { id: 'monitor', layer: 1, lane: 1, glyph: 'search', label: L('監視ツール', 'Monitoring tool'), short: L('監視ツール', 'Monitoring\ntool'), zone: 'vendor-acct' },
    { id: 'mix-node', layer: 2, lane: 0, slot: 'mix', unit: 'm', zone: 'mine' },
    { id: 'how-node', layer: 2, lane: 1, slot: 'how', unit: 'h', zone: 'mine' },
    { id: 'scope-node', layer: 3, lane: 1, slot: 'scope', unit: 's', zone: 'mine' },
    { id: 'metrics', layer: 4, lane: 0, glyph: 'report', label: L('CloudWatch のメトリクス', 'CloudWatch metrics'), short: L('メトリクス', 'Metrics'), zone: 'mine' },
    { id: 'data', layer: 4, lane: 2, glyph: 'storage', label: L('顧客データ', 'Customer data'), short: L('顧客データ', 'Customer\ndata'), zone: 'mine' },
  ],
  links: [
    { from: 'mix-node', to: 'how-node', style: 'aux', when: VA_ROLE },
  ],
  slots: [
    {
      id: 'how',
      label: L('アクセスの渡し方', 'Handing over access'),
      ask: L('監視会社に、どうやってアクセスを渡しますか？', 'How do you give the monitoring company access?'),
      options: [
        {
          id: 'key',
          name: L('IAM ユーザーのアクセスキーを渡す', 'Hand over an access key of an IAM user'),
          short: L('アクセス\nキー', 'Access\nkey'),
          desc: L('監視会社用の IAM ユーザーを作り、アクセスキーを監視ツールに登録してもらいます。', 'You create an IAM user for the company, and it registers the access key in its tool.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 2 },
          units: { h: 'active' },
        },
        {
          id: 'role',
          name: L('監視会社が引き受ける IAM ロールを作る', 'Create an IAM role for the company to assume'),
          short: L('IAM\nロール', 'IAM\nrole'),
          desc: L('信頼ポリシーで監視会社の AWS アカウントを指定したロールを作り、ARN を伝えます。', 'You create a role whose trust policy names the company\'s AWS account, and you tell it the ARN.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 0 },
          units: { h: 'active' },
        },
        {
          id: 'login',
          name: L('IAM ユーザーのパスワードを渡す', 'Hand over the password of an IAM user'),
          short: L('ユーザーと\nパスワード', 'User and\npassword'),
          desc: L('監視会社用の IAM ユーザーを作り、マネジメントコンソールのパスワードを伝えます。', 'You create an IAM user for the company and give it the password for the management console.'),
          glyph: 'users',
          attrs: { cost: 0, ops: 2 },
          units: { h: 'active' },
        },
      ],
    },
    {
      id: 'mix',
      label: L('取り違えの防ぎ方', 'Preventing mix-ups'),
      ask: L('別の顧客の依頼で、監視会社があなたのアカウントを開くのを、どう防ぎますか？', 'How do you stop the company from opening your account on behalf of another customer?'),
      options: [
        {
          id: 'common',
          name: L('全顧客で共通の外部 ID を条件にする', 'Require an external ID shared by all customers'),
          short: L('共通の\n外部 ID', 'Shared\nexternal ID'),
          desc: L('監視会社がすべての顧客に使う 1 つの外部 ID を、ロールの信頼ポリシーの条件に書きます。', 'The role\'s trust policy requires the one external ID that the company uses for every customer.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 0 },
          units: { m: 'active' },
        },
        {
          id: 'hidden',
          name: L('ロールの ARN を秘密にする', 'Keep the role ARN secret'),
          short: L('ARN を\n秘密に', 'Secret\nARN'),
          desc: L('推測しにくい名前のロールを作り、その ARN は監視会社だけに伝えます。', 'You give the role a name that is hard to guess and tell its ARN only to the company.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { m: 'active' },
        },
        {
          id: 'unique',
          name: L('顧客ごとに違う外部 ID を条件にする', 'Require an external ID that differs per customer'),
          short: L('顧客別の\n外部 ID', 'ID per\ncustomer'),
          desc: L('あなたの契約だけに割り当てられた外部 ID を、ロールの信頼ポリシーの条件に書きます。', 'The role\'s trust policy requires the external ID assigned to your contract alone.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 0 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'scope',
      label: L('権限の範囲', 'Permissions'),
      ask: L('監視会社に、どこまでの権限を渡しますか？', 'How much may the monitoring company do?'),
      options: [
        {
          id: 'metrics-only',
          name: L('CloudWatch のメトリクスの読み取り', 'Reading CloudWatch metrics'),
          short: L('メトリクス\nの読み取り', 'Read\nmetrics'),
          desc: L('メトリクスの一覧と値の取得だけを許可するポリシーを付けます。', 'The policy allows listing metrics and getting their values.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'admin',
          name: L('すべての操作', 'Every action'),
          short: L('管理者\n権限', 'Admin-\nistrator'),
          desc: L('設定で困らないように、AdministratorAccess ポリシーを付けます。', 'You attach the AdministratorAccess policy so that setup never gets stuck.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'read-all',
          name: L('すべてのサービスの読み取り', 'Reading everything in every service'),
          short: L('すべて\n読み取り', 'Read\neverything'),
          desc: L('変更はできないようにし、保存されているデータも含めて、すべての読み取りを許可します。', 'Changes are not allowed, but all reads are, including stored data.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'watch', kind: 'request', label: L('監視', 'Monitoring'), path: ['monitor', 'how', 'scope', 'metrics'] },
    { id: 'mistaken', kind: 'hostile', label: L('別の顧客のための接続', 'Access on behalf of another customer'), path: ['rival', 'monitor', 'mix', 'metrics'], base: 0 },
    { id: 'break-in', kind: 'hostile', label: L('漏れた情報での侵入', 'Break-ins with leaked information'), path: ['thief', 'how', 'scope', 'metrics'], base: 0 },
    { id: 'overreach', kind: 'hostile', label: L('監視に関係のない操作', 'Actions unrelated to monitoring'), path: ['monitor', 'how', 'scope', 'data'], base: 0 },
  ],
  baseline: {
    rules: [VA_MIX_UNUSED],
  },
  requirements: [
    {
      id: 'no-mix-up',
      pillar: 'security',
      text: L('監視会社の別の顧客に、あなたのアカウントを見られない', 'Another customer of the monitoring company cannot see your account'),
      check: { event: 'register', flow: 'mistaken', min: 1 },
      pass: L('別の顧客のための接続で、あなたのアカウントは開きませんでした。', 'A connection made for another customer did not open your account.'),
      fail: L('別の顧客の画面に、あなたのアカウントの情報が表示されました。', 'Information from your account appeared on another customer\'s screen.'),
    },
    {
      id: 'leak-safe',
      pillar: 'security',
      text: L('監視会社に預けた情報が漏れても、それだけではアカウントに入れない', 'Information kept by the monitoring company is not enough to get in to your account'),
      check: { event: 'vendor-leak', flow: 'break-in', min: 1 },
      pass: L('漏れた情報だけでは、あなたのアカウントに入れませんでした。', 'The leaked information was not enough to get in to your account.'),
      fail: L('漏れた認証情報で、あなたのアカウントに入られました。', 'The attacker got in to your account with the leaked credential.'),
    },
    {
      id: 'least',
      pillar: 'security',
      text: L('監視ツールに不具合があっても、顧客データを読まれず、変更もされない', 'Even a faulty monitoring tool cannot read or change customer data'),
      check: { event: 'tool-bug', flow: 'overreach', min: 1 },
      pass: L('監視に関係のない操作は、権限がないため拒否されました。', 'Actions unrelated to monitoring were denied for lack of permission.'),
      fail: L('監視に要らない権限があったため、ツールが顧客データに触れました。', 'The tool touched customer data because it had permissions that monitoring does not need.'),
    },
    {
      id: 'no-keys',
      pillar: 'operations',
      text: L('渡した認証情報を、定期的に交換する手間をなくす', 'Nobody has to rotate credentials handed to the company'),
      check: { event: 'vendor-leak', when: VA_ROLE, blame: 'how' },
      pass: L('一時的な認証情報が自動で発行されるため、交換する鍵がありません。', 'Temporary credentials are issued automatically, so there is no key to rotate.'),
      fail: L('期限のない認証情報を渡したため、交換と管理を続けることになります。', 'You handed over a credential that does not expire, so you have to keep rotating and tracking it.'),
    },
  ],
  events: [
    {
      id: 'register',
      icon: 'attack',
      title: L('別の顧客が、自分のものではない ARN を登録する', 'Another customer registers an ARN that is not theirs'),
      desc: L('監視会社の別の顧客が、どこかで見た、または推測したロールの ARN を、自分のものとして監視ツールに登録しました。あなたが監視会社用のロールを作っていれば、登録されたのはその ARN です。', 'Another customer of the company registers a role ARN in the tool as their own, one they saw somewhere or guessed. If you created a role for the company, it is the ARN of that role.'),
      load: { mistaken: 0.5 },
      rules: [
        {
          slot: 'mix',
          when: { not: VA_ROLE },
          verdict: 'warn',
          pass: { mistaken: 0 },
          stop: 'block',
          units: { m: 'idle' },
          why: L(
            '外部 ID は IAM ロールの信頼ポリシーに書く条件です。IAM ユーザーを渡す方法では使わず、登録されるロールもないので、この取り違えは起きません。その代わり、渡した認証情報そのものを守る必要があります。',
            'An external ID is a condition in the trust policy of an IAM role. With an IAM user it is not used, and there is no role to register, so this mix-up does not happen. Instead, the credential you handed over has to be protected.',
          ),
        },
        {
          slot: 'mix',
          when: { option: 'hidden' },
          verdict: 'bad',
          units: { m: 'exposed' },
          nodes: { metrics: 'exposed' },
          why: L(
            'ロールの ARN は秘密の情報として扱われません。ARN を知った別の顧客が登録すると、監視会社は正しい依頼だと思い、あなたのロールを引き受けてしまいます。これが「混乱した代理」問題です。',
            'A role ARN is not treated as a secret. Once another customer learns and registers it, the company takes the request as genuine and assumes your role. This is the confused deputy problem.',
          ),
        },
        {
          slot: 'mix',
          when: { option: 'common' },
          verdict: 'bad',
          units: { m: 'exposed' },
          nodes: { metrics: 'exposed' },
          why: L(
            '監視会社は、どの顧客の依頼でも同じ外部 ID を送ります。別の顧客のための接続でも条件に合うため、あなたのロールが引き受けられました。外部 ID は、顧客ごとに違って初めて役に立ちます。',
            'The company sends the same external ID whichever customer it works for. The condition matched even for the other customer, and your role was assumed. An external ID helps only when it differs per customer.',
          ),
        },
        {
          slot: 'mix',
          verdict: 'good',
          pass: { mistaken: 0 },
          stop: 'block',
          why: L(
            '別の顧客の依頼では、監視会社はその顧客の外部 ID を送ります。あなたのロールの信頼ポリシーにある値と合わないため、AWS はロールの引き受けを拒否しました。ARN を知られても防げます。',
            'When it works for the other customer, the company sends that customer\'s external ID. It does not match the value in your role\'s trust policy, so AWS refused to let the role be assumed. This works even if the ARN is known.',
          ),
        },
      ],
    },
    {
      id: 'vendor-leak',
      icon: 'leak',
      title: L('監視会社から登録情報が漏れる', 'Registration data leaks from the company'),
      desc: L('監視会社が顧客ごとに保存していた登録情報が、社外に流出しました。攻撃者は自分の AWS アカウントやパソコンから、その情報であなたのアカウントに入ろうとします。', 'The registration data that the company stores for each customer leaks out. An attacker tries to get in to your account with it from their own AWS account or computer.'),
      load: { 'break-in': 0.5 },
      rules: [
        VA_MIX_UNUSED,
        {
          slot: 'how',
          when: { option: 'key' },
          verdict: 'bad',
          units: { h: 'exposed' },
          why: L(
            'アクセスキーは長期の認証情報で、無効にするまで、持っている人なら誰でも使えます。預けた先のどこに保存されているかも、こちらからは見えません。他社へのアクセスには、一時的な認証情報を使う IAM ロールが推奨です。',
            'An access key is a long-term credential: it works for anyone who holds it until you deactivate it. You cannot see where the other company keeps it. For third parties, an IAM role with temporary credentials is recommended.',
          ),
        },
        {
          slot: 'how',
          when: { option: 'login' },
          verdict: 'bad',
          units: { h: 'exposed' },
          why: L(
            'パスワードも長期の認証情報で、知っている人なら誰でもサインインできます。監視会社の中で何人が知っているかも分かりません。他社へのアクセスには、一時的な認証情報を使う IAM ロールが推奨です。',
            'A password is a long-term credential too, and anyone who knows it can sign in. You cannot tell how many people at the company know it. For third parties, an IAM role with temporary credentials is recommended.',
          ),
        },
        {
          slot: 'how',
          verdict: 'good',
          pass: { 'break-in': 0 },
          stop: 'block',
          why: L(
            '監視会社が保存しているのは、ロールの ARN や外部 ID で、認証情報ではありません。信頼ポリシーが監視会社の AWS アカウントを指定しているため、ほかのアカウントからはロールを引き受けられません。監視会社が使うのは、期限つきの一時的な認証情報です。',
            'What the company stores, such as the role ARN and the external ID, is not a credential. The trust policy names the company\'s AWS account, so the role cannot be assumed from any other account. The company itself works with temporary credentials that expire.',
          ),
        },
      ],
    },
    {
      id: 'tool-bug',
      icon: 'crash',
      title: L('監視ツールに不具合が入る', 'A bug gets in to the monitoring tool'),
      desc: L('監視ツールの更新に不具合があり、アクセスできるデータをすべて読み込み、古いファイルを片付けようとします。', 'A faulty update makes the monitoring tool read all the data it can reach and try to clean up old files.'),
      load: { overreach: 0.5 },
      rules: [
        VA_MIX_UNUSED,
        {
          slot: 'scope',
          when: { option: 'admin' },
          verdict: 'bad',
          units: { s: 'exposed' },
          nodes: { data: 'exposed' },
          why: L(
            '管理者の権限では、監視に関係のない読み取りも削除もできてしまいます。相手を信頼していても、渡す権限は「最小権限」の原則で、仕事に必要な操作だけに絞ります。',
            'With administrator permissions, the tool could read and delete things that have nothing to do with monitoring. Even for a company you trust, follow least privilege and grant only the actions the job needs.',
          ),
        },
        {
          slot: 'scope',
          when: { option: 'read-all' },
          verdict: 'bad',
          units: { s: 'exposed' },
          nodes: { data: 'exposed' },
          why: L(
            '削除は止まりましたが、顧客データの中身は読み込まれ、社外のツールに渡りました。読み取りだけでも、監視に要らないデータまで許可すれば「最小権限」ではありません。',
            'Deletion was stopped, but the contents of customer data were read into an outside tool. Read access is not least privilege when it includes data that monitoring does not need.',
          ),
        },
        {
          slot: 'scope',
          verdict: 'good',
          pass: { overreach: 0 },
          stop: 'block',
          why: L(
            '許可したのは、CloudWatch のメトリクスの読み取りだけです。IAM は、許可していない操作を既定で拒否します。ツールがおかしな動きをしても、顧客データの読み取りも削除もできません。',
            'Only reading CloudWatch metrics was allowed, and IAM denies by default everything that is not allowed. Whatever the tool tries, it can neither read nor delete customer data.',
          ),
        },
      ],
    },
  ],
  solution: { how: 'role', mix: 'unique', scope: 'metrics-only' },
  traps: [
    { pick: { how: 'key' }, fails: 'leak-safe' },
    { pick: { how: 'login' }, fails: 'leak-safe' },
    { pick: { mix: 'hidden' }, fails: 'no-mix-up' },
    { pick: { mix: 'common' }, fails: 'no-mix-up' },
    { pick: { scope: 'admin' }, fails: 'least' },
    { pick: { scope: 'read-all' }, fails: 'least' },
  ],
  learnMore: [
    {
      title: L('混乱する代理問題', 'The confused deputy problem'),
      url: L('https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/confused-deputy.html', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html'),
    },
    {
      title: L('第三者が所有する AWS アカウント へのアクセス', 'Access to AWS accounts owned by third parties'),
      url: L('https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html'),
    },
    {
      title: L('IAM でのセキュリティのベストプラクティス', 'Security best practices in IAM'),
      url: L('https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/best-practices.html', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html'),
    },
  ],
};
