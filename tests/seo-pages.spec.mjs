import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ALL_EXAMS, EXAM_ID_TO_HASH, getExamOfficialRefs } from '../js/exams.js';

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

  test('superseded exams point learners to the current exam version', () => {
    for (const [examId, successor] of [['sap-c02', 'SAP-C03'], ['dva-c02', 'DVA-C03']]) {
      expect(readPage('ja', examId)).toContain(successor);
      expect(readPage('en', examId)).toContain(successor);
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