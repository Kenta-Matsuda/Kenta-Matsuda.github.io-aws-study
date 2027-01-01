/** Saving an order and announcing it as one unit (transactional outbox). Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const ON_OUTBOX = { slot: 'record', option: 'same-tx' };
const ON_SAVE_FIRST = { slot: 'record', option: 'save-first' };
const ON_SEND_FIRST = { slot: 'record', option: 'send-first' };
const ON_NIGHTLY = { slot: 'relay', option: 'nightly' };

export const scenario = {
  id: 'order-and-notify',
  genre: 'app',
  level: 'associate',
  exams: ['dva-c03', 'sap-c03', 'saa-c03'],
  title: L('注文の保存と通知を食い違わせない', 'Orders and notifications that never disagree'),
  brief: L(
    '注文アプリは、注文を Amazon RDS のデータベースに保存し、出荷サービスへ Amazon SQS で通知します。最近、注文はあるのに出荷されない、注文がないのに出荷される、という食い違いが起きました。当日中に出荷するため、通知の遅れは数分までです。アプリが落ちても、キューにつながらなくても、注文と出荷が一致する構成を選んでください。',
    'An order app saves each order in an Amazon RDS database and notifies the shipping service through Amazon SQS. Lately some orders were never shipped, and some shipments had no order. Goods leave the same day, so a notification may be a few minutes late at most. Choose a design that keeps orders and shipments in step even when the app crashes or cannot reach the queue.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS 規範ガイダンス', 'AWS Prescriptive Guidance'),
    title: L('トランザクションアウトボックスパターン', 'Transactional outbox pattern'),
    url: L(
      'https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html',
      'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html',
    ),
    note: L(
      'データベースの更新と通知の二重書き込みを、リレーショナルデータベースの送信待ちテーブルで解決する考え方を参考にしました。元の文書の例はフライト予約と決済です。注文と出荷の設定、出来事、数値は当サイトの創作です。',
      'We took the idea of solving the dual write of a database update and a notification with an outbox table in the relational database. The example in the document is flight booking and payment; the order and shipping setting, the events and the numbers are ours.',
    ),
  },
  layers: 5,
  zones: [],
  nodes: [
    { id: 'shoppers', layer: 0, lane: 1, glyph: 'users', label: L('購入者', 'Shoppers') },
    { id: 'app', layer: 1, lane: 1, glyph: 'compute', label: L('注文アプリ', 'Order app') },
    { id: 'orders-db', layer: 2, lane: 0, glyph: 'database', label: L('注文データベース（Amazon RDS）', 'Order database (Amazon RDS)'), short: L('注文 DB\n（RDS）', 'Order DB\n(RDS)') },
    { id: 'writing', layer: 2, lane: 1, slot: 'record', unit: 'w' },
    { id: 'sending', layer: 2, lane: 2, slot: 'relay', unit: 's' },
    { id: 'queue', layer: 3, lane: 1, glyph: 'queue', label: L('Amazon SQS キュー', 'Amazon SQS queue'), short: L('SQS\nキュー', 'SQS\nqueue') },
    { id: 'checking', layer: 4, lane: 1, slot: 'receiver', unit: 'r' },
    { id: 'shipping', layer: 4, lane: 2, glyph: 'container', label: L('出荷サービス', 'Shipping service'), short: L('出荷\nサービス', 'Shipping\nservice') },
  ],
  links: [
    { from: 'writing', to: 'orders-db', style: 'aux' },
  ],
  slots: [
    {
      id: 'record',
      label: L('保存と通知の順序', 'Saving and notifying'),
      ask: L('注文の保存と通知を、どの順番で行いますか？', 'In what order do you save the order and notify?'),
      options: [
        {
          id: 'same-tx',
          name: L('注文と通知の内容を一緒に保存する', 'Save the order and the notification together'),
          short: L('一緒に\n保存', 'Save\nboth'),
          desc: L('注文の行と、送信待ちテーブルの通知の行を、1 つのトランザクションで書き込みます。', 'The order row and a notification row in an outbox table are written in one transaction.'),
          glyph: 'database',
          attrs: { cost: 1, ops: 1 },
          units: { w: 'active' },
        },
        {
          id: 'save-first',
          name: L('注文を保存してから通知を送る', 'Save the order, then send'),
          short: L('保存\n→ 送信', 'Save,\nthen send'),
          desc: L('注文のトランザクションが確定したら、アプリが SQS へ通知を送ります。', 'Once the order transaction has committed, the app sends the notification to SQS.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { w: 'active' },
        },
        {
          id: 'send-first',
          name: L('通知を送ってから注文を保存する', 'Send, then save the order'),
          short: L('送信\n→ 保存', 'Send,\nthen save'),
          desc: L('アプリが SQS へ通知を送り、受け付けられたら注文を保存します。', 'The app sends the notification to SQS and saves the order once SQS has accepted it.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { w: 'active' },
        },
      ],
    },
    {
      id: 'relay',
      label: L('通知の送り出し', 'Sending'),
      ask: L('送れなかった通知を、どう届けますか？', 'How do notifications that were not sent get delivered?'),
      options: [
        {
          id: 'in-request',
          name: L('アプリがその場で送り直す', 'The app retries on the spot'),
          short: L('その場で\n再試行', 'Retry on\nthe spot'),
          desc: L('注文のリクエストを処理する中で送ります。失敗したら、間隔を広げながら数回やり直します。', 'The app sends while it handles the order request. On failure it tries a few more times with growing intervals.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { s: 'active' },
        },
        {
          id: 'poller',
          name: L('別のプロセスが短い間隔で送る', 'A separate process sends at short intervals'),
          short: L('別プロセス\nで送信', 'Separate\nsender'),
          desc: L('データベースに残っている送信待ちの通知を数秒おきに読み、SQS が受け付けたら消します。', 'Every few seconds it reads the pending notifications left in the database and deletes those SQS has accepted.'),
          glyph: 'function',
          attrs: { cost: 1, ops: 1 },
          units: { s: 'active' },
        },
        {
          id: 'nightly',
          name: L('毎晩、注文と出荷を突き合わせる', 'Compare orders and shipments every night'),
          short: L('夜間の\n突き合わせ', 'Nightly\ncheck'),
          desc: L('通知はアプリがその場で送ります。夜間のバッチが注文と出荷を全件比べ、足りない通知を送ります。', 'The app sends on the spot. A nightly batch compares all orders and shipments and sends what is missing.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 1 },
          units: { s: 'active' },
        },
      ],
    },
    {
      id: 'receiver',
      label: L('出荷側の重複の確認', 'Duplicate check'),
      ask: L('同じ通知が 2 回届いたら、出荷側はどうしますか？', 'What does the shipping side do when a notification arrives twice?'),
      options: [
        {
          id: 'as-is',
          name: L('届いた通知をそのまま処理する', 'Process every notification'),
          short: L('確認なし', 'No check'),
          desc: L('通知が届くたびに、出荷を 1 件登録します。', 'One shipment is registered for each notification that arrives.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'bypass' },
        },
        {
          id: 'fifo',
          name: L('SQS FIFO キューの重複排除に任せる', 'Rely on SQS FIFO deduplication'),
          short: L('FIFO の\n重複排除', 'FIFO\ndedup'),
          desc: L('キューを FIFO にし、注文ごとに決まった重複排除 ID を付けて送ります。出荷側では確認しません。', 'The queue is FIFO, and each order is sent with its own deduplication ID. The shipping side does not check.'),
          glyph: 'queue',
          attrs: { managed: true, cost: 1, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'processed-ids',
          name: L('処理済みの通知の ID を記録する', 'Record the IDs already processed'),
          short: L('処理済み\nID を記録', 'Processed\nIDs'),
          desc: L('通知の ID を、出荷の登録と同じトランザクションで記録します。記録済みの ID なら何もしません。', 'The notification ID is recorded in the same transaction as the shipment. If the ID is already there, nothing is done.'),
          glyph: 'key',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文（受付から出荷まで）', 'Orders (from intake to shipping)'), path: ['shoppers', 'app', 'record', 'relay', 'queue', 'receiver', 'shipping'] },
    { id: 'intake', kind: 'request', label: L('注文の受付', 'Order intake'), path: ['shoppers', 'app', 'record'], base: 0, count: false },
    { id: 'again', kind: 'request', label: L('2 回目に届いた通知', 'Notifications arriving again'), path: ['queue', 'receiver', 'shipping'], base: 0, count: false },
  ],
  requirements: [
    {
      id: 'match',
      pillar: 'reliability',
      text: L('アプリが途中で落ちても、注文だけ、または通知だけが残ることがない', 'Never leave an order without its notification, or the reverse, when the app crashes'),
      check: { event: 'crash', slot: 'record' },
      pass: L('注文と通知の内容は、いつも両方そろって残りました。', 'The order and its notification were always kept together.'),
      fail: L('片方だけが残り、注文と出荷が食い違いました。', 'Only one of the two was kept, and orders and shipments no longer matched.'),
    },
    {
      id: 'deliver',
      pillar: 'performance',
      text: L('受け付けた注文の通知を、障害が直ってから数分以内に届ける', 'Deliver the notification of every order within minutes of recovery'),
      checks: [
        { event: 'crash', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
        { event: 'queue-down', flow: 'orders', step: 'overall', min: 0.999, maxLatency: 1 },
      ],
      pass: L('送れなかった通知も、障害が直るとすぐに届きました。', 'Notifications that could not be sent at first arrived soon after recovery.'),
      fail: L('出荷側に届かない通知や、大きく遅れた通知がありました。', 'Some notifications never reached the shipping side, or arrived far too late.'),
    },
    {
      id: 'intake',
      pillar: 'reliability',
      text: L('キューにつながらない間も、注文の受付を止めない', 'Keep taking orders while the queue cannot be reached'),
      check: { event: 'queue-down', flow: 'intake', step: 'overall', min: 0.999 },
      pass: L('キューの状態に関係なく、注文を受け付けました。', 'Orders were taken whatever the state of the queue.'),
      fail: L('キューにつながらない間、注文を受け付けられませんでした。', 'No order could be taken while the queue was out of reach.'),
    },
    {
      id: 'once',
      pillar: 'reliability',
      text: L('同じ通知が 2 回届いても、出荷は 1 回だけにする', 'Ship only once even when a notification arrives twice'),
      check: { event: 'again', slot: 'receiver' },
      pass: L('2 回目の通知を見分け、二重の出荷を防ぎました。', 'The second notification was recognised and nothing was shipped twice.'),
      fail: L('同じ注文が 2 回出荷されました。', 'The same order was shipped twice.'),
    },
  ],
  events: [
    {
      id: 'crash',
      icon: 'crash',
      title: L('処理の途中でアプリが落ちる', 'The app crashes halfway'),
      desc: L('注文アプリが、注文の保存と通知の間で異常終了しました。代わりのサーバーはすぐに起動しています。', 'The order app crashed between saving orders and sending notifications. Replacement servers started right away.'),
      rules: [
        {
          slot: 'record',
          when: { option: 'same-tx' },
          verdict: 'good',
          why: L(
            '注文の行と送信待ちの行は 1 つのトランザクションなので、両方が確定するか、両方が取り消されるかのどちらかです。アプリがどこで落ちても、片方だけが残ることはありません。',
            'The order row and the outbox row share one transaction, so either both are committed or both are rolled back. Wherever the app crashes, one is never left without the other.',
          ),
        },
        {
          slot: 'record',
          when: { all: [{ option: 'save-first' }, ON_NIGHTLY] },
          verdict: 'bad',
          why: L(
            '注文は確定しましたが、通知を送る前にアプリが落ちました。夜間の突き合わせで見つかるまで、出荷側はその注文を知りません。',
            'The order was committed, but the app crashed before it sent the notification. Until the nightly check finds it, the shipping side does not know about the order.',
          ),
        },
        {
          slot: 'record',
          when: { option: 'save-first' },
          verdict: 'bad',
          impact: { pass: { orders: 0.6 }, badge: L('通知が消えた', 'Not sent') },
          why: L(
            '注文は確定しましたが、通知を送る前にアプリが落ちました。送るはずだった通知はどこにも保存されていないため、再起動したアプリにも送り漏れがわかりません。',
            'The order was committed, but the app crashed before it sent the notification. The notification was not stored anywhere, so even the restarted app cannot tell that one is missing.',
          ),
        },
        {
          slot: 'record',
          verdict: 'bad',
          impact: { pass: { orders: 0.6 }, sink: { orders: 'shipping' }, badge: L('注文が残らない', 'Not saved') },
          why: L(
            '通知は SQS に入りましたが、注文を保存する前にアプリが落ちました。送った通知はデータベースの外にあり、ロールバックでは取り消せないため、存在しない注文の出荷が始まりました。',
            'The notification was in SQS, but the app crashed before it saved the order. A sent notification lives outside the database and a rollback cannot take it back, so shipping started on an order that does not exist.',
          ),
        },
        {
          slot: 'relay',
          when: { all: [{ option: 'in-request' }, ON_OUTBOX] },
          verdict: 'bad',
          impact: { pass: { orders: 0.6 }, badge: L('送り手がいない', 'No sender') },
          why: L(
            '送信待ちの行は残りましたが、それを送る処理がありません。送り直しは注文のリクエスト処理の中だけで行われ、その処理はアプリと一緒に消えました。',
            'The outbox row is still there, but nothing sends it. Retries happen only while the order request is being handled, and that request died with the app.',
          ),
        },
        { slot: 'relay', when: { option: 'in-request' } },
        {
          slot: 'relay',
          when: { all: [{ option: 'nightly' }, ON_SEND_FIRST] },
          verdict: 'warn',
          why: L(
            '夜間の突き合わせで、注文のない出荷が見つかりました。ただし、商品はもう発送されているかもしれません。',
            'The nightly check found a shipment without an order. By then the goods may already have left.',
          ),
        },
        {
          slot: 'relay',
          when: { option: 'nightly' },
          verdict: 'bad',
          impact: { pass: { orders: 0.6 }, stop: { orders: 'queue' }, latency: { orders: 3 }, badge: L('夜まで待つ', 'Waits for night') },
          why: L(
            '漏れた通知は夜間の突き合わせで見つかりますが、それまで出荷は始まりません。数分以内に届けるという条件に合いません。',
            'The nightly check does find the missing notifications, but shipping waits until then. That misses the target of a few minutes.',
          ),
        },
        {
          slot: 'relay',
          when: ON_OUTBOX,
          verdict: 'good',
          impact: { latency: { orders: 1 } },
          why: L(
            '別のプロセスはアプリから独立して動くので、アプリが落ちても、確定した送信待ちの行を読んで送りました。確定していない行は読まないため、取り消された注文の通知は送られません。',
            'The separate process runs independently of the app, so it read the committed outbox rows and sent them despite the crash. It sees only committed rows, so nothing is sent for an order that was rolled back.',
          ),
        },
        {
          slot: 'relay',
          verdict: 'warn',
          units: { s: 'bypass' },
          badge: L('送る行がない', 'Nothing to send'),
          why: L(
            '別のプロセスは動いていますが、通知がデータベースに保存されていないので、送るものを見つけられません。',
            'The separate process is running, but the notifications are not stored in the database, so it finds nothing to send.',
          ),
        },
      ],
    },
    {
      id: 'queue-down',
      icon: 'outage',
      title: L('キューに 20 分間つながらない', 'The queue is out of reach for 20 minutes'),
      desc: L('ネットワークの設定ミスで、注文側から SQS に 20 分間つながらなくなりました。その間も注文は入ってきます。', 'A network misconfiguration cut the order side off from SQS for 20 minutes. Orders kept coming in.'),
      load: { intake: 1 },
      rules: [
        { slot: 'receiver', impact: { nodes: { queue: 'down' } } },
        {
          slot: 'record',
          when: { option: 'same-tx' },
          verdict: 'good',
          why: L(
            '注文と送信待ちの行はどちらもデータベースに書くだけなので、キューにつながらなくても注文を受け付けられました。',
            'Both the order and the outbox row are written only to the database, so orders could be taken without the queue.',
          ),
        },
        {
          slot: 'record',
          when: { option: 'send-first' },
          verdict: 'bad',
          impact: { pass: { orders: 0, intake: 0 }, badge: L('受付が停止', 'Intake stopped') },
          why: L(
            '通知を送れないと注文の保存へ進めません。キューにつながらない間、注文の受付も一緒に止まりました。',
            'Without sending the notification, the app cannot go on to save the order. Order intake stopped together with the queue.',
          ),
        },
        {
          slot: 'record',
          when: { all: [{ option: 'save-first' }, { slot: 'relay', option: 'poller' }] },
          verdict: 'bad',
          impact: { pass: { orders: 0 }, badge: L('通知が消えた', 'Not sent') },
          why: L(
            '注文は保存できましたが、通知の送信に失敗しました。通知の内容が保存されていないため、あとから送り直せません。',
            'The orders were saved, but sending the notifications failed. Their content was not stored, so they cannot be sent later.',
          ),
        },
        {
          slot: 'relay',
          when: { all: [{ option: 'poller' }, ON_OUTBOX] },
          verdict: 'good',
          impact: { pass: { orders: 0 }, stop: { orders: 'queue' }, latency: { orders: 1 }, badge: L('送信待ち', 'Pending') },
          settled: { badge: L('まとめて送信', 'Catching up') },
          why: L(
            'SQS が受け付けたことを確かめてから行を消すので、送れない間は通知がテーブルに残りました。つながるようになると、残っていた通知をまとめて送りました。',
            'A row is deleted only after SQS has accepted it, so the notifications stayed in the table while they could not be sent. Once the queue was back, the waiting ones were sent.',
          ),
        },
        { slot: 'relay', when: ON_SEND_FIRST },
        { slot: 'relay', when: { option: 'poller' }, units: { s: 'bypass' }, badge: L('送る行がない', 'Nothing to send') },
        {
          slot: 'relay',
          when: { option: 'nightly' },
          verdict: 'bad',
          impact: { pass: { orders: 0 }, stop: { orders: 'queue' }, latency: { orders: 3 }, badge: L('夜まで待つ', 'Waits for night') },
          why: L(
            'キューが直っても、送れなかった通知に気づくのは夜間の突き合わせです。当日の出荷には間に合いません。',
            'Even after the queue is back, only the nightly check notices what was not sent. That is too late for same-day shipping.',
          ),
        },
        {
          slot: 'relay',
          when: ON_SAVE_FIRST,
          verdict: 'bad',
          impact: { pass: { orders: 0 }, badge: L('再試行が終了', 'Gave up') },
          why: L(
            '再試行が役に立つのは、短い時間で直る一時的なエラーです。数回の再試行は 20 分の停止を越えられず、保存されていない通知はそのまま失われました。',
            'Retries help with errors that clear up quickly. A few retries cannot outlast a 20-minute outage, and the notifications, stored nowhere, were lost.',
          ),
        },
        {
          slot: 'relay',
          verdict: 'bad',
          impact: { pass: { orders: 0 }, badge: L('再試行が終了', 'Gave up') },
          why: L(
            '再試行が役に立つのは、短い時間で直る一時的なエラーです。数回の再試行は 20 分の停止を越えられず、送信待ちの行は残っても、あとから送る処理がありません。',
            'Retries help with errors that clear up quickly. A few retries cannot outlast a 20-minute outage, and although the outbox rows remain, nothing sends them later.',
          ),
        },
      ],
    },
    {
      id: 'again',
      icon: 'transfer',
      title: L('同じ通知がもう一度届く', 'The same notification arrives again'),
      desc: L('出荷サービスが、出荷を登録したあと、通知をキューから削除する前に異常終了しました。', 'The shipping service crashed after it registered a shipment but before it deleted the notification from the queue.'),
      load: { again: 0.5 },
      rules: [
        {
          slot: 'receiver',
          when: { option: 'processed-ids' },
          verdict: 'good',
          pass: { again: 0 },
          stop: { again: 'hit' },
          badge: L('処理済み', 'Already done'),
          why: L(
            '記録してある ID と同じなので、処理済みだとわかり、何もせずに終わりました。受け手をこのようにべき等にしておけば、送る側が同じ通知を送り直しても安全です。',
            'The ID was already on record, so the notification was known to be done and nothing more happened. With an idempotent receiver like this, the sending side can safely send the same notification again too.',
          ),
        },
        {
          slot: 'receiver',
          when: { option: 'fifo' },
          verdict: 'bad',
          pass: { again: 0 },
          sink: { again: 'shipping' },
          why: L(
            'FIFO キューの重複排除が防ぐのは、同じ重複排除 ID のメッセージが 5 分以内にもう一度送られたときの重複です。受信したあと削除しなかったメッセージは、可視性タイムアウトが過ぎると再び受信でき、2 回処理されます。',
            'FIFO deduplication stops a message with the same deduplication ID that is sent again within five minutes. A message that was received but not deleted can be received again after the visibility timeout, and it gets processed twice.',
          ),
        },
        {
          slot: 'receiver',
          verdict: 'bad',
          pass: { again: 0 },
          sink: { again: 'shipping' },
          why: L(
            '削除されなかったメッセージは、可視性タイムアウトが過ぎると再び受信できるようになります。同じ注文の出荷が、もう 1 件登録されました。SQS を使うときは、同じメッセージが 2 回届いても困らない処理にしておきます。',
            'A message that is not deleted can be received again once the visibility timeout has passed. A second shipment was registered for the same order. With SQS, processing should be safe even when the same message arrives twice.',
          ),
        },
      ],
    },
  ],
  solution: { record: 'same-tx', relay: 'poller', receiver: 'processed-ids' },
  traps: [
    { pick: { record: 'save-first' }, fails: 'match' },
    { pick: { record: 'send-first' }, fails: 'match' },
    { pick: { record: 'send-first' }, fails: 'intake' },
    { pick: { relay: 'in-request' }, fails: 'deliver' },
    { pick: { relay: 'nightly' }, fails: 'deliver' },
    { pick: { receiver: 'fifo' }, fails: 'once' },
    { pick: { receiver: 'as-is' }, fails: 'once' },
  ],
  learnMore: [
    {
      title: L('Amazon SQS での停止復旧シナリオ', 'Outage recovery scenarios in Amazon SQS'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/designing-for-outage-recovery-scenarios.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/designing-for-outage-recovery-scenarios.html'),
    },
    {
      title: L('Amazon SQS の少なくとも 1 回の配信', 'Amazon SQS at-least-once delivery'),
      url: L('https://docs.aws.amazon.com/ja_jp/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html', 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html'),
    },
    {
      title: L('REL04-BP04 変更操作をべき等にする', 'REL04-BP04 Make mutating operations idempotent'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html'),
    },
  ],
};
