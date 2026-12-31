# フィードバック収集バックエンド（#162 / #167 / #32 / #107）

GitHub アカウント無しのフィードバック送信（#162）と、Good / Bad 投票の集約（#167）、オプトイン制のグローバル XP ランキング（#32）を受け持つ最小構成のサーバレススタックです。

フィードバックは 1 回の「送信」で **DynamoDB への保存と GitHub issue の作成を両方** 行います（#247）。ブラウザは GitHub を開かず、issue 作成は Lambda がバックグラウンドで行います。GitHub API は最大 5 秒で打ち切り、失敗しても DynamoDB には必ず保存されます。

```
ブラウザ（GitHub Pages）
   │ POST /feedback, POST /votes, POST /events, POST /leaderboard/xp, POST /leaderboard/leave
   │ （text/plain の JSON = CORS プリフライト無し） / GET /leaderboard?period=...
   ▼
Lambda Function URL（API Gateway は使わない）── CORS / Origin を GitHub Pages に限定
   │ 入力検証・ハニーポット・送信までの経過時間チェック・IP 単位レート制限・停止スイッチ
   ├─▶ DynamoDB（オンデマンド, TTL で自動削除）… フィードバック本文・投票イベント・レート制限カウンタ・ランキング集計
   ├─▶ S3（非公開）… 添付スクリーンショット（最大 3 枚）。issue 本文には、この API の GET /img/... の URL で埋め込む
   └─▶ GitHub REST API … SSM の fine-grained PAT で issue を代理作成（ラベル feedback / from-app）
CostGuardFunction（10 分ごと）… 今月の費用を見積もり、予算の 80% で上の全体を止める
```

添付画像はブラウザ側で縮小・WebP（非対応なら JPEG）に再エンコードしてから送ります（EXIF の位置情報なども消えます）。Lambda はファイルシグネチャで JPEG / PNG / WebP だけを受け付け、推測できないランダムなキーで保存します。画像は issue に埋め込まれるため**公開**扱いで、期限による自動削除はしていません（削除すると issue の画像が切れるため）。

## 使いすぎを止める仕組み

このスタックの予算は**月 5 ドル**です。攻撃や使いすぎで近づくと、自動で止まります。仕組み、最悪の場合の金額、止まったときの操作は [`docs/issues/aws-cost-guard.md`](../../docs/issues/aws-cost-guard.md) にまとめています。

新しいリソースや機能を足すときは、次の 2 つを守ってください。

- 外から呼べるものは `FeedbackFunction` の後ろに置く（CloudFront や API Gateway を直接足さない）。止められるのは、このスタックの 2 つの関数だけです。
- 費用の種類が増えるなら `costGuard.mjs` の見積もりに足し、`Project` タグを付ける。

## グローバル XP ランキング（#32）

設定の「ランキングに参加する」をオンにした利用者だけが XP を送信します（既定はオフ）。閲覧は誰でもできます。

| ルート | 内容 |
| --- | --- |
| `POST /leaderboard/xp` | `{ token, name, xp, batchId }`。`xp` は 1〜1000 の整数。日 / 週 / 月 / 累計の 4 バケットへ 1 回のトランザクションで加算 |
| `GET /leaderboard?period=daily\|weekly\|monthly\|all&limit=50&me=<公開ID>` | 上位 N 件（最大 50）と、`me` を渡した場合は本人の順位 |
| `POST /leaderboard/leave` | `{ token }`。現在と直前の各期間バケットから本人を削除（参加をオフにしたときにクライアントが送る） |

- **識別子**: アカウントは無く、ブラウザが生成したランダムな 128 bit の `token`（書き込み用の秘密値）だけで識別します。保存・表示されるのは `sha256("lb|" + token)` 先頭 20 桁の公開 ID だけで、token 自体は保存しません。公開 ID からは書き込めません。
- **期間の境界は UTC** です（毎日 0:00 UTC = 日本時間 9:00 に切り替え、週は ISO 8601 の月曜始まり、キー例 `2026-W42`）。どのバケットに入るかはサーバ時刻で決まり、クライアントの時刻は使いません。
- **キー設計**（既存の単一テーブルを共用）

  | pk | sk | 内容 | TTL |
  | --- | --- | --- | --- |
  | `lb#daily#2026-10-13` | 公開 ID | `xp`, `name`, `updated_at` | 期間終了 + 2 日 |
  | `lb#weekly#2026-W42` | 公開 ID | 同上 | 期間終了 + 7 日 |
  | `lb#monthly#2026-10` | 公開 ID | 同上 | 期間終了 + 31 日 |
  | `lb#all` | 公開 ID | 同上 | なし |
  | `lbu#<公開ID>` | `day#2026-10-13` | 1 日の XP 上限カウンタ | 当日終了 + 2 日 |
  | `lbb#<公開ID>` | `batchId` | 再送の重複排除マーカー | 3 日 |

- **不正対策（限界あり）**: 1 リクエスト最大 1,000 XP、1 人 1 日最大 5,000 XP（超過分は切り捨て）、IP 単位で 1 分 20 回、表示名は制御文字・不可視文字（双方向制御など）を除去して 30 文字まで、同じ `batchId` の再送は加算しない、Origin 制限。ただし静的サイトなので、token を作り直せば別人として参加でき、XP の正当性（実際に学習したか）も検証できません。**ランキングは目安であり、完全な不正防止はしていません。** 不適切な表示名や明らかな水増しは、DynamoDB コンソールで該当の `lb#...` / 公開 ID のアイテムを削除してください。
- **読み出し**: 期間バケットを Query で全件読み（最大 10 ページ）、Lambda 内で並べ替えて 30 秒キャッシュします。参加者が数万人規模になったら GSI（xp ソート）や定期集計への切り替えを検討してください。
- **停止スイッチ**: `AcceptSubmissions=false` で XP の書き込みは止まりますが、閲覧と退出（削除）は動き続けます。

## 学習リマインダーのプッシュ通知（#107）

利用者が設定で「スマホに通知する」をオンにした端末にだけ、選んだ時刻に 1 日 1 回、その日にまだ学習していなければ通知を送ります。

```
ブラウザ ─ /push/* ─▶ FeedbackFunction ─▶ DynamoDB（宛先・時刻）
EventBridge Scheduler（15 分ごと）─▶ PushSenderFunction ─▶ プッシュサービス（Google / Apple / Mozilla / Microsoft）
                                        └ SSM の VAPID 秘密鍵を読めるのはこの関数だけ
```

| ルート | 内容 |
| --- | --- |
| `GET /push/key` | `{ enabled, publicKey }`。鍵が未設定または停止中は `enabled: false`（画面にスイッチを出さない） |
| `POST /push/subscribe` | `{ token, subscription: { endpoint, keys }, time: "HH:MM", timeZone, lang, key, studiedDay? }`。登録と更新 |
| `POST /push/studied` | `{ token, day }`。その日は送らない |
| `POST /push/unsubscribe` | `{ token }`。登録を削除（停止中も受け付ける） |

- **鍵は 1 つだけ保存**します。SSM の秘密鍵から送信用の関数が公開鍵を計算し、`push#config` に書きます。クライアントの設定変更は不要です。秘密鍵を入れ替えると、各端末は次にサイトを開いたときに登録し直します。
- **送信先の制限（SSRF 対策）**: 宛先の URL は利用者から届くので、`fcm.googleapis.com`、`*.push.services.mozilla.com`、`*.push.apple.com`、`*.notify.windows.com` の https（既定ポート）だけを受け付け、リダイレクトには従いません。根拠: [Chrome](https://developer.chrome.com/blog/web-push-interop-wins) / [Mozilla](https://mozilla-services.github.io/autopush-rs/http.html) / [Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers) / [Microsoft](https://learn.microsoft.com/en-us/windows/apps/design/shell/tiles-and-notifications/firewall-allowlist-config)。
- **キー設計**（既存の単一テーブルを共用。Scan は使わない）

  | pk | sk | 内容 | TTL |
  | --- | --- | --- | --- |
  | `push#sub#<token のハッシュ>` | `sub` | 宛先、鍵、時刻、タイムゾーン、言語、最後に学習した日・開いた日時・送った日 | 最後に開いてから 180 日 |
  | `push#slot#<UTC の HH:MM>` | token のハッシュ | その 15 分枠で送る相手 | 同上 |
  | `push#run` | 枠の開始時刻 | 処理し終えた枠 | 2 日 |
  | `push#config` | `vapid` | 公開鍵 | なし |

- **夏時間**: 処理のたびに次回の時刻を計算し直し、UTC の枠が変わる人だけ移します。
- **二重に送らない**: 送る前に「その日の分」を条件付き書き込みで確保します。同時に 2 回起動しても、送るのは 1 回です。
- **失敗したとき**: 429 / 5xx は 1 回の実行で 2 回まで、次の実行でも（予定から 45 分後まで）やり直します。404 / 410 は登録を削除します。応答がなかった場合は、届いた可能性があるのでその日は送り直しません。時間切れで残った人は次の実行で送ります。
- **自動休止**: 最後にサイトを開いてから 14 日を過ぎると送るのをやめ、次に開くと再開します。
- **送信用の関数は同時実行数を予約していません。** 起動するのは自分のスケジュールだけで、タイムアウト（120 秒）は起動間隔より短く、重なっても上の確保で二重送信を防ぎます。
- **ログ**: `/aws/lambda/<スタック名>-push-sender`（14 日保持）。毎回 `push_run` に件数を出します。宛先の URL は記録しません。

  | `counts` | 意味 |
  | --- | --- |
  | `sent` | 送信した |
  | `skipped` | 今日は学習済み、または送信済み |
  | `retry` | 混雑や一時的な障害。次の実行でやり直す |
  | `gone` | 宛先が無効になっていたので登録を削除した |
  | `paused` | 14 日開いていないので休止した |
  | `old_key` | 以前の鍵で登録されている。端末が次に開いたときに更新される |
  | `no_answer` / `rejected` | 応答なし / 拒否（`push_rejected` に状態コード） |
  | `moved` / `stale` | 枠の移動 / 古い行の掃除 |

### プッシュ通知の運用

2026-12 に設定済みで、2027-01-01 に実機（Android）で受信を確認しました。AWS の操作はエージェントではなく、権限を持つ人が行います。

#### 鍵の作成とデプロイ（作り直すとき）

1. 最新の main を取得する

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

#### 止め方

プッシュ通知だけを止めます。登録は残り、`true` に戻すと再開します。

```powershell
cd infra/feedback
sam build
sam deploy --stack-name aws-study-feedback --region ap-northeast-1 --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides PushEnabled=false
```

`PushEnabled` の値は次のデプロイにも引き継がれます。再開するときは `PushEnabled=true` を明示してください。

#### 元に戻す方法

1. 上の「止め方」で送信を止める。
2. GitHub で PR を revert する（画面からスイッチが消える）。
3. main を取得し直して `sam build` → `sam deploy`（送信用の関数とスケジュールが削除される。フィードバック・ランキングのデータには影響しない）。
4. 鍵を消す: `aws ssm delete-parameter --region ap-northeast-1 --name /study-navigator/push/vapid-private-key`

テーブルに残った登録情報は、最後にサイトを開いた日から 180 日で自動的に削除されます。

#### うまく届かないとき（切り分け手順）

1. `/push/key` が `"enabled":false` → 「鍵の作成とデプロイ」を確認する。
2. ログを見る: `aws logs tail /aws/lambda/aws-study-feedback-push-sender --region ap-northeast-1 --since 1h`。`push_run` の `counts` の意味は上の表のとおり。
3. `counts` が空 → その時刻の登録がない（時刻・タイムゾーン・スイッチを確認）。
4. `sent` なのに届かない → 端末側（OS の通知設定、集中モード、省電力）を確認する。
5. `push_rejected 403` → 鍵の不一致。端末でサイトを開き直すと、新しい鍵で登録し直される。

## コスト

このサイトの規模なら **AWS の常時無料枠内**に収まる想定です（すべて 2026-10 時点）。

| リソース | 無料枠 | 備考 |
| --- | --- | --- |
| Lambda + Function URL | 月 100 万リクエスト / 40 万 GB 秒（常時無料） | Function URL 自体は追加料金なし。API Gateway を使わないので 12 か月制限の枠に依存しない |
| DynamoDB オンデマンド | 25 GB ストレージ（常時無料） | 書き込みは 100 万件あたり約 $0.7 程度の従量。投票 1 件 = 書き込み約 2 件 |
| SSM Parameter Store（Standard） | 無料 | Secrets Manager（$0.40/月）は使わない |
| CloudWatch Logs | 5 GB 取り込み（常時無料） | 保持 14 日 |
| S3 | なし | 保存は約 $0.025/GB 月。スクリーンショット数千枚でも月数セント |

- **ランキング**: XP 送信 1 回 = 6 アイテムのトランザクション（約 12 WRU）。クライアントは最大約 2 分に 1 回にまとめて送ります。例: 参加者 300 人 × 月 15 日 × 1 日 8 回 ≒ 3.6 万リクエスト ≒ 43 万 WRU ≒ **月 $0.6 程度**（東京リージョン単価）。閲覧は 30 秒キャッシュのため読み取りはごくわずかです。
- **プッシュ通知**: 300 人が毎日サイトを開く場合で**月 $0.05 程度**、3,000 人でも月 $0.4 程度の見込みです（東京リージョン、2026-12-29 時点の単価）。1 人の 1 日分（通知 1 件と登録の更新）に直すと約 $0.000005 です。プッシュサービス（Google など）への送信自体は無料です。
  - DynamoDB: 1 人 1 日あたり書き込み約 6 回（登録の更新 3・学習の記録 2・送信の確保 1）→ 300 人 × 30 日 × 6 ≒ 5.4 万 WRU ≒ $0.04。読み取りは約 2.5 万 RRU で $0.01 未満（100 万件あたり書き込み $0.715 / 読み取り $0.1425）
  - EventBridge Scheduler: 月 2,976 回。[月 1,400 万回まで無料](https://aws.amazon.com/eventbridge/pricing)
  - Lambda: 256 MB × 平均 3 秒 × 2,976 回 ≒ 2,200 GB 秒。[月 40 万 GB 秒・100 万リクエストまで無料](https://aws.amazon.com/lambda/pricing/)（API 側の呼び出しも同じ枠）
  - SSM は Standard なので無料。復号の KMS リクエストは月 2,976 回（[月 2 万回まで無料、超えると 1 万回 $0.03](https://aws.amazon.com/kms/pricing/)）
  - 東京リージョンの単価は AWS Price List の公開データ（[DynamoDB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonDynamoDB/current/ap-northeast-1/index.json)）で確認
- `BudgetEmail` パラメータを渡すと、費用の警告と「止めた・再開した」の知らせがそのアドレスに届きます。
- 濫用でコストが出そうなときは[手動で止められます](../../docs/issues/aws-cost-guard.md#手動で止める再開する)。再デプロイは要りません。

## デプロイ手順（ap-northeast-1）

前提: AWS CLI / SAM CLI。**root ユーザーではなく IAM ユーザー / SSO のプロファイルを推奨**します。

1. スタックをデプロイ（初回は `--guided` で samconfig.toml を作ってもよい）

   ```powershell
   cd infra/feedback
   sam build
   sam deploy --stack-name aws-study-feedback --region ap-northeast-1 `
     --resolve-s3 --capabilities CAPABILITY_IAM `
     --parameter-overrides BudgetEmail=<通知先メール>
   ```

   出力 `FunctionUrl` を控えます。

2. GitHub の **fine-grained personal access token** を作成（GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens）
   - Resource owner: リポジトリの所有者（`Kenta-Matsuda`）
   - Repository access: *Only select repositories* → `Kenta-Matsuda/Kenta-Matsuda.github.io-aws-study` だけ
   - Permissions: Repository permissions の *Issues: Read and write*（Metadata: Read は自動で付く。それ以外は不要）
   - 有効期限を設定し、失効前に更新する

3. トークンを SSM に **SecureString** で保存（**自分のターミナルで**実行し、チャット等に貼らない）

   ```powershell
   aws ssm put-parameter --region ap-northeast-1 --type SecureString `
     --name /study-navigator/feedback/github-token --value <TOKEN>
   # 更新（ローテーション）時は --overwrite を付ける
   ```

   パラメータ名はテンプレートの `GithubTokenParam`（既定 `/study-navigator/feedback/github-token`）と一致させます。Lambda はトークンをコンテナ内でキャッシュしますが、GitHub が 401 を返すと次の送信で SSM を読み直します。再デプロイは不要です。

   トークンが無い間も送信は受け付け、DynamoDB にだけ保存されます（issue は作られず、ログに `github_issue_skipped no_token` が出ます）。設定できたかは、アプリから 1 件送ってリポジトリに `feedback` / `from-app` ラベルの issue ができるか、または次で確認できます（値は表示しない）。

   ```powershell
   aws ssm describe-parameters --region ap-northeast-1 `
     --parameter-filters "Key=Name,Values=/study-navigator/feedback/github-token"
   ```

   なお SSM は `aws` / `ssm` で始まる名前（`/aws-xxx/...` のような先頭階層も含む）を予約しているため使えません。

   **既存スタックを更新するときの注意**: `sam deploy` は `--parameter-overrides` で渡さなかったパラメータに**前回の値**を使います（テンプレートの既定値には戻りません）。過去に `GithubTokenParam` を別の名前で上書きしてデプロイしていると、トークンを正しい名前で保存しても Lambda はその名前を読めず（IAM も旧名前にしか許可が無い）、ログに `github_token_unavailable AccessDeniedException <旧パラメータ名>` が出て issue は作られません。その場合は名前を明示して再デプロイします。

   ```powershell
   sam deploy --stack-name aws-study-feedback --region ap-northeast-1 `
     --resolve-s3 --capabilities CAPABILITY_IAM `
     --parameter-overrides GithubTokenParam=/study-navigator/feedback/github-token
   ```

   現在の値は `aws cloudformation describe-stacks --stack-name aws-study-feedback --query "Stacks[0].Parameters"` で確認できます。テンプレートは `aws` / `ssm` で始まる値を `AllowedPattern` で拒否するので、旧値が残ったままの更新はデプロイ時にエラーになります。
   Git Bash で実行する場合は `/` 始まりの引数がパス変換されるので `MSYS_NO_PATHCONV=1` を付けてください。

4. `js/config.js` の `FEEDBACK_API_URL` に手順 1 の URL を設定して公開すると、フィードバックの「送信」がアカウント不要の直接送信に切り替わり、Good / Bad 投票も送られるようになります。グローバルランキング（#32）も同じ URL を使います。空文字に戻せば従来の挙動です（ランキングは「利用できません」表示になり、フォームは「現在送信できません」と表示して「テキストをコピー」だけを案内します）。

5. 動作確認

   ```powershell
   curl.exe https://<FunctionUrl>/health
   # ランキング（Origin 制限があるので許可済みオリジンを付ける）
   curl.exe -H "Origin: https://kenta-matsuda.github.io" "https://<FunctionUrl>/leaderboard?period=weekly"
   ```

ランキング機能（#32）を追加したバージョンへの更新は、既存スタックに対して手順 1 の `sam build` → `sam deploy` を再実行するだけです（Lambda のコードと IAM ポリシー〔Query / GetItem / DeleteItem / ConditionCheckItem の追加〕が更新されます。テーブルの作り直しはありません）。初回に `--parameter-overrides`（`BudgetEmail` など）を付けた場合は同じ値を付けてください（`samconfig.toml` に保存済みなら不要）。

## 運用

- **停止**: `sam deploy ... --parameter-overrides AcceptSubmissions=false`（プッシュ通知だけを止めるときは `PushEnabled=false`）
- **集計**: `node scripts/export-feedback.mjs` で `feedback-export/` に CSV（自由記述 / 投票イベント / 対象ごとの Good・Bad 集計）を書き出します。問題単位の学習イベント（`POST /events`、issue #225 §9: 生成・回答・セット完了。問題文は含まず ID のみ）は `node scripts/export-learning-events.mjs` で `learning-events.csv` と `unit-summary.csv`（試験 × 出題単位ごとの回答数・正答率）を書き出します。表計算ソフトや Amazon Quick（後述）にそのまま渡せます。
- **データ保持**: フィードバックは約 400 日、投票は約 800 日で TTL により自動削除。IP は生値を保存せず、スタック固有のソルト付きハッシュのみ保持します。ランキングの日 / 週 / 月バケットは期間終了から 2 / 7 / 31 日後に自動削除。累計（`lb#all`）は参加者が退出するまで残ります（退出しないまま端末のデータを消した参加者の累計行は残り続けるため、必要なら手動で削除してください）。
- **ログ**: `/aws/lambda/<関数名>`（14 日保持）。GitHub 投稿失敗は `github_issue_failed`（HTTP エラー）/ `github_issue_error`（タイムアウト等）、トークン未設定は `github_issue_skipped` で出力されます。

## BI（Amazon Quick）について

2026-10 時点の Amazon Quick の料金体系では、**Free / Plus / Max プランには Quick Sight（BI ダッシュボード / データセット作成）が含まれません**。ダッシュボード作成は AWS アカウント経由の Enterprise プラン（$40/ユーザー/月 + アカウントあたり $250/月のインフラ料金）が必要で、30 日間の無料トライアル後は自動的に Enterprise として課金が始まります。DynamoDB を直接の接続先にもできず、Athena の DynamoDB コネクタ（Lambda + Glue）を挟む必要があります。

そのため本構成では BI 連携を常設せず、次のように使うことを想定しています。

- 定期的に `scripts/export-feedback.mjs` で CSV を出し、**Quick の Free プラン（AWS アカウント不要）のチャット / Spaces に渡して傾向を要約させる**、または表計算ソフトで集計する。
- 本格的なダッシュボードが必要になった時点で、DynamoDB → S3 エクスポート → Athena → Quick Sight（Enterprise）へ拡張する（設計は [`docs/action-required/issue-167-feedback-analytics-dynamodb.md`](../../docs/action-required/issue-167-feedback-analytics-dynamodb.md)）。
