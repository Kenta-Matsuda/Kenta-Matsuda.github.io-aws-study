import { test } from '@playwright/test';
const out = (name, buf) => { const b = buf.toString('base64'); for (let i = 0; i < b.length; i += 12000) console.log(`\n@@${name}@@${b.slice(i, i + 12000)}`); console.log(`\n@@${name}@@END`); };
test.only('preview', async ({ browser }) => {
  test.setTimeout(170000);
  for (const [tag, w, h, hash, push] of [['p390', 390, 844, 'aib', true], ['p320', 320, 700, 'saa', false], ['p360', 360, 740, 'saa', false], ['p390b', 390, 844, 'clf', false], ['t800', 800, 1000, 'saa', false], ['d1280', 1280, 900, 'saa', false], ['d1440', 1440, 900, 'aib', false]]) {
    const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 });
    await ctx.addInitScript(([p]) => {
      localStorage.setItem('asn_locale', 'ja'); localStorage.setItem('asn_theme', 'light');
      if (p) window.__ASN_FEEDBACK_API_URL__ = 'https://push.example.test';
      localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: 'kenta' } }));
    }, [push]);
    const page = await ctx.newPage();
    await page.route('https://push.example.test/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { ok: true, enabled: true, publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } }));
    await page.goto(`http://localhost:8877/#${hash}`);
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await page.waitForTimeout(2500);
    const m = await page.locator('#dailyHub').evaluate((e) => { const a = e.offsetHeight; e.style.minHeight = '0'; const b = e.offsetHeight; e.style.minHeight = ''; return [a, b]; });
    console.log(`\nHUB ${tag} reserved ${m[0]} natural ${m[1]}`);
    if (push) {
      out('hub', await page.screenshot({ type: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: 390, height: 1700 }, fullPage: true }));
      await page.click('#settingsBtn');
      await page.locator('[data-push-slot="settings"]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1200);
      out('settings', await page.screenshot({ type: 'jpeg', quality: 75 }));
    }
    if (tag === 'd1280') out('d1280', await page.screenshot({ type: 'jpeg', quality: 60 }));
    await ctx.close();
  }
});
