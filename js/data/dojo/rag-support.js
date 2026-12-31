/** Support assistant with retrieval augmented generation. Format: docs/issues/architecture-dojo.md */
import { L } from './shared.js';

const RS_RAG = { slot: 'knowledge', option: 'rag' };
const RS_PER_COUNTRY = { slot: 'locale', option: 'per-country' };

/** The release slot describes updates of a knowledge base: draw it as a pass-through otherwise. */
const RS_RELEASE_UNUSED = { slot: 'release', when: { not: RS_RAG }, units: { r: 'bypass' } };
/** Metadata filters work on retrieval from a knowledge base. */
const RS_FILTER_UNUSED = { slot: 'locale', when: { all: [{ option: 'metadata' }, { not: RS_RAG }] }, units: { l: 'bypass' } };

export const scenario = {
  id: 'rag-support',
  genre: 'data',
  level: 'associate',
  exams: ['aip-c01', 'aif-c01', 'mla-c02'],
  title: L('国ごとに正しく答える AI サポート', 'An AI support assistant that is right in every country'),
  brief: L(
    '家電メーカーが、製品の質問に生成 AI で答えるサポート窓口を作ります。電源の電圧や規制は国ごとに違い、製品文書は毎日のように更新されます。更新が早く届き、壊れた文書が回答に混ざらず、どの国の利用者にもその国の内容で答える構成を選んでください。',
    'A maker of home appliances builds a support assistant that answers product questions with generative AI. Mains voltage and regulations differ by country, and the product documents change almost daily. Choose a design in which updates arrive quickly, broken documents stay out of the answers, and customers get the content for their own country.',
  ),
  source: {
    kind: 'case',
    site: L('AWS Machine Learning Blog（英語）', 'AWS Machine Learning Blog'),
    title: L('How Ring scales global customer support with Amazon Bedrock Knowledge Bases', 'How Ring scales global customer support with Amazon Bedrock Knowledge Bases'),
    url: L(
      'https://aws.amazon.com/blogs/machine-learning/how-ring-scales-global-customer-support-with-amazon-bedrock-knowledge-bases/',
      'https://aws.amazon.com/blogs/machine-learning/how-ring-scales-global-customer-support-with-amazon-bedrock-knowledge-bases/',
    ),
    note: L(
      'Ring が公開した事例から、国や地域をメタデータで絞り込む方法と、ナレッジベースを版ごとに作って評価してから本番に使う方法を参考にしました。ほかの選択肢、出来事、数値はこの教材の創作で、Ring で起きたことではありません。',
      'From the case published by Ring we took two decisions: filtering by locale metadata, and building a knowledge base per version that is evaluated before production use. The other options, the events and the numbers are ours and did not happen at Ring.',
    ),
  },
  layers: 4,
  zones: [],
  nodes: [
    { id: 'customers', layer: 0, lane: 0, glyph: 'users', label: L('各国の利用者', 'Customers in each country'), short: L('各国の\n利用者', 'Customers') },
    { id: 'writers', layer: 0, lane: 2, glyph: 'report', label: L('製品文書の担当者', 'Document writers'), short: L('文書の\n担当者', 'Document\nwriters') },
    { id: 'app', layer: 1, lane: 0, glyph: 'function', label: L('回答アプリ', 'Assistant app'), short: L('回答\nアプリ', 'Assistant\napp') },
    { id: 'docs', layer: 1, lane: 2, glyph: 'storage', label: L('製品文書（Amazon S3）', 'Product documents (Amazon S3)'), short: L('製品文書\n（S3）', 'Documents\n(S3)') },
    { id: 'locale-node', layer: 2, lane: 0, slot: 'locale', unit: 'l' },
    { id: 'release-node', layer: 2, lane: 2, slot: 'release', unit: 'r' },
    { id: 'knowledge-node', layer: 3, lane: 1, slot: 'knowledge', unit: 'k' },
  ],
  slots: [
    {
      id: 'knowledge',
      label: L('モデルに知識を渡す方法', 'How the model gets the knowledge'),
      ask: L('製品文書の内容を、モデルにどう使わせますか？', 'How does the model get to use the product documents?'),
      options: [
        {
          id: 'finetune',
          name: L('製品文書でモデルをファインチューニングする', 'Fine-tune a model on the product documents'),
          short: L('追加学習した\nモデル', 'Fine-tuned\nmodel'),
          desc: L('文書の内容を基盤モデルに追加で学習させ、そのカスタムモデルが質問に答えます。', 'A foundation model is trained further on the documents, and the resulting custom model answers the questions.'),
          glyph: 'model',
          attrs: { cost: 4, ops: 3 },
          units: { k: 'active' },
        },
        {
          id: 'prompt-all',
          name: L('すべての文書を毎回プロンプトに入れる', 'Put every document into each prompt'),
          short: L('全文書を\nプロンプトへ', 'All docs in\nthe prompt'),
          desc: L('質問のたびに S3 から文書を読み、全文を質問と一緒に基盤モデルへ渡します。', 'For each question the documents are read from S3 and passed in full to a foundation model with the question.'),
          glyph: 'model',
          attrs: { cost: 3, ops: 1 },
          units: { k: 'active' },
        },
        {
          id: 'rag',
          name: L('Amazon Bedrock Knowledge Bases で検索して渡す（RAG）', 'Retrieve with Amazon Bedrock Knowledge Bases (RAG)'),
          short: L('Knowledge\nBases', 'Knowledge\nBases'),
          desc: L('質問に近い部分を文書から検索し、それを質問に添えて基盤モデルへ渡します。', 'The passages closest to the question are retrieved from the documents and passed to a foundation model with the question.'),
          glyph: 'search',
          attrs: { managed: true, cost: 2, ops: 0 },
          units: { k: 'active' },
        },
      ],
    },
    {
      id: 'locale',
      label: L('国の分け方', 'Selecting the country'),
      ask: L('利用者の国に合った内容を、どう選びますか？', 'How is the content for the customer\'s country selected?'),
      options: [
        {
          id: 'hint',
          name: L('プロンプトで「利用者の国の内容で答えて」と指示する', 'Tell the model in the prompt to answer for the country'),
          short: L('プロンプト\nで指示', 'Prompt\ninstruction'),
          desc: L('全部の国の文書を対象にしたまま、利用者の国をプロンプトに書いてモデルに伝えます。', 'The documents of every country stay in scope, and the prompt tells the model which country the customer is in.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { l: 'active' },
        },
        {
          id: 'per-country',
          name: L('国ごとに同じ仕組みを 1 セットずつ作る', 'Build one complete copy of the system per country'),
          short: L('国ごとの\n環境', 'One stack\nper country'),
          desc: L('文書、知識を渡す仕組み、更新の仕組みを国ごとに分け、利用者の国の環境へ質問を送ります。', 'Documents, the way knowledge is supplied and the update process are separate for each country, and questions go to the copy for that country.'),
          glyph: 'hub',
          attrs: { cost: 3, ops: 3 },
          units: { l: 'active' },
        },
        {
          id: 'metadata',
          name: L('文書に国のメタデータを付け、検索時に絞り込む', 'Tag documents with a country and filter on retrieval'),
          short: L('メタデータ\nで絞り込み', 'Metadata\nfilter'),
          desc: L('文書ごとに国の属性を付けて 1 か所に置き、ナレッジベースの検索で利用者の国を条件に指定します。', 'All documents live in one place with a country attribute, and the search of the knowledge base is given the customer\'s country as a condition.'),
          glyph: 'config',
          attrs: { cost: 0, ops: 0 },
          units: { l: 'active' },
        },
      ],
    },
    {
      id: 'release',
      label: L('ナレッジベースの更新方法', 'Updating the knowledge base'),
      ask: L('文書の更新を、本番のナレッジベースにどう反映しますか？', 'How do document changes reach the production knowledge base?'),
      options: [
        {
          id: 'live',
          name: L('文書が変わるたびに、本番へすぐ同期する', 'Sync production at once, on every change'),
          short: L('本番へ\nすぐ同期', 'Sync live\nat once'),
          desc: L('S3 に文書が置かれるたびに、本番で使っているナレッジベースを同期します。', 'Every time a document lands in S3, the knowledge base used in production is synced.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
        {
          id: 'versioned',
          name: L('毎日新しい版を作り、評価してから本番に使う', 'Build a new version daily, evaluate it, then use it'),
          short: L('版を作り\n評価', 'Version and\nevaluate'),
          desc: L('更新した文書で別のナレッジベースを毎日作り、評価用の質問で試します。結果のよい版だけを本番に使います。', 'Each day a separate knowledge base is built from the updated documents and tried with a set of test questions. Only a version with good results is used in production.'),
          glyph: 'workflow',
          attrs: { cost: 1, ops: 1 },
          units: { r: 'active' },
        },
        {
          id: 'monthly',
          name: L('月に 1 回、まとめて本番へ同期する', 'Sync production once a month, all changes together'),
          short: L('月 1 回の\n同期', 'Monthly\nsync'),
          desc: L('文書の変更を 1 か月分ためて、決まった日に本番のナレッジベースを同期します。', 'A month of document changes is gathered, and the production knowledge base is synced on a fixed day.'),
          glyph: 'workflow',
          attrs: { cost: 0, ops: 0 },
          units: { r: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'questions', kind: 'request', label: L('質問', 'Questions'), path: ['customers', 'app', 'locale', 'knowledge'] },
    { id: 'updates', kind: 'request', label: L('文書の更新', 'Document updates'), path: ['writers', 'docs', 'release', 'knowledge'], base: 0, count: false },
    { id: 'broken', kind: 'hostile', label: L('壊れた文書', 'Broken document'), path: ['writers', 'docs', 'release', 'knowledge'], base: 0, count: false },
  ],
  baseline: {
    rules: [RS_RELEASE_UNUSED, RS_FILTER_UNUSED],
  },
  requirements: [
    {
      id: 'fresh',
      pillar: 'reliability',
      text: L('直した文書の内容が、翌日までに回答へ反映される', 'Corrected documents show up in the answers by the next day'),
      check: { event: 'update', flow: 'questions', step: 'settled', min: 0.99 },
      pass: L('直した内容で答えられるようになりました。', 'The answers now use the corrected content.'),
      fail: L('翌日になっても、直す前の内容で答えていました。', 'The next day, answers still used the old content.'),
    },
    {
      id: 'safe',
      pillar: 'operations',
      text: L('壊れた文書を、本番で使う前に見つける', 'Catch broken documents before production uses them'),
      check: { event: 'update', slot: ['release', 'knowledge'] },
      pass: L('壊れた文書を含む版は評価で見つかり、本番には使われませんでした。', 'The version with the broken document was caught in evaluation and never used in production.'),
      fail: L('文書の問題を本番の手前で見つけ、使わずに済ませる仕組みがありませんでした。', 'Nothing caught the problem before production and kept the document out.'),
    },
    {
      id: 'country',
      pillar: 'performance',
      text: L('どの国の利用者にも、その国の文書をもとに答える', 'Answer every customer from the documents of their own country'),
      check: { event: 'new-country', flow: 'questions', step: 'overall', min: 0.99 },
      pass: L('新しい国の利用者にも、その国の文書をもとに答えました。', 'Customers in the new country were answered from their own country\'s documents.'),
      fail: L('ほかの国の内容が、回答に混ざりました。', 'Content from other countries got into the answers.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（国の数だけ環境を増やさない）', 'Keep the cost index at 3 or below (no extra stack per country)'),
      check: { metric: 'cost', max: 3 },
      pass: L('1 つの仕組みを全部の国で使い、コスト指数を目安の範囲に収めました。', 'One system serves every country, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。国ごとの環境、モデルの再学習、長いプロンプトは、国や文書が増えるほど費用がかさみます。', 'The cost index is over the target. A stack per country, retraining a model and long prompts cost more as countries and documents are added.'),
    },
  ],
  events: [
    {
      id: 'update',
      icon: 'update',
      title: L('文書をまとめて修正する', 'A batch of documents is corrected'),
      desc: L('多くの製品文書を直しました。その中に、変換ミスで本文が欠けた文書が混ざっています。', 'Many product documents were corrected. Among them is one that lost part of its text in a conversion error.'),
      load: { updates: 0.8, broken: 0.4 },
      settled: { load: { broken: 0 } },
      rules: [
        RS_FILTER_UNUSED,
        {
          slot: 'knowledge',
          when: { option: 'finetune' },
          verdict: 'bad',
          pass: { questions: 0.7, updates: 0 },
          stop: { questions: 'stale', updates: 'fail' },
          badge: L('学習した時点の知識', 'Knowledge as trained'),
          why: L(
            'ファインチューニングしたモデルの知識は、学習した時点のものです。直した内容を覚えさせるには、数時間から数日かかる再学習が必要で、頻繁に変わる文書には向きません。欠けた文書に気づかず学習させると、さらに学習し直すことになります。',
            'A fine-tuned model knows what it was trained on. Learning the corrections takes another training run of a few hours to days, which does not suit documents that change often. If the broken document goes unnoticed into training, the run has to be repeated.',
          ),
        },
        {
          slot: 'knowledge',
          when: { option: 'prompt-all' },
          verdict: 'bad',
          impact: { pass: { questions: 0.8 }, badge: L('欠けた文書も使用', 'Broken text used') },
          why: L(
            '毎回 S3 から読むので、直した内容はすぐに使われました。ただし、欠けた文書も同じようにすぐ使われ、誰かが気づいて直すまで、誤った回答が続きました。',
            'The documents are read from S3 each time, so corrections took effect at once. So did the broken document, and wrong answers continued until someone noticed and repaired it.',
          ),
        },
        RS_RELEASE_UNUSED,
        {
          slot: 'release',
          when: { option: 'versioned' },
          verdict: 'good',
          impact: {
            pass: { broken: 0 },
            stop: { broken: 'block' },
            badge: L('新しい版を評価中', 'Evaluating new version'),
          },
          settled: { badge: L('直した版を本番へ', 'Fixed version live') },
          why: L(
            '新しい版を別のナレッジベースとして作り、評価用の質問で検索の正確さと回答の質を比べました。文書が欠けた版は点数が下がったので本番に使わず、直した版だけを採用しました。前の版を残しておけば、切り戻しもできます。',
            'The new version was built as a separate knowledge base, and test questions compared retrieval accuracy and answer quality. The version with the broken document scored lower and was not used; only the repaired version was. Keeping earlier versions also makes a rollback possible.',
          ),
        },
        {
          slot: 'release',
          at: 'knowledge',
          when: { option: 'live' },
          verdict: 'bad',
          impact: { pass: { questions: 0.8 }, badge: L('欠けた文書も使用', 'Broken text used') },
          why: L(
            '同期が終わると、追加や変更のあった文書が検索の対象になります。直した内容は早く届きましたが、欠けた文書も本番に入り、誰かが気づいて直すまで誤った回答が続きました。',
            'After a sync, added and changed documents become searchable. Corrections arrived quickly, but the broken document went live too, and wrong answers continued until someone noticed and repaired it.',
          ),
        },
        {
          slot: 'release',
          at: 'knowledge',
          verdict: 'bad',
          pass: { questions: 0.7, updates: 0, broken: 0 },
          stop: { questions: 'stale', updates: 'queue', broken: 'queue' },
          badge: L('先月の内容のまま', 'Still last month'),
          why: L(
            '文書を直しても、同期するまでナレッジベースには反映されません。次の同期の日まで、直す前の内容で答え続けます。しかも、欠けた文書を確かめる工程がないので、その日に一緒に本番へ入ります。',
            'Corrected documents do not reach the knowledge base until it is synced. Answers keep using the old content until the next sync day. Nothing checks the broken document either, so it goes live on that same day.',
          ),
        },
      ],
    },
    {
      id: 'new-country',
      icon: 'globe',
      title: L('販売する国が増える', 'Sales start in another country'),
      desc: L('新しい国で販売を始めました。その国の利用者から、電源の電圧や保証についての質問が届きます。', 'Sales began in a new country, and its customers ask about mains voltage and warranty.'),
      load: { questions: 2 },
      rules: [
        RS_RELEASE_UNUSED,
        {
          slot: 'knowledge',
          when: { option: 'rag' },
          verdict: 'good',
          why: L(
            '知識がモデルの外にあるので、新しい国の文書を加えて同期すれば、再学習なしで使えます。回答には、もとになった文書への引用も付けられます。',
            'The knowledge lives outside the model, so documents for the new country are usable after a sync, with no retraining. Answers can also cite the documents they are based on.',
          ),
        },
        {
          slot: 'knowledge',
          when: { all: [{ option: 'finetune' }, RS_PER_COUNTRY] },
          verdict: 'warn',
          why: L(
            '国ごとにモデルを分けたので、ほかの国の内容は混ざりませんでした。ただし、国が増えるたびにモデルの学習が必要です。回答がどの文書に基づくかも示せません。',
            'With one model per country, content did not get mixed. But each new country needs another training run, and the answers cannot point to the document they come from.',
          ),
        },
        {
          slot: 'knowledge',
          when: { option: 'finetune' },
          verdict: 'bad',
          pass: { questions: 0.6 },
          why: L(
            '全部の国の文書を 1 つのモデルに学習させたので、ほかの国の内容が回答に混ざりました。メタデータによる絞り込みは検索の機能なので、モデルが学習した知識には使えません。',
            'One model was trained on the documents of every country, so other countries\' content got into the answers. Metadata filtering is a feature of retrieval and cannot be applied to what a model has learned.',
          ),
        },
        {
          slot: 'knowledge',
          when: { all: [{ option: 'prompt-all' }, RS_PER_COUNTRY] },
          verdict: 'warn',
          why: L(
            'その国の文書だけを渡したので、内容は混ざりませんでした。ただし、質問のたびに全文を渡すので、文書が増えるほど入力トークンが増え、料金も上がります。',
            'Only that country\'s documents were passed, so nothing got mixed. But the full text goes along with every question, so more documents mean more input tokens and a higher charge.',
          ),
        },
        {
          slot: 'knowledge',
          verdict: 'bad',
          pass: { questions: 0.7 },
          why: L(
            '全部の国の文書をプロンプトに入れたので、ほかの国の内容が回答に混ざりました。検索をしないので、ナレッジベースのメタデータフィルターも使えません。文書をそのまま渡す方法は、1 つの文書について尋ねるときに向きます。',
            'The prompt held the documents of every country, so other countries\' content got into the answers. Nothing is retrieved, so the metadata filters of a knowledge base do not apply either. Passing documents as they are suits questions about a single document.',
          ),
        },
        {
          slot: 'locale',
          when: { all: [{ option: 'metadata' }, RS_RAG] },
          verdict: 'good',
          badge: L('国 = 利用者の国', 'country = own'),
          why: L(
            '検索のときに国の属性でフィルターをかけたので、利用者の国の文書だけが検索結果に入りました。新しい国の文書に属性を付けて加えるだけで済み、国ごとの環境は要りません。',
            'The search was filtered on the country attribute, so only documents for the customer\'s country were in the results. A new country just means adding tagged documents, not another stack.',
          ),
        },
        RS_FILTER_UNUSED,
        {
          slot: 'locale',
          at: 'knowledge',
          when: { all: [{ option: 'hint' }, RS_RAG] },
          verdict: 'bad',
          pass: { questions: 0.7 },
          why: L(
            '検索は、質問と意味の近い部分を選びます。同じ製品の文書は国が違っても似ているので、ほかの国の文書も結果に入りました。回答の指示を変えても、検索される範囲は絞られません。',
            'Retrieval picks passages that are close in meaning to the question. Documents for the same product look alike across countries, so other countries\' documents were in the results. An instruction about the answer does not narrow what is searched.',
          ),
        },
        {
          slot: 'locale',
          when: { option: 'per-country' },
          verdict: 'warn',
          badge: L('1 セット追加', 'One more stack'),
          why: L(
            '環境が分かれているので、国の取り違えは起きませんでした。ただし、国が 1 つ増えるたびに同じ仕組みを作り、更新し、監視することになります。',
            'Separate stacks kept the countries apart. But each new country means building, updating and monitoring one more copy of the same system.',
          ),
        },
      ],
    },
  ],
  solution: { knowledge: 'rag', locale: 'metadata', release: 'versioned' },
  traps: [
    { pick: { knowledge: 'finetune' }, fails: 'fresh' },
    { pick: { knowledge: 'prompt-all' }, fails: 'country' },
    { pick: { locale: 'hint' }, fails: 'country' },
    { pick: { locale: 'per-country' }, fails: 'cost' },
    { pick: { release: 'live' }, fails: 'safe' },
    { pick: { release: 'monthly' }, fails: 'fresh' },
  ],
  learnMore: [
    {
      title: L('検索拡張生成（RAG）とファインチューニングの比較', 'Comparing Retrieval Augmented Generation and fine-tuning'),
      url: L('https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/retrieval-augmented-generation-options/rag-vs-fine-tuning.html', 'https://docs.aws.amazon.com/prescriptive-guidance/latest/retrieval-augmented-generation-options/rag-vs-fine-tuning.html'),
    },
    {
      title: L('クエリとレスポンスの生成を設定してカスタマイズする（メタデータのフィルター）', 'Configure and customize queries and response generation (metadata filters)'),
      url: L('https://docs.aws.amazon.com/ja_jp/bedrock/latest/userguide/kb-test-config.html', 'https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-config.html'),
    },
    {
      title: L('Amazon Bedrock ナレッジベースとデータを同期する', 'Sync your data with your Amazon Bedrock knowledge base'),
      url: L('https://docs.aws.amazon.com/ja_jp/bedrock/latest/userguide/kb-data-source-sync-ingest.html', 'https://docs.aws.amazon.com/bedrock/latest/userguide/kb-data-source-sync-ingest.html'),
    },
    {
      title: L('Amazon Bedrock の評価を使用して RAG ソースのパフォーマンスを評価する', 'Evaluate the performance of RAG sources using Amazon Bedrock evaluations'),
      url: L('https://docs.aws.amazon.com/ja_jp/bedrock/latest/userguide/evaluation-kb.html', 'https://docs.aws.amazon.com/bedrock/latest/userguide/evaluation-kb.html'),
    },
  ],
};
