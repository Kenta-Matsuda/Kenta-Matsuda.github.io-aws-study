# AWS の費用を月 5 ドルで止める仕組み

サイト本体は GitHub Pages なので、AWS を使うのはバックエンド（`infra/feedback`、スタック `aws-study-feedback`）だけです。その費用が、攻撃や使いすぎで増え続けないようにしています。

## 全体の流れ

```
だれでも呼べる入口は 1 つ（Lambda Function URL）
   │ ① 速さの上限: 同時 5 件・毎秒 50 リクエスト、テーブルは毎秒 50 書き込み / 50 読み取り
   │ ② 1 人あたり・1 日あたりの上限
   ▼
10 分ごとに今月の使用量を読み、定価で見積もる（CostGuardFunction）
   │ ③ 見積もりが 4 ドルに達したら、翌月 1 日まで停止。1 日で 1 ドルに達したら、翌日まで停止
   ▼
AWS Budgets（実際の請求額）
     ④ 4 ドルを超えたら、同じ停止を行う（③ が動かなかったときの備え）
```

**予算の設定だけでは止まりません。** AWS Budgets の情報の更新は 1 日に最大 3 回、通常は前回から 8〜12 時間後で、通知の前に予算を超えることもあります（[AWS Budgets のドキュメント](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)）。そこで、請求を待たずに CloudWatch の使用量から見積もって止め（③）、その間に増える金額は速さの上限（①）で小さくしています。

## 止まると使えなくなるもの

| 止まる | そのまま使える |
| --- | --- |
| フィードバックの送信、Good / Bad の記録、ランキング、スマホへの通知、issue に貼られたスクリーンショットの表示 | 問題、模擬試験、教材、AI 機能（利用者自身のキー）、端末に保存された学習記録と XP |

止まっている間の学習イベントとランキングの XP は、端末に残って再開後に送られます。Good / Bad の記録は送り直しません（画面の表示は変わりません）。

止められるのは、このスタックの 2 つの関数だけです。停止用の IAM ロールに、ほかの関数を操作する権限はありません。

## 最悪の場合の金額

東京リージョンの定価で、**無料枠はないもの**として計算しています（[AWS Price List](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/ap-northeast-1/index.json)、2027-01-01 に確認）。

| 上限いっぱいの攻撃が続いたとき | 1 時間あたり |
| --- | --- |
| Lambda のリクエスト（毎秒 50） | $0.036 |
| Lambda の実行時間（256 MB × 同時 5） | $0.060 |
| DynamoDB（書き込み・読み取り 毎秒 50） | $0.154 |
| ログ（全リクエストがエラーで 1 KB ずつ） | $0.137 |
| 応答のデータ転送（最大 12 KB ずつ） | $0.246 |
| **合計** | **約 $0.63** |

| 場面 | 1 か月の費用（税抜） |
| --- | --- |
| ふだん | ほぼ 0 ドル（無料枠の中） |
| 攻撃が 1 か月休みなく続いた場合 | **約 4.2 ドル**。使用量の反映に 15 分、見積もりに最大 10 分の遅れを入れた模擬実行（`tests/cost-guard.spec.mjs`） |
| 見積もりの関数が壊れ、同時に攻撃も受けた場合 | **5 ドルを超えます。** ④ が働くまで 1 日あたり最大約 15 ドル。壊れると 30 分ほどでメールが届きます |

**5 ドルを絶対に超えないという保証はありません。** AWS 自体に「この金額で必ず止まる」設定がないためです。次のことにも頼っています。

- DynamoDB の最大スループットは目標値で、一時的に超えることがあります（[ドキュメント](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/on-demand-capacity-mode-max-throughput.html)）。
- Lambda の「毎秒は同時実行数の 10 倍まで」と「断ったリクエストは課金されない」という仕様（[Function URL](https://docs.aws.amazon.com/lambda/latest/dg/urls-configuration.html)、[メトリクス](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html)）。
- AWS の値上げや、このスタックの外に手で作ったリソースは見積もりに入りません。`sam deploy` が使う S3 バケット（月 1 セント未満）も入れていません。

## デプロイ（⚠️ AWS 権限を持つ人の作業）

PowerShell で、リポジトリのルートから実行します。`<メール>` は、停止や警告を受け取るアドレスに置き換えてください。

1. 更新する。1 行目と 2 行目で、同時実行数を予約できるアカウントかを確かめています

   ```powershell
   $free = aws lambda get-account-settings --region ap-northeast-1 --query "AccountLimit.UnreservedConcurrentExecutions" --output text
   $api = if ([int]$free -ge 105) { 5 } else { 0 }
   "予約する数: $api（空き: $free）"
   git switch main
   git pull
   cd infra/feedback
   sam build
   sam deploy --stack-name aws-study-feedback --region ap-northeast-1 --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides "ApiConcurrency=$api" "BudgetEmail=<メール>"
   cd ../..
   ```

   - 「予約する数: 0」と出たら、このアカウントは Lambda の同時実行数の上限が小さく、予約ができません。攻撃で上限を使い切られると、止める側の関数も動きにくくなります。[Service Quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) で Lambda の「Concurrent executions」を 1,000 に引き上げる申請（無料）をして、済んだらもう一度実行してください。
   - スクリーンショット配信用の CloudFront は削除されます（終わるまで 10 分ほどかかることがあります）。S3 の画像は残ります。

2. 「AWS Notification - Subscription Confirmation」というメールが届くので、確認のリンクを押す。押すまで、停止の知らせは届きません。最初に `CostGuardSilentAlarm` の警告が 1 通届くことがありますが、10 分ほどで見積もりが動くと「OK」の知らせが続きます

3. 止まって、再開することを確かめる

   ```powershell
   $guard = aws cloudformation describe-stacks --region ap-northeast-1 --stack-name aws-study-feedback --query "Stacks[0].Outputs[?OutputKey=='CostGuardFunctionName'].OutputValue" --output text
   $url = "https://wneqwkukpmgsg2jdl7tstu3rcu0jezij.lambda-url.ap-northeast-1.on.aws/health"
   '{"action":"stop"}' | Set-Content -Encoding ascii "$env:TEMP\stop.json"
   '{"action":"resume"}' | Set-Content -Encoding ascii "$env:TEMP\resume.json"

   aws lambda invoke --region ap-northeast-1 --function-name $guard "$env:TEMP\guard.json"; Get-Content "$env:TEMP\guard.json"
   aws lambda invoke --region ap-northeast-1 --function-name $guard --payload "fileb://$env:TEMP\stop.json" "$env:TEMP\guard.json"; Get-Content "$env:TEMP\guard.json"
   Start-Sleep 5; curl.exe -s -o NUL -w "停止中: %{http_code}`n" $url
   aws lambda invoke --region ap-northeast-1 --function-name $guard --payload "fileb://$env:TEMP\resume.json" "$env:TEMP\guard.json"; Get-Content "$env:TEMP\guard.json"
   Start-Sleep 5; curl.exe -s -o NUL -w "再開後: %{http_code}`n" $url
   ```

   1 つ目に `"month":1` 前後の数字、「停止中」が 429（予約できないアカウントでは 403）、「再開後」が 200 なら成功です。

4. **翌日**、予算（④）がこのスタックの費用だけを数えるように、`Project` タグを有効にする。タグは、付けてから一覧に出るまで最大 24 時間かかります（[ドキュメント](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/cost-alloc-tags.html)）。有効にするまで、④ の予算は 0 ドルのままで働きません

   ```powershell
   aws ce update-cost-allocation-tags-status --region us-east-1 --cost-allocation-tags-status TagKey=Project,Status=Active
   ```

   `"Errors": []` なら成功です。タグが見つからないというエラーなら、さらに数時間おいて試してください。AWS Organizations を使っている場合は、管理アカウントで行います。

## 手動で止める・再開する

上の手順 3 の `stop.json` / `resume.json` の行を実行します。手動で止めたときは、自動では再開しません。

上限を超えたまま再開すると、10 分以内にまた止まります。予算を変えるときは、デプロイで `MonthlyBudgetUsd=<金額>` を渡します（停止はその 80%、1 日の上限は 20%）。

**止まっている間に `sam deploy` をしても再開しません。** 再開するのは、期日の自動再開か、手動の `resume` だけです。

## 設計の理由

- **見積もりは必ず高めに出す。** 無料枠を無視し、応答はすべて最大の大きさで数え、測らない費用は上限の合計（月 1 ドル、`FIXED_USD`）を最初から足しています。そのため表示される金額は、実際の請求より高くなります。
- **1 日の上限を別に置く。** 1 回の攻撃で、月の残り全部が止まらないようにするためです。
- **スクリーンショットの配信を CloudFront からやめた。** CloudFront は従量課金に上限がなく、公開の issue を見ればだれでも URL が分かります。GitHub は画像を自分のキャッシュから配るので、こちらに届く回数はわずかです。1 日 100 回までにしました。
- **IPv6 は /64 単位で数える。** 1 契約で膨大な数のアドレスを使えるため、アドレスごとの回数制限が効かないからです。
- **停止の状態は SSM に置く。** テーブルは攻撃で書き込めなくなることがあるためです。
- **WAF は使わない。** 固定費だけで予算を使い切ります（2027-02-01 からの料金で、対象 1 つにつき 1 時間 0.01 ドル、月約 7.3 ドル。[AWS の発表](https://aws.amazon.com/blogs/security/introducing-aws-waf-simplified-pricing/)）。

## テスト

`tests/cost-guard.spec.mjs` — 停止と再開、1 か月続く攻撃の模擬実行、見積もりの前提、入口の上限、停止の権限がこのスタックだけであること。
