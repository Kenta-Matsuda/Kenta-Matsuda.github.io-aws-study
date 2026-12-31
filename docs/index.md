# ドキュメント索引

このリポジトリ（AWS 学習支援の静的 PWA）の `docs/` 配下のドキュメント索引です。ドキュメントを追加・移動・削除したときは、**同じ PR でこの索引を更新**してください（デッドリンク・孤立ファイルを作らないこと）。

## issue 解説（docs/issues/）

実装済み / 対応方針が確定した issue の解説を置きます。ユーザー向けの挙動を変える実装は、既存スタイルに合わせた解説をここに追加します。

- [アーキテクチャ道場（APIキー不要の設計シミュレーション）](issues/architecture-dojo.md)
- [初回表示の改善: 起動エラーの誤表示・読み込みの並列化・学びかたへの近道](issues/first-run-polish.md)
- [全試験のトップページ](issues/exam-home.md)
- [UI構造の全面リファクタリング](issues/ui-restructure.md)
- [試験作成/更新用エージェントの作成と最適化 (#69)](issues/exam-content-maintainer-agent.md)
- [フィードバックのハードルを下げる (#100 / #101)](issues/feedback-nudge-and-account-free.md)
- [学習ダッシュボードのXPウォーカー刷新 (#102)](issues/xp-walker-redesign.md)
- [PWAインストール後のアイコンが古い画像のまま表示される問題の修正 (#97)](issues/pwa-png-icons.md)
- [Duolingo 風の学習継続エンゲージメント (#107)](issues/streak-engagement.md)
- [解説の出典URL可視化とプロンプトgroundingの厳格化（クライアント側） (#109)](issues/citation-grounding-clientside.md)
- [ブログの技術レベル表示と re:Post リソースの拡充 (#137)](issues/resource-level-and-repost-137.md)
- [APIキー不要の本番形式模擬試験（オフライン問題バンク） (#124)](issues/offline-production-exam.md)
- [API 設定画面の Google AI Studio リンクが消えていた問題 (#161)](issues/settings-help-links-161.md)
- [「★すべて」タブの項目名と導線の整理 (#163)](issues/general-tab-navigation-163.md)
- [スマホで AI 解説のコピーボタンが見切れる / 学習ライフ全体での使いやすさ (#165)](issues/ai-answer-mobile-and-portability-165.md)
- [AI 解説の `**「…」**` が太字にならない問題 (#164)](issues/markdown-emphasis-brackets-164.md)
- [「模擬問題を作成」で JSON がそのまま表示される問題 (#166)](issues/quiz-json-leak-166.md)
- [ダッシュボードのカルーセルの順番と初回表示時間 (#168)](issues/carousel-order-168.md)
- [問題生成が失敗したときのエラー原因の切り分け (#169)](issues/ai-network-error-messages-169.md)
- [要人間対応事項をチェックリスト一覧として可視化 (#184)](issues/action-required-checklist-184.md)
- [ローカルミッション（デイリー/ウィークリー/マンスリー）とXP付与 (#193)](issues/local-missions-193.md)
- [AIチューターが古いサービス名で回答する問題（現在のサービス名グラウンディング強化） (#202)](issues/ai-chat-service-naming-202.md)
- [受験予定日のカウントダウンと合格お祝い (#200)](issues/exam-date-countdown-200.md)
- [AI検索をHyDEでクエリ拡張し、検索導線を強化 (#201)](issues/ai-search-hyde-201.md)
- [AI検索のHyDEクエリ拡張を試験ガイド由来のサービス辞書で補強 (#209)](issues/exam-guide-hyde-209.md)
- [模擬試験の出題構成・正解位置・参照リソースをコードで決める (#225 Step A / B)](issues/exam-blueprint-225.md)
- [問題セットを IndexedDB に保存し、1 問ごとに保存・中断から再開できるようにする (#225 / PR 2)](issues/exam-sets-225.md)
- [Gemini Batch のジョブを保存し、ブラウザを閉じても生成が続くようにする (#225 / PR 3)](issues/batch-resume-225.md)
- [問題生成を多段化する: 設計図 → 計画 → 作問 → 重複検査 (#225 / PR 4)](issues/exam-pipeline-engine-225.md)
- [カード: 問題生成が参照する「何を問うか」をデータ化する (#225 / PR 5)](issues/cards-225.md)
- [生成した問題の品質評価: 決定的チェック・Solver・Judge・Editor と回帰評価 (#225 / PR 6)](issues/judge-225.md)
- [問題単位の学習イベントの蓄積と送信（`/events`） (#225 / PR 7)](issues/learning-events-225.md)
- [模擬問題生成: 解きながら生成・並列化・作問品質の底上げ・本番試験の形式](issues/exam-generation-progressive.md)
- [試験バージョンの改定・廃止のお知らせ（対応資格の最新化 2026-10）](issues/exam-version-lifecycle.md)
- [試験バージョンの切り替え（2026-12）— SAP-C03 / DVA-C03 / MLA-C02](issues/exam-versions-2026-12.md)
- [SAP-C03 への移行（Solutions Architect - Professional の試験データ・カード・移行マップ）](issues/sap-c03-migration.md)
- [DVA-C02 から DVA-C03 への移行: 試験データ・カード・タスク対応表（2026-12）](issues/dva-c03-migration.md)
- [MLA-C02 の教材を追加（MLA-C01 と併載）](issues/mla-c02-migration.md)
- [ブランドの刷新: マスコット「ナビ丸」・アプリアイコン・OG 画像](issues/brand-mascot.md)
- [ケースで学ぶ: カードをそのまま読んで解ける学習コンテンツにする（APIキー不要）](issues/case-lessons.md)
- [画像つきで X にシェアできる「シェアカード」](issues/share-cards.md)
- [称号と XP（累計 XP・所持 XP）](issues/titles.md)
- [ナビ丸の着せ替え（所持 XP で交換するアイテム）](issues/mascot-wardrobe.md)
- [模擬試験を途中から再開する](issues/resume-practice-exam.md)
- [デイリーハブ: 毎日 2〜3 分で終わる「今日」のエリアと、初回の名前入力の廃止](issues/daily-hub.md)
- [スマホを先に考えたトップページ（カルーセルの廃止・カード化・並び順）](issues/mobile-first-dashboard.md)
- [最初の読み込みを軽くする](issues/loading-speed.md)
- [フィードバックを増やす仕組み（ワンタップ評価・問題の報告・機能投票・改善のお知らせ）](issues/feedback-pulse.md)
- [スマホへの学習リマインダー（プッシュ通知） (#107)](issues/study-push-notifications.md)

## 成長・配布（docs/growth/）

流入を学習行動へ変えるための計測・記事配布・SNS 共有の運用です。

- [成長・配布ドキュメント](growth/README.md)
- [配布プレイブック](growth/distribution-playbook.md)

## 設計ドキュメント（docs/design/）

実装が複数 PR にまたがる機能の、確定した設計を置きます。各 PR の解説（docs/issues/）はここを参照します。

- [問題生成パイプライン設計（multi-agent 化と品質評価） — #225](design/exam-generation-pipeline.md)

## LLM Wiki（docs/wiki/）

自己改善型エージェント（`exam-content-maintainer` / `github-issue-resolver`）が獲得した知見を**構造化して永続化**する Wiki です。各ページは**最終更新日と更新履歴**を持ち、棚卸しによる**最新化**と**過去ドキュメントとの整合性確保**が可能であることを前提に運用します。運用ルールは README を参照してください。

- [LLM Wiki 運用ルール（README）](wiki/README.md)
- [AWS 公式リソース探索ノウハウ](wiki/aws-resource-discovery.md)
- [試験リソース棚卸し台帳](wiki/exam-resource-inventory.md)
- [issue 解決プレイブック](wiki/issue-resolution-playbook.md)
- [恒久ブロック中の issue 索引（人間 / AWS 対応待ち）](wiki/blocked-issues-index.md)
- [効率化・自己拡張ログ](wiki/efficiency-log.md)
- [レビュー待ちオープン PR キュー](wiki/open-prs-review-queue.md) — `scripts/list-open-prs.mjs` が生成
- [AWS 認定の提供状況 一次情報チェック（2026-12）](wiki/certification-lineup-2026-12.md) — 13 試験の現行コード・改定 / 廃止予定・試験形式を一次情報の引用つきで確認

## 要人間対応事項（docs/action-required/）

AWS 操作など、人間しか実施できない**未対応（要対応）**の事項を構造化して残す場所です。規約とテンプレートは README を参照してください。俯瞰用のチェックリストは CHECKLIST を参照してください（#184）。

- [要人間対応チェックリスト（俯瞰用）](action-required/CHECKLIST.md) — `scripts/list-action-required.mjs` が生成 / 関連: #184
- [要人間対応事項の運用ルール（README）](action-required/README.md)
- [グローバルリーダーボード（毎日 / 毎週 / 毎月 / 累積の XP ランキング）](action-required/global-leaderboard.md) — 🔴 未対応（要対応） / 関連: #32
- [AWS ドキュメント MCP サーバによる問題生成の grounding と LLM as a judge による検証](action-required/mcp-grounding-llm-judge.md) — 🔴 未対応（要対応） / 関連: #109
- [スマホへの学習リマインダー（プッシュ通知）を有効にする](action-required/streak-push-notifications.md) — 🟡 対応中 / 関連: #107 ※ コードは実装済み。鍵の作成と再デプロイが残り
- [サイトを離れても続くバックグラウンド問題生成と、完了時のプッシュ通知](action-required/issue-119-background-generation-notifications.md) — 🔴 未対応（要対応） / 関連: #119
- [バックエンド実装計画（コマンドレベルの具体案 / 人間対応事項を含む）](action-required/issue-117-backend-implementation-plan.md) — 🔴 未対応（要対応） / 関連: #117（関連 #109 #119 #32 #107）
- [Web/AI 検索での発見性向上（SEO / AI 検索対策）](action-required/issue-125-seo-discoverability.md) — 🔴 未対応（要対応） / 関連: #125
- [GitHub アカウント無しで issue を登録できるようにする（Lambda 経由の投稿プロキシ）](action-required/issue-162-account-free-issue-submission.md) — 🔴 未対応（要対応） / 関連: #162
- [Good / Bad フィードバックを DynamoDB に集約し BI で可視化する](action-required/issue-167-feedback-analytics-dynamodb.md) — 🔴 未対応（要対応） / 関連: #167
- [AIチャットが実在する試験を否定し別試験にすり替える問題（一次情報グラウンディング）](action-required/issue-138-ai-chat-exam-grounding.md) — 🔴 未対応（要対応） / 関連: #138（関連 #109 PR #113 PR #135 PR #139）※ AWS 公式ドキュメント確認済み。クライアント側は `url_context` グラウンディングで対応完了
- [AWS Skill Builder のコース URL が全試験で失効している](action-required/skillbuilder-course-urls.md) — 🔴 未対応（要対応） / 関連: #69
- [NotebookLM 向け学習パックと学習分析 API（保存 / 他 SaaS 連携）](action-required/issue-165-notebooklm-pack-and-apis.md) — 🟡 一部対応 / 関連: #165 / PR #180 ※ クライアント側の学習パック生成（リソースリンク集 Markdown・CSV / 学習ルート Markdown / リソース用語集 CSV。`js/studyPack.js`）は実装済み。検索 API・分析 API・継続収集パイプラインは 🔴 未対応（要対応）
- [AWS 公式ドキュメントが対応する全言語へのサイト対応（多言語化）](action-required/issue-197-multilanguage-support.md) — 🔴 未対応（要対応） / 関連: #197 ※ AWS 操作は不要。対象言語の確定・翻訳ソース / 品質基準・コンテンツ翻訳の保守体制はプロダクト判断（要人間）
- [推奨リソースに基づく模擬試験の生成（エージェント型パイプラインの検討）](action-required/issue-225-resource-grounded-exam-generation.md) — 🔴 未対応（要対応） / 関連: #225 ※ 現状監査と段階導入案。Step A/B はコスト・外部依存なしでエージェント対応可
- [試験バージョンと学習コンテンツの鮮度管理](action-required/exam-content-freshness.md) — 🔴 未対応（要対応） / 関連: #273 ※ SAP-C03 / DVA-C03 / MLA-C02 / ANS-C01 の公式情報確認と移行 SLA
- [フィードバック・パルス専用の受け口（バックエンド）](action-required/feedback-pulse-backend.md) — 🔴 未対応（要対応） / 関連: #167 #162 ※ 機能はデプロイ済みの `/votes` `/feedback` だけで動作。報告の 300 文字制限などを解消する任意の拡張案
