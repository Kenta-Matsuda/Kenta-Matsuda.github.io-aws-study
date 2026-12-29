#!/usr/bin/env node
/*
 * scripts/generate-vapid-keys.mjs
 *
 * プッシュ通知（issue #107）の送信元を示す VAPID 鍵を、この端末の中だけで作る
 * （node:crypto のみ。通信もファイルへの書き出しもしない）。
 *
 * 保存が必要なのは秘密鍵だけ。公開鍵はサーバーが秘密鍵から計算して配るので、
 * クライアントの設定（js/config.js）を変える必要はない。
 *
 * 使い方:
 *   node scripts/generate-vapid-keys.mjs                 # 保存のしかたを表示する（鍵は作らない）
 *   node scripts/generate-vapid-keys.mjs --private-only  # 秘密鍵だけを標準出力へ
 *
 * --private-only は変数に受けて使う。秘密鍵が画面にもコマンド履歴にも残らない:
 *   $vapid = node scripts/generate-vapid-keys.mjs --private-only
 */
import { pathToFileURL } from 'node:url';
import { generateVapidKeys } from '../infra/feedback/src/webpush.mjs';

const PARAMETER = '/study-navigator/push/vapid-private-key';

/** 先頭が "-" の値は AWS CLI がオプションと取り違えるので、作り直す。 */
export function createStorableKeys(generate = generateVapidKeys) {
  let keys;
  do keys = generate(); while (keys.privateKey.startsWith('-'));
  return keys;
}

export function instructions() {
  return `VAPID 鍵を作って SSM に保存する手順（PowerShell。リポジトリのルートで実行）:

  $vapid = node scripts/generate-vapid-keys.mjs --private-only
  aws ssm put-parameter --region ap-northeast-1 --type SecureString --name ${PARAMETER} --value $vapid
  Remove-Variable vapid

- 秘密鍵はチャット・issue・リポジトリに貼らないでください。
- 公開鍵の保存は不要です（サーバーが秘密鍵から計算します）。
- 作り直す（更新する）ときは put-parameter に --overwrite を付けます。登録済みの端末は、
  次にサイトを開いたときに新しい鍵で自動的に登録し直されます。`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--private-only')) process.stdout.write(`${createStorableKeys().privateKey}\n`);
  else console.log(instructions());
}
