import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
const out = (name, buf) => { const b = buf.toString('base64'); for (let i = 0; i < b.length; i += 12000) console.log(`@@${name}@@${b.slice(i, i + 12000)}`); console.log(`@@${name}@@END`); };
const seed = (name) => ({ name, now: Date.now() });
async function seedPage(ctx, s) {
  await ctx.addInitScript((v) => {
    localStorage.setItem('asn_locale', 'ja');
    if (!v.name) return;
    localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: v.name } }));
    localStorage.setItem('asn_last_exam', 'saa-c03');
    localStorage.setItem('asn_quiz_history_v1', JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ examId: 'saa-c03', domainId: 1, taskId: '1.1', isCorrect: true, question: `Q${i}`, choices: ['A', 'B'], correctIndex: 0, userAnswer: 0, explanation: '', sessionId: 's1', mode: 'quick5', elapsedMs: 1000, xpEarned: 10, answeredAt: '2026-12-01T00:00:00.000Z' }))));
  }, s);
}
test.only('preview', async ({ browser }) => {
  test.setTimeout(150000);
  for (const [tag, w, h, name, scale] of [['new320', 320, 568, '', 2], ['ret390', 390, 844, 'kenta', 2], ['desk', 1280, 800, 'kenta', 1], ['land', 740, 360, 'kenta', 1.5]]) {
    const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: w, height: h }, deviceScaleFactor: scale });
    await seedPage(ctx, seed(name));
    const page = await ctx.newPage();
    await page.goto('http://localhost:8877/');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await page.waitForTimeout(4500);
    out(tag, await page.screenshot({ type: 'jpeg', quality: 72 }));
    if (tag === 'ret390') { await page.evaluate(() => window.scrollTo(0, 640)); await page.waitForTimeout(400); out('list', await page.screenshot({ type: 'jpeg', quality: 60 })); }
    await ctx.close();
  }
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, recordVideo: { dir: 'test-results/v', size: { width: 390, height: 844 } } });
  await seedPage(ctx, seed('kenta'));
  const page = await ctx.newPage();
  await page.goto('http://localhost:8877/');
  await page.waitForFunction(() => window.__APP_READY__ === true);
  await page.waitForTimeout(24000);
  await page.locator('#homeMascotBtn').dispatchEvent('click');
  await page.waitForTimeout(4500);
  await ctx.close();
  out('video', readFileSync(await page.video().path()));
});
