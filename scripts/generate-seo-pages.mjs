#!/usr/bin/env node
/**
 * Generate crawlable, bilingual exam landing pages for GitHub Pages.
 *
 * The app itself remains a build-free static site. These pages provide a
 * distinct indexable URL for each exam and language, then hand off to the app
 * with a locale-aware, measurable CTA.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_EXAMS, EXAM_CATEGORIES, EXAM_ID_TO_HASH, getExamOfficialRefs, loadAllExams } from '../js/exams.js';
import { EXAM_LIFECYCLE } from '../js/data/exam-lifecycle.js';
import { getExamLifecycleNotice } from '../js/examLifecycle.js';

await loadAllExams(); // js/exams.js starts with the outlines only

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study';
// Bump both when the content changes. GENERATED_ON also fixes which lifecycle notice a page
// carries (for example "last day to take" vs "retired"), so regenerate after such a date passes.
const CONTENT_LASTMOD = '2026-12-25';
const GENERATED_ON = new Date('2026-12-25T00:00:00+09:00');
// Title share pages (share/<id>.html), in rank order. tests/seo-pages.spec.mjs checks this
// list against the files in share/.
export const SHARE_PAGE_IDS = Object.freeze([
  'beginner', 'rookie', 'traveler', 'architect', 'builder', 'solution_architect', 'guide',
  'senior_architect', 'artisan', 'specialist', 'navigator', 'strategist', 'master', 'grandmaster',
  'king', 'emperor', 'wise', 'sage', 'legend', 'beyond',
]);
const SHARE_LASTMOD = '2026-12-30';

const COPY = {
  ja: {
    htmlLang: 'ja',
    home: 'AWS Study Navigator',
    directory: '資格別ガイド',
    directoryPath: 'exams/',
    alternatePath: 'en/exams/',
    alternateLabel: 'English',
    titleSuffix: '学習ロードマップ・無料問題',
    description: (exam) => `${exam.code}（${exam.title}）の出題範囲、ドメイン配点、タスク別学習手順、公式試験ガイドへのリンク。無料・登録不要で学習できます。`,
    lead: (exam) => `${exam.subtitle}。公式試験ガイドの構成に沿って、${exam.domains.length}ドメインを順番に学習できます。`,
    free: '無料',
    noAccount: '登録不要',
    start: 'この資格の学習を始める',
    official: 'AWS 公式試験ガイド',
    examPage: 'AWS 公式試験ページ',
    overview: '試験の出題範囲',
    domains: 'ドメイン別の学習範囲',
    tasks: 'タスク別チェックリスト',
    steps: '学習の進め方',
    related: 'ほかの資格',
    note: 'このページは AWS の公式サイトではありません。最新の受験条件・料金・提供状況は AWS 公式ページで確認してください。',
    verified: '試験改定情報の確認日',
    relatedVersion: (code) => `${code} の学習ガイドを見る`,
    ctaNote: 'アプリでは、公式リソース、AI クイズ、API キー不要の問題バンクを利用できます。',
    breadcrumbHome: 'ホーム',
    breadcrumbDirectory: '資格別ガイド',
    weight: '配点',
    domainCount: 'ドメイン',
    taskCount: 'タスク',
    sitemapTitle: '資格別 AWS 認定学習ガイド',
    sitemapLead: '受験する資格を選び、公式試験ガイドに沿った学習範囲と無料問題へ進めます。',
  },
  en: {
    htmlLang: 'en',
    home: 'AWS Study Navigator',
    directory: 'Exam guides',
    directoryPath: 'en/exams/',
    alternatePath: 'exams/',
    alternateLabel: '日本語',
    titleSuffix: 'Study roadmap & free practice',
    description: (exam) => `Study ${exam.code} (${exam.title}): domain weights, task-level roadmap, official AWS exam guide links, and free practice.`,
    lead: (exam) => `${exam.subtitleEn} Follow a structured path through ${exam.domains.length} domains based on the official exam guide.`,
    free: 'Free',
    noAccount: 'No account',
    start: 'Start studying this exam',
    official: 'Official AWS exam guide',
    examPage: 'Official AWS exam page',
    overview: 'Exam scope',
    domains: 'Domain study plan',
    tasks: 'Task checklist',
    steps: 'How to study',
    related: 'Other certifications',
    note: 'This is an independent, unofficial site. Check the official AWS pages for current exam policies, pricing, and availability.',
    verified: 'Exam update verified',
    relatedVersion: (code) => `See the ${code} study guide`,
    ctaNote: 'The app includes official resources, AI quizzes, and an API-key-free question bank.',
    breadcrumbHome: 'Home',
    breadcrumbDirectory: 'Exam guides',
    weight: 'Weight',
    domainCount: 'Domains',
    taskCount: 'Tasks',
    sitemapTitle: 'AWS Certification Exam Study Guides',
    sitemapLead: 'Choose your certification and follow a task-level study plan based on the official AWS exam guide.',
  },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function pageUrl(locale, examId = '') {
  const prefix = locale === 'en' ? '/en/exams/' : '/exams/';
  return `${ORIGIN}${prefix}${examId ? `${examId}/` : ''}`;
}

function appUrl(locale, examId) {
  const hash = EXAM_ID_TO_HASH[examId] || examId;
  const params = new URLSearchParams({
    lang: locale,
    utm_source: 'site',
    utm_medium: 'internal',
    utm_campaign: 'exam_seo',
    utm_content: `${examId}-${locale}`,
  });
  return `${ORIGIN}/?${params.toString()}#${hash}`;
}

function relativeAppUrl(locale, examId) {
  const hash = EXAM_ID_TO_HASH[examId] || examId;
  const params = new URLSearchParams({
    lang: locale,
    utm_source: 'site',
    utm_medium: 'internal',
    utm_campaign: 'exam_seo',
    utm_content: `${examId}-${locale}`,
  });
  return `${locale === 'en' ? '../../../' : '../../'}?${params.toString()}#${hash}`;
}

function levelFor(examId, locale) {
  const category = EXAM_CATEGORIES.find((entry) => entry.examIds.includes(examId));
  if (!category) return '';
  return locale === 'en' ? category.labelEn : category.labelJa;
}

function domainTitle(domain, locale) {
  return locale === 'en' ? domain.title : domain.jpTitle || domain.title;
}

function taskTitle(task, locale) {
  return locale === 'en' ? task.title : task.jpTitle || task.title;
}

function relatedExams(examId) {
  const category = EXAM_CATEGORIES.find((entry) => entry.examIds.includes(examId));
  const sameCategory = category ? category.examIds.filter((id) => id !== examId) : [];
  return [...sameCategory, ...ALL_EXAMS.map((exam) => exam.id)]
    .filter((id, index, all) => id !== examId && all.indexOf(id) === index)
    .slice(0, 4)
    .map((id) => ALL_EXAMS.find((exam) => exam.id === id));
}

function renderHead({ locale, title, description, canonical, alternates, jsonLd, cssPath, homeHref, languageHref }) {
  const copy = COPY[locale];
  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index, follow">
  <meta name="author" content="Kenta Matsuda">
  <link rel="canonical" href="${canonical}">
  <link rel="alternate" hreflang="ja" href="${alternates.ja}">
  <link rel="alternate" hreflang="en" href="${alternates.en}">
  <link rel="alternate" hreflang="x-default" href="${alternates.ja}">
  <link rel="icon" type="image/svg+xml" href="${cssPath}favicon.svg">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="AWS Study Navigator">
  <meta property="og:locale" content="${locale === 'ja' ? 'ja_JP' : 'en_US'}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${ORIGIN}/assets/og/default.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${ORIGIN}/assets/og/default.png">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <link rel="stylesheet" href="${cssPath}seo.css">
  <script type="application/ld+json">${safeJson(jsonLd)}</script>
</head>
<body>
  <a class="skip-link" href="#main">${{ ja: '本文へ移動', en: 'Skip to content' }[locale]}</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="${homeHref}">${copy.home}</a>
      <nav aria-label="${{ ja: '言語', en: 'Language' }[locale]}">
        <a class="language" href="${languageHref}">${copy.alternateLabel}</a>
      </nav>
    </div>
  </header>`;
}

function renderFooter(locale, homeHref, directoryHref) {
  const copy = COPY[locale];
  return `  <footer class="site-footer">
    <div class="wrap">
      <p>${copy.note}</p>
      <p><a href="${homeHref}">${copy.home}</a> · <a href="${directoryHref}">${copy.directory}</a></p>
    </div>
  </footer>
</body>
</html>
`;
}

function renderExamPage(exam, locale) {
  const copy = COPY[locale];
  const title = `${exam.code} ${copy.titleSuffix} | AWS Study Navigator`;
  const description = copy.description(exam);
  const canonical = pageUrl(locale, exam.id);
  const alternates = { ja: pageUrl('ja', exam.id), en: pageUrl('en', exam.id) };
  const refs = getExamOfficialRefs(exam.id, { locale });
  const guide = refs.find((ref) => ref.key === 'guide') || refs[0];
  const examPage = refs.find((ref) => ref.key === 'official-page');
  const lifecycle = getExamLifecycleNotice(exam.id, { locale, now: GENERATED_ON });
  const verifiedAt = EXAM_LIFECYCLE[exam.id]?.verifiedAt;
  // The other version of the same certification, when this site lists it.
  const relatedExam = lifecycle?.relatedExam && ALL_EXAMS.some((entry) => entry.id === lifecycle.relatedExam.id) ? lifecycle.relatedExam : null;
  const taskCount = (exam.domains || []).reduce((sum, domain) => sum + (domain.tasks?.length || 0), 0);
  const cssPath = locale === 'en' ? '../../../assets/' : '../../assets/';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LearningResource',
        '@id': `${canonical}#learning-resource`,
        name: `${exam.code} ${copy.titleSuffix}`,
        description,
        url: canonical,
        inLanguage: locale,
        learningResourceType: ['Study guide', 'Practice exam'],
        educationalLevel: levelFor(exam.id, locale),
        isAccessibleForFree: true,
        about: { '@type': 'Thing', name: exam.title, identifier: exam.code },
        provider: { '@type': 'Organization', name: 'AWS Study Navigator', url: `${ORIGIN}/` },
        ...(guide ? { isBasedOn: guide.url } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: copy.breadcrumbHome, item: `${ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: copy.breadcrumbDirectory, item: pageUrl(locale) },
          { '@type': 'ListItem', position: 3, name: exam.code, item: canonical },
        ],
      },
    ],
  };

  const domains = (exam.domains || []).map((domain) => `
        <article class="domain-card">
          <div class="domain-heading">
            <h3>${{ ja: 'ドメイン', en: 'Domain' }[locale]} ${domain.id}: ${escapeHtml(domainTitle(domain, locale))}</h3>
            <span class="weight">${copy.weight} ${domain.weight}%</span>
          </div>
          <div class="meter" role="img" aria-label="${copy.weight} ${domain.weight}%"><span style="width:${Number(domain.weight) || 0}%"></span></div>
          <p>${escapeHtml(locale === 'en' ? domain.descriptionEn || domain.description : domain.description)}</p>
          <ul class="task-list">
            ${(domain.tasks || []).map((task) => `<li><span class="task-id">${escapeHtml(task.id)}</span>${escapeHtml(taskTitle(task, locale))}</li>`).join('\n            ')}
          </ul>
        </article>`).join('\n');

  const steps = (exam.steps || []).map((step) => `
          <li><span>${escapeHtml(step.id)}</span><div><strong>${escapeHtml(locale === 'en' ? step.title : step.jpTitle || step.title)}</strong></div></li>`).join('\n');

  const related = relatedExams(exam.id).map((item) => `
          <a class="related-card" href="../${item.id}/">
            <strong>${escapeHtml(item.code)}</strong>
            <span>${escapeHtml(item.title)}</span>
          </a>`).join('\n');

  return `${renderHead({
    locale, title, description, canonical, alternates, jsonLd, cssPath,
    homeHref: locale === 'en' ? '../../../?lang=en' : '../../?lang=ja',
    languageHref: locale === 'en' ? `../../../exams/${exam.id}/` : `../../en/exams/${exam.id}/`,
  })}
  <main id="main">
    <section class="hero">
      <div class="wrap">
        <p class="eyebrow">${escapeHtml(levelFor(exam.id, locale))} · ${escapeHtml(exam.code)}</p>
        <h1>${escapeHtml(exam.code)}<span>${escapeHtml(exam.title)}</span></h1>
        <p class="lead">${escapeHtml(copy.lead(exam))}</p>
        <div class="badges"><span>${copy.free}</span><span>${copy.noAccount}</span><span>${copy.taskCount} ${taskCount}</span></div>
        <div class="actions">
          <a class="primary" data-app-cta href="${escapeHtml(relativeAppUrl(locale, exam.id))}">${copy.start}</a>
          ${guide ? `<a class="secondary" href="${escapeHtml(guide.url)}" rel="noopener noreferrer">${copy.official}</a>` : ''}
        </div>
        <p class="cta-note">${copy.ctaNote}</p>
      </div>
    </section>
    <div class="wrap content">
      ${lifecycle ? `<aside class="notice ${escapeHtml(lifecycle.status)}"><strong>${escapeHtml(lifecycle.successorCode || exam.code)}</strong><p>${escapeHtml(lifecycle.message)}</p>${lifecycle.sources.length ? `<ul>${lifecycle.sources.map((source) => `<li><a href="${escapeHtml(source.url)}" rel="noopener noreferrer">${escapeHtml(source.title)}</a></li>`).join('')}</ul>` : ''}${relatedExam ? `<p><a href="../${escapeHtml(relatedExam.id)}/">${escapeHtml(copy.relatedVersion(relatedExam.code))}</a></p>` : ''}${verifiedAt ? `<small>${copy.verified}: <time datetime="${verifiedAt}">${verifiedAt}</time></small>` : ''}</aside>` : ''}
      <section aria-labelledby="overview">
        <h2 id="overview">${copy.overview}</h2>
        <div class="stats">
          <div><strong>${exam.domains.length}</strong><span>${copy.domainCount}</span></div>
          <div><strong>${taskCount}</strong><span>${copy.taskCount}</span></div>
          <div><strong>${escapeHtml(exam.code)}</strong><span>${copy.breadcrumbDirectory}</span></div>
        </div>
      </section>
      <section aria-labelledby="domains">
        <h2 id="domains">${copy.domains}</h2>
        ${domains}
      </section>
      <section aria-labelledby="steps">
        <h2 id="steps">${copy.steps}</h2>
        <ol class="steps">${steps}
        </ol>
      </section>
      <section aria-labelledby="related">
        <h2 id="related">${copy.related}</h2>
        <div class="related-grid">${related}
        </div>
      </section>
      ${examPage ? `<p class="official-link"><a href="${escapeHtml(examPage.url)}" rel="noopener noreferrer">${copy.examPage}</a></p>` : ''}
    </div>
  </main>
${renderFooter(locale, locale === 'en' ? '../../../?lang=en' : '../../?lang=ja', '../')}`;
}

function renderIndex(locale) {
  const copy = COPY[locale];
  const canonical = pageUrl(locale);
  const title = `${copy.sitemapTitle} | AWS Study Navigator`;
  const description = copy.sitemapLead;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonical,
        inLanguage: locale,
        isAccessibleForFree: true,
      },
      {
        '@type': 'ItemList',
        itemListElement: ALL_EXAMS.map((exam, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: `${exam.code} ${exam.title}`,
          url: pageUrl(locale, exam.id),
        })),
      },
    ],
  };
  const cssPath = locale === 'en' ? '../../assets/' : '../assets/';
  const categories = EXAM_CATEGORIES.map((category) => {
    const cards = category.examIds.map((id) => {
      const exam = ALL_EXAMS.find((entry) => entry.id === id);
      return `<a class="exam-card" href="${exam.id}/"><strong>${escapeHtml(exam.code)}</strong><span>${escapeHtml(exam.title)}</span><small>${exam.domains.length} ${copy.domainCount} · ${exam.domains.reduce((sum, domain) => sum + (domain.tasks?.length || 0), 0)} ${copy.taskCount}</small></a>`;
    }).join('\n          ');
    return `<section class="category"><h2>${escapeHtml(locale === 'en' ? category.labelEn : category.labelJa)}</h2><div class="exam-grid">${cards}</div></section>`;
  }).join('\n      ');

  return `${renderHead({
    locale,
    title,
    description,
    canonical,
    alternates: { ja: pageUrl('ja'), en: pageUrl('en') },
    jsonLd,
    cssPath,
    homeHref: locale === 'en' ? '../../?lang=en' : '../?lang=ja',
    languageHref: locale === 'en' ? '../../exams/' : '../en/exams/',
  })}
  <main id="main">
    <section class="hero compact">
      <div class="wrap">
        <p class="eyebrow">AWS Certification</p>
        <h1>${escapeHtml(copy.sitemapTitle)}</h1>
        <p class="lead">${escapeHtml(copy.sitemapLead)}</p>
      </div>
    </section>
    <div class="wrap content">${categories}</div>
  </main>
${renderFooter(locale, locale === 'en' ? '../../?lang=en' : '../?lang=ja', './')}`;
}

// Element order follows the sitemap 0.9 schema (loc, lastmod, changefreq,
// priority, then elements from other namespaces such as xhtml:link), which is
// also how the hand-written entries on main were laid out.
function sitemapUrl({ loc, alternates = null, changefreq = 'weekly', priority = '0.7', lastmod = CONTENT_LASTMOD }) {
  return `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>${alternates ? `
    <xhtml:link rel="alternate" hreflang="ja" href="${alternates.ja}" />
    <xhtml:link rel="alternate" hreflang="en" href="${alternates.en}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${alternates.ja}" />` : ''}
  </url>`;
}

function buildSitemap() {
  const optionalLocalizedPages = [
    { ja: 'trust/', en: 'en/trust/', priority: '0.5' },
    { ja: 'privacy/', en: 'en/privacy/', priority: '0.4' },
  ].filter((page) =>
    fs.existsSync(path.join(ROOT, page.ja, 'index.html')) &&
    fs.existsSync(path.join(ROOT, page.en, 'index.html'))
  );
  const entries = [
    sitemapUrl({
      loc: `${ORIGIN}/`,
      alternates: { ja: `${ORIGIN}/`, en: `${ORIGIN}/` },
      changefreq: 'weekly',
      priority: '1.0',
    }),
    ...SHARE_PAGE_IDS.map((id) => sitemapUrl({
      loc: `${ORIGIN}/share/${id}.html`,
      changefreq: 'monthly',
      priority: '0.3',
      lastmod: SHARE_LASTMOD,
    })),
    sitemapUrl({ loc: pageUrl('ja'), alternates: { ja: pageUrl('ja'), en: pageUrl('en') }, priority: '0.9' }),
    sitemapUrl({ loc: pageUrl('en'), alternates: { ja: pageUrl('ja'), en: pageUrl('en') }, priority: '0.8' }),
    // Trust / privacy pages are hand-written policy pages (#281); keep the
    // monthly changefreq their sitemap entries were published with on main.
    ...optionalLocalizedPages.flatMap((page) => [
      sitemapUrl({
        loc: `${ORIGIN}/${page.ja}`,
        alternates: { ja: `${ORIGIN}/${page.ja}`, en: `${ORIGIN}/${page.en}` },
        changefreq: 'monthly',
        priority: page.priority,
      }),
      sitemapUrl({
        loc: `${ORIGIN}/${page.en}`,
        alternates: { ja: `${ORIGIN}/${page.ja}`, en: `${ORIGIN}/${page.en}` },
        changefreq: 'monthly',
        priority: page.priority,
      }),
    ]),
    ...ALL_EXAMS.flatMap((exam) => [
      sitemapUrl({
        loc: pageUrl('ja', exam.id),
        alternates: { ja: pageUrl('ja', exam.id), en: pageUrl('en', exam.id) },
        priority: '0.8',
      }),
      sitemapUrl({
        loc: pageUrl('en', exam.id),
        alternates: { ja: pageUrl('ja', exam.id), en: pageUrl('en', exam.id) },
        priority: '0.7',
      }),
    ]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
}

export function buildSeoFiles() {
  const files = new Map();
  for (const exam of ALL_EXAMS) {
    files.set(path.join('exams', exam.id, 'index.html'), renderExamPage(exam, 'ja'));
    files.set(path.join('en', 'exams', exam.id, 'index.html'), renderExamPage(exam, 'en'));
  }
  files.set(path.join('exams', 'index.html'), renderIndex('ja'));
  files.set(path.join('en', 'exams', 'index.html'), renderIndex('en'));
  files.set('sitemap.xml', buildSitemap());
  return files;
}

/** Exam page directories that exist on disk but belong to no listed exam (a replaced version). */
export function listStaleExamDirs() {
  const known = new Set(ALL_EXAMS.map((exam) => exam.id));
  const stale = [];
  for (const base of ['exams', path.join('en', 'exams')]) {
    const dir = path.join(ROOT, base);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && !known.has(entry.name)) stale.push(path.join(base, entry.name));
    }
  }
  return stale;
}

function main() {
  const check = process.argv.includes('--check');
  const files = buildSeoFiles();
  const changed = [];
  const stale = listStaleExamDirs();
  if (stale.length) {
    if (check) {
      console.error(`Pages of exam versions that are no longer listed:\n${stale.join('\n')}`);
      process.exitCode = 1;
      return;
    }
    for (const dir of stale) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
    console.log(`Removed ${stale.length} stale exam page director${stale.length === 1 ? 'y' : 'ies'}: ${stale.join(', ')}`);
  }
  for (const [relativePath, content] of files) {
    const file = path.join(ROOT, relativePath);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current !== content) changed.push(relativePath);
    if (!check && current !== content) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, 'utf8');
    }
  }
  if (check && changed.length) {
    console.error(`SEO files need regeneration:\n${changed.join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log(check ? `SEO files are up to date (${files.size} files).` : `Generated ${files.size} SEO files.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}