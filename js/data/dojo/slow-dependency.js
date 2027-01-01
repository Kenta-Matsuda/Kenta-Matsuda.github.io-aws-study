/** Living with a slow external service: fail fast, retry carefully, charge once. Format: docs/issues/architecture-dojo.md */
import { L, USERS } from './shared.js';

const SD_TO_PROVIDER = { nodes: { provider: 'overload' } };

export const scenario = {
  id: 'slow-dependency',
  genre: 'resilience',
  level: 'associate',
  exams: ['dva-c03', 'sap-c03', 'dop-c02'],
  title: L('外部の決済サービスが遅い日', 'The day the external payment service is slow'),
  brief: L(
    'EC サイトの注文サーバーが、外部の決済サービスを同期で呼び出しています。相手の不調は数時間続くことがあり、そのたびに商品の閲覧まで止まります。不調の間は、注文だけ受け付けて「支払いの結果はあとで連絡します」と返しても構いません。相手が遅くてもサイトを止めず、二重に請求しない構成を選んでください。',
    'The order servers of an online shop call an external payment service synchronously. Its bad spells can last for hours, and each time even product browsing stops. During a bad spell it is fine to take the order and answer "we will confirm the payment later". Choose a design that keeps the shop up when the other side is slow and never charges twice.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS 規範ガイダンス（クラウド設計パターン）', 'AWS Prescriptive Guidance (cloud design patterns)'),
    title: L('サーキットブレーカーパターン', 'Circuit breaker pattern'),
    url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html'),
    note: L(
      '失敗やタイムアウトが続く相手への呼び出しを止め、回復を確かめてから戻す考え方をもとにしました。再試行とべき等性は AWS Well-Architected フレームワークの推奨によります。代わりの応答、出来事、数値は当サイトの創作です。',
      'Based on the idea of no longer calling a service that keeps failing or timing out, and going back to it once it has recovered. Retries and idempotency follow the AWS Well-Architected Framework. The fallback answer, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'shop', kind: 'plain', label: L('自社のシステム', 'Our system'), short: L('自社', 'Ours'), layers: [1, 2], lanes: [0, 2] },
    { id: 'outside', kind: 'plain', label: L('外部の会社', 'External company'), short: L('外部', 'External'), layers: [3, 3], lanes: [1, 1] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'srv-1', layer: 1, lane: 1, slot: 'guard', unit: 's1', zone: 'shop' },
    { id: 'srv-2', layer: 1, lane: 2, slot: 'guard', unit: 's2', zone: 'shop' },
    { id: 'catalog', layer: 2, lane: 0, glyph: 'database', label: L('商品 DB', 'Product DB'), zone: 'shop' },
    { id: 'retry-node', layer: 2, lane: 1, slot: 'retry', unit: 'r', zone: 'shop' },
    { id: 'dup-node', layer: 2, lane: 2, slot: 'dup', unit: 'k', zone: 'shop' },
    { id: 'provider', layer: 3, lane: 1, glyph: 'gateway', label: L('決済サービス', 'Payment service'), short: L('決済\nサービス', 'Payment\nservice'), zone: 'outside' },
    { id: 'later', layer: 3, lane: 2, glyph: 'queue', label: L('あとで決済する注文', 'Orders to be paid later'), short: L('あとで\n決済', 'Pay\nlater'), state: 'idle' },
  ],
  links: [
    { from: 'dup-node', to: 'retry-node', style: 'aux' },
  ],
  slots: [
    {
      id: 'guard',
      label: L('注文サーバー', 'Order servers'),
      ask: L('決済サービスの応答が遅いとき、注文サーバーはどうしますか？', 'What do the order servers do when the payment service is slow?'),
      options: [
        {
          id: 'wait-longer',
          name: L('タイムアウトを延ばして待つ', 'Raise the timeout and wait'),
          short: L('サーバー\n（長く待つ）', 'Servers\n(wait)'),
          desc: L('応答を待つ上限を 3 秒から 60 秒に延ばし、遅れて届く応答も受け取れるようにします。', 'The limit for an answer goes from 3 to 60 seconds, so that late answers are still received.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 0 },
          units: { s1: 'active' },
        },
        {
          id: 'breaker',
          name: L('失敗が続いたら呼び出しを止める', 'Stop calling after repeated failures'),
          short: L('サーバー\n（呼出停止）', 'Servers\n(stop calls)'),
          desc: L('失敗が一定数を超えたら、しばらく決済サービスを呼ばず、注文を受け付けて「あとで連絡します」と返します。ときどき試しに呼び、成功したら元に戻します。', 'Past a number of failures, the servers stop calling the service for a while, take the order and answer "we will confirm later". They try a call now and then and go back to normal when one succeeds.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 1 },
          units: { s1: 'active' },
        },
        {
          id: 'scale-out',
          name: L('Auto Scaling で台数を増やす', 'Add servers with Auto Scaling'),
          short: L('サーバー\n（増やす）', 'Servers\n(scale out)'),
          desc: L('応答待ちの要求が増えたら、注文サーバーの台数を増やして受け入れます。', 'When more requests are waiting for an answer, servers are added to take them in.'),
          glyph: 'compute',
          attrs: { autoScaling: true, cost: 3, ops: 0 },
          units: { s1: 'active', s2: 'active' },
        },
      ],
    },
    {
      id: 'retry',
      label: L('再試行', 'Retries'),
      ask: L('決済の呼び出しが失敗したら、どう再試行しますか？', 'How do you retry a payment call that fails?'),
      options: [
        {
          id: 'at-once',
          name: L('失敗したら、すぐに 3 回まで送り直す', 'Resend at once, up to three times'),
          short: L('すぐに\n3 回', '3 times,\nat once'),
          desc: L('注文サーバーが、間をおかずに 3 回まで再試行します。', 'The order server retries up to three times without a pause.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'every-layer',
          name: L('画面、注文サーバー、決済ライブラリで 3 回ずつ', 'Three times each in the page, the server and the payment library'),
          short: L('3 つの層で\n再試行', 'Retry in\n3 layers'),
          desc: L('どこで失敗しても取り戻せるように、3 つの層がそれぞれ間隔を延ばしながら 3 回まで再試行します。', 'Each of the three layers retries up to three times with growing intervals, so that a failure anywhere can be recovered.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'spread-out',
          name: L('注文サーバーだけで、間隔を変えて 3 回まで', 'In the order server only, at varying intervals, up to three times'),
          short: L('間隔を変え\n3 回まで', 'Varied\nintervals'),
          desc: L('再試行のたびに待ち時間の上限を倍に延ばし、その範囲からランダムに選んだ時間だけ待ちます。', 'The maximum wait doubles with each retry, and the actual wait is picked at random within it.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'dup',
      label: L('二重請求の防ぎ方', 'Avoiding double charges'),
      ask: L('同じ注文の支払いを 2 回送ってしまったとき、どう見分けますか？', 'If the payment of one order is sent twice, how is that noticed?'),
      options: [
        {
          id: 'per-order',
          name: L('注文ごとに作ったキーを、毎回同じ値で送る', 'One key per order, the same value every time'),
          short: L('注文ごとの\nキー', 'Key per\norder'),
          desc: L('注文を受けたときにキーを 1 つ作って保存し、その注文の支払いには必ずそのキーを付けます。決済サービスは、同じキーの支払いを 1 回だけ実行します。', 'A key is created and stored when the order comes in, and every payment call for that order carries it. The payment service carries out payments with the same key only once.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'per-call',
          name: L('送信のたびに新しいキーを作って送る', 'A new key for every call'),
          short: L('送信ごとの\nキー', 'Key per\ncall'),
          desc: L('支払いを送る直前に、重ならない値（UUID）のキーを作って付けます。決済サービスは、同じキーの支払いを 1 回だけ実行します。', 'Right before each call, a unique value (UUID) is created as the key. The payment service carries out payments with the same key only once.'),
          glyph: 'key',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'by-time',
          name: L('同じ利用者と金額の支払いが 1 分以内なら重複とみなす', 'Same user and amount within a minute counts as a duplicate'),
          short: L('金額と\n時刻', 'Amount\nand time'),
          desc: L('注文サーバーが支払いの記録を調べ、利用者と金額が同じで 1 分以内のものは送りません。', 'The order server checks its payment records and does not send one with the same user and amount within a minute.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'none',
          name: L('見分けずに送る', 'Send without checking'),
          short: L('何も\nしない', 'Nothing'),
          desc: L('失敗した支払いは済んでいないものとして、そのまま送り直します。', 'A failed payment is taken as not done and simply sent again.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { k: 'bypass' },
        },
      ],
    },
  ],
  flows: [
    { id: 'orders', kind: 'request', label: L('注文', 'Orders'), path: ['users', 'guard', 'retry', 'provider'] },
    { id: 'browse', kind: 'request', label: L('商品の閲覧', 'Browsing'), path: ['users', 'guard', 'catalog'] },
  ],
  requirements: [
    {
      id: 'slow',
      pillar: 'reliability',
      text: L('決済サービスの不調が続いても、商品の閲覧と注文の受け付けを続ける', 'Keep browsing and order taking up while the payment service has a long bad spell'),
      checks: [
        { event: 'slow', flow: 'browse', min: 0.99, maxLatency: 0 },
        { event: 'slow', flow: 'orders', min: 0.99, maxLatency: 0 },
      ],
      pass: L('決済サービスが遅い間も、閲覧と注文の受け付けは普段の速さで続きました。', 'Browsing and order taking went on at normal speed while the payment service was slow.'),
      fail: L('決済サービスの遅さが、サイト全体の遅さと失敗になりました。', 'The slowness of the payment service became slowness and failures across the shop.'),
    },
    {
      id: 'blip',
      pillar: 'performance',
      text: L('短い過負荷のとき、再試行で決済サービスをさらに詰まらせない', 'Do not jam the payment service further with retries during a short overload'),
      check: { event: 'blip', flow: 'orders', min: 0.99 },
      pass: L('再試行が分散し、決済サービスが立ち直る間に支払いが通りました。', 'The retries were spread out, and payments went through as the service recovered.'),
      fail: L('再試行が負荷を増やし、決済サービスの過負荷が長引きました。', 'The retries added load and prolonged the overload of the payment service.'),
    },
    {
      id: 'once',
      pillar: 'reliability',
      text: L('応答が失われても、1 つの注文に 2 回請求しない', 'Never charge an order twice, even when an answer is lost'),
      check: { event: 'blip', slot: 'dup' },
      pass: L('送り直した支払いは同じものと見なされ、請求は 1 回だけでした。', 'The repeated payment was recognized as the same one, and the customer was charged once.'),
      fail: L('1 つの注文に 2 回請求するか、正しい支払いを止めてしまう方法です。', 'This method can charge an order twice or block a genuine payment.'),
    },
  ],
  events: [
    {
      id: 'slow',
      icon: 'idle',
      title: L('決済サービスの応答が極端に遅くなる', 'The payment service becomes extremely slow'),
      desc: L('普段は 1 秒以内の応答が、30 秒以上かかるようになりました。この状態が 3 時間続きます。', 'Answers that normally take under a second now take more than 30 seconds. This goes on for three hours.'),
      rules: [
        {
          slot: 'guard',
          when: { option: 'wait-longer' },
          verdict: 'bad',
          pass: { orders: 0.2, browse: 0.3 },
          latency: 3,
          units: { s1: 'overload' },
          ...SD_TO_PROVIDER,
          why: L(
            '応答を待つ間、注文サーバーのスレッドや接続はふさがったままです。タイムアウトを延ばすほど長くふさがり、決済と関係のない商品の閲覧まで処理できなくなりました。',
            'While a server waits for an answer, its threads and connections stay occupied. The longer the timeout, the longer they are held, until even browsing, which needs no payment, could not be served.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'scale-out' },
          verdict: 'bad',
          impact: { pass: { orders: 0.5, browse: 0.7 }, latency: 2, units: { s1: 'overload' } },
          settled: { pass: { orders: 0.3, browse: 0.5 }, latency: 3, units: { s1: 'overload', s2: 'overload' } },
          ...SD_TO_PROVIDER,
          why: L(
            '遅いのは相手側なので、台数を増やしても応答は速くなりません。追加したサーバーも、同じように応答待ちでふさがっていきました。費用が増え、遅い相手への呼び出しも増えます。',
            'The slow part is the other side, so more servers do not make answers faster. The added ones filled up with waiting requests just the same. You pay more and send even more calls to a service that is already slow.',
          ),
        },
        {
          slot: 'guard',
          verdict: 'good',
          impact: { pass: { orders: 0.9 }, latency: 1, badge: L('失敗を数える', 'Counting failures') },
          settled: { pass: { orders: 0 }, stop: { orders: 'queue' }, sink: { orders: 'later' }, badge: L('呼び出しを停止', 'Calls stopped') },
          nodes: { provider: 'overload', later: 'ok' },
          why: L(
            'サーキットブレーカーです。失敗が続いた相手を呼ばずにすぐ応答するので、サーバーが応答待ちでふさがりません。注文は受け付けておき、あとで決済します。試しの呼び出しが成功すると、通常の流れに戻ります。',
            'This is a circuit breaker. The servers answer at once without calling a service that keeps failing, so they are not tied up waiting. Orders are taken and paid later. When a trial call succeeds, the normal flow resumes.',
          ),
        },
      ],
    },
    {
      id: 'blip',
      icon: 'surge',
      title: L('決済サービスが短い過負荷に', 'A short overload at the payment service'),
      desc: L('決済サービスが数秒間だけ過負荷になり、多くの支払いが同時に失敗しました。呼び出しを止めるほど長くは続きません。中には、支払いが済んだのに応答だけが失われたものもあります。', 'The payment service was overloaded for a few seconds and many payments failed at the same moment. It is too short to stop calling altogether. In some cases the payment went through and only the answer was lost.'),
      rules: [
        {
          slot: 'retry',
          when: { option: 'at-once' },
          verdict: 'bad',
          pass: { orders: 0.5 },
          ...SD_TO_PROVIDER,
          why: L(
            '同時に失敗した支払いが、間をおかずに一斉に送り直されました。過負荷の相手にさらに負荷をかけ、3 回の再試行も過負荷のうちに使い切っています。',
            'Payments that failed together were all sent again together, without a pause. That put more load on an overloaded service, and the three retries were used up before it could recover.',
          ),
        },
        {
          slot: 'retry',
          when: { option: 'every-layer' },
          verdict: 'bad',
          pass: { orders: 0.3 },
          ...SD_TO_PROVIDER,
          why: L(
            '層ごとの再試行は足し算ではなく掛け算で増えます。1 件の支払いが何十回もの呼び出しになり、間隔を延ばしていても、過負荷が長引きました（リトライストーム）。再試行する層は 1 つに決めます。',
            'Retries in several layers multiply rather than add up. One payment turned into dozens of calls and prolonged the overload, growing intervals or not (a retry storm). Choose a single layer that retries.',
          ),
        },
        {
          slot: 'retry',
          verdict: 'good',
          impact: { pass: { orders: 0.85 }, latency: 1, badge: L('間隔をあけて再試行', 'Retrying later') },
          why: L(
            '間隔を延ばし（エクスポネンシャルバックオフ）、ばらつきを加え（ジッター）、回数に上限を設けた再試行です。送り直しが同じ瞬間に集まらず、相手が立ち直る時間ができました。1 つの層だけで行うので、回数も膨らみません。',
            'These retries wait longer each time (exponential backoff), vary the wait (jitter) and have a limit. They do not pile up at the same moment, which gave the service time to recover. Only one layer retries, so the number of calls stays small.',
          ),
        },
        {
          slot: 'dup',
          when: { option: 'none' },
          verdict: 'bad',
          why: L(
            'タイムアウトやエラーは、支払いが実行されなかった証拠ではありません。応答だけが失われた支払いを送り直したため、同じ注文に 2 回請求しました。',
            'A timeout or an error does not prove that the payment was not made. Payments whose answer was lost were sent again, and the same order was charged twice.',
          ),
        },
        {
          slot: 'dup',
          when: { option: 'by-time' },
          verdict: 'bad',
          why: L(
            '金額と時刻だけでは、送り直しと、同じ人が続けて出した別の注文を区別できません。正しい支払いを止めるおそれがあり、1 分を過ぎて送り直した支払いは二重に請求されます。',
            'Amount and time cannot tell a repeat from a second order by the same person. A genuine payment may be blocked, and a repeat sent after more than a minute is charged again.',
          ),
        },
        {
          slot: 'dup',
          when: { option: 'per-call' },
          verdict: 'bad',
          why: L(
            '送り直すたびにキーが変わるので、決済サービスには別の支払いに見えます。キーは「1 回だけにしたい操作」の単位で作り、再試行でも同じ値を使います。',
            'The key changes with every resend, so the payment service sees a different payment. Create the key for the operation that must happen once, and use the same value in every retry.',
          ),
        },
        {
          slot: 'dup',
          verdict: 'good',
          why: L(
            '再試行でも同じキーが届くので、決済サービスは済んだ支払いだと判断し、もう一度請求しませんでした。同じ要求を何度送っても結果が 1 回分になる性質を、べき等性と呼びます。再試行の前提になる性質です。',
            'The same key arrives with every retry, so the payment service knew the payment was already done and did not charge again. Getting the effect of one request however often it is sent is called idempotency. Retries depend on it.',
          ),
        },
      ],
    },
  ],
  solution: { guard: 'breaker', retry: 'spread-out', dup: 'per-order' },
  traps: [
    { pick: { guard: 'wait-longer' }, fails: 'slow' },
    { pick: { guard: 'scale-out' }, fails: 'slow' },
    { pick: { retry: 'at-once' }, fails: 'blip' },
    { pick: { retry: 'every-layer' }, fails: 'blip' },
    { pick: { dup: 'per-call' }, fails: 'once' },
    { pick: { dup: 'by-time' }, fails: 'once' },
    { pick: { dup: 'none' }, fails: 'once' },
  ],
  learnMore: [
    {
      title: L('REL05-BP03 再試行呼び出しを制御および制限する', 'REL05-BP03 Control and limit retry calls'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_mitigate_interaction_failure_limit_retries.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_limit_retries.html'),
    },
    {
      title: L('REL04-BP04 変更操作をべき等にする', 'REL04-BP04 Make mutating operations idempotent'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_prevent_interaction_failure_idempotent.html'),
    },
    {
      title: L('REL05-BP01 グレースフルデグラデーションを実装する', 'REL05-BP01 Implement graceful degradation'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/framework/rel_mitigate_interaction_failure_graceful_degradation.html', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_mitigate_interaction_failure_graceful_degradation.html'),
    },
  ],
};
