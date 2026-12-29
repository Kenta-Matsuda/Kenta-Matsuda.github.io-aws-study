# AWS 認定の提供状況 一次情報チェック（2026-12）

- 最終更新日: 2026-12-24
- 対象範囲: 本サイトが扱う 13 試験（CLF-C02 / AIF-C01 / SAA-C03 / DVA / SOA-C03 / MLA / DEA-C01 / SAP / DOP-C02 / AIP-C01 / ANS-C01 / SCS-C03 / AIB-C01）について、2026-12-24 時点の現行試験コード・提供状況・後継 / 廃止の発表・試験形式を AWS の一次情報で確認した結果。サイトに無い認定の有無も確認する
- 出典/参照: 各節に URL と原文の引用を記載（AWS 公式サイト `aws.amazon.com/certification/`、AWS ドキュメントの試験ガイド `docs.aws.amazon.com/aws-certification/`、AWS Training and Certification Blog）。サイト側の対応箇所は `README.md` / `js/data/exam-lifecycle.js` / `js/quiz.js`（`EXAM_MOCK_CONFIG`）

> このページは調査メモです。コードは変更していません。本サイトは AWS 非公式の学習支援サイトであり、ここに書いた内容は、2026-12-24 に下記 URL を取得して読んだ結果です。受験前には必ず各試験の公式ページで最新の情報を確認してください。
>
> 確認できなかった項目は推測で埋めず **未確認** と書き、何を試したかを併記しています。

## 調査方法

- 取得日: 2026-12-24（すべて同日）。`curl`（一般的なブラウザの User-Agent）で HTML / JSON を取得し、テキストに変換して該当箇所を読みました。
- かぎかっこ（「」）で囲んだ英文・和文は、取得したページの文言をそのまま写した引用です（表の見出しと値は「Exam duration 130 minutes」のように続けて書いています）。このページの引用 125 か所すべてについて、取得したテキストに同じ文字列が存在することを機械的に照合しました。
- 認定の一覧は次の 3 つを突き合わせました。
  1. 公式サイトの認定一覧ページ <https://aws.amazon.com/certification/exams/>（Professional の欄は JavaScript で描画されるため、同ページが参照するカード用データ `https://aws.amazon.com/api/dirs/items/search?item.directoryId=training-cards-interactive-certification-<business|foundational|associate|professional|specialty>&item.locale=en_US&size=50` も取得）
  2. 試験ガイドの索引ページ <https://docs.aws.amazon.com/aws-certification/latest/examguides/aws-certification-exam-guides.html>
  3. AWS ドキュメントのサイトマップ索引 <https://docs.aws.amazon.com/sitemap_index.xml> に載っている `aws-certification/latest/<ガイド名>/sitemap.xml` の一覧（新しい版のガイドが公開されていないかの確認）

## 一覧（2026-12-24 時点）

問題数のかっこ内は、採点対象の問題数 + 採点対象外の問題数です。合格点はスケールスコア（100〜1,000）の最低合格点です。

| 試験 | 現行の試験コード | 状態 | 後継 / 廃止の発表 | 問題数 | 試験時間 | 合格点 | 受験料 |
|------|------------------|------|--------------------|--------|----------|--------|--------|
| Cloud Practitioner | CLF-C02 | 提供中 | 発表なし | 65（50 + 15） | 90 分 | 700 | 100 USD |
| AI Practitioner | AIF-C01 | 提供中 | 発表なし | 65（50 + 15） | 90 分 | 700 | 100 USD |
| Solutions Architect – Associate | SAA-C03 | 提供中 | 発表なし | 65（50 + 15） | 130 分 | 720 | 150 USD |
| Developer – Associate | **DVA-C03**（2026-12-01 から） | 提供中（DVA-C02 は 2026-11-30 で終了） | DVA-C02 → DVA-C03 に改定済み | 65（50 + 15） | 130 分 | 720 | 150 USD |
| CloudOps Engineer – Associate | SOA-C03 | 提供中 | 発表なし | 65（50 + 15） | 130 分 | 720 | 150 USD |
| Machine Learning Engineer – Associate | 日本語: **MLA-C01**（2027-01-13 まで）／英語: MLA-C02 ベータ（試験コード ME1-C02） | 改定中 | MLA-C02 の一般提供は 2027-01-14（全言語）。同日 MLA-C01 は全言語で終了 | MLA-C01: 65／MLA-C02: 65（50 + 15）／ベータ: 85 | MLA-C01: 130 分／ベータ: 170 分／MLA-C02 標準版: **未確認** | 720 | MLA-C01: 150 USD／ベータ: 75 USD／MLA-C02 標準版: **未確認** |
| Data Engineer – Associate | DEA-C01 | 提供中 | 発表なし | 65（50 + 15） | 130 分 | 720 | 150 USD |
| Solutions Architect – Professional | **SAP-C03**（2026-11-17 から） | 提供中（SAP-C02 は 2026-11-16 で終了） | SAP-C02 → SAP-C03 に改定済み | 75（65 + 10） | 180 分 | 750 | 300 USD |
| DevOps Engineer – Professional | DOP-C02 | 提供中 | 発表なし | 75（65 + 10） | 180 分 | 750 | 300 USD |
| Generative AI Developer – Professional | AIP-C01 | 提供中 | 発表なし | 75（65 + 10） | 180 分 | 750 | 300 USD |
| Advanced Networking – Specialty | ANS-C01 | **廃止予定（最終受験日 2026-12-31）** | 後継の発表なし。廃止後は新規の認定を発行しない | 65（50 + 15） | 170 分 | 750 | 300 USD |
| Security – Specialty | SCS-C03 | 提供中 | 発表なし | 65（50 + 15） | 170 分 | 750 | 300 USD |
| AI Business Strategist | AIB-C01 | **ベータ試験として提供中** | 一般提供の開始日は**未確認** | ベータ: 85／標準版: **未確認** | ベータ: 170 分／標準版: 130 分 | 700 | ベータ: 50 USD／標準版: 100 USD |

表の“発表なし”は、下記の節“後継・廃止の発表が無いことの確認方法”に書いた情報源に、新バージョンや廃止の記載が見つからなかったという意味です（将来発表されないことを意味しません）。

## 結論（サイトへの影響）

1. **サイトが扱う 13 試験は、公式の認定一覧と過不足なく一致しています**（Business 1 / Foundational 2 / Associate 5 / Professional 3 / Specialty 2）。サイトに無い現行の認定はありません。
2. **DVA-C03 と SAP-C03 はすでに現行版です**（DVA-C02 は 2026-11-30、SAP-C02 は 2026-11-16 で終了）。サイトの教材 ID は `dva-c02` / `sap-c02` のままなので、移行が必要です（`README.md` と `js/data/exam-lifecycle.js` の日付は一次情報と一致）。
3. **MLA は、日本語なら 2027-01-13 まで MLA-C01、2027-01-14 から MLA-C02 です。** 2027-01-14 は AWS Training and Certification Blog（2026-09-01）に明記されています。公式の試験ページ自体は GA の日付を TBD と表示していますが、MLA-C01 の最終受験日が 2027-01-13 であることは書いており、矛盾はしません。
4. **ANS-C01 の最終受験日は 2026-12-31 で確定と判断します。** 英語の公式ページと認定一覧（英語・日本語）が 2026-12-31 と書いています。ただし**日本語・韓国語・簡体字中国語・ドイツ語・スペイン語の試験ページは「2026 年 8 月 25 日」のまま**で、英語ページが 2026-08-25 → 2026-12-31 に書き換えられた後、翻訳が更新されていないと見られます（下記参照）。サイトの `exam-lifecycle.js`（2026-12-31 まで retiring、2027-01-01 から retired）は英語の一次情報と一致します。
5. **AIB-C01 は 2026-12-24 時点でもベータ試験です。** サイト（`README.md` の表、`js/quiz.js` の `EXAM_MOCK_CONFIG`: 65 問 / 130 分）にはベータである旨の記載がありません。標準版の試験時間 130 分は試験ガイドと一致しますが、標準版の問題数は試験ガイドに記載がなく未確認です。
6. **SOA-C03 の公式ページの URL が変わっています。** `js/data/soa-c03.js` が使っている `…/certification/certified-sysops-admin-associate/` は、旧 SysOps Administrator のページ（2025 年の改定告知が残ったまま）を返します。認定一覧からリンクされている現行ページは `…/certification/certified-cloudops-engineer-associate/` です。
7. SAA / CLF / DOP / DEA / AIF / SOA / SCS / AIP / AIB には、新バージョンや廃止の発表は見つかりませんでした。一部の試験で**日本語以外の言語**の提供終了が告知されています（日本語は対象外）。

## 試験ごとの根拠

各項目の確認日はすべて 2026-12-24 です。

### CLF-C02（AWS Certified Cloud Practitioner）

- 公式ページ: <https://aws.amazon.com/certification/certified-cloud-practitioner/>
  - 「Category Foundational」「Exam duration 90 minutes」「65 questions; either multiple choice or multiple response」「100 USD. Visit Exam pricing for additional cost information, including foreign exchange rates」
  - 言語の提供終了: 「The AWS Certified Cloud Practitioner exam in Italian and German will be retired after December 31, 2026.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/cloud-practitioner-02/cloud-practitioner-02.html>
  - 「The exam includes 50 questions that affect your score.」「The exam includes 15 unscored questions that do not affect your score.」「The minimum passing score is 700.」

### AIF-C01（AWS Certified AI Practitioner）

- 公式ページ: <https://aws.amazon.com/certification/certified-ai-practitioner/>
  - 「Exam duration 90 minutes」「Exam format 65 questions」「Cost 100 USD.」
  - 言語の提供終了: 「The AWS Certified AI Practitioner exam in Italian and German will be retired after October 15, 2026.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/ai-practitioner-01/ai-practitioner-01.html>
  - 「The exam includes 50 questions that affect your score.」「The exam includes 15 unscored questions that do not affect your score.」「The minimum passing score is 700.」

### SAA-C03（AWS Certified Solutions Architect - Associate）

- 公式ページ: <https://aws.amazon.com/certification/certified-solutions-architect-associate/>
  - 「Exam duration 130 minutes」「65 questions; either multiple choice or multiple response」「150 USD.」
  - 言語の提供終了: 「The AWS Certified Solutions Architect - Associate exam in Italian will be retired after December 31, 2026.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html>
  - 「The exam includes 50 questions that affect your score.」「The minimum passing score is 720.」

### DVA-C02 → DVA-C03（AWS Certified Developer - Associate）

- 公式ページ: <https://aws.amazon.com/certification/certified-developer-associate/>
  - 「Exam duration 130 minutes」「65 questions; either multiple choice or multiple response」「150 USD.」
  - ページには旧版に関する告知はもう無く、試験ガイドへのリンクは `developer-associate-03`、Exam Prep へのリンクは `…/exam-prep/developer-associate-DVA-C03` を指しています。
- 試験ガイド（DVA-C03）: <https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03.html>
  - 「Note: This exam is being updated. Registration for the updated version of the exam (DVA-C03) opened on October 27, 2026. The last day to take the current version of the exam (DVA-C02) is November 30, 2026.」
  - 「The exam includes 50 questions that affect your score.」「The exam includes 15 unscored questions that do not affect your score.」「The minimum passing score is 720.」
- ブログ（2026-09-01）: <https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/>
  - 「Registration for the updated exam (DVA-C03) will open on October 27, 2026, with GA delivery beginning December 1, 2026. The last day to take the current version of the exam (DVA-C02) will be November 30, 2026.」
  - GA 版の試験概要: 「Number of questions: 65 (50 scored, 15 unscored)」「Passing score: 720 out of 1,000」
- ブログ（2026-10-27）: <https://aws.amazon.com/blogs/training-and-certification/register-now-updated-developer-associate-and-solutions-architect-professional-exams/>
  - 「If you have been preparing for the AWS Certified Solutions Architect – Professional (SAP-C02), the last day to take that exam version is November 16, 2026. And the last day to take AWS Certified Developer – Associate (DVA-C02) is November 30, 2026.」

### SOA-C03（AWS Certified CloudOps Engineer - Associate）

- 公式ページ（現行）: <https://aws.amazon.com/certification/certified-cloudops-engineer-associate/>
  - 「Exam duration 130 minutes」「65 questions; either multiple choice or multiple response」「150 USD.」
  - 言語の提供終了: 「The AWS Certified CloudOps Engineer - Associate exam in Simplified Chinese and Korean will be retired after November 19, 2026.」
- 旧 URL: <https://aws.amazon.com/certification/certified-sysops-admin-associate/> は旧 SysOps Administrator のページを返します（内容が古い）。
  - 「Registration is now open for the updated version of this exam, now known as the AWS Certified CloudOps Engineer - Associate. The last day to take the AWS Certified SysOps Administrator - Associate exam is September 29, 2025.」
  - サイトの `js/data/soa-c03.js` はこの旧 URL（日本語版・英語版とも）を公式ページのリンクとして使っています。
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/sysops-administrator-associate-03/sysops-administrator-associate-03.html>
  - 「The exam includes 15 unscored questions that do not affect your score.」「The minimum passing score is 720.」

### MLA-C01 → MLA-C02（AWS Certified Machine Learning Engineer - Associate）

- 公式ページ: <https://aws.amazon.com/certification/certified-machine-learning-engineer-associate/>
  - 「This exam is being updated. Registration for the updated version (ME1-C02) opens September 1, 2026. The last day to take the current exam (MLA-C01) in all languages is January 13, 2027.」
  - 「Registration is now open for the updated exam (ME1-C02) beta. The beta is available in English only. The current exam (MLA-C01) remains available in all languages until general availability of MLA-C02.」
  - 「MLA-C01 is available through January 13, 2027 until the general availability of MLA-C02.」
  - Key dates の欄は「TBD: GA registration opens」「TBD: GA delivery begins」のままです。
  - 試験概要の表（ME1-C02 (Updated – Beta) 列 / MLA-C01 (Current) 列）: 試験時間「170 minutes」/「130 minutes」、形式「85 questions; multiple choice and multiple response」/「65 questions; multiple choice and multiple response」、受験料「$75 USD (beta pricing)」/「$150 USD」、言語「English only (Beta)」/「English, Japanese, Korean, and Simplified Chinese」。
  - 日本語ページ <https://aws.amazon.com/jp/certification/certified-machine-learning-engineer-associate/> も同じ内容で、MLA-C01 の言語欄は「英語 (2026年9月28日まで利用可能)、日本語、韓国語、簡体字中国語」です。
- ブログ（2026-09-01）: <https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/>
  - 「The current version of the exam (MLA-C01) will remain available in Japanese, Korean, and Simplified Chinese during the beta period until GA delivery on January 14, 2027.」
  - Key dates: 「September 28, 2026 – Last day to take MLA-C01 in English (Japanese, Korean, and Simplified Chinese will remain available during the beta period)」「September 29, 2026 – Beta delivery begins」「January 14, 2027 – GA delivery begins (all languages); MLA-C01 retired in all languages」
- ブログ（2026-07-14）: <https://aws.amazon.com/blogs/training-and-certification/updates-to-aws-certified-machine-learning-engineer-associate-mla-c02/>
  - 「For all exam languages, the standard version of the updated exam (MLA-C02) will be available in early 2027.」
- 試験ガイド（MLA-C02）: <https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html>
  - 「The exam includes 50 questions that affect your score.」「The exam includes 15 unscored questions that do not affect your score.」「The minimum passing score is 720.」
  - 試験ガイドに試験時間と受験料の記載はありません。
- 試験ガイド（MLA-C01）: 英語版 `…/aws-certification/latest/machine-learning-engineer-associate-01/…` は 404 を返し、サイトマップ索引にも載っていません（英語での提供終了と整合）。日本語版 <https://docs.aws.amazon.com/ja_jp/aws-certification/latest/machine-learning-engineer-associate-01/machine-learning-engineer-associate-01.html> は取得できます。
- **未確認**: MLA-C02 標準版（一般提供後）の試験時間と受験料。試験ガイドには記載がなく、公式ページの表にはベータ版（170 分 / 75 USD）と MLA-C01（130 分 / 150 USD）しかありません。受験登録の開始日も「TBD」です。

### DEA-C01（AWS Certified Data Engineer - Associate）

- 公式ページ: <https://aws.amazon.com/certification/certified-data-engineer-associate/>
  - 「Exam duration 130 minutes」「65 questions; either multiple choice or multiple response」「150 USD.」告知なし。
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/data-engineer-associate-01/data-engineer-associate-01.html>
  - 「The exam includes 50 questions that affect your score.」「The minimum passing score is 720.」

### SAP-C02 → SAP-C03（AWS Certified Solutions Architect - Professional）

- 公式ページ: <https://aws.amazon.com/certification/certified-solutions-architect-professional/>
  - 「Exam duration 180 minutes」「75 questions, either multiple choice or multiple response」「300 USD.」
  - 旧版に関する告知は無く、試験ガイドへのリンクは `solutions-architect-professional-03`、Exam Prep へのリンクは `…/exam-prep/solutions-architect-professional-SAP-C03` を指しています。
- 試験ガイド（SAP-C03）: <https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html>
  - 「The exam includes 65 questions that affect your score.」「The exam includes 10 unscored questions that do not affect your score.」「The minimum passing score is 750.」
- ブログ（2026-09-01）: <https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/>
  - 「Registration for the updated exam (SAP-C03) will open on October 27, 2026, with GA delivery beginning November 17, 2026. The last day to take the current version of the exam (SAP-C02) will be November 16, 2026.」

### DOP-C02（AWS Certified DevOps Engineer - Professional）

- 公式ページ: <https://aws.amazon.com/certification/certified-devops-engineer-professional/>
  - 「Exam duration 180 minutes」「75 questions, either multiple choice or multiple response」「300 USD.」
  - 言語の提供終了: 「The AWS Certified DevOps Engineer - Professional exam in Korean will be retired after December 31, 2026.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/devops-engineer-professional-02/devops-engineer-professional-02.html>
  - 「The exam includes 65 questions that affect your score.」「The minimum passing score is 750.」

### AIP-C01（AWS Certified Generative AI Developer - Professional）

- 公式ページ: <https://aws.amazon.com/certification/certified-generative-ai-developer-professional/>
  - 「Exam duration 180 minutes」「75 questions, either multiple choice or multiple response」「Exam cost 300 USD.」告知なし（ベータの表記もありません）。
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/ai-professional-01/ai-professional-01.html>
  - 「The exam includes 65 questions that affect your score.」「The minimum passing score is 750.」

### ANS-C01（AWS Certified Advanced Networking - Specialty）

- 公式ページ（英語）: <https://aws.amazon.com/certification/certified-advanced-networking-specialty/>
  - 「This exam is being retired. The last day to take the exam is December 31, 2026. Certifications earned prior to the retirement of the exam will remain active for the standard three-year period. New AWS Certified Advanced Networking - Specialty certifications will not be issued after the retirement of the exam.」
  - 「Exam duration 170 minutes」「65 questions, either multiple choice or multiple response」「300 USD.」
- 認定一覧（英語）: <https://aws.amazon.com/certification/exams/> 「AWS Certified Advanced Networking - Specialty (retires December 31, 2026)」
- 認定一覧（日本語）: <https://aws.amazon.com/jp/certification/exams/> 「AWS Certified Advanced Networking - Specialty (2026 年 12 月 31 日に廃止予定)」
- **食い違い**: 日本語の試験ページ <https://aws.amazon.com/jp/certification/certified-advanced-networking-specialty/> は「この試験は廃止されます。この試験の最終受験日は 2026 年 8 月 25 日です。」と書いています。韓国語（`/ko/`）・簡体字中国語（`/cn/`）・ドイツ語（`/de/`）・スペイン語（`/es/`）のページも 8 月 25 日です。
- 経緯（補助資料: Internet Archive が保存した英語ページ。一次情報そのものではなく、過去の表示内容の確認に使用）
  - 2026-06-08 の保存分までは廃止の告知なし。
  - 2026-07-11 / 2026-07-22 / 2026-08-23 の保存分: 「This exam is being retired. The last day to take the exam is August 25, 2026.」（例: <https://web.archive.org/web/20260823185430/https://aws.amazon.com/certification/certified-advanced-networking-specialty/>）
  - 2026-09-27 / 2026-12-19 の保存分: 「This exam is being retired. The last day to take the exam is December 31, 2026.」（例: <https://web.archive.org/web/20260927162944/https://aws.amazon.com/certification/certified-advanced-networking-specialty/>）
- 判断: 英語ページの最終受験日が 2026-08-25 から 2026-12-31 に変更され、翻訳ページが追随していないと見られます。現時点の英語ページ・認定一覧（英語 / 日本語）が一致して 2026-12-31 を示しているため、**最終受験日は 2026-12-31** として扱います。日程変更を告知するブログ記事は見つかりませんでした（Training and Certification Blog の 2025-12〜2026-10 の月次記事と直近の記事一覧を確認）。日本語で受験する場合の実際の予約可否は、Pearson VUE の予約画面でしか確かめられないため未確認です。
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/advanced-networking-specialty-01/advanced-networking-specialty-01.html>
  - 「The exam includes 50 questions that affect your score.」「The minimum passing score is 750.」ガイドには廃止に関する記載はありません。

### SCS-C03（AWS Certified Security - Specialty）

- 公式ページ: <https://aws.amazon.com/certification/certified-security-specialty/>
  - 「Exam duration 170 minutes」「65 questions, either multiple choice or multiple response」「300 USD.」
  - 言語の提供終了: 「The AWS Certified Security - Specialty exam in Simplified Chinese, Spanish (Latin America), and Portuguese (Brazil) will be retired after December 31, 2026.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/security-specialty-03/security-specialty-03.html>
  - 「The exam includes 50 questions that affect your score.」「The minimum passing score is 750.」

### AIB-C01（AWS Certified AI Business Strategist）

- 公式ページ: <https://aws.amazon.com/certification/certified-ai-business-strategist/>
  - 見出しは「AWS Certified AI Business Strategist (beta exam)」、試験概要の見出しは「Beta exam overview」。
  - 「Category Business」「Exam duration 170 minutes」「85 questions, multiple choice and multiple response」「50 USD (beta exam pricing; standard exam price is 100 USD).」「Languages offered English, Japanese」
  - 「Earn this certification by February 15, 2027 and receive an additional Early Adopter digital badge」
- ブログ（2026-09-01）: <https://aws.amazon.com/blogs/training-and-certification/introducing-aws-certified-ai-business-strategist-built-for-the-people-who-scale-ai/>
  - 「Beta exam registration opens September 1, 2026, with exam delivery beginning September 29. The beta exam is available in English and Japanese, with additional languages available at general availability.」
- 試験ガイド: <https://docs.aws.amazon.com/aws-certification/latest/ai-business-strategist-01/ai-business-strategist-01.html>
  - 「You will have 130 minutes to complete your exam.」「The minimum passing score is 700.」
  - 採点対象 / 採点対象外の問題数は試験ガイドに書かれていません。
- ベータ試験と標準版の違い（一般論）: <https://aws.amazon.com/certification/policies/before-testing/> 「A beta exam contains more total questions and more scored questions than the standard version of the same exam.」
- **未確認**: 標準版の問題数、ベータ期間の終了日と一般提供の開始日（いずれのページにも記載なし）。

## サイトに無い認定

- **現行の認定でサイトに無いものはありません。** 認定一覧のカード用データ（2026-12-24 取得）は Business 1 件（AI Business Strategist (Beta exam)）、Foundational 2 件（Cloud Practitioner / AI Practitioner）、Associate 5 件（CloudOps Engineer / Solutions Architect / Machine Learning Engineer / Developer / Data Engineer）、Professional 3 件（Solutions Architect / Generative AI Developer / DevOps Engineer）、Specialty 2 件（Security / Advanced Networking (retires December 31, 2026)）の計 13 件で、サイトの 13 試験と一致します。試験ガイドの索引ページに載っている 13 ガイド（AIB-C01 / AIF-C01 / CLF-C02 / SOA-C03 / DEA-C01 / DVA-C03 / MLA-C02 / SAA-C03 / DOP-C02 / AIP-C01 / SAP-C03 / ANS-C01 / SCS-C03）とも一致します。
- **AWS Certified Machine Learning - Specialty（MLS-C01）**: サイトには無く、すでに廃止済みです。ページ <https://aws.amazon.com/certification/certified-machine-learning-specialty/> は残っていますが「This certification is being retired. The last day to take this exam is March 31, 2026. Certification holders will still have an active certification for 3 years from the date it was earned.」と書かれており、認定一覧には載っていません。
- **マイクロクレデンシャル**（認定試験とは別の枠組み。サイトの対象外）: 認定一覧ページに「Topics include serverless, agentic AI, application networking, and incident response. More topics coming soon.」とあります。個々の名称や提供条件は今回は調べていません。
- 新設の認定の予告は見つかりませんでした。<https://aws.amazon.com/certification/coming-soon/> は 2025 年の CloudOps（SOA-C03）改定の告知を表示したままで、2026 年の情報は載っていません。

## 後継・廃止の発表が無いことの確認方法

SAA / CLF / DOP / DEA / AIF / SOA / SCS / AIP / AIB について、次の情報源に新バージョン・廃止の記載が無いことを確認しました。

1. 各試験の公式ページ（上記）。告知があったのは MLA（改定）・ANS（廃止）と、一部言語の提供終了のみ。
2. 認定一覧ページの「The latest in AWS Certification」欄: 掲載は「The AWS Certified Machine Learning – Associate exam is being updated」「New way to maintain your AWS Certification on AWS Skill Builder」「AWS Certified AI Business Strategist beta exam is open for registration」「The AWS Certified Solutions Architect – Professional and the AWS Certified Developer – Associate exams are being updated」の 4 件。
3. 試験ガイドの索引ページとサイトマップ索引: 英語で公開されているガイドは `advanced-networking-specialty-01` / `ai-business-strategist-01` / `ai-practitioner-01` / `ai-professional-01` / `cloud-practitioner-02` / `data-engineer-associate-01` / `developer-associate-02` / `developer-associate-03` / `devops-engineer-professional-02` / `machine-learning-engineer-associate-02` / `machine-learning-specialty-01` / `security-specialty-03` / `solutions-architect-associate-03` / `solutions-architect-professional-02` / `solutions-architect-professional-03` / `sysops-administrator-associate-03`（ほかに `examguides` と `arabic-exams`）。上記以外の新しい版（例: `cloud-practitioner-03`、`solutions-architect-associate-04`）は存在しません。
4. AWS Training and Certification Blog <https://aws.amazon.com/blogs/training-and-certification/>: 2026-12-24 時点の最新記事は 2026-10-27 の「Register now: Updated Developer Associate and Solutions Architect Professional exams」。それ以降の記事は RSS フィード・記事一覧のどちらにもありません。

## 日本語以外の言語の提供終了（参考）

日本語での受験には影響しませんが、公式ページに次の告知があります。

| 試験 | 告知（原文） |
|------|--------------|
| CLF-C02 | The AWS Certified Cloud Practitioner exam in Italian and German will be retired after December 31, 2026. |
| AIF-C01 | The AWS Certified AI Practitioner exam in Italian and German will be retired after October 15, 2026. |
| SAA-C03 | The AWS Certified Solutions Architect - Associate exam in Italian will be retired after December 31, 2026. |
| SOA-C03 | The AWS Certified CloudOps Engineer - Associate exam in Simplified Chinese and Korean will be retired after November 19, 2026. |
| DOP-C02 | The AWS Certified DevOps Engineer - Professional exam in Korean will be retired after December 31, 2026. |
| SCS-C03 | The AWS Certified Security - Specialty exam in Simplified Chinese, Spanish (Latin America), and Portuguese (Brazil) will be retired after December 31, 2026. |

## サイトの記載との突き合わせ

| サイト側 | 記載 | 一次情報との関係 |
|----------|------|------------------|
| `README.md` の改定・廃止スケジュール | MLA / SAP / DVA / ANS の日付 | 一致 |
| `js/data/exam-lifecycle.js` | `mla-c01`: 2027-01-13 まで updating、2027-01-14 から superseded | 一致（GA 日はブログに明記。公式ページの Key dates は TBD 表示） |
| 同上 | `sap-c02`: 2026-11-17 から superseded／`dva-c02`: 2026-12-01 から superseded | 一致。**すでに移行日を過ぎている** |
| 同上 | `ans-c01`: 2026-12-31 まで retiring、2027-01-01 から retired（`verifiedAt: '2026-10-16'`） | 英語の一次情報と一致。日本語の試験ページは 8 月 25 日表記のまま（要注記） |
| `js/quiz.js` `EXAM_MOCK_CONFIG` | 13 試験の問題数 / 試験時間 | CLF / AIF / SAA / DVA / SOA / MLA-C01 / DEA / SAP / DOP / AIP / ANS / SCS は一致。`aib-c01`（65 問 / 130 分）は 130 分のみ試験ガイドで確認でき、65 問は未確認（現在のベータ試験は 85 問 / 170 分） |
| `README.md` の対応資格の表 | AIB-C01 に注記なし | 公式にはベータ試験として提供中 |
| `js/data/soa-c03.js` の公式ページ URL | `…/certified-sysops-admin-associate/` | 旧ページ。現行は `…/certified-cloudops-engineer-associate/` |

## 未確認事項

| 項目 | 状況 | 試したこと |
|------|------|------------|
| MLA-C02 標準版の試験時間・受験料 | 未確認 | 試験ガイド（英語 / 日本語）に記載なし。公式ページの表はベータ版と MLA-C01 の 2 列のみ。2026-07-14 と 2026-09-01 のブログもベータ版の値のみ |
| MLA-C02 の一般提供の受験登録開始日 | 未確認 | 公式ページは「TBD: GA registration opens」 |
| AIB-C01 標準版の問題数、一般提供の開始日 | 未確認 | 試験ガイドは試験時間（130 分）と合格点（700）のみ。公式ページ・ブログはベータ版の情報のみ |
| ANS-C01 の日本語での予約可否（2026-08-26 以降） | 未確認 | 日本語ページは 8 月 25 日表記。予約画面（Pearson VUE、要ログイン）は確認していない |
| ANS-C01 の最終受験日を変更した告知記事 | 見つからず | Training and Certification Blog の月次記事（2025-12 / 2026-01 / 03 / 04 / 05 / 09）と記事一覧 3 ページ分を検索 |
| 各試験の日本円での受験料 | 未確認 | 今回は USD の表示のみ確認（Exam pricing ページは未取得） |
| マイクロクレデンシャルの個別名称・一覧 | 未確認 | 認定一覧ページの概要文のみ確認 |

## 更新履歴

- 2026-12-24: 初版作成。13 試験の公式ページ・試験ガイド・Training and Certification Blog を取得して確認。ANS-C01 の最終受験日（英語 2026-12-31 / 翻訳ページ 2026-08-25）の食い違いと経緯、AIB-C01 がベータ試験のままであること、SOA-C03 の公式ページ URL の変更を記録。
