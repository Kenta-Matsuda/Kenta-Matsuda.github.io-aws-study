/**
 * Study content is loaded per exam (js/examFiles.js, js/exams.js, #277), and only the
 * dictionary of the language in use is loaded (js/i18n.js).
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ALL_EXAMS, getExamById, isExamLoaded, loadAllExams, loadExam } from '../js/exams.js';
import { SAP_C03 } from '../js/data/sap-c03.js';
import { buildOutlines } from '../scripts/sync-exam-outlines.mjs';

test('the outlines match the exam files (node scripts/sync-exam-outlines.mjs)', async () => {
  expect(readFileSync(new URL('../js/data/exam-outlines.js', import.meta.url), 'utf8')).toBe(await buildOutlines());
});

test('an exam starts as an outline and is filled in place', async () => {
  const exam = getExamById('sap-c03');
  expect(isExamLoaded('sap-c03')).toBe(false);
  expect(exam.steps).toEqual([]);
  expect(exam.domains.map((d) => [d.id, d.title, d.tasks.length])).toEqual(SAP_C03.domains.map((d) => [d.id, d.title, d.tasks.length]));
  expect(exam.domains[0].tasks[0].resources).toEqual([]);

  // The ID of the replaced version loads its successor.
  expect(await loadExam('sap-c02')).toBe(exam);
  expect(isExamLoaded('sap-c03')).toBe(true);
  expect(exam).toEqual(SAP_C03);

  await loadAllExams();
  for (const { id, domains, steps } of ALL_EXAMS) {
    expect(steps.length, id).toBeGreaterThan(0);
    expect(domains.every((d) => d.tasks.every((task) => task.resources.length > 0)), id).toBe(true);
  }
});

test.describe('in the browser', () => {
  test.use({ serviceWorkers: 'block' });
  const ready = (page) => page.waitForFunction(() => window.__APP_READY__ === true);
  const requested = (page) => {
    const names = [];
    page.on('request', (request) => names.push(new URL(request.url()).pathname));
    return names;
  };

  test('an exam page opens with its own content, before the other exams are fetched', async ({ page }) => {
    await page.addInitScript(() => { window.requestIdleCallback = () => 0; localStorage.setItem('asn_locale', 'ja'); });
    const names = requested(page);
    await page.goto('/#saa');
    await ready(page);
    await expect(page.locator('#contentArea a[href^="http"]').first()).toBeAttached();
    expect(names.filter((name) => /\/js\/data\/[a-z]{3}-c\d\d\.js$/.test(name))).toEqual(['/js/data/saa-c03.js']);
    expect(names.filter((name) => /\/js\/locales\//.test(name)).sort()).toEqual(['/js/locales/en.json', '/js/locales/ja.json', '/js/locales/urls.json']);

    // Another exam, another language, and the search across all exams fetch what they need.
    await page.evaluate(() => { location.hash = 'clf'; });
    await expect(page.locator('#siteTitle')).toContainText('Cloud Practitioner');
    await expect(page.locator('#contentArea a[href^="http"]').first()).toBeAttached();
    expect(names).toContain('/js/data/clf-c02.js');

    await page.locator('#resourceSearchBtn').click();
    await page.locator('#resourceSearchInput').fill('Lambda');
    await page.locator('#resourceSearchGoBtn').click();
    await expect(page.locator('#resourceSearchResults a').first()).toBeAttached();
    expect(names).toContain('/js/data/dop-c02.js');
    await page.keyboard.press('Escape');

    await page.locator('#settingsBtn').click();
    await page.locator('#langSelect').selectOption('ko');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    expect(names).toContain('/js/locales/ko.json');
  });

  test('a language that cannot be fetched leaves the page as it is', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('asn_locale', 'ja'));
    await page.route('**/js/locales/fr.json', (route) => route.abort());
    await page.goto('/#home');
    await ready(page);
    await page.locator('#settingsBtn').click();
    await page.locator('#langSelect').selectOption('fr');
    await expect(page.locator('#langSelect')).toHaveValue('ja');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  });
});
