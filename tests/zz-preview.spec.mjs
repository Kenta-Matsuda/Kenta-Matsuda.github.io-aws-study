import { test } from '@playwright/test';
test.only('preview', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('asn_locale', 'ja'));
  const shot = async (name) => {
    const b = (await page.screenshot({ type: 'jpeg', quality: 70 })).toString('base64');
    for (let i = 0; i < b.length; i += 4000) console.log(`\n@@${name}@@${b.slice(i, i + 4000)}`);
  };
  await page.goto('/#saa');
  await page.waitForFunction(() => window.__APP_READY__ === true);
  await page.locator('#offlineExamBtn').click();
  for (let i = 0; i < 3; i += 1) {
    await page.locator('.quiz-choice-btn').first().click();
    await page.locator('#quizNextBtn').click();
  }
  await page.keyboard.press('Escape');
  await page.locator('#resumeExamBtn').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await shot('card');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.waitForTimeout(400);
  await shot('dark');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await page.locator('#resumeExamBtn').click();
  await page.waitForTimeout(600);
  await shot('resumed');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  await page.locator('#resumeExamBtn').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await shot('desktop');
});
