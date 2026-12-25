import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { buildPreloadBlock, listStaticModules, readPreloadBlock } from '../scripts/sync-module-preload.mjs';

// The first visit: how fast the page starts, what it says while it starts, and whether a
// newcomer can find the ways to study without scrolling through the whole page.
//   - the "failed to load" notice is for failures, not for a slow connection
//   - the browser is told about every module up front (modulepreload), and the service
//     worker keeps all of them for offline use
//   - the daily hub at the top links to Learn by Case and the Architecture Dojo

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function appShellFiles() {
  const sw = read('sw.js');
  const start = sw.indexOf('const APP_SHELL = [');
  const list = sw.slice(start, sw.indexOf('];', start));
  return [...list.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]).filter(Boolean);
}

test.describe('modules the app needs to start', () => {
  test('the static import graph is found from js/app.js', () => {
    const modules = listStaticModules();
    expect(modules).toContain('js/app.js');
    expect(modules).toContain('js/ui.js');
    expect(modules).toContain('js/exams.js');
    expect(modules).toContain('js/data/clf-c02.js');
    // Card files are loaded on demand, one exam at a time.
    expect(modules.filter((rel) => rel.startsWith('js/data/cards/'))).toEqual([]);
    for (const rel of modules) expect(fs.existsSync(path.join(ROOT, rel)), rel).toBe(true);
  });

  test('index.html preloads exactly those modules', () => {
    const block = readPreloadBlock(read('index.html'));
    expect(block, 'run: node scripts/sync-module-preload.mjs').toBe(buildPreloadBlock(listStaticModules()));
    const hrefs = [...block.matchAll(/<link rel="modulepreload" href="\.\/([^"]+)">/g)].map((m) => m[1]);
    expect(hrefs.length).toBe(listStaticModules().length - 1);
    expect(hrefs).not.toContain('js/app.js');
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  test('the service worker precaches every one of them, with no duplicates', () => {
    const files = appShellFiles();
    expect(new Set(files).size).toBe(files.length);
    for (const rel of listStaticModules()) expect(files, rel).toContain(rel);
    // Styles the page links to from the start.
    const stylesheets = [...read('index.html').matchAll(/<link rel="stylesheet" href="\.\/([^"]+)">/g)].map((m) => m[1]);
    expect(stylesheets.length).toBeGreaterThan(3);
    for (const rel of stylesheets) expect(files, rel).toContain(rel);
  });
});

test.describe('the notice shown when the app cannot start', () => {
  test.describe.configure({ timeout: 90000 });

  const notice = (page) => page.locator('#appBootError');

  // Module scripts hold back DOMContentLoaded until the whole import graph has loaded, so
  // these tests navigate with `commit` and watch the page while it is still loading.

  test('a slow start is not reported as a failure', async ({ page }) => {
    await page.route('**/js/ui.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.goto('/#clf', { waitUntil: 'commit' });
    await page.waitForSelector('#appBootError', { state: 'attached', timeout: 30000 });
    // Well past the point where the page used to give up (1.5 s), the app is still loading.
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => window.__APP_READY__ === true)).toBe(false);
    await expect(notice(page)).toBeHidden();

    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await expect(notice(page)).toBeHidden();
  });

  test('a script that cannot be loaded is reported at once, in both languages', async ({ page }) => {
    await page.route('**/js/chat.js', (route) => route.abort());
    await page.goto('/#clf', { waitUntil: 'domcontentloaded' });
    await expect(notice(page)).toBeVisible({ timeout: 10000 });
    await expect(notice(page)).toContainText('画面データの読み込みに失敗しました');
    await expect(notice(page)).toContainText('Failed to load page data');
    await expect(notice(page)).toContainText('Could not load the app scripts');
    expect(await page.evaluate(() => window.__APP_READY__ === true)).toBe(false);
  });

  test('the notice is withdrawn when the app starts after all', async ({ page }) => {
    await page.addInitScript(() => {
      window.__APP_BOOT_ERROR__ = new Error('simulated early error');
    });
    await page.route('**/js/ui.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 6000));
      await route.continue();
    });
    await page.goto('/#clf', { waitUntil: 'commit' });
    // Shown while the app is still loading (js/ui.js is held back for 6 s)…
    await expect(notice(page)).toBeVisible({ timeout: 5000 });
    await expect(notice(page)).toContainText('simulated early error');
    expect(await page.evaluate(() => window.__APP_READY__ === true)).toBe(false);
    // …and taken down once it has started.

    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
    await expect(notice(page)).toBeHidden();
  });
});

test.describe('ways to study, from the top of the page', () => {
  test.describe.configure({ timeout: 90000 });

  async function openHub(page, hash = '#saa') {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('fr_seeded')) return;
      sessionStorage.setItem('fr_seeded', '1');
      localStorage.setItem('asn_locale', 'ja');
    });
    await page.goto(`/${hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dailyHub[data-ready="true"]', { timeout: 60000 });
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
  }

  test('the daily hub links to Learn by Case and the Architecture Dojo', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await openHub(page);

    const lessons = page.locator('#dhQuickLessons');
    const dojo = page.locator('#dhQuickDojo');
    await expect(dojo).toBeVisible();
    await expect(dojo).toContainText('アーキテクチャ道場');
    // The lessons card appears once the exam's cards are loaded; the shortcut follows it.
    await expect(page.locator('#lessonsEntry')).toBeVisible({ timeout: 30000 });
    await expect(lessons).toBeVisible();
    await expect(lessons).toContainText('ケースで学ぶ');

    // Both sit near the top, far above the cards they open.
    const quickTop = await page.locator('#dhQuick').evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const entryTop = await page.locator('#dojoEntry').evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    expect(quickTop).toBeLessThan(entryTop);
    expect(quickTop).toBeLessThan(900);

    await dojo.click();
    await expect(page.locator('#dojoModal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#dojoModal')).toBeHidden();

    await lessons.click();
    await expect(page.locator('#caseLessonsModal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#caseLessonsModal')).toBeHidden();
    expect(errors).toEqual([]);
  });

  for (const [name, detail] of [
    ['asn:dojo-complete', { scenarioId: 'ha-web', stars: 3 }],
    ['asn:lesson-complete', { examId: 'saa-c03', correct: 3, total: 3 }],
  ]) {
    test(`${name} counts as the practice step of the daily routine`, async ({ page }) => {
      await openHub(page);
      const practice = page.locator('#dhSteps li[data-step="practice"]');
      await expect(practice).toHaveAttribute('data-done', 'false');
      await page.evaluate(([type, payload]) => {
        window.dispatchEvent(new CustomEvent(type, { detail: payload }));
      }, [name, detail]);
      await expect(practice).toHaveAttribute('data-done', 'true');
    });
  }

  test('the beginner guide has no exam, so only the dojo shortcut is offered', async ({ page }) => {
    await openHub(page, '#beginner');
    await expect(page.locator('#dhQuickDojo')).toBeVisible();
    await expect(page.locator('#lessonsEntry')).toBeHidden();
    await expect(page.locator('#dhQuickLessons')).toBeHidden();
  });
});
