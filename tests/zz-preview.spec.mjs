import { test } from '@playwright/test';
const out = (name, buf) => { const b = buf.toString('base64'); for (let i = 0; i < b.length; i += 12000) console.log(`\n@@${name}@@${b.slice(i, i + 12000)}`); console.log(`@@${name}@@END`); };
test.only('preview', async ({ browser }) => {
  test.setTimeout(150000);
  for (const [tag, w, h, hash, theme] of [['p390', 390, 844, 'aib', 'light'], ['p360d', 360, 740, 'saa', 'dark'], ['t800', 800, 1000, 'saa', 'light'], ['d1280', 1280, 900, 'saa', 'light']]) {
    const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: w, height: h } });
    await ctx.addInitScript(([v, th]) => {
      localStorage.setItem('asn_locale', 'ja'); localStorage.setItem('asn_theme', th);
      if (!localStorage.getItem('asn_study_state_v1')) localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: v } }));
    }, ['kenta', theme]);
    const page = await ctx.newPage();
    await page.goto(`http://localhost:8877/#${hash}`);
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await page.waitForTimeout(2500);
    console.log(`\nHUB ${tag} before ${await page.locator('#dailyHub').evaluate((e) => e.offsetHeight)} page ${await page.evaluate(() => document.body.scrollHeight)}`);
    if (tag === 'p390') out('before', await page.screenshot({ type: 'jpeg', quality: 60, fullPage: true }));
    await page.click('#dhStampBtn');
    await page.locator('#dhChoices .dh-choice').first().click();
    await page.waitForTimeout(2500);
    out(tag, await page.screenshot({ type: 'jpeg', quality: 60, fullPage: tag !== 'd1280' }));
    await ctx.close();
  }
});
