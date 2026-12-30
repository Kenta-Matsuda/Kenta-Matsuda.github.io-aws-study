# ブランドの刷新: マスコット「ナビ丸」・アプリアイコン・OG 画像

## 概要

これまでのサイトの見た目には一貫したキャラクターがありませんでした。

- アプリアイコンは「雲 + 本 + チェック」（のちにコンパス星）の単純な図形で、安っぽく見える
- X のカード画像（`assets/og/*.png`）は AI 生成の雲のキャラクターで、何のキャラクターなのか伝わらない。しかも 1 枚 8〜9MB（2816×1536）あり、X のカード画像の上限（5MB）を超えていた
- ダッシュボードの XP バーには、上のどれとも関係のない棒人間が歩いていた

そこで、手書きの SVG だけで作ったオリジナルのマスコット **「ナビ丸」** を中心に、アプリアイコン・favicon・OG 画像・アプリ内の表示を 1 つのデザインにそろえました。ラスター画像の埋め込み・外部フォント・外部参照は使っていません。

> **変更の経緯**: 最初のマスコットは合格だるまの「ナビ丸」でした（PR #289）。2026-12-30 に、名前は「ナビ丸」のまま、本の帽子をかぶった丸い姿へ描き直しました。6 色から選べます（PR #322）。
>
> 商標の調査はしていません。正式に名乗る前に確認してください（名前を変えるときは `js/locales/*.json` の `mascot.*` とこのドキュメントを直します）。

## コンセプト

**開いた本を帽子のようにかぶった、まんまるの案内役** = 「合格ナビゲーター」。

- **本の帽子**: ひと目でこのサイトのキャラクターだと分かる、ただ 1 つの目印。開いた本を背を上にしてかぶり、横からしおりがたれています。小さく表示しても、屋根の形が残ります
- **丸い体**: 丸い体がそのまま顔。形は「体・本・手 2 つ・足 2 つ」だけです
- **28 種類の表情**: ふだんはおだやかで、うれしいと跳ね、驚くと本まで跳び上がる。勉強するときは、かぶっていた本を手に取って読み、合格すると本を放り上げます
- **子どもの純粋さ**: 上の称号では大人ぶります。AWSキングでは本の上に王冠をのせ、AWS大賢者では大きすぎる帽子とつけひげをつけて、片目でこちらの反応をうかがっています
- **テクテク歩く**: 短い足で足踏みします。XP バーの上では、いつも歩いています
- **色ごとの性格**: 下の「色と性格」を参照

既存のキャラクターやロゴ（Duolingo のフクロウ、GitHub の Octocat、Android のロボット、Reddit の Snoo、X/Twitter の鳥、AWS のロゴやスマイルマークなど）には似せていません。**AWS のロゴ・商標画像は一切使っていません**（文字の「AWS」は OG 画像のサイト名と称号名にだけ出ます）。

## 色と性格

基本の色は「そら」です。[着せ替え](mascot-wardrobe.md) で変えられ、画面のすべてのナビ丸と、シェア用のカードに反映されます。アプリアイコン・favicon・OG 画像は「そら」で固定です。

| id | 名前 | 性格 | その色だけが見せる表情（`habit`） |
| --- | --- | --- | --- |
| `sky` | そら | まじめでがんばり屋 | なし（基本） |
| `honey` | はちみつ | のんびりしていて、おおらか | ふだんは鼻歌（`idle` → `hum`）、眠いとすぐ寝る（`sleepy` → `sleep`）、間違えても「ほっ」（`oops` → `relief`） |
| `sakura` | さくら | ほめ上手の甘えんぼう | うれしいと目がハート（`happy` → `love`）、間違えるとうるうる（`oops` → `teary`） |
| `tomato` | トマト | 負けずぎらいの熱血 | うれしいと目がきらきら（`happy` → `sparkle`）、考えるときは目が燃える（`think` → `focus`）、間違えるとくやし泣き（`oops` → `cry`） |
| `grape` | ぶどう | 物知りで、ちょっと背伸び | うれしいと得意げ（`happy` → `proud`）、考えるときは本を読む（`think` → `study`）、間違えると目がぐるぐる（`oops` → `dizzy`） |
| `milk` | ミルク | はずかしがりやで、やさしい | うれしいと照れる（`happy` → `shy`）、間違えるとどきどき（`oops` → `nervous`） |

- 「今日のハイライト」のナビ丸を押すと、色ごとの 3 つのひとことを順に話します。着せ替えの画面では 1 つ目を見せます
- 間違えた直後の表情に、怒る・責めるように見えるもの（`sulk` など）は使いません（テストで検査）
- 色の選択は、このブラウザーの localStorage（`asn_mascot_color_v1`）にだけ保存します

## ムード（表情）

体と足の形は全ムードで同じです。変わるのは眉・目・口・手・本の傾き・小物・エフェクトだけです。

| ムード | 名前 | いまの使いどころ |
| --- | --- | --- |
| `idle` | ふつう | 既定。何も起きていないとき |
| `happy` | にっこり | 小さな達成（ミッション達成、正解した直後、XP バーの上） |
| `cheer` | やったー | 大きな達成（称号の解放、連続学習のマイルストーン、ルーティン完了） |
| `wave` | やあ | あいさつ（トップページ、その日はじめての訪問、OG の既定カード） |
| `think` | うーん | 考える場面（弱点の分析、スコアが伸びなかったカード） |
| `sleepy` | ねむい | 連続学習が途切れそうな夜、学習していない日のカード |
| `oops` | しまった | 答えを間違えた直後。責めるのではなく、いっしょに「しまった」の顔をする |
| `proud` | えっへん | 目標正答率の達成、AWSマスターの称号 |
| `pass` | 合格！ | 合格のお祝いのトースト |
| `king` / `sage` | 王さま気分 / 大賢者のつもり | AWSキング・クラウドの皇帝 / クラウドの賢者・AWS大賢者の称号だけ |
| `focus` `sparkle` `study` `wink` | やるぞ / きらきら / おべんきょう / ウインク | 「今日のハイライト」の種類、色ごとの表情 |
| `love` `shy` `hum` `idea` `relief` `sleep` `teary` `cry` `nervous` `dizzy` | だいすき / てれてれ / ごきげん / ひらめいた / ほっ / すやすや / うるうる / えーん / どきどき / ぐるぐる | 色ごとの表情と、ひとこと |
| `laugh` `surprise` `sulk` | 大笑い / びっくり / ぷんぷん | いまは予備 |

## 使い方のルール

### してよいこと

- 用意されたムードを、上の表の意味に合う場面で使う
- 白・薄い色・濃紺・ダークモードの面の上に置く（どの色の体も、濃い輪郭で囲んであります）
- 正方形のまま拡大・縮小する。最小は 32px（それより小さい場所には `assets/favicon.svg` の簡略マークを使う）
- 画面に動きを付けたいときは `renderMascot(..., { animate: true })` を使う（下記）

### してはいけないこと

- 縦横比を変える、回転・反転させる、用意された 6 色以外に塗り替える、体の形を変える
- 写真や派手なグラデーションの上に置く、ドロップシャドウやぼかしなどのフィルターを重ねる（XP バーの上の小さな影だけは例外）
- 1 つの画面に何体も並べる（主役は 1 体。トーストなどの小さな表示は除く）
- 間違いを責める・急かすなど、学習者を不安にさせる文言と組み合わせる
- AWS のロゴやサービスアイコンと並べて、公式のキャラクターであるかのように見せる（このサイトは非公式です）
- マスコットの SVG の中に文字を入れる（文言は HTML 側に置き、翻訳できるようにする）

### 色

`js/mascot.js` の `MASCOT_PALETTES`（6 色）と `MASCOT_COLORS`（全色で共通）が原本です。

| 色 | 体 | 影 | つや | 本と靴 | ほおとしおり |
| --- | --- | --- | --- | --- | --- |
| `sky` | `#8fd0ff` | `#62b1ee` | `#d6eeff` | `#ffb52e` | `#ff9fb3` |
| `honey` | `#ffd057` | `#f6b233` | `#ffeeb5` | `#ff7a59` | `#ff9a86` |
| `sakura` | `#ffb8d2` | `#f792b6` | `#ffe3ee` | `#7a5cf0` | `#ff7fa6` |
| `tomato` | `#ff9482` | `#ee6f5f` | `#ffcabf` | `#ffc93d` | `#f0525c` |
| `grape` | `#c5b3ff` | `#a38cf0` | `#e8e0ff` | `#ffc53d` | `#ff9cc0` |
| `milk` | `#fff6e6` | `#ecd9bb` | `#ffffff` | `#ff8f6b` | `#ffb3a8` |

共通: 輪郭・眉・目・口は ink `#3a2f4a`、舌は `#ff8a8a`、きらめきは amberLight `#ffb84d` と violet `#a78bfa`、Zzz は indigo `#818cf8`。

線の太さは、輪郭・眉・口が 5、閉じた目が 7 です（単位は 240 グリッド）。それ以外はすべて塗りです。

## ファイルの契約

### マスコットの SVG（他の機能から使ってよい固定の契約）

```
assets/mascot/mascot-<ムード>.svg   # 28 個。色は基本の「そら」だけ
```

- 独立した SVG。`viewBox="0 0 240 240"`、透過背景、各 8KB 以下（現在 3.5〜4.8KB）
- `<image>`・`<foreignObject>`・`<script>`・`<style>`・文字・外部参照を含まない。アニメーションしない静止画なので、`<img>` でも `new Image()` → canvas の `drawImage()` でも同じ絵になる
- 足の裏は y=226、体（顔）の中心は (120, 135) 付近、本の背は y=39。足元の影は y=230 付近
- アニメーション用の id / class（全ムード共通）:
  `.mascot-shadow`、`.mascot-figure` > `.mascot-pose`、`#mascot-leg-l|r.mascot-leg.mascot-leg--l|r`、`#mascot-body.mascot-body`、`.mascot-face`（`#mascot-eyes.mascot-eyes`、`.mascot-cheeks`、`.mascot-brows`、`.mascot-mouth`）、`#mascot-arm-l|r.mascot-arm.mascot-arm--l|r`。`#mascot-hat.mascot-hat`（本）と `#mascot-ribbon.mascot-ribbon`（しおり）は `study` と `sage` 以外、`.mascot-brows` と `.mascot-prop`（小物）は使うムードだけ、`.mascot-fx` はエフェクトのあるムードだけ

- ほかの色はファイルを持ちません。`<img>` や canvas で使うときは `mascotImageSrc(mood, color)` が data URL を返します
- オフライン用に `sw.js` が先に保存するのは、ファイルとして読み込むムードだけです（ほかは `js/mascot.js` から描きます）

これらのファイルは手で編集しません。原本は `js/mascot.js` で、`scripts/generate-mascot.mjs` が書き出します。

### `js/mascot.js`

| export | 説明 |
| --- | --- |
| `MASCOT_MOODS` | ムード名の配列 |
| `mascotSrc(mood, base?)` | 独立 SVG ファイルの URL（`./assets/mascot/mascot-<mood>.svg`）。知らないムードは `idle` |
| `mascotImageSrc(mood, color, base?)` | `<img>` 用の URL。基本の色はファイル、ほかの色は data URL（色ごとの表情を反映） |
| `MASCOT_PALETTES` / `MASCOT_CHARACTERS` | 6 色の配色 / 色ごとの表情（`habit`）と、話すときの表情（`talk`） |
| `mascotSvg(mood, color?)` | 独立 SVG の文字列。DOM 不要 |
| `mascotParts(mood, color?)` | `{ defs, shadow, figure, fx }`。アイコンや OG 画像など、大きな SVG に埋め込むとき用 |
| `mascotMarkup(mood, { size, animate, label, uid, color })` | インライン用の SVG 文字列（純粋関数） |
| `renderMascot(container, mood, { size, animate, label })` | `container` に SVG をインライン展開する。色を渡さなければ、いま選ばれている色とその表情で描く。同じ引数で呼び直しても作り直さない |
| `setActiveMascotColor(color)` / `getActiveMascotColor()` | いまの色。変えると、画面のナビ丸をまとめて描き直す |
| `hydrateMascots(root?)` | `[data-mascot]` のプレースホルダーをまとめて描画する |
| `mascotMoodForEmoji(emoji)` | 「今日のハイライト」の絵文字からムードを決める |
| `mascotMoodForMilestone(id)` | 称号のお祝いに使うムードを決める（賢者と大賢者は `sage`、キングと皇帝は `king`、マスターとグランドマスターは `proud`、その上の 2 つは `sparkle`、ほかは `cheer`） |
| `scopeSvgIds(svg, suffix)` | SVG 内の id を 1 体ごとに一意にする |

HTML だけで置く場合（`initApp()` の `hydrateMascots(document)` が描画します）:

```html
<span class="mascot-slot" data-mascot="cheer" data-mascot-size="52" data-mascot-animate="true"></span>
```

- `label` / `data-mascot-label` を渡すと `role="img"` と `aria-label` が付きます。渡さなければ装飾として `aria-hidden="true"` になります。隣に同じ意味の文章があるときは装飾のままにします
- 翻訳キーは `mascot.*`（`js/locales/ja.json` / `en.json`）にあります。`mascot.name`（名前）、`mascot.alt`（一般的な代替テキスト）、`mascot.intro`（キャラクターの紹介。「今日のハイライト」のツールチップに使用）、`mascot.colors.<色>`（名前、性格、3 つのひとこと）
- 複数のマスコットを 1 ページにインライン展開しても id が衝突しないよう、`renderMascot()` が 1 体ごとに id を付け替えます（`display: none` の中にあるコピーの `clipPath` を別のコピーが参照して、体が消えるのを防ぐため）

### `js/mascotColor.js`

色と着せ替えの保存と、押すと話すナビ丸（`#mascotTalkBtn`）を動かします。色が変わると `document` に `asn:mascot-color` を送るので、`<img>` で描く側はそれを受けて画像を差し替えます。

### `assets/mascot.css`

`.mascot--animate` が付いたインライン SVG だけが動きます。

- 全ムード: 足もとを支点にゆっくり揺れ、本がふわっと浮いて、しおりがゆれる。目を開けているムードはまばたき
- `happy` と XP バーの上: 左右の足を交互に上げて足踏みする / `surprise`: 跳び上がる / `oops`: 首をふる / `pass`: 本を放り上げる
- `cheer`: 小さく跳ねて、きらめきが瞬く / `wave`: 手を振る / `think`: 点が順に灯る / `sleep`: こっくりして Zzz が浮かぶ
- `prefers-reduced-motion: reduce` ではすべて止まります

## アプリ内の配置

| 場所 | 内容 |
| --- | --- |
| ヘッダーのタイトル横（`#brandMark`、640px 以上） | `assets/favicon.svg` の簡略マーク（40px） |
| 「今日のハイライト」（`#highlightMascot`） | これまでの絵文字の代わりにナビ丸。ハイライトの種類に合わせて表情が変わり、押すとひとこと話す |
| 着せ替え（`#wardrobeModal`） | 選んでいる姿と、その色の性格・ひとこと。アイテムの見本 |
| 合格のお祝いのトースト | `pass` |
| 称号解放トースト | 称号に合わせて `cheer` / `proud` / `king` / `sage`（右下の小さなバッジで種類を示す） |
| 連続学習マイルストーンのトースト | `cheer` |
| デイリーハブのあいさつ（`#dhMascot`） | 状況に合わせて変わる（`js/dailyRitual.js` の `pickMascotMood`）。間違えた直後は `oops` |
| ミッション達成トースト | `happy` |
| XP バー（`#xpWalker`） | 棒人間の代わりに、バーの上をテクテク歩くナビ丸（`happy`。大賢者になると `sage`）。位置は従来どおり `style.left` で決まる |

## アプリアイコンと favicon

| ファイル | 用途 |
| --- | --- |
| `assets/icon.svg` / `icon-192.png` / `icon-512.png` | 濃紺の角丸タイルに立つ全身のナビ丸（purpose `any`） |
| `assets/icon-maskable.svg` / `icon-maskable-512.png` | 全面塗り。モチーフは中央 80% のセーフゾーンの中（purpose `maskable`） |
| `assets/apple-touch-icon.png` | 180×180、不透明（iOS 用） |
| `assets/favicon.svg` / `favicon-32.png` | 16〜48px 専用の簡略マーク（顔のアップ）。全身のアイコンは 16px でつぶれるため、ピクセルの格子に合わせて描き分けています |

`manifest.json` のアイコンの宣言は変えていません（同じファイル名のまま中身を差し替え）。

## OG 画像と共有ページ

- `assets/og/default.png`: サイトの既定カード。`index.html` の `og:image` / `twitter:image` が指します
- `assets/og/<称号>.png`: 称号ごとのカード（`js/milestones.js` の 20 称号すべて）。`share/<id>.html` の `og:image` が指します。`senior_architect` だけは、以前からのファイル名 `senior-architect.png` をそのまま使っています
- すべて 1200×630、1 枚 100〜130KB 程度（上限は 300KB。テストで検査）
- 構図: 左にサイト名・「称号を解放」・称号名・ナビ丸のひとこと・ランクの星、右にコンパスの文字盤とナビ丸。ランクが上がるほどきらめきが増えます。キングと皇帝は `king`、賢者と大賢者は `sage` の姿です
- `js/config.js` の `MILESTONE_SHARE_PAGE_IDS` に 20 称号すべてを入れました

## 再生成の手順

デザインを変えるときは **コードを直してから、次の順で** 再生成します（アイコンと OG 画像はマスコットのアートを埋め込むため）。

```bash
# 1. マスコット（js/mascot.js を編集したあと）
node scripts/generate-mascot.mjs            # assets/mascot/*.svg を書き出す
node scripts/generate-mascot.mjs --check    # 差分があれば exit 1

# 2. アイコン（構図は scripts/lib/brand-icon.mjs）
node scripts/generate-icons.mjs             # SVG マスター 3 種 + PNG 5 種

# 3. OG 画像（文言・構図は scripts/lib/og-cards.mjs）
node scripts/generate-og-images.mjs                     # 全 21 枚
node scripts/generate-og-images.mjs --only rookie,default
node scripts/generate-og-images.mjs --html-dir tmp      # 撮影に使った HTML も書き出す
```

- 2 と 3 は devDependency の Playwright（Chromium）で SVG / HTML を撮影します。追加の画像ライブラリは不要です
- OG 画像の文字は **実行したマシンのシステムフォント** で描かれます（Noto Sans JP → Hiragino Sans → BIZ UDPGothic → Yu Gothic UI → Meiryo の順）。日本語フォントの無い環境では文字化けするので、想定外のフォントが使われるとスクリプトが失敗します（`--allow-any-font` で無効化）。別のマシンで再生成すると、フォントの違いで見た目が少し変わります
- いまの画像は、GitHub Actions（Ubuntu）に Noto Sans CJK JP を入れて撮りました
- 称号を追加したら `scripts/lib/og-cards.mjs` の `MILESTONE_CARD_STYLE` にひとこととムードを足し、`share/<id>.html` を作り、`MILESTONE_SHARE_PAGE_IDS` に id を入れます（足りないとテストが失敗します）
- X はカード画像をキャッシュします。画像を差し替えても、すでに投稿されたリンクのプレビューはしばらく古いままのことがあります

## テスト

`tests/brand-assets.spec.mjs`

- マスコットの SVG: 存在、8KB 以下、viewBox、禁止要素・外部参照なし、`js/mascot.js` の出力と一致、体の形が全ムードで同じ、アニメーション用の id / class
- `js/mascot.js` の純粋関数（`mascotSrc`、`mascotMarkup`、`scopeSvgIds` など）
- 6 色: 形が同じで配色だけ違う、色ごとの表情、色の保存と読み込み、data URL
- アイコン: PNG のピクセルサイズ（IHDR を読む）、SVG マスターが生成コードと一致、maskable のセーフゾーン、`manifest.json` と `index.html` の参照先が存在する
- OG 画像: 全称号ぶんある、1200×630、300KB 未満、`share/*.html` が実在する画像を指し 1200×630 を宣言している、`MILESTONE_SHARE_PAGE_IDS` と共有ページの対応
- `sw.js` の `APP_SHELL` に実行時のファイルが入っている
- ブラウザ: ヘッダーのマークと「今日のハイライト」のナビ丸が表示される、押すと話す、着せ替えで色を変えるとすべてのナビ丸に反映されて再読み込み後も残る（320px）、`prefers-reduced-motion` で動きが止まる

## 関連

- 以前のアイコンの経緯: [pwa-png-icons.md](pwa-png-icons.md)（アイコンの絵柄と生成方法は、このドキュメントの内容に置き換わりました）
- 以前の XP ウォーカー: [xp-walker-redesign.md](xp-walker-redesign.md)（キャラクターはナビ丸に置き換わりました。`style.left` で位置を決める契約はそのままです）
