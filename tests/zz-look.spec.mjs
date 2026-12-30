import { test } from '@playwright/test';
for (const file of ['zz-old.html', 'index.html']) {
  test.only(`look ${file}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const tag = file === 'index.html' ? 'new' : 'old';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('asn_locale', 'ja'));
    const shot = async (name, opts = {}) => {
      const b = (await page.screenshot({ type: 'jpeg', quality: 55, animations: 'disabled', ...opts })).toString('base64');
      for (let i = 0; i < b.length; i += 4000) console.log(`\n@@${name}_${tag}@@${b.slice(i, i + 4000)}`);
    };
    await page.goto(`/${file}#home`); await page.waitForFunction(() => window.__APP_READY__ === true); await page.waitForTimeout(2500);
    await shot('home');
    await page.goto(`/${file}#saa`); await page.waitForTimeout(2500);
    await shot('saa', { fullPage: true });
    await page.locator('#settingsBtn').click(); await page.waitForTimeout(700); await shot('set'); await page.keyboard.press('Escape');
    await page.locator('#offlineExamBtn').click(); await page.locator('.quiz-choice-btn').first().click(); await page.waitForTimeout(3500); await shot('quiz');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => { document.documentElement.classList.add('dark'); window.scrollTo(0, 0); }); await page.waitForTimeout(6000);
    await shot('pc');
  });
}
