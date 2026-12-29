# ブランドの刷新: マスコット「ナビ助」・アプリアイコン・OG 画像

## 概要

これまでのサイトの見た目には一貫したキャラクターがありませんでした。

- アプリアイコンは「雲 + 本 + チェック」（のちにコンパス星）の単純な図形で、安っぽく見える
- X のカード画像（`assets/og/*.png`）は AI 生成の雲のキャラクターで、何のキャラクターなのか伝わらない。しかも 1 枚 8〜9MB（2816×1536）あり、X のカード画像の上限（5MB）を超えていた
- ダッシュボードの XP バーには、上のどれとも関係のない棒人間が歩いていた

そこで、手書きの SVG だけで作ったオリジナルのマスコット **「ナビ助」** を中心に、アプリアイコン・favicon・OG 画像・アプリ内の表示を 1 つのデザインにそろえました。ラスター画像の埋め込み・外部フォント・外部参照は使っていません。

> **変更の経緯**: 最初のマスコットは合格だるまの「ナビ丸」でした（PR #289）。運営者の依頼（同 PR のコメント）で、2026-12-29 に「ナビ助（なびすけ）」へ差し替えました。
>
> 商標の調査はしていません。正式に名乗る前に確認してください（名前を変えるときは `js/locales/*.json` の `mascot.*` とこのドキュメントを直します）。

## コンセプト

**頭にコンパスの針をのせた、一頭身の子ども** = 「合格ナビゲーター」。

- **一頭身**: 丸い体がそのまま顔。形は「体・針・手 2 つ・足 2 つ」だけに絞り、小さく表示しても誰だか分かるようにしています
- **ころころ変わる表情**: ふだんは素直でかわいく、驚くと目が点になり、間違えると「> <」になる。大げさなくらいの変化で、くすっとさせます
- **子どもの純粋さ**: 上の称号では大人ぶります。AWS大賢者では、大きすぎる帽子をかぶり、ひもで結んだつけひげをつけて、片目でこちらの反応をうかがっています
- **テクテク歩く**: 短い足で足踏みします。XP バーの上では、いつも歩いています
- **コンパスの針**: 道案内のしるし。気持ちに合わせて傾き、考えているときは行き先を探して回ります
- **配色**: 体はミント。白い面でも暗い面でも沈まない明るさで、濃い輪郭で囲んでいます。針と靴はサイトのアクセントの琥珀色です

既存のキャラクターやロゴ（Duolingo のフクロウ、GitHub の Octocat、Android のロボット、Reddit の Snoo、X/Twitter の鳥、AWS のロゴやスマイルマークなど）には似せていません。**AWS のロゴ・商標画像は一切使っていません**（文字の「AWS」は OG 画像のサイト名と称号名にだけ出ます）。

## ムード（表情）

体と足の形は全ムードで同じです。変わるのは眉・目・口・手・針の傾き・小物・エフェクトだけです。

| ムード | 見た目 | 意味・使いどころ |
| --- | --- | --- |
| `idle` | ぱっちりした目、ほほえみ | 既定。説明の横、何も起きていないとき |
| `happy` | にっこり目、開いた口 | 小さな達成（ミッション達成、良い調子のハイライト、XP バーの上） |
| `cheer` | にっこり目、大きな口、両手を上げる、きらめき | 大きな達成（称号の解放、連続学習のマイルストーン、目標達成） |
| `think` | 片眉を上げる、横目、口もとに手、針が行き先を探す | 考える場面（弱点の分析、ヒント、問題の作成中） |
| `sleepy` | 閉じた目、ぽかんと開いた口、寝た針、Zzz | しばらく学習していないとき、深夜、何もないときの空の状態 |
| `wave` | ぱっちりした目、開いた口、手を振る | あいさつ（はじめての訪問、朝のハイライト、OG の既定カード） |
| `surprise` | 目が点、まんまるの口、両手を広げる | びっくりする知らせ（いまは予備） |
| `oops` | 「> <」の目、波打つ口、汗 | 答えを間違えた直後。責めるのではなく、いっしょに「しまった」の顔をする |
| `proud` | すまし顔、腰に手 | 目標正答率の達成、AWSマスター・AWSキングの称号 |
| `sage` | 大きすぎる帽子、つけひげ、薄目 | AWS大賢者の称号だけ |

## 使い方のルール

### してよいこと

- 用意されたムードを、上の表の意味に合う場面で使う
- 白・薄い色・濃紺・ダークモードの面の上に置く（体がどの面でも沈まない明るさのミントです）
- 正方形のまま拡大・縮小する。最小は 32px（それより小さい場所には `assets/favicon.svg` の簡略マークを使う）
- 画面に動きを付けたいときは `renderMascot(..., { animate: true })` を使う（下記）

### してはいけないこと

- 縦横比を変える、回転・反転させる、色を塗り替える、体の形を変える
- 写真や派手なグラデーションの上に置く、ドロップシャドウやぼかしなどのフィルターを重ねる（XP バーの上の小さな影だけは例外）
- 1 つの画面に何体も並べる（主役は 1 体。トーストなどの小さな表示は除く）
- 間違いを責める・急かすなど、学習者を不安にさせる文言と組み合わせる
- AWS のロゴやサービスアイコンと並べて、公式のキャラクターであるかのように見せる（このサイトは非公式です）
- マスコットの SVG の中に文字を入れる（文言は HTML 側に置き、翻訳できるようにする）

### 色

`js/mascot.js` の `MASCOT_COLORS` が原本です。

| 名前 | 値 | 用途 |
| --- | --- | --- |
| mint | `#4cc9b8` | 体（光の当たる面）、favicon の地 |
| mintDark / mintLight | `#2fae9f` / `#9beadd` | 体の影 / つや |
| limb | `#3fbfae` | 手と足 |
| ink | `#1f2a40` | 輪郭・眉・目・口 |
| amber | `#ff9900` | 針の先、靴 |
| amberLight / amberPale | `#ffb84d` / `#ffc266` | きらめき、王冠 |
| cream | `#fff6e6` | 針の根もと |
| cheek / tongue | `#ff9aa8` / `#ff8a8a` | ほお / 舌 |
| indigo / violet | `#818cf8` / `#c084fc` | エフェクトだけに少量（Zzz、きらめき） |

線の太さは、輪郭・眉・口が 5、閉じた目が 7 です（単位は 240 グリッド）。それ以外はすべて塗りです。

## ファイルの契約

### マスコットの SVG（他の機能から使ってよい固定の契約）

```
assets/mascot/mascot-idle.svg
assets/mascot/mascot-happy.svg
assets/mascot/mascot-cheer.svg
assets/mascot/mascot-think.svg
assets/mascot/mascot-sleepy.svg
assets/mascot/mascot-wave.svg
assets/mascot/mascot-surprise.svg
assets/mascot/mascot-oops.svg
assets/mascot/mascot-proud.svg
assets/mascot/mascot-sage.svg
```

- 独立した SVG。`viewBox="0 0 240 240"`、透過背景、各 8KB 以下（現在 3.7〜4.6KB）
- `<image>`・`<foreignObject>`・`<script>`・`<style>`・文字・外部参照を含まない。アニメーションしない静止画なので、`<img>` でも `new Image()` → canvas の `drawImage()` でも同じ絵になる
- 足の裏は y=226、体（顔）の中心は (120, 129)、頭のてっぺんは y=58、針の先は y=5。足元の影は y=230 付近
- アニメーション用の id / class（全ムード共通）:
  `.mascot-shadow`、`.mascot-figure` > `.mascot-pose`、`#mascot-leg-l|r.mascot-leg.mascot-leg--l|r`、`#mascot-body.mascot-body`、`.mascot-face`（`#mascot-eyes.mascot-eyes`、`.mascot-cheeks`、`.mascot-brows`、`.mascot-mouth`）、`#mascot-arm-l|r.mascot-arm.mascot-arm--l|r`。`#mascot-needle.mascot-needle` は `sage` 以外、`.mascot-prop`（小物）は `sage` だけ、`.mascot-fx` はエフェクトのあるムードだけ

これらのファイルは手で編集しません。原本は `js/mascot.js` で、`scripts/generate-mascot.mjs` が書き出します。

### `js/mascot.js`

| export | 説明 |
| --- | --- |
| `MASCOT_MOODS` | ムード名の配列 |
| `mascotSrc(mood, base?)` | 独立 SVG ファイルの URL（`./assets/mascot/mascot-<mood>.svg`）。知らないムードは `idle` |
| `mascotSvg(mood)` | 独立 SVG の文字列（ファイルの中身と同じ）。DOM 不要 |
| `mascotParts(mood)` | `{ defs, shadow, figure, fx }`。アイコンや OG 画像など、大きな SVG に埋め込むとき用 |
| `mascotMarkup(mood, { size, animate, label, uid })` | インライン用の SVG 文字列（純粋関数） |
| `renderMascot(container, mood, { size, animate, label })` | `container` に SVG をインライン展開する。同じ引数で呼び直しても作り直さない |
| `hydrateMascots(root?)` | `[data-mascot]` のプレースホルダーをまとめて描画する |
| `mascotMoodForEmoji(emoji)` | 「今日のハイライト」の絵文字からムードを決める |
| `mascotMoodForMilestone(id)` | 称号のお祝いに使うムードを決める（大賢者は `sage`、キングとマスターは `proud`、ほかは `cheer`） |
| `scopeSvgIds(svg, suffix)` | SVG 内の id を 1 体ごとに一意にする |

HTML だけで置く場合（`initApp()` の `hydrateMascots(document)` が描画します）:

```html
<span class="mascot-slot" data-mascot="cheer" data-mascot-size="52" data-mascot-animate="true"></span>
```

- `label` / `data-mascot-label` を渡すと `role="img"` と `aria-label` が付きます。渡さなければ装飾として `aria-hidden="true"` になります。隣に同じ意味の文章があるときは装飾のままにします
- 翻訳キーは `mascot.*`（`js/locales/ja.json` / `en.json`）にあります。`mascot.name`（名前）、`mascot.alt`（一般的な代替テキスト）、`mascot.intro`（キャラクターの紹介。「今日のハイライト」のツールチップに使用）、`mascot.mood.<ムード>`（ムードごとの代替テキスト。`label` に渡す用）
- 複数のマスコットを 1 ページにインライン展開しても id が衝突しないよう、`renderMascot()` が 1 体ごとに id を付け替えます（`display: none` の中にあるコピーの `clipPath` を別のコピーが参照して、体が消えるのを防ぐため）

### `assets/mascot.css`

`.mascot--animate` が付いたインライン SVG だけが動きます。

- 全ムード: 足もとを支点にゆっくり揺れ、頭の針がふれる。目を開けているムードはまばたき
- `happy` と XP バーの上: 左右の足を交互に上げて足踏みする / `surprise`: 跳び上がる / `oops`: 首をふる
- `cheer`: 小さく跳ねて、きらめきが瞬く / `wave`: 手を振る / `think`: 点が順に灯り、針が行き先を探して回る / `sleepy`: こっくりして Zzz が浮かぶ
- `prefers-reduced-motion: reduce` ではすべて止まります

## アプリ内の配置

| 場所 | 内容 |
| --- | --- |
| ヘッダーのタイトル横（`#brandMark`、640px 以上） | `assets/favicon.svg` の簡略マーク（40px） |
| 「今日のハイライト」（`#highlightMascot`） | これまでの絵文字の代わりにナビ助。ハイライトの種類に合わせて表情が変わる |
| 称号解放トースト | 称号に合わせて `cheer` / `proud` / `sage`（右下の小さなバッジで種類を示す） |
| 連続学習マイルストーンのトースト | `cheer` |
| デイリーハブのあいさつ（`#dhMascot`） | 状況に合わせて変わる（`js/dailyRitual.js` の `pickMascotMood`）。間違えた直後は `oops` |
| ミッション達成トースト | `happy` |
| XP バー（`#xpWalker`） | 棒人間の代わりに、バーの上をテクテク歩くナビ助（`happy`。大賢者になると `sage`）。位置は従来どおり `style.left` で決まる |

## アプリアイコンと favicon

| ファイル | 用途 |
| --- | --- |
| `assets/icon.svg` / `icon-192.png` / `icon-512.png` | 濃紺の角丸タイルに立つ全身のナビ助（purpose `any`） |
| `assets/icon-maskable.svg` / `icon-maskable-512.png` | 全面塗り。モチーフは中央 80% のセーフゾーンの中（purpose `maskable`） |
| `assets/apple-touch-icon.png` | 180×180、不透明（iOS 用） |
| `assets/favicon.svg` / `favicon-32.png` | 16〜48px 専用の簡略マーク（顔のアップ）。全身のアイコンは 16px でつぶれるため、ピクセルの格子に合わせて描き分けています |

`manifest.json` のアイコンの宣言は変えていません（同じファイル名のまま中身を差し替え）。

## OG 画像と共有ページ

- `assets/og/default.png`: サイトの既定カード。`index.html` の `og:image` / `twitter:image` が指します
- `assets/og/<称号>.png`: 称号ごとのカード（`js/milestones.js` の 9 称号すべて）。`share/<id>.html` の `og:image` が指します。`senior_architect` だけは、以前からのファイル名 `senior-architect.png` をそのまま使っています
- すべて 1200×630、1 枚 100〜130KB 程度（上限は 300KB。テストで検査）
- 構図: 左にサイト名・「称号を解放」・称号名・ナビ助のひとこと・ランクの星、右にコンパスの文字盤とナビ助。ランクが上がるほどきらめきが増え、キングは王冠をかぶり、大賢者は `sage` の姿になります
- `js/config.js` の `MILESTONE_SHARE_PAGE_IDS` に 9 称号すべてを入れました

## 再生成の手順

デザインを変えるときは **コードを直してから、次の順で** 再生成します（アイコンと OG 画像はマスコットのアートを埋め込むため）。

```bash
# 1. マスコット（js/mascot.js を編集したあと）
node scripts/generate-mascot.mjs            # assets/mascot/*.svg を書き出す
node scripts/generate-mascot.mjs --check    # 差分があれば exit 1

# 2. アイコン（構図は scripts/lib/brand-icon.mjs）
node scripts/generate-icons.mjs             # SVG マスター 3 種 + PNG 5 種

# 3. OG 画像（文言・構図は scripts/lib/og-cards.mjs）
node scripts/generate-og-images.mjs                     # 全 10 枚
node scripts/generate-og-images.mjs --only rookie,default
node scripts/generate-og-images.mjs --html-dir tmp      # 撮影に使った HTML も書き出す
```

- 2 と 3 は devDependency の Playwright（Chromium）で SVG / HTML を撮影します。追加の画像ライブラリは不要です
- OG 画像の文字は **実行したマシンのシステムフォント** で描かれます（Noto Sans JP → Hiragino Sans → BIZ UDPGothic → Yu Gothic UI → Meiryo の順）。日本語フォントの無い環境では文字化けするので、想定外のフォントが使われるとスクリプトが失敗します（`--allow-any-font` で無効化）。別のマシンで再生成すると、フォントの違いで見た目が少し変わります
- 2026-12-29 の差し替えでは、日本語フォントのない環境だったので、文字の部分は前の画像のまま残し、右側の絵とロゴだけを新しい絵で描き直しました。文字も含めて作り直すときは、上のコマンドを日本語フォントのある環境で実行します
- 称号を追加したら `scripts/lib/og-cards.mjs` の `MILESTONE_CARD_STYLE` にひとこととムードを足し、`share/<id>.html` を作り、`MILESTONE_SHARE_PAGE_IDS` に id を入れます（足りないとテストが失敗します）
- X はカード画像をキャッシュします。画像を差し替えても、すでに投稿されたリンクのプレビューはしばらく古いままのことがあります

## テスト

`tests/brand-assets.spec.mjs`

- マスコットの SVG: 存在、8KB 以下、viewBox、禁止要素・外部参照なし、`js/mascot.js` の出力と一致、体の形が全ムードで同じ、アニメーション用の id / class
- `js/mascot.js` の純粋関数（`mascotSrc`、`mascotMarkup`、`scopeSvgIds` など）
- アイコン: PNG のピクセルサイズ（IHDR を読む）、SVG マスターが生成コードと一致、maskable のセーフゾーン、`manifest.json` と `index.html` の参照先が存在する
- OG 画像: 全称号ぶんある、1200×630、300KB 未満、`share/*.html` が実在する画像を指し 1200×630 を宣言している、`MILESTONE_SHARE_PAGE_IDS` と共有ページの対応
- `sw.js` の `APP_SHELL` に実行時のファイルが入っている
- ブラウザ: ヘッダーのマークと「今日のハイライト」のナビ助が表示される、`prefers-reduced-motion` で動きが止まる

## 関連

- 以前のアイコンの経緯: [pwa-png-icons.md](pwa-png-icons.md)（アイコンの絵柄と生成方法は、このドキュメントの内容に置き換わりました）
- 以前の XP ウォーカー: [xp-walker-redesign.md](xp-walker-redesign.md)（キャラクターはナビ助に置き換わりました。`style.left` で位置を決める契約はそのままです）
