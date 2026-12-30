import { test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { getOgCards, ogCardHtml } from '../scripts/lib/og-cards.mjs';
test.only('og', async ({ page }) => {
  test.setTimeout(400000);
  execSync('sudo apt-get install -y -q fonts-noto-cjk fonts-noto-cjk-extra >/dev/null 2>&1 && fc-cache -f');
  await page.setViewportSize({ width: 1200, height: 630 });
  for (const card of getOgCards()) {
    await page.setContent(ogCardHtml(card).replace("'Noto Sans JP'", "'Noto Sans CJK JP'"), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const o = await page.evaluate(() => { const c = document.querySelector('.copy'); const t = document.getElementById('title'); return [c.scrollHeight, c.clientHeight, t.scrollWidth, c.clientWidth].join(); });
    console.log(`OGFIT ${card.id} ${o}`);
    const b = (await page.screenshot({ type: 'png' })).toString('base64');
    for (let i = 0; i < b.length; i += 4000) console.log(`@@og_${card.id}@@${b.slice(i, i + 4000)}`);
  }
});
