/** A two-hour job requested from the browser. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const LR_TICKET = { slot: 'accept', option: 'ticket' };
const LR_LAMBDA = { slot: 'run', option: 'lambda' };
/** Three choices that never produce a report, whatever happens around them. */
const LR_ACCEPT_DEAD = { slot: 'accept', when: { not: LR_TICKET }, pass: { report: 0 }, badge: L('時間切れ', 'Timed out') };
const LR_RUN_DEAD = { slot: 'run', when: LR_LAMBDA, pass: { report: 0 }, badge: L('途中で終了', 'Cut off') };
const LR_GIVE_DEAD = { slot: 'give', when: { option: 'in-json' }, pass: { report: 0 }, badge: L('大きすぎる', 'Too large') };
/** No report exists yet, so there is nothing to say about handing it over (or about leaking it). */
const LR_GIVE_SILENT = { slot: 'give', when: { any: [{ not: LR_TICKET }, LR_LAMBDA] }, pass: { leak: 0 }, stop: { leak: 'block' } };
const LR_RUN_SILENT = { slot: 'run', when: { all: [{ not: LR_TICKET }, { not: LR_LAMBDA }] } };

export const scenario = {
  id: 'long-report',
  genre: 'app',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'sap-c03'],
  title: L('2 時間かかるレポートを Web から頼む', 'Ask for a two-hour report from a web page'),
  brief: L(
    '社員が Web の画面から分析レポートを頼むと、サーバー側で計算して PDF を作る仕組みを設計します。計算には 1 件で約 2 時間かかり、途中で区切れない一続きの処理です。PDF は 1 件で約 50 MB あります。ふだんの依頼は 1 日に数件ですが、月末に集中します。API の入口には Amazon API Gateway の REST API を使います。',
    'Staff ask for an analysis report on a web page, and the server side calculates it and makes a PDF. One report takes about two hours of continuous calculation that cannot be split, and the PDF is about 50 MB. There are only a few requests on a normal day, but they pile up at the end of the month. The API entry is an Amazon API Gateway REST API.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Architecture Blog（英語）', 'AWS Architecture Blog'),
    title: L('Managing Asynchronous Workflows with a REST API', 'Managing Asynchronous Workflows with a REST API'),
    url: L('https://aws.amazon.com/blogs/architecture/managing-asynchronous-workflows-with-a-rest-api/', 'https://aws.amazon.com/blogs/architecture/managing-asynchronous-workflows-with-a-rest-api/'),
    note: L(
      '作るのに時間がかかる PDF レポートを REST API で受け付け、裏で作り、あとから状態を問い合わせて S3 の URL を受け取る考え方を参考にしました。計算の実行場所と、URL に期限を付けることは、AWS のドキュメントに基づいて加えました。出来事と数値は当サイトの創作です。',
      'We took the idea of accepting a request for a slow PDF report through a REST API, making it in the background, and asking later for the status and the S3 URL. Where the calculation runs and the time limit on the URL are our additions, based on AWS documentation. The events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'staff', layer: 0, lane: 1, glyph: 'users', label: L('レポートを頼む社員', 'Staff who ask for reports'), short: L('社員', 'Staff') },
    { id: 'api', layer: 1, lane: 1, slot: 'accept', unit: 'a' },
    { id: 'run-t', layer: 2, lane: 0, slot: 'run', unit: 't' },
    { id: 'run-m', layer: 2, lane: 1, slot: 'run', unit: 'm' },
    { id: 'run-b', layer: 2, lane: 2, slot: 'run', unit: 'b' },
    { id: 'store', layer: 3, lane: 1, slot: 'give', unit: 's' },
    { id: 'outsider', layer: 3, lane: 2, glyph: 'attacker', label: L('URL を受け取った社外の人', 'Outsider who got the URL'), short: L('社外の人', 'Outsider') },
  ],
  links: [],
  slots: [
    {
      id: 'accept',
      label: L('依頼の受け付け方', 'How requests are taken'),
      ask: L('依頼を受けた API は、いつ何を返しますか？', 'What does the API answer, and when?'),
      options: [
        {
          id: 'wait',
          name: L('計算が終わるのを待ってから、結果を返す', 'Wait for the calculation, then answer with the result'),
          short: L('終わるまで\n待つ', 'Wait until\ndone'),
          desc: L('ブラウザーは同じリクエストの応答を待ち続けます。API Gateway のタイムアウトは既定のままです。', 'The browser keeps waiting for the answer to the same request. The API Gateway timeout stays at its default.'),
          glyph: 'gateway',
          attrs: { cost: 0, ops: 0 },
          units: { a: 'active' },
        },
        {
          id: 'raise-limit',
          name: L('タイムアウトの引き上げを申請し、計算が終わるのを待つ', 'Request a longer timeout and wait for the calculation'),
          short: L('上限を上げ\nて待つ', 'Raise limit\nand wait'),
          desc: L('API Gateway の統合タイムアウトのクォータを引き上げ、ブラウザーは同じリクエストの応答を待ち続けます。', 'The quota for the API Gateway integration timeout is raised, and the browser keeps waiting for the answer to the same request.'),
          glyph: 'gateway',
          attrs: { cost: 0, ops: 1 },
          units: { a: 'active' },
        },
        {
          id: 'ticket',
          name: L('受付番号をすぐに返し、状態は別の API で答える', 'Return a ticket number right away; a second API reports the status'),
          short: L('受付番号を\n返す', 'Return a\nticket'),
          desc: L('計算は裏で始めます。ブラウザーはあとから受付番号を送り、終わったかどうかを尋ねます。', 'The calculation starts in the background. Later the browser sends the ticket number to ask whether it has finished.'),
          glyph: 'gateway',
          attrs: { cost: 0, ops: 0 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'run',
      label: L('計算する場所', 'Where it is calculated'),
      ask: L('2 時間の計算を、どこで動かしますか？', 'Where does the two-hour calculation run?'),
      options: [
        {
          id: 'fargate',
          name: L('Step Functions から、依頼ごとに Fargate のタスクを起動する', 'Step Functions starts one Fargate task per request'),
          short: L('依頼ごとに\nタスク', 'One task\nper job'),
          desc: L('ワークフローがコンテナのタスクを起動して終わりを待ち、失敗したら決めた回数まで起動し直します。', 'A workflow starts a container task, waits for it to end and starts it again up to a set number of times when it fails.'),
          glyph: 'container',
          attrs: { serverless: true, cost: 2, ops: 1 },
          units: { t: 'active', m: 'active', b: 'active' },
        },
        {
          id: 'lambda',
          name: L('Lambda 関数 1 つで計算する（タイムアウトは最大に設定）', 'One Lambda function does it all (timeout set to the maximum)'),
          short: L('Lambda\n関数', 'Lambda\nfunction'),
          desc: L('依頼ごとに関数を非同期で呼び出し、1 回の実行で計算から PDF の作成まで行います。', 'The function is invoked asynchronously for each request and does everything, from the calculation to the PDF, in one run.'),
          glyph: 'function',
          attrs: { serverless: true, cost: 1, ops: 0 },
          units: { m: 'active' },
        },
        {
          id: 'ec2',
          name: L('計算用の EC2 インスタンスを 2 台、常に動かしておく', 'Keep two EC2 instances running for calculations'),
          short: L('EC2 × 2\n（常時）', 'EC2 × 2\n(always on)'),
          desc: L('空いているインスタンスが依頼を 1 件ずつ計算します。台数は変わりません。', 'Whichever instance is free calculates one request at a time. The number of instances does not change.'),
          glyph: 'compute',
          attrs: { cost: 4, ops: 2 },
          units: { t: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'give',
      label: L('PDF の渡し方', 'How the PDF is handed over'),
      ask: L('できあがった PDF を、社員にどう渡しますか？', 'How do staff get the finished PDF?'),
      options: [
        {
          id: 'in-json',
          name: L('API の JSON の応答に埋め込む', 'Embed it in the JSON answer of the API'),
          short: L('JSON に\n埋め込む', 'Inside\nthe JSON'),
          desc: L('PDF を文字列に変換し、API が返す JSON の 1 項目として渡します。', 'The PDF is turned into text and returned as one field of the JSON the API sends back.'),
          glyph: 'report',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'presigned',
          name: L('非公開の S3 バケットに保存し、期限付きの URL を渡す', 'Store it in a private S3 bucket and give out a time-limited URL'),
          short: L('S3 ＋\n期限付き URL', 'S3 + URL\nthat expires'),
          desc: L('社員が受け取りに来るたびに、API が 10 分だけ有効な署名付き URL を発行します。', 'Each time staff come for the PDF, the API issues a presigned URL that is valid for ten minutes.'),
          glyph: 'storage',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'public',
          name: L('推測しにくい名前で、公開の S3 バケットに保存する', 'Store it under a hard-to-guess name in a public S3 bucket'),
          short: L('公開\nバケット', 'Public\nbucket'),
          desc: L('長いランダムな文字列をファイル名にし、その URL を社員に渡します。', 'The file name is a long random string, and staff get its URL.'),
          glyph: 'storage',
          attrs: { publicRead: true, cost: 0, ops: 0 },
          units: { s: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'report', kind: 'request', label: L('レポートの依頼', 'Report requests'), path: ['staff', 'accept', 'run', 'give'] },
    { id: 'leak', kind: 'hostile', label: L('社外の人による取得', 'Downloads by outsiders'), path: ['outsider', 'give'], base: 0 },
  ],
  baseline: {
    rules: [LR_ACCEPT_DEAD, LR_RUN_DEAD, LR_GIVE_SILENT, LR_GIVE_DEAD],
  },
  requirements: [
    {
      id: 'come-back',
      pillar: 'reliability',
      text: L('依頼したあとに画面を閉じても、あとで PDF を受け取れる', 'Staff can close the page after asking and still get the PDF later'),
      check: { event: 'tab', flow: 'report', min: 0.95 },
      pass: L('画面を閉じている間も計算は進み、戻ってきた社員が PDF を受け取れました。', 'The calculation went on while the page was closed, and staff who came back got the PDF.'),
      fail: L('戻ってきた社員は PDF を受け取れませんでした。', 'Staff who came back could not get the PDF.'),
    },
    {
      id: 'month-end',
      pillar: 'performance',
      text: L('月末に依頼が集中し、途中で失敗する計算があっても、その日のうちに全件を終える', 'Finish every report the same day, even when requests pile up at month end and some calculations fail midway'),
      check: { event: 'month-end', flow: 'report', min: 0.95 },
      pass: L('集中した依頼を並行して計算し、失敗した分もやり直して終えました。', 'The requests were calculated in parallel, and the failed ones were run again and finished.'),
      fail: L('その日のうちに終わらないレポートが残りました。', 'Some reports were not finished that day.'),
    },
    {
      id: 'private',
      pillar: 'security',
      text: L('URL が社外に転送されても、PDF を社外の人に開かせない', 'Outsiders cannot open a PDF even if its URL is forwarded to them'),
      checks: [
        { event: 'forwarded', flow: 'leak', min: 1, step: 'overall' },
        { event: 'forwarded', flow: 'report', min: 0.95, step: 'overall' },
      ],
      pass: L('転送された URL はもう使えず、社員だけが PDF を受け取れました。', 'The forwarded URL no longer worked, and only staff got the PDF.'),
      fail: L('社員だけに PDF を渡すことができませんでした。', 'The design did not hand the PDF to staff and nobody else.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（依頼がない時間の費用を抑える）', 'Keep the cost index at 3 or below (little cost while nobody asks)'),
      check: { metric: 'cost', max: 3 },
      pass: L('計算している間だけ費用がかかり、コスト指数を目安の範囲に収めました。', 'You pay only while something is being calculated, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。依頼が 1 日に数件でも、常に動くサーバーには費用がかかり続けます。', 'The cost index is over the target. Servers that always run cost money even with a few requests a day.'),
    },
  ],
  events: [
    {
      id: 'tab',
      icon: 'crash',
      title: L('依頼した社員が画面を閉じて会議へ', 'Staff close the page and go to a meeting'),
      desc: L('依頼のボタンを押した社員がノート PC を閉じ、3 時間後に画面を開き直しました。', 'People press the request button, close their laptops and open the page again three hours later.'),
      rules: [
        {
          ...LR_ACCEPT_DEAD,
          when: { option: 'wait' },
          verdict: 'bad',
          why: L(
            'REST API の統合タイムアウトは、既定では最長 29 秒です。2 時間の計算を待つと、社員が画面を閉じる前に時間切れになります。長い処理では、受け付けと結果の受け取りを別のリクエストに分けます。',
            'By default the integration timeout of a REST API is 29 seconds at most. Waiting for a two-hour calculation times out before anyone even closes the page. For long work, split asking and collecting into separate requests.',
          ),
        },
        {
          ...LR_ACCEPT_DEAD,
          verdict: 'bad',
          badge: L('接続が切れた', 'Disconnected'),
          why: L(
            'リージョン API とプライベート API では 29 秒を超える設定もできますが、代わりにスロットリングのクォータが下がることがあります。それ以前に、結果は待っている接続にしか返せません。画面を閉じて接続が切れた時点で、受け取る相手がいなくなりました。',
            'Regional and private APIs can go beyond 29 seconds, though this may require a lower throttling quota. The bigger problem is that the result can only go to the waiting connection. Once the page was closed and the connection dropped, there was nobody to receive it.',
          ),
        },
        {
          slot: 'accept',
          verdict: 'good',
          why: L(
            'API は受付番号を返した時点で役目を終え、計算は裏で続きます。ブラウザーとの接続が切れても影響はなく、戻ってきた社員は番号で状態を確かめられました。',
            'The API is done once it has returned the ticket number, and the calculation goes on in the background. A dropped connection does no harm, and staff who came back could check the status by number.',
          ),
        },
        {
          ...LR_RUN_DEAD,
          verdict: 'bad',
          why: L(
            'Lambda 関数のタイムアウトは、通常の関数で最長 30 分、Lambda マネージドインスタンスの非同期呼び出しでも最長 90 分です。区切れない 2 時間の計算は途中で打ち切られます。処理を短く分けられるなら、Step Functions で Lambda 関数をつなぐ方法もあります。',
            'A Lambda function can run for up to 30 minutes, or up to 90 with asynchronous invocation on Lambda Managed Instances. A two-hour calculation that cannot be split is cut off. If the work could be split into short steps, Step Functions could chain Lambda functions.',
          ),
        },
        LR_RUN_SILENT,
        {
          slot: 'run',
          when: { option: 'ec2' },
          verdict: 'warn',
          why: L(
            'EC2 には実行時間の上限がないので、計算は終わりました。ただし、依頼が 1 日に数件の日も、2 台分の費用がかかり続けます。',
            'EC2 has no limit on how long a job runs, so the calculation finished. But two instances cost money all day, even when there are only a few requests.',
          ),
        },
        {
          slot: 'run',
          verdict: 'good',
          why: L(
            'Fargate のタスクには Lambda のような実行時間の上限がないので、2 時間の計算を終えられました。Step Functions の標準ワークフローは、タスクが終わるまで待ってから次へ進みます。',
            'A Fargate task is not bound by a run-time limit like Lambda\'s, so the two-hour calculation finished. A Step Functions Standard workflow waits for the task to end before it moves on.',
          ),
        },
        LR_GIVE_SILENT,
        {
          ...LR_GIVE_DEAD,
          verdict: 'bad',
          why: L(
            'PDF はできましたが、API Gateway が通常の応答で返せるのは 10 MB までです。50 MB の PDF を埋め込んだ JSON は返せません。大きなファイルは S3 に置き、API は受け取り方だけを返します。',
            'The PDF was made, but a normal API Gateway response can carry up to 10 MB, so JSON with a 50 MB PDF inside cannot be returned. Put large files in S3 and let the API return only how to get them.',
          ),
        },
        {
          slot: 'give',
          verdict: 'good',
          why: L(
            'PDF は S3 に残っているので、いつ戻っても受け取れます。大きなファイルは S3 から直接届き、API Gateway のサイズの上限にもかかりません。',
            'The PDF stays in S3, so staff can collect it whenever they come back. The large file comes straight from S3, outside the size limit of API Gateway.',
          ),
        },
      ],
    },
    {
      id: 'month-end',
      icon: 'surge',
      title: L('月末：依頼が 30 倍、途中で止まる計算も', 'Month end: thirty times the requests, and some fail midway'),
      desc: L('月末の午前中に依頼が集中しました。計算の一部は、始まってしばらくしてから異常終了します。', 'Requests pile up on the last morning of the month. Some calculations crash some time after they start.'),
      load: { report: 30 },
      rules: [
        {
          ...LR_ACCEPT_DEAD,
          verdict: 'bad',
          why: L(
            '依頼の数だけ、応答を待つ接続が並びました。計算が終わる前に時間切れや切断で途切れるので、社員は同じ依頼を出し直し、計算だけが増えていきます。',
            'There were as many waiting connections as requests. They timed out or dropped before the calculations ended, so staff asked again and the work only grew.',
          ),
        },
        { slot: 'accept' },
        {
          ...LR_RUN_DEAD,
          verdict: 'bad',
          why: L(
            'Lambda は同時に動く数を増やせますが、1 回の実行時間の上限は変わりません。並行して動いた計算が、どれも途中で打ち切られました。',
            'Lambda can run many copies at once, but the limit on a single run stays the same. They all ran in parallel and were all cut off.',
          ),
        },
        LR_RUN_SILENT,
        {
          slot: 'run',
          when: { option: 'ec2' },
          verdict: 'bad',
          pass: { report: 0.3 },
          stop: 'throttle',
          units: { t: 'overload', b: 'overload' },
          why: L(
            '2 台で 1 件ずつ、1 件 2 時間かけて計算するので、順番を待つ依頼がその日のうちに終わりませんでした。途中で止まった計算をやり直す仕組みも、自分で作る必要があります。',
            'Two instances take one request each for two hours at a time, so the requests in line were not finished that day. Running failed calculations again is also something you have to build.',
          ),
        },
        {
          slot: 'run',
          verdict: 'good',
          impact: { badge: L('失敗分を再実行', 'Retrying') },
          settled: { units: { t: 'scaled', m: 'scaled', b: 'scaled' } },
          why: L(
            '依頼ごとに別のタスクが動くので、月末だけ並行して計算できます。異常終了したタスクは、Step Functions の再試行（Retry）の設定で自動的に起動し直されました。やり直しても困らないように、同じ依頼の結果は同じ場所に上書きします。',
            'Each request has its own task, so many run in parallel just for month end. Tasks that crashed were started again by the Retry setting in Step Functions. To make a rerun harmless, results of the same request overwrite the same file.',
          ),
        },
        LR_GIVE_SILENT,
        {
          ...LR_GIVE_DEAD,
          verdict: 'bad',
          why: L(
            '計算が終わっても、50 MB の PDF は JSON の応答に収まらず、1 件も渡せませんでした。',
            'The calculations finished, but a 50 MB PDF does not fit in the JSON answer, so not one was handed over.',
          ),
        },
      ],
    },
    {
      id: 'forwarded',
      icon: 'leak',
      title: L('PDF の URL が社外に転送される', 'The URL of a PDF is forwarded outside the company'),
      desc: L('社員が前の日に受け取った URL を貼ったメールが、誤って社外の人に届きました。', 'An email containing the URL that an employee got the day before reaches an outsider by mistake.'),
      load: { leak: 0.5 },
      rules: [
        {
          ...LR_ACCEPT_DEAD,
          verdict: 'bad',
          why: L(
            '待っている接続が計算の途中で切れるので、社員もまだ PDF を受け取れていません。',
            'The waiting connection breaks during the calculation, so staff have not received any PDF either.',
          ),
        },
        { slot: 'accept' },
        {
          ...LR_RUN_DEAD,
          verdict: 'bad',
          why: L(
            '計算が途中で打ち切られるので、社員に渡す PDF がまだありません。',
            'The calculation is cut off, so there is no PDF to give to staff yet.',
          ),
        },
        LR_GIVE_SILENT,
        {
          ...LR_GIVE_DEAD,
          pass: { report: 0, leak: 0 },
          stop: { leak: 'block' },
          verdict: 'bad',
          why: L(
            'URL を使わないので転送はされませんが、PDF が大きすぎて、社員にも渡せていません。',
            'With no URL there is nothing to forward, but the PDF is too large to reach staff either.',
          ),
        },
        {
          slot: 'give',
          when: { option: 'public' },
          verdict: 'bad',
          units: { s: 'exposed' },
          why: L(
            '推測しにくい名前でも、公開バケットのファイルは、URL を知った人ならだれでも、いつまでも開けます。転送された 1 通のメールで、社外の人に PDF を見られました。',
            'However hard the name is to guess, anyone who learns the URL of a file in a public bucket can open it, for as long as it is there. One forwarded email was enough for an outsider to see the PDF.',
          ),
        },
        {
          slot: 'give',
          verdict: 'good',
          pass: { leak: 0 },
          stop: { leak: 'block' },
          badge: L('期限切れ', 'Expired'),
          why: L(
            'バケットは非公開で、前の日に渡した署名付き URL はもう期限切れです。社外の人は開けませんでした。期限内なら URL を持つ人はだれでも使えるので、期限は短くし、社員が受け取りに来るたびに発行し直します。',
            'The bucket is private, and the presigned URL from the day before has expired, so the outsider could not open it. Until it expires, anyone who has the URL can use it, so keep the time short and issue a new one each time staff come for the file.',
          ),
        },
      ],
    },
  ],
  solution: { accept: 'ticket', run: 'fargate', give: 'presigned' },
  traps: [
    { pick: { accept: 'wait' }, fails: 'come-back' },
    { pick: { accept: 'raise-limit' }, fails: 'come-back' },
    { pick: { run: 'lambda' }, fails: 'month-end' },
    { pick: { run: 'ec2' }, fails: 'month-end' },
    { pick: { give: 'in-json' }, fails: 'come-back' },
    { pick: { give: 'public' }, fails: 'private' },
  ],
  learnMore: [
    {
      title: L('Step Functions で Amazon ECS または Fargate タスクを実行する', 'Run Amazon ECS or Fargate tasks with Step Functions'),
      url: L('https://docs.aws.amazon.com/ja_jp/step-functions/latest/dg/connect-ecs.html', 'https://docs.aws.amazon.com/step-functions/latest/dg/connect-ecs.html'),
    },
    {
      title: L('API Gateway での REST API の設定および実行に関するクォータ', 'Quotas for configuring and running a REST API in API Gateway'),
      url: L('https://docs.aws.amazon.com/ja_jp/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html', 'https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html'),
    },
    {
      title: L('Lambda クォータ', 'Lambda quotas'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/gettingstarted-limits.html', 'https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html'),
    },
    {
      title: L('署名付き URL を使用したオブジェクトの共有', 'Sharing objects with presigned URLs'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/ShareObjectPreSignedURL.html'),
    },
  ],
};
