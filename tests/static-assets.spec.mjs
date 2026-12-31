/**
 * What the first page load needs (#277).
 *
 * The page used to wait for about 620 KB of scripts from other sites before anything was drawn.
 * Styles, icons, fonts and charts now come from this site, and only stylesheets block the first paint.
 */
import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(root + rel, 'utf8');
const head = read('index.html').split('</head>')[0];
const HEAD_CSS_BUDGET_KB = 85; // compressed

const hasTailwind = (() => { try { return Boolean(createRequire(import.meta.url).resolve('tailwindcss')); } catch { return false; } })();

test('nothing in <head> comes from another site, and no script file blocks the first paint', () => {
  const loaded = [...head.matchAll(/<(?:script|link rel="(?:stylesheet|preload|modulepreload)")[^>]*(?:src|href)="([^"]+)"[^>]*>/g)];
  expect(loaded.length).toBeGreaterThan(50);
  expect(loaded.map((m) => m[1]).filter((url) => !url.startsWith('./'))).toEqual([]);
  expect(loaded.map((m) => m[0]).filter((tag) => tag.startsWith('<script') && !/ (defer|async|type="module")/.test(tag))).toEqual([]);
  expect(head).not.toMatch(/@import/);
});

test('the stylesheets stay within their size budget', () => {
  const files = [...head.matchAll(/<link rel="stylesheet" href="\.\/([^"]+)"/g)].map((m) => m[1]);
  const kb = files.reduce((sum, file) => sum + gzipSync(read(file)).length, 0) / 1024;
  expect(kb, `${files.length} files`).toBeLessThan(HEAD_CSS_BUDGET_KB);
});

test('assets/tailwind.css matches the classes in the source (npm run build:css)', () => {
  test.skip(!hasTailwind && !process.env.CI, 'run npm install to check this here');
  const run = () => execFileSync(process.execPath, ['--no-warnings', `${root}scripts/build-tailwind.mjs`, '--check'], { stdio: 'pipe' });
  expect(run).not.toThrow();
});

test('the page is styled, has its icons and draws its chart with every other site blocked', async ({ page }) => {
  await page.route((url) => url.hostname !== 'localhost', (route) => route.abort());
  await page.goto('/#saa');
  await page.waitForFunction(() => window.__APP_READY__ === true);
  await expect(page.locator('body')).toHaveCSS('display', 'flex');
  await page.waitForFunction(() => document.fonts.check('900 16px "Font Awesome 6 Free"', '\uf04b'));
  await page.waitForFunction(() => window.Chart?.getChart('examWeightChart')?.config.type === 'doughnut');
  await page.locator('#skillRadarDetails').evaluate((el) => { el.open = true; });
  await page.waitForFunction(() => window.Chart.getChart('skillRadarChart')?.config.type === 'radar');
});

// Two pull requests can each be fine and still declare the same name twice once both are merged;
// the browser then refuses the whole file and the app does not start.
test('every script parses as a module', () => {
  const files = readdirSync(`${root}js`, { recursive: true }).filter((file) => file.endsWith('.js'));
  expect(files.length).toBeGreaterThan(80);
  const broken = files.filter((file) => spawnSync(process.execPath, ['--input-type=module', '--check'], { input: read(`js/${file}`) }).status !== 0);
  expect(broken).toEqual([]);
});
