/**
 * exam-lifecycle.js — 試験バージョンの改定・廃止スケジュール（AWS 公式発表ベース）。
 *
 * AWS 認定は数年おきに新バージョンへ改定され（例: SAP-C02 → SAP-C03）、後継なしで
 * 廃止される試験もある（例: ANS-C01）。各試験の学習データ（js/data/<exam>.js）は
 * 試験ガイドのバージョンごとに 1 ファイルで持ち、改定・廃止の予定はこのファイルに
 * まとめる。js/examLifecycle.js がこれを読み、選択中の試験のお知らせバナー、
 * サイドバーのバッジ、AI チャットの前提情報として表示する。
 *
 * - 日付は AWS が公表した暦日（YYYY-MM-DD）。閲覧者の端末のローカル日付で判定する。
 * - phases は日付で切り替わる表示内容。`from` / `until` は両端を含み、隙間なく並べる。
 *   日付が過ぎると次のフェーズの文言へ自動で切り替わるため、移行日にコード変更は要らない。
 * - status は 'updating'（改定予定）/ 'superseded'（新バージョンへ移行済み）/
 *   'retiring'（廃止予定）/ 'retired'（廃止済み）/ 'upcoming'（一般提供前の新バージョン）。
 *   バッジとバナー見出しの i18n キー（examLifecycle.badge.* / examLifecycle.title.*）に対応する。
 *   'upcoming' だけは最後のフェーズに `until` を持ち、一般提供の開始日にお知らせが消える。
 * - successorExamId / predecessorExamId は、新旧どちらの学習ページもサイトにあるときに書く。
 *   バナーに相手のページへのリンクが出る（MLA-C01 ⇄ MLA-C02）。
 * - sources は AWS 公式の一次情報。`url`（日本語）/ `urlEn`（英語）を対で保守する。
 *   scripts/check-resource-links.mjs の走査対象にも入る。
 *
 * 旧バージョンの受験期間が終わったら、旧バージョンをサイトから外して学習記録を後継へ
 * 引き継ぎ（js/data/exam-successions.js）、ここから該当エントリを削除する。
 * 手順は docs/issues/exam-version-lifecycle.md。
 * SAP-C02 → SAP-C03（2026-11-17）と DVA-C02 → DVA-C03（2026-12-01）は切り替え済み。
 */

const SEPTEMBER_2026_UPDATES = {
  title: 'AWS 認定資格 (MLA、SAP、DVA) に関するアップデート: 2026 年 9 月（AWS ブログ）',
  titleEn: 'Certification updates from AWS Training and Certification: September 2026 (AWS Blog)',
  url: 'https://aws.amazon.com/jp/blogs/news/september-2026-new-offerings/',
  urlEn: 'https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/',
};

const MLA_C02_ANNOUNCEMENT = {
  title: 'MLA-C02 への更新のお知らせ（AWS ブログ）',
  titleEn: 'Updates to AWS Certified Machine Learning Engineer - Associate (MLA-C02) (AWS Blog)',
  url: 'https://aws.amazon.com/jp/blogs/news/updates-to-aws-certified-machine-learning-engineer-associate-mla-c02/',
  urlEn: 'https://aws.amazon.com/blogs/training-and-certification/updates-to-aws-certified-machine-learning-engineer-associate-mla-c02/',
};

const MLA_C02_GUIDE = {
  title: 'AWS Certified Machine Learning Engineer - Associate (MLA-C02) 試験ガイド',
  titleEn: 'AWS Certified Machine Learning Engineer - Associate (MLA-C02) Exam Guide',
  url: 'https://docs.aws.amazon.com/ja_jp/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html',
  urlEn: 'https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html',
};

const MLA_C02_COMPARISON = {
  title: 'MLA-C01 と MLA-C02 の比較（英語）',
  titleEn: 'Comparison of MLA-C01 and MLA-C02',
  url: 'https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/mla-02-comparison.html',
  urlEn: 'https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/mla-02-comparison.html',
};

const MLA_OFFICIAL_PAGE = {
  title: 'AWS Certified Machine Learning Engineer - Associate 公式ページ',
  titleEn: 'AWS Certified Machine Learning Engineer - Associate Official Page',
  url: 'https://aws.amazon.com/jp/certification/certified-machine-learning-engineer-associate/',
  urlEn: 'https://aws.amazon.com/certification/certified-machine-learning-engineer-associate/',
};

export const EXAM_LIFECYCLE = {
  'mla-c01': {
    successorCode: 'MLA-C02',
    successorExamId: 'mla-c02',
    verifiedAt: '2026-12-24',
    phases: [
      {
        until: '2027-01-13',
        status: 'updating',
        message:
          '日本語・韓国語・簡体字中国語の MLA-C01 は 2027年1月13日まで受験できます（英語の MLA-C01 は 2026年9月28日に終了しました）。AWS の発表では、後継の MLA-C02 が 2027年1月14日から全言語で一般提供されます。2027年1月14日以降に受験する場合は、MLA-C02 の学習ページを使ってください。',
        messageEn:
          'MLA-C01 can be taken in Japanese, Korean, and Simplified Chinese through January 13, 2027 (the English version closed on September 28, 2026). According to AWS, its successor, MLA-C02, becomes generally available in all languages on January 14, 2027. If you will sit the exam on or after that date, use the MLA-C02 study page.',
      },
      {
        from: '2027-01-14',
        status: 'superseded',
        message:
          'AWS の発表では、MLA-C01 の受験は 2027年1月13日で終了し、2027年1月14日から MLA-C02 が全言語で提供されます。このページの学習内容は MLA-C01 の試験ガイドに準拠しています。これから受験する場合は、MLA-C02 の学習ページを使ってください。',
        messageEn:
          'According to AWS, MLA-C01 closes on January 13, 2027, and MLA-C02 is available in all languages from January 14, 2027. The study content on this page follows the MLA-C01 exam guide. If you are preparing now, use the MLA-C02 study page.',
      },
    ],
    sources: [
      SEPTEMBER_2026_UPDATES,
      MLA_C02_ANNOUNCEMENT,
      MLA_C02_GUIDE,
      MLA_C02_COMPARISON,
      MLA_OFFICIAL_PAGE,
    ],
  },

  'mla-c02': {
    successorCode: null,
    predecessorCode: 'MLA-C01',
    predecessorExamId: 'mla-c01',
    verifiedAt: '2026-12-24',
    phases: [
      {
        until: '2027-01-13',
        status: 'upcoming',
        message:
          'AWS の発表では、MLA-C02 は 2027年1月14日から全言語で一般提供されます。それまでに受験できるのは英語のベータ試験（試験コード ME1-C02）だけです。日本語で 2027年1月13日までに受験する場合は、現行の MLA-C01 の学習ページを使ってください。このページの学習内容は MLA-C02 の試験ガイドに準拠しています。',
        messageEn:
          'According to AWS, MLA-C02 becomes generally available in all languages on January 14, 2027. Until then only the English beta exam (exam code ME1-C02) can be taken. If you will sit the exam in Japanese by January 13, 2027, use the MLA-C01 study page. The study content on this page follows the MLA-C02 exam guide.',
      },
    ],
    sources: [
      SEPTEMBER_2026_UPDATES,
      MLA_C02_ANNOUNCEMENT,
      MLA_C02_GUIDE,
      MLA_C02_COMPARISON,
      MLA_OFFICIAL_PAGE,
    ],
  },

  'ans-c01': {
    successorCode: null,
    verifiedAt: '2026-12-24',
    phases: [
      {
        until: '2026-12-31',
        status: 'retiring',
        message:
          'ANS-C01 は廃止が予定されており、受験できるのは 2026年12月31日までです（後継の試験はありません）。廃止前に取得した認定は、通常どおり 3 年間有効です。日本語の公式ページには最終受験日が「2026年8月25日」と表示されていますが、英語の公式ページと認定一覧は 2026年12月31日と案内しています（2026年12月24日に確認）。',
        messageEn:
          'The last day to take ANS-C01 is December 31, 2026, and there is no successor exam. Certifications earned before the retirement remain active for the standard three-year period.',
      },
      {
        from: '2027-01-01',
        status: 'retired',
        message:
          'ANS-C01 は 2026年12月31日をもって廃止され、新たに受験・取得することはできません。取得済みの認定は有効期限まで有効です。このページはネットワーク分野の学習資料として引き続き利用できます。',
        messageEn:
          'ANS-C01 was retired after December 31, 2026, and can no longer be taken or earned. Certifications already earned stay active until they expire. This page remains available as a networking study resource.',
      },
    ],
    sources: [
      {
        title: 'AWS Certified Advanced Networking - Specialty 公式ページ',
        titleEn: 'AWS Certified Advanced Networking - Specialty Official Page',
        url: 'https://aws.amazon.com/jp/certification/certified-advanced-networking-specialty/',
        urlEn: 'https://aws.amazon.com/certification/certified-advanced-networking-specialty/',
      },
    ],
  },
};
