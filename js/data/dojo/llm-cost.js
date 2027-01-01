/** Keeping the bill of a generative AI system under control. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const LC_TRIM = { slot: 'prompt', option: 'trim' };
/** Which of the two model boxes answers which kind of traffic. */
const LC_SERVE = { chat: ['d'], hard: ['d'], calls: ['n'] };

export const scenario = {
  id: 'llm-cost',
  genre: 'ai',
  level: 'associate',
  exams: ['aip-c01', 'aif-c01'],
  title: L('増え続ける生成 AI の利用料を抑える', 'Rein in a growing generative AI bill'),
  brief: L(
    '会社が Amazon Bedrock を 2 つの用途で使っています。昼は、1 冊の長い社内規程集を読ませたチャットが社員の質問に答えます。夜は、その日の通話記録を大量に要約します。要約を使うのは週に 1 回の分析なので、急ぎません。回答の質を落とさずに、利用者が増えても料金が膨らみにくい構成を選んでください。',
    'A company uses Amazon Bedrock in two ways. By day, a chat that reads one long company rulebook answers questions from employees. By night, the day\'s call records are summarized in bulk; the summaries feed a weekly analysis, so there is no hurry. Choose a design that keeps the answers good and the bill in check as usage grows.',
  ),
  source: {
    kind: 'pattern',
    site: L('AWS Machine Learning Blog（英語）', 'AWS Machine Learning Blog'),
    title: L('Effective cost optimization strategies for Amazon Bedrock', 'Effective cost optimization strategies for Amazon Bedrock'),
    url: L(
      'https://aws.amazon.com/blogs/machine-learning/effective-cost-optimization-strategies-for-amazon-bedrock/',
      'https://aws.amazon.com/blogs/machine-learning/effective-cost-optimization-strategies-for-amazon-bedrock/',
    ),
    note: L(
      '紹介されている方法から、モデルの選び方、プロンプトキャッシュ、バッチ推論の 3 つを取り上げました。細かい動作は今の Amazon Bedrock のドキュメントに合わせています。会社の設定、出来事、数値は当サイトの創作です。',
      'We took three of the methods it describes: choosing the model, prompt caching and batch inference. Details follow the current Amazon Bedrock documentation. The company, the events and the numbers are ours.',
    ),
  },
  layers: 4,
  zones: [
    { id: 'day', kind: 'plain', label: L('昼のチャット', 'Daytime chat'), short: L('昼', 'Day'), layers: [1, 2], lanes: [0, 0] },
    { id: 'night', kind: 'plain', label: L('夜の要約', 'Nightly summaries'), short: L('夜', 'Night'), layers: [1, 2], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'staff', layer: 0, lane: 0, glyph: 'users', label: L('社員', 'Employees') },
    { id: 'records', layer: 0, lane: 2, glyph: 'storage', label: L('通話記録（Amazon S3）', 'Call records (Amazon S3)'), short: L('通話記録\n（S3）', 'Calls\n(S3)') },
    { id: 'prompt-node', layer: 1, lane: 0, slot: 'prompt', unit: 'r', zone: 'day' },
    { id: 'bulk-node', layer: 1, lane: 2, slot: 'bulk', unit: 'b', zone: 'night' },
    { id: 'model-day', layer: 2, lane: 0, slot: 'model', unit: 'd', zone: 'day' },
    { id: 'model-night', layer: 2, lane: 2, slot: 'model', unit: 'n', zone: 'night' },
    { id: 'answers', layer: 3, lane: 0, glyph: 'report', label: L('回答', 'Answers') },
    { id: 'summaries', layer: 3, lane: 2, glyph: 'storage', label: L('要約（Amazon S3）', 'Summaries (Amazon S3)'), short: L('要約\n（S3）', 'Summaries\n(S3)') },
  ],
  slots: [
    {
      id: 'bulk',
      label: L('夜の大量要約', 'Nightly bulk run'),
      ask: L('通話記録の要約を、どう実行しますか？', 'How do you run the summaries of the call records?'),
      options: [
        {
          id: 'parallel',
          name: L('オンデマンド（Standard ティア）を並列で呼び出す', 'On-demand calls (Standard tier) in parallel'),
          short: L('オンデマンド\nで並列', 'On-demand\nparallel'),
          desc: L('夜になったら、記録を 1 件ずつ、標準の料金のオンデマンド推論で要約します。多数の呼び出しを同時に送ります。', 'At night each record is summarized with on-demand inference at the standard rate, with many calls sent at the same time.'),
          glyph: 'function',
          attrs: { cost: 2, ops: 1 },
          units: { b: 'active' },
        },
        {
          id: 'batch',
          name: L('バッチ推論のジョブにまとめる', 'One batch inference job'),
          short: L('バッチ推論', 'Batch\ninference'),
          desc: L('プロンプトをまとめたファイルを S3 に置き、1 つのジョブとして非同期で実行します。結果は S3 に出力されます。', 'A file with all the prompts goes to S3 and runs as one asynchronous job. The results are written to S3.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { b: 'active' },
        },
        {
          id: 'reserved',
          name: L('専用の容量を 1 か月単位で契約', 'Reserve capacity by the month'),
          short: L('容量を\n月契約', 'Reserved\ncapacity'),
          desc: L('Reserved Tier で必要な処理量を 1 か月分契約し、夜の要約に使います。', 'The throughput needed is committed for a month with the Reserved Tier and used for the nightly summaries.'),
          glyph: 'config',
          attrs: { cost: 4, ops: 1 },
          units: { b: 'active' },
        },
      ],
    },
    {
      id: 'prompt',
      label: L('規程集の渡し方', 'Passing the rulebook'),
      ask: L('チャットの質問のたびに、長い規程集をどう渡しますか？', 'How does the long rulebook go along with each chat question?'),
      options: [
        {
          id: 'head',
          name: L('規程集を先頭に置き、そこまでをキャッシュする', 'Rulebook first, cached up to its end'),
          short: L('規程集を\n先頭に', 'Rulebook\nfirst'),
          desc: L('規程集、利用者名と時刻、質問の順に並べます。規程集の終わりにキャッシュチェックポイントを置きます。', 'The order is rulebook, user name and time, question. A cache checkpoint sits at the end of the rulebook.'),
          glyph: 'cache',
          attrs: { cost: 1, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'tail',
          name: L('利用者名と時刻を先頭に置き、規程集までをキャッシュする', 'User name and time first, cached up to the rulebook'),
          short: L('時刻を\n先頭に', 'Time\nfirst'),
          desc: L('利用者名と時刻、規程集、質問の順に並べます。規程集の終わりにキャッシュチェックポイントを置きます。', 'The order is user name and time, rulebook, question. A cache checkpoint sits at the end of the rulebook.'),
          glyph: 'cache',
          attrs: { cost: 3, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'trim',
          name: L('規程集を短くして渡す', 'Pass a shortened rulebook'),
          short: L('規程集を\n短縮', 'Shortened\nrulebook'),
          desc: L('よく聞かれる章だけを残した短い版を作り、質問に付けます。例外や細則の章は省きます。', 'A short version with only the popular chapters goes along with the question. Chapters on exceptions and details are left out.'),
          glyph: 'report',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'full',
          name: L('規程集の全文を、キャッシュなしで毎回渡す', 'Pass the full rulebook every time, uncached'),
          short: L('毎回\n全文', 'Full text\neach time'),
          desc: L('質問のたびに全文をプロンプトに入れます。プロンプトキャッシュは使いません。', 'The full text goes into the prompt with every question. Prompt caching is not used.'),
          glyph: 'report',
          attrs: { cost: 3, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
    {
      id: 'model',
      label: L('モデルの選び方', 'Choosing models'),
      ask: L('チャットと要約に、どのモデルを使いますか？', 'Which models handle the chat and the summaries?'),
      options: [
        {
          id: 'top',
          name: L('どちらにも最も高性能なモデル', 'The most capable model for both'),
          short: L('最上位\nモデル', 'Top\nmodel'),
          desc: L('質を優先し、チャットにも要約にも、いちばん高性能なモデルを使います。', 'Quality comes first: the most capable model handles both the chat and the summaries.'),
          glyph: 'model',
          attrs: { cost: 4, ops: 0 },
          units: { d: 'active', n: 'active' },
          serve: LC_SERVE,
        },
        {
          id: 'small',
          name: L('どちらにも最も安いモデル', 'The cheapest model for both'),
          short: L('小型\nモデル', 'Small\nmodel'),
          desc: L('料金を優先し、チャットにも要約にも、いちばん安い小型のモデルを使います。', 'Price comes first: the cheapest small model handles both the chat and the summaries.'),
          glyph: 'model',
          attrs: { cost: 1, ops: 0 },
          units: { d: 'active', n: 'active' },
          serve: LC_SERVE,
        },
        {
          id: 'fit',
          name: L('用途ごとに試し、基準を満たすいちばん小さいモデル', 'Per use, the smallest model that passes a test'),
          short: L('用途別の\nモデル', 'Model\nper use'),
          unitShort: { d: L('中位\nモデル', 'Mid-size\nmodel'), n: L('小型\nモデル', 'Small\nmodel') },
          desc: L('用途ごとに評価用の質問と合格の基準を決めて比べ、合格した中からいちばん小さいモデルを選びます。', 'Each use gets its own test questions and pass mark, and the smallest model that passes is chosen.'),
          glyph: 'model',
          attrs: { cost: 2, ops: 1 },
          units: { d: 'active', n: 'active' },
          serve: LC_SERVE,
        },
      ],
    },
  ],
  flows: [
    { id: 'chat', kind: 'request', label: L('ふだんの質問', 'Everyday questions'), path: ['staff', 'prompt', 'model', 'answers'] },
    { id: 'hard', kind: 'request', label: L('難しい質問', 'Hard questions'), path: ['staff', 'prompt', 'model', 'answers'], base: 0 },
    { id: 'calls', kind: 'request', label: L('通話記録の要約', 'Call summaries'), path: ['records', 'bulk', 'model', 'summaries'], base: 0 },
  ],
  baseline: { rules: [] },
  requirements: [
    {
      id: 'bulk-cost',
      pillar: 'cost',
      text: L('急がない要約を、急がない処理向けの安い料金で済ませる', 'Run the unhurried summaries at the lower rate meant for work that can wait'),
      check: { event: 'nightly', slot: 'bulk' },
      pass: L('急がない要約に合った、安い料金の方法で処理しました。', 'The summaries ran in the cheaper way that fits work that can wait.'),
      fail: L('急がない要約に、必要以上の料金を払いました。', 'The unhurried summaries cost more than they needed to.'),
    },
    {
      id: 'chat-cost',
      pillar: 'cost',
      text: L('同じ規程集を読ませる料金を、質問のたびに満額払わない', 'Do not pay the full rate for reading the same rulebook with every question'),
      check: { event: 'double', slot: 'prompt' },
      pass: L('質問が増えても、規程集を読ませる料金の伸びを抑えました。', 'As questions grew, the charge for reading the rulebook grew far less.'),
      fail: L('質問が増えた分だけ、規程集を読ませる料金も増えました。', 'The charge for reading the rulebook grew with every extra question.'),
    },
    {
      id: 'model-cost',
      pillar: 'cost',
      text: L('簡単な仕事に、必要以上に高いモデルを使わない', 'Do not use a needlessly expensive model for simple work'),
      check: { event: 'nightly', slot: 'model' },
      pass: L('簡単な要約を、料金の安いモデルで処理しました。', 'The simple summaries ran on a low-priced model.'),
      fail: L('簡単な要約にも、最も高いモデルの料金を払いました。', 'Even the simple summaries were charged at the rate of the most expensive model.'),
    },
    {
      id: 'quality',
      pillar: 'performance',
      text: L('例外規定がからむ難しい質問にも、規程どおりに答える', 'Answer hard questions about exceptions as the rulebook says'),
      check: { event: 'hard', flow: 'hard', step: 'overall', min: 0.99 },
      pass: L('難しい質問にも、規程どおりに答えました。', 'The hard questions were answered as the rulebook says.'),
      fail: L('難しい質問で、規程と違う回答が出ました。', 'Some hard questions got answers that did not match the rulebook.'),
    },
  ],
  events: [
    {
      id: 'nightly',
      icon: 'transfer',
      title: L('夜、数千件の通話記録を要約する', 'Thousands of call records to summarize at night'),
      desc: L('要約は決まった形式で、内容は単純です。処理は数時間で終わる量で、週末までに結果があれば足ります。', 'The summaries follow a fixed format and are simple. They take a few hours of processing, and results by the weekend are soon enough.'),
      load: { chat: 0, calls: 4 },
      rules: [
        {
          slot: 'bulk',
          when: { option: 'parallel' },
          verdict: 'bad',
          badge: L('割引なし', 'No discount'),
          why: L(
            'Standard ティアでは、急がない要約にも、すぐに返事がほしい処理と同じ料金がかかります。同時に送りすぎると、クォータに達してスロットリングされることもあります。待てる処理には、割引のあるバッチ推論や Flex ティアを使います。',
            'On the Standard tier the unhurried summaries pay the same rate as work that needs an answer right away. Sending too many calls at once can also hit a quota and be throttled. For work that can wait, use the discounted batch inference or Flex tier.',
          ),
        },
        {
          slot: 'bulk',
          when: { option: 'reserved' },
          verdict: 'bad',
          badge: L('昼は空き', 'Idle by day'),
          why: L(
            '容量の契約は、いつも大量の処理がある場合に向きます。夜の数時間しか使わないのに、使わない時間の分まで払いました。急がない処理のために容量を確保しておく必要もありません。',
            'A capacity commitment suits a load that is high all the time. This one is used for a few hours a night, yet the idle hours are paid for too. Work that can wait does not need guaranteed capacity.',
          ),
        },
        {
          slot: 'bulk',
          verdict: 'good',
          badge: L('まとめて処理', 'Run as a job'),
          why: L(
            'バッチ推論は、大量で急がない処理のための方法で、オンデマンドより安く使えます（対応するモデルの場合）。空いている容量で実行され、期限までの完了は保証されないので、遅れてもよい仕事に使い、終わらなかった分は出し直します。',
            'Batch inference is meant for bulk work that can wait, and costs less than on-demand (for models that support it). It runs as capacity allows and completion in time is not guaranteed, so use it where a delay is fine and resubmit what did not finish.',
          ),
        },
        {
          slot: 'model',
          when: { option: 'top' },
          verdict: 'bad',
          badge: { n: L('性能が過剰', 'Overpowered') },
          why: L(
            '形式の決まった要約は、小さなモデルでもこなせる仕事です。いちばん高性能なモデルを使っても結果はほとんど変わらず、トークンあたりの料金だけが上がりました。',
            'Summaries in a fixed format are work a small model can do. The most capable model barely changed the result and only raised the price per token.',
          ),
        },
        {
          slot: 'model',
          when: { option: 'small' },
          verdict: 'good',
          why: L(
            '形式の決まった要約は、小型のモデルで足りました。ただし、もう 1 つの用途でも足りるとは限りません。',
            'The small model was enough for summaries in a fixed format. That does not mean it is enough for the other use.',
          ),
        },
        {
          slot: 'model',
          verdict: 'good',
          why: L(
            '要約だけで評価したところ、小型のモデルが基準を満たしました。用途を分けて選ぶと、簡単で量の多い仕事に安いモデルを使えます。',
            'Tested on summaries alone, a small model met the pass mark. Choosing per use lets simple, high-volume work run on a cheaper model.',
          ),
        },
      ],
    },
    {
      id: 'double',
      icon: 'grow',
      title: L('昼のチャットの利用者が 2 倍になる', 'Twice as many people use the chat'),
      desc: L('質問も 2 倍になり、途切れなく届きます。どの質問にも同じ規程集が付き、質問より規程集のほうがずっと長い文章です。', 'Twice as many questions arrive, without a break. Each carries the same rulebook, which is far longer than the question itself.'),
      load: { chat: 2 },
      rules: [
        {
          slot: 'prompt',
          when: { option: 'full' },
          verdict: 'bad',
          badge: L('毎回 満額', 'Full rate'),
          why: L(
            '入力の料金は、トークンの数で決まります。同じ規程集でも質問のたびに全部が数えられるので、質問が 2 倍になると、その料金も 2 倍になりました。',
            'The input charge depends on the number of tokens. The same rulebook is counted in full with every question, so twice the questions meant twice that charge.',
          ),
        },
        {
          slot: 'prompt',
          when: { option: 'tail' },
          verdict: 'bad',
          badge: L('毎回 外れる', 'Always misses'),
          why: L(
            'プロンプトキャッシュが効くのは、先頭からチェックポイントまでが前回と同じときだけです。先頭の時刻が毎回変わるので、規程集は同じでもキャッシュに当たりません。書き込みの料金が通常の入力より高いモデルでは、使わないより高くつきます。',
            'Prompt caching works only when everything from the start to the checkpoint is the same as before. The time at the start changes on each call, so the cache misses even though the rulebook is the same. On models that charge more for cache writes than for normal input, this costs more than no caching.',
          ),
        },
        {
          slot: 'prompt',
          when: { option: 'trim' },
          verdict: 'warn',
          why: L(
            '入力トークンが減り、料金は下がりました。ただし、減らした章が必要な質問には答えられません。削ってよいのは、回答に使わない部分だけです。',
            'Fewer input tokens brought the charge down. But questions that need the removed chapters cannot be answered. Only cut what the answers never use.',
          ),
        },
        {
          slot: 'prompt',
          verdict: 'good',
          badge: L('キャッシュに命中', 'Cache hit'),
          why: L(
            '変わらない規程集を先頭に、変わる時刻と質問をその後ろに置いたので、2 回目からは規程集の部分をキャッシュから読めました。読み取りの料金は通常の入力より安く、応答も速くなります。有効期間は当たるたびに延びるので、質問が続く昼間は効き続けます。なお、多くの文書から答えを探すなら、必要な部分だけを検索して渡す RAG が向きます。',
            'The unchanging rulebook comes first and the changing time and question after it, so from the second call on the rulebook part was read from the cache. Cached reads cost less than normal input and responses get faster. Each hit renews the lifetime of the cache, so it keeps working while questions keep coming. To find answers across many documents, RAG, which retrieves and passes only the relevant parts, fits better.',
          ),
        },
      ],
    },
    {
      id: 'hard',
      icon: 'poison',
      title: L('例外規定がからむ難しい質問が届く', 'Hard questions about exceptions arrive'),
      desc: L('「海外赴任の途中で育児休業を取ったら、手当はどうなるか」のように、離れた章の例外を組み合わせないと答えられない質問が増えました。', 'More questions need exceptions from several distant chapters put together, such as what happens to an allowance when someone takes parental leave during a posting abroad.'),
      load: { chat: 1, hard: 0.6 },
      rules: [
        {
          slot: 'prompt',
          when: { option: 'trim' },
          verdict: 'bad',
          pass: { hard: 0.4 },
          badge: L('必要な章がない', 'Chapter missing'),
          why: L(
            '例外の章を省いていたので、モデルは答えの根拠を読めませんでした。料金を下げるために削るなら、回答の質が落ちないことを難しい質問でも確かめます。',
            'The chapters on exceptions had been left out, so the model never saw what the answer depends on. If you cut text to save money, check with hard questions too that the answers stay good.',
          ),
        },
        {
          slot: 'model',
          when: LC_TRIM,
          verdict: 'warn',
          why: L(
            '必要な章を受け取っていないので、どのモデルを選んでいても答えられない質問でした。',
            'Without the chapters it needed, no choice of model could have answered these questions.',
          ),
        },
        {
          slot: 'model',
          when: { option: 'small' },
          verdict: 'bad',
          pass: { hard: 0.5 },
          badge: { d: L('組み合わせを誤る', 'Mixes up rules') },
          why: L(
            'いくつもの例外を組み合わせる質問は、小型のモデルには難しすぎました。料金だけで選ばず、その用途の質問で基準を満たすかどうかを先に確かめます。',
            'Questions that combine several exceptions were too hard for the small model. Do not choose on price alone: first check that the model meets the pass mark on questions from that use.',
          ),
        },
        {
          slot: 'model',
          when: { option: 'top' },
          verdict: 'good',
          why: L(
            '最も高性能なモデルなので、難しい質問にも答えられました。ただし、それより小さいモデルで足りるかどうかは確かめていません。',
            'The most capable model handled the hard questions. Whether a smaller one would have been enough was never checked.',
          ),
        },
        {
          slot: 'model',
          verdict: 'good',
          why: L(
            'チャットの評価には難しい質問も入れていたので、小型のモデルは不合格になり、中位のモデルを選んでいました。基準を決めて比べると、質を保ったまま、いちばん安い選択ができます。',
            'The chat test included hard questions, so the small model had failed it and a mid-size model was chosen. Comparing against a pass mark finds the cheapest choice that keeps the quality.',
          ),
        },
      ],
    },
  ],
  solution: { bulk: 'batch', prompt: 'head', model: 'fit' },
  traps: [
    { pick: { bulk: 'parallel' }, fails: 'bulk-cost' },
    { pick: { bulk: 'reserved' }, fails: 'bulk-cost' },
    { pick: { prompt: 'full' }, fails: 'chat-cost' },
    { pick: { prompt: 'tail' }, fails: 'chat-cost' },
    { pick: { prompt: 'trim' }, fails: 'quality' },
    { pick: { model: 'top' }, fails: 'model-cost' },
    { pick: { model: 'small' }, fails: 'quality' },
  ],
  learnMore: [
    {
      title: L('モデル推論を高速化するためのプロンプトキャッシュ', 'Prompt caching for faster model inference'),
      url: L('https://docs.aws.amazon.com/ja_jp/bedrock/latest/userguide/prompt-caching.html', 'https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html'),
    },
    {
      title: L('バッチ推論を使用して複数のプロンプトを処理する', 'Process multiple prompts with batch inference'),
      url: L('https://docs.aws.amazon.com/ja_jp/bedrock/latest/userguide/batch-inference.html', 'https://docs.aws.amazon.com/bedrock/latest/userguide/batch-inference.html'),
    },
    {
      title: L('GENCOST01-BP01 Right-size model selection to optimize inference costs（英語）', 'GENCOST01-BP01 Right-size model selection to optimize inference costs'),
      url: L('https://docs.aws.amazon.com/ja_jp/wellarchitected/latest/generative-ai-lens/gencost01-bp01.html', 'https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/gencost01-bp01.html'),
    },
  ],
};
