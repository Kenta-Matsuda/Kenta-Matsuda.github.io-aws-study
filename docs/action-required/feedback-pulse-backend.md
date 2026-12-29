# フィードバック・パルス専用の受け口（バックエンド）

🔴 未対応（要対応）

- 種別: 要人間対応（バックエンドの拡張とデプロイ / プロダクト判断）
- 関連: [フィードバックを増やす仕組み](../issues/feedback-pulse.md) / #167（Good / Bad の集約。同じ `/votes` を使用）/ #162（`/feedback`）
- 位置づけ: ワンタップ評価・問題の報告・機能投票は、**この変更なしで動きます**（デプロイ済みの `/votes` と `/feedback` だけを使います）。このファイルは、デプロイ済みのスキーマに合わせるために受け入れた制約と、それを解消するサーバー側の変更案の引き継ぎです。エージェントは `infra/**` を変更しておらず、`aws` / `sam` の操作も実行していません。

## 症状

デプロイ済みの `/votes` は Good / Bad 用に作られたものです（`targetType` は `ai` か `resource`、`meta` は決められたキーだけで各 300 文字まで）。フィードバック・パルスの信号はこの形に合わせて送っているため、次の制約があります。

1. **問題の報告に付く問題文・選択肢が 300 文字で切れる。** 問題文は `meta.ai_task_title`、選択肢は `meta.task_title` に入れています。SAP などの長い問題は途中までしか残りません（問題キー・セット ID・問題 ID は残ります）。
2. **文章を添えた報告は必ず公開 issue になり、文脈を含めて 1,000 文字まで。** 文章を受け取れる経路が `/feedback` しかないためです。利用者の言葉を優先し、問題文・選択肢のほうを切り詰めています。
3. **信号が「AI 回答への投票」と同じ表に入る。** `votes.csv` / `vote-summary.csv` では `target_id` が `pulse|` で始まる行（`ai_kind` が `pulse_` で始まる行）として区別します。
4. **1 件でも不正なイベントがあるとバッチ全体が 400 になる。** クライアントは 400 のバッチを破棄します（再送し続けて詰まらせないため）。送る内容が受理されることはテストで保証していますが、サーバー側は `/events` のように 1 件ずつ判定するほうが安全です。
5. **集計は手作業。** 「同じ問題に報告が集まった」「評価の低いモードがある」といった兆候は、エクスポートした CSV を見ないと分かりません。

いずれも機能を止めるものではありません。実データが集まってから判断できます。

## 推定原因

フィードバック基盤（`infra/feedback/`）はこの機能より前にデプロイされており、エージェントは再デプロイできません（`sam deploy` は人間の操作）。そのため、クライアント側をデプロイ済みのバリデータ（`validateVotes` / `validateFeedback`）に合わせました。

## 切り分け手順

1. 現状のデータを確認する: `node scripts/export-feedback.mjs` を実行し、`votes.csv` の `ai_kind` が `pulse_` で始まる行を見る（読み方は [フィードバックを増やす仕組み](../issues/feedback-pulse.md) の「集計の見方」）。
2. 切り詰めの頻度を確認する: `ai_kind = pulse_report` の行のうち、`ai_task_title` または `task_title` が `…` で終わる行の割合を見る。割合が小さければ制約 1 は実害が小さい。
3. 文章の報告の量を確認する: `from-app` ラベルの issue のうち、本文に `> report:` を含むものが報告です。公開 issue が多すぎると感じるかどうかで制約 2 の優先度が決まります。
4. 疎通だけを確認したい場合（何も保存されません）: `curl -s -X POST -H "Origin: https://kenta-matsuda.github.io" -H "content-type: text/plain" -d "{}" <FEEDBACK_API_URL>/votes` が `{"error":"no_events"}`（400）を返せば、`/votes` は動いています。

## 要人間対応事項

### 1. 判断すること

- 専用の受け口を作るか。まず 1〜2 か月ぶんの実データ（上の手順 1〜3）を見てから決めるのがおすすめです。
- 文章を添えた報告を、今後も公開 issue にするか。非公開で受け取り、同じ問題に複数の報告が集まったときだけ issue にする方式もあります。
- 機能投票の結果をどこで公開するか（「みなさんの声で改善しました」に結果を載せる場合は、集計を手で転記する運用になります）。

### 2. サーバー側の変更案（後方互換）

既存の `/votes` / `/feedback` はそのまま残し、エンドポイントを 1 つ追加します。

- `POST /pulse`、本文は `{ events: [...] }`。1 イベントの項目:
  - `kind`: `session` / `chip` / `report` / `nps` / `feature` / `mood`
  - `targetId`、`action`（`set` / `clear`）、`value`、`at`
  - `examId`、`mode`、`source`、`provider`、`model`、`setId`、`questionId`、`lang`
  - 報告のみ: `reason`、`questionText`（2,000 文字まで）、`choices`（8 個まで、各 500 文字）、`markedAnswer`、`userAnswer`、`note`（1,000 文字まで。**公開しない**）
- 不正なイベントは `/events` と同じく 1 件ずつ捨て、残りを保存する。
- 保存先は既存のテーブル。`pk = pulse#<kind>#<targetId>`、`sk = <時刻>#<乱数>`、TTL は `/votes` と同じ約 800 日。レート制限は `pulse` として別枠にする。
- `scripts/export-feedback.mjs` に `pulse.csv`（イベント）と `pulse-summary.csv`（対象ごとの集計）を追加する。
- `tests/feedback-lambda.spec.mjs` に、バリデーション・個別の拒否・レート制限のテストを追加する。

クライアント側の対応（サーバーのデプロイ後）:

- `js/pulse.js` のイベントビルダーと `js/pulseUi.js` の `postVotes()` を `/pulse` 向けに差し替える。
- 端末には旧形式（`/votes` 向け）の未送信キューが残っている可能性があるので、キューの `kind: 'vote'` は引き続き `/votes` に送る。
- 報告の詳細（`note`）を `/pulse` に送るなら、入力欄の下の「公開されます」という注記を変える。あわせてプライバシーポリシーも更新する。

### 3. デプロイ

⚠️ 要人間対応: AWS操作が必要
- 必要な操作内容: `infra/feedback` のスタック更新（Lambda のコード更新のみ。テーブルの作り直しは不要）
- 対象リソース: CloudFormation スタック `aws-study-feedback`（ap-northeast-1）の Lambda 関数
- 想定コマンド:

  ```
  cd infra/feedback
  sam build
  sam deploy --stack-name aws-study-feedback --region ap-northeast-1
  ```

  初回に `--parameter-overrides` を付けた場合は同じ値を付けてください。`GithubTokenParam` の上書きが残っていると issue の登録に失敗します（`infra/feedback/README.md` の「既存スタックを更新するときの注意」を参照）。

### 4. あわせて確認したいこと

- 本番の `GET /leaderboard` は 2026-12-24 の時点で 404 でした（ランキング API が未デプロイ）。上の `sam deploy` を行うと、マージ済みのランキング（#242）も同時に有効になります。詳細は [グローバルリーダーボード](global-leaderboard.md) を参照してください。
- ランキングを公開したら、`js/data/changelog.js` に項目を追加してください（未公開の機能は載せない方針のため、現在は載せていません）。
