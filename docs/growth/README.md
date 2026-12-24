# 成長・配布ドキュメント

流入を学習成果へ変えるための計測、記事配布、SNS 共有の運用をまとめます。

- [配布プレイブック](distribution-playbook.md) — 計測基準、UTM、媒体別の運用、月次レビュー
- [Qiita テンプレート](templates/qiita.md)
- [Zenn テンプレート](templates/zenn.md)
- [dev.to テンプレート](templates/devto.md)
- [SNS 投稿テンプレート](templates/social.md)

UTM リンクは次のコマンドで生成します。

```bash
node scripts/growth-links.mjs --channel qiita \
  --campaign saa-c03-roadmap-2026-12 \
  --content article-a \
  --path /exams/saa-c03/
```

全媒体分を一覧にする場合は `--all` を使います。投稿アカウントの操作や公開はオーナーが行います。