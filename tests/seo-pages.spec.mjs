import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ALL_EXAMS, EXAM_ID_TO_HASH, getExamOfficialRefs, loadAllExams } from '../js/exams.js';
import { SHARE_PAGE_IDS, listStaleExamDirs } from '../scripts/generate-seo-pages.mjs';

await loadAllExams(); // js/exams.js starts with the outlines only

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://kenta-matsuda.github.io/Kenta-Matsuda.github.io-aws-study';

function pageFile(locale, examId) {
  return locale === 'en'
    ? path.join(ROOT, 'en', 'exams', examId, 'index.html')
    : path.join(ROOT, 'exams', examId, 'index.html');
}

function readPage(locale, examId) {
  return fs.readFileSync(pageFile(locale, examId), 'utf8');
}

function readJsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  expect(match, 'JSON-LD script exists').toBeTruthy();
  return JSON.parse(match[1]);
}

function localHrefExists(fromFile, href) {
  if (/^(?:https?:|mailto:|tel:|javascript:|#)/.test(href)) return true;
  const pathname = href.split('#')[0].split('?')[0];
  if (!pathname) return true;
  const target = path.resolve(path.dirname(fromFile), decodeURIComponent(pathname));
  const candidate = path.extname(target) ? target : path.join(target, 'index.html');
  return fs.existsSync(candidate);
}

test.describe('static exam landing pages', () => {
  test('generator is deterministic and all generated files are current', () => {
    const output = execFileSync(
      process.execPath,
      [path.join(ROOT, 'scripts', 'generate-seo-pages.mjs'), '--check'],
      { cwd: ROOT, encoding: 'utf8' },
    );
    expect(output).toContain('up to date');
  });

  for (const exam of ALL_EXAMS) {
    for (const locale of ['ja', 'en']) {
      test(`${locale}/${exam.id} has indexable, localized content`, () => {
        const file = pageFile(locale, exam.id);
        expect(fs.existsSync(file), `${file} exists`).toBe(true);
        const html = readPage(locale, exam.id);
        const canonical = `${ORIGIN}/${locale === 'en' ? 'en/' : ''}exams/${exam.id}/`;

        expect(html).toContain(`<html lang="${locale}">`);
        expect(html).toContain(`<title>${exam.code}`);
        expect(html).toContain(`rel="canonical" href="${canonical}"`);
        expect(html).toContain(`hreflang="ja" href="${ORIGIN}/exams/${exam.id}/"`);
        expect(html).toContain(`hreflang="en" href="${ORIGIN}/en/exams/${exam.id}/"`);
        expect(html).toContain(`hreflang="x-default" href="${ORIGIN}/exams/${exam.id}/"`);
        expect(html).toContain(exam.title);
        expect(html).toContain(`data-app-cta`);
        expect(html).toContain(`utm_campaign=exam_seo`);
        expect(html).toContain(`utm_content=${exam.id}-${locale}`);

        for (const domain of exam.domains || []) {
          expect(html).toContain(`${domain.weight}%`);
          const title = locale === 'en' ? domain.title : domain.jpTitle || domain.title;
          expect(html).toContain(title);
        }
        for (const task of (exam.domains || []).flatMap((domain) => domain.tasks || [])) {
          const title = locale === 'en' ? task.title : task.jpTitle || task.title;
          expect(html).toContain(title);
        }

        const refs = getExamOfficialRefs(exam.id, { locale });
        if (refs.length) expect(html).toContain(refs[0].url);

        const graph = readJsonLd(html)['@graph'];
        const resource = graph.find((node) => node['@type'] === 'LearningResource');
        expect(resource).toMatchObject({
          url: canonical,
          inLanguage: locale,
          isAccessibleForFree: true,
        });
        expect(graph.some((node) => node['@type'] === 'BreadcrumbList')).toBe(true);

        for (const match of html.matchAll(/href="([^"]+)"/g)) {
          expect(localHrefExists(file, match[1]), `${exam.id}: ${match[1]}`).toBe(true);
        }
      });
    }
  }

  test('exam indexes list every exam and sitemap includes all localized pages', () => {
    const jaIndex = fs.readFileSync(path.join(ROOT, 'exams', 'index.html'), 'utf8');
    const enIndex = fs.readFileSync(path.join(ROOT, 'en', 'exams', 'index.html'), 'utf8');
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');

    for (const exam of ALL_EXAMS) {
      expect(jaIndex).toContain(`/exams/${exam.id}/`);
      expect(enIndex).toContain(`/en/exams/${exam.id}/`);
      for (const prefix of ['exams', 'en/exams']) {
        const loc = `${ORIGIN}/${prefix}/${exam.id}/`;
        expect(sitemap).toContain(`<loc>${loc}</loc>`);
      }
    }
    expect(sitemap).toContain(`hreflang="ja" href="${ORIGIN}/exams/clf-c02/"`);
    expect(sitemap).toContain(`hreflang="en" href="${ORIGIN}/en/exams/clf-c02/"`);
  });

  test('replaced exam versions have no page, and MLA-C01 points to MLA-C02', () => {
    // SAP-C02 and DVA-C02 left the site when their successors became the current version.
    expect(listStaleExamDirs()).toEqual([]);
    for (const examId of ['sap-c02', 'dva-c02']) {
      expect(fs.existsSync(pageFile('ja', examId)), examId).toBe(false);
      expect(fs.existsSync(pageFile('en', examId)), examId).toBe(false);
    }
    for (const examId of ['sap-c03', 'dva-c03', 'mla-c02']) {
      expect(fs.existsSync(pageFile('ja', examId)), examId).toBe(true);
      expect(fs.existsSync(pageFile('en', examId)), examId).toBe(true);
    }
    // Both MLA versions are listed until MLA-C01 closes; the notice links to the other one.
    expect(readPage('ja', 'mla-c01')).toContain('<a href="../mla-c02/">MLA-C02 の学習ガイドを見る</a>');
    expect(readPage('en', 'mla-c01')).toContain('<a href="../mla-c02/">See the MLA-C02 study guide</a>');
  });

  test('the sitemap lists every title share page', () => {
    const files = fs.readdirSync(path.join(ROOT, 'share'))
      .filter((name) => name.endsWith('.html'))
      .map((name) => name.replace(/\.html$/, ''))
      .sort();
    expect([...SHARE_PAGE_IDS].sort()).toEqual(files);
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    for (const id of SHARE_PAGE_IDS) expect(sitemap).toContain(`<loc>${ORIGIN}/share/${id}.html</loc>`);
  });

  test('pages share with the large site image, and the image exists', () => {
    expect(fs.existsSync(path.join(ROOT, 'assets', 'og', 'default.png'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'assets', 'favicon.svg'))).toBe(true);
    for (const html of [readPage('ja', 'clf-c02'), readPage('en', 'sap-c03'), fs.readFileSync(path.join(ROOT, 'exams', 'index.html'), 'utf8')]) {
      expect(html).toContain(`<meta property="og:image" content="${ORIGIN}/assets/og/default.png">`);
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    }
  });

  test('home page links to the crawlable exam directory', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('href="exams/"');
  });

  test('English landing page opens the app in English', async ({ page }) => {
    await page.goto('/en/exams/clf-c02/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(/CLF-C02/);

    const href = await page.locator('[data-app-cta]').getAttribute('href');
    expect(href).toContain('lang=en');
    expect(href).toContain('utm_content=clf-c02-en');
    await page.goto(href);
    await page.waitForSelector('#siteTitle');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(new URL(page.url()).hash).toBe('#clf');
  });
});