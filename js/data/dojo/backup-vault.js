/** Backups that survive a compromised account. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const BV_ACCOUNT = { slot: 'vault', option: 'account' };
const BV_COMPLIANCE = { slot: 'lock', option: 'compliance' };
const BV_DELETED = L('削除された', 'Deleted');

const BV_EXPOSED = { p: 'exposed', r: 'exposed', x: 'exposed' };

export const scenario = {
  id: 'backup-vault',
  genre: 'resilience',
  level: 'associate',
  exams: ['scs-c03', 'soa-c03', 'sap-c03'],
  title: L('消せないバックアップを残す', 'Backups nobody can delete'),
  brief: L(
    '多くのチームが、AWS Organizations で管理されたアカウントでデータベースを動かしています。バックアップはチーム任せで、設定漏れがないかも、攻撃者に消されないかも分かりません。設定を忘れたチームがあっても、本番アカウントが乗っ取られても、データを復元できる仕組みを選んでください。',
    'Many teams run databases in accounts managed with AWS Organizations. Backups are left to each team, and nobody knows whether something is missing or whether an attacker could delete them. Choose a setup that can restore the data even if a team forgets its backups or a production account is taken over.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Storage Blog（英語）', 'AWS Storage Blog'),
    title: L('From fragmented to fortified: Motability Operations’ journey to a unified backup strategy with AWS', 'From fragmented to fortified: Motability Operations’ journey to a unified backup strategy with AWS'),
    url: L(
      'https://aws.amazon.com/blogs/storage/from-fragmented-to-fortified-motability-operations-journey-to-a-unified-backup-strategy-with-aws/',
      'https://aws.amazon.com/blogs/storage/from-fragmented-to-fortified-motability-operations-journey-to-a-unified-backup-strategy-with-aws/',
    ),
    note: L(
      '必須タグとバックアップポリシーによる一元管理と、専用アカウントの論理エアギャップボールトへコピーする構成を参考にしました。出来事と数値は当サイトの創作です。',
      'We took the central management with mandatory tags and backup policies, and the copies into a logically air-gapped vault in a dedicated account. The events and the numbers are our own.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'prod', kind: 'plain', label: L('本番アカウント', 'Production account'), short: L('本番', 'Production'), layers: [0, 2], lanes: [0, 1] },
    { id: 'safe', kind: 'plain', label: L('バックアップ専用アカウント', 'Dedicated backup account'), short: L('専用', 'Backup'), layers: [2, 2], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'db-old', layer: 0, lane: 0, glyph: 'database', label: L('以前からある DB', 'Existing DB'), short: L('以前から\nある DB', 'Existing\nDB'), zone: 'prod' },
    { id: 'db-new', layer: 0, lane: 1, glyph: 'database', label: L('新しい DB', 'New DB'), short: L('新しい\nDB', 'New\nDB'), zone: 'prod' },
    { id: 'intruder', layer: 1, lane: 0, glyph: 'attacker', label: L('攻撃者', 'Attacker'), short: L('攻撃者', 'Attacker'), zone: 'prod' },
    { id: 'plan-node', layer: 1, lane: 1, slot: 'plan', unit: 'p', zone: 'prod' },
    { id: 'vault-prod', layer: 2, lane: 0, slot: 'vault', unit: 'p', zone: 'prod' },
    { id: 'vault-region', layer: 2, lane: 1, slot: 'vault', unit: 'r', zone: 'prod' },
    { id: 'vault-safe', layer: 2, lane: 2, slot: 'vault', unit: 'x', zone: 'safe' },
    { id: 'lock-node', layer: 3, lane: 1, slot: 'lock', unit: 'k' },
    { id: 'backup-admin', layer: 3, lane: 2, glyph: 'users', label: L('バックアップの管理者', 'Backup administrator'), short: L('管理者', 'Backup\nadmin') },
  ],
  links: [
    { from: 'vault-prod', to: 'lock-node', style: 'aux', when: { slot: 'vault', option: 'same' } },
    { from: 'vault-region', to: 'lock-node', style: 'aux', when: { slot: 'vault', option: 'region' } },
    { from: 'vault-safe', to: 'lock-node', style: 'aux', when: BV_ACCOUNT },
  ],
  slots: [
    {
      id: 'plan',
      label: L('バックアップの取り方', 'How backups are made'),
      ask: L('各チームのデータベースのバックアップを、どう取りますか？', 'How are the databases of each team backed up?'),
      options: [
        {
          id: 'scripts',
          name: L('各チームがスクリプトを書いて定期実行', 'Each team schedules its own script'),
          short: L('チーム別\nスクリプト', 'Team\nscripts'),
          desc: L('チームごとにバックアップを取るスクリプトを用意し、決まった時刻に動かします。', 'Every team writes a script that takes backups and runs it on a schedule.'),
          glyph: 'function',
          attrs: { cost: 1, ops: 3 },
          units: { p: 'active' },
        },
        {
          id: 'plans',
          name: L('各チームが AWS Backup のプランを作成', 'Each team creates AWS Backup plans'),
          short: L('チーム別\nプラン', 'Team\nplans'),
          desc: L('チームごとに自分のアカウントでバックアッププランを作り、対象のリソースをタグで選びます。', 'Every team creates a backup plan in its own account and selects resources by tag.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 2 },
          units: { p: 'active' },
        },
        {
          id: 'org-policy',
          name: L('AWS Organizations のバックアップポリシーと必須タグ', 'AWS Organizations backup policy and mandatory tag'),
          short: L('組織の\nポリシー', 'Org\npolicy'),
          desc: L('管理チームが組織全体に同じプランを配ります。対象はタグで選び、タグのないデータベースは作成を拒否します。', 'A central team rolls out one plan to the organization. Resources are selected by tag, and creating a database without the tag is denied.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { p: 'active' },
        },
      ],
    },
    {
      id: 'vault',
      label: L('コピーの置き場所', 'Where copies live'),
      ask: L('バックアップを、どこに保管しますか？', 'Where are the backups kept?'),
      options: [
        {
          id: 'same',
          name: L('本番アカウントのボールト', 'Vault in the production account'),
          short: L('同じ\nアカウント', 'Same\naccount'),
          desc: L('データベースと同じアカウント、同じリージョンのバックアップボールトに保管します。', 'Backups stay in a backup vault in the same account and Region as the databases.'),
          glyph: 'backup',
          attrs: { cost: 0, ops: 0 },
          units: { p: 'active' },
        },
        {
          id: 'region',
          name: L('本番アカウントの別リージョンのボールト', 'Vault in another Region, production account'),
          short: L('別\nリージョン', 'Another\nRegion'),
          desc: L('同じアカウントのまま、別のリージョンのバックアップボールトにもコピーします。', 'Backups are also copied to a backup vault in another Region of the same account.'),
          glyph: 'backup',
          attrs: { crossRegion: true, cost: 2, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'account',
          name: L('バックアップ専用アカウントのボールト', 'Vault in a dedicated backup account'),
          short: L('専用\nアカウント', 'Backup\naccount'),
          desc: L('同じ組織に用意した専用のアカウントへコピーします。本番の担当者は、このアカウントの権限を持ちません。', 'Backups are copied to a dedicated account in the same organization. Production staff have no permissions there.'),
          glyph: 'account',
          attrs: { cost: 1, ops: 1 },
          units: { x: 'active' },
        },
      ],
    },
    {
      id: 'lock',
      label: L('削除の防ぎ方', 'Deletion control'),
      ask: L('保管したバックアップが消されるのを、どう防ぎますか？', 'How do you stop stored backups from being deleted?'),
      options: [
        {
          id: 'iam',
          name: L('IAM とボールトのアクセスポリシー', 'IAM and vault access policies'),
          short: L('アクセス\nポリシー', 'Access\npolicies'),
          desc: L('削除できる人をポリシーで絞り、一般の利用者には削除を拒否します。', 'Policies narrow down who may delete and deny deletion to ordinary users.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'governance',
          name: L('ボールトロックのガバナンスモード', 'Vault Lock in governance mode'),
          short: L('ガバナンス\nモード', 'Governance\nmode'),
          desc: L('ボールトをロックします。十分な IAM 権限を持つ人は、必要なときにロックを外せます。', 'The vault is locked. People with sufficient IAM permissions can remove the lock when needed.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { k: 'active' },
        },
        {
          id: 'compliance',
          name: L('ボールトロックのコンプライアンスモード', 'Vault Lock in compliance mode'),
          short: L('コンプライ\nアンス', 'Compliance\nmode'),
          desc: L('ボールトをロックします。設定時に決めた猶予期間は、すでに過ぎています。', 'The vault is locked. The grace time chosen at setup has already passed.'),
          glyph: 'shield',
          attrs: { cost: 0, ops: 0 },
          units: { k: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'backups', kind: 'request', label: L('バックアップ', 'Backups'), path: ['db-old', 'plan', 'vault'] },
    { id: 'fresh', kind: 'request', label: L('新しい DB のバックアップ', 'Backups of the new DB'), path: ['db-new', 'plan', 'vault'], base: 0 },
    { id: 'attack', kind: 'hostile', label: L('攻撃者の削除操作', 'Deletions by the attacker'), path: ['intruder', 'vault', 'lock'], base: 0 },
    { id: 'insider', kind: 'hostile', label: L('管理者権限での削除操作', 'Deletions with admin rights'), path: ['backup-admin', 'vault', 'lock'], base: 0 },
  ],
  requirements: [
    {
      id: 'covered',
      pillar: 'operations',
      text: L('チームが設定を忘れても、すべてのデータベースをバックアップする', 'Back up every database, even when a team forgets to set it up'),
      check: { event: 'forgotten', flow: 'fresh', step: 'overall', min: 0.99 },
      pass: L('新しいデータベースも、チームの作業を待たずにバックアップの対象になっていました。', 'The new database was covered without waiting for its team.'),
      fail: L('新しいデータベースのバックアップがなく、壊れたデータを復元できませんでした。', 'The new database had no backup, so the damaged data could not be restored.'),
    },
    {
      id: 'survive',
      pillar: 'security',
      text: L('本番アカウントの管理者権限を奪われても、バックアップが残る', 'Keep the backups when admin rights in production are stolen'),
      check: { event: 'takeover', flow: 'attack', step: 'overall', min: 0.99 },
      pass: L('攻撃者の削除操作はすべて止まり、バックアップは残りました。', 'Every deletion by the attacker was stopped and the backups remained.'),
      fail: L('本番のデータと一緒に、バックアップも消されました。', 'The backups were deleted along with the production data.'),
    },
    {
      id: 'isolated',
      pillar: 'reliability',
      text: L('乗っ取られたアカウントを使わずに復元できる', 'Restore without using the compromised account'),
      check: { event: 'takeover', slot: 'vault' },
      pass: L('バックアップは別のアカウントにあり、本番アカウントを切り離したまま復元できます。', 'The backups sit in another account and can be restored while the production account stays cut off.'),
      fail: L('バックアップが、乗っ取られたアカウントの中にしかありません。', 'The only backups are inside the compromised account.'),
    },
    {
      id: 'immutable',
      pillar: 'security',
      text: L('強い権限を持つ人でも、保持期間中はバックアップを消せない', 'Let nobody delete backups during retention, however privileged'),
      check: { event: 'admin-leak', flow: 'insider', step: 'overall', min: 0.99 },
      pass: L('管理者の権限を使っても、保持期間中のバックアップは消せませんでした。', 'Even administrator rights could not delete backups within their retention period.'),
      fail: L('管理者の権限で、保持期間中のバックアップが消されました。', 'Administrator rights were enough to delete backups within their retention period.'),
    },
  ],
  events: [
    {
      id: 'forgotten',
      icon: 'grow',
      title: L('新しい DB で、設定を忘れたチーム', 'A team forgets the backups of a new DB'),
      desc: L('あるチームが新しいデータベースを追加しましたが、バックアップのことは誰も気に留めていませんでした。1 か月後、誤った更新でそのデータが壊れました。', 'A team added a new database, and nobody gave any thought to its backups. A month later, a faulty update damaged its data.'),
      load: { fresh: 1 },
      rules: [
        {
          slot: 'plan',
          when: { option: 'scripts' },
          verdict: 'bad',
          pass: { fresh: 0 },
          why: L(
            'スクリプトは、書いたチームが対象にしたデータベースしか守りません。新しいデータベースは誰も追加せず、バックアップがないことにも気付けませんでした。',
            'A script only protects the databases its team put into it. Nobody added the new one, and nobody noticed that it had no backup.',
          ),
        },
        {
          slot: 'plan',
          when: { option: 'plans' },
          verdict: 'bad',
          pass: { fresh: 0 },
          why: L(
            'AWS Backup のプランが対象にするのは、選択の条件に合うリソースです。チームがタグを付け忘れたため、新しいデータベースは対象に入りませんでした。設定がチーム任せだと、漏れを防げません。',
            'An AWS Backup plan covers the resources that match its selection. The team forgot the tag, so the new database was never selected. As long as the setup is left to each team, gaps remain.',
          ),
        },
        {
          slot: 'plan',
          verdict: 'good',
          why: L(
            'バックアップポリシーは、組織の各アカウントに、変更できないバックアッププランとして適用されます。さらに、サービスコントロールポリシー（SCP）などで、タグのないデータベースの作成を拒否したので、付け忘れも起きませんでした。',
            'A backup policy appears in each account of the organization as a backup plan that the account cannot change. Policies such as a service control policy (SCP) also denied creating a database without the tag, so the tag could not be forgotten.',
          ),
        },
      ],
    },
    {
      id: 'takeover',
      icon: 'attack',
      title: L('本番アカウントの乗っ取り', 'The production account is taken over'),
      desc: L('攻撃者が本番アカウントの管理者権限を手に入れ、データを消したあと、バックアップも消そうとしています。', 'An attacker gains administrator rights in the production account, deletes the data and goes after the backups.'),
      load: { attack: 1 },
      rules: [
        {
          slot: 'vault',
          when: { option: 'account' },
          verdict: 'good',
          pass: { attack: 0 },
          why: L(
            'コピーは別のアカウントにあるので、本番アカウントの管理者権限では消せません。クロスアカウントのコピーは、アカウントの侵害や内部の脅威への備えになります。残ったコピーは、本番アカウントに頼らず、専用アカウントで復元できます。',
            'The copies sit in another account, so administrator rights in production cannot delete them. Cross-account copies protect against account compromise and insider threats. The surviving copies can be restored in the backup account, without relying on production.',
          ),
        },
        {
          slot: 'vault',
          when: BV_COMPLIANCE,
          verdict: 'bad',
          why: L(
            'バックアップは消されませんでしたが、乗っ取られたアカウントの中に残っています。通常のボールトのバックアップは、そのボールトがあるアカウントで復元するものなので、攻撃者がいるアカウントを使い続けることになります。',
            'The backups were not deleted, but they remain inside the compromised account. Backups in a standard vault are restored in the account that owns the vault, so you would have to keep working in the account the attacker is in.',
          ),
        },
        {
          slot: 'vault',
          when: { option: 'region' },
          verdict: 'bad',
          settled: { units: BV_EXPOSED, badge: BV_DELETED },
          why: L(
            '別リージョンへのコピーは、リージョンの障害や、離れた場所に保管する要件への備えです。アカウントは同じなので、奪われた管理者権限は、別リージョンのボールトにも及びました。',
            'A copy in another Region protects against a Regional failure or meets a rule to store data far away. The account is the same, so the stolen administrator rights reached the vault in the other Region too.',
          ),
        },
        {
          slot: 'vault',
          verdict: 'bad',
          settled: { units: BV_EXPOSED, badge: BV_DELETED },
          why: L(
            '本番のデータとバックアップが同じアカウントにあるため、1 つの管理者権限で両方とも消されました。本番の管理とバックアップの管理は、アカウントを分けて境界を作ります。',
            'The production data and the backups were in one account, so one set of administrator rights deleted both. Separate production from backup administration with an account boundary.',
          ),
        },
        { slot: 'lock', when: BV_ACCOUNT },
        {
          slot: 'lock',
          when: { option: 'iam' },
          verdict: 'bad',
          why: L(
            'ポリシーは、誰に何を許すかを決めるだけです。管理者権限を奪われると、ポリシー自体を書き換えられるため、削除を止められませんでした。',
            'Policies only define who may do what. With stolen administrator rights the policies themselves can be rewritten, so they did not stop the deletion.',
          ),
        },
        {
          slot: 'lock',
          when: { option: 'governance' },
          verdict: 'bad',
          why: L(
            'ガバナンスモードのロックは、十分な IAM 権限があれば外せます。攻撃者は奪った管理者権限でロックを外し、バックアップを消しました。',
            'A governance mode lock can be removed with sufficient IAM permissions. The attacker used the stolen administrator rights to remove the lock and then deleted the backups.',
          ),
        },
        {
          slot: 'lock',
          verdict: 'good',
          pass: { attack: 0 },
          why: L(
            '猶予期間が過ぎたコンプライアンスモードのロックは、どの利用者にも、AWS にも外せません。攻撃者の削除操作は拒否されました。',
            'Once its grace time has passed, a compliance mode lock cannot be removed by any user or by AWS. The deletions by the attacker were denied.',
          ),
        },
      ],
    },
    {
      id: 'admin-leak',
      icon: 'leak',
      title: L('バックアップ管理者の権限が悪用される', 'Backup administrator rights are abused'),
      desc: L('今度は、バックアップを管理する担当者の認証情報が漏れました。ボールトの設定を変えられる、強い権限です。', 'This time the credentials of a backup administrator leak. They carry strong rights, including changes to the vault settings.'),
      load: { insider: 1 },
      rules: [
        {
          slot: 'vault',
          when: { not: BV_COMPLIANCE },
          settled: { units: BV_EXPOSED, badge: BV_DELETED },
        },
        {
          slot: 'lock',
          when: { option: 'iam' },
          verdict: 'bad',
          why: L(
            '削除を許された管理者の権限が使われたので、ポリシーでは止められませんでした。アカウントを分けても、そのアカウントの管理者による削除は防げません。',
            'The rights of an administrator who is allowed to delete were used, so policies did not stop it. A separate account does not protect against its own administrators.',
          ),
        },
        {
          slot: 'lock',
          when: { option: 'governance' },
          verdict: 'bad',
          why: L(
            'ガバナンスモードは、権限のある管理者がロックを外せるモードです。柔軟に運用できる反面、その管理者の権限が悪用されると、バックアップを守れません。',
            'Governance mode lets authorized administrators remove the lock. That is flexible, but it does not protect the backups when those administrator rights are abused.',
          ),
        },
        {
          slot: 'lock',
          verdict: 'good',
          pass: { insider: 0 },
          why: L(
            'コンプライアンスモードでは、猶予期間が過ぎると、ルートユーザーでも保持期間中のバックアップを消せません。設定を誤っても戻せないため、保持期間は猶予期間のうちに確かめます。論理エアギャップボールトには、このモードのロックが必ず付いています。',
            'In compliance mode, once the grace time has passed, not even the root user can delete backups within their retention period. A mistake cannot be undone either, so verify the retention settings during the grace time. A logically air-gapped vault always comes with a lock in this mode.',
          ),
        },
      ],
    },
  ],
  solution: { plan: 'org-policy', vault: 'account', lock: 'compliance' },
  traps: [
    { pick: { plan: 'scripts' }, fails: 'covered' },
    { pick: { plan: 'plans' }, fails: 'covered' },
    { pick: { vault: 'same' }, fails: 'isolated' },
    { pick: { vault: 'region' }, fails: 'isolated' },
    { pick: { lock: 'governance' }, fails: 'immutable' },
    { pick: { lock: 'iam' }, fails: 'immutable' },
    { pick: { vault: 'region', lock: 'governance' }, fails: 'survive' },
  ],
  learnMore: [
    {
      title: L('AWS Backup ボールトロック', 'AWS Backup Vault Lock'),
      url: L('https://docs.aws.amazon.com/ja_jp/aws-backup/latest/devguide/vault-lock.html', 'https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html'),
    },
    {
      title: L('論理エアギャップボールト', 'Logically air-gapped vault'),
      url: L('https://docs.aws.amazon.com/ja_jp/aws-backup/latest/devguide/logicallyairgappedvault.html', 'https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html'),
    },
    {
      title: L('AWS アカウント間でのバックアップコピーの作成', 'Creating backup copies across AWS accounts'),
      url: L('https://docs.aws.amazon.com/ja_jp/aws-backup/latest/devguide/create-cross-account-backup.html', 'https://docs.aws.amazon.com/aws-backup/latest/devguide/create-cross-account-backup.html'),
    },
    {
      title: L('バックアップポリシー（AWS Organizations）', 'Backup policies (AWS Organizations)'),
      url: L('https://docs.aws.amazon.com/ja_jp/organizations/latest/userguide/orgs_manage_policies_backup.html', 'https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_backup.html'),
    },
  ],
};
