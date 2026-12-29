# スマホへの学習リマインダー（プッシュ通知）を有効にする

🟡 対応中（コードは実装済み / 鍵の作成と既存スタックへの再デプロイは要人間対応）

- 種別: 要人間対応（AWS 操作: SSM へ鍵を保存・`infra/feedback` の再デプロイ / 実機での確認）
- 関連: #107（通知基盤は #119 の完了通知でも再利用できる）
- 補足: エージェントは AWS 操作（`aws` / `sam` など）を実行していません。下のコマンドは、AWS 権限を持つ人が内容を確認して実行してください。

## 実装済みのこと

設定とデイリーハブに「スマホに通知する」（PC では「この端末に通知する」）を追加しました。選んだ時刻に 1 日 1 回、その日にまだ学習していない人にだけ届きます。仕組みと設計の理由は [スマホへの学習リマインダー](../issues/study-push-notifications.md)、API とデータ・コストは [`infra/feedback/README.md`](../../infra/feedback/README.md) の「学習リマインダーのプッシュ通知」にあります。

**有効にするまでは、画面に何も表示されません**（サーバーが「準備完了」と答えたときだけスイッチが現れます）。先にサイトだけ公開しても、ほかの機能に影響はありません。

## 残っている作業（⚠️ 要人間対応: AWS操作が必要）

- 必要な操作内容: VAPID 秘密鍵を SSM に保存し、既存スタックを更新する
- 対象リソース: SSM パラメータ `/study-navigator/push/vapid-private-key`、CloudFormation スタック `aws-study-feedback`（ap-northeast-1）。追加されるのは送信用の Lambda・EventBridge Scheduler のスケジュール・ロググループ・それぞれの IAM ロール。テーブルの作り直しはない
- 想定コマンド（PowerShell。リポジトリのルートから）:

1. PR のマージ後、最新の main を取得する

   ```powershell
   git switch main
   git pull
   ```

2. 鍵を作って SSM に保存する（秘密鍵は画面にもファイルにも残りません。公開鍵の保存は不要です）

   ```powershell
   $vapid = node scripts/generate-vapid-keys.mjs --private-only
   aws ssm put-parameter --region ap-northeast-1 --type SecureString --name /study-navigator/push/vapid-private-key --value $vapid
   Remove-Variable vapid
   ```

3. デプロイする（渡さなかったパラメータは前回の値のまま）

   ```powershell
   cd infra/feedback
   sam build
   sam deploy --stack-name aws-study-feedback --region ap-northeast-1 --resolve-s3 --capabilities CAPABILITY_IAM
   cd ../..
   ```

4. 送信用の関数を 1 回動かし、準備完了になったか確認する（動かさなくても 15 分以内に自動で反映されます）

   ```powershell
   $fn = aws cloudformation describe-stacks --region ap-northeast-1 --stack-name aws-study-feedback --query "Stacks[0].Outputs[?OutputKey=='PushSenderFunctionName'].OutputValue" --output text
   aws lambda invoke --region ap-northeast-1 --function-name $fn "$env:TEMP\push-out.json"
   Get-Content "$env:TEMP\push-out.json"
   curl.exe -H "Origin: https://kenta-matsuda.github.io" "https://wneqwkukpmgsg2jdl7tstu3rcu0jezij.lambda-url.ap-northeast-1.on.aws/push/key"
   ```

   関数の結果が `"status":"done"`、curl の結果が `"enabled":true` と `"publicKey"` を含めば完了です（最大 1 分ほど前の状態が返ることがあります）。`"status":"no_key"` なら手順 2 のパラメータ名かリージョンを、`"invalid_key"` なら値を確認してください。

5. スマホで確認する
   - サイトを開き、設定 →「スマホに通知する」をオンにして許可する。時刻は次の 15 分刻み（例: 今が 20:50 なら 21:00）にする
   - iPhone・iPad は、先に「ホーム画面に追加」して、そのアイコンから開く（iOS / iPadOS 16.4 以降）
   - **その日にもう学習しているスマホには届きません。** 学習する前に試すか、翌日に確認してください
   - 以前に開いた端末では、スイッチが現れるまで最大 1 時間かかります（サーバーの状態を端末が覚えているため）
   - 届いた通知をタップして、サイトが開くことを確認する

6. 確認できたら、`js/data/changelog.js` に項目を追加し、このファイルを削除して一覧（README / `docs/index.md` / CHECKLIST）を更新する（エージェントに依頼できます）

## 止め方

プッシュ通知だけを止めます。登録は残り、`true` に戻すと再開します。

```powershell
cd infra/feedback
sam build
sam deploy --stack-name aws-study-feedback --region ap-northeast-1 --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides PushEnabled=false
```

`PushEnabled` の値は次のデプロイにも引き継がれます。再開するときは `PushEnabled=true` を明示してください。

## 元に戻す方法

1. 上の「止め方」で送信を止める。
2. GitHub で PR を revert する（画面からスイッチが消える）。
3. main を取得し直して `sam build` → `sam deploy`（送信用の関数とスケジュールが削除される。フィードバック・ランキングのデータには影響しない）。
4. 鍵を消す: `aws ssm delete-parameter --region ap-northeast-1 --name /study-navigator/push/vapid-private-key`

テーブルに残った登録情報は、最後にサイトを開いた日から 180 日で自動的に削除されます。

## うまく届かないとき（切り分け手順）

1. `/push/key` が `"enabled":false` → 手順 2〜4 を確認する。
2. ログを見る: `aws logs tail /aws/lambda/aws-study-feedback-push-sender --region ap-northeast-1 --since 1h`。`push_run` の `counts` の意味は README の表のとおり。
3. `counts` が空 → その時刻の登録がない（時刻・タイムゾーン・スイッチを確認）。
4. `sent` なのに届かない → 端末側（OS の通知設定、集中モード、省電力）を確認する。
5. `push_rejected 403` → 鍵の不一致。端末でサイトを開き直すと、新しい鍵で登録し直される。
