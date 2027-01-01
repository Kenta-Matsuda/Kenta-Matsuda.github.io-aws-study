/** Moving department file shares to AWS. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const FS_EFS = { slot: 'dest', option: 'efs' };
const FS_GRADUAL = { slot: 'cutover', option: 'gradual' };
const FS_WHY_EFS = L(
  'EFS は NFS でマウントするファイルシステムで、SMB には対応していません。SMB でつなぐ Windows の PC からは開けず、NTFS のアクセス権（ACL）も引き継げません。',
  'EFS is a file system mounted over NFS and does not offer SMB. The Windows PCs, which connect over SMB, cannot open it, and the NTFS permissions (ACLs) do not carry over.',
);
const FS_OLD_DONE = { 'old-srv': 'idle' };

export const scenario = {
  id: 'file-server',
  genre: 'migrate',
  level: 'associate',
  exams: ['saa-c03', 'sap-c03', 'soa-c03'],
  title: L('部署の共有フォルダを AWS へ移す', 'Moving the department file shares to AWS'),
  brief: L(
    '社内の Windows ファイルサーバーにある部署の共有フォルダを、AWS へ移します。社員は Windows の PC から \\\\files\\sales のような名前で開き、アクセス権は Active Directory のグループで決まっています。同じ名前は、Excel のリンクや業務アプリの設定にも書かれています。全ファイルのコピーには数日かかり、利用を止められるのは土曜の夜だけです。社内と AWS は専用線でつながっています。',
    'The department shares on a Windows file server in the office are moving to AWS. Staff open them from Windows PCs under names such as \\\\files\\sales, and access is decided by Active Directory groups. The same names are also written in Excel links and application settings. Copying all the files takes several days, and the shares can only be taken offline on Saturday night. A dedicated line already connects the office to AWS.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Storage Blog（英語）', 'AWS Storage Blog'),
    title: L('Direct Supply bolsters availability migrating to Amazon FSx for Windows File Server', 'Direct Supply bolsters availability migrating to Amazon FSx for Windows File Server'),
    url: L(
      'https://aws.amazon.com/blogs/storage/direct-supply-bolsters-availability-migrating-to-amazon-fsx-for-windows-file-server/',
      'https://aws.amazon.com/blogs/storage/direct-supply-bolsters-availability-migrating-to-amazon-fsx-for-windows-file-server/',
    ),
    note: L(
      '介護業界向けの企業が、フェイルオーバーに人手が必要だったファイルサーバー製品から FSx for Windows File Server へ、DataSync を使って移した事例です。名前を変えない切り替え方は、FSx のドキュメントに基づきます。ここでの会社の設定、出来事、数値は当サイトの創作です。',
      'A company serving the long-term care industry moved from a file server product whose failover needed manual work to FSx for Windows File Server, using DataSync. Keeping the names during the switch follows the FSx documentation. The company, events and numbers here are ours.',
    ),
  },
  layers: 3,
  zones: [
    { id: 'office', kind: 'plain', label: L('社内', 'Office'), short: L('社内', 'Office'), layers: [0, 0], lanes: [0, 1] },
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [2, 2], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [2, 2], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'old-srv', layer: 0, lane: 0, glyph: 'onprem', label: L('元のファイルサーバー', 'Old file server'), short: L('元の\nサーバー', 'Old\nserver'), zone: 'office' },
    { id: 'staff', layer: 0, lane: 1, glyph: 'users', label: L('社員の Windows PC', 'Staff Windows PCs'), short: L('社員の\nPC', 'Staff\nPCs'), zone: 'office' },
    { id: 'move-node', layer: 1, lane: 0, slot: 'move', unit: 'm' },
    { id: 'switch-node', layer: 1, lane: 1, slot: 'cutover', unit: 'c' },
    { id: 'dest-a', layer: 2, lane: 0, slot: 'dest', unit: 'a', zone: 'az-a' },
    { id: 'dest-b', layer: 2, lane: 2, slot: 'dest', unit: 'b', zone: 'az-b' },
  ],
  links: [
    { from: 'dest-a', to: 'dest-b', style: 'replication', when: { slot: 'dest', option: ['fsx-multi', 'efs'] } },
  ],
  slots: [
    {
      id: 'dest',
      label: L('移す先', 'Destination'),
      ask: L('共有フォルダを、どこに置きますか？', 'Where do the shares live?'),
      options: [
        {
          id: 'efs',
          name: L('Amazon EFS', 'Amazon EFS'),
          short: L('EFS', 'EFS'),
          desc: L('複数の AZ にデータを保存するファイルシステムです。NFS でマウントし、容量は使った分だけ自動で増減します。', 'A file system that stores data across several AZs. It is mounted over NFS, and its capacity grows and shrinks with use.'),
          glyph: 'storage',
          attrs: { managed: true, multiAz: true, cost: 3, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'fsx-multi',
          name: L('Amazon FSx for Windows File Server（マルチ AZ）', 'Amazon FSx for Windows File Server (Multi-AZ)'),
          short: L('FSx\nマルチ AZ', 'FSx\nMulti-AZ'),
          unitShort: { a: L('FSx\n優先側', 'FSx\npreferred'), b: L('FSx\nスタンバイ', 'FSx\nstandby') },
          desc: L('SMB で使うファイルサーバーのマネージドサービスです。2 つの AZ にファイルサーバーを 1 台ずつ持ちます。', 'A managed file server service used over SMB. It keeps one file server in each of two AZs.'),
          glyph: 'storage',
          attrs: { managed: true, multiAz: true, autoFailover: true, cost: 4, ops: 0 },
          units: { a: 'active', b: 'standby' },
        },
        {
          id: 'ec2',
          name: L('EC2 に Windows ファイルサーバーを 1 台構築', 'One Windows file server built on EC2'),
          short: L('EC2 に\n自分で構築', 'Built\non EC2'),
          desc: L('EC2 の Windows Server でファイル共有を設定し、社内と同じやり方で管理します。', 'File sharing is set up on Windows Server on EC2 and managed the same way as in the office.'),
          glyph: 'compute',
          attrs: { managed: false, multiAz: false, cost: 2, ops: 3 },
          units: { a: 'active' },
        },
        {
          id: 'fsx-single',
          name: L('Amazon FSx for Windows File Server（シングル AZ）', 'Amazon FSx for Windows File Server (Single-AZ)'),
          short: L('FSx\nシングル AZ', 'FSx\nSingle-AZ'),
          desc: L('SMB で使うファイルサーバーのマネージドサービスです。1 つの AZ にファイルサーバーを 1 台持ちます。', 'A managed file server service used over SMB. It keeps one file server in one AZ.'),
          glyph: 'storage',
          attrs: { managed: true, multiAz: false, cost: 3, ops: 0 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'move',
      label: L('ファイルの運び方', 'Moving the files'),
      ask: L('ファイルを、いつ、どう運びますか？', 'When and how are the files copied?'),
      options: [
        {
          id: 'night-full',
          name: L('土曜の夜に利用を止めて、全ファイルをコピー', 'Go offline on Saturday night and copy every file'),
          short: L('当日に\n全コピー', 'Copy all\nthat night'),
          desc: L('利用を止めてからコピーを始めます。コピー中にファイルが変わることはありません。', 'The copy starts after the shares go offline, so no file changes while it runs.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'sync-final',
          name: L('DataSync で先に運び、止めた後に差分を同期', 'DataSync ahead of time, then the differences'),
          short: L('先に同期\n＋ 差分', 'Sync, then\nchanges'),
          desc: L('平日のうちに AWS DataSync のタスクで運び、土曜の夜に利用を止めて、もう一度同じタスクを実行します。', 'An AWS DataSync task copies the files during the week. On Saturday night the shares go offline and the same task runs once more.'),
          glyph: 'workflow',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'ahead-once',
          name: L('DataSync で先に全ファイルを運んでおく', 'DataSync copies every file ahead of time'),
          short: L('先に\n全コピー', 'Copy all\nahead'),
          desc: L('平日のうちに AWS DataSync のタスクで全ファイルを運び、土曜の夜は接続先の切り替えだけを行います。', 'An AWS DataSync task copies every file during the week. Saturday night is only for the switch.'),
          glyph: 'workflow',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'cutover',
      label: L('接続先の切り替え', 'The switch'),
      ask: L('社員の PC を、新しい場所へどうつなぎますか？', 'How do the PCs get to the new location?'),
      options: [
        {
          id: 'alias',
          name: L('元の名前を、DNS で新しい場所へ向ける', 'Point the old name to the new place in DNS'),
          short: L('元の名前を\n使い続ける', 'Keep the\nold name'),
          desc: L('新しいファイルサーバーに元の名前を別名として登録し、社内 DNS の CNAME レコードを変えます。', 'The old name is registered as an alias of the new file server, and the CNAME record in the office DNS is changed.'),
          glyph: 'dns',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'remap',
          name: L('全 PC のドライブの割り当てを一斉に変更', 'Change the drive mapping on every PC'),
          short: L('ドライブを\n再割り当て', 'Remap the\ndrives'),
          desc: L('グループポリシーで、共有ドライブの接続先を新しいファイルサーバーの名前に書き換えます。', 'Group Policy changes the shared drives so that they point to the name of the new file server.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'gradual',
          name: L('新しい名前を案内し、部署ごとに移ってもらう', 'Announce the new name and let teams move over'),
          short: L('順番に\n移る', 'Move\nin turns'),
          desc: L('元のサーバーも使える状態で残し、都合のよい部署から新しい名前に移ってもらいます。', 'The old server stays in service, and each department moves to the new name when it suits them.'),
          glyph: 'users',
          attrs: { cost: 1, ops: 2 },
          units: { c: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'open', kind: 'request', label: L('ファイルを開く', 'Opening files'), path: ['staff', 'cutover', ['old-srv', 'dest']] },
    { id: 'copy', kind: 'request', label: L('コピーするファイル', 'Files to copy'), path: ['old-srv', 'move', 'dest'], base: 0, count: false },
  ],
  baseline: {
    rules: [
      { slot: 'dest', units: { a: 'idle', b: 'idle' } },
      { slot: 'move', units: { m: 'idle' } },
    ],
  },
  requirements: [
    {
      id: 'windows',
      pillar: 'operations',
      text: L('Windows の PC から SMB で開き、いまのアクセス権をそのまま使える', 'Open the shares from Windows PCs over SMB, with today\'s permissions'),
      check: { event: 'switch', slot: 'dest' },
      pass: L('Windows の PC から、いまのアクセス権のまま使えます。', 'The shares work from Windows PCs with the same permissions.'),
      fail: L('Windows の PC から、共有フォルダを開けませんでした。', 'The shares could not be opened from the Windows PCs.'),
    },
    {
      id: 'complete',
      pillar: 'reliability',
      text: L('土曜の夜の停止だけで、直前に保存されたファイルまで移し終える', 'Finish within Saturday night, including files saved just before'),
      check: { event: 'switch', slot: 'move' },
      pass: L('土曜の夜のうちに、直前に保存されたファイルまで移し終えました。', 'Everything was moved on Saturday night, including the files saved last.'),
      fail: L('月曜の朝、新しい場所に足りないファイルや古いファイルがありました。', 'On Monday morning, some files in the new place were missing or out of date.'),
    },
    {
      id: 'path',
      pillar: 'operations',
      text: L('社員もアプリも、いまの \\\\files\\sales という名前のまま使える', 'Staff and applications keep using names such as \\\\files\\sales'),
      check: { event: 'switch', slot: 'cutover' },
      pass: L('元の名前が、そのまま新しい場所につながりました。', 'The old names now lead to the new place.'),
      fail: L('元の名前を使うリンクやアプリが、新しい場所につながりませんでした。', 'Links and applications that use the old names did not reach the new place.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、人手を介さずに共有フォルダを使い続ける', 'Keep the shares in use, with no manual action, when one AZ goes down'),
      check: { event: 'az-down', flow: 'open', min: 0.99 },
      pass: L('AZ-a が停止しても、AZ-b のファイルサーバーが引き継ぎました。', 'When AZ-a went down, the file server in AZ-b took over.'),
      fail: L('AZ-a が停止している間、共有フォルダを使えませんでした。', 'The shares could not be used while AZ-a was down.'),
    },
  ],
  events: [
    {
      id: 'switch',
      icon: 'transfer',
      title: L('土曜の夜に切り替え、月曜の朝を迎える', 'The switch on Saturday night, then Monday morning'),
      desc: L('土曜の夕方まで、社員はファイルを保存し続けていました。月曜の朝、全員が共有フォルダを開きます。', 'Staff kept saving files until Saturday evening. On Monday morning everyone opens the shares.'),
      impact: { load: { open: 0, copy: 1 } },
      settled: { load: { open: 2, copy: 0 } },
      rules: [
        {
          slot: 'dest',
          when: { all: [FS_EFS, FS_GRADUAL] },
          verdict: 'bad',
          settled: { pass: { open: 0.7 }, units: { a: 'idle', b: 'idle' }, badge: L('開けない', 'Cannot open') },
          why: FS_WHY_EFS,
        },
        {
          slot: 'dest',
          when: FS_EFS,
          verdict: 'bad',
          settled: { pass: { open: 0 }, badge: L('開けない', 'Cannot open') },
          why: FS_WHY_EFS,
        },
        {
          slot: 'dest',
          when: { option: 'ec2' },
          verdict: 'warn',
          why: L(
            'Windows Server なので、社内と同じように使えます。ただし、OS の更新、バックアップ、故障への備えは、これまでどおり自分たちの仕事です。',
            'It is Windows Server, so it works just as it did in the office. OS updates, backups and preparing for failures remain your own work, though.',
          ),
        },
        {
          slot: 'dest',
          verdict: 'good',
          why: L(
            'FSx for Windows File Server は SMB に対応し、Active Directory に参加します。フォルダごとの NTFS のアクセス権（ACL）も、いまのグループのまま使えます。',
            'FSx for Windows File Server speaks SMB and joins Active Directory. The NTFS permissions (ACLs) on each folder keep working with the same groups.',
          ),
        },
        {
          slot: 'move',
          at: 'dest',
          when: { option: 'night-full' },
          verdict: 'bad',
          impact: { pass: { copy: 0.4 }, badge: L('コピー中', 'Copying') },
          settled: { pass: { open: 0.4 } },
          why: L(
            'コピーには数日かかるので、止められる夜のうちには終わりませんでした。大部分を先に運んでおき、止めている間に運ぶ量を減らす必要があります。',
            'The copy takes days, so it did not finish in the one night available. Most of the files have to be moved beforehand, leaving little to copy while the shares are offline.',
          ),
        },
        {
          slot: 'move',
          at: 'dest',
          when: { option: 'ahead-once' },
          verdict: 'bad',
          impact: { pass: { copy: 0.9 } },
          settled: { pass: { open: 0.8 }, stop: 'stale' },
          why: L(
            'コピーした後に保存や変更をしたファイルは、新しい場所に届いていません。利用を止めた後にもう一度同期して、差分をなくす必要があります。',
            'Files saved or changed after the copy never reached the new place. One more sync is needed after the shares go offline, to remove the differences.',
          ),
        },
        {
          slot: 'move',
          verdict: 'good',
          impact: { badge: L('差分を同期', 'Changes only') },
          why: L(
            '大部分は平日のうちに運んであるので、土曜の夜は、前回のタスクの後に変わった分だけで済みました。利用を止めてから最後の同期をすれば、取り残されるファイルはありません。',
            'Most files had moved during the week, so Saturday night only had to carry what had changed since the last run. With the shares offline before the final sync, nothing is left behind.',
          ),
        },
        {
          slot: 'cutover',
          when: { option: 'remap' },
          verdict: 'bad',
          settled: { nodes: FS_OLD_DONE, pass: { open: 0.7 }, badge: L('リンク切れ', 'Broken links') },
          why: L(
            'ドライブから開く分は新しい場所につながりました。しかし、Excel のリンクや業務アプリの設定に書かれた元の名前はそのままなので、止めた元のサーバーを探して失敗します。',
            'Files opened through the drives went to the new place. The old names written in Excel links and application settings did not change, though, so those look for the old server, which is offline, and fail.',
          ),
        },
        {
          slot: 'cutover',
          when: { all: [FS_EFS, FS_GRADUAL] },
          verdict: 'bad',
          why: L(
            '新しい名前ではフォルダを開けないので、だれも移れません。月曜の朝も、全員が元のサーバーを使っています。',
            'The new name does not open anything, so nobody can move over. On Monday morning everyone is still on the old server.',
          ),
        },
        {
          slot: 'cutover',
          when: FS_GRADUAL,
          verdict: 'bad',
          settled: { pass: { open: 0.7 }, stop: 'stale', badge: L('新旧に分裂', 'Split in two') },
          why: L(
            '新旧のサーバーの両方に書き込まれ、同じファイルの中身が分かれました。元の名前を使うリンクやアプリは、古いほうを開き続けます。切り替えでは、元のサーバーへの書き込みを止めて、行き先を 1 つにします。',
            'Both servers were written to, and copies of the same file drifted apart. Links and applications with the old name keep opening the old one. At a switch, stop writes to the old server and leave only one place to go.',
          ),
        },
        {
          slot: 'cutover',
          when: FS_EFS,
          settled: { nodes: FS_OLD_DONE },
        },
        {
          slot: 'cutover',
          verdict: 'good',
          settled: { nodes: FS_OLD_DONE },
          why: L(
            '元の名前の CNAME レコードが新しいファイルサーバーを指すので、リンクもアプリも直さずに済みました。FSx では、元の名前を DNS エイリアスとして登録できます。Kerberos 認証を使うには、その名前の SPN も元のサーバーから移します。',
            'The CNAME record of the old name points to the new file server, so no link or application had to change. FSx lets you register the old name as a DNS alias. For Kerberos authentication, the SPNs of that name move over from the old server too.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('数か月後、AZ-a で障害が発生', 'Months later, an outage in AZ-a'),
      desc: L('元のサーバーは、もう片付けました。アベイラビリティーゾーン A のリソースがすべて使えなくなります。', 'The old server is long gone. Every resource in Availability Zone A becomes unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        { slot: 'cutover', nodes: FS_OLD_DONE },
        {
          slot: 'dest',
          when: { option: 'efs' },
          verdict: 'bad',
          pass: { open: 0 },
          why: L(
            'リージョン型の EFS のデータは複数の AZ にあり、AZ-a の障害には耐えます。それでも、Windows の PC から開けないことは変わりません。',
            'A Regional EFS file system stores data in several AZs and survives the loss of AZ-a. The Windows PCs still cannot open it, though.',
          ),
        },
        {
          slot: 'dest',
          when: { option: 'ec2' },
          verdict: 'bad',
          pass: { open: 0 },
          why: L(
            'ファイルサーバーは AZ-a のインスタンス 1 台だけなので、止まると代わりがありません。別の AZ への複製と切り替えは、自分で設計して運用する必要があります。',
            'The file server was a single instance in AZ-a, so nothing took its place. Replication to another AZ and failover are yours to design and run.',
          ),
        },
        {
          slot: 'dest',
          when: { option: 'fsx-single' },
          verdict: 'bad',
          pass: { open: 0 },
          why: L(
            'シングル AZ のファイルシステムは、1 つの AZ の中にあるファイルサーバー 1 台とボリュームでできています。別の AZ にスタンバイがないので、その AZ が止まると使えません。',
            'A Single-AZ file system is one file server and its volumes inside a single AZ. There is no standby in another AZ, so it is unavailable while that AZ is down.',
          ),
        },
        {
          slot: 'dest',
          verdict: 'good',
          impact: { pass: { open: 0 }, badge: { b: L('切り替え中', 'Failing over') } },
          settled: { units: { b: 'promoted' }, badge: { b: L('処理を引き継ぎ', 'Took over') } },
          why: L(
            'マルチ AZ では、別の AZ のスタンバイへデータを同期的に複製しています。優先側のファイルサーバーが使えなくなると、自動でスタンバイへフェイルオーバーします。切り替えの短い間だけ待ちますが、つなぐ名前は変わりません。',
            'Multi-AZ replicates data synchronously to a standby in another AZ. When the preferred file server becomes unavailable, it fails over to the standby automatically. There is a short wait during the switch, but the name to connect to stays the same.',
          ),
        },
      ],
    },
  ],
  solution: { dest: 'fsx-multi', move: 'sync-final', cutover: 'alias' },
  traps: [
    { pick: { dest: 'efs' }, fails: 'windows' },
    { pick: { dest: 'ec2' }, fails: 'az' },
    { pick: { dest: 'fsx-single' }, fails: 'az' },
    { pick: { move: 'night-full' }, fails: 'complete' },
    { pick: { move: 'ahead-once' }, fails: 'complete' },
    { pick: { cutover: 'remap' }, fails: 'path' },
    { pick: { cutover: 'gradual' }, fails: 'path' },
  ],
  learnMore: [
    {
      title: L('Amazon FSx for Windows File Server へのオペレーションのカットオーバー', 'Cutting over operations to Amazon FSx for Windows File Server'),
      url: L('https://docs.aws.amazon.com/ja_jp/fsx/latest/WindowsGuide/cutover-to-fsx.html', 'https://docs.aws.amazon.com/fsx/latest/WindowsGuide/cutover-to-fsx.html'),
    },
    {
      title: L('AWS DataSync を使用して既存のファイルを FSx for Windows File Server に移行する', 'Migrating existing files to FSx for Windows File Server using AWS DataSync'),
      url: L('https://docs.aws.amazon.com/ja_jp/fsx/latest/WindowsGuide/migrate-files-to-fsx-datasync.html', 'https://docs.aws.amazon.com/fsx/latest/WindowsGuide/migrate-files-to-fsx-datasync.html'),
    },
    {
      title: L('可用性および耐久性: シングル AZ およびマルチ AZ のファイルシステム', 'Availability and durability: Single-AZ and Multi-AZ file systems'),
      url: L('https://docs.aws.amazon.com/ja_jp/fsx/latest/WindowsGuide/high-availability-multiAZ.html', 'https://docs.aws.amazon.com/fsx/latest/WindowsGuide/high-availability-multiAZ.html'),
    },
    {
      title: L('AWS ストレージサービスの選択', 'Choosing an AWS storage service'),
      url: L('https://docs.aws.amazon.com/ja_jp/decision-guides/latest/decision-guides/choosing-aws-storage-service.html', 'https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-storage-service.html'),
    },
  ],
};
