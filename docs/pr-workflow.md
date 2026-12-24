# PR ワークフロー

KiroCrew の開発基盤のうち、個人リポジトリに移せる部分をまとめたもの。

## 流れ

1. issue を決める。1 PR = 1 つの目的。
2. `git worktree add ../wt-<名前> -b <type>/<名前> origin/main` で作業する。worktree は並列で複数持てる。
3. タイトルは `type(scope): 説明`。本文は `.github/pull_request_template.md` の `## Summary` と `## Testing` を埋める。
4. ブランチを push して PR を開く。`PR Policy` と `CI` が緑になるまで直す。
5. 緑になったら squash merge。マージ後に worktree とブランチを消す。

## 自動チェック

| 仕組み | 役割 |
| --- | --- |
| `.github/workflows/pr-policy.yml` | タイトル形式、本文の必須節、PR サイズ警告 (60 ファイル超) |
| `.github/workflows/ci.yml` | lint / test / build。同じ PR の古い実行は自動キャンセル |
| `.github/workflows/pr-conflict-label.yml` | 競合した PR に `merge-conflict` ラベル。main が動くたび更新 |
| `.github/dependabot.yml` | 依存更新を週 1 本にまとめる。公開 7 日未満の版は待つ |
| `.github/CODEOWNERS` | レビュー依頼の自動付与 |

## 大量の PR をさばくコツ

- `gh pr list --label merge-conflict` で、先に rebase が要る PR を拾う。
- 大きい PR (60 ファイル超) は分ける。
- 後から見つけた指摘は PR コメントに書く。本文の目的は途中で変えない。
- main が赤のときは、他の PR より先に直す。

## 未導入

- ブランチ保護と auto-merge。無料プランの private リポジトリでは使えない (GitHub Pro か public 化が要る)。
- AI レビュー、マージキュー、CI 赤の集計。KiroCrew 本体の規模向け。
