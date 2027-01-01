/** Inference that takes minutes and arrives irregularly. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const IH_ASYNC = { slot: 'mode', option: 'async' };
const IH_BATCH = { slot: 'mode', option: 'batch' };
/** The model answers within the call: a job of ten minutes never finishes. */
const IH_IN_CALL = { slot: 'mode', option: ['realtime', 'serverless'] };
const IH_REALTIME = { slot: 'mode', option: 'realtime' };
/** Nothing to size: the service starts the compute by itself. */
const IH_NO_FLEET = { slot: 'mode', option: ['serverless', 'batch'] };
const IH_SCALE_UNUSED = { slot: 'scale', when: IH_NO_FLEET, units: { i: 'bypass' } };
const IH_RESULT_UNUSED = { slot: 'result', when: IH_IN_CALL, units: { r: 'idle' } };
const IH_MODE_DEAD = { slot: 'mode', when: { option: ['realtime', 'serverless'] }, pass: { jobs: 0, results: 0 }, badge: L('時間切れ', 'Timed out') };

const IH_WHY_SCALE_OUT = L(
  'キューで待つ依頼が増えたので、Auto Scaling が台数を増やしました。非同期推論では、1 台あたりの待ちの件数（ApproximateBacklogSizePerInstance）を目標値に保つように増減させます。',
  'More requests were waiting in the queue, so auto scaling added instances. With asynchronous inference it keeps the number of waiting requests per instance (ApproximateBacklogSizePerInstance) near a target.',
);

export const scenario = {
  id: 'infer-heavy',
  genre: 'ai',
  level: 'associate',
  exams: ['mla-c02', 'saa-c03'],
  title: L('10 分かかる推論を必要なときだけ動かす', 'Run ten-minute inference only when it is needed'),
  brief: L(
    '建設会社が、現場の 3D スキャンから部材を数えるモデルを社内に公開します。データは 1 件で数百 MB、推論は GPU で 10 分ほどかかります。依頼は不定期で、何日も来ないことも、月末に集中することもあります。受け付けから 1 時間以内に処理し、依頼がない間は推論用のインスタンスを動かさない構成を選んでください。',
    'A construction company offers its staff a model that counts parts in 3D scans of building sites. One scan is hundreds of megabytes, and inference takes about ten minutes on a GPU. Requests are irregular: none for days, then a rush at the end of the month. Choose a design that processes each request within an hour of arrival and runs no inference instances while there are no requests.',
  ),
  source: {
    kind: 'pattern',
    site: L('Amazon SageMaker AI デベロッパーガイド', 'Amazon SageMaker AI Developer Guide'),
    title: L('Amazon SageMaker AI の推論オプション', 'Inference options in Amazon SageMaker AI'),
    url: L('https://docs.aws.amazon.com/ja_jp/sagemaker/latest/dg/deploy-model-options.html', 'https://docs.aws.amazon.com/sagemaker/latest/dg/deploy-model-options.html'),
    note: L(
      '4 つの推論方式の使い分けをもとにしました。台数の増減と結果の受け取り方は、非同期推論のページに基づきます。会社の設定、出来事、数値は当サイトの創作です。',
      'Based on how the page separates the four inference options. Scaling and delivery of results follow the asynchronous inference pages. The company, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'staff', layer: 0, lane: 1, glyph: 'users', label: L('現場の担当者', 'Site staff'), short: L('現場の\n担当者', 'Site\nstaff') },
    { id: 'app', layer: 1, lane: 0, glyph: 'gateway', label: L('受付アプリ', 'Request app'), short: L('受付\nアプリ', 'Request\napp') },
    { id: 'result-node', layer: 1, lane: 2, slot: 'result', unit: 'r' },
    { id: 'mode-node', layer: 2, lane: 0, slot: 'mode', unit: 'm' },
    { id: 'store', layer: 2, lane: 2, glyph: 'storage', label: L('結果の保存先（Amazon S3）', 'Results (Amazon S3)'), short: L('結果\n（S3）', 'Results\n(S3)') },
    { id: 'scale-node', layer: 3, lane: 1, slot: 'scale', unit: 'i' },
  ],
  slots: [
    {
      id: 'mode',
      label: L('推論の方式', 'Inference option'),
      ask: L('受付アプリは、どの方式でモデルを呼び出しますか？', 'Which inference option does the request app use?'),
      options: [
        {
          id: 'realtime',
          name: L('リアルタイム推論', 'Real-time inference'),
          short: L('リアルタイム\n推論', 'Real-time\ninference'),
          desc: L('常設のエンドポイントへデータを送り、その呼び出しの応答として結果を受け取ります。', 'Data is sent to a persistent endpoint, and the result comes back as the response to that call.'),
          glyph: 'model',
          attrs: { cost: 2, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'serverless',
          name: L('サーバーレス推論', 'Serverless inference'),
          short: L('サーバーレス\n推論', 'Serverless\ninference'),
          desc: L('インスタンスを選ばずにエンドポイントを作り、呼び出しの応答として結果を受け取ります。', 'The endpoint is created without choosing instances, and the result comes back as the response to the call.'),
          glyph: 'model',
          attrs: { serverless: true, cost: 1, ops: 0 },
          units: { m: 'active' },
        },
        {
          id: 'async',
          name: L('非同期推論', 'Asynchronous inference'),
          short: L('非同期推論', 'Async\ninference'),
          desc: L('データを S3 に置いて呼び出すと、依頼がキューに入ります。結果は S3 に保存されます。', 'Data is placed in S3, and each call puts a request in a queue. The result is stored in S3.'),
          glyph: 'queue',
          attrs: { cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'batch',
          name: L('1 日 1 回のバッチ変換', 'A batch transform job once a day'),
          short: L('バッチ変換', 'Batch\ntransform'),
          desc: L('その日の依頼を S3 に集め、毎日深夜 2 時に 1 つのジョブでまとめて推論します。結果は S3 に保存されます。', 'The day\'s requests are collected in S3 and one job runs inference on all of them at two every morning. The results are stored in S3.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { m: 'active' },
        },
      ],
    },
    {
      id: 'scale',
      label: L('推論インスタンスの台数', 'Number of instances'),
      ask: L('推論用のインスタンスを、何台動かしますか？', 'How many inference instances run?'),
      options: [
        {
          id: 'always',
          name: L('最小 1 台、負荷に応じて増やす', 'At least one, more under load'),
          short: L('最小 1 台', 'Minimum\n1'),
          desc: L('いつでも 1 台は起動しておき、負荷が増えたら Auto Scaling で台数を増やします。', 'One instance is always running, and auto scaling adds more as the load grows.'),
          glyph: 'compute',
          attrs: { autoScaling: true, cost: 3, ops: 0 },
          units: { i: 'active' },
        },
        {
          id: 'backlog',
          name: L('最小 0 台、待っている依頼に応じて増やす', 'At least zero, following the requests that wait'),
          short: L('最小 0 台', 'Minimum\n0'),
          desc: L('待っている依頼がなければ 0 台にします。1 件でも届いたら起動し、待ちの件数に応じて台数を増やします。', 'With no request waiting there are zero instances. One starts when any request arrives, and more follow the number waiting.'),
          glyph: 'compute',
          attrs: { autoScaling: true, backlogScaling: true, cost: 1, ops: 1 },
          units: { i: 'active' },
        },
        {
          id: 'hours',
          name: L('平日の日中は最小 1 台、夜と週末は 0 台', 'At least one on weekdays, zero at night and on weekends'),
          short: L('平日の\n日中だけ', 'Weekday\nhours'),
          desc: L('スケジュールで切り替えます。平日の日中は最小 1 台で負荷に応じて増やし、夜と週末は 0 台に固定します。', 'A schedule switches the range. On weekdays one or more instances follow the load; at night and on weekends the number is fixed at zero.'),
          glyph: 'compute',
          attrs: { autoScaling: true, cost: 2, ops: 1 },
          units: { i: 'active' },
        },
      ],
    },
    {
      id: 'result',
      label: L('結果の受け取り', 'Getting the result'),
      ask: L('担当者は、結果ができたことをどう知りますか？', 'How do the staff learn that a result is ready?'),
      options: [
        {
          id: 'sns',
          name: L('成功と失敗を Amazon SNS で通知する', 'Notify success and failure with Amazon SNS'),
          short: L('SNS で\n通知', 'SNS\nnotice'),
          desc: L('推論が終わるか失敗したときに SNS トピックへ通知を送り、担当者はメールから結果を開きます。', 'When inference finishes or fails, a notice goes to an SNS topic, and the staff open the result from an email.'),
          glyph: 'topic',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'hold',
          name: L('画面との接続を保ち、結果ができたら返す', 'Keep the connection to the screen open until the result is ready'),
          short: L('接続した\nまま待つ', 'Hold the\nconnection'),
          desc: L('受付アプリが担当者の画面との接続を保ち、推論が終わった時点で結果を表示します。', 'The request app keeps its connection to the user\'s screen and shows the result when inference ends.'),
          glyph: 'link',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'poll',
          name: L('画面から 1 秒ごとに問い合わせる', 'Ask once a second from the screen'),
          short: L('1 秒ごとに\n問い合わせ', 'Poll every\nsecond'),
          desc: L('担当者の画面が、結果のファイルができたかどうかを 1 秒ごとに確認します。', 'The user\'s screen checks once a second whether the result file exists.'),
          glyph: 'search',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'jobs', kind: 'request', label: L('推論の依頼', 'Inference requests'), path: ['staff', 'app', 'mode', 'scale'] },
    { id: 'results', kind: 'request', label: L('結果のお知らせ', 'Result delivery'), path: ['mode', 'scale', 'store', 'result', 'staff'], base: 0, count: false },
  ],
  baseline: {
    rules: [IH_MODE_DEAD, IH_SCALE_UNUSED, IH_RESULT_UNUSED],
  },
  requirements: [
    {
      id: 'heavy',
      pillar: 'performance',
      text: L('数百 MB で 10 分かかる依頼が集中しても、1 時間以内に処理する', 'Process requests of hundreds of megabytes and ten minutes within an hour, even in a rush'),
      check: { event: 'rush', flow: 'jobs', step: 'overall', min: 0.99, maxLatency: 1 },
      pass: L('集中した依頼を、どれも 1 時間以内に処理しました。', 'Every request in the rush was processed within an hour.'),
      fail: L('大きくて時間のかかる依頼を、1 時間以内に処理できませんでした。', 'The large, slow requests were not processed within an hour.'),
    },
    {
      id: 'away',
      pillar: 'operations',
      text: L('担当者が画面を閉じても、完了と失敗を知らせる', 'Report success and failure even after the staff close the screen'),
      check: { event: 'rush', flow: 'results', step: 'settled', min: 0.99 },
      pass: L('画面を閉じた担当者にも、知らせが届きました。', 'The notice reached staff who had closed the screen.'),
      fail: L('画面を閉じた担当者には、結果ができたことが伝わりませんでした。', 'Staff who had closed the screen never learned of the result.'),
    },
    {
      id: 'night',
      pillar: 'reliability',
      text: L('依頼のない日が続いたあとの、夜の 1 件も 1 時間以内に処理する', 'Process a single night-time request within an hour, even after quiet days'),
      check: { event: 'quiet', flow: 'jobs', step: 'overall', min: 0.99, maxLatency: 1 },
      pass: L('夜に届いた 1 件も、1 時間以内に処理しました。', 'The single night-time request was processed within an hour.'),
      fail: L('夜に届いた 1 件を、1 時間以内に処理できませんでした。', 'The single night-time request was not processed within an hour.'),
    },
    {
      id: 'idle',
      pillar: 'cost',
      text: L('依頼がない間は、推論用のインスタンスを動かさない', 'Run no inference instances while there are no requests'),
      check: { event: 'quiet', when: { any: [IH_NO_FLEET, { slot: 'scale', option: 'backlog' }] }, blame: 'scale' },
      provenBy: 'quiet',
      pass: L('依頼がない間、推論用のインスタンスは動いていませんでした。', 'No inference instance ran while there were no requests.'),
      fail: L('依頼がないのに、推論用のインスタンスが動いている時間がありました。', 'Inference instances were running at times when there were no requests.'),
    },
  ],
  events: [
    {
      id: 'rush',
      icon: 'surge',
      title: L('月末の昼に依頼が集中', 'A rush at midday at the end of the month'),
      desc: L('平日の昼に、ふだんの 6 倍の依頼が届きました。担当者は送信したあと、画面を閉じて現場へ戻ります。', 'At midday on a weekday, six times the usual requests arrive. The staff submit them, close the screen and go back to the site.'),
      load: { jobs: 6 },
      settled: { load: { results: 2 } },
      rules: [
        {
          slot: 'mode',
          when: { option: 'realtime' },
          verdict: 'bad',
          pass: { jobs: 0, results: 0 },
          badge: L('時間切れ', 'Timed out'),
          why: L(
            'リアルタイム推論は、低いレイテンシーで答えるための方式です。通常の応答では処理時間が 60 秒まで、ペイロードは 25 MB までなので、数百 MB で 10 分かかる依頼は受けられません。台数を増やしても、この上限は変わりません。',
            'Real-time inference is for answers with low latency. A regular response allows 60 seconds of processing and a payload of up to 25 MB, so a request of hundreds of megabytes that takes ten minutes does not fit. Adding instances does not change these limits.',
          ),
        },
        {
          slot: 'mode',
          when: { option: 'serverless' },
          verdict: 'bad',
          pass: { jobs: 0, results: 0 },
          badge: L('時間切れ', 'Timed out'),
          why: L(
            'サーバーレス推論は、依頼がない間に料金がかからない点は要件に合っています。しかし、処理時間は 60 秒まで、ペイロードは 4 MB までで、GPU も使えません。短くて軽い推論が、ときどき届く場合に向きます。',
            'Serverless inference does fit the wish to pay nothing while idle. But it allows 60 seconds of processing and a payload of up to 4 MB, and it does not support GPUs. It suits short, light inference that arrives now and then.',
          ),
        },
        {
          slot: 'mode',
          when: { option: 'batch' },
          verdict: 'bad',
          latency: { jobs: 3 },
          badge: L('深夜まで待機', 'Waits for night'),
          why: L(
            'バッチ変換は大きなデータも長い処理も扱えますが、先にそろったデータをまとめて処理するための方式です。昼に届いた依頼は、深夜のジョブまで待つことになりました。',
            'Batch transform can handle large data and long processing, but it is meant for data that is available up front. Requests that arrived at midday had to wait for the nightly job.',
          ),
        },
        {
          slot: 'mode',
          verdict: 'good',
          impact: { pass: { jobs: 0.4 }, stop: 'queue', badge: L('依頼を保持中', 'Holding requests') },
          why: L(
            '非同期推論は、届いた依頼をキューに入れて順に処理します。入力は S3 に置いて場所だけを渡すので 1 GB まで、処理時間は 1 時間まで対応できます。大きくて時間のかかる推論を、届いたものから処理したい場合に向きます。',
            'Asynchronous inference queues the requests that arrive and works through them. The input sits in S3 and only its location is passed, so it takes up to 1 GB, with up to one hour of processing. It suits large, slow inference that should be processed as it arrives.',
          ),
        },
        IH_SCALE_UNUSED,
        { slot: 'scale', when: IH_REALTIME },
        {
          slot: 'scale',
          verdict: 'good',
          impact: { units: { i: 'overload' }, badge: L('台数を追加中', 'Adding instances') },
          settled: { units: { i: 'scaled' } },
          why: IH_WHY_SCALE_OUT,
        },
        IH_RESULT_UNUSED,
        {
          slot: 'result',
          when: { option: 'hold' },
          verdict: 'bad',
          pass: { results: 0 },
          badge: L('切断', 'Dropped'),
          why: L(
            '担当者が画面を閉じた時点で接続が切れ、結果を返す相手がいなくなりました。結果は S3 に保存されていますが、できたことを誰も知りません。長い処理では、依頼の受け付けと結果の受け取りを切り離します。',
            'The connection dropped when the user closed the screen, so there was nobody to return the result to. The result is stored in S3, but no one knows it is there. For long work, separate accepting the request from receiving the result.',
          ),
        },
        {
          slot: 'result',
          when: { option: 'poll' },
          verdict: 'bad',
          pass: { results: 0 },
          badge: L('確認が停止', 'Checks stopped'),
          why: L(
            '問い合わせるのは担当者の画面なので、閉じると確認も止まりました。担当者があとで自分から見に来る使い方なら足りますが、終わったことをこちらから知らせるには、処理する側から通知を送ります。',
            'The user\'s screen did the asking, so the checks stopped when it was closed. Polling is enough when users come back to look for themselves, but to tell them that the work is done, the processing side has to send a notice.',
          ),
        },
        {
          slot: 'result',
          when: IH_BATCH,
          verdict: 'warn',
          why: L(
            'バッチ変換ジョブの状態の変化は Amazon EventBridge に送られるので、SNS につなげば完了と失敗を知らせられます。ただし、届くのは深夜のジョブのあとです。',
            'Batch transform jobs send their status changes to Amazon EventBridge, which can pass them to SNS to report success and failure. The notice only comes after the nightly job, though.',
          ),
        },
        {
          slot: 'result',
          verdict: 'good',
          settled: { badge: L('完了を通知', 'Notice sent') },
          why: L(
            '非同期推論には、成功と失敗をそれぞれ SNS トピックへ通知する設定があります。結果は S3 に残るので、担当者は画面を閉じても、知らせを受けてから開けます。',
            'Asynchronous inference can be set to notify one SNS topic on success and another on failure. The result stays in S3, so the staff can close the screen and open it once they are told.',
          ),
        },
      ],
    },
    {
      id: 'quiet',
      icon: 'idle',
      title: L('静かな 1 週間のあと、金曜の夜に 1 件', 'One request on Friday night after a quiet week'),
      desc: L('1 週間、依頼がありませんでした。金曜の夜 9 時に、急ぎの依頼が 1 件だけ届きます。', 'There were no requests for a week. At nine on Friday night, a single urgent one arrives.'),
      load: { jobs: 0.3 },
      rules: [
        {
          slot: 'mode',
          when: { option: ['realtime', 'serverless'] },
          verdict: 'bad',
          pass: { jobs: 0, results: 0 },
          badge: L('時間切れ', 'Timed out'),
          why: L(
            '1 件だけでも、10 分かかる推論は 60 秒の上限を超えます。失敗の原因は混雑ではなく、方式の選び方です。',
            'Even a single ten-minute inference exceeds the 60-second limit. The cause is the choice of option, not the load.',
          ),
        },
        {
          slot: 'mode',
          when: { option: 'batch' },
          verdict: 'bad',
          latency: { jobs: 3 },
          badge: L('深夜まで待機', 'Waits for night'),
          why: L(
            'インスタンスはジョブの開始時に起動するので、依頼がない間は動いていません。しかし、夜 9 時の依頼も深夜 2 時のジョブまで待つため、1 時間を超えました。',
            'Instances start when a job starts, so none ran during the quiet week. But the request at nine still waited for the job at two in the morning, well over an hour.',
          ),
        },
        {
          slot: 'mode',
          when: { slot: 'scale', option: 'backlog' },
          verdict: 'good',
          impact: { pass: { jobs: 0.2 }, stop: 'queue', badge: L('依頼を保持中', 'Holding requests') },
          why: L(
            'インスタンスが 0 台でも、依頼はキューで待ちます。起動が終わるまでの間に失われることはありませんでした。',
            'Requests wait in the queue even with zero instances, so nothing was lost while one started.',
          ),
        },
        {
          slot: 'mode',
          verdict: 'good',
          why: L(
            '依頼はキューに入りました。あとは、処理するインスタンスが動いているかどうかで決まります。',
            'The request went into the queue. What happens next depends on whether an instance is running to process it.',
          ),
        },
        {
          slot: 'scale',
          when: IH_NO_FLEET,
          verdict: 'warn',
          units: { i: 'bypass' },
          why: L(
            '台数の設定は使われません。サーバーレス推論は需要に応じて、バッチ変換はジョブごとに、SageMaker AI がコンピューティングを起動します。',
            'The instance setting is not used. SageMaker AI starts compute by itself: on demand for serverless inference, and per job for batch transform.',
          ),
        },
        {
          slot: 'scale',
          when: { all: [IH_REALTIME, { option: 'backlog' }] },
          verdict: 'warn',
          why: L(
            'リアルタイム推論には、依頼をためるキューがありません。推論コンポーネントを使えば 0 台にできますが、次のインスタンスが起動するまでの呼び出しはエラーになります。',
            'Real-time inference has no queue to hold requests. With inference components it can go down to zero instances, but calls fail until the next one has started.',
          ),
        },
        {
          slot: 'scale',
          when: { option: 'always' },
          verdict: 'bad',
          badge: L('1 週間 空き', 'Idle all week'),
          why: L(
            '最小 1 台なので、依頼のない 1 週間も GPU のインスタンスが動き続けました。起動を待たずに済む利点はありますが、1 時間待てる依頼のために払い続ける理由はありません。',
            'With a minimum of one, a GPU instance kept running through the week without requests. It avoids waiting for a start, but requests that can wait an hour do not justify paying for it all the time.',
          ),
        },
        {
          slot: 'scale',
          when: { all: [IH_ASYNC, { option: 'hours' }] },
          verdict: 'bad',
          pass: { jobs: 0 },
          units: { i: 'idle' },
          badge: L('週明けまで 0 台', 'Zero until Mon'),
          why: L(
            '依頼がいつ来るか分からないので、時刻では合わせられません。週末は 0 台のままです。キューで待てるのは最長 6 時間なので、週明けを待たずに依頼は期限切れになりました。平日の日中は、逆に依頼がなくても 1 台が動いていました。',
            'Nobody knows when a request will come, so a clock cannot match it. The fleet stays at zero over the weekend, and a request can wait in the queue for six hours at most, so it expired long before Monday. On weekdays the reverse happened: one instance ran with nothing to do.',
          ),
        },
        {
          slot: 'scale',
          when: { option: 'hours' },
          verdict: 'bad',
          units: { i: 'idle' },
          why: L(
            '依頼がいつ来るか分からないので、時刻では合わせられません。平日の日中は依頼がなくても 1 台が動き、依頼が来た金曜の夜は 0 台でした。',
            'Nobody knows when a request will come, so a clock cannot match it. On weekdays one instance ran with nothing to do, and on Friday night, when a request came, there were none.',
          ),
        },
        {
          slot: 'scale',
          verdict: 'good',
          impact: { latency: { jobs: 1 }, badge: L('0 台から起動中', 'Starting from 0') },
          settled: { units: { i: 'scaled' } },
          why: L(
            '依頼のない間は 0 台になり、1 件届くと起動しました。0 台のときに待ちがあることを示す HasBacklogWithoutCapacity のアラームで起動させています。この設定がないと、待ちが目標値を超えるまで 0 台のままです。',
            'The fleet was at zero while there were no requests and started when one arrived. An alarm on HasBacklogWithoutCapacity, which shows that something waits while there are no instances, triggers the start. Without it, the fleet stays at zero until the backlog exceeds the target value.',
          ),
        },
        IH_RESULT_UNUSED,
      ],
    },
  ],
  solution: { mode: 'async', scale: 'backlog', result: 'sns' },
  traps: [
    { pick: { mode: 'realtime' }, fails: 'heavy' },
    { pick: { mode: 'serverless' }, fails: 'heavy' },
    { pick: { mode: 'batch' }, fails: 'night' },
    { pick: { scale: 'always' }, fails: 'idle' },
    { pick: { scale: 'hours' }, fails: 'night' },
    { pick: { result: 'hold' }, fails: 'away' },
    { pick: { result: 'poll' }, fails: 'away' },
  ],
  learnMore: [
    {
      title: L('非同期推論', 'Asynchronous inference'),
      url: L('https://docs.aws.amazon.com/ja_jp/sagemaker/latest/dg/async-inference.html', 'https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference.html'),
    },
    {
      title: L('非同期エンドポイントをオートスケールする', 'Autoscale an asynchronous endpoint'),
      url: L('https://docs.aws.amazon.com/ja_jp/sagemaker/latest/dg/async-inference-autoscale.html', 'https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference-autoscale.html'),
    },
    {
      title: L('予測結果をチェックする', 'Check prediction results'),
      url: L('https://docs.aws.amazon.com/ja_jp/sagemaker/latest/dg/async-inference-check-predictions.html', 'https://docs.aws.amazon.com/sagemaker/latest/dg/async-inference-check-predictions.html'),
    },
  ],
};
