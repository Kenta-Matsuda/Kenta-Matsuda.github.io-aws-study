/** Patching a fleet that grows and shrinks. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const GI_IMAGE = { slot: 'fix', option: 'image' };
const GI_SCRIPT = { slot: 'fix', option: 'script' };
const GI_INPLACE = { slot: 'fix', option: 'in-place' };
const GI_ALL = { slot: 'rollout', option: 'all' };
const GI_NEXT = { slot: 'rollout', option: 'next' };
const GI_STAGED = { slot: 'rollout', option: 'staged' };

const GI_WHY_ALL = L(
  '全台へ同時に反映したので、不具合も同時に全台へ広がりました。検証で見つからない不具合もあるため、本番では一部から始めて広げます。',
  'The fix reached every server at once, and so did the defect. Testing does not find everything, so in production a change starts on a few servers and then spreads.',
);

export const scenario = {
  id: 'golden-image',
  genre: 'ops',
  level: 'associate',
  exams: ['soa-c03', 'dop-c02', 'scs-c03'],
  title: L('200 台のサーバーに確実に修正を当てる', 'Getting a fix onto all 200 servers'),
  brief: L(
    '写真の投稿サイトを、Auto Scaling グループの EC2 インスタンス約 200 台で動かしています。台数は負荷に応じて毎日増減します。OS やライブラリの修正が出たときに、動いている台にも、これから増える台にも確実に行き渡り、問題があればすぐ戻せる構成を選んでください。',
    'A photo sharing site runs on about 200 EC2 instances in an Auto Scaling group, and the number changes with the load every day. When a fix for the OS or a library comes out, it has to reach the servers that are running and the ones still to be launched, and it must be easy to undo. Choose the design.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected フレームワーク', 'AWS Well-Architected Framework'),
    title: L('OPS05-BP05 パッチ管理を実行する', 'OPS05-BP05 Perform patch management'),
    url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/ops_dev_integ_patch_mgmt.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/ops_dev_integ_patch_mgmt.html'),
    note: L(
      '修正済みのイメージを作って置き換える、変更しない（イミュータブルな）サーバーを優先するという推奨をもとにしました。段階的な置き換えとロールバックは Amazon EC2 Auto Scaling のドキュメントに基づきます。急増時に外部の配布元につながらず起動に失敗する場面は、AWS Cloud Operations Blog の記事にある例を参考にしました。会社の設定と数値は当サイトの創作です。',
      'Based on the recommendation to prefer immutable servers: build a patched image and replace. The gradual replacement and the rollback follow the Amazon EC2 Auto Scaling documentation. Launches that fail in a surge because an outside repository cannot be reached are an example from an article on the AWS Cloud Operations Blog. The company and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'asg', kind: 'plain', label: L('Auto Scaling グループ', 'Auto Scaling group'), short: L('Auto Scaling', 'Auto Scaling'), layers: [2, 2], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'attacker', layer: 0, lane: 2, glyph: 'attacker', label: L('攻撃者', 'Attacker') },
    { id: 'rollout-node', layer: 1, lane: 0, slot: 'rollout', unit: 'r' },
    { id: 'alb', layer: 1, lane: 1, glyph: 'lb', label: L('Application Load Balancer', 'Application Load Balancer'), short: L('ALB', 'ALB') },
    { id: 'srv-now', layer: 2, lane: 0, slot: 'fix', unit: 'a', zone: 'asg' },
    { id: 'srv-new', layer: 2, lane: 2, slot: 'fix', unit: 'b', zone: 'asg' },
    { id: 'store-node', layer: 3, lane: 1, slot: 'state', unit: 'd' },
  ],
  links: [
    { from: 'rollout-node', to: 'srv-now', style: 'aux' },
  ],
  slots: [
    {
      id: 'fix',
      label: L('修正の入れ方', 'How the fix goes in'),
      ask: L('サーバーに、どうやって修正を入れますか？', 'How does the fix get onto the servers?'),
      options: [
        {
          id: 'in-place',
          name: L('動いている台へ Systems Manager Patch Manager で適用', 'Patch running servers with Systems Manager Patch Manager'),
          short: L('動いている\n台に適用', 'Patch in\nplace'),
          unitShort: { a: L('動いている\n台', 'Running\nservers'), b: L('元のイメージ\nの台', 'Original\nimage') },
          desc: L('その時点で動いているインスタンスに、Patch Manager でまとめて修正を適用します。起動テンプレートは変えません。', 'Patch Manager applies the fix to the instances that are running at that time. The launch template stays as it is.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'image',
          name: L('修正済みのマシンイメージを作って置き換え', 'Build a patched machine image and replace'),
          short: L('イメージで\n置き換え', 'Replace by\nimage'),
          unitShort: { a: L('前のイメージ\nの台', 'Previous\nimage'), b: L('新イメージ\nの台', 'New\nimage') },
          desc: L('EC2 Image Builder で修正を含むイメージ（AMI）を作ってテストし、そのイメージから起動した台に置き換えます。', 'EC2 Image Builder builds and tests an image (AMI) that contains the fix, and servers launched from it replace the old ones.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'script',
          name: L('起動時のスクリプトで最新版を取り込んで置き換え', 'Install the latest versions at launch and replace'),
          short: L('起動時に\n取り込む', 'Install at\nlaunch'),
          unitShort: { a: L('前に起動\nした台', 'Launched\nbefore'), b: L('新しく起動\nした台', 'Newly\nlaunched') },
          desc: L('ユーザーデータのスクリプトが、起動のたびにパッケージの最新版をダウンロードして入れます。既存の台は、新しく起動した台に置き換えます。', 'A user data script downloads and installs the latest packages at every launch. Existing servers are replaced with newly launched ones.'),
          glyph: 'compute',
          attrs: { cost: 0, ops: 1 },
          units: { a: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'rollout',
      label: L('広げ方', 'How it spreads'),
      ask: L('修正を、約 200 台へどう広げますか？', 'How does the fix spread across about 200 servers?'),
      options: [
        {
          id: 'all',
          name: L('全台へ同時に反映', 'Every server at once'),
          short: L('全台\n同時', 'All at\nonce'),
          desc: L('動いているすべての台に、同じタイミングで反映します。', 'The change reaches every running server at the same time.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'next',
          name: L('次に起動する台から順に反映', 'Starting with the next servers launched'),
          short: L('次に起動\nする台から', 'From the\nnext launch'),
          desc: L('動いている台はそのままにします。Auto Scaling が新しく起動する台から、順に切り替わります。', 'Running servers are left alone. The change comes in with each server that Auto Scaling launches from now on.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'staged',
          name: L('1 割で止めて確認し、アラームが鳴ったら戻す', 'Pause at 10%, and go back if an alarm fires'),
          short: L('1 割で\n止めて確認', 'Pause at\n10%'),
          desc: L('1 割の台に反映したところで止めます。エラー率の CloudWatch アラームが鳴れば前の状態に戻し、鳴らなければ残りに広げます。', 'The change stops after 10% of the servers. If the CloudWatch alarm on the error rate fires, it is undone; if not, it goes on to the rest.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'state',
      label: L('写真とログの置き場所', 'Where photos and logs live'),
      ask: L('投稿された写真とサーバーのログを、どこに置きますか？', 'Where do uploaded photos and server logs go?'),
      options: [
        {
          id: 'external',
          name: L('Amazon S3 と CloudWatch Logs', 'Amazon S3 and CloudWatch Logs'),
          short: L('S3 と\nLogs', 'S3 and\nLogs'),
          desc: L('写真は受け取ったときに S3 へ保存し、ログは CloudWatch Logs へ送り続けます。', 'Photos are saved to S3 as they arrive, and logs are sent to CloudWatch Logs all the time.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'disk',
          name: L('各サーバーの EBS ボリューム', 'The EBS volume of each server'),
          short: L('サーバーの\nEBS', 'Server\nEBS'),
          desc: L('受け取ったサーバーのルートボリュームに保存します。設定は既定のままです。', 'They stay on the root volume of the server that received them, with the default settings.'),
          glyph: 'storage',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'snapshot',
          name: L('各サーバーの EBS ボリュームと毎晩のスナップショット', 'The EBS volume of each server, with nightly snapshots'),
          short: L('EBS と\n毎晩の控え', 'EBS and\nsnapshots'),
          desc: L('受け取ったサーバーのルートボリュームに保存し、毎晩 EBS スナップショットを取ります。', 'They stay on the root volume of the server that received them, and an EBS snapshot is taken every night.'),
          glyph: 'backup',
          attrs: { cost: 2, ops: 1 },
          units: { d: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('ページの表示', 'Page views'), path: ['users', 'alb', 'fix'] },
    { id: 'photo', kind: 'request', label: L('投稿した写真の表示', 'Views of uploaded photos'), path: ['users', 'alb', 'fix', 'state'], base: 0.5 },
    { id: 'attack', kind: 'hostile', label: L('弱点を狙う攻撃', 'Attacks on the weakness'), path: ['attacker', 'alb', 'fix'], base: 0 },
  ],
  baseline: {
    rules: [{ slot: 'fix', units: { b: 'idle' } }],
  },
  requirements: [
    {
      id: 'blast',
      pillar: 'reliability',
      text: L('修正に不具合があっても、失敗するリクエストを 1 割以下にとどめる', 'Keep failed requests at 10% or less when the fix itself has a defect'),
      check: { event: 'defect', flow: 'req', step: 'overall', min: 0.9 },
      pass: L('不具合の影響は、一部のサーバーにとどまりました。', 'The defect stayed on a small part of the servers.'),
      fail: L('不具合が広がり、多くのリクエストが失敗しました。', 'The defect spread and many requests failed.'),
    },
    {
      id: 'surge',
      pillar: 'performance',
      text: L('急増時に増やした台が、外部の配布元に頼らずすぐ働ける', 'Servers added in a surge start working right away, without relying on an outside source'),
      check: { event: 'surge', flow: 'req', min: 0.95 },
      pass: L('増やした台がすぐに受け付けを始め、急増をさばけました。', 'The added servers started serving at once and handled the surge.'),
      fail: L('増やした台がなかなか働けず、急増をさばけませんでした。', 'The added servers were slow to start working, and the surge could not be handled.'),
    },
    {
      id: 'keep',
      pillar: 'reliability',
      text: L('サーバーが終了しても、写真と調査用のログを失わない', 'Lose no photos or logs when a server is terminated'),
      check: { event: 'surge', slot: ['state'] },
      pass: L('サーバーが終了しても、写真とログは残りました。', 'The photos and logs outlived the servers.'),
      fail: L('終了したサーバーと一緒に、写真とログの一部が消えました。', 'Some photos and logs disappeared with the terminated servers.'),
    },
    {
      id: 'covered',
      pillar: 'security',
      text: L('動いている台にも、後から増えた台にも、3 日以内に修正を行き渡らせる', 'Have the fix on every server, including ones launched later, within three days'),
      check: { event: 'attack', flow: 'attack', min: 1 },
      pass: L('すべての台に修正が入り、攻撃は通りませんでした。', 'Every server had the fix and no attack got through.'),
      fail: L('修正の入っていない台が残り、攻撃が通りました。', 'Some servers still lacked the fix and the attack got through.'),
    },
  ],
  events: [
    {
      id: 'defect',
      icon: 'crash',
      title: L('配った修正に、隠れた不具合があった', 'The fix turns out to have a hidden defect'),
      desc: L('重大な弱点の修正が公開され、配布を始めました。ところが、新しい版を入れた台では、一部の処理がエラーになります。事前のテストでは見つかりませんでした。', 'A fix for a serious weakness was published and the rollout began. On servers with the new version, though, some operations return an error. Testing beforehand had not shown it.'),
      rules: [
        {
          slot: 'fix',
          when: { all: [GI_INPLACE, GI_NEXT] },
          verdict: 'warn',
          units: { b: 'idle' },
          why: L(
            '動いている台には適用せず、新しい台は元のイメージから起動します。修正がどこにも入らなかったので、不具合も出ませんでした。',
            'Running servers were left alone and new ones start from the original image. The fix went nowhere, so its defect did not appear either.',
          ),
        },
        { slot: 'fix', when: { all: [GI_INPLACE, GI_ALL] }, units: { a: 'overload', b: 'idle' }, badge: { a: L('全台でエラー', 'All failing') } },
        { slot: 'fix', when: GI_INPLACE, units: { b: 'idle' }, badge: { a: L('1 割でエラー', '10% failing') } },
        { slot: 'fix', when: GI_ALL, units: { a: 'idle', b: 'overload' }, badge: { b: L('全台でエラー', 'All failing') } },
        {
          slot: 'fix',
          when: { all: [GI_SCRIPT, GI_STAGED] },
          verdict: 'warn',
          units: { b: 'overload' },
          badge: { b: L('また同じ版', 'Same version') },
          why: L(
            '前の設定で起動し直しても、スクリプトがまた最新版を取り込むため、同じ不具合が入りました。起動した時点で中身が決まる方法では、前の状態を再現できません。',
            'Servers launched again with the previous settings ran the same script, fetched the latest version and got the same defect. When the contents are decided at launch time, the earlier state cannot be reproduced.',
          ),
        },
        { slot: 'fix', when: GI_NEXT, units: { b: 'overload' }, badge: { b: L('少数でエラー', 'A few failing') } },
        {
          slot: 'fix',
          verdict: 'good',
          impact: { units: { b: 'overload' }, badge: { b: L('1 割でエラー', '10% failing') } },
          settled: { units: { b: 'idle' }, badge: { a: L('前の版に戻す', 'Rolled back') } },
          why: L(
            '前のイメージがそのまま残っているので、そこから起動し直すだけで元の状態に戻りました。同じイメージから起動した台は、いつ起動しても同じ中身です。',
            'The previous image was still there, so launching from it brought the earlier state back. Servers launched from the same image have the same contents whenever they start.',
          ),
        },
        { slot: 'rollout', when: { all: [GI_INPLACE, GI_NEXT] } },
        {
          slot: 'rollout',
          at: 'fix',
          when: { option: 'all' },
          verdict: 'bad',
          pass: 0.5,
          why: GI_WHY_ALL,
        },
        {
          slot: 'rollout',
          at: 'fix',
          when: { option: 'next' },
          verdict: 'warn',
          pass: 0.98,
          why: L(
            '不具合が出たのは、新しく起動した数台だけでした。ただし、正しい修正も同じ遅さでしか広がりません。',
            'Only the few servers launched since then had the defect. But a good fix spreads just as slowly.',
          ),
        },
        {
          slot: 'rollout',
          at: 'fix',
          when: GI_IMAGE,
          verdict: 'good',
          impact: { pass: 0.95 },
          why: L(
            'インスタンスの更新を 1 割のチェックポイントで止めていたので、影響は一部で済みました。エラー率のアラームが ALARM 状態になると、Auto Scaling が自動でロールバックします。',
            'The instance refresh was paused at a checkpoint at 10%, so only a small part was affected. When the error-rate alarm goes into ALARM, Auto Scaling rolls back automatically.',
          ),
        },
        {
          slot: 'rollout',
          at: 'fix',
          when: GI_SCRIPT,
          verdict: 'good',
          pass: 0.95,
          why: L(
            'インスタンスの更新を 1 割のチェックポイントで止めていたので、不具合はそれ以上広がりませんでした。',
            'The instance refresh was paused at a checkpoint at 10%, so the defect spread no further.',
          ),
        },
        {
          slot: 'rollout',
          at: 'fix',
          verdict: 'warn',
          pass: 0.95,
          why: L(
            '1 割で止めたので、影響は広がりませんでした。ただし、動いている台の中身を直接変えたため、前のイメージから起動し直すような戻し方はできず、台ごとに修正を取り除くことになります。',
            'Stopping at 10% kept the impact small. But the running servers were changed in place, so there is no earlier image of them to relaunch from; the fix has to be removed on each server.',
          ),
        },
      ],
    },
    {
      id: 'surge',
      icon: 'surge',
      title: L('アクセスが 2 倍に増え、翌朝に元へ戻る', 'Traffic doubles, then falls back by morning'),
      desc: L('Auto Scaling が台数を 2 倍に増やします。同じ時間帯に、パッケージを配布する外部のサーバーの応答がとても遅くなりました。翌朝には台数が元に戻り、余った台は終了します。', 'Auto Scaling doubles the number of servers. At the same time, the outside server that distributes packages becomes very slow. By morning the count is back to normal and the extra servers are terminated.'),
      impact: { load: { req: 2, photo: 1 } },
      rules: [
        {
          slot: 'fix',
          when: GI_SCRIPT,
          verdict: 'bad',
          pass: { req: 0.6 },
          stop: 'throttle',
          units: { a: 'overload', b: 'idle' },
          badge: { b: L('準備が終わらない', 'Still installing') },
          why: L(
            '起動のたびに外部からダウンロードするため、配布元が遅いと、増やした台がいつまでも働けません。必要なものをイメージに入れておくと、起動が速くなり、起動時の外部への依存も減ります。',
            'Every launch downloads from outside, so when that source is slow the added servers cannot start working. Putting what is needed into the image makes launches faster and removes dependencies at launch time.',
          ),
        },
        {
          slot: 'fix',
          when: GI_INPLACE,
          verdict: 'warn',
          units: { b: 'exposed' },
          badge: { b: L('修正なし', 'No fix') },
          why: L(
            '増やした台はすぐに働き始めました。ただし、起動テンプレートは元のイメージを指したままなので、その中に修正は入っていません。',
            'The added servers started working at once. But the launch template still points at the original image, so they do not contain the fix.',
          ),
        },
        {
          slot: 'fix',
          verdict: 'good',
          impact: { units: { b: 'scaled' }, badge: { b: L('すぐに稼働', 'Serving') } },
          why: L(
            '必要なものはイメージに入っているので、増やした台は起動するとすぐに働き始めました。',
            'Everything needed is already in the image, so the added servers began working as soon as they started.',
          ),
        },
        {
          slot: 'state',
          when: { option: 'disk' },
          verdict: 'bad',
          settled: { pass: { photo: 0.5 }, badge: L('一部が消失', 'Partly lost') },
          why: L(
            'インスタンスが終了すると、ルートボリュームは既定で一緒に削除されます。台数が増減するグループでは終了が毎日起きるので、残したいデータをサーバーに置けません。',
            'When an instance is terminated, its root volume is deleted with it by default. In a group that grows and shrinks this happens every day, so data worth keeping cannot live on the servers.',
          ),
        },
        {
          slot: 'state',
          when: { option: 'snapshot' },
          verdict: 'bad',
          settled: { pass: { photo: 0.8 }, badge: L('一部が消失', 'Partly lost') },
          why: L(
            'スナップショットに残るのは、取った時点までのデータです。そのあとに投稿された写真とログは、インスタンスの終了と一緒に消えました。',
            'A snapshot holds the data up to the moment it was taken. Photos and logs that arrived later disappeared when the instance was terminated.',
          ),
        },
        {
          slot: 'state',
          verdict: 'good',
          why: L(
            '写真もログもサーバーの外にあるので、どの台が終了しても失われません。サーバーがいつでも捨てられる状態だから、修正のたびに置き換えられます。',
            'Photos and logs live outside the servers, so nothing is lost whichever one is terminated. Because any server can be thrown away at any time, they can all be replaced for every fix.',
          ),
        },
      ],
    },
    {
      id: 'attack',
      icon: 'attack',
      title: L('3 日後、弱点を狙う攻撃が始まる', 'Three days later, attacks on the weakness begin'),
      desc: L('不具合を直した修正は、選んだ方法で配り直してあります。公開された弱点を狙う攻撃が、サイト全体に届き始めました。', 'The corrected fix has been rolled out again in the way you chose. Attacks on the published weakness now reach the whole site.'),
      load: { attack: 0.5 },
      rules: [
        {
          slot: 'fix',
          when: { all: [GI_INPLACE, GI_NEXT] },
          verdict: 'bad',
          units: { a: 'exposed', b: 'exposed' },
          badge: { a: L('修正なし', 'No fix'), b: L('修正なし', 'No fix') },
          why: L(
            '動いている台には適用せず、新しく起動する台は元のイメージのままです。この組み合わせでは、修正がどの台にも入りません。',
            'Running servers were left alone, and new ones still start from the original image. With this combination no server ever gets the fix.',
          ),
        },
        {
          slot: 'fix',
          when: GI_INPLACE,
          verdict: 'bad',
          units: { b: 'exposed' },
          badge: { b: L('修正なし', 'No fix') },
          why: L(
            '修正が入ったのは、適用したときに動いていた台だけです。そのあと Auto Scaling が起動した台は元のイメージから作られ、弱点が残っていました。入れ替わるサーバーでは、起動元のイメージを直す必要があります。置き換えられないサーバーでは、Patch Manager での適用が選択肢になります。',
            'Only the servers running at the time got the fix. The ones Auto Scaling launched later came from the original image and still had the weakness. When servers come and go, the image they start from has to be fixed. For servers that cannot be replaced, Patch Manager remains the option.',
          ),
        },
        { slot: 'fix', when: GI_NEXT, units: { a: 'exposed' }, badge: { a: L('修正なし', 'No fix') } },
        {
          slot: 'fix',
          verdict: 'good',
          pass: { attack: 0 },
          stop: 'block',
          units: { a: 'idle' },
          badge: { b: L('修正済み', 'Fixed') },
          why: L(
            '動いていた台はすべて置き換わり、あとから起動した台も修正の入った状態で始まりました。弱点の残る台はありません。',
            'Every running server had been replaced, and servers launched later also started with the fix. None still had the weakness.',
          ),
        },
        {
          slot: 'rollout',
          at: 'fix',
          when: { all: [GI_NEXT, { not: GI_INPLACE }] },
          verdict: 'bad',
          why: L(
            '起動テンプレートを新しくしても、動いているインスタンスは変わりません。入れ替わりを待つ間、前から動いている多くの台に弱点が残りました。',
            'Updating the launch template does not change instances that are already running. While waiting for them to be replaced, many long-running servers still had the weakness.',
          ),
        },
      ],
    },
  ],
  solution: { fix: 'image', rollout: 'staged', state: 'external' },
  traps: [
    { pick: { fix: 'in-place' }, fails: 'covered' },
    { pick: { fix: 'script' }, fails: 'surge' },
    { pick: { rollout: 'all' }, fails: 'blast' },
    { pick: { rollout: 'next' }, fails: 'covered' },
    { pick: { state: 'disk' }, fails: 'keep' },
    { pick: { state: 'snapshot' }, fails: 'keep' },
  ],
  learnMore: [
    {
      title: L('手動または自動ロールバックを使用して変更を元に戻す', 'Undo changes with a manual or auto rollback'),
      url: L('https://docs.aws.amazon.com/ja_jp/autoscaling/ec2/userguide/instance-refresh-rollback.html', 'https://docs.aws.amazon.com/autoscaling/ec2/userguide/instance-refresh-rollback.html'),
    },
    {
      title: L('Auto Scaling グループ用の AMI の更新', 'Updating AMIs for Auto Scaling groups'),
      url: L('https://docs.aws.amazon.com/ja_jp/systems-manager/latest/userguide/automation-walk-patch-windows-ami-autoscaling.html', 'https://docs.aws.amazon.com/systems-manager/latest/userguide/automation-walk-patch-windows-ami-autoscaling.html'),
    },
    {
      title: L('Image Builder とは', 'What is Image Builder?'),
      url: L('https://docs.aws.amazon.com/ja_jp/imagebuilder/latest/userguide/what-is-image-builder.html', 'https://docs.aws.amazon.com/imagebuilder/latest/userguide/what-is-image-builder.html'),
    },
    {
      title: L('インスタンスの終了時にデータを保持する', 'Preserve data when an instance is terminated'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSEC2/latest/UserGuide/preserving-volumes-on-termination.html', 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/preserving-volumes-on-termination.html'),
    },
  ],
};
