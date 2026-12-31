#!/usr/bin/env node
/**
 * Generate crawlable exam landing pages for GitHub Pages in every site language.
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
import { localizedField, registerContentOverlay } from '../js/localeContent.js';
import { LOCALE_METADATA, isMachineTranslatedLocale } from '../js/localeRegistry.js';
import { TRANSLATED_SEO_COPY } from './lib/seo-copy.mjs';

await loadAllExams(); // js/exams.js starts with the outlines only

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study';
// Bump both when the content changes. GENERATED_ON also fixes which lifecycle notice a page
// carries (for example "last day to take" vs "retired"), so regenerate after such a date passes.
const CONTENT_LASTMOD = '2027-01-01';
const GENERATED_ON = new Date('2027-01-01T00:00:00+09:00');
// Title share pages (share/<id>.html), in rank order. tests/seo-pages.spec.mjs checks this
// list against the files in share/.
export const SHARE_PAGE_IDS = Object.freeze([
  'beginner', 'rookie', 'traveler', 'architect', 'builder', 'solution_architect', 'guide',
  'senior_architect', 'artisan', 'specialist', 'navigator', 'strategist', 'master', 'grandmaster',
  'king', 'emperor', 'wise', 'sage', 'legend', 'beyond',
]);
const SHARE_LASTMOD = '2026-12-30';

const SITE_NAME = 'AWS Study Navigator';

const COPY = {
  ja: {
    directory: '資格別ガイド',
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
    steps: '学習の進め方',
    related: 'ほかの資格',
    note: 'このページは AWS の公式サイトではありません。最新の受験条件・料金・提供状況は AWS 公式ページで確認してください。',
    verified: '試験改定情報の確認日',
    relatedVersion: (code) => `${code} の学習ガイドを見る`,
    ctaNote: 'アプリでは、公式リソース、AI クイズ、API キー不要の問題バンクを利用できます。',
    breadcrumbHome: 'ホーム',
    weight: '配点',
    domain: 'ドメイン',
    skip: '本文へ移動',
    language: '言語',
    domainCount: 'ドメイン',
    taskCount: 'タスク',
    sitemapTitle: '資格別 AWS 認定学習ガイド',
    sitemapLead: '受験する資格を選び、公式試験ガイドに沿った学習範囲と無料問題へ進めます。',
  },
  en: {
    directory: 'Exam guides',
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
    steps: 'How to study',
    related: 'Other certifications',
    note: 'This is an independent, unofficial site. Check the official AWS pages for current exam policies, pricing, and availability.',
    verified: 'Exam update verified',
    relatedVersion: (code) => `See the ${code} study guide`,
    ctaNote: 'The app includes official resources, AI quizzes, and an API-key-free question bank.',
    breadcrumbHome: 'Home',
    weight: 'Weight',
    domain: 'Domain',
    skip: 'Skip to content',
    language: 'Language',
    domainCount: 'Domains',
    taskCount: 'Tasks',
    sitemapTitle: 'AWS Certification Exam Study Guides',
    sitemapLead: 'Choose your certification and follow a task-level study plan based on the official AWS exam guide.',
  },
};

const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]);

for (const [locale, copy] of Object.entries(TRANSLATED_SEO_COPY)) {
  COPY[locale] = {
    ...copy,
    description: (exam) => fill(copy.description, exam),
    lead: (exam) => fill(copy.lead, { subtitle: sentence(localizedField(exam, 'subtitle', locale)), count: exam.domains.length }),
    relatedVersion: (code) => fill(copy.relatedVersion, { code }),
  };
  for (const id of ['common', ...ALL_EXAMS.map((exam) => exam.id)]) {
    registerContentOverlay(locale, JSON.parse(fs.readFileSync(path.join(ROOT, 'js', 'data', 'i18n', locale, `${id}.json`), 'utf8')).strings);
  }
}

/** Languages that have pages, Japanese first. */
export const SEO_LOCALES = Object.freeze(Object.keys(COPY));

/** Directory of a language's pages: '' for Japanese, else the lower-case code (`pt-br/`). */
export function localeDir(locale) {
  return locale === 'ja' ? '' : `${locale.toLowerCase()}/`;
}

/** The subtitles are sentences in some languages and phrases in others; close the phrases. */
function sentence(text) {
  return /[.!?。！？]$/.test(text) ? text : `${text}${/[\u3000-\u9fff]$/.test(text) ? '。' : '.'}`;
}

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
  return `${ORIGIN}/${localeDir(locale)}exams/${examId ? `${examId}/` : ''}`;
}

/** Relative path from a page `depth` directories inside its language's root to the site root. */
function rootPath(locale, depth) {
  return '../'.repeat(depth + (locale === 'ja' ? 0 : 1));
}

/** <link> / sitemap alternates: every language's address of the same page. */
function alternatesOf(url) {
  return [...SEO_LOCALES.map((locale) => [locale, url(locale)]), ['x-default', url('ja')]];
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
  return `${rootPath(locale, 2)}?${params.toString()}#${hash}`;
}

function levelFor(examId, locale) {
  const category = EXAM_CATEGORIES.find((entry) => entry.examIds.includes(examId));
  if (!category) return '';
  return localizedField(category, 'label', locale);
}

function relatedExams(examId) {
  const category = EXAM_CATEGORIES.find((entry) => entry.examIds.includes(examId));
  const sameCategory = category ? category.examIds.filter((id) => id !== examId) : [];
  return [...sameCategory, ...ALL_EXAMS.map((exam) => exam.id)]
    .filter((id, index, all) => id !== examId && all.indexOf(id) === index)
    .slice(0, 4)
    .map((id) => ALL_EXAMS.find((exam) => exam.id === id));
}

// Territory form that Open Graph expects.
const OG_LOCALES = {
  ja: 'ja_JP', en: 'en_US', ko: 'ko_KR', 'zh-CN': 'zh_CN', 'zh-TW': 'zh_TW', fr: 'fr_FR',
  de: 'de_DE', es: 'es_ES', it: 'it_IT', 'pt-BR': 'pt_BR', id: 'id_ID',
};

// Pages written mainly for readers in the EU. The site has no cookie consent screen, so these
// pages do not load Google Analytics (assets/ga.js).
export const LOCALES_WITHOUT_ANALYTICS = new Set(['de', 'es', 'fr', 'it']);

function renderHead({ locale, title, description, canonical, alternates, jsonLd, root, homeHref, languagePath }) {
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
${alternates.map(([lang, href]) => `  <link rel="alternate" hreflang="${lang}" href="${href}">`).join('\n')}
  <link rel="icon" type="image/svg+xml" href="${root}assets/favicon.svg">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="AWS Study Navigator">
  <meta property="og:locale" content="${OG_LOCALES[locale]}">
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
  <link rel="stylesheet" href="${root}assets/seo.css">
${LOCALES_WITHOUT_ANALYTICS.has(locale) ? '' : `  <script src="${root}assets/ga.js" defer></script>\n`}  <script type="application/ld+json">${safeJson(jsonLd)}</script>
</head>
<body>
  <a class="skip-link" href="#main">${copy.skip}</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="${homeHref}">${SITE_NAME}</a>
      <details class="languages">
        <summary><span class="visually-hidden">${copy.language}: </span>${LOCALE_METADATA[locale].label}</summary>
        <ul>
          ${SEO_LOCALES.map((code) => `<li><a href="${root}${localeDir(code)}${languagePath}" lang="${code}" hreflang="${code}"${code === locale ? ' aria-current="page"' : ''}>${LOCALE_METADATA[code].label}</a></li>`).join('\n          ')}
        </ul>
      </details>
    </div>
  </header>`;
}

function renderFooter(locale, homeHref, directoryHref) {
  const copy = COPY[locale];
  return `  <footer class="site-footer">
    <div class="wrap">
      <p>${copy.note}</p>${isMachineTranslatedLocale(locale) ? `\n      <p>${copy.translated}</p>` : ''}
      <p><a href="${homeHref}">${SITE_NAME}</a> · <a href="${directoryHref}">${copy.directory}</a></p>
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
  const alternates = alternatesOf((code) => pageUrl(code, exam.id));
  const refs = getExamOfficialRefs(exam.id, { locale });
  const guide = refs.find((ref) => ref.key === 'guide') || refs[0];
  const examPage = refs.find((ref) => ref.key === 'official-page');
  const lifecycle = getExamLifecycleNotice(exam.id, { locale, now: GENERATED_ON });
  const verifiedAt = EXAM_LIFECYCLE[exam.id]?.verifiedAt;
  // The other version of the same certification, when this site lists it.
  const relatedExam = lifecycle?.relatedExam && ALL_EXAMS.some((entry) => entry.id === lifecycle.relatedExam.id) ? lifecycle.relatedExam : null;
  const taskCount = (exam.domains || []).reduce((sum, domain) => sum + (domain.tasks?.length || 0), 0);
  const root = rootPath(locale, 2);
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
          { '@type': 'ListItem', position: 2, name: copy.directory, item: pageUrl(locale) },
          { '@type': 'ListItem', position: 3, name: exam.code, item: canonical },
        ],
      },
    ],
  };

  const domains = (exam.domains || []).map((domain) => `
        <article class="domain-card">
          <div class="domain-heading">
            <h3>${copy.domain} ${domain.id}: ${escapeHtml(localizedField(domain, 'title', locale))}</h3>
            <span class="weight">${copy.weight} ${domain.weight}%</span>
          </div>
          <div class="meter" role="img" aria-label="${copy.weight} ${domain.weight}%"><span style="width:${Number(domain.weight) || 0}%"></span></div>
          <p>${escapeHtml(localizedField(domain, 'description', locale))}</p>
          <ul class="task-list">
            ${(domain.tasks || []).map((task) => `<li><span class="task-id">${escapeHtml(task.id)}</span>${escapeHtml(localizedField(task, 'title', locale))}</li>`).join('\n            ')}
          </ul>
        </article>`).join('\n');

  const steps = (exam.steps || []).map((step) => `
          <li><span>${escapeHtml(step.id)}</span><div><strong>${escapeHtml(localizedField(step, 'title', locale))}</strong></div></li>`).join('\n');

  const related = relatedExams(exam.id).map((item) => `
          <a class="related-card" href="../${item.id}/">
            <strong>${escapeHtml(item.code)}</strong>
            <span>${escapeHtml(item.title)}</span>
          </a>`).join('\n');

  return `${renderHead({
    locale, title, description, canonical, alternates, jsonLd, root,
    homeHref: `${root}?lang=${locale}`,
    languagePath: `exams/${exam.id}/`,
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
          <div><strong>${escapeHtml(exam.code)}</strong><span>${copy.directory}</span></div>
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
${renderFooter(locale, `${root}?lang=${locale}`, '../')}`;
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
  const root = rootPath(locale, 1);
  const categories = EXAM_CATEGORIES.map((category) => {
    const cards = category.examIds.map((id) => {
      const exam = ALL_EXAMS.find((entry) => entry.id === id);
      return `<a class="exam-card" href="${exam.id}/"><strong>${escapeHtml(exam.code)}</strong><span>${escapeHtml(exam.title)}</span><small>${exam.domains.length} ${copy.domainCount} · ${exam.domains.reduce((sum, domain) => sum + (domain.tasks?.length || 0), 0)} ${copy.taskCount}</small></a>`;
    }).join('\n          ');
    return `<section class="category"><h2>${escapeHtml(localizedField(category, 'label', locale))}</h2><div class="exam-grid">${cards}</div></section>`;
  }).join('\n      ');

  return `${renderHead({
    locale,
    title,
    description,
    canonical,
    alternates: alternatesOf((code) => pageUrl(code)),
    jsonLd,
    root,
    homeHref: `${root}?lang=${locale}`,
    languagePath: 'exams/',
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
${renderFooter(locale, `${root}?lang=${locale}`, './')}`;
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
${alternates.map(([lang, href]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}" />`).join('\n')}` : ''}
  </url>`;
}

/** One sitemap entry per language of a page; Japanese has the highest priority. */
function localizedEntries(url, priority) {
  const alternates = alternatesOf(url);
  return SEO_LOCALES.map((locale) => {
    const rank = { ja: 0, en: 0.1 }[locale] ?? 0.2;
    return sitemapUrl({ loc: url(locale), alternates, priority: (priority - rank).toFixed(1) });
  });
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
      alternates: [['ja', `${ORIGIN}/`], ['en', `${ORIGIN}/`], ['x-default', `${ORIGIN}/`]],
      changefreq: 'weekly',
      priority: '1.0',
    }),
    ...SHARE_PAGE_IDS.map((id) => sitemapUrl({
      loc: `${ORIGIN}/share/${id}.html`,
      changefreq: 'monthly',
      priority: '0.3',
      lastmod: SHARE_LASTMOD,
    })),
    ...localizedEntries((code) => pageUrl(code), 0.9),
    // Trust / privacy pages are hand-written policy pages (#281); keep the
    // monthly changefreq their sitemap entries were published with on main.
    ...optionalLocalizedPages.flatMap((page) => [
      sitemapUrl({
        loc: `${ORIGIN}/${page.ja}`,
        alternates: [['ja', `${ORIGIN}/${page.ja}`], ['en', `${ORIGIN}/${page.en}`], ['x-default', `${ORIGIN}/${page.ja}`]],
        changefreq: 'monthly',
        priority: page.priority,
      }),
      sitemapUrl({
        loc: `${ORIGIN}/${page.en}`,
        alternates: [['ja', `${ORIGIN}/${page.ja}`], ['en', `${ORIGIN}/${page.en}`], ['x-default', `${ORIGIN}/${page.ja}`]],
        changefreq: 'monthly',
        priority: page.priority,
      }),
    ]),
    ...ALL_EXAMS.flatMap((exam) => localizedEntries((code) => pageUrl(code, exam.id), 0.8)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
}

export function buildSeoFiles() {
  const files = new Map();
  for (const locale of SEO_LOCALES) {
    for (const exam of ALL_EXAMS) files.set(path.join(localeDir(locale), 'exams', exam.id, 'index.html'), renderExamPage(exam, locale));
    files.set(path.join(localeDir(locale), 'exams', 'index.html'), renderIndex(locale));
  }
  files.set('sitemap.xml', buildSitemap());
  return files;
}

/** Exam page directories that exist on disk but belong to no listed exam (a replaced version). */
export function listStaleExamDirs() {
  const known = new Set(ALL_EXAMS.map((exam) => exam.id));
  const stale = [];
  for (const base of SEO_LOCALES.map((locale) => path.join(localeDir(locale), 'exams'))) {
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