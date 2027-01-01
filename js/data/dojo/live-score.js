/** Live scores pushed to everyone watching. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const LS_POLL = { slot: 'deliver', option: 'poll' };
/** A polling app asks for the current state every time, so nothing special happens after a dropped connection. */
const LS_REJOIN_UNUSED = { slot: 'rejoin', when: LS_POLL, units: { j: 'bypass' } };

export const scenario = {
  id: 'live-score',
  genre: 'web',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'sap-c03'],
  title: L('試合速報を一斉に届ける', 'Live scores for every fan at once'),
  brief: L(
    'スポーツの速報アプリを作ります。データの提供元が得点やプレーの記録を送り、アプリを開いている全員の画面に数秒以内に表示します。1 試合の記録は数千件あり、注目の試合では見る人が一気に増えます。電車の中で切断される人も、うその得点を送ろうとする人もいる前提で構成を選んでください。',
    'You are building a live sports app. A data provider sends scores and play records, and they must appear within seconds on the screen of everyone who has the app open. One game has thousands of records, and a big game draws a sudden crowd. Some people lose their connection on a train, and some try to send false scores. Choose a design for all of that.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Front-End Web & Mobile Blog（英語）', 'AWS Front-End Web & Mobile Blog'),
    title: L('Real-time live sports updates with AWS AppSync', 'Real-time live sports updates with AWS AppSync'),
    url: L('https://aws.amazon.com/blogs/mobile/appsync-real-time-live-sports/', 'https://aws.amazon.com/blogs/mobile/appsync-real-time-live-sports/'),
    note: L(
      '速報データの受け取りから配信までの流れと、配信 API へ書き込める相手を絞る考え方を参考にしました。切断から戻ったときの扱いは AWS AppSync のドキュメントに基づいて加えました。出来事と数値は当サイトの創作です。',
      'We took the flow from receiving the feed to delivering it, and the idea of limiting who may write to the delivery API. What happens after a dropped connection is our addition, based on the AWS AppSync documentation. The events and numbers are ours.',
    ),
  },
  layers: 5,
  zones: [],
  nodes: [
    { id: 'provider', layer: 0, lane: 1, glyph: 'onprem', label: L('速報データの提供元', 'Score data provider'), short: L('提供元', 'Provider') },
    { id: 'faker', layer: 1, lane: 0, glyph: 'attacker', label: L('うその得点を送る人', 'Sender of false scores'), short: L('うその得点\nを送る人', 'False\nscores') },
    { id: 'intake-node', layer: 1, lane: 1, slot: 'intake', unit: 'i' },
    { id: 'deliver-node', layer: 2, lane: 1, slot: 'deliver', unit: 'd' },
    { id: 'state', layer: 2, lane: 2, glyph: 'database', label: L('得点と記録を保存する DynamoDB', 'DynamoDB table of scores and records'), short: L('得点と記録\nDynamoDB', 'Scores in\nDynamoDB') },
    { id: 'rejoin-node', layer: 3, lane: 2, slot: 'rejoin', unit: 'j' },
    { id: 'fans', layer: 4, lane: 1, glyph: 'users', label: L('アプリを開いている人', 'People with the app open'), short: L('見ている人', 'Fans') },
    { id: 'back-fans', layer: 4, lane: 2, glyph: 'users', label: L('切断から戻った人', 'People coming back online'), short: L('切断から\n戻った人', 'Back\nonline') },
  ],
  links: [
    { from: 'deliver-node', to: 'state', style: 'aux' },
  ],
  slots: [
    {
      id: 'intake',
      label: L('速報の受け口', 'Where scores come in'),
      ask: L('提供元からの記録を、どう受け取って配信へ渡しますか？', 'How are the provider\'s records received and passed on?'),
      options: [
        {
          id: 'stream',
          name: L('Kinesis Data Streams に書いてもらい、Lambda が配信 API を呼ぶ', 'The provider writes to Kinesis Data Streams; Lambda calls the delivery API'),
          short: L('Kinesis\n＋ Lambda', 'Kinesis\n+ Lambda'),
          desc: L('ストリームに届いた記録を Lambda 関数がアプリ用の形に変え、関数の IAM ロールで配信 API を呼びます。', 'A Lambda function reshapes records from the stream for the app and calls the delivery API with its own IAM role.'),
          glyph: 'stream',
          attrs: { serverless: true, cost: 1, ops: 0 },
          units: { i: 'active' },
        },
        {
          id: 'direct',
          name: L('提供元が配信 API を直接呼ぶ', 'The provider calls the delivery API directly'),
          short: L('配信 API を\n直接呼ぶ', 'Direct\nAPI call'),
          desc: L('提供元のシステムは、アプリに組み込んだものと同じ API キーで配信 API に記録を書き込みます。', 'The provider\'s system writes records to the delivery API with the same API key that is built into the app.'),
          glyph: 'gateway',
          attrs: { cost: 0, ops: 0 },
          units: { i: 'bypass' },
        },
        {
          id: 'db-check',
          name: L('受付用の DB に書いてもらい、1 分ごとに Lambda が確認する', 'The provider writes to an intake database; Lambda checks it every minute'),
          short: L('DB を 1 分\nごとに確認', 'DB checked\neach min'),
          desc: L('1 分ごとに起動する Lambda 関数が新しい記録を探し、関数の IAM ロールで配信 API を呼びます。', 'A Lambda function that starts every minute looks for new records and calls the delivery API with its own IAM role.'),
          glyph: 'database',
          attrs: { cost: 2, ops: 1 },
          units: { i: 'active' },
        },
      ],
    },
    {
      id: 'deliver',
      label: L('アプリへの届け方', 'Delivery to the app'),
      ask: L('新しい得点を、アプリの画面へどう届けますか？', 'How does a new score reach the app?'),
      options: [
        {
          id: 'poll',
          name: L('アプリが API を 1 秒ごとに呼ぶ', 'The app calls an API every second'),
          short: L('1 秒ごとに\n問い合わせ', 'Ask every\nsecond'),
          desc: L('アプリが API Gateway の API を 1 秒ごとに呼び、DynamoDB にある今の得点を受け取ります。', 'The app calls an API Gateway API every second and gets the current score from DynamoDB.'),
          glyph: 'gateway',
          attrs: { serverless: true, cost: 4, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'own-ws',
          name: L('EC2 に WebSocket サーバーを作る', 'Build WebSocket servers on EC2'),
          short: L('EC2 × 2\nWebSocket', 'EC2 × 2\nWebSocket'),
          desc: L('2 台の EC2 インスタンス（台数は固定）でサーバーを動かし、接続している利用者へ新しい得点を送ります。', 'Servers on two EC2 instances (a fixed number) send each new score to the people connected to them.'),
          glyph: 'compute',
          attrs: { cost: 3, ops: 3 },
          units: { d: 'active' },
        },
        {
          id: 'appsync',
          name: L('AWS AppSync のサブスクリプションで送る', 'Use AWS AppSync subscriptions'),
          short: L('AWS\nAppSync', 'AWS\nAppSync'),
          desc: L('得点を更新する操作（ミューテーション）が行われると、購読している利用者へ WebSocket で送ります。', 'When an operation that updates a score (a mutation) runs, the people subscribed to it get the change over WebSocket.'),
          glyph: 'topic',
          attrs: { serverless: true, managed: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
      ],
    },
    {
      id: 'rejoin',
      label: L('切断から戻ったとき', 'After a dropped connection'),
      ask: L('切断から戻ったアプリは、何をしますか？', 'What does the app do when it comes back online?'),
      options: [
        {
          id: 'wait',
          name: L('つなぎ直し、次の更新が届くのを待つ', 'Reconnect and wait for the next update'),
          short: L('次の更新を\n待つ', 'Wait for\nthe next'),
          desc: L('接続と購読をやり直します。画面には切断前の得点を出しておきます。', 'The app connects and subscribes again. The screen keeps the score from before the drop.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { j: 'active' },
        },
        {
          id: 'fetch-state',
          name: L('つなぎ直し、保存してある今の得点を読む', 'Reconnect and read the stored current score'),
          short: L('今の得点を\n読む', 'Read the\nscore now'),
          desc: L('接続と購読をやり直し、DynamoDB にある試合の今の状態を 1 回問い合わせます。', 'The app connects and subscribes again, and asks once for the game\'s current state in DynamoDB.'),
          glyph: 'search',
          attrs: { cost: 0, ops: 0 },
          units: { j: 'active' },
        },
        {
          id: 'replay',
          name: L('つなぎ直し、試合開始からの記録をすべて読む', 'Reconnect and read every record since the start of the game'),
          short: L('全部の記録\nを読む', 'Read all\nrecords'),
          desc: L('接続と購読をやり直し、保存してある記録を試合開始から順に読み、得点を計算し直します。', 'The app connects and subscribes again, reads the stored records in order from the start and works out the score.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 0 },
          units: { j: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'score', kind: 'request', label: L('得点の配信', 'Score updates'), path: ['provider', 'intake', 'deliver', 'fans'] },
    { id: 'back', kind: 'request', label: L('戻った人への今の得点', 'Current score for people coming back'), path: ['state', 'rejoin', 'back-fans'], base: 0 },
    { id: 'fake', kind: 'hostile', label: L('うその得点', 'False scores'), path: ['faker', 'deliver', 'fans'], base: 0 },
  ],
  baseline: {
    rules: [LS_REJOIN_UNUSED],
  },
  requirements: [
    {
      id: 'fast',
      pillar: 'performance',
      text: L('見る人が 10 倍になっても、新しい得点を数秒以内に全員へ届ける', 'With ten times the audience, a new score still reaches everyone within seconds'),
      check: { event: 'goal', flow: 'score', min: 0.95, maxLatency: 1 },
      pass: L('10 倍の人の画面に、得点がすぐに表示されました。', 'The score appeared at once on ten times as many screens.'),
      fail: L('得点が届かない人がいたか、届くまでに時間がかかりました。', 'Some people did not get the score, or it took too long.'),
    },
    {
      id: 'rejoin',
      pillar: 'reliability',
      text: L('切断から戻った人に、今の得点をすぐに表示する', 'People who come back online see the current score right away'),
      check: { event: 'tunnel', flow: 'back', min: 0.95, maxLatency: 1, step: 'overall' },
      pass: L('切断中に動いた得点も、戻ってすぐに表示されました。', 'The score that changed while they were away appeared as soon as they were back.'),
      fail: L('切断から戻った人の画面で、今の得点がすぐには表示されませんでした。', 'People who came back did not see the current score right away.'),
    },
    {
      id: 'trust',
      pillar: 'security',
      text: L('提供元から受け取った記録だけを配信する', 'Deliver only records received from the provider'),
      check: { event: 'fake', flow: 'fake', min: 1, step: 'overall' },
      pass: L('うその得点は配信されませんでした。', 'No false score was delivered.'),
      fail: L('うその得点が、見ている人の画面に表示されました。', 'A false score appeared on people\'s screens.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（得点が動かない時間の費用を抑える）', 'Keep the cost index at 3 or below (little cost while the score does not move)'),
      check: { metric: 'cost', max: 3 },
      pass: L('更新があったときに働く構成で、コスト指数を目安の範囲に収めました。', 'The design works when something changes, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。得点が動かない時間にも費用がかかる部分を見直します。', 'The cost index is over the target. Look at the parts that cost money even when the score does not move.'),
    },
  ],
  events: [
    {
      id: 'goal',
      icon: 'surge',
      title: L('決勝の同点ゴール：見る人が 10 倍に', 'Equalizer in the final: ten times the audience'),
      desc: L('決勝戦の終盤に同点ゴールが決まり、アプリを開く人が通常の 10 倍になりました。', 'A late goal ties the final, and ten times the usual number of people have the app open.'),
      load: { score: 10 },
      rules: [
        {
          slot: 'deliver',
          when: LS_POLL,
          verdict: 'bad',
          pass: { score: 0.5 },
          stop: 'throttle',
          units: { d: 'overload' },
          why: L(
            'ポーリングでは、得点が動いていなくても「人数 × 1 秒に 1 回」のリクエストが届きます。API Gateway にはアカウントとリージョンごとに 1 秒あたりのリクエスト数の上限があり、超えた分は 429 エラーになりました。',
            'With polling, requests arrive at the rate of one per person per second even when nothing has changed. API Gateway limits requests per second for each account and Region, and everything above the limit got a 429 error.',
          ),
        },
        {
          slot: 'deliver',
          when: { option: 'own-ws' },
          verdict: 'bad',
          pass: { score: 0.4 },
          stop: 'throttle',
          units: { d: 'overload' },
          why: L(
            'WebSocket はつないだままにするので、見る人が増えると 2 台のサーバーが持つ接続も増え続け、受けきれなくなりました。台数を増やすには、どのサーバーにつながった人にも同じ得点を届けるための、サーバー間の連携も自分で作ります。',
            'WebSocket connections stay open, so the connections held by the two servers kept growing until they could take no more. To add servers, you also have to build a way to pass each score between them, so that it reaches people on every server.',
          ),
        },
        {
          slot: 'deliver',
          verdict: 'good',
          why: L(
            'AppSync が WebSocket の接続と規模の拡大を受け持つので、見る人が増えても自分でサーバーを増やす必要はありません。送るのは得点が更新されたときだけです。大きな試合の前には、AppSync のクォータも確認しておきます。',
            'AppSync manages the WebSocket connections and the scaling, so a larger audience does not mean adding servers yourself. Data is sent only when the score changes. Check the AppSync quotas before a big game.',
          ),
        },
        {
          slot: 'intake',
          when: { option: 'db-check' },
          verdict: 'bad',
          latency: { score: 3 },
          why: L(
            '記録は受付用の DB にすぐ届きますが、次の確認まで配信されません。1 分ごとの確認では、得点が画面に出るまで最大で 1 分ほど遅れます。',
            'A record reaches the intake database at once but is not delivered until the next check. Checking every minute delays a score by up to about a minute.',
          ),
        },
        {
          slot: 'intake',
          when: { option: 'direct' },
          verdict: 'warn',
          why: L(
            '提供元の呼び出しがそのまま配信されるので、速さに問題はありません。ただし間に記録をためる場所がないため、失敗した呼び出しは、提供元が送り直さなければ失われます。',
            'The provider\'s call is delivered as it is, so speed is fine. But nothing in between holds the records: a call that fails is lost unless the provider sends it again.',
          ),
        },
        {
          slot: 'intake',
          verdict: 'good',
          why: L(
            '記録はまずストリームに保存され、Lambda がシャードごとに順番どおり読み取って、すぐに配信 API を呼びました。配信が遅れても記録はストリームに残るので、続きから処理できます。',
            'Records are stored in the stream first, and Lambda read them in order within each shard and called the delivery API right away. If delivery falls behind, the records stay in the stream and processing continues from there.',
          ),
        },
        LS_REJOIN_UNUSED,
      ],
    },
    {
      id: 'tunnel',
      icon: 'crash',
      title: L('電車がトンネルに入り、切断される', 'A train enters a tunnel and connections drop'),
      desc: L('電車で見ていた人たちの接続が切れ、数分後に一斉に戻りました。その間に得点が 2 回動いています。', 'People watching on a train lose their connection and all come back a few minutes later. The score changed twice in between.'),
      load: { back: 1 },
      rules: [
        {
          ...LS_REJOIN_UNUSED,
          verdict: 'good',
          why: L(
            'ポーリングでは、次の問い合わせで必ず今の得点が返ります。戻ったときの特別な処理は要りません。',
            'With polling, the next request always returns the current score. Nothing special is needed after coming back.',
          ),
        },
        {
          slot: 'rejoin',
          when: { option: 'wait' },
          verdict: 'bad',
          pass: { back: 0 },
          stop: 'stale',
          why: L(
            'サーバーから送られるのは、つながっている間に起きた更新だけです。切断中の 2 回の得点は届かず、次の得点が入るまで、画面には古い得点が出たままでした。',
            'The server sends only updates that happen while the app is connected. The two scores during the drop never arrived, and the old score stayed on the screen until the next one.',
          ),
        },
        {
          slot: 'rejoin',
          when: { option: 'replay' },
          verdict: 'bad',
          latency: { back: 3 },
          why: L(
            '最後には正しい得点になりますが、知りたいのは今の得点だけなのに、数千件の記録を読み終えるまで表示できません。試合が進むほど遅くなり、戻る人が多いほど読み取りも増えます。',
            'The score is right in the end, but the app has to read thousands of records when all it needs is the current score. It gets slower as the game goes on, and the reads add up when many people come back at once.',
          ),
        },
        {
          slot: 'rejoin',
          verdict: 'good',
          why: L(
            '今の状態を 1 回読むだけで、切断中に動いた得点もすぐに表示できました。先に購読を再開し、その間に届いた更新をためておき、読み取った状態のあとに反映すると、更新の取りこぼしを防げます。',
            'One read of the current state was enough to show the score that changed during the drop. To avoid missing an update, resume the subscription first, hold what arrives, and apply it after the state has been read.',
          ),
        },
      ],
    },
    {
      id: 'fake',
      icon: 'attack',
      title: L('アプリから取り出したキーで、うその得点が送られる', 'False scores sent with a key taken from the app'),
      desc: L('アプリを解析した人が、組み込まれていた API キーを見つけ、配信 API にうその得点を書き込もうとしています。', 'Someone took the app apart, found the API key built into it and is trying to write false scores to the delivery API.'),
      load: { fake: 0.5 },
      rules: [
        {
          slot: 'intake',
          at: 'deliver',
          when: { option: 'direct' },
          verdict: 'bad',
          units: { d: 'exposed' },
          why: L(
            'アプリに組み込んだ API キーは、アプリを持つ人ならだれでも取り出せます。同じキーで書き込みも許していたので、提供元とうその送り手を見分けられませんでした。API キーは公開してもよい読み取りだけに使い、書き込みは IAM などで分けます。',
            'Anyone who has the app can take out an API key built into it. The same key also allowed writes, so the provider and the false sender looked alike. Use an API key only for reads that may be public, and protect writes separately, for example with IAM.',
          ),
        },
        {
          slot: 'intake',
          at: 'deliver',
          verdict: 'good',
          pass: { fake: 0 },
          stop: 'block',
          badge: L('書き込みを拒否', 'Write denied'),
          why: L(
            '配信 API に書き込めるのは、Lambda 関数の IAM ロールだけです。アプリの API キーでは得点を読めても書き込めないので、うその得点は拒否されました。',
            'Only the IAM role of the Lambda function can write to the delivery API. The app\'s API key can read scores but not write them, so the false scores were refused.',
          ),
        },
        LS_REJOIN_UNUSED,
      ],
    },
  ],
  solution: { intake: 'stream', deliver: 'appsync', rejoin: 'fetch-state' },
  traps: [
    { pick: { deliver: 'poll' }, fails: 'fast' },
    { pick: { deliver: 'own-ws' }, fails: 'fast' },
    { pick: { intake: 'direct' }, fails: 'trust' },
    { pick: { intake: 'db-check' }, fails: 'fast' },
    { pick: { rejoin: 'wait' }, fails: 'rejoin' },
    { pick: { rejoin: 'replay' }, fails: 'rejoin' },
  ],
  learnMore: [
    {
      title: L('AWS AppSync でのリアルタイムデータアプリケーションのサブスクリプションの使用', 'Using subscriptions for real-time data applications in AWS AppSync'),
      url: L('https://docs.aws.amazon.com/ja_jp/appsync/latest/devguide/aws-appsync-real-time-data.html', 'https://docs.aws.amazon.com/appsync/latest/devguide/aws-appsync-real-time-data.html'),
    },
    {
      title: L('AWS AppSync のバージョニングされたデータソースでの Delta Sync オペレーションの使用', 'Using Delta Sync operations on versioned data sources in AWS AppSync'),
      url: L('https://docs.aws.amazon.com/ja_jp/appsync/latest/devguide/tutorial-delta-sync.html', 'https://docs.aws.amazon.com/appsync/latest/devguide/tutorial-delta-sync.html'),
    },
    {
      title: L('GraphQL API を保護するための認可と認証の設定', 'Configuring authorization and authentication to secure your GraphQL APIs'),
      url: L('https://docs.aws.amazon.com/ja_jp/appsync/latest/devguide/security-authz.html', 'https://docs.aws.amazon.com/appsync/latest/devguide/security-authz.html'),
    },
    {
      title: L('Lambda を使用して Amazon Kinesis Data Streams からのレコードを処理する', 'Using Lambda to process records from Amazon Kinesis Data Streams'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/with-kinesis.html', 'https://docs.aws.amazon.com/lambda/latest/dg/with-kinesis.html'),
    },
  ],
};
