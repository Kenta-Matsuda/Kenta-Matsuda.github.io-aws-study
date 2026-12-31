/**
 * Automated accessibility check (axe-core, WCAG 2.2 A and AA) of the main screens, light and dark (#277).
 * axe finds missing labels, wrong roles and low contrast; it can't judge text over gradients or
 * pictures, reading order or wording, so a clean run is not proof of conformance.
 */
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { labelFill } from '../js/utils.js';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page) {
  if (!(await page.evaluate(() => Boolean(window.axe)))) {
    await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  }
  return page.evaluate(async (values) => {
    const { violations: found } = await window.axe.run(document, { runOnly: { type: 'tag', values }, resultTypes: ['violations'] });
    return found.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')} (${node.failureSummary?.split('\n')[1]?.trim()})`));
  }, TAGS);
}

test('label colors keep white text readable', () => {
  expect(labelFill('#1e3a8a')).toBe('#1e3a8a');
  expect(labelFill('#f59e0b')).not.toBe('#f59e0b');
  expect(labelFill('not a color')).toBe('not a color');
});

for (const theme of ['light', 'dark']) {
  test(`the main screens have no WCAG A / AA violations (${theme})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.addInitScript((value) => {
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_theme', value);
    }, theme);
    const found = {};
    const check = async (screen) => {
      await page.waitForTimeout(800); // dialogs and cards fade in
      const list = await violations(page);
      if (list.length) found[screen] = list;
    };
    const open = async (hash) => {
      await page.goto(`/${hash}`);
      await page.waitForFunction(() => window.__APP_READY__ === true);
    };

    await open('#home');
    await check('home');
    await page.locator('#homeHero [data-open-wardrobe]').click();
    await check('wardrobe');
    await page.keyboard.press('Escape');

    await open('#saa');
    await expect(page.locator('#dailyHub[data-ready="true"]')).toBeVisible();
    await page.evaluate(() => document.querySelectorAll('details').forEach((el) => { el.open = true; }));
    await check('exam page');
    await page.locator('#offlineExamBtn').click();
    await check('question');
    await page.locator('.quiz-choice-btn').first().click();
    await check('answered question');
    await page.keyboard.press('Escape');
    await page.locator('#settingsBtn').click();
    await check('settings');
    await page.keyboard.press('Escape');

    await open('#beginner');
    await check('beginner guide');
    await page.goto('/exams/saa-c03/');
    await check('exam landing page');

    expect(found).toEqual({});
    await context.close();
  });
}
