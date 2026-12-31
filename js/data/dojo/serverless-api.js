/** Serverless API: pay per use, scale with requests. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B, USERS } from './shared.js';

const REGIONAL = {
  label: L('リージョンのサービス（複数の AZ での運用は AWS が担当）', 'Regional services (AWS runs them across AZs)'),
  short: L('リージョンのサービス', 'Regional services'),
};

const BADGE_PAY_PER_USE = L('従量課金', 'Pay per use');
const BADGE_FIXED_COST = L('固定費が発生', 'Fixed cost');

export const scenario = {
  id: 'serverless-api',
  genre: 'app',
  level: 'associate',
  exams: ['dva-c03', 'saa-c03', 'clf-c02'],
  title: L('使われた分だけ払う API', 'An API you pay for only when it is used'),
  brief: L(
    '社内向けの小さな API を新しく作ります。普段のリクエストは少なく、深夜はほぼゼロですが、月次の締め日には一気に 10 倍に増えます。サーバーの管理は最小限にし、使われていない時間のコストを抑え、急増にも AZ の障害にも耐える構成を選んでください。',
    'You are building a small internal API. Traffic is light, close to zero at night, and jumps ten-fold on the monthly closing day. Choose a design with as little server management as possible that costs little while unused and copes with both the surge and an AZ outage.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Well-Architected サーバーレスアプリケーションレンズ（英語）', 'AWS Well-Architected Serverless Applications Lens'),
    title: L('RESTful microservices', 'RESTful microservices'),
    url: L('https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/restful-microservices.html', 'https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/restful-microservices.html'),
    note: L('API Gateway、Lambda、DynamoDB を組み合わせた参照アーキテクチャをもとにしました。ほかの選択肢、出来事、数値は当サイトで加えたものです。', 'Based on the reference architecture that combines API Gateway, Lambda and DynamoDB. The other options, the events and the numbers are ours.'),
  },
  layers: 4,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [1, 3], lanes: [0, 0] },
    { id: 'regional', kind: 'plain', ...REGIONAL, layers: [1, 3], lanes: [1, 1] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [1, 3], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'users', layer: 0, lane: 1, glyph: 'users', label: USERS },
    { id: 'front-r', layer: 1, lane: 1, slot: 'front', unit: 'r', zone: 'regional' },
    { id: 'front-a', layer: 1, lane: 0, slot: 'front', unit: 'a', zone: 'az-a' },
    { id: 'fn-r', layer: 2, lane: 1, slot: 'compute', unit: 'r', zone: 'regional' },
    { id: 'cmp-a', layer: 2, lane: 0, slot: 'compute', unit: 'a', zone: 'az-a' },
    { id: 'cmp-b', layer: 2, lane: 2, slot: 'compute', unit: 'b', zone: 'az-b' },
    { id: 'data-r', layer: 3, lane: 1, slot: 'data', unit: 'r', zone: 'regional' },
    { id: 'data-a', layer: 3, lane: 0, slot: 'data', unit: 'a', zone: 'az-a' },
  ],
  slots: [
    {
      id: 'front',
      label: L('API の入口', 'API front door'),
      ask: L('API のリクエストをどこで受けますか？', 'What receives the API requests?'),
      options: [
        {
          id: 'apigw',
          name: L('Amazon API Gateway', 'Amazon API Gateway'),
          short: L('API\nGateway', 'API\nGateway'),
          desc: L('API の公開・認可・スロットリングを担うマネージドサービスです。サーバーの管理は不要で、料金は受け取った API 呼び出しに応じてかかります。', 'A managed service that publishes, authorizes and throttles APIs. No servers to manage; you pay for the API calls it receives.'),
          glyph: 'gateway',
          attrs: { serverless: true, managed: true, multiAz: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'alb',
          name: L('Application Load Balancer', 'Application Load Balancer'),
          short: L('ALB', 'ALB'),
          desc: L('リクエストをバックエンドへ振り分けるロードバランサーです。Lambda 関数をターゲットにすることもできます。稼働している時間に対して料金がかかります。', 'A load balancer that distributes requests to the backend. It can also target Lambda functions. It is charged for the time it runs.'),
          glyph: 'lb',
          attrs: { managed: true, multiAz: true, cost: 1, ops: 0, idleCost: 1 },
          units: { r: 'active' },
        },
        {
          id: 'ec2-proxy',
          name: L('EC2 上のリバースプロキシ（1 台）', 'Reverse proxy on one EC2 instance'),
          short: L('EC2\nプロキシ', 'EC2\nproxy'),
          desc: L('EC2 インスタンスにプロキシソフトウェアを入れて、自分で運用します。', 'Proxy software that you install and run yourself on an EC2 instance.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 2, idleCost: 1 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'compute',
      label: L('処理の実行基盤', 'Compute'),
      ask: L('API の処理をどこで実行しますか？', 'Where does the API code run?'),
      options: [
        {
          id: 'lambda',
          name: L('AWS Lambda', 'AWS Lambda'),
          short: L('Lambda', 'Lambda'),
          desc: L('リクエストが来たときだけコードを実行します。サーバーの管理は不要で、料金はリクエスト数と実行時間に対してかかります。', 'Runs your code only when a request arrives. No servers to manage; you pay per request and for execution time.'),
          glyph: 'function',
          attrs: { serverless: true, autoScaling: true, multiAz: true, managed: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'fargate',
          name: L('Amazon ECS（AWS Fargate）で常時 2 タスク', 'Amazon ECS on AWS Fargate, two tasks always on'),
          short: L('Fargate\nタスク', 'Fargate\ntask'),
          desc: L('コンテナを 2 つの AZ で常時動かし、負荷に応じてタスク数を増減します。サーバーの管理は不要ですが、コンテナイメージの保守は必要です。', 'Containers run in two AZs all the time and the task count follows the load. No servers to manage, but the container image is yours to maintain.'),
          glyph: 'container',
          attrs: { autoScaling: true, multiAz: true, selfHealing: true, managed: true, cost: 2, ops: 1, idleCost: 2 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'ec2-asg',
          name: L('EC2 Auto Scaling グループ（2 つの AZ）', 'EC2 Auto Scaling group (two AZs)'),
          short: L('Auto Scaling\n（EC2）', 'Auto Scaling\n(EC2)'),
          desc: L('EC2 インスタンスを 2 つの AZ で常時動かし、負荷に応じて台数を増減します。OS のパッチ適用は自分で行います。', 'EC2 instances run in two AZs all the time and the count follows the load. Patching the OS is your job.'),
          glyph: 'compute',
          attrs: { autoScaling: true, multiAz: true, selfHealing: true, cost: 2, ops: 2, idleCost: 2 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'ec2-one',
          name: L('EC2 インスタンス 1 台', 'One EC2 instance'),
          short: L('EC2 × 1', 'EC2 × 1'),
          desc: L('小さなインスタンスを 1 台だけ常時起動します。', 'A single small instance that runs all the time.'),
          glyph: 'compute',
          attrs: { cost: 1, ops: 2, idleCost: 1 },
          units: { a: 'active' },
        },
      ],
    },
    {
      id: 'data',
      label: L('データストア', 'Data store'),
      ask: L('データをどこに保存しますか？', 'Where is the data stored?'),
      options: [
        {
          id: 'ddb-ondemand',
          name: L('Amazon DynamoDB（オンデマンドモード）', 'Amazon DynamoDB (on-demand mode)'),
          short: L('DynamoDB\nオンデマンド', 'DynamoDB\non-demand'),
          desc: L('読み書きの容量を事前に指定しません。料金は実際に行った読み書きのリクエストに対してかかります。', 'No read or write capacity to specify in advance. You pay for the read and write requests you actually make.'),
          glyph: 'database',
          attrs: { serverless: true, autoScaling: true, multiAz: true, managed: true, cost: 1, ops: 0, idleCost: 0 },
          units: { r: 'active' },
        },
        {
          id: 'ddb-provisioned',
          name: L('Amazon DynamoDB（プロビジョンドモード・容量固定）', 'Amazon DynamoDB (provisioned mode, fixed capacity)'),
          short: L('DynamoDB\n容量固定', 'DynamoDB\nfixed capacity'),
          desc: L('平常時に合わせた読み書きの容量を固定で指定します（Auto Scaling は設定しません）。', 'Read and write capacity is fixed at the level of a normal day (auto scaling is not configured).'),
          glyph: 'database',
          attrs: { multiAz: true, managed: true, cost: 1, ops: 1, idleCost: 1 },
          units: { r: 'active' },
        },
        {
          id: 'rds-small',
          name: L('Amazon RDS（小さな DB インスタンス 1 台）', 'Amazon RDS (one small DB instance)'),
          short: L('RDS\n（小型）', 'RDS\n(small)'),
          desc: L('使い慣れたリレーショナルデータベースを、小さな DB インスタンス 1 台（シングル AZ）で動かします。', 'A familiar relational database on one small Single-AZ DB instance.'),
          glyph: 'database',
          attrs: { managed: true, cost: 2, ops: 1, idleCost: 2 },
          units: { a: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'req', kind: 'request', label: L('API リクエスト', 'API requests'), path: ['users', 'front', 'compute', 'data'] },
  ],
  requirements: [
    {
      id: 'spike',
      pillar: 'performance',
      text: L('リクエストが通常の 10 倍になっても処理を続ける', 'Keep up when requests grow to ten times normal'),
      check: { event: 'spike', flow: 'req', min: 0.95 },
      pass: L('リクエストの急増に容量が追従し、10 倍のリクエストを処理できました。', 'Capacity followed the surge and the ten-fold traffic was served.'),
      fail: L('10 倍のリクエストを処理しきれませんでした。入口・処理・データのどこか 1 か所でも容量が固定だと、そこがボトルネックになります。', 'The ten-fold traffic could not be served. If any one of the front door, compute or data has fixed capacity, that part becomes the bottleneck.'),
    },
    {
      id: 'idle',
      pillar: 'cost',
      text: L('リクエストがない時間に固定費を発生させない（アイドル時のコスト指数 0）', 'No fixed cost while there are no requests (idle cost index 0)'),
      check: { metric: 'idleCost', max: 0 },
      provenBy: 'idle',
      pass: L('どのコンポーネントも使った分に応じた課金で、リクエストがない時間の固定費はありません。', 'Every component is billed by use, so nothing accrues while there are no requests.'),
      fail: L('リクエストがない時間にも料金がかかり続けるコンポーネントがあります。', 'Some components keep costing money while there are no requests.'),
    },
    {
      id: 'az',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、人手を介さずにサービスを継続する', 'Keep serving, with no manual action, when one AZ goes down'),
      check: { event: 'az-down', flow: 'req', min: 0.99 },
      pass: L('AZ-a が停止しても、API は応答し続けました。', 'The API kept answering while AZ-a was down.'),
      fail: L('AZ-a の停止で API が止まりました。1 つの AZ にしかないコンポーネントが単一障害点になっています。', 'The AZ-a outage stopped the API. A component that lives in a single AZ is a single point of failure.'),
    },
    {
      id: 'ops',
      pillar: 'operations',
      text: L('サーバーの OS・台数・容量を自分で管理しない（運用負荷指数 0）', 'Manage no server OS, fleet size or capacity yourself (operations index 0)'),
      check: { metric: 'ops', max: 0 },
      pass: L('サーバーも容量も管理しない構成です。', 'There are no servers and no capacity to manage.'),
      fail: L('自分で管理するサーバーや容量が残っています。', 'There are still servers or capacity that you manage yourself.'),
    },
  ],
  events: [
    {
      id: 'spike',
      icon: 'surge',
      title: L('月次の締め日：リクエストが 10 倍に', 'Monthly closing day: requests grow ten-fold'),
      desc: L('締め処理が始まり、リクエストが通常の 10 倍に増えました。', 'Closing has started and requests rose to ten times normal.'),
      load: { req: 10 },
      rules: [
        {
          slot: 'front',
          when: { option: 'ec2-proxy' },
          verdict: 'bad',
          pass: 0.5,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '1 台のプロキシサーバーにすべてのリクエストが集中し、ボトルネックになりました。台数も大きさも、負荷に合わせて自動では変わりません。',
            'Every request went through one proxy server, which became the bottleneck. Neither its size nor the number of servers follows the load.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          impact: { latency: 1, badge: L('実行環境を追加中', 'Adding environments') },
          settled: { units: { r: 'scaled' }, badge: L('同時実行数を拡大', 'Concurrency scaled up') },
          why: L(
            'Lambda は、リクエストが増えるとその分だけ実行環境を自動で増やして同時に処理します。容量を事前に用意する必要はありません。新しい実行環境を初期化する間（コールドスタート）は応答が少し遅くなることがあり、同時実行数にはアカウントのクォータがあります。',
            'Lambda adds execution environments automatically as requests increase and runs them concurrently, so no capacity has to be prepared in advance. Responses can be a little slower while new environments initialize (cold starts), and concurrency is subject to an account quota.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'autoScaling', is: true },
          verdict: 'good',
          impact: { pass: 0.6, stop: 'throttle', units: { a: 'overload', b: 'overload' }, badge: L('スケールアウト中', 'Scaling out') },
          settled: { units: { a: 'scaled', b: 'scaled' }, badge: L('容量を追加', 'Capacity added') },
          why: L(
            'Auto Scaling が負荷の増加を検知して、タスクやインスタンスを追加しました。追加した分が使えるようになるまでの間は、一部のリクエストを処理しきれませんでした。',
            'Auto scaling detected the load and added tasks or instances. Until the new capacity was ready, some requests could not be served.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          pass: 0.2,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '1 台のインスタンスでは、10 倍のリクエストを処理しきれませんでした。負荷に応じて容量を増やす仕組みがありません。',
            'One instance could not serve ten times the requests. Nothing adds capacity as the load grows.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-ondemand' },
          verdict: 'good',
          why: L(
            'オンデマンドモードのテーブルは、容量を事前に指定しなくても、リクエスト量に応じて読み書きを処理します。ただし、過去のピークの 2 倍を大きく超える急増では、一時的にスロットリングされることがあります。',
            'A table in on-demand mode serves reads and writes as the request volume changes, with no capacity to specify in advance. A surge far beyond double the previous peak can still be throttled for a while.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-provisioned' },
          verdict: 'bad',
          pass: 0.3,
          stop: 'throttle',
          units: { r: 'overload' },
          why: L(
            'プロビジョンドモードでは、指定した読み書きの容量が足りないと、リクエストがスロットリングされます。平常時に合わせて固定した容量では、10 倍のアクセスを処理できません。Auto Scaling を設定するか、オンデマンドモードを使います。',
            'In provisioned mode, requests are throttled when the capacity you specified is not enough. Capacity fixed at the level of a normal day cannot serve ten times the traffic. Configure auto scaling or use on-demand mode.',
          ),
        },
        {
          slot: 'data',
          when: { slot: 'compute', option: 'lambda' },
          verdict: 'bad',
          pass: 0.4,
          units: { a: 'overload' },
          why: L(
            'Lambda の実行環境が増えると、その数だけデータベースへの接続が開かれます。小さな DB インスタンスの接続数を使い切り、新しい接続が失敗しました。Lambda から RDS を使うときは、RDS Proxy で接続をプールして共有します。',
            'As Lambda adds execution environments, each opens its own database connections. The small DB instance ran out of connections and new ones failed. When Lambda uses RDS, pool and share connections with RDS Proxy.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          pass: 0.5,
          stop: 'throttle',
          units: { a: 'overload' },
          why: L(
            '小さな DB インスタンス 1 台が、10 倍の負荷のボトルネックになりました。DB インスタンスの大きさは、負荷に合わせて自動では変わりません。',
            'One small DB instance became the bottleneck under ten times the load. The size of a DB instance does not change automatically with load.',
          ),
        },
      ],
    },
    {
      id: 'idle',
      icon: 'idle',
      title: L('深夜：リクエストがほとんど来ない', 'Late night: almost no requests'),
      desc: L('利用者が帰宅し、リクエストがほぼゼロになりました。この時間にも料金がかかるのはどれでしょうか。', 'Everyone has gone home and requests are close to zero. Which parts still cost money?'),
      load: { req: 0.1 },
      rules: [
        {
          slot: 'front',
          when: { option: 'apigw' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'API Gateway は、受け取った API 呼び出しの数とデータ転送量に応じた従量課金です。API が使われていない時間の固定費はありません。',
            'API Gateway is billed for the API calls it receives and the data transferred out. There is no fixed cost while the API is not in use.',
          ),
        },
        {
          slot: 'front',
          when: { option: 'alb' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'Application Load Balancer は、リクエストが来なくても、稼働している時間に対して料金がかかります。',
            'An Application Load Balancer is charged for every hour it runs, whether or not requests arrive.',
          ),
        },
        {
          slot: 'front',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'プロキシ用の EC2 インスタンスは、リクエストを処理していなくても、起動している時間に対して料金がかかります。',
            'The proxy\'s EC2 instance is charged for the time it runs, even when it handles no requests.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'Lambda の料金は、リクエスト数と実行時間に対してかかります。コードが実行されていない間は、料金が発生しません。',
            'Lambda is priced per request and for execution time. Nothing is charged while your code is not running.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'fargate' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'Fargate のタスクは、起動してから停止するまで、割り当てた vCPU とメモリに対して料金がかかります。リクエストが来ない深夜も、タスクを動かしている限り費用が発生します。',
            'A Fargate task is charged for its vCPU and memory from the moment it starts until it stops. Through the quiet night, tasks that keep running keep costing money.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'EC2 インスタンスは、リクエストを処理していなくても、起動している時間に対して料金がかかります。',
            'EC2 instances are charged for the time they run, even when they handle no requests.',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-ondemand' },
          verdict: 'good',
          badge: BADGE_PAY_PER_USE,
          why: L(
            'オンデマンドモードでは、実際に行った読み書きのリクエストに対して料金がかかるので、使われていない容量の心配がありません（保存しているデータには、別にストレージ料金がかかります）。',
            'In on-demand mode you pay for the read and write requests you actually make, so there is no idle capacity to worry about (stored data is billed separately as storage).',
          ),
        },
        {
          slot: 'data',
          when: { option: 'ddb-provisioned' },
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'プロビジョンドモードでは、実際に使ったかどうかに関係なく、指定した読み書きの容量に対して料金がかかります。',
            'In provisioned mode you pay for the read and write capacity you specified, whether or not it is used.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          badge: BADGE_FIXED_COST,
          why: L(
            'DB インスタンスは、クエリが来なくても、起動している時間に対して料金がかかります。',
            'A DB instance is charged for the time it runs, even when no queries arrive.',
          ),
        },
      ],
    },
    {
      id: 'az-down',
      icon: 'outage',
      title: L('AZ-a で障害が発生', 'Outage in AZ-a'),
      desc: L('AZ-a のリソースがすべて使えなくなりました。', 'Every resource in AZ-a became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        {
          slot: 'front',
          when: { option: 'ec2-proxy' },
          verdict: 'bad',
          pass: 0,
          why: L(
            '1 台のプロキシサーバーは単一障害点です。そのサーバーがある AZ-a が停止し、API 全体に到達できなくなりました。',
            'A single proxy server is a single point of failure. Its AZ went down and the whole API became unreachable.',
          ),
        },
        {
          slot: 'compute',
          when: { option: 'lambda' },
          verdict: 'good',
          why: L(
            'Lambda は関数を複数の AZ で実行するため、1 つの AZ で障害が起きてもイベントを処理し続けられます。AZ を意識した配置や切り替えの作業は不要です。',
            'Lambda runs your function in multiple AZs, so it keeps processing events when one AZ has an outage. There is no AZ placement or failover for you to handle.',
          ),
        },
        {
          slot: 'compute',
          when: { attr: 'multiAz', is: true },
          verdict: 'good',
          impact: { latency: 1 },
          settled: { units: { b: 'scaled' }, badge: { b: L('不足分を起動', 'Replacement launched') } },
          why: L(
            '正常な AZ で動いているタスクやインスタンスが処理を続け、失われた分は正常な AZ に自動で起動し直されました。',
            'The tasks or instances in the healthy AZ kept serving, and the lost capacity was launched again automatically in the healthy AZ.',
          ),
        },
        {
          slot: 'compute',
          verdict: 'bad',
          pass: 0,
          why: L(
            '1 台のインスタンスは単一障害点です。そのインスタンスがある AZ-a が停止し、API の処理が止まりました。',
            'A single instance is a single point of failure. Its AZ went down and the API stopped.',
          ),
        },
        {
          slot: 'data',
          when: { option: ['ddb-ondemand', 'ddb-provisioned'] },
          verdict: 'good',
          why: L(
            'DynamoDB は、リージョン内の複数の AZ にデータを自動でレプリケーションします。1 つの AZ の障害では、データも読み書きも失われません。',
            'DynamoDB replicates your data automatically across multiple AZs in the Region. Losing one AZ costs neither the data nor the ability to read and write.',
          ),
        },
        {
          slot: 'data',
          verdict: 'bad',
          pass: 0,
          why: L(
            'シングル AZ の DB インスタンスは、その AZ が停止すると使えなくなります。',
            'A Single-AZ DB instance is unavailable while its AZ is down.',
          ),
        },
      ],
    },
  ],
  solution: { front: 'apigw', compute: 'lambda', data: 'ddb-ondemand' },
  traps: [
    { pick: { compute: 'fargate' }, fails: 'idle' },
    { pick: { compute: 'ec2-asg' }, fails: 'ops' },
    { pick: { front: 'alb' }, fails: 'idle' },
    { pick: { front: 'ec2-proxy' }, fails: 'az' },
    { pick: { data: 'ddb-provisioned' }, fails: 'spike' },
    { pick: { data: 'rds-small' }, fails: 'az' },
  ],
  learnMore: [
    {
      title: L('Lambda 関数のスケーリングと同時実行', 'Lambda function scaling and concurrency'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/lambda-concurrency.html', 'https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html'),
    },
    {
      title: L('DynamoDB のキャパシティモード（オンデマンドとプロビジョンド）', 'DynamoDB capacity modes (on-demand and provisioned)'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/capacity-mode.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html'),
    },
    {
      title: L('Lambda で Amazon RDS を使う（RDS Proxy）', 'Using Lambda with Amazon RDS (RDS Proxy)'),
      url: L('https://docs.aws.amazon.com/ja_jp/lambda/latest/dg/services-rds.html', 'https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html'),
    },
    {
      title: L('DynamoDB の耐障害性', 'Resilience in Amazon DynamoDB'),
      url: L('https://docs.aws.amazon.com/ja_jp/amazondynamodb/latest/developerguide/disaster-recovery-resiliency.html', 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/disaster-recovery-resiliency.html'),
    },
  ],
};
