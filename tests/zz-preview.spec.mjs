import { test } from '@playwright/test';
const out = (name, buf) => { const b = buf.toString('base64'); for (let i = 0; i < b.length; i += 12000) console.log(`\n@@${name}@@${b.slice(i, i + 12000)}`); console.log(`\n@@${name}@@END`); };
test.only('preview', async ({ browser }) => {
  test.setTimeout(170000);
  for (const [tag, w, h, last] of [['p390', 390, 844, 'saa-c03'], ['p320', 320, 568, ''], ['land', 740, 360, 'saa-c03'], ['d1280', 1280, 800, '']]) {
    const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
    await ctx.addInitScript((l) => { localStorage.setItem('asn_locale', 'ja'); localStorage.setItem('asn_theme', 'light'); if (l) localStorage.setItem('asn_last_exam', l); }, last);
    const page = await ctx.newPage();
    await page.goto('http://localhost:8877/');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await page.waitForTimeout(3500);
    out(tag, await page.screenshot({ type: 'jpeg', quality: 65 }));
    if (tag === 'p390') { await page.click('#settingsBtn'); await page.waitForTimeout(700); out('settings', await page.screenshot({ type: 'jpeg', quality: 65 })); }
    await ctx.close();
  }
});
