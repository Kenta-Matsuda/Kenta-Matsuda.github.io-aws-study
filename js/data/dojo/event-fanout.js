/** One event, several independent consumers. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const EF_BUS = { slot: 'delivery', option: 'bus' };
const EF_QUEUE = { slot: 'buffer', option: 'queue-dlq' };
/** Options that stop an incompatible event before it is published. */
const EF_CHECKED = { slot: 'contract', option: ['publish-check', 'central-check'] };

/** Per-consumer queues hang off the event bus: without a bus nothing sits in between. */
const EF_BUFFER_UNUSED = { slot: 'buffer', when: { not: EF_BUS }, units: { n: 'bypass', b: 'bypass', a: 'bypass' } };
/** The analytics service joins in the second event; until then its queue is not in use. */
const EF_NOT_JOINED = { slot: 'buffer', when: { option: 'queue-dlq' }, units: { a: 'idle' } };
const EF_SHARED_LOSS = { notice: 0.34, bill: 0.34, report: 0.34 };

const EF_SERVE = { notice: ['n'], bill: ['b'], broken: ['b'], report: ['a'] };

export const scenario = {
  id: 'event-fanout',
  genre: 'app',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'sap-c03'],
  title: L('1 つの出来事を複数のサービスへ届ける', 'One event, many services'),
  brief: L(
    '配達が終わると、配達サービスが「配達完了」のイベントを出し、通知サービスと請求サービスがそれぞれの処理を始めます。1 つのサービスが止まってもほかに影響せず、あとから連携先を増やせる構成を選んでください。',
    'When a delivery is finished, the delivery service publishes a "delivered" event, and the notification and billing services each start their own work. Choose a design in which one failing service does not affect the others and new consumers can join later.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Architecture Blog（英語）', 'AWS Architecture Blog'),
    title: L(
      'Mastering millisecond latency and millions of events: The event-driven architecture behind the Amazon Key Suite',
      'Mastering millisecond latency and millions of events: The event-driven architecture behind the Amazon Key Suite',
    ),
    url: L(
      'https://aws.amazon.com/blogs/architecture/mastering-millisecond-latency-and-millions-of-events-the-event-driven-architecture-behind-the-amazon-key-suite/',
      'https://aws.amazon.com/blogs/architecture/mastering-millisecond-latency-and-millions-of-events-the-event-driven-architecture-behind-the-amazon-key-suite/',
    ),
    note: L(
      'Amazon Key のチームが、密結合の仕組みを EventBridge のイベントバスに移し、共有スキーマを使って発行側で検証した事例を参考にしました。連携先ごとのキューは AWS ドキュメントをもとに加えたもので、配達サービスの設定と出来事は当サイトの創作です。',
      'Based on how the Amazon Key team moved a tightly coupled system to an EventBridge event bus and validated events on the client side against shared schemas. The per-consumer queues come from AWS documentation; the delivery service and the events are our own fiction.',
    ),
  },
  layers: 5,
  zones: [],
  nodes: [
    { id: 'publisher', layer: 0, lane: 1, glyph: 'container', label: L('配達サービス（発行側）', 'Delivery service (publisher)'), short: L('配達\nサービス', 'Delivery\nservice') },
    { id: 'check', layer: 1, lane: 1, slot: 'contract', unit: 'c' },
    { id: 'router', layer: 2, lane: 1, slot: 'delivery', unit: 'd' },
    { id: 'buf-n', layer: 3, lane: 0, slot: 'buffer', unit: 'n' },
    { id: 'buf-b', layer: 3, lane: 1, slot: 'buffer', unit: 'b' },
    { id: 'buf-a', layer: 3, lane: 2, slot: 'buffer', unit: 'a' },
    { id: 'notification', layer: 4, lane: 0, glyph: 'function', label: L('通知サービス', 'Notification service'), short: L('通知', 'Notify') },
    { id: 'billing', layer: 4, lane: 1, glyph: 'function', label: L('請求サービス', 'Billing service'), short: L('請求', 'Billing') },
    { id: 'analytics', layer: 4, lane: 2, glyph: 'report', state: 'idle', label: L('分析サービス（あとから追加）', 'Analytics service (joins later)'), short: L('分析\n（後から）', 'Analytics\n(later)') },
  ],
  links: [],
  gauges: [
    { id: 'backlog', label: L('請求サービスのキューの滞留', 'Backlog in the billing queue') },
  ],
  slots: [
    {
      id: 'contract',
      label: L('イベント形式の確認', 'Event format check'),
      ask: L('イベントの形式が崩れていないことを、どこで確かめますか？', 'Where do you check that events keep the agreed format?'),
      options: [
        {
          id: 'discovery',
          name: L('EventBridge のスキーマ検出', 'EventBridge schema discovery'),
          short: L('スキーマ\n検出', 'Schema\ndiscovery'),
          desc: L('イベントバスを流れるイベントからスキーマを推測し、スキーマレジストリに登録します。', 'Infers schemas from the events on the bus and adds them to the schema registry.'),
          glyph: 'search',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'consumer-check',
          name: L('受信した各サービスで確認', 'A check in each receiving service'),
          short: L('受信側で\n確認', 'Check on\nreceipt'),
          desc: L('連携先の各サービスが、受け取ったイベントの項目を自分のコードで確かめます。', 'Each consumer checks the fields of the events it receives in its own code.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'bypass' },
        },
        {
          id: 'central-check',
          name: L('専用の検証サービスを経由', 'A dedicated validation service'),
          short: L('検証\nサービス', 'Validation\nservice'),
          desc: L('検証だけを行うサービスを 1 つ用意し、発行側はイベントを必ずそこへ通してから配信します。', 'One service does nothing but validation, and the publisher sends every event through it before delivery.'),
          glyph: 'compute',
          attrs: { cost: 2, ops: 3 },
          units: { c: 'active' },
        },
        {
          id: 'publish-check',
          name: L('発行側のライブラリで確認', 'A library in the publisher'),
          short: L('発行側で\n確認', 'Check on\npublish'),
          desc: L('共有のスキーマ定義を読み込んだライブラリが、イベントを発行する前に形式を確かめます。', 'A library that uses the shared schema definitions checks each event before it is published.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'delivery',
      label: L('イベントの届け方', 'Event delivery'),
      ask: L('「配達完了」を、必要とするサービスへどう届けますか？', 'How does the "delivered" event reach the services that need it?'),
      options: [
        {
          id: 'direct',
          name: L('各サービスの API を順番に呼び出す', 'Call each service\'s API in turn'),
          short: L('直接\n呼び出し', 'Direct\ncalls'),
          desc: L('配達サービスが連携先の API を 1 つずつ同期で呼び出し、応答を待って次へ進みます。', 'The delivery service calls the consumers\' APIs one by one, synchronously, waiting for each response.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 1 },
          units: { d: 'bypass' },
        },
        {
          id: 'shared-queue',
          name: L('全サービスで共有する 1 つの SQS キュー', 'One SQS queue shared by every service'),
          short: L('共有の\nSQS キュー', 'Shared\nSQS queue'),
          desc: L('配達サービスがイベントを 1 つのキューに入れ、すべての連携先が同じキューから取り出します。', 'The delivery service puts events on one queue, and every consumer reads from that same queue.'),
          glyph: 'queue',
          attrs: { durableQueue: true, managed: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
        {
          id: 'bus',
          name: L('Amazon EventBridge のイベントバス', 'Amazon EventBridge event bus'),
          short: L('EventBridge\nバス', 'EventBridge\nbus'),
          desc: L('配達サービスはバスに 1 回だけ発行します。バスは、連携先ごとに設定した条件に合うイベントを届けます。', 'The delivery service publishes once to the bus. The bus delivers the events that match the conditions set for each consumer.'),
          glyph: 'hub',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { d: 'active' },
        },
      ],
    },
    {
      id: 'buffer',
      label: L('届かないときの備え', 'When delivery fails'),
      ask: L('連携先が止まっている間のイベントを、どう扱いますか？', 'What happens to events while a consumer is down?'),
      options: [
        {
          id: 'retry-only',
          name: L('配信の再試行に任せる', 'Rely on delivery retries'),
          short: L('再試行\nのみ', 'Retries\nonly'),
          desc: L('追加の部品は置かず、届かなかったイベントは配信のしくみが再試行します。', 'Nothing is added. The delivery mechanism retries events that did not arrive.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { n: 'bypass', b: 'bypass', a: 'bypass' },
          serve: EF_SERVE,
        },
        {
          id: 'publisher-resend',
          name: L('発行側が失敗を記録して再送', 'The publisher records failures and resends'),
          short: L('発行側で\n再送', 'Publisher\nresends'),
          desc: L('配達サービスが送信に失敗したイベントをデータベースに残し、定期的に送り直します。', 'The delivery service keeps events it failed to send in a database and sends them again on a schedule.'),
          glyph: 'none',
          attrs: { cost: 1, ops: 2 },
          units: { n: 'bypass', b: 'bypass', a: 'bypass' },
          serve: EF_SERVE,
        },
        {
          id: 'queue-dlq',
          name: L('連携先ごとの SQS キュー', 'An SQS queue for each consumer'),
          short: L('専用キュー\n＋ DLQ', 'Own queue\n+ DLQ'),
          desc: L('バスの配信先を連携先ごとの専用キューにします。各キューには、デッドレターキュー（DLQ）を設定します。', 'The bus delivers to a separate queue for each consumer. Every queue has a dead-letter queue (DLQ).'),
          glyph: 'queue',
          attrs: { durableQueue: true, redrive: true, managed: true, cost: 1, ops: 1 },
          units: { n: 'active', b: 'active', a: 'active' },
          serve: EF_SERVE,
        },
      ],
    },
  ],
  flows: [
    { id: 'notice', kind: 'request', label: L('通知向けのイベント', 'Events for notification'), path: ['publisher', 'contract', 'delivery', 'buffer', 'notification'] },
    { id: 'bill', kind: 'request', label: L('請求向けのイベント', 'Events for billing'), path: ['publisher', 'contract', 'delivery', 'buffer', 'billing'] },
    { id: 'report', kind: 'request', label: L('分析向けのイベント', 'Events for analytics'), path: ['publisher', 'contract', 'delivery', 'buffer', 'analytics'], base: 0 },
    { id: 'broken', kind: 'request', label: L('形式の崩れたイベント', 'Malformed events'), path: ['publisher', 'contract', 'delivery', 'buffer', 'billing'], base: 0, count: false },
  ],
  baseline: {
    rules: [
      EF_BUFFER_UNUSED,
      EF_NOT_JOINED,
      { slot: 'delivery', when: { option: 'shared-queue' }, pass: { notice: 0.5, bill: 0.5 } },
    ],
  },
  requirements: [
    {
      id: 'isolate',
      pillar: 'reliability',
      text: L('1 つの連携先が止まってもほかに影響させず、イベントも失わない', 'Lose no event and affect no other consumer when one consumer is down'),
      checks: [
        { event: 'outage', flow: 'bill', step: 'overall', min: 0.999 },
        { event: 'outage', flow: 'notice', step: 'overall', min: 0.999, maxLatency: 0 },
      ],
      pass: L('請求サービスが止まっている間も通知は続き、請求向けのイベントは復旧後にすべて処理されました。', 'Notifications kept going while billing was down, and every billing event was processed after recovery.'),
      fail: L('請求サービスの障害で、イベントが失われたか、ほかのサービスにも影響が出ました。', 'The billing outage lost events or spread to other services.'),
    },
    {
      id: 'extend',
      pillar: 'operations',
      text: L('発行側を変更せずに、新しい連携先を追加する', 'Add a consumer without changing the publisher'),
      check: { event: 'join', slot: ['delivery'] },
      pass: L('配達サービスには手を入れず、分析サービスを追加できました。', 'The analytics service joined with no change to the delivery service.'),
      fail: L('連携先を増やすと、発行側の改修が必要になるか、ほかの連携先にイベントが届かなくなりました。', 'Adding a consumer meant changing the publisher or took events away from the other consumers.'),
    },
    {
      id: 'compat',
      pillar: 'reliability',
      text: L('約束した形式に合わないイベントを、配信する前に止める', 'Stop events that break the agreed format before they are delivered'),
      check: { event: 'format', slot: ['contract'] },
      pass: L('形式の崩れたイベントは、連携先に届く前に止まりました。', 'The malformed events were stopped before they reached any consumer.'),
      fail: L('形式の崩れたイベントが、連携先まで届きました。', 'The malformed events reached the consumers.'),
    },
    {
      id: 'ops',
      pillar: 'operations',
      text: L('運用負荷指数を 2 以下に抑える', 'Keep the operations index at 2 or below'),
      check: { metric: 'ops', max: 2 },
      pass: L('自分で動かし続ける部品を増やさずに済みました。', 'Little was added that you have to keep running yourself.'),
      fail: L('自分で作って運用する部品が多すぎます。', 'There is too much here that you build and run yourself.'),
    },
  ],
  events: [
    {
      id: 'outage',
      icon: 'crash',
      title: L('請求サービスが長時間停止', 'The billing service is down for a long time'),
      desc: L('請求サービスの障害が長引き、配信の再試行が終わったあとで、ようやく復旧しました。', 'The billing outage dragged on, and the service came back only after the delivery retries had run out.'),
      rules: [
        { slot: 'contract', impact: { nodes: { billing: 'down' } } },
        {
          slot: 'delivery',
          when: { option: 'direct' },
          verdict: 'bad',
          impact: { pass: { notice: 0.6, bill: 0 }, latency: { notice: 2 }, badge: L('応答待ち', 'Waiting') },
          why: L(
            '発行側が連携先を同期で呼び出しているため、請求サービスの応答を待つ間、配達サービスの処理も止まりました。密結合では、1 つのサービスの障害が呼び出し元とほかの処理にも広がります。',
            'The publisher calls its consumers synchronously, so the delivery service stalled while it waited for billing. In a tightly coupled design, the failure of one service spreads to its caller and to other work.',
          ),
        },
        {
          slot: 'delivery',
          when: { option: 'shared-queue' },
          verdict: 'bad',
          pass: { notice: 0.5, bill: 0.5 },
          impact: { pass: { notice: 0.5, bill: 0 } },
          why: L(
            '1 つのキューを共有すると、あるサービスが受信して削除したメッセージは、ほかのサービスには届きません。SQS のキューは仕事を分け合う仕組みで、同じイベントを全員に配る仕組みではありません。障害の前から、各サービスは一部のイベントを受け取れていませんでした。',
            'On a shared queue, a message that one service receives and deletes never reaches the others. An SQS queue divides work; it does not hand the same event to everyone. Each service was already missing events before the outage.',
          ),
        },
        {
          slot: 'delivery',
          verdict: 'good',
          why: L(
            'イベントバスは連携先ごとに別々に配信するため、請求サービスが止まっても、通知サービスへの配信は続きました。',
            'The event bus delivers to each consumer separately, so notifications kept flowing while billing was down.',
          ),
        },
        {
          slot: 'buffer',
          when: { all: [{ not: EF_BUS }, { option: 'queue-dlq' }] },
          verdict: 'warn',
          units: { n: 'bypass', b: 'bypass', a: 'bypass' },
          why: L(
            '連携先ごとのキューは、イベントバスの配信先として置く部品です。この届け方では間に入らないため、使われませんでした。',
            'The per-consumer queues are targets of the event bus. With this delivery method nothing puts events on them, so they were not used.',
          ),
        },
        EF_BUFFER_UNUSED,
        {
          slot: 'buffer',
          when: { option: 'queue-dlq' },
          verdict: 'good',
          units: { a: 'idle' },
          impact: { pass: { bill: 0 }, stop: { bill: 'queue' }, gauge: { backlog: 0.9 }, badge: { b: L('イベントを保持中', 'Holding events') } },
          settled: { gauge: { backlog: 0.1 }, badge: { b: L('滞留を処理', 'Catching up') } },
          why: L(
            'イベントは請求サービス専用のキューに届いて残り、復旧した請求サービスが自分のペースで取り出しました。連携先ごとにキューを分けると、1 つの連携先の遅れがほかに影響しません。',
            'The events reached the billing service\'s own queue and stayed there until the service was back and pulled them at its own pace. With a queue per consumer, one that falls behind does not affect the others.',
          ),
        },
        {
          slot: 'buffer',
          when: { option: 'publisher-resend' },
          verdict: 'bad',
          impact: { pass: { bill: 0 }, badge: { b: L('配信に失敗', 'Not delivered') } },
          why: L(
            '発行側が受け取る応答でわかるのは、イベントをバスに渡せたかどうかまでです。その先の配信の失敗は発行側にはわからず、再送する対象として記録されませんでした。',
            'The response the publisher gets only tells it whether the bus took the event. It never learned that delivery failed further on, so nothing was recorded for resending.',
          ),
        },
        {
          slot: 'buffer',
          verdict: 'bad',
          impact: { pass: { bill: 0 }, badge: { b: L('再試行の上限', 'Retries used up') } },
          why: L(
            'EventBridge は配信に失敗すると再試行しますが、期間と回数に上限があります。上限に達したイベントは、デッドレターキューを設定していなければ破棄されます。',
            'EventBridge retries a failed delivery, but only for a limited time and number of attempts. Once the limit is reached, the event is dropped unless a dead-letter queue is configured.',
          ),
        },
      ],
    },
    {
      id: 'join',
      icon: 'grow',
      title: L('分析サービスを連携先に追加', 'The analytics service joins'),
      desc: L('別のチームが作った分析サービスも、「配達完了」を受け取ることになりました。', 'An analytics service built by another team also needs the "delivered" event.'),
      load: { report: 1 },
      rules: [
        EF_BUFFER_UNUSED,
        {
          slot: 'delivery',
          when: { option: 'direct' },
          verdict: 'bad',
          nodes: { analytics: 'ok' },
          impact: { pass: { report: 0 }, badge: L('発行側を改修中', 'Changing publisher') },
          why: L(
            '呼び出し先が配達サービスのコードに書かれているため、連携先が増えるたびに、発行側の改修とリリースが必要になります。それが終わるまで、分析サービスにイベントは届きませんでした。',
            'The consumers are written into the code of the delivery service, so every new one means changing and releasing the publisher. Until that was done, no event reached analytics.',
          ),
        },
        {
          slot: 'delivery',
          when: { option: 'shared-queue' },
          verdict: 'bad',
          pass: EF_SHARED_LOSS,
          nodes: { analytics: 'ok' },
          why: L(
            '分析サービスも同じキューから取り出し始めたため、通知と請求に届くイベントがさらに減りました。共有のキューでは、連携先が増えるほど 1 つあたりの取り分が減ります。',
            'Analytics started pulling from the same queue, so notification and billing received even fewer events. On a shared queue, the more consumers there are, the smaller the share of each.',
          ),
        },
        {
          slot: 'delivery',
          verdict: 'good',
          nodes: { analytics: 'ok' },
          badge: L('連携先を追加', 'Consumer added'),
          why: L(
            'バスの側に「どのイベントを、どこへ送るか」の設定を足し、発行側のコードは変えずに済みました。発行側は、誰が受け取るのかを知る必要がありません。',
            'A new setting on the bus says which events go to analytics, and the publisher\'s code did not change. The publisher does not need to know who is listening.',
          ),
        },
      ],
    },
    {
      id: 'format',
      icon: 'update',
      title: L('配達サービスの更新で必須項目が消える', 'An update drops a required field'),
      desc: L('配達サービスの新しいバージョンが、請求サービスに必要な項目を含まないイベントを作り始めました。', 'A new version of the delivery service started producing events without a field that billing needs.'),
      load: { report: 1, broken: 0.5 },
      rules: [
        {
          slot: 'delivery',
          when: { option: 'shared-queue' },
          verdict: 'bad',
          pass: EF_SHARED_LOSS,
          nodes: { analytics: 'ok' },
          why: L(
            '形式の問題とは別に、正しいイベントも 1 つのサービスにしか届いていません。',
            'Apart from the format problem, even the correct events reach only one service each.',
          ),
        },
        { slot: 'delivery', nodes: { analytics: 'ok' } },
        EF_BUFFER_UNUSED,
        {
          slot: 'buffer',
          when: { all: [{ option: 'queue-dlq' }, { not: EF_CHECKED }] },
          verdict: 'good',
          pass: { broken: 0 },
          stop: { broken: 'park' },
          badge: { b: L('DLQ に隔離', 'Moved to DLQ') },
          why: L(
            '請求サービスが何度受信しても処理できなかったイベントは、デッドレターキューへ移りました。失われずに済み、原因を調べてから処理し直せます。',
            'Events that billing received repeatedly but could not process were moved to the dead-letter queue. They are not lost, and can be processed again once the cause is found.',
          ),
        },
        {
          slot: 'contract',
          when: { option: 'publish-check' },
          verdict: 'good',
          pass: { broken: 0 },
          stop: { broken: 'block' },
          badge: L('発行前に停止', 'Stopped early'),
          why: L(
            'ライブラリが共有のスキーマと照らし合わせ、必須項目のないイベントを発行前に止めました。間違いに気づくのは、直せる立場にある発行側の開発者です。',
            'The library compared each event with the shared schema and stopped those without the required field before publishing. The ones who notice the mistake are the publisher\'s developers, who can fix it.',
          ),
        },
        {
          slot: 'contract',
          when: { option: 'central-check' },
          verdict: 'warn',
          pass: { broken: 0 },
          stop: { broken: 'block' },
          latency: 1,
          badge: L('配信前に停止', 'Stopped early'),
          why: L(
            '形式の崩れたイベントは配信前に止まりました。ただし、すべてのイベントが検証サービスを通るため、通信の遅延が加わり、そのサービスの拡張と運用も必要になります。',
            'The malformed events were stopped before delivery. But every event now passes through the validation service, which adds network latency and one more service to scale and operate.',
          ),
        },
        {
          slot: 'contract',
          at: 'buffer',
          when: { option: 'consumer-check' },
          verdict: 'bad',
          pass: { broken: 0 },
          why: L(
            '請求サービスは項目の不足に気づきましたが、その時点でイベントはもう配信されています。受信側の確認では発行側の間違いを止められず、同じ確認を連携先の数だけ作ることになります。',
            'Billing noticed the missing field, but by then the events had already been delivered. Checks on the receiving side cannot stop the publisher\'s mistake, and every consumer has to build the same check.',
          ),
        },
        {
          slot: 'contract',
          at: 'buffer',
          when: EF_BUS,
          verdict: 'bad',
          pass: { broken: 0 },
          why: L(
            'スキーマ検出は、流れてきたイベントからスキーマを推測し、内容が変われば新しいバージョンとして登録する機能です。形式に合わないイベントを止める機能ではないため、そのまま配信されました。',
            'Schema discovery infers schemas from the events it sees and registers a new version when the content changes. It does not stop events that break the format, so they were delivered as they were.',
          ),
        },
        {
          slot: 'contract',
          at: 'buffer',
          verdict: 'bad',
          pass: { broken: 0 },
          why: L(
            'スキーマ検出は EventBridge のイベントバスの機能なので、この届け方では使えません。使えたとしても、形式に合わないイベントを止める機能ではありません。',
            'Schema discovery is a feature of EventBridge event buses, so it cannot be used with this delivery method. Even where it can, it does not stop events that break the format.',
          ),
        },
      ],
    },
  ],
  solution: { contract: 'publish-check', delivery: 'bus', buffer: 'queue-dlq' },
  traps: [
    { pick: { delivery: 'direct' }, fails: 'isolate' },
    { pick: { delivery: 'shared-queue' }, fails: 'extend' },
    { pick: { buffer: 'retry-only' }, fails: 'isolate' },
    { pick: { buffer: 'publisher-resend' }, fails: 'isolate' },
    { pick: { contract: 'discovery' }, fails: 'compat' },
    { pick: { contract: 'consumer-check' }, fails: 'compat' },
    { pick: { contract: 'central-check' }, fails: 'ops' },
  ],
  learnMore: [
    {
      title: L('パブリッシュ・サブスクライブパターン', 'Publish-subscribe pattern'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/publish-subscribe.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/publish-subscribe.html'),
    },
    {
      title: L('Amazon EventBridge イベントバス（デフォルトと Classic）', 'Amazon EventBridge event bus (default and Classic)'),
      url: L('https://docs.aws.amazon.com/ja_jp/eventbridge/latest/userguide/eb-event-bus.html', 'https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus.html'),
    },
    {
      title: L('EventBridge で配信されていないイベントを処理するためのデッドレターキューの使用', 'Using dead-letter queues to process undelivered events in EventBridge'),
      url: L('https://docs.aws.amazon.com/ja_jp/eventbridge/latest/userguide/eb-rule-dlq.html', 'https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html'),
    },
    {
      title: L('EventBridge のイベントバスイベントからスキーマを推論する', 'Inferring schemas from event bus events in EventBridge'),
      url: L('https://docs.aws.amazon.com/ja_jp/eventbridge/latest/userguide/eb-schemas-infer.html', 'https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-schemas-infer.html'),
    },
  ],
};
