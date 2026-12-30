# 要人間対応チェックリスト

- 最終更新日: 2026-12-29
- 対象範囲: `docs/action-required/` にある人間側の要対応事項（AWS 操作など、エージェントが実行できない作業）を、リポジトリ上で俯瞰できるチェックリストにしたもの
- 生成元: `scripts/list-action-required.mjs`（各ファイルの冒頭ステータス行・タイトル・種別・関連 issue を機械的に抽出）。`node scripts/list-action-required.mjs --write` で再生成できます。手で編集せず、元ファイルを直してから再生成してください。
- 出典/参照: issue #184 / `docs/action-required/README.md`

未対応: 15 件 / 完了: 0 件 / 合計: 15 件

## 未対応（要対応）

- [ ] [試験バージョンと学習コンテンツの鮮度管理](exam-content-freshness.md) — 🟡 対応中 / 種別: コンテンツ調査 / 人間レビュー / 移行実装 — 関連: #273 / #241 / #269
- [ ] [フィードバック・パルス専用の受け口（バックエンド）](feedback-pulse-backend.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンドの拡張とデプロイ / プロダクト判断） — 関連: [フィードバックを増やす仕組み](../issues/feedback-pulse.md) / #167（Good / Bad の集約。同じ `/votes` を使用）/ #162（`/feedback`）
- [ ] [グローバルリーダーボード（毎日 / 毎週 / 毎月 / 累積の XP ランキング）](global-leaderboard.md) — 🟡 対応中 / 種別: 要人間対応（バックエンド / AWS インフラ） — 関連: #32
- [ ] [バックエンド実装計画（コマンドレベルの具体案 / 人間対応事項を含む）](issue-117-backend-implementation-plan.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンド / AWS インフラ） — 関連: #117 と関連 #109 #119 #32 #107
- [ ] [サイトを離れても続くバックグラウンド問題生成と、完了時のプッシュ通知](issue-119-background-generation-notifications.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンド / Web Push サービス） — 関連: #119（関連: #117 バックエンド化アンブレラ / #107 ストリーク用プッシュ通知）
- [ ] [Web/AI 検索での発見性向上（SEO / AI 検索対策）](issue-125-seo-discoverability.md) — 🔴 未対応（要対応） / 種別: 外部サービス設定 / 手動確認 — 関連: #125
- [ ] [AIチャットが実在する試験を「存在しない」と否定し別試験にすり替える問題（一次情報グラウンディング）](issue-138-ai-chat-exam-grounding.md) — 🔴 未対応（要対応） / 種別: 要人間対応（AWS リモート MCP をブラウザから使うためのプロキシ設置の意思決定 / トークンコストの方針） — 関連: #138（関連 #109 / PR #113 / PR #135 / PR #139）
- [ ] [GitHub アカウント無しで issue を登録できるようにする（Lambda 経由の投稿プロキシ）](issue-162-account-free-issue-submission.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンド / AWS インフラ / GitHub App の資格情報管理） — 関連: #162（本件） / #101 #100（クライアント側で下げられる摩擦は対応済み: [フィードバックのハードルを下げる](../issues/feedback-nudge-and-account-free.md)） / #166（画像添付の自動化も同じ経路に載る） / [バックエンド実装計画（アンブレラ）](issue-117-backend-implementation-plan.md)
- [ ] [NotebookLM 向け学習パックと学習分析 API（保存 / 他 SaaS 連携）](issue-165-notebooklm-pack-and-apis.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンド / 検索基盤 / API 提供）。一部要素はクライアント側で個別提供可能。 — 関連: #165 / PR #180（関連 #117 #167）
- [ ] [Good / Bad フィードバックを DynamoDB に集約し BI で可視化する](issue-167-feedback-analytics-dynamodb.md) — 🟡 対応中 / 種別: 要人間対応（バックエンド / AWS インフラ / データ保持方針） — 関連: #167（本件） / #162（同じ API 基盤に載る） / [バックエンド実装計画（アンブレラ）](issue-117-backend-implementation-plan.md)
- [ ] [AWS 公式ドキュメントが対応する全言語へのサイト対応（多言語化）](issue-197-multilanguage-support.md) — 🟡 対応中 / 種別: 要人間対応（プロダクト判断 / 翻訳ソース・品質基準の決定 / 翻訳コンテンツのオーナーシップ） — 関連: #197
- [ ] [推奨リソースに基づく模擬試験の生成（エージェント型パイプラインの検討）](issue-225-resource-grounded-exam-generation.md) — 🟡 対応中 / 種別: 要人間対応（プロダクト判断 / LLM トークンコスト・プロバイダ方針の決定。AWS 操作は現段階では不要） — 関連: #225（関連 #109 #138 #124 / `mcp-grounding-llm-judge.md` / `issue-138-ai-chat-exam-grounding.md`）
- [ ] [AWS ドキュメント MCP サーバによる問題生成の grounding と LLM as a judge による検証](mcp-grounding-llm-judge.md) — 🔴 未対応（要対応） / 種別: 要人間対応（バックエンドプロキシ / LLM パイプライン） — 関連: #109
- [ ] [AWS Skill Builder のコース URL が全試験で失効している（新 URL の特定にブラウザ操作が必要）](skillbuilder-course-urls.md) — 🔴 未対応（要対応） / 種別: 手動確認（ブラウザ操作 / Skill Builder サインイン） — 関連: #69 / PR #142（リンクチェッカ）/ PR #157（sitemap 由来の直リンク化）および各試験の `content/*-resource-refresh` PR
- [ ] [スマホへの学習リマインダー（プッシュ通知）を有効にする](streak-push-notifications.md) — 🟡 対応中 / 種別: 要人間対応（AWS 操作: SSM へ鍵を保存・`infra/feedback` の再デプロイ / 実機での確認） — 関連: #107（通知基盤は #119 の完了通知でも再利用できる）

## 完了

- （完了済みの項目はここに移動します。完了した要対応事項は原則ディレクトリから削除し確定ドキュメントへ移す運用ですが、残っている場合はここに [x] で表示されます）

## 更新履歴

- 2026-12-29: `scripts/list-action-required.mjs` により生成 / 更新。
