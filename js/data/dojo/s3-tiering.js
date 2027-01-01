/** Storage classes for data read at unknown times and for logs that go cold. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const ST_LOGS_STAY = { slot: 'logs', option: 'standard' };
const ST_LOGS_DEEP = { slot: 'logs', option: 'deep' };
/** No rule moves the logs, so the number of days is never used. */
const ST_DAYS_UNUSED = { slot: 'days', when: ST_LOGS_STAY, units: { r: 'idle' } };

export const scenario = {
  id: 's3-tiering',
  genre: 'ops',
  level: 'foundational',
  exams: ['clf-c02', 'saa-c03', 'dea-c01'],
  title: L('いつ読まれるか分からない大量データの置き場所', 'Where to keep huge data nobody knows when they will read'),
  brief: L(
    'アプリの利用データを、数 MB 以上のファイルにして Amazon S3 にため続けています。「分析データ」は、何年前のものでも急に読み直すことがあり、いつ、どれが読まれるかは予測できません。「ログ」は古くなるとほとんど読まれませんが、5 年間は残し、問い合わせがあればすぐに開く必要があります。読みやすさを保ちながら、保存の費用を抑えてください。',
    'Usage data from an app keeps piling up in Amazon S3, in files of several MB or more. The analytics data can be needed again at any age, and nobody can predict when or which part. The logs are hardly read once they are old, but they must be kept for five years and opened at once when a customer asks. Keep the data easy to read while holding down the cost of storing it.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Storage Blog（英語）', 'AWS Storage Blog'),
    title: L('How AppsFlyer reduced its data lake cost with Amazon S3 Intelligent-Tiering', 'How AppsFlyer reduced its data lake cost with Amazon S3 Intelligent-Tiering'),
    url: L(
      'https://aws.amazon.com/blogs/storage/how-appsflyer-reduced-its-data-lake-cost-with-amazon-s3-intelligent-tiering/',
      'https://aws.amazon.com/blogs/storage/how-appsflyer-reduced-its-data-lake-cost-with-amazon-s3-intelligent-tiering/',
    ),
    note: L(
      'AppsFlyer が、30 日で S3 Standard-IA へ移すルールをやめ、古いデータの読み直しが増えても取り出し料金のかからない S3 Intelligent-Tiering に切り替えた事例です。ログの部分は、同じブログの別の記事（読まれ方を測ってルールを決める方法）を参考にしました。出来事と数値は当サイトの創作です。',
      'AppsFlyer dropped a rule that moved data to S3 Standard-IA after 30 days and switched to S3 Intelligent-Tiering, which has no retrieval charges when old data is read again. The part about logs draws on another article of the same blog, on measuring access before writing rules. The events and numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 's3', kind: 'plain', label: L('Amazon S3', 'Amazon S3'), short: L('S3', 'S3'), layers: [2, 3], lanes: [0, 2] },
  ],
  nodes: [
    { id: 'analysts', layer: 0, lane: 0, glyph: 'users', label: L('分析チーム', 'Analytics team'), short: L('分析\nチーム', 'Analytics\nteam') },
    { id: 'support', layer: 0, lane: 2, glyph: 'users', label: L('サポート担当', 'Support team'), short: L('サポート\n担当', 'Support\nteam') },
    { id: 'engine', layer: 1, lane: 0, glyph: 'search', label: L('分析の処理', 'Analytics jobs'), short: L('分析の\n処理', 'Analytics\njobs') },
    { id: 'rule-node', layer: 1, lane: 1, slot: 'days', unit: 'r' },
    { id: 'viewer', layer: 1, lane: 2, glyph: 'report', label: L('ログの閲覧と集計', 'Log viewing and reports'), short: L('ログの\n閲覧と集計', 'Log views\n/ reports') },
    { id: 'lake-new', layer: 2, lane: 0, slot: 'lake', unit: 'h', zone: 's3' },
    { id: 'lake-old', layer: 3, lane: 0, slot: 'lake', unit: 'c', zone: 's3' },
    { id: 'logs-new', layer: 2, lane: 2, slot: 'logs', unit: 'h', zone: 's3' },
    { id: 'logs-old', layer: 3, lane: 2, slot: 'logs', unit: 'c', zone: 's3' },
  ],
  links: [
    { from: 'rule-node', to: 'logs-new', style: 'aux', when: { not: ST_LOGS_STAY } },
  ],
  gauges: [
    { id: 'fee', label: L('取り出し料金', 'Retrieval charges') },
  ],
  slots: [
    {
      id: 'lake',
      label: L('分析データの置き方', 'Analytics data'),
      ask: L('分析データを、どのストレージクラスに置きますか？', 'Which storage class holds the analytics data?'),
      options: [
        {
          id: 'ia-30',
          name: L('30 日後に S3 Standard-IA へ移す', 'Move to S3 Standard-IA after 30 days'),
          short: L('30 日で\nStandard-IA', 'IA after\n30 days'),
          unitShort: { h: L('新しい分\nStandard', 'New:\nStandard'), c: L('古い分\nStandard-IA', 'Old:\nStandard-IA') },
          desc: L('ライフサイクルルールで、作成から 30 日たったデータを Standard-IA へ移します。保存料金は下がり、読むたびに取り出し料金がかかります。', 'A lifecycle rule moves data to Standard-IA 30 days after it was created. Storage costs less there, and every read has a retrieval charge.'),
          glyph: 'storage',
          attrs: { cost: 2, ops: 1 },
          units: { h: 'active', c: 'active' },
          serve: { recent: ['h'], reread: ['c'] },
        },
        {
          id: 'standard',
          name: L('すべて S3 Standard に置く', 'Keep everything in S3 Standard'),
          short: L('すべて\nStandard', 'All in\nStandard'),
          unitShort: { h: L('新しい分\nStandard', 'New:\nStandard'), c: L('古い分\nStandard', 'Old:\nStandard') },
          desc: L('作成したときのストレージクラスのまま置きます。取り出し料金はかかりません。', 'The data stays in the class it was created in. There is no retrieval charge.'),
          glyph: 'storage',
          attrs: { cost: 4, ops: 0 },
          units: { h: 'active', c: 'active' },
          serve: { recent: ['h'], reread: ['c'] },
        },
        {
          id: 'deep',
          name: L('90 日後に S3 Glacier Deep Archive へ移す', 'Move to S3 Glacier Deep Archive after 90 days'),
          short: L('90 日で Deep\nArchive', 'Deep\nArchive'),
          unitShort: { h: L('新しい分\nStandard', 'New:\nStandard'), c: L('古い分 Deep\nArchive', 'Old: Deep\nArchive') },
          desc: L('ライフサイクルルールで、作成から 90 日たったデータを、保存料金の低い長期アーカイブ用のクラスへ移します。', 'A lifecycle rule moves data to a low-cost class for long-term archives 90 days after it was created.'),
          glyph: 'backup',
          attrs: { cost: 1, ops: 1 },
          units: { h: 'active', c: 'active' },
          serve: { recent: ['h'], reread: ['c'] },
        },
        {
          id: 'auto',
          name: L('S3 Intelligent-Tiering に置く', 'Use S3 Intelligent-Tiering'),
          short: L('Intelligent\n-Tiering', 'Intelligent\n-Tiering'),
          unitShort: { h: L('高頻度の\n階層', 'Frequent\ntier'), c: L('低頻度の\n階層', 'Infrequent\ntier') },
          desc: L('S3 がオブジェクトごとに読まれ方を監視し、階層を移します。オブジェクトの数に応じた監視料金がかかります。アーカイブの階層は有効にしません。', 'S3 monitors how each object is read and moves it between tiers. There is a monitoring charge per object. The optional archive tiers are not turned on.'),
          glyph: 'storage',
          attrs: { cost: 2, ops: 0 },
          units: { h: 'active', c: 'active' },
          serve: { recent: ['h'], reread: ['c'] },
        },
      ],
    },
    {
      id: 'logs',
      label: L('古いログの置き方', 'Old logs'),
      ask: L('古くなったログを、削除する 5 年後までどこに置きますか？', 'Where do old logs stay until they are deleted after five years?'),
      options: [
        {
          id: 'standard',
          name: L('S3 Standard のまま', 'S3 Standard, as before'),
          short: L('Standard の\nまま', 'Stay in\nStandard'),
          unitShort: { h: L('新しいログ\nStandard', 'New logs:\nStandard'), c: L('古いログ\nStandard', 'Old logs:\nStandard') },
          desc: L('クラスは移さず、ライフサイクルルールで 5 年後に削除します。', 'The class does not change. A lifecycle rule deletes the logs after five years.'),
          glyph: 'storage',
          attrs: { cost: 3, ops: 0 },
          units: { h: 'active', c: 'active' },
          serve: { inquiry: ['c'], monthly: ['h', 'c'] },
        },
        {
          id: 'instant',
          name: L('S3 Glacier Instant Retrieval', 'S3 Glacier Instant Retrieval'),
          short: L('Glacier\nInstant', 'Glacier\nInstant'),
          unitShort: { h: L('新しいログ\nStandard', 'New logs:\nStandard'), c: L('古いログ\nInstant', 'Old logs:\nInstant') },
          desc: L('ライフサイクルルールで、決めた日数がたったログを移し、5 年後に削除します。', 'A lifecycle rule moves logs there after a set number of days and deletes them after five years.'),
          glyph: 'backup',
          attrs: { cost: 1, ops: 1 },
          units: { h: 'active', c: 'active' },
          serve: { inquiry: ['c'], monthly: ['h', 'c'] },
        },
        {
          id: 'deep',
          name: L('S3 Glacier Deep Archive', 'S3 Glacier Deep Archive'),
          short: L('Glacier\nDeep', 'Glacier\nDeep'),
          unitShort: { h: L('新しいログ\nStandard', 'New logs:\nStandard'), c: L('古いログ\nDeep', 'Old logs:\nDeep') },
          desc: L('ライフサイクルルールで、決めた日数がたったログを移し、5 年後に削除します。保存料金の低い長期アーカイブ用のクラスです。', 'A lifecycle rule moves logs there after a set number of days and deletes them after five years. It is a low-cost class for long-term archives.'),
          glyph: 'backup',
          attrs: { cost: 0, ops: 1 },
          units: { h: 'active', c: 'active' },
          serve: { inquiry: ['c'], monthly: ['h', 'c'] },
        },
      ],
    },
    {
      id: 'days',
      label: L('ログを移す日数の決め方', 'When logs move'),
      ask: L('ログを移すまでの日数を、どう決めますか？', 'How do you decide after how many days the logs move?'),
      options: [
        {
          id: 'common',
          name: L('よく使われる 30 日にする', 'Use 30 days, a common choice'),
          short: L('よくある\n30 日', 'Common\n30 days'),
          desc: L('ほかのシステムでよく使われる日数を、そのまま設定します。', 'The number of days often used in other systems is set as it is.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'measured',
          name: L('作成からの日数ごとに、読まれた量を 45 日間測る', 'Measure reads by age of the logs for 45 days'),
          short: L('45 日間\n測る', 'Measure\n45 days'),
          desc: L('S3 の分析機能で、何日前のログがどれだけ読まれるかを調べ、ほとんど読まれなくなる日数を設定します。', 'An S3 analytics feature shows how much logs of each age are read. The rule uses the age at which reads almost stop.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'two-days',
          name: L('作成からの日数ごとに、読まれた量を 2 日間測る', 'Measure reads by age of the logs for 2 days'),
          short: L('2 日間\n測る', 'Measure\n2 days'),
          desc: L('S3 の分析機能で、何日前のログがどれだけ読まれるかを調べ、最初の 2 日間の結果で日数を設定します。', 'An S3 analytics feature shows how much logs of each age are read. The rule uses the results of the first two days.'),
          glyph: 'report',
          attrs: { cost: 0, ops: 1 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'recent', kind: 'request', label: L('新しい分析データの読み取り', 'Reads of new analytics data'), path: ['analysts', 'engine', 'lake'] },
    { id: 'reread', kind: 'request', label: L('古い分析データの読み直し', 'Re-reads of old analytics data'), path: ['analysts', 'engine', 'lake'], base: 0 },
    { id: 'inquiry', kind: 'request', label: L('古いログの確認', 'Look-ups in old logs'), path: ['support', 'viewer', 'logs'], base: 0 },
    { id: 'monthly', kind: 'request', label: L('月次の集計', 'Monthly report'), path: ['viewer', 'logs'], base: 0 },
  ],
  baseline: {
    rules: [ST_DAYS_UNUSED],
  },
  requirements: [
    {
      id: 'lake-read',
      pillar: 'performance',
      text: L('何年前の分析データでも、待たずに読める', 'Read analytics data of any age without waiting'),
      check: { event: 'reread', flow: 'reread', min: 0.99 },
      pass: L('古い分析データも、すぐに読めました。', 'Old analytics data could be read right away.'),
      fail: L('古い分析データは、すぐには読めませんでした。', 'Old analytics data could not be read right away.'),
    },
    {
      id: 'log-read',
      pillar: 'operations',
      text: L('問い合わせがあれば、古いログをその場で開ける', 'Open an old log on the spot when a customer asks'),
      check: { event: 'inquiry', flow: 'inquiry', min: 0.99 },
      pass: L('2 年前のログを、その場で確認できました。', 'The two-year-old log could be checked on the spot.'),
      fail: L('2 年前のログを、その場では確認できませんでした。', 'The two-year-old log could not be checked on the spot.'),
    },
    {
      id: 'no-fee',
      pillar: 'cost',
      text: L('読む量が増えても、取り出し料金をふくらませない', 'Keep retrieval charges from growing when more data is read'),
      checks: [
        { event: 'reread', slot: ['lake'] },
        { event: 'inquiry', slot: ['days'] },
      ],
      pass: L('読み直しや集計があっても、取り出し料金はほとんど増えませんでした。', 'The re-reads and the report hardly added any retrieval charges.'),
      fail: L('読まれるデータを、取り出しに料金や待ち時間のかかる場所へ移していました。', 'Data that is still being read had been moved to a place where reading it costs extra money or time.'),
    },
    {
      id: 'no-waste',
      pillar: 'cost',
      text: L('読まれなくなったデータに、S3 Standard の保存料金を払い続けない', 'Do not keep paying S3 Standard storage rates for data nobody reads'),
      check: { event: 'growth', slot: ['lake', 'logs'] },
      pass: L('データが増えても、読まれない分は保存料金の低い場所に移っていました。', 'As the data grew, the part nobody reads had moved to cheaper storage.'),
      fail: L('読まれないデータの分まで、S3 Standard の料金で保存し続けました。', 'Data nobody reads was still stored at S3 Standard rates.'),
    },
  ],
  events: [
    {
      id: 'reread',
      icon: 'globe',
      title: L('利用者からの削除依頼で、古い分析データを読み直す', 'Deletion requests bring old analytics data back into use'),
      desc: L('個人情報の削除依頼が続いています。該当する行を探すため、1 年以上前の分析データを何度も読む必要があります。', 'Requests to delete personal data keep arriving. To find the rows, analytics data more than a year old has to be read again and again.'),
      load: { reread: 1 },
      rules: [
        ST_DAYS_UNUSED,
        {
          slot: 'lake',
          when: { option: 'ia-30' },
          verdict: 'bad',
          gauge: { fee: 1 },
          badge: { c: L('取り出し料金', 'Retrieval fee') },
          why: L(
            'Standard-IA は保存料金が低い代わりに、読むたびに取り出し料金がかかります。たまにしか読まないデータ向けで、読まれ方を予測できないデータでは、安くした保存料金より取り出し料金が大きくなることがあります。',
            'Standard-IA stores data for less but charges for every retrieval. It is meant for data that is read rarely. When nobody can predict the reads, the retrieval charges can outgrow the savings on storage.',
          ),
        },
        {
          slot: 'lake',
          when: { option: 'deep' },
          verdict: 'bad',
          pass: { reread: 0 },
          gauge: { fee: 0.6 },
          badge: { c: L('復元待ち', 'Restoring') },
          why: L(
            'S3 Glacier Deep Archive のデータは、復元してからでないと読めず、復元には時間単位の待ちが発生します。急に読むことのあるデータには使えません。',
            'Data in S3 Glacier Deep Archive has to be restored before it can be read, and a restore takes hours. It does not fit data that may be needed suddenly.',
          ),
        },
        {
          slot: 'lake',
          when: { option: 'standard' },
          verdict: 'good',
          why: L(
            'S3 Standard には取り出し料金がなく、何度読み直しても読み取りの費用は増えにくくなります。その代わり、読まれない間も Standard の保存料金がかかります。',
            'S3 Standard has no retrieval charge, so reading again and again adds little. The price is paying the Standard storage rate even while nobody reads the data.',
          ),
        },
        {
          slot: 'lake',
          verdict: 'good',
          badge: { c: L('高頻度へ戻す', 'Moving back') },
          why: L(
            '低頻度の階層にあってもすぐに読め、取り出し料金はかかりません。読まれたオブジェクトは、S3 が自動で高頻度の階層に戻します。',
            'Data in the infrequent tier can be read at once and there is no retrieval charge. S3 moves an object that was read back to the frequent tier by itself.',
          ),
        },
      ],
    },
    {
      id: 'inquiry',
      icon: 'transfer',
      title: L('月末の集計と、急ぎの問い合わせ', 'The month-end report and an urgent question'),
      desc: L('月末の集計が、直近 90 日分のログをすべて読みます。同じ日に、2 年前の操作について問い合わせがあり、サポート担当がその場でログを確かめます。', 'The month-end report reads all logs of the last 90 days. On the same day a customer asks about something that happened two years ago, and the support team checks the log on the spot.'),
      load: { monthly: 1, inquiry: 0.5 },
      rules: [
        {
          slot: 'logs',
          when: { all: [ST_LOGS_DEEP, { not: { slot: 'days', option: 'measured' } }] },
          verdict: 'bad',
          pass: { inquiry: 0, monthly: 0.3 },
          badge: { c: L('復元待ち', 'Restoring') },
          why: L(
            'Deep Archive のログは、復元が終わるまで開けません。2 年前のログも、集計に使う古いほうのログも、その場では読めませんでした。',
            'Logs in Deep Archive cannot be opened until they are restored. Neither the two-year-old log nor the older logs for the report could be read on the spot.',
          ),
        },
        {
          slot: 'logs',
          when: ST_LOGS_DEEP,
          verdict: 'bad',
          pass: { inquiry: 0 },
          badge: { c: L('復元待ち', 'Restoring') },
          why: L(
            'Deep Archive のログは、復元が終わるまで開けません。復元には時間単位の待ちが発生するので、その場で答えるという条件を満たせません。',
            'Logs in Deep Archive cannot be opened until they are restored. A restore takes hours, so the question could not be answered on the spot.',
          ),
        },
        {
          slot: 'logs',
          when: ST_LOGS_STAY,
          verdict: 'good',
          why: L(
            'S3 Standard にあるので、古いログもすぐに開けました。',
            'The old logs are in S3 Standard, so they opened at once.',
          ),
        },
        {
          slot: 'logs',
          verdict: 'good',
          why: L(
            'S3 Glacier Instant Retrieval はアーカイブ用のクラスですが、復元は要らず、ミリ秒で読めます。ほとんど読まれないのに、必要なときはすぐ開きたいデータに向いています。',
            'S3 Glacier Instant Retrieval is an archive class, but it needs no restore and reads take milliseconds. It suits data that is hardly ever read but has to open at once when it is.',
          ),
        },
        ST_DAYS_UNUSED,
        {
          slot: 'days',
          when: { option: 'common' },
          verdict: 'bad',
          gauge: { fee: 0.7 },
          badge: L('早すぎた', 'Too early'),
          why: L(
            'このログは 90 日目まで毎月読まれていました。30 日で移したため、集計のたびに取り出しの費用がかかります。移す日数は、そのデータの実際の読まれ方で決めます。',
            'These logs were read every month until they were 90 days old. Moved after 30 days, they now cost extra at every report. The number of days has to come from how this data is really read.',
          ),
        },
        {
          slot: 'days',
          when: { option: 'two-days' },
          verdict: 'bad',
          gauge: { fee: 0.7 },
          badge: L('早すぎた', 'Too early'),
          why: L(
            '測った 2 日間に月末の集計が入っておらず、まだ読まれるログを「読まれない」と判断して早く移しました。読まれ方は 30 日以上続けて測り、月に 1 回のような周期のある読み取りも捉えます。',
            'The two days did not include a month-end report, so logs still in use looked unread and were moved too early. Access has to be observed for 30 days or longer to catch reads that come in cycles.',
          ),
        },
        {
          slot: 'days',
          verdict: 'good',
          badge: L('90 日と判断', 'Set to 90'),
          why: L(
            '45 日間の測定に月末の集計が入り、90 日を過ぎるとほとんど読まれないことがわかりました。90 日で移すルールにしたので、集計で読むログは S3 Standard に残っています。',
            'The 45 days included a month-end report and showed that reads almost stop after 90 days. With a 90-day rule, the logs the report needs are still in S3 Standard.',
          ),
        },
      ],
    },
    {
      id: 'growth',
      icon: 'grow',
      title: L('2 年たち、データが 3 倍に増える', 'Two years later the data has tripled'),
      desc: L('新しいデータが毎日加わり、全体の量は 3 倍になりました。大部分は、もう何か月も読まれていません。', 'New data arrived every day and the total has tripled. Most of it has not been read for months.'),
      rules: [
        ST_DAYS_UNUSED,
        {
          slot: 'lake',
          when: { option: 'standard' },
          verdict: 'bad',
          units: { c: 'overload' },
          badge: { c: L('Standard の料金', 'Full rate') },
          why: L(
            '何か月も読まれていない大部分のデータにも、よく読むデータと同じ保存料金がかかり続けます。読まれ方が分からないデータは、S3 Intelligent-Tiering に任せると、読まれない分だけ低い料金の階層に移ります。',
            'Most of the data has not been read for months, yet it costs as much to store as data in daily use. With S3 Intelligent-Tiering, data with unknown access moves to a cheaper tier only while it is not being read.',
          ),
        },
        {
          slot: 'lake',
          when: { option: 'auto' },
          verdict: 'good',
          why: L(
            '30 日続けて読まれなかったオブジェクトは低頻度の階層へ、90 日続けば、さらに保存料金の低い階層へ自動で移りました。日数のルールを自分で考える必要はありません。',
            'Objects not read for 30 days in a row moved to the infrequent tier, and after 90 days to an even cheaper one, all automatically. There is no rule to work out yourself.',
          ),
        },
        {
          slot: 'lake',
          verdict: 'good',
          why: L(
            '古いデータは、保存料金の低いクラスに移っていました。',
            'The old data had moved to a class with a lower storage cost.',
          ),
        },
        {
          slot: 'logs',
          when: ST_LOGS_STAY,
          verdict: 'bad',
          units: { c: 'overload' },
          badge: { c: L('Standard の料金', 'Full rate') },
          why: L(
            '古いログはほとんど読まれないと分かっているのに、5 年間ずっと Standard の保存料金がかかります。読まれ方が分かっているデータは、ライフサイクルルールで安いクラスへ移せます。',
            'Old logs are known to be hardly read, yet they cost the Standard rate for five years. When access is predictable, a lifecycle rule can move the data to a cheaper class.',
          ),
        },
        {
          slot: 'logs',
          verdict: 'good',
          why: L(
            '古いログは保存料金の低いアーカイブ用のクラスへ移り、5 年を過ぎた分は自動で削除されます。',
            'Old logs moved to an archive class with a lower storage cost, and those past five years are deleted automatically.',
          ),
        },
      ],
    },
  ],
  solution: { lake: 'auto', logs: 'instant', days: 'measured' },
  traps: [
    { pick: { lake: 'ia-30' }, fails: 'no-fee' },
    { pick: { lake: 'standard' }, fails: 'no-waste' },
    { pick: { lake: 'deep' }, fails: 'lake-read' },
    { pick: { logs: 'standard' }, fails: 'no-waste' },
    { pick: { logs: 'deep' }, fails: 'log-read' },
    { pick: { days: 'common' }, fails: 'no-fee' },
    { pick: { days: 'two-days' }, fails: 'no-fee' },
  ],
  learnMore: [
    {
      title: L('S3 Intelligent-Tiering の仕組み', 'How S3 Intelligent-Tiering works'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/intelligent-tiering-overview.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/intelligent-tiering-overview.html'),
    },
    {
      title: L('Amazon S3 ストレージクラスの理解と管理', 'Understanding and managing Amazon S3 storage classes'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/storage-class-intro.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html'),
    },
    {
      title: L('Amazon S3 分析 - ストレージクラス分析', 'Amazon S3 analytics - Storage Class Analysis'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/analytics-storage-class.html', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/analytics-storage-class.html'),
    },
  ],
};
