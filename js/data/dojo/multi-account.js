/** Development and production in separate AWS accounts. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const MA_MEMBERS = { slot: 'env', option: 'member-accounts' };
const MA_ONE_ACCOUNT = { slot: 'env', option: ['tags', 'vpcs'] };

/** A developer's delete reaches production: the database is gone and the service stops. */
const MA_DELETED = {
  impact: { nodes: { data: 'exposed' } },
  settled: { pass: { use: 0 }, nodes: { data: 'down' }, badge: { p: L('サービス停止', 'Service down') } },
};
const MA_ABUSED = { nodes: { region: 'exposed' } };

export const scenario = {
  id: 'multi-account',
  genre: 'security',
  level: 'foundational',
  exams: ['clf-c02', 'scs-c03', 'sap-c03'],
  title: L('開発と本番を分けるアカウント設計', 'Keeping development and production apart'),
  brief: L(
    'あるサービスの開発環境と本番環境が、1 つの AWS アカウントに同居しています。開発者は、リソースを自由に作成・削除できる権限で作業しています。操作ミスが本番に及ばず、認証情報が盗まれても被害と監査ログを守れる構成を選んでください。',
    'The development and production environments of a service share one AWS account. Developers work with permissions to create and delete resources freely. Choose a design in which a mistake cannot reach production and which limits the damage and protects the audit log when a credential is stolen.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS ホワイトペーパー（英語）', 'AWS Whitepaper'),
    title: L('Design principles for your multi-account strategy', 'Design principles for your multi-account strategy'),
    url: L('https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/design-principles-for-your-multi-account-strategy.html', 'https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/design-principles-for-your-multi-account-strategy.html'),
    note: L(
      '「本番とそれ以外を分ける」「管理アカウントにワークロードを置かない」という設計原則をもとにしています。監査ログの部分は AWS CloudTrail のドキュメントで補い、出来事は当サイトで作りました。',
      'Based on two of its design principles: separate production from non-production, and keep workloads out of the management account. The audit log part draws on the AWS CloudTrail documentation, and the events are ours.',
    ),
  },
  layers: 3,
  zones: [],
  nodes: [
    { id: 'devs', layer: 0, lane: 0, glyph: 'users', label: L('開発者', 'Developers') },
    { id: 'customers', layer: 0, lane: 1, glyph: 'users', label: L('サービスの利用者', 'Customers of the service'), short: L('利用者', 'Customers') },
    { id: 'thief', layer: 0, lane: 2, glyph: 'attacker', label: L('盗んだ認証情報を使う攻撃者', 'Attacker with a stolen credential'), short: L('攻撃者', 'Attacker') },
    { id: 'env-dev', layer: 1, lane: 0, slot: 'env', unit: 'd' },
    { id: 'env-prod', layer: 1, lane: 1, slot: 'env', unit: 'p' },
    { id: 'limit', layer: 1, lane: 2, slot: 'guard', unit: 'g' },
    { id: 'trail', layer: 2, lane: 0, slot: 'log', unit: 'l' },
    { id: 'data', layer: 2, lane: 1, glyph: 'database', label: L('本番のデータベース', 'Production database'), short: L('本番の\nデータベース', 'Production\ndatabase') },
    { id: 'region', layer: 2, lane: 2, glyph: 'compute', label: L('使っていないリージョン', 'Region not in use'), short: L('使わない\nリージョン', 'Unused\nRegion') },
  ],
  links: [
    { from: 'limit', to: 'env-prod', style: 'aux' },
  ],
  slots: [
    {
      id: 'env',
      label: L('環境の分け方', 'Separating environments'),
      ask: L('開発環境と本番環境を、どう分けますか？', 'How do you separate development from production?'),
      options: [
        {
          id: 'tags',
          name: L('1 つのアカウントでタグを付けて区別', 'One account, told apart by tags'),
          short: L('同じ\nアカウント', 'Same\naccount'),
          unitShort: { d: L('開発\n（タグ）', 'Dev\n(tag)'), p: L('本番\n（タグ）', 'Prod\n(tag)') },
          desc: L('今のアカウントを使い続け、リソースに「開発」「本番」のタグを付けます。', 'You keep the current account and tag each resource as development or production.'),
          glyph: 'account',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active', p: 'active' },
          serve: { use: ['p'], mistake: ['p'], record: ['p'] },
        },
        {
          id: 'vpcs',
          name: L('1 つのアカウントで VPC を分ける', 'One account, a VPC for each'),
          short: L('VPC を\n分ける', 'Separate\nVPCs'),
          unitShort: { d: L('開発\nVPC', 'Dev\nVPC'), p: L('本番\nVPC', 'Prod\nVPC') },
          desc: L('今のアカウントの中に、開発用と本番用の仮想ネットワーク（VPC）を別々に作ります。', 'You create separate virtual networks (VPCs) for development and production inside the current account.'),
          glyph: 'network',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active', p: 'active' },
          serve: { use: ['p'], mistake: ['p'], record: ['p'] },
        },
        {
          id: 'prod-in-mgmt',
          name: L('開発だけを新しいアカウントへ移す', 'Move development to a new account'),
          short: L('開発だけ\n別アカウント', 'Dev moved\nout'),
          unitShort: { d: L('開発\nアカウント', 'Dev\naccount'), p: L('本番（管理\nアカウント）', 'Prod (mgmt\naccount)') },
          desc: L('今のアカウントで AWS Organizations の組織を作り、本番はそのまま残します。開発用のメンバーアカウントを追加します。', 'You create an organization in AWS Organizations from the current account and leave production there. A member account is added for development.'),
          glyph: 'account',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active', p: 'active' },
          serve: { use: ['p'], mistake: ['d'], record: ['p'] },
        },
        {
          id: 'member-accounts',
          name: L('開発と本番を別々のメンバーアカウントへ', 'A member account for each environment'),
          short: L('メンバー\nアカウント', 'Member\naccounts'),
          unitShort: { d: L('開発\nアカウント', 'Dev\naccount'), p: L('本番\nアカウント', 'Prod\naccount') },
          desc: L('AWS Organizations で組織を作り、開発用と本番用のメンバーアカウントを分けます。管理アカウントにはサービスを置きません。', 'You create an organization in AWS Organizations with separate member accounts for development and production. The management account runs no part of the service.'),
          glyph: 'account',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'active', p: 'active' },
          serve: { use: ['p'], mistake: ['d'], record: ['p'] },
        },
      ],
    },
    {
      id: 'guard',
      label: L('権限の歯止め', 'Limit on permissions'),
      ask: L('使わないリージョンでの操作を、何で制限しますか？', 'What limits actions in Regions you do not use?'),
      options: [
        {
          id: 'iam',
          name: L('IAM ポリシー', 'IAM policies'),
          short: L('IAM\nポリシー', 'IAM\npolicies'),
          desc: L('各アカウントの管理者が、ユーザーやロールに、使わないリージョンを拒否するポリシーを付けます。', 'The administrators of each account attach a policy that denies unused Regions to users and roles.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 2 },
          units: { g: 'active' },
        },
        {
          id: 'config',
          name: L('AWS Config ルール', 'AWS Config rules'),
          short: L('AWS Config\nルール', 'AWS Config\nrules'),
          desc: L('作成されたリソースの設定が、決めたルールに合っているかを評価し、合わないものを示します。', 'Evaluates whether deployed resources follow the rules you set and flags those that do not.'),
          glyph: 'config',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'scp',
          name: L('サービスコントロールポリシー（SCP）', 'Service control policy (SCP)'),
          short: L('SCP', 'SCP'),
          desc: L('AWS Organizations のポリシーで、使わないリージョンでの操作を組織として拒否します。', 'A policy in AWS Organizations denies actions in unused Regions for the organization.'),
          glyph: 'shield',
          attrs: { managed: true, cost: 0, ops: 0 },
          units: { g: 'active' },
        },
      ],
    },
    {
      id: 'log',
      label: L('監査ログ', 'Audit log'),
      ask: L('誰が何をしたかの記録を、どこに残しますか？', 'Where do you keep the record of who did what?'),
      options: [
        {
          id: 'history',
          name: L('CloudTrail のイベント履歴', 'CloudTrail event history'),
          short: L('イベント\n履歴', 'Event\nhistory'),
          desc: L('最初から使える履歴画面で、必要なときに操作を検索します。追加の設定はしません。', 'You search for actions in the history that is available from the start. Nothing is configured.'),
          glyph: 'report',
          attrs: { managed: true, cost: 0, ops: 1 },
          units: { l: 'active' },
        },
        {
          id: 'same-account',
          name: L('同じアカウントの S3 バケット', 'An S3 bucket in the same account'),
          short: L('同じ\nアカウント', 'Same\naccount'),
          desc: L('本番のアカウントで CloudTrail の証跡を作り、同じアカウントの S3 バケットに保存し続けます。', 'You create a CloudTrail trail in the production account and keep the logs in an S3 bucket of that account.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 1 },
          units: { l: 'active' },
        },
        {
          id: 'org-trail',
          name: L('ログ専用アカウントの S3 バケット', 'An S3 bucket in a dedicated log account'),
          short: L('ログ専用\nアカウント', 'Log\naccount'),
          desc: L('組織の管理アカウントで「組織の証跡」を作り、ログ専用アカウントの S3 バケットに保存し続けます。', 'You create an organization trail from the management account and keep the logs in an S3 bucket of a dedicated log account.'),
          glyph: 'storage',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { l: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'use', kind: 'request', label: L('利用者のリクエスト', 'Customer requests'), path: ['customers', 'env', 'data'] },
    { id: 'mistake', kind: 'hostile', label: L('誤った削除', 'Mistaken deletes'), path: ['devs', 'env', 'data'], base: 0 },
    { id: 'abuse', kind: 'hostile', label: L('盗まれた認証情報での操作', 'Actions with the stolen credential'), path: ['thief', 'guard', 'region'], base: 0 },
    { id: 'record', kind: 'request', label: L('操作の記録', 'Activity records'), path: ['env', 'log'], base: 0.3, count: false },
  ],
  requirements: [
    {
      id: 'mistake',
      pillar: 'reliability',
      text: L('開発者の操作ミスで本番のサービスが止まらない', 'A developer\'s mistake does not stop the production service'),
      check: { event: 'mistake', flow: 'use', min: 0.99 },
      pass: L('誤った削除は開発環境の中にとどまり、本番のサービスは動き続けました。', 'The mistaken delete stayed inside development, and production kept running.'),
      fail: L('開発者の操作が本番のデータベースに届き、サービスが止まりました。', 'The developer\'s action reached the production database and the service stopped.'),
    },
    {
      id: 'limit',
      pillar: 'security',
      text: L('管理者の認証情報が盗まれても、使わないリージョンでは何もさせない', 'Even with a stolen administrator credential, nothing can be done in unused Regions'),
      check: { event: 'stolen', flow: 'abuse', min: 0.99 },
      pass: L('使わないリージョンでの操作は、管理者の権限でも拒否されました。', 'Actions in unused Regions were denied, administrator or not.'),
      fail: L('使わないリージョンで、攻撃者がサーバーを起動できました。', 'The attacker could launch servers in an unused Region.'),
    },
    {
      id: 'audit',
      pillar: 'security',
      text: L('本番の管理者でも止められない監査ログを、長期間残す', 'Keep a long-term audit log that not even a production administrator can stop'),
      check: { event: 'stolen', flow: 'record', min: 0.99 },
      pass: L('攻撃者は監査ログを止められず、4 か月前の侵入までさかのぼれました。', 'The attacker could not stop the audit log, and it reached back to the break-in four months earlier.'),
      fail: L('調査に必要な記録がそろいませんでした。', 'The records needed for the investigation were incomplete.'),
    },
    {
      id: 'billing',
      pillar: 'cost',
      text: L('開発と本番の費用を、アカウント単位で分けて把握する', 'See the costs of development and production separately, by account'),
      check: { when: { slot: 'env', option: ['prod-in-mgmt', 'member-accounts'] }, blame: 'env' },
      provenBy: 'mistake',
      pass: L('費用はアカウントごとに集計されるので、開発と本番の費用がそのまま分かれます。', 'Costs are tracked per account, so development and production are separated from the start.'),
      fail: L('1 つのアカウントに同居していると、アカウント単位では費用を分けられません。', 'While both share one account, costs cannot be separated by account.'),
    },
  ],
  events: [
    {
      id: 'mistake',
      icon: 'crash',
      title: L('開発者がデータベースを誤って削除', 'A developer deletes a database by mistake'),
      desc: L('検証が終わったデータベースを片付けるつもりで、名前のよく似た本番のデータベースを削除しようとしました。', 'Cleaning up after a test, a developer tries to delete the production database, whose name looks almost the same.'),
      impact: { load: { mistake: 0.5 } },
      rules: [
        {
          slot: 'env',
          when: { option: ['prod-in-mgmt', 'member-accounts'] },
          verdict: 'good',
          pass: { mistake: 0 },
          why: L(
            'AWS アカウントは強い分離の境界です。明示的に許可しない限り、開発アカウントの権限で本番アカウントのリソースは操作できません。誤った削除は本番に届きませんでした。',
            'An AWS account is a strong isolation boundary. Unless you deliberately allow it, permissions in the development account do not work on resources in the production account. The mistaken delete never reached production.',
          ),
        },
        {
          slot: 'env',
          when: { option: 'vpcs' },
          verdict: 'bad',
          ...MA_DELETED,
          why: L(
            'VPC が分けるのはネットワークです。リソースを削除できるかどうかは IAM の権限で決まり、同じアカウントの権限は両方の VPC のリソースに及びます。そのため、本番のデータベースを削除できてしまいました。',
            'A VPC separates networks. Whether someone may delete a resource is decided by IAM permissions, and permissions in one account cover the resources of both VPCs. The production database could therefore be deleted.',
          ),
        },
        {
          slot: 'env',
          verdict: 'bad',
          ...MA_DELETED,
          why: L(
            'タグを付けただけでは、操作は制限されません。タグを条件にした IAM ポリシーで制限はできますが、ポリシーとタグ付けに漏れがあれば、同じアカウントの本番のリソースに届きます。',
            'Tagging alone restricts nothing. IAM policies can use tags as conditions, but any gap in the policies or the tagging leaves production resources in the same account within reach.',
          ),
        },
      ],
    },
    {
      id: 'stolen',
      icon: 'leak',
      title: L('本番の管理者の認証情報が盗まれる', 'A production administrator\'s credential is stolen'),
      desc: L('攻撃者が、使っていないリージョンで大量のサーバーを起動し、監査ログも止めようとしています。調査すると、最初の侵入は 4 か月前でした。', 'The attacker tries to launch many servers in a Region you do not use, and to switch off the audit log. The investigation shows that the first break-in was four months ago.'),
      load: { abuse: 0.5 },
      rules: [
        {
          slot: 'guard',
          when: { all: [{ option: 'scp' }, MA_MEMBERS] },
          verdict: 'good',
          pass: { abuse: 0 },
          why: L(
            'SCP は、メンバーアカウントで使える権限の上限を決めます。管理者やルートユーザーでも上限は超えられません。SCP 自体は権限を与えないので、必要な操作は別に IAM ポリシーで許可します。',
            'An SCP sets the maximum permissions available in member accounts. Not even an administrator or the root user can exceed it. An SCP grants nothing itself, so the actions people need are still allowed through IAM policies.',
          ),
        },
        {
          slot: 'guard',
          when: { all: [{ option: 'scp' }, MA_ONE_ACCOUNT] },
          blame: 'env',
          verdict: 'bad',
          ...MA_ABUSED,
          why: L(
            '組織を作ったアカウントは管理アカウントになり、SCP は管理アカウントのユーザーやロールには効きません。今のアカウントで組織を作って SCP を設定しても、そこにいる攻撃者は制限されませんでした。',
            'The account that creates an organization becomes its management account, and SCPs do not affect users or roles there. Creating an organization from the current account and adding an SCP did not restrict the attacker in it.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'scp' },
          blame: 'env',
          verdict: 'bad',
          ...MA_ABUSED,
          why: L(
            'SCP は管理アカウントのユーザーやロールには効きません。本番を管理アカウントに残したため、盗まれた認証情報での操作を制限できませんでした。サービスはメンバーアカウントに置きます。',
            'SCPs do not affect users or roles in the management account. Production stayed in that account, so actions with the stolen credential were not restricted. Run the service in a member account.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'config' },
          verdict: 'bad',
          ...MA_ABUSED,
          why: L(
            'AWS Config ルールは、リソースがルールに合っているかを評価して知らせる、発見のための仕組みです。操作そのものは拒否しないので、サーバーは起動されました。',
            'AWS Config rules evaluate resources against your rules and report the result: they detect. They do not deny the action itself, so the servers were launched.',
          ),
        },
        {
          slot: 'guard',
          verdict: 'bad',
          ...MA_ABUSED,
          why: L(
            'IAM ポリシーでもリージョンは制限できます。しかし盗まれたのは管理者の認証情報なので、攻撃者は同じアカウントの IAM ポリシーを外してから操作できました。アカウントの外から上限を決める仕組みが必要です。',
            'IAM policies can restrict Regions too. The stolen credential belongs to an administrator, though, so the attacker could remove the policy in that account first. The limit has to be set from outside the account.',
          ),
        },
        {
          slot: 'log',
          when: { all: [{ option: 'org-trail' }, MA_MEMBERS] },
          verdict: 'good',
          why: L(
            '組織の証跡は全アカウントの操作を記録し、メンバーアカウントからは停止も変更もできません。ログの保存先も別のアカウントなので、本番の認証情報では記録を消せませんでした。',
            'An organization trail records activity in every account, and member accounts can neither stop nor change it. The logs also live in a different account, so the production credential could not erase them.',
          ),
        },
        {
          slot: 'log',
          when: { option: 'org-trail' },
          blame: 'env',
          verdict: 'bad',
          pass: { record: 0.5 },
          badge: L('記録が停止', 'Logging stopped'),
          why: L(
            '組織の証跡は、組織を作った管理アカウントから停止や変更ができます。この構成では本番がその管理アカウントにあるため、攻撃者は証跡を止められました。別のアカウントに届いていたログは残りますが、その後の操作は記録されません。',
            'An organization trail can be stopped and changed from the management account, the one that created the organization. In this design production runs in that very account, so the attacker could stop the trail. Logs already delivered to the other account remain, but later actions are not recorded.',
          ),
        },
        {
          slot: 'log',
          when: { option: 'history' },
          verdict: 'bad',
          pass: { record: 0.6 },
          badge: L('90 日分だけ', 'Only 90 days'),
          why: L(
            'イベント履歴は攻撃者にも変更できませんが、見られるのは過去 90 日間の管理イベントだけです。4 か月前の侵入の記録は残っていませんでした。長く残すには証跡を作ります。',
            'Not even the attacker can change the event history, but it shows only the management events of the past 90 days. Nothing was left of the break-in four months ago. A longer record takes a trail.',
          ),
        },
        {
          slot: 'log',
          verdict: 'bad',
          pass: { record: 0 },
          badge: L('停止・削除', 'Stopped, deleted'),
          why: L(
            '証跡もログのバケットも本番のアカウントの中にあるため、盗まれた管理者の権限で、証跡を止めてログを消すことができました。記録は、本番の権限が及ばない場所に置きます。',
            'Both the trail and the log bucket are inside the production account, so the stolen administrator permissions were enough to stop the trail and delete the logs. Keep the record where production permissions do not reach.',
          ),
        },
      ],
    },
  ],
  solution: { env: 'member-accounts', guard: 'scp', log: 'org-trail' },
  traps: [
    { pick: { env: 'tags' }, fails: 'mistake' },
    { pick: { env: 'vpcs' }, fails: 'mistake' },
    { pick: { env: 'prod-in-mgmt' }, fails: 'limit' },
    { pick: { guard: 'iam' }, fails: 'limit' },
    { pick: { guard: 'config' }, fails: 'limit' },
    { pick: { log: 'history' }, fails: 'audit' },
    { pick: { log: 'same-account' }, fails: 'audit' },
  ],
  learnMore: [
    {
      title: L('サービスコントロールポリシー（SCP）', 'Service control policies (SCPs)'),
      url: L('https://docs.aws.amazon.com/ja_jp/organizations/latest/userguide/orgs_manage_policies_scps.html', 'https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html'),
    },
    {
      title: L('管理アカウントのベストプラクティス', 'Best practices for the management account'),
      url: L('https://docs.aws.amazon.com/ja_jp/organizations/latest/userguide/orgs_best-practices_mgmt-acct.html', 'https://docs.aws.amazon.com/organizations/latest/userguide/orgs_best-practices_mgmt-acct.html'),
    },
    {
      title: L('組織の証跡の作成', 'Creating a trail for an organization'),
      url: L('https://docs.aws.amazon.com/ja_jp/awscloudtrail/latest/userguide/creating-trail-organization.html', 'https://docs.aws.amazon.com/awscloudtrail/latest/userguide/creating-trail-organization.html'),
    },
  ],
};
