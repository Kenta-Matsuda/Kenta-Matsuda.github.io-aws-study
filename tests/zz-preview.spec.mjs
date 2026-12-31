// TEMPORARY: prints screenshots to the CI log. Removed before the pull request is ready.
import { test } from '@playwright/test';
import { DOJO_SCENARIOS } from '../js/data/dojo-scenarios.js';
const put = async (name, target, opts = {}) => {
  const buf = await target.screenshot({ type: 'jpeg', quality: 62, ...opts });
  const b64 = buf.toString('base64');
  for (let i = 0, n = 0; i < b64.length; i += 4000, n += 1) console.log(`@@SHOT ${name} ${n} ${b64.slice(i, i + 4000)}`);
};
for (const [kind, viewport, theme] of [['phone', { width: 390, height: 844 }, 'light'], ['pc', { width: 1280, height: 860 }, 'dark']]) {
  test(`preview ${kind}`, async ({ page }) => {
    test.setTimeout(400000);
    await page.addInitScript(([th]) => { localStorage.setItem('asn_locale', 'ja'); localStorage.setItem('asn_theme', th); }, [theme]);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#saa');
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 90000 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('asn:open-dojo', { detail: {} })));
    await page.waitForSelector('.dojo-picker');
    await page.waitForTimeout(500);
    await put(`${kind}-picker`, page);
    await page.click('.dojo-genre[data-genre="app"]');
    await put(`${kind}-app`, page);
    await page.locator('.dojo-body').evaluate((el) => { el.scrollTop = 420; });
    await put(`${kind}-app2`, page);
    for (const s of DOJO_SCENARIOS.slice(5)) {
      await page.evaluate((id) => window.dispatchEvent(new CustomEvent('asn:open-dojo', { detail: { scenarioId: id } })), s.id);
      await page.waitForFunction((title) => document.querySelector('#dojoTitle')?.textContent === title && document.querySelector('.dojo-play'), s.title.ja);
      if (s.id === 'dr-region') { await put(`${kind}-play`, page); }
      for (const [slot, option] of Object.entries(s.solution)) {
        await page.locator(`.dojo-pick[data-slot="${slot}"]`).click();
        if (s.id === 'dr-region' && slot === 'routing') await put(`${kind}-sheet`, page);
        await page.locator(`.dojo-option[data-option="${option}"]`).click();
      }
      await put(`${kind}-d-${s.id}`, page.locator('.dojo-stage'));
      if (s.id === 'ddos-flood') {
        await page.click('.dojo-start');
        await page.waitForSelector('.dojo-debrief');
        await put(`${kind}-debrief`, page);
        await page.locator('.dojo-block--source').scrollIntoViewIfNeeded();
        await put(`${kind}-source`, page);
      }
    }
  });
}
