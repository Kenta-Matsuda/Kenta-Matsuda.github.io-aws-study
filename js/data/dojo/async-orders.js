/** Decoupled order intake. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const AO_SQS = { slot: 'link', option: 'sqs' };
const AO_ONE = { slot: 'workers', option: 'one' };
const AO_PEAK = { slot: 'workers', option: 'fixed-peak' };

/** The failure-handling setting only exists on an SQS queue: draw it dimmed otherwise. */
const AO_FAILURE_UNUSED = { slot: 'failure', when: { not: AO_SQS }, units: { h: 'idle' } };

const AO_WHY_BUFFER = L(
  '注文が殺到しても、SQS がメッセージを保持し、ワーカーは自分のペースで取り出しました。受付側と処理側をキューで疎結合にすると、処理が追いつかない間も注文は失われません。',
  'However many orders arrived, SQS held the messages and the workers pulled them at their own pace. With a queue decoupling intake from processing, orders are not lost while processing lags behind.',
);

const AO_WHY_SNS = L(
  'SNS は、発行されたメッセージをすぐに受信側へ配信（プッシュ）します。受信側が受け取れないと配信は失敗し、SNS は配信ポリシーに従って再試行しますが、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
  'SNS pushes each published message to its subscribers at once. When the subscriber cannot take it, the delivery fails; SNS retries according to the delivery policy and then discards the message once the retries are used up (unless the subscription has a dead-letter queue).',
);

const AO_WHY_SYNC = L(
  '同期呼び出しでは、ワーカーが受け取れない注文は、その場でエラーになります。受付と処理の間に、注文を預かっておく場所がありません。',
  'With a synchronous call, an order the workers cannot take fails on the spot. Nothing between intake and processing holds on to it.',
);

export const scenario = {
  id: 'async-orders',
  genre: 'app',
  level: 'associate',
  exams: ['saa-c03', 'dva-c03', 'sap-c03'],
  title: L('注文を 1 件も失わない受付', 'Order intake that never drops an order'),
  brief: L(
    'EC サイトの注文受付を設計します。受付 API が注文を受け取り、後段のワーカーが在庫の引き当てと決済を行います。セール開始直後の注文の殺到、ワーカーの異常終了、処理できない不正なデータがあっても、注文を失わない構成を選んでください。',
    'Design the order intake of an online shop. An order API accepts orders and workers behind it reserve stock and take payment. Choose a design that loses no order through the rush at the start of a sale, a worker crash, or a malformed message.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected 信頼性の柱', 'AWS Well-Architected Reliability Pillar'),
    title: L('REL04-BP02 疎結合の依存関係を実装する', 'REL04-BP02 Implement loosely coupled dependencies'),
    url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/reliability-pillar/rel_prevent_interaction_failure_loosely_coupled_system.html', 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_prevent_interaction_failure_loosely_coupled_system.html'),
    note: L('Amazon SQS のような耐久性の高い層を挟んで疎結合にするという推奨をもとにしました。失敗したメッセージの扱いは Amazon SQS のドキュメントに基づきます。出来事と数値は当サイトの創作です。', 'Based on the recommendation to decouple components through a durable layer such as Amazon SQS. The handling of failed messages follows the Amazon SQS documentation. The events and numbers are ours.'),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'customers', layer: 0, lane: 1, glyph: 'users', label: L('購入者', 'Shoppers') },
    { id: 'api', layer: 1, lane: 1, glyph: 'gateway', label: L('注文受付 API', 'Order API'), short: L('受付 API', 'Order API') },
    { id: 'buffer', layer: 2, lane: 1, slot: 'link', unit: 'q' },
    { id: 'handling', layer: 2, lane: 2, slot: 'failure', unit: 'h' },
    { id: 'wk-t', layer: 3, lane: 0, slot: 'workers', unit: 't' },
    { id: 'wk-m', layer: 3, lane: 1, slot: 'workers', unit: 'm' },
    { id: 'wk-b', layer: 3, lane: 2, slot: 'workers', unit: 'b' },
  ],
  links: [
    { from: 'buffer', to: 'handling', style: 'aux', when: AO_SQS },
  ],
  gauges: [
    { id: 'backlog', label: L('キューの滞留', 'Queue backlog') },
  ],
  slots: [
    {
      id: 'link',
      label: L('受付と処理のつなぎ方', 'Link between intake and processing'),
      ask: L('受付 API からワーカーへ、注文をどう渡しますか？', 'How do orders get from the order API to the workers?'),
      options: [
        {
          id: 'sync',
          name: L('受付 API からワーカーを直接呼び出す（同期）', 'The order API calls the workers directly (synchronous)'),
          short: L('直接\n呼び出し', 'Direct\ncall'),
          desc: L('受付 API が、ワーカーの処理が終わるまで待ってから応答します。間に入るサービスはありません。', 'The order API waits for a worker to finish before it answers. Nothing sits in between.'),
          glyph: 'none',
          attrs: { durableQueue: false, cost: 0, ops: 0 },
          units: { q: 'bypass' },
        },
        {
          id: 'sns',
          name: L('Amazon SNS トピックからワーカーへプッシュ配信', 'Amazon SNS topic pushing to the workers'),
          short: L('SNS\nトピック', 'SNS\ntopic'),
          desc: L('受付 API が注文をトピックに発行し、SNS がワーカーの HTTPS エンドポイントへすぐに配信します。', 'The order API publishes each order to a topic and SNS delivers it at once to the workers\' HTTPS endpoint.'),
          glyph: 'topic',
          attrs: { durableQueue: false, managed: true, cost: 1, ops: 0 },
          units: { q: 'active' },
        },
        {
          id: 'sqs',
          name: L('Amazon SQS キュー', 'Amazon SQS queue'),
          short: L('SQS\nキュー', 'SQS\nqueue'),
          desc: L('受付 API が注文をキューに入れ、ワーカーが自分のペースでキューから取り出して処理します。', 'The order API puts each order on a queue and the workers pull from it at their own pace.'),
          glyph: 'queue',
          attrs: { durableQueue: true, managed: true, cost: 1, ops: 0 },
          units: { q: 'active' },
        },
      ],
    },
    {
      id: 'workers',
      label: L('処理ワーカー', 'Workers'),
      ask: L('ワーカーを何台、どう動かしますか？', 'How many workers run, and how?'),
      options: [
        {
          id: 'one',
          name: L('EC2 インスタンス 1 台', 'One EC2 instance'),
          short: L('ワーカー\n× 1', 'Worker\n× 1'),
          desc: L('ワーカーを 1 台だけ常時起動します。', 'A single worker that runs all the time.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { m: 'active' },
        },
        {
          id: 'fixed-peak',
          name: L('ピークに合わせた台数を常時起動', 'A fleet sized for the peak, always on'),
          short: L('ワーカー\n（常時）', 'Worker\n(always on)'),
          desc: L('セールのピークを処理できる台数を、常に動かしておきます。台数は自動では変わりません。', 'Enough workers for the sale peak run around the clock. The count never changes by itself.'),
          glyph: 'compute',
          attrs: { peakSized: true, cost: 4, ops: 1 },
          units: { t: 'active', m: 'active', b: 'active' },
        },
        {
          id: 'asg',
          name: L('Auto Scaling グループ（処理待ちの量に応じて増減）', 'Auto Scaling group (follows the work waiting)'),
          short: L('Auto Scaling\nワーカー', 'Auto Scaling\nworkers'),
          desc: L('処理待ちの量に応じてワーカーの台数を増減し、異常なインスタンスは自動で置き換えます。', 'The number of workers follows the amount of work waiting, and unhealthy instances are replaced automatically.'),
          glyph: 'compute',
          attrs: { autoScaling: true, selfHealing: true, backlogScaling: true, cost: 2, ops: 0 },
          units: { t: 'active', b: 'active' },
        },
      ],
    },
    {
      id: 'failure',
      label: L('失敗したメッセージの扱い', 'Handling of failed messages'),
      ask: L('キューから受け取ったメッセージを、いつ削除し、失敗したらどうしますか？', 'When is a received message deleted, and what happens when processing fails?'),
      options: [
        {
          id: 'delete-first',
          name: L('受信したらすぐ削除してから処理する', 'Delete each message on receipt, then process it'),
          short: L('受信直後に\n削除', 'Delete on\nreceipt'),
          desc: L('キューから受け取ったメッセージを先に削除し、そのあとで処理します。同じメッセージが再び届くことはありません。', 'A message is deleted right after it is received and processed afterwards. The same message never comes back.'),
          glyph: 'config',
          attrs: { deleteAfterProcess: false, redrive: false, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
        {
          id: 'retry-forever',
          name: L('処理後に削除し、失敗したら何度でも再試行する', 'Delete after processing; retry failures without limit'),
          short: L('無制限に\n再試行', 'Retry\nforever'),
          desc: L('処理が成功してからメッセージを削除します。失敗したメッセージは、成功するか保持期間（最長 14 日）が過ぎるまで、何度でも受信し直します。', 'A message is deleted only after it is processed. A failed message is received again and again until it succeeds or its retention period (14 days at most) ends.'),
          glyph: 'config',
          attrs: { deleteAfterProcess: true, redrive: false, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
        {
          id: 'dlq',
          name: L('処理後に削除し、繰り返し失敗したらデッドレターキューへ', 'Delete after processing; repeated failures go to a dead-letter queue'),
          short: L('デッドレター\nキュー', 'Dead-letter\nqueue'),
          desc: L('処理が成功してからメッセージを削除します。決めた回数（maxReceiveCount）を超えて受信されたメッセージは、デッドレターキューへ移します。', 'A message is deleted only after it is processed. One received more than a set number of times (maxReceiveCount) is moved to a dead-letter queue.'),
          glyph: 'queue',
          attrs: { deleteAfterProcess: true, redrive: true, cost: 0, ops: 0 },
          units: { h: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文', 'Orders'), path: ['customers', 'api', 'link', 'workers'] },
    { id: 'bad', kind: 'request', label: L('処理できないメッセージ', 'Unprocessable messages'), path: ['api', 'link', 'workers'], base: 0, count: false },
  ],
  baseline: {
    rules: [AO_FAILURE_UNUSED],
  },
  requirements: [
    {
      id: 'no-loss',
      pillar: 'reliability',
      text: L('注文が殺到しても 1 件も失わず、処理の滞留も解消する', 'Lose no order in the rush, and clear the backlog'),
      check: { event: 'burst', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
      pass: L('殺到した注文を 1 件も失わず、滞留させずに処理できました。', 'Every order of the rush was processed; none was lost and no backlog remained.'),
      fail: L('注文の殺到に耐えられませんでした。処理が追いつかない間に注文を預かっておく場所と、処理側を増やす仕組みの両方が必要です。', 'The design did not cope with the rush. It needs both a place to hold orders while processing lags and a way to add processing capacity.'),
    },
    {
      id: 'crash',
      pillar: 'reliability',
      text: L('ワーカーが処理中に止まっても注文を失わず、自動で処理を再開する', 'Lose no order when a worker dies mid-processing, and resume automatically'),
      check: { event: 'crash', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
      pass: L('止まったワーカーが処理していた注文は別のワーカーが引き継ぎ、1 件も失われませんでした。', 'Another worker took over what the dead one was processing; no order was lost.'),
      fail: L('ワーカーの異常終了で、注文が失われたか、処理が止まったままになりました。', 'The crash lost orders or left processing stopped.'),
    },
    {
      id: 'poison',
      pillar: 'operations',
      text: L('処理できないメッセージを隔離し、後から調べられるようにする', 'Set aside messages that cannot be processed so they can be examined later'),
      check: { event: 'poison', slot: ['failure', 'link'] },
      pass: L('処理できないメッセージはデッドレターキューに隔離され、ほかの注文の処理は続きました。', 'The unprocessable message was set aside in the dead-letter queue and other orders kept flowing.'),
      fail: L('処理できないメッセージを隔離できませんでした。', 'The unprocessable message could not be set aside.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（ピーク時の台数を常時動かさない）', 'Keep the cost index at 3 or below (do not run the peak fleet all the time)'),
      check: { metric: 'cost', max: 3 },
      pass: L('必要なときだけワーカーを増やす構成で、コスト指数を目安の範囲に収めました。', 'Workers are added only when needed, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。ピークに合わせた台数を常時動かす構成は、平常時の無駄が大きくなります。', 'The cost index is over the target. A fleet sized for the peak wastes money in normal hours.'),
    },
  ],
  events: [
    {
      id: 'burst',
      icon: 'surge',
      title: L('セール開始：注文が殺到', 'Sale starts: orders pour in'),
      desc: L('セールの開始と同時に、注文が通常の 8 倍に増えました。', 'The moment the sale opened, orders rose to eight times normal.'),
      load: { orders: 8 },
      rules: [
        AO_FAILURE_UNUSED,
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_ONE] },
          verdict: 'good',
          pass: { orders: 0.2 },
          stop: 'queue',
          gauge: { backlog: 1 },
          badge: L('滞留が増加中', 'Backlog growing'),
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_PEAK] },
          verdict: 'good',
          gauge: { backlog: 0.1 },
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { option: 'sqs' },
          verdict: 'good',
          impact: { pass: { orders: 0.35 }, stop: 'queue', gauge: { backlog: 0.8 }, badge: L('注文を保持中', 'Holding orders') },
          settled: { gauge: { backlog: 0.15 } },
          why: AO_WHY_BUFFER,
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sns' }, AO_PEAK] },
          verdict: 'warn',
          why: L(
            'ワーカーが常にピークを処理できる台数なので、今回は配信に失敗しませんでした。ただし SNS は、受信側のペースに合わせてメッセージを保持しておく仕組みではありません。受信側が処理しきれなくなれば、配信は失敗します。',
            'The fleet is always big enough for the peak, so no delivery failed this time. SNS does not hold messages for a subscriber to take at its own pace, though; once the subscriber cannot keep up, deliveries fail.',
          ),
        },
        { slot: 'link', when: { option: 'sns' }, verdict: 'bad', why: AO_WHY_SNS },
        {
          slot: 'link',
          when: AO_PEAK,
          verdict: 'warn',
          why: L(
            'ワーカーが常にピークを処理できる台数なので、今回は失われませんでした。ただし受付と処理が直接つながっているため、処理側が詰まれば、受付もそのまま失敗します。',
            'The fleet is always big enough for the peak, so nothing was lost this time. Intake and processing are tied together, though: when processing stalls, intake fails with it.',
          ),
        },
        { slot: 'link', verdict: 'bad', why: AO_WHY_SYNC },
        {
          slot: 'workers',
          when: { all: [{ option: 'one' }, AO_SQS] },
          verdict: 'bad',
          latency: 2,
          units: { m: 'overload' },
          why: L(
            'ワーカーが 1 台のままなので、キューの滞留が解消されません。注文は失われていませんが、処理が終わるまでの待ち時間が伸び続けています。',
            'With a single worker the backlog in the queue never clears. No order is lost, but the wait for processing keeps growing.',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'one' },
          verdict: 'bad',
          pass: { orders: 0.2 },
          units: { m: 'overload' },
          why: L(
            '1 台のワーカーでは、殺到した注文を受け取りきれませんでした。',
            'One worker could not take the rush of orders.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, AO_SQS] },
          verdict: 'good',
          impact: { latency: 1, units: { t: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { t: 'scaled', b: 'scaled' }, badge: L('ワーカーを追加', 'Workers added') },
          why: L(
            'キューにたまったメッセージの量をもとに Auto Scaling がワーカーを追加し、滞留を解消しました。待っている仕事の量に合わせて処理側を増減できるのは、キューで疎結合にしているからです。',
            'Auto Scaling added workers based on the amount of messages waiting in the queue and cleared the backlog. Sizing the processing side by the work that is waiting is possible because the queue decouples the two.',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'asg' },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { t: 'scaled', b: 'scaled' } },
          why: L(
            'Auto Scaling がワーカーを追加しましたが、追加が終わるまでの間に届いて処理しきれなかった注文は、預かっておくキューがないため失われました。',
            'Auto Scaling added workers, but orders beyond what the fleet could take before they were ready had no queue to wait in and were lost.',
          ),
        },
        {
          slot: 'workers',
          verdict: 'warn',
          why: L(
            'ピークに合わせた台数を常時動かしているので処理できましたが、平常時はその大半が使われていません。',
            'A fleet sized for the peak handled the rush, but most of it sits unused in normal hours.',
          ),
        },
      ],
    },
    {
      id: 'crash',
      icon: 'crash',
      title: L('ワーカーが処理中に異常終了', 'A worker crashes mid-processing'),
      desc: L('注文を処理していたワーカーが、処理の途中で異常終了しました。', 'A worker that was processing orders crashed in the middle of its work.'),
      rules: [
        AO_FAILURE_UNUSED,
        { slot: 'workers', when: { all: [{ option: 'one' }, AO_SQS] }, units: { m: 'down' } },
        {
          slot: 'workers',
          when: { option: 'one' },
          verdict: 'bad',
          pass: { orders: 0 },
          units: { m: 'down' },
          why: L(
            'ワーカーは 1 台だけで、自動で置き換える仕組みもありません。復旧するまでの注文は、すべて失敗しました。',
            'There is only one worker and nothing replaces it automatically. Every order failed until it was brought back.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, AO_SQS] },
          verdict: 'good',
          impact: { units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループが、異常終了したインスタンスを検知して、新しいインスタンスに置き換えました。',
            'The Auto Scaling group detected the failed instance and replaced it with a new one.',
          ),
        },
        {
          slot: 'workers',
          when: { all: [{ option: 'asg' }, { slot: 'link', option: 'sns' }] },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループがインスタンスを置き換えましたが、置き換えが終わるまでの間、止まったワーカーへの配信は失敗しました。SNS は配信ポリシーに従って再試行しますが、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
            'The Auto Scaling group replaced the instance, but until that was done, deliveries to the dead worker failed. SNS retries according to the delivery policy and then discards the message once the retries are used up (unless the subscription has a dead-letter queue).',
          ),
        },
        {
          slot: 'workers',
          when: { option: 'asg' },
          blame: 'link',
          verdict: 'bad',
          impact: { pass: { orders: 0.5 }, units: { t: 'down' } },
          settled: { units: { t: 'scaled' }, badge: { t: L('自動で置き換え', 'Replaced automatically') } },
          why: L(
            'Auto Scaling グループがインスタンスを置き換えましたが、置き換えが終わるまでの間、止まったワーカーへ送られた注文は失敗しました。預かっておく場所がないため、失敗した注文はそのまま失われます。',
            'The Auto Scaling group replaced the instance, but until that was done, orders sent to the dead worker failed. With nowhere to wait, a failed order is simply lost.',
          ),
        },
        {
          slot: 'workers',
          verdict: 'warn',
          units: { t: 'down' },
          why: L(
            '残りのワーカーが処理を続けました。ただし、失われた 1 台は自動では補充されません。',
            'The remaining workers kept going. The lost one is not replaced automatically, though.',
          ),
        },
        {
          slot: 'link',
          when: { all: [{ option: 'sqs' }, AO_ONE] },
          blame: 'workers',
          verdict: 'bad',
          pass: { orders: 0 },
          stop: 'queue',
          latency: 3,
          gauge: { backlog: 1 },
          badge: L('滞留が増加中', 'Backlog growing'),
          why: L(
            'SQS は注文を保持し続けていますが、取り出して処理するワーカーがいません。ワーカーは 1 台だけで、自動で置き換える仕組みもないため、誰かが復旧させるまで注文の処理は止まったままです。',
            'SQS keeps holding the orders, but no worker is left to pull them. There was only one, and nothing replaces it automatically, so processing stays stopped until someone brings it back.',
          ),
        },
        {
          slot: 'link',
          when: { option: 'sqs' },
          verdict: 'good',
          impact: { pass: { orders: 0.6 }, stop: 'queue', gauge: { backlog: 0.5 }, badge: L('注文を保持中', 'Holding orders') },
          settled: { gauge: { backlog: 0.1 } },
          why: L(
            'ワーカーが減っている間も、SQS は注文を保持し続けました。残ったワーカーと置き換わったワーカーが、たまった注文を順に処理しています。',
            'While a worker was missing, SQS kept holding the orders. The remaining and the replacement workers are working through what piled up.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sns' },
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            'ワーカーが応答する前に異常終了したため、SNS はその配信を失敗として扱い、再試行します。しかし SNS はメッセージを保持し続ける仕組みではなく、再試行を使い切ったメッセージは破棄されます（サブスクリプションにデッドレターキューを設定していない場合）。',
            'The worker died before it answered, so SNS treated the delivery as failed and retries it. SNS does not keep holding messages, though: once the retries are used up, the message is discarded (unless the subscription has a dead-letter queue).',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            '同期呼び出しでは、処理中だった注文は、ワーカーの異常終了と一緒に失われます。やり直しは、呼び出し側で作り込むしかありません。',
            'With a synchronous call, the orders in progress are lost together with the worker. Any retry has to be built into the caller.',
          ),
        },
        { slot: 'failure', when: AO_ONE },
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'delete-first' },
          verdict: 'bad',
          impact: { pass: { orders: 0.85 } },
          why: L(
            'メッセージを受信した直後に削除していたため、処理中だった注文は、ワーカーの異常終了と一緒に失われました。キューにはもう残っていないので、再び配信されることもありません。',
            'The messages were deleted as soon as they were received, so the orders in progress were lost with the worker. They are no longer in the queue, so they will never be delivered again.',
          ),
        },
        {
          slot: 'failure',
          verdict: 'good',
          why: L(
            '処理が終わる前にワーカーが止まったため、メッセージは削除されませんでした。可視性タイムアウトが過ぎると再びキューから受信できるようになり、別のワーカーが処理しました。同じメッセージが 2 回届いても困らないよう、処理はべき等にしておきます。',
            'The worker stopped before it finished, so the message was never deleted. Once the visibility timeout passed it became receivable again and another worker processed it. Make the processing idempotent, because the same message can arrive twice.',
          ),
        },
      ],
    },
    {
      id: 'poison',
      icon: 'poison',
      title: L('処理できないメッセージが届く', 'A message that cannot be processed arrives'),
      desc: L('形式の誤った注文データが届きました。何度処理しても、必ず失敗します。', 'A malformed order arrived. Processing it fails every time.'),
      load: { bad: 0.25 },
      rules: [
        AO_FAILURE_UNUSED,
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'dlq' },
          verdict: 'good',
          pass: { bad: 0 },
          stop: { bad: 'park' },
          sink: { bad: 'handling' },
          why: L(
            '受信された回数が maxReceiveCount を超えたメッセージは、デッドレターキューへ移されました。ほかの注文の処理は止まらず、失敗したメッセージは後から調べて再処理できます。',
            'A message received more times than maxReceiveCount was moved to the dead-letter queue. Other orders kept flowing, and the failed message can be examined and reprocessed later.',
          ),
        },
        {
          slot: 'failure',
          at: 'workers',
          when: { option: 'retry-forever' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'loop' },
          sink: { bad: 'buffer' },
          latency: { orders: 1 },
          why: L(
            '失敗したメッセージは、可視性タイムアウトのたびにキューへ戻り、何度も受信されては失敗を繰り返しました。メッセージの保持期間（最長 14 日）が過ぎて削除されるまで、ワーカーの処理能力が無駄に使われ、問題のメッセージだけを取り出して調べることもできません。',
            'The failing message returned to the queue after every visibility timeout and was received and failed again and again. Until its retention period (14 days at most) ends and it is deleted, it keeps wasting worker capacity, and it is never set aside for examination.',
          ),
        },
        {
          slot: 'failure',
          at: 'workers',
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            '受信した直後に削除していたため、処理に失敗したメッセージは、再試行も隔離もされずに失われました。何が届いていたのかを、後から調べることもできません。',
            'The message was deleted on receipt, so when processing failed it was neither retried nor set aside; it was simply lost. There is nothing left to examine afterwards.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sns' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            'ワーカーが 5xx か 429 のエラーを返すと、SNS は配信ポリシーに従って再試行します。それ以外の応答は恒久的な失敗とみなされ、再試行されません。どちらの場合も、サブスクリプションにデッドレターキューを設定しない限り、配信できなかったメッセージは破棄されます。',
            'When the worker returns a 5xx or 429 error, SNS retries the delivery according to the delivery policy. Any other error counts as a permanent failure and is not retried. Either way, unless the subscription has a dead-letter queue, a message that could not be delivered is discarded.',
          ),
        },
        {
          slot: 'link',
          at: 'workers',
          when: { option: 'sync' },
          verdict: 'bad',
          pass: { bad: 0 },
          stop: { bad: 'fail' },
          why: L(
            '同期呼び出しでは、処理できないリクエストは、呼び出し元にエラーとして返るだけです。失敗したデータを隔離して後から調べる仕組みは、自分で作る必要があります。',
            'With a synchronous call, a request that cannot be processed just returns an error to the caller. Setting the failed data aside for later examination is something you have to build yourself.',
          ),
        },
      ],
    },
  ],
  solution: { link: 'sqs', workers: 'asg', failure: 'dlq' },
  traps: [
    { pick: { link: 'sns' }, fails: 'no-loss' },
    { pick: { link: 'sync' }, fails: 'crash' },
    { pick: { workers: 'one' }, fails: 'no-loss' },
    { pick: { workers: 'fixed-peak' }, fails: 'cost' },
    { pick: { failure: 'delete-first' }, fails: 'crash' },
    { pick: { failure: 'retry-forever' }, fails: 'poison' },
  ],
  learnMore: [
    {
      title: L('Amazon SQS の可視性タイムアウト', 'Amazon SQS visibility timeout'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html'),
    },
    {
      title: L('Amazon SQS のデッドレターキュー', 'Amazon SQS dead-letter queues'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html'),
    },
    {
      title: L('Amazon SQS に基づくスケーリングポリシー', 'Scaling policy based on Amazon SQS'),
      url: L('https://docs.aws.amazon.com/ja_jp/autoscaling/ec2/userguide/as-using-sqs-queue.html', 'https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html'),
    },
    {
      title: L('Amazon SNS メッセージ配信の再試行', 'Amazon SNS message delivery retries'),
      url: L('https://docs.aws.amazon.com/ja_jp/sns/latest/dg/sns-message-delivery-retries.html', 'https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html'),
    },
  ],
};
