/**
 * feature-poll.js — 「次に欲しい機能は？」の投票候補（docs/issues/feedback-pulse.md）。
 *
 * 候補は、検討中・未着手のロードマップ項目から選ぶ（思いつきで足さない）。各候補の
 * `ref` に根拠となる issue / ドキュメントを書く。実装が決まったもの・実装済みのものは
 * 候補から外し、js/data/changelog.js に載せる。
 *
 * - `id` はポーリングの世代。候補を入れ替えたら変える（例: '2027-03'）。変えると、利用者の
 *   以前の投票は新しい投票に引き継がれず、もう一度だけ案内カードが出る。
 * - 候補の `id` は集計キー（`pulse|feature|<pollId>|<featureId>`）になるので、公開後は
 *   変えない。英小文字・数字・アンダースコアのみ、40 文字以内。
 * - `ja` / `en` は 1 タップで選べる短い文（全角 28 文字 / 半角 60 文字以内が目安）。
 * - 「その他」の自由記述欄は UI 側で常に付く（ここには書かない）。
 */

export const FEATURE_POLL = Object.freeze({
  id: '2026-12',
  options: Object.freeze([
    Object.freeze({
      id: 'ai_without_key',
      ja: 'APIキーなしで AI 解説・AI 作問を使える',
      en: 'AI explanations and quizzes without my own API key',
      ref: 'docs/action-required/issue-117-backend-implementation-plan.md フェーズ 4（#117）',
    }),
    Object.freeze({
      id: 'push_reminders',
      ja: 'アプリを閉じていても届く学習リマインダー',
      en: 'Study reminders that arrive even when the app is closed',
      ref: 'docs/action-required/streak-push-notifications.md（#107）',
    }),
    Object.freeze({
      id: 'device_sync',
      ja: '学習記録をスマホと PC で同期・バックアップ',
      en: 'Sync and back up my progress across devices',
      ref: 'docs/issues/local-missions-193.md / ai-answer-mobile-and-portability-165.md（バックエンド前提の将来項目）',
    }),
    Object.freeze({
      id: 'background_generation',
      ja: '模擬試験の生成が終わったら通知で知らせる',
      en: 'Notify me when a practice exam has finished generating',
      ref: 'docs/action-required/issue-119-background-generation-notifications.md（#119）',
    }),
    Object.freeze({
      id: 'saved_explanations',
      ja: 'AI 解説を保存して、あとから見返す',
      en: 'Save AI explanations and revisit them later',
      ref: 'docs/issues/ai-answer-mobile-and-portability-165.md「解説のローカル保存 + 一覧」（#165）',
    }),
  ]),
});

/** Localised label of an option ('ja' → Japanese, anything else → English). */
export function featureLabel(option, locale) {
  if (!option) return '';
  return locale === 'ja' ? option.ja : option.en;
}
