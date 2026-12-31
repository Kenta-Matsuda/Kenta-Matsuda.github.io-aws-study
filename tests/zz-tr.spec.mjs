import { test } from '@playwright/test';
const out = (name, buf) => { const b = buf.toString('base64'); for (let i = 0; i < b.length; i += 12000) console.log(`\n@@${name}@@${b.slice(i, i + 12000)}`); console.log(`\n@@${name}@@END`); };
for (const [i, lang] of ['de', 'ko'].entries()) {
  test.only(`tr ${lang}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.addInitScript((l) => { localStorage.setItem('asn_locale', l); }, lang);
    const shot = async (name) => {
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const wide = [...document.querySelectorAll('button,a,span,p,h1,h2,h3,h4,label,dt,dd,li')].filter((e) => { if (!e.checkVisibility?.()) return false; const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1) && b.top < innerHeight * 4 && !e.closest('[class*="overflow-x"],[class*="tabs"],[class*="scroll"]'); }).slice(0, 4).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}:${e.textContent.trim().slice(0, 40)}`);
        const cut = [...document.querySelectorAll('button,.lsn-stat,[class*="dojo"] span')].filter((e) => e.checkVisibility?.() && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline').slice(0, 5).map((e) => `${String(e.className).slice(0, 40)}:${e.textContent.trim().slice(0, 40)}`);
        return { sw: document.documentElement.scrollWidth, wide, cut };
      });
      console.log(`@P ${lang} ${name} ${JSON.stringify(r)}`);
      if (['de', 'ko', 'pt-BR'].includes(lang)) out(`${lang.replace('-', '')}_${name}`, await page.screenshot({ type: 'jpeg', quality: 45 }));
    };
    const step = async (name, fn) => { try { await fn(); await shot(name); } catch (e) { console.log(`\n@P ${lang} ${name} ERR ${String(e.message).split('\n').slice(0, 14).join(' / ').slice(0, 900)}`); out(`${lang}_${name}ERR`, await page.screenshot({ type: 'jpeg', quality: 45 })); } };
    await page.goto('/#sap'); await page.waitForFunction(() => window.__APP_READY__ === true);
    await step('lessons', async () => { await page.locator('#lessonsEntry [data-lessons-open="home"]').click({ timeout: 8000 }); });
    await step('lesson', async () => { await page.locator('[data-lsn-act="quick"]').first().click({ timeout: 8000 }); });
    await page.goto('/?r=1#sap'); await page.waitForFunction(() => window.__APP_READY__ === true);
    await step('sap', async () => { await page.locator('#domainTabs [data-domain-tab="1"]').click({ timeout: 8000 }); await page.locator('#contentArea').scrollIntoViewIfNeeded(); });
    await step('share', async () => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('asn:share-request', { detail: { type: 'streak', data: { days: 7, fresh: true } } }))); await page.locator('#sharePreviewImage').waitFor({ timeout: 9000 }); });
    await page.goto('/?r=2#sap'); await page.waitForFunction(() => window.__APP_READY__ === true);
    await step('dojo', async () => { await page.evaluate(() => document.querySelector('#dojoEntryBtn').click()); await page.locator('.dojo-cards').first().waitFor({ timeout: 8000 }); });
    await step('dojoplay', async () => { await page.locator('.dojo-cards [data-dojo-action="pick-scenario"]').first().click({ timeout: 8000 }); });
    await step('dojodesign', async () => { await page.locator('.dojo-start').first().click({ timeout: 8000 }); });
    const dir = lang.toLowerCase();
    await step('seo', async () => { await page.goto(`/${dir}/exams/mla-c01/`); });
    await step('seomenu', async () => { await page.locator('.languages summary').click({ timeout: 5000 }); });
    await step('seoindex', async () => { await page.goto(`/${dir}/exams/`); });
    await ctx.close();
  });
}
