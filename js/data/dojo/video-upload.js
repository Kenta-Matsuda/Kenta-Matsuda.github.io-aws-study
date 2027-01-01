/** Large uploads from phones, straight to storage. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const VU_API = { slot: 'route', option: 'api-lambda' };
const VU_SERVER = { slot: 'route', option: 'server' };
const VU_DIRECT = { slot: 'route', option: 'presigned' };
/** With API Gateway and Lambda in the path no video ever arrives (a small malware file does). */
const VU_API_DEAD = {
  slot: 'route',
  when: VU_API,
  pass: { upload: 0 },
  units: { r: 'overload' },
  badge: L('受け取れない', 'Too large'),
};
/** How the object is sent to S3 only matters when the phone talks to S3 itself. */
const VU_SEND_UNUSED = { slot: 'send', when: { not: VU_DIRECT }, units: { s: 'idle' } };

export const scenario = {
  id: 'video-upload',
  genre: 'web',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'scs-c03'],
  title: L('スマホから大きな動画を受け取る', 'Receive large videos from phones'),
  brief: L(
    '利用者がスマホで撮った動画を投稿し、ほかの利用者が見るサービスを作ります。動画は 1 本で数百 MB から 3 GB あり、電波の弱い場所からも送られます。動画は Amazon S3 に保存します。回線が途切れても投稿でき、投稿が急に増えても受け取れ、危険なファイルをだれにも見せない構成を選んでください。',
    'You are building a service where people post videos shot on their phones for others to watch. A video is between a few hundred MB and 3 GB and may be sent from a place with a weak signal. Videos are stored in Amazon S3. Choose a design that survives dropped connections, copes with a sudden rush of posts and never shows a dangerous file to anyone.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Compute Blog（英語）', 'AWS Compute Blog'),
    title: L('Patterns for building an API to upload files to Amazon S3', 'Patterns for building an API to upload files to Amazon S3'),
    url: L('https://aws.amazon.com/blogs/compute/patterns-for-building-an-api-to-upload-files-to-amazon-s3/', 'https://aws.amazon.com/blogs/compute/patterns-for-building-an-api-to-upload-files-to-amazon-s3/'),
    note: L(
      'API Gateway を経由する方法と、署名付き URL で S3 へ直接送る方法の比較を参考にしました。マルウェア検査は Amazon GuardDuty のドキュメントに基づいて加えました。サービスの設定、出来事、数値は当サイトの創作です。',
      'We took the comparison between sending files through API Gateway and sending them straight to S3 with a presigned URL. The malware scan is our addition, based on the Amazon GuardDuty documentation. The service, the events and the numbers are ours.',
    ),
  },
  layers: 5,
  zones: [],
  nodes: [
    { id: 'phone', layer: 0, lane: 1, glyph: 'users', label: L('投稿する人のスマホ', 'Phones of people who post'), short: L('投稿する人', 'Uploader') },
    { id: 'bad-user', layer: 0, lane: 2, glyph: 'attacker', label: L('悪意のある投稿者', 'Malicious uploader'), short: L('悪意のある\n投稿者', 'Malicious\nuploader') },
    { id: 'send-node', layer: 1, lane: 0, slot: 'send', unit: 's' },
    { id: 'route-node', layer: 1, lane: 1, slot: 'route', unit: 'r' },
    { id: 'bucket', layer: 2, lane: 1, glyph: 'storage', label: L('動画を保存する S3 バケット', 'S3 bucket for videos'), short: L('S3 バケット', 'S3 bucket') },
    { id: 'check-node', layer: 3, lane: 1, slot: 'check', unit: 'c' },
    { id: 'viewers', layer: 4, lane: 1, glyph: 'users', label: L('動画を見る人', 'Viewers'), short: L('見る人', 'Viewers') },
  ],
  links: [
    { from: 'send-node', to: 'route-node', style: 'aux', when: VU_DIRECT },
  ],
  slots: [
    {
      id: 'route',
      label: L('動画が通る経路', 'Path of the video'),
      ask: L('スマホから S3 まで、動画をどう運びますか？', 'How does a video get from the phone to S3?'),
      options: [
        {
          id: 'presigned',
          name: L('署名付き URL を発行し、スマホから S3 へ直接送る', 'Issue presigned URLs; the phone sends straight to S3'),
          short: L('署名付き\nURL', 'Presigned\nURL'),
          desc: L('API は本人確認をして、期限付きの URL を返します。動画の本体は API を通りません。', 'The API checks who is asking and returns a time-limited URL. The video itself does not pass through the API.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'api-lambda',
          name: L('API Gateway と AWS Lambda で受け取り、S3 へ保存する', 'Receive with API Gateway and AWS Lambda, then save to S3'),
          short: L('API Gateway\n＋ Lambda', 'API Gateway\n+ Lambda'),
          desc: L('スマホは動画を 1 回のリクエストで API に送ります。Lambda 関数が本人確認をして、受け取った動画を S3 に書き込みます。', 'The phone sends the video to the API in a single request. A Lambda function checks who is asking and writes the video to S3.'),
          glyph: 'gateway',
          attrs: { serverless: true, cost: 1, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'server',
          name: L('EC2 の受付サーバー 2 台で受け取り、S3 へ保存する', 'Receive on two EC2 upload servers, then save to S3'),
          short: L('EC2 × 2\n受付サーバー', 'EC2 × 2\nservers'),
          desc: L('2 つの AZ に 1 台ずつ置いたサーバーが、動画を 1 回の HTTP リクエストで受け取り、S3 に書き込みます。台数は変わりません。', 'One server in each of two AZs takes a video in a single HTTP request and writes it to S3. The number of servers does not change.'),
          glyph: 'compute',
          attrs: { multiAz: true, cost: 3, ops: 2 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'send',
      label: L('S3 への送り方', 'How it is sent to S3'),
      ask: L('大きな動画を、S3 へどう送りますか？', 'How is a large video sent to S3?'),
      options: [
        {
          id: 'put-retry',
          name: L('1 回の PUT で送り、失敗したら自動で再試行する', 'Send in a single PUT and retry automatically on failure'),
          short: L('1 回の PUT\n＋再試行', 'Single PUT\n+ retry'),
          desc: L('動画全体を 1 つのリクエストで送ります。失敗したら、アプリが同じリクエストをもう一度送ります。', 'The whole video goes in one request. When it fails, the app sends the same request again.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'multipart',
          name: L('マルチパートアップロードで送る', 'Use multipart upload'),
          short: L('マルチ\nパート', 'Multipart\nupload'),
          desc: L('動画をパートに分けて送り、最後に S3 が 1 つのオブジェクトに組み立てます。署名付き URL はパートごとに発行します。', 'The video is sent in parts, and S3 assembles them into one object at the end. A presigned URL is issued for each part.'),
          glyph: 'stream',
          attrs: { cost: 0, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'put-ta',
          name: L('S3 Transfer Acceleration を有効にし、1 回の PUT で送る', 'Enable S3 Transfer Acceleration and send in a single PUT'),
          short: L('Transfer\nAcceleration', 'Transfer\nAcceleration'),
          desc: L('動画全体を 1 つのリクエストで近くのエッジロケーションへ送り、そこから最適化されたネットワーク経路で S3 に届けます。', 'The whole video goes in one request to a nearby edge location and reaches S3 over an optimized network path.'),
          glyph: 'edge',
          attrs: { cost: 1, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'check',
      label: L('公開前の確認', 'Check before release'),
      ask: L('S3 に届いた動画を、いつ見られるようにしますか？', 'When does a video in S3 become watchable?'),
      options: [
        {
          id: 'type-check',
          name: L('拡張子と Content-Type を確認し、動画なら公開する', 'Check the extension and Content-Type; release it if it says video'),
          short: L('拡張子を\n確認', 'Check\nextension'),
          desc: L('ファイル名の拡張子と、投稿時に申告された Content-Type が動画であることを確かめて公開します。', 'The video is released when the file extension and the Content-Type declared at upload both say it is a video.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'scan-delete',
          name: L('届いたら公開し、GuardDuty の検査で脅威が見つかったら自動で削除する', 'Release on arrival; delete automatically when a GuardDuty scan finds a threat'),
          short: L('公開後に\n検査と削除', 'Scan, then\ndelete'),
          desc: L('GuardDuty Malware Protection for S3 が新しいファイルを検査し、結果のイベントを受けた Lambda 関数が、脅威のあるファイルを削除します。', 'GuardDuty Malware Protection for S3 scans each new file, and a Lambda function that receives the result event deletes files with a threat.'),
          glyph: 'shield',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'scan-gate',
          name: L('GuardDuty の検査で「脅威なし」のタグが付いたファイルだけ読めるようにする', 'Allow reads only for files that a GuardDuty scan has tagged as clean'),
          short: L('タグが付けば\n読める', 'Readable\nif tagged'),
          desc: L('GuardDuty Malware Protection for S3 が検査結果をタグで付けます。バケットポリシーは、そのタグの値で読み取りを許すかどうかを決めます。', 'GuardDuty Malware Protection for S3 tags each file with the scan result, and the bucket policy decides on reads by the value of that tag.'),
          glyph: 'key',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { c: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'upload', kind: 'request', label: L('動画の投稿', 'Video posts'), path: ['phone', 'route', 'bucket', 'check', 'viewers'] },
    { id: 'virus', kind: 'hostile', label: L('マルウェア入りのファイル', 'Files with malware'), path: ['bad-user', 'route', 'bucket', 'check', 'viewers'], base: 0 },
  ],
  baseline: {
    rules: [VU_API_DEAD, VU_SEND_UNUSED],
  },
  requirements: [
    {
      id: 'resume',
      pillar: 'reliability',
      text: L('送信中に回線が途切れても、最初から送り直さずに投稿を終えられる', 'A post can finish after a dropped connection without starting over'),
      check: { event: 'weak', flow: 'upload', min: 0.95 },
      pass: L('途切れたところだけを送り直し、大きな動画の投稿を終えられました。', 'Only the interrupted piece was sent again, and the large videos went through.'),
      fail: L('電波の弱い場所から、大きな動画の投稿を終えられませんでした。', 'Large videos could not be posted from a place with a weak signal.'),
    },
    {
      id: 'surge',
      pillar: 'performance',
      text: L('投稿が通常の 10 倍になっても受け取り続ける', 'Keep receiving when posts grow to ten times normal'),
      check: { event: 'surge', flow: 'upload', min: 0.95 },
      pass: L('10 倍の投稿を受け取れました。', 'The ten-fold posts were all received.'),
      fail: L('10 倍の投稿を受け取れませんでした。動画の本体がどこを通るかを見直します。', 'The ten-fold posts could not be received. Look again at what the video data passes through.'),
    },
    {
      id: 'safe',
      pillar: 'security',
      text: L('検査で問題がないとわかるまで、投稿されたファイルをだれにも見せない', 'Nobody can open a posted file until a scan has cleared it'),
      checks: [
        { event: 'malware', flow: 'virus', min: 1, step: 'overall' },
        { event: 'malware', flow: 'upload', min: 0.95, step: 'overall' },
      ],
      pass: L('マルウェア入りのファイルは一度も読まれず、問題のない動画は公開されました。', 'The files with malware were never opened, and the clean videos were released.'),
      fail: L('検査済みの動画だけを公開することができませんでした。', 'The design did not release clean videos and nothing else.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 2 以下に抑える（投稿がない時間の費用を抑える）', 'Keep the cost index at 2 or below (little cost while nobody is posting)'),
      check: { metric: 'cost', max: 2 },
      pass: L('使った分だけ費用がかかる構成で、コスト指数を目安の範囲に収めました。', 'You pay for what is used, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。受付サーバーは、投稿がない時間も費用がかかり続けます。', 'The cost index is over the target. Upload servers cost money even while nobody is posting.'),
    },
  ],
  events: [
    {
      id: 'weak',
      icon: 'transfer',
      title: L('電波の弱い場所から 3 GB の動画を投稿', 'A 3 GB video from a place with a weak signal'),
      desc: L('移動中の利用者が 3 GB の動画を送り始めました。送り終えるまでに、接続が何度か途切れます。', 'People on the move start sending 3 GB videos. The connection drops several times before the transfer ends.'),
      rules: [
        {
          ...VU_API_DEAD,
          verdict: 'bad',
          why: L(
            'API Gateway の REST API が受け取れるリクエストは 10 MB まで、Lambda の同期呼び出しは 6 MB までで、どちらも引き上げられません。回線の状態に関係なく、数百 MB の動画は受け取れません。',
            'An API Gateway REST API accepts requests of up to 10 MB and a synchronous Lambda invocation up to 6 MB, and neither can be raised. A video of a few hundred MB cannot get in, whatever the signal is like.',
          ),
        },
        {
          slot: 'route',
          when: VU_SERVER,
          verdict: 'bad',
          pass: { upload: 0.3 },
          badge: L('最初から送り直し', 'Starting over'),
          why: L(
            'スマホから受付サーバーまでは 1 回の HTTP リクエストなので、途切れると最初から送り直しです。S3 のマルチパートアップロードを使えるのはサーバーから S3 までの区間で、スマホ側の再開の仕組みは自分で作ることになります。',
            'The leg from the phone to the server is a single HTTP request, so a dropped connection means starting over. S3 multipart upload can help only between the server and S3; a way to resume on the phone side is yours to build.',
          ),
        },
        {
          slot: 'route',
          verdict: 'good',
          why: L(
            '署名付き URL は、AWS の認証情報を持たない人にも、期限を決めてアップロードを許可できる URL です。動画が S3 へ直接届くので、API Gateway や Lambda のサイズの上限にかかりません。URL を知っている人はだれでも使えるため、期限は必要な長さにとどめます。',
            'A presigned URL lets someone without AWS credentials upload for a limited time. The video goes straight to S3, so the size limits of API Gateway and Lambda do not apply. Anyone who has the URL can use it, so keep it valid only as long as needed.',
          ),
        },
        {
          ...VU_SEND_UNUSED,
          verdict: 'warn',
          why: L(
            'S3 への送り方が回線の途切れに効くのは、スマホが S3 へ直接送るときです。この経路では、スマホの通信相手は S3 ではありません。',
            'How the file is sent to S3 helps with a dropped connection only when the phone talks to S3 itself. On this path it does not.',
          ),
        },
        {
          slot: 'send',
          at: 'route',
          when: { option: 'put-retry' },
          verdict: 'bad',
          pass: { upload: 0.3 },
          nodes: { 'send-node': 'overload' },
          why: L(
            '1 回の PUT は 5 GB まで送れるので、3 GB の動画もサイズの上では送れます。しかし途中で途切れると、再試行は最初の 1 バイトからです。大きな動画ほど、送り終える前にまた途切れます。',
            'A single PUT can carry up to 5 GB, so a 3 GB video fits. But when the connection drops, the retry starts from the first byte, and the larger the video, the more likely it drops again before the end.',
          ),
        },
        {
          slot: 'send',
          at: 'route',
          when: { option: 'put-ta' },
          verdict: 'bad',
          pass: { upload: 0.35 },
          nodes: { 'send-node': 'overload' },
          why: L(
            'Transfer Acceleration は、遠いバケットへの転送を速くする機能です。途切れた転送の続きから送る機能ではないので、1 回の PUT のままでは最初から送り直しになります。',
            'Transfer Acceleration speeds up transfers to a distant bucket. It does not continue an interrupted transfer, so with a single PUT the upload still starts over.',
          ),
        },
        {
          slot: 'send',
          verdict: 'good',
          why: L(
            'マルチパートアップロードでは、失敗したパートだけを送り直せます。S3 は 100 MB 以上のオブジェクトでの利用を推奨しています。途中でやめた投稿のパートにも保存料金がかかるため、未完了のアップロードを消すライフサイクルルールも設定します。',
            'With multipart upload only the failed part is sent again. S3 recommends it for objects of 100 MB or more. Parts of abandoned posts are billed as storage too, so add a lifecycle rule that removes incomplete uploads.',
          ),
        },
      ],
    },
    {
      id: 'malware',
      icon: 'poison',
      title: L('動画に見せかけたマルウェアが届く', 'Malware disguised as a video arrives'),
      desc: L('悪意のある投稿者が、拡張子を動画に変えた数 MB のマルウェアを投稿しました。ほかの利用者は、新しい投稿をすぐに開こうとします。', 'A malicious uploader posts a few MB of malware renamed with a video extension. Other people try to open new posts right away.'),
      load: { virus: 0.5 },
      rules: [
        {
          ...VU_API_DEAD,
          verdict: 'bad',
          why: L(
            'サイズの上限を超える動画は S3 に届かず、届いたのは小さなマルウェアだけでした。確認の仕方より先に、受け取る経路を直す必要があります。',
            'The videos are over the size limits and never reach S3; only the small malware file got in. The path has to be fixed before the check matters.',
          ),
        },
        VU_SEND_UNUSED,
        {
          slot: 'check',
          when: { option: 'type-check' },
          verdict: 'bad',
          units: { c: 'exposed' },
          why: L(
            '拡張子も Content-Type も、送る側が自由に付けられる情報です。ファイルの中身は調べていないため、動画に見せかけたマルウェアがそのまま公開されました。',
            'The sender can set both the extension and the Content-Type freely. The content was never inspected, so the disguised malware was released as it was.',
          ),
        },
        {
          slot: 'check',
          when: { option: 'scan-delete' },
          verdict: 'bad',
          impact: { units: { c: 'exposed' }, badge: L('検査中も読める', 'Readable during scan') },
          settled: { pass: { virus: 0 }, stop: 'block', badge: L('見つけて削除', 'Found and deleted') },
          why: L(
            'GuardDuty はマルウェアを見つけ、ファイルは削除されました。しかし検査は S3 に保存された後に始まるので、結果が出るまでの間にファイルを開かれました。見つける仕組みだけでは足りず、結果が出るまで読ませない制御が必要です。',
            'GuardDuty found the malware and the file was deleted. But the scan starts after the file is stored in S3, and people opened it before the result came in. Detection is not enough; reads have to be held back until the result is known.',
          ),
        },
        {
          slot: 'check',
          verdict: 'good',
          pass: { virus: 0 },
          stop: 'block',
          badge: L('読み取りを拒否', 'Read denied'),
          why: L(
            'GuardDuty は検査が終わると、結果をオブジェクトのタグに書きます。バケットポリシーで、タグが「脅威なし（NO_THREATS_FOUND）」でないファイルの読み取りを拒否したので、検査前のファイルもマルウェアも開けませんでした。同じポリシーで、このタグを GuardDuty 以外が書き換えることも禁止します。',
            'When a scan ends, GuardDuty writes the result to a tag on the object. The bucket policy denies reads unless the tag says NO_THREATS_FOUND, so neither unscanned files nor the malware could be opened. The same policy should also stop anyone but GuardDuty from changing that tag.',
          ),
        },
      ],
    },
    {
      id: 'surge',
      icon: 'surge',
      title: L('花火大会の夜：投稿が 10 倍に', 'Fireworks night: ten times the posts'),
      desc: L('大きな花火大会が終わり、投稿が一斉に始まりました。', 'A big fireworks show ends and everyone starts posting at once.'),
      load: { upload: 10 },
      rules: [
        {
          ...VU_API_DEAD,
          verdict: 'bad',
          why: L(
            'Lambda は同時に動く数を増やせますが、1 回のリクエストで運べるサイズは増えません。動画は 1 本も届きませんでした。',
            'Lambda can run more copies at once, but the size of a single request does not grow. Not one video arrived.',
          ),
        },
        {
          slot: 'route',
          when: VU_SERVER,
          verdict: 'bad',
          pass: { upload: 0.3 },
          stop: 'throttle',
          units: { r: 'overload' },
          why: L(
            '動画の本体がすべて 2 台の受付サーバーを通るため、ネットワークと接続数がすぐに限界になりました。台数を増やせば受け取れますが、S3 に入れるだけのデータを中継するためにサーバーを増やし続けることになります。',
            'All the video data passes through the two servers, so their network and connections ran out. More servers would help, but you would keep adding them just to relay data that only needs to reach S3.',
          ),
        },
        {
          slot: 'route',
          verdict: 'good',
          why: L(
            '自社の API が処理するのは、小さな URL 発行のリクエストだけです。動画の本体は S3 が受け取り、S3 はリクエストの増加に合わせて自動で拡張します。拡張の途中で 503（Slow Down）が返ることがあるので、アプリでは間隔を空けて再試行します。',
            'Your API handles only the small requests for URLs. S3 takes the video data and scales automatically as requests grow. It can return 503 (Slow Down) while it scales, so the app should retry with a growing delay.',
          ),
        },
        VU_SEND_UNUSED,
      ],
    },
  ],
  solution: { route: 'presigned', send: 'multipart', check: 'scan-gate' },
  traps: [
    { pick: { route: 'api-lambda' }, fails: 'resume' },
    { pick: { route: 'server' }, fails: 'surge' },
    { pick: { send: 'put-retry' }, fails: 'resume' },
    { pick: { send: 'put-ta' }, fails: 'resume' },
    { pick: { check: 'type-check' }, fails: 'safe' },
    { pick: { check: 'scan-delete' }, fails: 'safe' },
  ],
  learnMore: [
    {
      title: L('署名付き URL を使用したオブジェクトのアップロード', 'Uploading objects with presigned URLs'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/PresignedUrlUploadObject.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html'),
    },
    {
      title: L('Amazon S3 でのマルチパートアップロードを使用したオブジェクトのアップロードとコピー', 'Uploading and copying objects using multipart upload in Amazon S3'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/mpuoverview.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html'),
    },
    {
      title: L('Malware Protection for S3 によるタグベースのアクセスコントロール (TBAC) の使用', 'Using tag-based access control (TBAC) with Malware Protection for S3'),
      url: L('https://docs.aws.amazon.com/ja_jp/guardduty/latest/ug/tag-based-access-s3-malware-protection.html', 'https://docs.aws.amazon.com/guardduty/latest/ug/tag-based-access-s3-malware-protection.html'),
    },
    {
      title: L('Malware Protection for S3 の仕組み', 'How does Malware Protection for S3 work?'),
      url: L('https://docs.aws.amazon.com/ja_jp/guardduty/latest/ug/how-malware-protection-for-s3-gdu-works.html', 'https://docs.aws.amazon.com/guardduty/latest/ug/how-malware-protection-for-s3-gdu-works.html'),
    },
  ],
};
