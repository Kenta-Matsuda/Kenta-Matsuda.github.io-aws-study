/** First response to a compromised EC2 instance. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const CE_TERMINATE = { slot: 'isolate', option: 'terminate' };
/** The instance was terminated before anything was collected. */
const CE_GONE = {
  slot: 'evidence',
  when: CE_TERMINATE,
  blame: 'isolate',
  verdict: 'bad',
  pass: { collect: 0 },
  units: { k: 'bypass' },
  nodes: { server: 'bypass' },
};

export const scenario = {
  id: 'compromised-ec2',
  genre: 'security',
  level: 'professional',
  exams: ['scs-c03', 'soa-c03', 'dop-c02'],
  title: L('乗っ取られたサーバーを見つけた直後', 'Right after finding a hijacked server'),
  brief: L(
    'Amazon GuardDuty が、本番の EC2 インスタンス 1 台と攻撃者のサーバーとの通信を見つけました。このサーバーは専用のサブネットに 1 台だけで動き、専用の IAM ロールで顧客データの S3 バケットを読めます。メモリ上だけで動くマルウェアも疑われます。サービスはほかのサーバーで続いています。被害の拡大を止め、侵入の経緯も調べられる対応を選んでください。',
    'Amazon GuardDuty found a production EC2 instance talking to an attacker\'s server. It is the only instance in its own subnet, and its own IAM role can read an S3 bucket of customer data. Malware that runs only in memory is suspected. Other servers keep the service running. Choose a response that stops the damage and still lets you investigate how it happened.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Security Blog（英語）', 'AWS Security Blog'),
    title: L(
      'How to automate incident response in the AWS Cloud for EC2 instances',
      'How to automate incident response in the AWS Cloud for EC2 instances',
    ),
    url: L(
      'https://aws.amazon.com/blogs/security/how-to-automate-incident-response-in-aws-cloud-for-ec2-instances/',
      'https://aws.amazon.com/blogs/security/how-to-automate-incident-response-in-aws-cloud-for-ec2-instances/',
    ),
    note: L(
      '記事の対応手順（ディスクとメモリの取得、インスタンスプロファイルの取り外し、隔離用セキュリティグループ）をもとにしています。ネットワーク ACL と発行済みの認証情報の無効化は今のドキュメントで補い、出来事は当サイトで作りました。',
      'Based on the response steps in the article: collecting disks and memory, removing the instance profile, and a quarantine security group. The network ACL and the revocation of issued credentials come from the current documentation, and the events are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'prod', kind: 'plain', label: L('本番アカウント', 'Production account'), short: L('本番アカウント', 'Production account'), layers: [1, 2], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'attacker', layer: 0, lane: 0, glyph: 'attacker', label: L('攻撃者', 'Attacker') },
    { id: 'users', layer: 0, lane: 2, glyph: 'users', label: L('サービスの利用者', 'Users of the service'), short: L('利用者', 'Users') },
    { id: 'isolate-node', layer: 1, lane: 0, slot: 'isolate', unit: 'i', zone: 'prod' },
    { id: 'creds-node', layer: 1, lane: 1, slot: 'creds', unit: 'c', zone: 'prod' },
    { id: 'others', layer: 1, lane: 2, glyph: 'compute', label: L('ほかの正常なサーバー', 'Other healthy servers'), short: L('ほかの\nサーバー', 'Other\nservers'), zone: 'prod' },
    { id: 'server', layer: 2, lane: 0, glyph: 'compute', label: L('乗っ取られたサーバー', 'Hijacked server'), short: L('侵入された\nサーバー', 'Hijacked\nserver'), state: 'exposed', zone: 'prod' },
    { id: 'evidence-node', layer: 2, lane: 1, slot: 'evidence', unit: 'k', zone: 'prod' },
    { id: 'data', layer: 2, lane: 2, glyph: 'storage', label: L('顧客データの S3 バケット', 'S3 bucket of customer data'), short: L('顧客データ', 'Customer\ndata'), zone: 'prod' },
    { id: 'team', layer: 3, lane: 1, glyph: 'search', label: L('調査チーム', 'Investigation team'), short: L('調査\nチーム', 'Investi-\ngators') },
  ],
  links: [],
  slots: [
    {
      id: 'isolate',
      label: L('切り離し方', 'Isolation'),
      ask: L('最初に、乗っ取られたサーバーをどう切り離しますか？', 'First, how do you cut off the hijacked server?'),
      options: [
        {
          id: 'terminate',
          name: L('インスタンスを終了して作り直す', 'Terminate the instance and rebuild it'),
          short: L('終了して\n作り直す', 'Terminate\n& rebuild'),
          desc: L('すぐにインスタンスを終了し、正常な AMI から新しいサーバーを起動します。', 'You terminate the instance at once and launch a new server from a clean AMI.'),
          glyph: 'compute',
          attrs: { cost: 0, ops: 0 },
          units: { i: 'active' },
        },
        {
          id: 'sg-nacl',
          name: L('隔離用セキュリティグループとネットワーク ACL', 'Isolation security group and network ACL'),
          short: L('SG と\nNACL', 'SG and\nNACL'),
          desc: L('隔離用のセキュリティグループに付け替え、サブネットのネットワーク ACL も、調査に使う宛先だけを許可するものに替えます。', 'You switch to an isolation security group and replace the subnet\'s network ACL with one that allows only the addresses used for the investigation.'),
          glyph: 'network',
          attrs: { cost: 0, ops: 1 },
          units: { i: 'active' },
        },
        {
          id: 'sg',
          name: L('隔離用セキュリティグループに付け替える', 'Switch to an isolation security group'),
          short: L('SG を\n付け替え', 'Switch\nSG'),
          desc: L('今のセキュリティグループをすべて外し、調査に使う宛先だけを許可する隔離用のものを付けます。', 'You remove all current security groups and attach an isolation group that allows only the addresses used for the investigation.'),
          glyph: 'network',
          attrs: { cost: 0, ops: 0 },
          units: { i: 'active' },
        },
      ],
    },
    {
      id: 'creds',
      label: L('サーバーの AWS 権限', 'AWS permissions'),
      ask: L('サーバーが使っていた IAM ロールを、どう扱いますか？', 'What do you do with the IAM role the server was using?'),
      options: [
        {
          id: 'swap',
          name: L('ロールを調査用のものに付け替える', 'Replace the role with one for the investigation'),
          short: L('ロールを\n付け替え', 'Replace\nrole'),
          desc: L('サーバーから元のロールを外し、調査に使う最小権限のロールに替えます。', 'You take the original role off the server and attach a least-privilege role used for the investigation.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'imdsv2',
          name: L('IMDSv2 を必須にする', 'Require IMDSv2'),
          short: L('IMDSv2 を\n必須に', 'Require\nIMDSv2'),
          desc: L('ロールは付けたまま、インスタンスメタデータの取得にセッショントークンを必須にします。', 'The role stays, and a session token becomes mandatory for reading instance metadata.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'revoke',
          name: L('ロールを付け替え、元のロールのセッションを取り消す', 'Replace the role and revoke its sessions'),
          short: L('付け替えと\n取り消し', 'Replace\n+ revoke'),
          desc: L('調査用の最小権限のロールに替え、元のロールには、今より前に発行された認証情報を拒否するポリシーを付けます。', 'You attach a least-privilege role for the investigation and add a policy to the original role that denies credentials issued before now.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'evidence',
      label: L('証拠の残し方', 'Evidence'),
      ask: L('侵入の経緯を調べるための証拠を、どう残しますか？', 'How do you keep evidence for the investigation?'),
      options: [
        {
          id: 'forensic',
          name: L('動かしたまま取得し、調査専用アカウントへ', 'Collect while running, into a forensics account'),
          short: L('調査専用\nアカウント', 'Forensics\naccount'),
          desc: L('動いているサーバーからメモリを取得し、EBS スナップショットも作ります。どちらも調査専用の AWS アカウントへコピーします。', 'You capture the memory of the running server and take EBS snapshots. Both are copied to a separate AWS account for investigations.'),
          glyph: 'account',
          attrs: { cost: 2, ops: 2 },
          units: { k: 'active' },
        },
        {
          id: 'local',
          name: L('動かしたまま取得し、本番アカウントに保存', 'Collect while running, into the production account'),
          short: L('本番\nアカウント', 'Production\naccount'),
          desc: L('動いているサーバーからメモリを取得し、EBS スナップショットも作ります。どちらも本番アカウントの中に保存します。', 'You capture the memory of the running server and take EBS snapshots. Both stay in the production account.'),
          glyph: 'backup',
          attrs: { cost: 1, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'stopped',
          name: L('停止してから、調査専用アカウントへ', 'Stop first, then into a forensics account'),
          short: L('停止して\nコピー', 'Stop,\nthen copy'),
          desc: L('サーバーを停止して状態を固定し、EBS スナップショットを作って、調査専用の AWS アカウントへコピーします。', 'You stop the server to freeze its state, take EBS snapshots, and copy them to a separate AWS account for investigations.'),
          glyph: 'backup',
          attrs: { cost: 1, ops: 2 },
          units: { k: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'use', kind: 'request', label: L('利用者のアクセス', 'Requests from users'), path: ['users', 'others', 'data'] },
    { id: 'control', kind: 'hostile', label: L('攻撃者からの操作', 'Commands from the attacker'), path: ['attacker', 'isolate', 'server'], base: 0 },
    { id: 'stolen', kind: 'hostile', label: L('盗んだ認証情報での読み取り', 'Reads with stolen credentials'), path: ['attacker', 'creds', 'data'], base: 0 },
    { id: 'collect', kind: 'request', label: L('証拠の収集', 'Evidence collection'), path: ['server', 'evidence', 'team'], base: 0 },
    { id: 'wipe', kind: 'hostile', label: L('証拠の削除', 'Attempts to delete evidence'), path: ['attacker', 'evidence'], base: 0 },
  ],
  requirements: [
    {
      id: 'cut',
      pillar: 'security',
      text: L('すでにつながっている通信も含めて、攻撃者との通信をすぐに止める', 'Stop traffic with the attacker at once, including connections already open'),
      check: { event: 'session', flow: 'control', min: 1 },
      pass: L('開いていた接続も含めて、攻撃者との通信が止まりました。', 'Traffic with the attacker stopped, including the connection that was open.'),
      fail: L('新しい接続は止まりましたが、攻撃者はすでに開いていた接続を使い続けました。', 'New connections were stopped, but the attacker went on using the one that was already open.'),
    },
    {
      id: 'credentials',
      pillar: 'security',
      text: L('サーバーから盗まれた認証情報で、顧客データを読ませない', 'Credentials stolen from the server cannot read customer data'),
      check: { event: 'stolen-key', flow: 'stolen', min: 1 },
      pass: L('盗まれた認証情報は、有効期限の前でも使えなくなりました。', 'The stolen credentials stopped working before they expired.'),
      fail: L('サーバーの外へ持ち出された認証情報で、顧客データを読まれました。', 'Customer data was read with credentials that had been taken off the server.'),
    },
    {
      id: 'complete',
      pillar: 'operations',
      text: L('メモリとディスクの両方の証拠を、調査チームに渡す', 'Give the investigators evidence from both memory and disk'),
      check: { event: 'investigate', flow: 'collect', min: 0.99 },
      pass: L('メモリとディスクの両方の証拠がそろいました。', 'Evidence from both memory and disk was collected.'),
      fail: L('メモリとディスクの証拠がそろわず、侵入の経緯を十分に調べられません。', 'Evidence from memory and disk is incomplete, so the intrusion cannot be fully investigated.'),
    },
    {
      id: 'protected',
      pillar: 'security',
      text: L('本番アカウントに入った攻撃者の手が届かない場所に、証拠を残す', 'Keep the evidence out of reach of an attacker inside the production account'),
      check: { event: 'investigate', flow: 'wipe', min: 1 },
      pass: L('本番アカウントの権限では、証拠を消せませんでした。', 'Permissions in the production account could not delete the evidence.'),
      fail: L('攻撃者の手が届かない場所に、証拠を残せませんでした。', 'No evidence was kept out of the attacker\'s reach.'),
    },
  ],
  events: [
    {
      id: 'session',
      icon: 'attack',
      title: L('攻撃者の接続がつながったまま', 'The attacker\'s connection is still open'),
      desc: L('サーバーを切り離しました。ただし、サーバーから攻撃者への接続が 1 本、その前から開いていて、命令が流れ続けています。', 'You cut off the server. One connection from the server to the attacker was opened before that, and commands are still flowing through it.'),
      load: { control: 0.5 },
      rules: [
        {
          slot: 'isolate',
          when: { option: 'sg' },
          verdict: 'bad',
          units: { i: 'exposed' },
          why: L(
            'セキュリティグループは、通信を許可した接続を追跡します。追跡中の接続は、ルールを変えてもすぐには切れず、タイムアウトするまで通信が許可されます。この接続も追跡中だったため、止まったのは新しい接続だけです。',
            'Security groups track the connections they allow. When the rules change, a tracked connection is not cut at once; its packets are allowed until it times out. This connection was being tracked, so only new ones were stopped.',
          ),
        },
        {
          slot: 'isolate',
          when: CE_TERMINATE,
          verdict: 'warn',
          pass: { control: 0 },
          stop: 'block',
          nodes: { server: 'down' },
          why: L(
            'インスタンスがなくなり、通信も止まりました。ただし、メモリの内容は消え、ルートボリュームも既定では一緒に削除されます。',
            'The instance is gone, and so is the traffic. But its memory is lost, and by default the root volume is deleted with it.',
          ),
        },
        {
          slot: 'isolate',
          verdict: 'good',
          pass: { control: 0 },
          stop: 'block',
          why: L(
            'ネットワーク ACL はステートレスで、接続を追跡しません。通信を拒否するものに替えると、開いている接続もすぐに切れます。サブネット全体に効くため、今回のように、ほかのサーバーがいないことを確かめてから使います。',
            'A network ACL is stateless and does not track connections. Switching to one that denies the traffic also breaks connections that are open. It affects the whole subnet, so check first that, as here, no other server is in it.',
          ),
        },
      ],
    },
    {
      id: 'stolen-key',
      icon: 'leak',
      title: L('盗まれた認証情報が外から使われる', 'Stolen credentials are used from outside'),
      desc: L('攻撃者は、切り離される前に、ロールの一時的な認証情報をサーバーから持ち出していました。自分のパソコンから、顧客データのバケットを読もうとします。', 'Before the server was cut off, the attacker copied the role\'s temporary credentials from it. They now try to read the customer data bucket from their own computer.'),
      load: { stolen: 0.5 },
      rules: [
        {
          slot: 'creds',
          when: { option: 'swap' },
          verdict: 'bad',
          units: { c: 'exposed' },
          nodes: { data: 'exposed' },
          why: L(
            'サーバーからロールを外しても、発行済みの一時的な認証情報は有効期限まで使えます。サーバーの外へ持ち出された分は、ロール自体の権限で拒否しないと止まりません。',
            'Taking the role off the server does not cancel temporary credentials already issued; they work until they expire. A copy that has left the server stops only when the role itself denies it.',
          ),
        },
        {
          slot: 'creds',
          when: { option: 'imdsv2' },
          verdict: 'bad',
          units: { c: 'exposed' },
          nodes: { data: 'exposed' },
          why: L(
            'IMDSv2 は、これから認証情報を盗まれにくくする予防策です。発行済みの一時的な認証情報は無効にならず、持ち出された分はそのまま使えました。',
            'IMDSv2 is prevention: it makes future theft of credentials harder. It does not invalidate temporary credentials already issued, so the copy kept working.',
          ),
        },
        {
          slot: 'creds',
          verdict: 'good',
          pass: { stolen: 0 },
          stop: 'block',
          why: L(
            'ロールのセッションを取り消すと、指定した時刻より前に発行された認証情報を、すべて拒否するポリシーがロールに付きます。期限が残っていても使えません。サーバーからは元のロールを外したので、新しい認証情報も取り出せません。',
            'Revoking a role\'s sessions adds a policy to the role that denies every credential issued before a given time. They fail even if they have not expired. The original role is off the server, so no fresh credentials can be taken from it either.',
          ),
        },
      ],
    },
    {
      id: 'investigate',
      icon: 'poison',
      title: L('調査が始まり、攻撃者が証拠を消しに来る', 'The investigation starts, and the attacker comes for the evidence'),
      desc: L('調査チームが証拠を集めて調べ始めました。一方で攻撃者は、侵入中に作っておいた別の IAM ユーザーで本番アカウントに戻り、証拠を消そうとします。', 'The team collects evidence and starts to work. Meanwhile the attacker returns to the production account with a separate IAM user created during the intrusion and tries to delete the evidence.'),
      load: { collect: 0.5, wipe: 0.5 },
      rules: [
        {
          ...CE_GONE,
          why: L(
            '証拠を取る前にインスタンスを終了したため、メモリは消え、ルートボリュームも既定の設定で削除されました。どこに保存するかを決めていても、集めるものが残っていません。',
            'The instance was terminated before any evidence was collected. The memory is gone, and the root volume was deleted by default. Wherever you planned to keep the evidence, nothing is left to collect.',
          ),
        },
        {
          slot: 'evidence',
          when: { option: 'local' },
          verdict: 'bad',
          units: { k: 'exposed' },
          why: L(
            'メモリもディスクも取得できましたが、保存先は侵入されたアカウントの中です。そのアカウントで権限を得た攻撃者は、証拠も削除できます。',
            'Both memory and disk were captured, but they are stored inside the account that was broken into. An attacker who gains permissions there can delete the evidence too.',
          ),
        },
        {
          slot: 'evidence',
          when: { option: 'stopped' },
          verdict: 'bad',
          pass: { collect: 0.5, wipe: 0 },
          stop: { collect: 'fail', wipe: 'block' },
          why: L(
            'インスタンスを停止すると、メモリの内容は消えます。EBS スナップショットは安全に残りましたが、メモリ上だけで動くマルウェアや、当時の接続は調べられません。',
            'Stopping an instance erases its memory. The EBS snapshots are safe, but malware that ran only in memory and the connections of that moment cannot be examined.',
          ),
        },
        {
          slot: 'evidence',
          verdict: 'good',
          pass: { wipe: 0 },
          stop: { wipe: 'block' },
          why: L(
            'メモリの内容はサーバーを止めると消えるため、動かしたまま取得しました。ディスクは EBS スナップショットで残しました。コピー先は権限を分けた別のアカウントなので、本番アカウントの権限では消せません。',
            'Stopping the server would erase its memory, so the memory was captured while it ran. The disks were kept as EBS snapshots. The copies are in a separate account with its own permissions, so permissions in the production account cannot delete them.',
          ),
        },
      ],
    },
  ],
  solution: { isolate: 'sg-nacl', creds: 'revoke', evidence: 'forensic' },
  traps: [
    { pick: { isolate: 'sg' }, fails: 'cut' },
    { pick: { creds: 'swap' }, fails: 'credentials' },
    { pick: { creds: 'imdsv2' }, fails: 'credentials' },
    { pick: { evidence: 'stopped' }, fails: 'complete' },
    { pick: { evidence: 'local' }, fails: 'protected' },
    { pick: { isolate: 'terminate' }, fails: 'complete' },
  ],
  learnMore: [
    {
      title: L('Amazon EC2 セキュリティグループの接続の追跡', 'Amazon EC2 security group connection tracking'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSEC2/latest/UserGuide/security-group-connection-tracking.html', 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-connection-tracking.html'),
    },
    {
      title: L('IAM ロールの一時的なセキュリティ認証情報を取り消す', 'Revoke IAM role temporary security credentials'),
      url: L('https://docs.aws.amazon.com/ja_jp/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html'),
    },
    {
      title: L('侵害された可能性のある Amazon EC2 インスタンスの修復', 'Remediating a potentially compromised Amazon EC2 instance'),
      url: L('https://docs.aws.amazon.com/ja_jp/guardduty/latest/ug/compromised-ec2.html', 'https://docs.aws.amazon.com/guardduty/latest/ug/compromised-ec2.html'),
    },
    {
      title: L('Amazon EC2 インスタンスの状態変更', 'Amazon EC2 instance state changes'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html', 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html'),
    },
  ],
};
