# 配布プレイブック

## 1. 目的と現状

「世界で最も利用される AWS 認定学習サイト」を目指すうえで、まず特定媒体への依存を減らし、訪問を学習行動へ変えます。世界順位を自称するのではなく、学習者数、継続率、検索流入、合格実績を継続的に伸ばします。

以下はオーナー提供の GA4 分析（2026-01-01〜12-13）です。エージェントが GA4 を直接確認した数値ではありません。

| 指標 | 現状 | 読み取り |
| --- | ---: | --- |
| 表示回数 | 9,949 | トップページが 9,771（約98%） |
| アクティブユーザー | 4,590 | 学習サイトとしての母数 |
| Referral | 3,873 | 全体の約84% |
| Qiita | 3,783 ユーザー / 7,576 セッション | 最大の流入源。全体の約82% |
| Direct | 706 ユーザー / 1,698 セッション | 再訪や直接流入の手掛かり |
| Organic Search | 33 ユーザー | 資格別ページで伸ばす余地が大きい |
| Organic Social | 4 ユーザー | 共有導線と投稿の両方が必要 |

## 2. North Star とファネル

**North Star: 週間アクティブラーナー。** 1週間に1問以上回答した人、または学習リソースを開いた人を指します。GA4 の `question_answered` と `resource_open` を使います。

| 段階 | 主なイベント | 確認する比率 |
| --- | --- | --- |
| 獲得 | GA4 の session source / medium | 媒体別ユーザー、検索・SNS の伸び |
| 到達 | `exam_view` | 資格ページからアプリへの到達率 |
| 活性化 | `quiz_start`、`question_answered` | 訪問から最初の回答までの率 |
| 学習 | `resource_open`、`quiz_complete` | リソース利用、問題完了率 |
| 共有 | `share_click` | 学習者から次の訪問者への循環 |

問題文、回答文、ユーザー名、API キー、自由入力は送信しません。イベント実装は `js/analytics.js`、計測テストは `tests/growth-analytics.spec.mjs` を正とします。

## 3. UTM 命名規則

| パラメータ | 値 | 例 |
| --- | --- | --- |
| `utm_source` | 媒体名 | `qiita`、`zenn`、`devto`、`x` |
| `utm_medium` | 媒体の種類 | `referral`、`social`、`email`、`internal` |
| `utm_campaign` | `<資格>-<テーマ>-<yyyy-mm>` | `saa-c03-roadmap-2026-12` |
| `utm_content` | `<形式>-<差分>` | `article-a`、`summary-b`、`cta-top` |

記事の主題と CTA が同じでも、媒体が違えば `utm_source` を変えます。A/B 比較では `utm_content` だけを変えます。URL は手で組み立てず、次で生成します。

```bash
node scripts/growth-links.mjs \
  --channel qiita \
  --campaign saa-c03-roadmap-2026-12 \
  --content article-a \
  --path /exams/saa-c03/
```

全媒体の一覧は `--all` で出力できます。`--path` には、トップページより資格別ページを優先して指定します。

## 4. 媒体別の初期運用

| 媒体 | 言語 | 初期頻度 | 主なテーマ | 主 CTA |
| --- | --- | --- | --- | --- |
| Qiita | 日本語 | 月2本 | 試験改定、学習ロードマップ、実装して分かったこと | 該当資格の学習ページ |
| Zenn | 日本語 | 月1本 | 詳細な学習手順、AI 活用、問題品質の検証 | 該当資格の学習ページ |
| dev.to | 英語 | 月1本 | AWS certification study plan、AI-assisted learning | English exam page |
| GitHub | 日英 | 更新時 | OSS の変更、問題データの品質改善 | リポジトリと学習ページ |
| X | 日英 | 記事ごとに2投稿 | 要点、学習前後の変化、無料問題 | 記事または資格別ページ |
| Newsletter | 日英 | 月1回 | 新規・更新コンテンツの要約 | その月の主要ページ |

頻度は最初の3か月間の仮説です。学習開始率と継続率を見て、月次レビューで変更します。

## 5. 公開までの手順

1. 対象資格と読者を1つに決め、公式試験ガイドと改定情報を確認する。
2. 記事の約束を1つに絞り、Qiita / Zenn / dev.to / SNS のテンプレートから作る。
3. 主 CTA を1つにし、`growth-links.mjs` で媒体別 URL を作る。
4. コードや問題例を載せる場合は、動作確認と出典確認を行う。実際の試験問題や brain dump は載せない。
5. 公開前に、タイトル、導入、CTA、リンク、言語、計測パラメータをオーナーが確認する。
6. オーナーが公開し、公開日と URL を記録する。エージェントは投稿アカウントを操作しない。
7. 48時間後、7日後、28日後に流入と学習行動を確認し、必要なら記事を更新する。

## 6. 最初の記事候補

| 優先 | テーマ | 読者 | CTA |
| --- | --- | --- | --- |
| P0 | SAP-C02 から SAP-C03 への学習範囲の変更 | Professional 受験者 | SAP-C03 の最新情報と学習ページ |
| P0 | DVA-C03 対応の学習計画 | Developer 受験者 | DVA-C03 の学習ページ |
| P1 | CLF-C02 を無料で学ぶ順序 | 初学者 | CLF-C02 の無料問題 |
| P1 | SAA-C03 の4ドメインを公式資料で学ぶ | Associate 受験者 | SAA-C03 の学習ページ |
| P1 | 英語圏向け AWS certification study roadmap | Global learners | English exam directory |
| P2 | AI チューターと問題バンクの品質確認方法 | 既存ユーザー | デイリーチャレンジ |

## 7. 月次レビュー

毎月、同じ表を残します。

| 項目 | 記録すること |
| --- | --- |
| 公開物 | 媒体、URL、公開日、対象資格、CTA |
| 獲得 | source / medium 別ユーザー、検索・SNS・Referral の構成比 |
| 活性化 | `exam_view` → `quiz_start` → `question_answered` の率 |
| 学習 | `resource_open`、`quiz_complete`、資格別の完了数 |
| 継続 | GA4 の returning users と週間アクティブラーナー |
| 判断 | 継続、改善、停止する記事・媒体と理由 |

判断は表示回数だけで行わず、学習開始率、問題完了率、継続率を優先します。検索流入が伸びるまでは、Qiita の成功パターンを Zenn・dev.to・SNS へ横展開します。