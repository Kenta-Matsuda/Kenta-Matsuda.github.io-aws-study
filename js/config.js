// 公開（UIで選択可能）にする試験IDをここで制御します。
// まずは ANS と CLF を公開（切り替え動作確認用）。
// 13 certifications. MLA is listed twice while both versions can be studied for:
// MLA-C02 (generally available from 2027-01-14) and MLA-C01 (last exam day 2027-01-13).
export const PUBLIC_EXAM_IDS = ['clf-c02', 'aif-c01', 'saa-c03', 'sap-c03', 'ans-c01', 'dva-c03', 'mla-c02', 'mla-c01', 'dea-c01', 'soa-c03', 'dop-c02', 'aip-c01', 'scs-c03', 'aib-c01'];

export const DEFAULT_EXAM_ID = 'clf-c02';

// Gemini models change over time; keep a small fallback list.
// The app will try these in order when calling the API.
export const GEMINI_MODEL_CANDIDATES = [
	// Prefer latest preview first (Google may change availability over time)
	'gemini-3.1-flash-lite',

	// Fallbacks
	'gemini-2.5-flash',
	'gemini-2.5-pro',
    'gemini-3-flash-preview',
    'gemini-3.1-pro-preview',
];

// X(Twitter) のカード画像は、URL先のHTMLにあるOG metaを読みます。
// milestoneごとのOG画像(assets/og/*.png)を用意したIDだけ、/share/{id}.html を用意してください。
// ここに入っていないIDは share URL を使わず、通常のページURLを投稿します。
export const MILESTONE_SHARE_PAGE_IDS = [
	'beginner', 'rookie', 'traveler', 'architect', 'builder', 'solution_architect', 'guide',
	'senior_architect', 'artisan', 'specialist', 'navigator', 'strategist', 'master', 'grandmaster',
	'king', 'emperor', 'wise', 'sage', 'legend', 'beyond',
];

// OpenAI models – tried in order, similar to Gemini candidates.
// GPT-5 mini is affordable and suitable for 13–17 users who cannot use Google AI Studio.
export const OPENAI_MODEL_CANDIDATES = [
	'gpt-5-mini',
	'gpt-5',
];


// AI信頼性設定: ハルシネーション防止のための制約
export const AI_RELIABILITY_CONFIG = {
  // AI回答に必ず含めるべき参照ソースのドメイン
  trustedSourceDomains: [
    'docs.aws.amazon.com',
    'aws.amazon.com',
    'repost.aws',
    'd1.awsstatic.com',
  ],
  // 解説内にURL参照がない場合に追加する注記
  noSourceDisclaimer: '※ 正確な情報はAWS公式ドキュメントで確認してください。',
  // AIの温度パラメータ (低い=より保守的な回答)
  temperature: 0.3,
};

// フィードバック収集バックエンド（infra/feedback, issue #162 / #167）の Lambda Function URL。
// 空文字ならバックエンド未デプロイとして扱い、フィードバックは従来どおり GitHub の
// 事前入力 issue 画面へ、Good/Bad 投票は端末内（localStorage）のみに保存します。
export const FEEDBACK_API_URL = 'https://wneqwkukpmgsg2jdl7tstu3rcu0jezij.lambda-url.ap-northeast-1.on.aws';
