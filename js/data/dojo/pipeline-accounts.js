/** One pipeline that deploys into other AWS accounts. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const PA_SHARED_KEY = { slot: 'lock', option: 'cmk-shared' };
/** Nothing can be deployed while the production account cannot decrypt the build. */
const PA_LOCKED_OUT = { slot: 'access', when: { not: PA_SHARED_KEY } };

export const scenario = {
  id: 'pipeline-accounts',
  genre: 'ops',
  level: 'professional',
  exams: ['dop-c02', 'scs-c03', 'sap-c03'],
  title: L('1 つのパイプラインから複数アカウントへ届ける', 'One pipeline that delivers to several accounts'),
  brief: L(
    'CI/CD 専用の AWS アカウントに AWS CodePipeline のパイプラインと検証環境を置き、国ごとに分けた 2 つの本番アカウントへアプリを届けます。検証に合格したものを夜間でも自動で本番へ反映でき、CI/CD アカウントの一部が攻撃者に取られても、本番を勝手に操作されない構成を選んでください。',
    'An AWS CodePipeline pipeline and a test environment sit in a dedicated CI/CD account and deliver an application to two production accounts, one per country. Whatever passes the tests should reach production automatically, even at night. And if an attacker gets hold of part of the CI/CD account, they must not be able to do as they like in production.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS DevOps Blog（英語）', 'AWS DevOps Blog'),
    title: L('Building a cross-account CI/CD pipeline for single-tenant SaaS solutions', 'Building a cross-account CI/CD pipeline for single-tenant SaaS solutions'),
    url: L(
      'https://aws.amazon.com/blogs/devops/cross-account-ci-cd-pipeline-single-tenant-saas/',
      'https://aws.amazon.com/blogs/devops/cross-account-ci-cd-pipeline-single-tenant-saas/',
    ),
    note: L(
      'ツール用アカウントのパイプラインから、ロールの引き受けとカスタマーマネージドキーを使って顧客ごとのアカウントへ届ける構成を参考にしました。ここでは国ごとの本番アカウントに置き換えています。会社の設定と出来事は当サイトの創作です。',
      'The article delivers from a pipeline in a tooling account to one account per customer, using assumed roles and a customer managed key. Here the targets are production accounts per country instead. The company and the events are ours.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'ci', kind: 'plain', label: L('CI/CD アカウント', 'CI/CD account'), short: L('CI/CD', 'CI/CD'), layers: [1, 2], lanes: [0, 1] },
    { id: 'prod', kind: 'plain', label: L('本番アカウント（国ごと）', 'Production accounts (per country)'), short: L('本番', 'Production'), layers: [3, 4], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'devs', layer: 0, lane: 1, glyph: 'users', label: L('開発チーム', 'Development team'), short: L('開発\nチーム', 'Dev\nteam') },
    { id: 'intruder', layer: 0, lane: 2, glyph: 'attacker', label: L('攻撃者', 'Attacker') },
    { id: 'pipe', layer: 1, lane: 1, glyph: 'workflow', label: L('AWS CodePipeline', 'AWS CodePipeline'), short: L('Code\nPipeline', 'Code\nPipeline'), zone: 'ci' },
    { id: 'build-node', layer: 2, lane: 0, slot: 'build', unit: 'b', zone: 'ci' },
    { id: 'lock-node', layer: 2, lane: 1, slot: 'lock', unit: 'k', zone: 'ci' },
    { id: 'test-env', layer: 1, lane: 0, glyph: 'container', label: L('検証環境', 'Test environment'), short: L('検証環境', 'Test env'), zone: 'ci' },
    { id: 'access-node', layer: 3, lane: 1, slot: 'access', unit: 'r', zone: 'prod' },
    { id: 'prod-a', layer: 4, lane: 0, glyph: 'account', label: L('A 国の本番アカウント', 'Production account, country A'), short: L('A 国の\n本番', 'Country A\nprod'), zone: 'prod' },
    { id: 'prod-b', layer: 4, lane: 2, glyph: 'account', label: L('B 国の本番アカウント', 'Production account, country B'), short: L('B 国の\n本番', 'Country B\nprod'), zone: 'prod' },
  ],
  links: [
    { from: 'build-node', to: 'test-env', style: 'aux' },
  ],
  slots: [
    {
      id: 'build',
      label: L('本番へ渡すもの', 'What goes to production'),
      ask: L('検証に合格したあと、本番へ何を届けますか？', 'After the tests pass, what is delivered to production?'),
      options: [
        {
          id: 'branch',
          name: L('本番用ブランチからビルドしたもの', 'A build from the production branch'),
          short: L('本番用\nブランチ', 'Production\nbranch'),
          desc: L('環境ごとにブランチを分けます。合格したら本番用ブランチへマージし、そこからビルドします。', 'Each environment has its own branch. After the tests, the change is merged into the production branch and built from there.'),
          glyph: 'container',
          attrs: { cost: 1, ops: 1 },
          units: { b: 'active' },
        },
        {
          id: 'same-commit',
          name: L('同じコミットから本番用にビルドしたもの', 'A production build from the same commit'),
          short: L('同じコミット\nでビルド', 'Build same\ncommit'),
          desc: L('検証したときと同じコミットのソースを、本番用の設定でもう一度ビルドします。', 'The source of the tested commit is built once more, with the settings for production.'),
          glyph: 'container',
          attrs: { cost: 1, ops: 0 },
          units: { b: 'active' },
        },
        {
          id: 'once',
          name: L('検証で使ったビルドの成果物', 'The build output used in the tests'),
          short: L('検証した\n成果物', 'Tested\noutput'),
          desc: L('ビルドは最初の 1 回だけです。環境ごとに違う設定は成果物の外に置き、デプロイのときに渡します。', 'The build runs once, at the start. Settings that differ per environment live outside the output and are passed in at deployment.'),
          glyph: 'container',
          attrs: { cost: 0, ops: 0 },
          units: { b: 'active' },
        },
      ],
    },
    {
      id: 'lock',
      label: L('成果物の暗号化キー', 'Key for the build output'),
      ask: L('成果物を置く S3 バケットの暗号化に、どの KMS キーを使いますか？（バケットポリシーは設定済み）', 'Which KMS key encrypts the S3 bucket with the build output? (The bucket policy is already in place.)'),
      options: [
        {
          id: 'aws-managed',
          name: L('AWS マネージドキー（aws/s3）', 'The AWS managed key (aws/s3)'),
          short: L('AWS\nマネージド', 'AWS\nmanaged'),
          desc: L('CodePipeline が既定で使うキーです。復号は、本番側の IAM ポリシーで許可します。', 'The key CodePipeline uses by default. The IAM policy in production allows decryption.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 0 },
          units: { k: 'active' },
        },
        {
          id: 'cmk-shared',
          name: L('カスタマーマネージドキー（キーポリシーで本番側も許可）', 'A customer managed key (key policy also allows production)'),
          short: L('自社キー＋\n本番を許可', 'Own key,\nshared'),
          desc: L('自社で作ったキーです。キーポリシーと本番側の IAM ポリシーの両方で、復号を許可します。', 'A key you create. Both the key policy and the IAM policy in production allow decryption.'),
          glyph: 'key',
          attrs: { cost: 1, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'cmk-own',
          name: L('カスタマーマネージドキー（キーポリシーは CI/CD アカウントだけを許可）', 'A customer managed key (key policy allows only the CI/CD account)'),
          short: L('自社キー\nのみ', 'Own key,\nprivate'),
          desc: L('自社で作ったキーです。復号は、本番側の IAM ポリシーで許可します。', 'A key you create. The IAM policy in production allows decryption.'),
          glyph: 'key',
          attrs: { cost: 1, ops: 1 },
          units: { k: 'active' },
        },
      ],
    },
    {
      id: 'access',
      label: L('本番を操作する権限', 'Access to production'),
      ask: L('本番アカウントへのデプロイを、どの権限で行いますか？', 'What access is used to deploy into the production account?'),
      options: [
        {
          id: 'stored-key',
          name: L('本番の IAM ユーザーのアクセスキー', 'Access key of an IAM user in production'),
          short: L('アクセス\nキー', 'Access\nkey'),
          desc: L('デプロイに必要な権限だけを持つ IAM ユーザーを各本番アカウントに作り、アクセスキーを CI/CD の設定に登録します。', 'An IAM user in each production account gets only the permissions needed to deploy, and the access keys are stored in the CI/CD settings.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'pipeline-role',
          name: L('パイプラインのロールを信頼する、デプロイ用のロール', 'Deployment role that trusts the pipeline\'s role'),
          short: L('デプロイ用\nのロール', 'Deploy\nrole'),
          desc: L('各本番アカウントに IAM ロールを作ります。信頼するのはパイプラインのサービスロールで、許可はこのアプリのデプロイです。', 'An IAM role in each production account. It trusts the service role of the pipeline and allows the deployment of this application.'),
          glyph: 'account',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'admin-role',
          name: L('CI/CD アカウントを信頼する、管理者権限のロール', 'Administrator role that trusts the CI/CD account'),
          short: L('管理者の\nロール', 'Admin\nrole'),
          desc: L('各本番アカウントに IAM ロールを作ります。信頼するのは CI/CD アカウント全体で、許可は管理者権限です。', 'An IAM role in each production account. It trusts the whole CI/CD account and has administrator permissions.'),
          glyph: 'account',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'by-hand',
          name: L('本番の担当者が手作業でデプロイ', 'Deployment by hand by the production team'),
          short: L('担当者の\n手作業', 'By\nhand'),
          desc: L('合格の連絡を受けた担当者が本番にサインインし、手順書に沿ってデプロイします。', 'Once told that the tests passed, a team member signs in to production and deploys by following a runbook.'),
          glyph: 'users',
          attrs: { cost: 2, ops: 3 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'deploy', kind: 'request', label: L('本番へのデプロイ', 'Deployments to production'), path: ['devs', 'pipe', 'build', 'lock', 'access', ['prod-a', 'prod-b']] },
    { id: 'abuse', kind: 'hostile', label: L('盗んだ情報での本番の操作', 'Actions in production with stolen data'), path: ['intruder', 'access', ['prod-a', 'prod-b']], base: 0 },
  ],
  baseline: {
    rules: [
      { slot: 'lock', when: { not: PA_SHARED_KEY }, pass: 0, badge: L('復号できない', 'Cannot decrypt') },
    ],
  },
  requirements: [
    {
      id: 'auto',
      pillar: 'operations',
      text: L('検証に合格したら、夜間でも人手を介さず本番へ反映する', 'After the tests pass, release to production with no manual work, even at night'),
      check: { event: 'release', flow: 'deploy', min: 0.99 },
      pass: L('検証に合格したものが、夜のうちに本番へ届きました。', 'What passed the tests reached production during the night.'),
      fail: L('検証に合格しても、本番への反映が自動で終わりませんでした。', 'The tests passed, but the release to production did not finish by itself.'),
    },
    {
      id: 'same',
      pillar: 'reliability',
      text: L('検証したものと同じ中身を、本番で動かす', 'Run in production exactly what was tested'),
      check: { event: 'release', slot: ['build'] },
      pass: L('本番へ渡すものは、検証に合格した成果物そのものです。', 'What is handed to production is the very output that passed the tests.'),
      fail: L('本番へ渡すものに、検証していない中身が混ざりました。', 'What was handed to production contained something that had not been tested.'),
    },
    {
      id: 'leak',
      pillar: 'security',
      text: L('CI/CD の設定が漏れても、それだけで本番に入られない', 'A leak of the CI/CD settings alone does not open production'),
      check: { event: 'leak', flow: 'abuse', min: 1 },
      pass: L('漏れた設定だけでは、本番を操作できませんでした。', 'The leaked settings alone were not enough to act in production.'),
      fail: L('漏れた設定を使って、外部から本番を操作されました。', 'The leaked settings were used to act in production from outside.'),
    },
    {
      id: 'limit',
      pillar: 'security',
      text: L('CI/CD アカウントの別のロールが盗まれても、本番を操作されない', 'The theft of another role in the CI/CD account does not open production'),
      check: { event: 'hijack', flow: 'abuse', min: 1 },
      pass: L('盗まれたロールでは、本番を操作できませんでした。', 'The stolen role could not act in production.'),
      fail: L('CI/CD アカウントへの侵入が、本番にまで広がりました。', 'The break-in at the CI/CD account spread to production.'),
    },
  ],
  events: [
    {
      id: 'release',
      icon: 'update',
      title: L('金曜の夜、検証に合格する', 'The tests pass on a Friday night'),
      desc: L('新しい版が検証環境でのテストに合格し、本番へ進みます。テストのあとで、アプリがバージョンを固定せずに使っているライブラリの新しい版が公開されました。', 'A new version passes its tests in the test environment and moves on to production. After the tests, a new version was published of a library whose version the application does not pin.'),
      rules: [
        {
          slot: 'build',
          when: { option: 'same-commit' },
          verdict: 'bad',
          badge: L('中身が違う', 'Not the same'),
          why: L(
            'ソースが同じでも、ビルドし直したときに新しいライブラリが入り、検証したものとは違う成果物になりました。ビルドを繰り返すと、依存するライブラリや設定の違いが入り込みます。',
            'The source was the same, but the second build picked up the new library and produced something other than what was tested. Every extra build is a chance for differences in dependencies or settings to slip in.',
          ),
        },
        {
          slot: 'build',
          when: { option: 'branch' },
          verdict: 'bad',
          badge: L('中身が違う', 'Not the same'),
          why: L(
            '本番用ブランチから作った成果物は、検証を通っていません。マージの結果と、ビルドのときに入った新しいライブラリの分だけ、検証したものと違います。',
            'The output built from the production branch never went through the tests. It differs by whatever the merge changed and by the new library picked up during the build.',
          ),
        },
        {
          slot: 'build',
          verdict: 'good',
          badge: L('検証済み', 'As tested'),
          why: L(
            '一度だけビルドし、同じ成果物を検証環境から本番へ順に届けます。検証したものと本番で動くものが同じなので、あとから公開されたライブラリの影響を受けません。',
            'The build runs once and the same output moves from testing to production. What runs in production is what was tested, so a library published later makes no difference.',
          ),
        },
        {
          slot: 'lock',
          when: { option: 'aws-managed' },
          verdict: 'bad',
          pass: 0,
          badge: L('復号できない', 'Cannot decrypt'),
          why: L(
            'AWS マネージドキーのキーポリシーは変更できないため、別のアカウントに復号を許可できません。バケットポリシーで読み取りを許可しても、本番側は成果物を復号できませんでした。',
            'The key policy of an AWS managed key cannot be changed, so another account cannot be allowed to decrypt. The bucket policy let production read the object, but it could not decrypt it.',
          ),
        },
        {
          slot: 'lock',
          when: { option: 'cmk-own' },
          verdict: 'bad',
          pass: 0,
          badge: L('復号できない', 'Cannot decrypt'),
          why: L(
            '別のアカウントの KMS キーを使うには、キーの側のキーポリシーと、使う側の IAM ポリシーの両方で許可が必要です。IAM ポリシーだけでは復号できませんでした。',
            'Using a KMS key in another account takes permission on both sides: the key policy of the key and the IAM policy of the caller. The IAM policy alone was not enough to decrypt.',
          ),
        },
        {
          slot: 'lock',
          verdict: 'good',
          why: L(
            'キーポリシーと IAM ポリシーの両方で許可したので、本番側で成果物を復号できます。別アカウントへ届けるパイプラインには、キーポリシーを編集できるカスタマーマネージドキーが必要です。',
            'With permission in both the key policy and the IAM policy, production can decrypt the output. A pipeline that delivers to another account needs a customer managed key, because its key policy can be edited.',
          ),
        },
        PA_LOCKED_OUT,
        {
          slot: 'access',
          when: { option: 'by-hand' },
          verdict: 'bad',
          pass: 0,
          badge: L('担当者を待つ', 'Waiting'),
          why: L(
            '担当者がいない夜は、デプロイが進みませんでした。手作業のデプロイは遅れや手順の誤りのもとになり、環境ごとの違いも生みやすくなります。',
            'With nobody on duty at night, the release went no further. Deploying by hand brings delays and mistakes, and it makes environments drift apart.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'stored-key' },
          verdict: 'warn',
          why: L(
            'デプロイは自動で終わりました。ただし、有効期限のない長期の認証情報を、本番の外に置き続けることになります。',
            'The release finished by itself. But a long-term credential with no expiry now sits outside production.',
          ),
        },
        {
          slot: 'access',
          verdict: 'good',
          why: L(
            'パイプラインは本番アカウントのロールを引き受け、一時的な認証情報でデプロイしました。キーを保存したり、配ったりする必要はありません。',
            'The pipeline assumed a role in the production account and deployed with temporary credentials. There is no key to store or hand out.',
          ),
        },
      ],
    },
    {
      id: 'leak',
      icon: 'leak',
      title: L('CI/CD の設定が外部に漏れる', 'The CI/CD settings leak'),
      desc: L('CI/CD に登録していた設定値が、ビルドのログを通じて外部に漏れました。攻撃者は自分のパソコンから、本番の操作を試みます。', 'The values stored in the CI/CD settings leaked through a build log. The attacker tries to act in production from their own computer.'),
      load: { deploy: 0, abuse: 1 },
      rules: [
        {
          slot: 'access',
          when: { option: 'stored-key' },
          verdict: 'bad',
          units: { r: 'exposed' },
          badge: L('悪用された', 'Abused'),
          why: L(
            'アクセスキーは長期の認証情報で、無効にするまで、手に入れた人がどこからでも使えます。権限を絞っていても、本番のアプリを書き換えられました。',
            'An access key is a long-term credential. Until it is deactivated, whoever has it can use it from anywhere. Even with narrow permissions, it was enough to change the production application.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'by-hand' },
          verdict: 'good',
          pass: { abuse: 0 },
          stop: 'block',
          why: L(
            'CI/CD には本番の認証情報がないので、漏れた設定から本番には入れませんでした。',
            'The CI/CD settings held no credentials for production, so the leak did not lead there.',
          ),
        },
        {
          slot: 'access',
          verdict: 'good',
          pass: { abuse: 0 },
          stop: 'block',
          badge: L('拒否', 'Denied'),
          why: L(
            '設定にあったのはロールの ARN だけで、秘密の情報ではありません。ロールを引き受けられるのは、信頼ポリシーで許可された相手だけです。',
            'The settings contained only the ARN of a role, which is not a secret. Only the principals allowed in its trust policy can assume it.',
          ),
        },
      ],
    },
    {
      id: 'hijack',
      icon: 'attack',
      title: L('CI/CD アカウントの別のロールが盗まれる', 'Another role in the CI/CD account is stolen'),
      desc: L('CI/CD アカウントで働く開発者のロールの認証情報が盗まれました。パイプラインのロールとは別のものですが、CI/CD の設定を読むことと、ほかのロールを引き受けることを許可されています。', 'The credentials of a developer role in the CI/CD account are stolen. It is not the role of the pipeline, but it may read the CI/CD settings and assume other roles.'),
      load: { deploy: 0, abuse: 1 },
      rules: [
        {
          slot: 'access',
          when: { option: 'admin-role' },
          verdict: 'bad',
          units: { r: 'exposed' },
          badge: L('管理者権限で侵入', 'Admin taken'),
          why: L(
            '信頼ポリシーでアカウント全体を許可すると、そのアカウントで引き受けを許可された、どのロールからでも使えます。攻撃者は盗んだロールから、本番の管理者権限を手に入れました。信頼する相手と権限は、どちらも必要な範囲に絞ります。',
            'When a trust policy allows a whole account, any role there that may assume roles can use it. Through the stolen role, the attacker gained administrator permissions in production. Both who is trusted and what is allowed have to be kept to what is needed.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'stored-key' },
          verdict: 'bad',
          units: { r: 'exposed' },
          badge: L('悪用された', 'Abused'),
          why: L(
            '攻撃者は盗んだロールで CI/CD の設定を読み、登録されていたアクセスキーを手に入れました。保存した認証情報は、そこを読める人の数だけ漏れる道が増えます。',
            'With the stolen role the attacker read the CI/CD settings and found the access key stored there. A stored credential can leak through everyone who can read the place it is kept in.',
          ),
        },
        {
          slot: 'access',
          when: { option: 'by-hand' },
          verdict: 'good',
          pass: { abuse: 0 },
          stop: 'block',
          why: L(
            'CI/CD アカウントから本番を操作する道がないので、侵入は広がりませんでした。',
            'There is no way from the CI/CD account into production, so the break-in did not spread.',
          ),
        },
        {
          slot: 'access',
          verdict: 'good',
          pass: { abuse: 0 },
          stop: 'block',
          badge: L('拒否', 'Denied'),
          why: L(
            '信頼ポリシーで許可したのはパイプラインのロールだけなので、盗まれたロールからの引き受けは拒否されました。権限もこのアプリのデプロイに絞ってあり、パイプラインが狙われた場合の影響も小さくできます。',
            'The trust policy allows only the role of the pipeline, so the stolen role was refused. Its permissions are limited to deploying this application too, which keeps the damage small if the pipeline itself is attacked.',
          ),
        },
      ],
    },
  ],
  solution: { build: 'once', lock: 'cmk-shared', access: 'pipeline-role' },
  traps: [
    { pick: { build: 'same-commit' }, fails: 'same' },
    { pick: { build: 'branch' }, fails: 'same' },
    { pick: { lock: 'aws-managed' }, fails: 'auto' },
    { pick: { lock: 'cmk-own' }, fails: 'auto' },
    { pick: { access: 'stored-key' }, fails: 'leak' },
    { pick: { access: 'admin-role' }, fails: 'limit' },
    { pick: { access: 'by-hand' }, fails: 'auto' },
  ],
  learnMore: [
    {
      title: L('別の AWS アカウントのリソースを使用する CodePipeline でパイプラインを作成する', 'Create a pipeline in CodePipeline that uses resources from another AWS account'),
      url: L('https://docs.aws.amazon.com/ja_jp/codepipeline/latest/userguide/pipelines-create-cross-account.html', 'https://docs.aws.amazon.com/codepipeline/latest/userguide/pipelines-create-cross-account.html'),
    },
    {
      title: L('継続的デリバリーのアンチパターン（英語）', 'Anti-patterns for continuous delivery'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/devops-guidance/anti-patterns-for-continuous-delivery.html', 'https://docs.aws.amazon.com/wellarchitected/latest/devops-guidance/anti-patterns-for-continuous-delivery.html'),
    },
    {
      title: L('他のアカウントのユーザーに KMS キーの使用を許可する', 'Allowing users in other accounts to use a KMS key'),
      url: L('https://docs.aws.amazon.com/ja_jp/kms/latest/developerguide/key-policy-modifying-external-accounts.html', 'https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-modifying-external-accounts.html'),
    },
  ],
};
