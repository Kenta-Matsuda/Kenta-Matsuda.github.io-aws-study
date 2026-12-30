/**
 * changelog.js — 「みなさんの声で改善しました」パネルに出す変更履歴（docs/issues/feedback-pulse.md）。
 *
 * フィードバックを送った人に「届いて、反映された」ことを見せるための一覧。利用者に見える変更を
 * リリースしたら、同じ PR でここへ 1 件追記する（新しい順に並べなくてよい。表示側で並べ替える）。
 *
 * 書き方:
 * - `date` は main にマージされた日（YYYY-MM-DD）。未来の日付の項目は、その日まで表示されない。
 * - `ja` / `en` は利用者にとって何が変わったかを 1 文で。実装の話は書かない。
 * - `fromFeedback: true` を付けてよいのは、きっかけが利用者のフィードバック issue
 *   （タイトルが `[Feedback] …` の issue）だと `ref` で示せるものだけ。運営側の発案や、
 *   フィードバック issue を「関連」として挙げているだけの変更には付けない。
 * - `ref` は根拠（issue / PR 番号）。画面には出さない。
 * - 本番でまだ使えない機能は載せない（例: グローバル XP ランキング #32 / PR #242 は
 *   クライアントがマージ済みでも、バックエンドの `/leaderboard` を公開するまで載せない）。
 */

export const CHANGELOG = Object.freeze([
  {
    id: 'name-entry',
    date: '2026-12-30',
    fromFeedback: false,
    ref: 'PR #338',
    ja: 'ユーザー名を、トップページと設定からも登録できるようにしました。',
    en: 'You can now add your name from the home page and the settings.',
  },
  {
    id: 'mascot-wardrobe',
    date: '2026-12-30',
    fromFeedback: true,
    ref: '#337 / PR #340',
    ja: 'ナビ丸の体の色と本の色を別々に選べるようにし、ためた XP で交換できるアイテムを 12 種類追加しました。',
    en: "You can now choose Navimaru's body and book colors separately, and exchange your XP for 12 items to wear.",
  },
  {
    id: 'exam-versions-2026-12',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'exam-versions-2026-12 / PR #294',
    ja: '新しい試験バージョン（SAP-C03・DVA-C03）に切り替え、MLA-C02 の教材を追加しました。これまでの学習記録は引き継がれます。',
    en: 'Switched to the new exam versions (SAP-C03 and DVA-C03) and added MLA-C02 study content. Your study records carry over.',
  },
  {
    id: 'bad-vote-reason',
    date: '2026-12-31',
    fromFeedback: false,
    ref: 'bad-vote-reason',
    ja: 'クイズの Good / Bad を1問ごとに付けられるようにし、Bad のときは「解説が分かりにくい」などの理由も選べるようにしました。',
    en: 'Good / Bad in quizzes now applies to each question, and after a Bad you can pick a reason such as "The explanation is unclear".',
  },
  {
    id: 'architecture-dojo',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'architecture-dojo',
    ja: '構成を組み立てて、障害やアクセス急増に耐えられるかを試せる「アーキテクチャ道場」を追加しました。',
    en: 'Added the Architecture Dojo, where you assemble a design and test it against failures and traffic surges.',
  },
  {
    id: 'slim-texts',
    date: '2026-12-30',
    fromFeedback: false,
    ref: 'slim-texts',
    ja: '見れば分かる説明や重なっていた文を減らし、画面をすっきりさせました。',
    en: 'Removed notes that said what the screen already shows, so pages are shorter.',
  },
  {
    id: 'home-entrance',
    date: '2026-12-30',
    fromFeedback: true,
    ref: 'exam-home / #329 #330',
    ja: 'トップページを、星や本が空を流れ、ナビ丸が歩く夜空の入口に作り直しました。名前を登録していると、ナビ丸が名前で呼びます。',
    en: 'The home page is now a moving night sky where the mascot walks around and greets you by the name you registered.',
  },
  {
    id: 'exam-home',
    date: '2026-12-29',
    fromFeedback: false,
    ref: 'exam-home',
    ja: 'すべての試験を一覧できるトップページを追加しました。前回の試験の続きも、ここから 1 タップで開けます。',
    en: 'Added a top page that lists every exam. You can also pick up the exam you studied last from there in one tap.',
  },
  {
    id: 'daily-question-exam',
    date: '2026-12-30',
    fromFeedback: true,
    ref: 'daily-hub / #328',
    ja: '「今日の1問」に、選んでいる試験の問題が出るようになりました（日本語表示のとき）。',
    en: 'In Japanese, the question of the day now comes from the exam you selected.',
  },
  {
    id: 'daily-hub',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'daily-hub / PR #292',
    ja: 'トップに「今日の1問」とログインスタンプを追加し、名前を入力しなくても始められるようにしました。',
    en: 'Added a question of the day and login stamps to the top page, and you can now start without entering a name.',
  },
  {
    id: 'share-cards',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'share-cards / PR #291',
    ja: '学習記録を画像カードにして、X に投稿できるようにしました。',
    en: 'You can now turn your study record into an image card and post it on X.',
  },
  {
    id: 'mobile-first-dashboard',
    date: '2026-12-29',
    fromFeedback: false,
    ref: 'mobile-first-dashboard',
    ja: 'スマホで見やすいように、学習ダッシュボードの横に動く表示をやめて、縦に並ぶカードにまとめました。',
    en: 'The study dashboard no longer slides sideways: it is now a simple column of cards that is easier to read on a phone.',
  },
  {
    id: 'case-lessons-options',
    date: '2026-12-30',
    fromFeedback: false,
    ref: 'case-lessons / #324',
    ja: '「ケースで学ぶ」の選択肢を短くそろえ、文の長さで正解が分からないようにしました。',
    en: 'Case lessons now show short options of similar length, so the length no longer gives the answer away.',
  },
  {
    id: 'case-lessons',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'case-lessons / PR #290',
    ja: 'APIキーなしで、実際の構築事例から判断のポイントを学べる「ケースで学ぶ」を追加しました。',
    en: 'Added case-based lessons: learn the decision points of real architecture cases, with no API key needed.',
  },
  {
    id: 'brand-mascot',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'brand-mascot / PR #289',
    ja: 'アイコンを一新し、マスコットが学習を応援するようになりました。',
    en: 'Refreshed the app icon, and a new mascot now cheers you on.',
  },
  {
    id: 'mascot-navimaru',
    date: '2026-12-30',
    fromFeedback: false,
    ref: 'brand-mascot / PR #322',
    ja: 'ナビ丸が、本の帽子をかぶった新しい姿になりました。設定で 6 色から選べて、色ごとに性格も変わります。',
    en: 'Navimaru has a new look with an open book for a hat. Pick one of six colors in Settings, each with its own personality.',
  },
  {
    id: 'exam-form-questions',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'exam-generation-progressive / PR #287',
    ja: '模擬問題の文の長さや選択肢の作りを本番試験の形式に近づけ、1 問目をすぐ始められるようにしました。',
    en: 'Practice questions now follow the real exam format more closely in length and answer choices, and the first question starts right away.',
  },
  {
    id: 'one-tap-feedback',
    date: '2026-12-25',
    fromFeedback: false,
    ref: 'feedback-pulse',
    ja: '問題セットの評価や「この問題を報告」を、ワンタップで送れるようにしました。',
    en: 'You can now rate a question set or report a question with a single tap.',
  },
  {
    id: 'keyboard-quiz',
    date: '2026-12-24',
    fromFeedback: false,
    ref: '#277 / PR #282',
    ja: 'クイズをキーボードだけで解けるようにし、ダイアログを開閉したときのフォーカス移動を整えました。',
    en: 'Quizzes can be completed with the keyboard alone, and focus now moves correctly when dialogs open and close.',
  },
  {
    id: 'trust-privacy-pages',
    date: '2026-12-24',
    fromFeedback: false,
    ref: '#275 / PR #281',
    ja: '運営方針と、データの取り扱いを説明するページを公開しました。',
    en: 'Published pages explaining our editorial policy and how your data is handled.',
  },
  {
    id: 'exam-lifecycle-sources',
    date: '2026-12-24',
    fromFeedback: false,
    ref: '#273 / PR #283',
    ja: '試験バージョンの改定・廃止のお知らせと、その出典を更新しました。',
    en: 'Refreshed the exam version change and retirement notices, and their sources.',
  },
  {
    id: 'cards-all-exams',
    date: '2026-10-24',
    fromFeedback: true,
    ref: '#225 / PR #264',
    ja: '全 13 資格の問題生成に「何を問うか」のカードを組み込み、出題テーマの偏りを減らしました。',
    en: 'Question generation for all 13 exams now draws on topic cards, so practice sets cover a wider range of themes.',
  },
  {
    id: 'one-button-feedback',
    date: '2026-10-18',
    fromFeedback: true,
    ref: '#247 / PR #248',
    ja: 'フィードバックを、別のサイトへ移動せずボタン 1 つで送れるようにしました。',
    en: 'Feedback can now be sent with a single button, without leaving the site.',
  },
  {
    id: 'account-free-feedback',
    date: '2026-10-12',
    fromFeedback: true,
    ref: '#162 #167 / PR #231',
    ja: 'アカウントなしでフィードバックを送れるようにし、画像も添付できるようにしました。',
    en: 'Feedback no longer needs an account, and you can attach screenshots.',
  },
  {
    id: 'exam-sets-resume',
    date: '2026-10-12',
    fromFeedback: true,
    ref: '#225 / PR #233',
    ja: '生成した問題を 1 問ごとに保存し、中断したところから再開できるようにしました。',
    en: 'Generated questions are saved one by one, so an interrupted set can be resumed.',
  },
  {
    id: 'missions',
    date: '2026-10-10',
    fromFeedback: true,
    ref: '#193 / PR #206',
    ja: 'デイリー・ウィークリー・マンスリーのミッションと、達成時の XP を追加しました。',
    en: 'Added daily, weekly and monthly missions with XP rewards.',
  },
  {
    id: 'ai-current-service-names',
    date: '2026-10-09',
    fromFeedback: true,
    ref: '#202 / PR #203',
    ja: 'AI チューターが古いサービス名で答えてしまう問題を修正しました。',
    en: 'Fixed the AI tutor answering with outdated service names.',
  },
  {
    id: 'english-explanations',
    date: '2026-10-09',
    fromFeedback: true,
    ref: '#221 / PR #222',
    ja: '英語表示のときに AI 解説が日本語で返ってくる問題を修正しました。',
    en: 'Fixed AI explanations coming back in Japanese when the site is set to English.',
  },
  {
    id: 'exam-date-countdown',
    date: '2026-09-12',
    fromFeedback: true,
    ref: '#200 / PR #205',
    ja: '受験予定日までのカウントダウンを追加しました。',
    en: 'Added a countdown to your planned exam date.',
  },
  {
    id: 'task-statements',
    date: '2026-09-12',
    fromFeedback: true,
    ref: '#191 #192 / PR #196',
    ja: 'ロードマップのタスクステートメントを表示・コピーできるようにしました。',
    en: 'Task statements in the roadmap can now be shown and copied.',
  },
  {
    id: 'resource-search',
    date: '2026-09-10',
    fromFeedback: true,
    ref: '#189 / PR #198',
    ja: '掲載している学習リソースを横断検索できるようにしました。',
    en: 'Added search across all listed study resources.',
  },
  {
    id: 'mobile-copy-button',
    date: '2026-09-07',
    fromFeedback: true,
    ref: '#165 / PR #180',
    ja: 'スマホで AI 回答のコピーボタンが見切れる問題を修正しました。',
    en: 'Fixed the copy button being cut off under AI answers on phones.',
  },
  {
    id: 'no-key-practice-exam',
    date: '2026-09-06',
    fromFeedback: true,
    ref: '#124 / PR #130',
    ja: 'API キーなしで受けられる本番形式の模擬試験を追加しました。',
    en: 'Added a timed, exam-format practice exam that works without an API key.',
  },
  {
    id: 'more-titles',
    date: '2026-12-30',
    fromFeedback: false,
    ref: 'PR #339',
    ja: '称号を9種類から20種類に増やしました。これまでに取った称号は、そのまま残ります。',
    en: 'There are now 20 titles instead of 9. Titles you already hold stay with you.',
  },
].map((entry) => Object.freeze(entry)));

/** Localised text of an entry ('ja' → Japanese, anything else → English). */
export function changelogText(entry, locale) {
  if (!entry) return '';
  return locale === 'ja' ? entry.ja : entry.en;
}
