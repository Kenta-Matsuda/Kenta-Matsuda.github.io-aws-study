import { test } from '@playwright/test';
import { createRequire } from 'node:module';
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
for (const theme of ['light', 'dark']) {
  test.only(`axe ${theme}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript((th) => { localStorage.setItem('asn_locale', 'ja'); localStorage.setItem('asn_theme', th); }, theme);
    const audit = async (name) => {
      await page.waitForTimeout(1500);
      if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: axePath });
      const r = await page.evaluate((tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }).then((x) => x.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, nodes: v.nodes.slice(0, 14).map((nd) => `${nd.target.join(' ')} :: ${(nd.any[0]?.data?.contrastRatio ? `${nd.any[0].data.fgColor} on ${nd.any[0].data.bgColor} ${nd.any[0].data.contrastRatio} ${nd.any[0].data.fontSize}` : (nd.failureSummary || '').split('\n')[1] || '')}`.slice(0, 200)) }))), TAGS);
      console.log(`@P ${theme} ${name} ${r.length ? '' : 'none'}`);
      for (const v of r) { console.log(`@P   ${v.id} ${v.impact} x${v.n}`); for (const n of v.nodes) console.log(`@P      ${n}`); }
    };
    const esc = () => page.keyboard.press('Escape');
    await page.goto('/#home'); await page.waitForFunction(() => window.__APP_READY__ === true); await audit('home');
    await page.locator('#homeHero [data-open-wardrobe]').click(); await audit('wardrobe'); await esc();
    await page.goto('/#saa'); await page.waitForTimeout(1500); await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; })); await audit('saa');
    await page.locator('#offlineExamBtn').click(); await audit('quiz');
    await page.locator('.quiz-choice-btn').first().click(); await audit('quiz-answered'); await esc();
    await page.locator('#settingsBtn').click(); await audit('settings'); await esc();
    await page.locator('#resourceSearchBtn').click(); await page.locator('#resourceSearchInput').fill('Lambda'); await page.keyboard.press('Enter'); await audit('search'); await esc();
    await page.goto('/#beginner'); await audit('beginner');
    await page.goto('/exams/saa-c03/'); await audit('seo'); 
  });
}
