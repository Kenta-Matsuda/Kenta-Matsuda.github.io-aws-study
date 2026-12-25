import { test, expect } from '@playwright/test';

async function open(page, { locale = 'en', theme = 'light', hash = '#clf' } = {}) {
  await page.addInitScript(([loc, th]) => {
    const state = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
    localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
    localStorage.setItem('asn_locale', loc);
    localStorage.setItem('asn_theme', th);
  }, [locale, theme]);
  await page.goto(`/${hash}`);
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

/** 文字と、実際に背後にある不透明な背景とのコントラスト比（WCAG の式）。 */
const contrastOf = (page, selector) => page.locator(selector).first().evaluate((el) => {
  const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  let bg = [255, 255, 255];
  for (let n = el; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if (c.length === 3 || c[3] === 1) { bg = c; break; }
  }
  const [a, b] = [lum(parse(getComputedStyle(el).color)), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
});

test('the exam can be switched with the keyboard alone', async ({ page }) => {
  await open(page);
  await page.locator('#sidebarToggleBtn').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sidebarToggleBtn')).toHaveAttribute('aria-expanded', 'true');
  const current = page.locator('.exam-sidebar-item[aria-current="true"]');
  await expect(current).toHaveAttribute('data-exam-id', 'clf-c02');
  await expect(current).toBeFocused();

  await page.keyboard.press('Tab'); // CLF -> AIF
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#aif/);
  await expect(page.locator('.exam-sidebar-item[aria-current="true"]')).toHaveAttribute('data-exam-id', 'aif-c01');
  await expect(page.locator('#sidebarToggleBtn')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#sidebarToggleBtn')).toBeFocused();
});

test('Escape closes the exam list, and a closed list is out of the tab order', async ({ page }) => {
  await open(page);
  expect(await page.locator('#examSidebar').evaluate((el) => el.inert)).toBe(true);
  await page.locator('#sidebarToggleBtn').click();
  expect(await page.locator('#examSidebar').evaluate((el) => el.inert)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#examSidebar')).not.toHaveClass(/open/);
  await expect(page.locator('#sidebarToggleBtn')).toBeFocused();
});

test('answering moves focus to Next, then to the new question, then to the result', async ({ page }) => {
  await open(page);
  await page.locator('#dailyChallengeBtn').click();
  await expect(page.locator('#quizQuestion')).toBeFocused();
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('Tab');
    await expect(page.locator('#quizChoices button').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#quizNextBtn')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator(i < 4 ? '#quizQuestion' : '#quizSummary')).toBeFocused();
  }
});

test('Escape ends a timed exam like the close button does', async ({ page }) => {
  await open(page);
  await page.locator('#offlineExamBtn').click();
  await expect(page.locator('#quizTimerDisplay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#aiModal')).toBeHidden();
  const before = await page.locator('#quizTimerValue').textContent();
  await page.waitForTimeout(2200);
  expect(await page.locator('#quizTimerValue').textContent()).toBe(before);
});

test('a past session can be opened with the keyboard', async ({ page }) => {
  await open(page);
  await page.locator('#dailyChallengeBtn').click();
  await page.locator('#quizChoices button').first().click();
  await page.keyboard.press('Escape');
  await page.locator('#dashboardReviewBtn').click();
  await page.locator('[data-session-id]').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#quizHistoryBreadcrumb')).toBeVisible();
  await expect(page.locator('[data-action="back-to-sessions"]')).toBeFocused();
});

test.describe('dashboard carousel', () => {
  const offset = (page) => page.evaluate(() => document.getElementById('carouselTrack').style.transform);

  test('using the carousel ends the rotation; hidden slides are out of the tab order', async ({ page }) => {
    await page.clock.install();
    await open(page);
    await page.locator('#carouselNext').click();
    const dots = page.locator('#carouselDots button');
    await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(dots.nth(1)).toHaveAccessibleName(/^Show slide 2 of \d+$/);
    const inert = await page.locator('#carouselTrack .dashboard-carousel-slide').evaluateAll((els) => els.map((el) => el.inert));
    expect(inert.slice(0, 4)).toEqual([true, false, false, true]);

    const before = await offset(page);
    await page.clock.runFor(30000);
    expect(await offset(page)).toBe(before);
  });

  test('a dot keeps the focus when it is pressed', async ({ page }) => {
    await open(page);
    const dot = page.locator('#carouselDots button').nth(2);
    await dot.focus();
    await page.keyboard.press('Enter');
    await expect(dot).toBeFocused();
    await expect(dot).toHaveAttribute('aria-current', 'true');
  });

  test('it does not rotate when reduced motion is requested', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await open(page);
    const before = await offset(page);
    await page.clock.runFor(30000);
    expect(await offset(page)).toBe(before);
  });
});

test.describe('text contrast is at least 4.5:1', () => {
  for (const theme of ['light', 'dark']) {
    test(`quiz counter, explanations and history (${theme})`, async ({ page }) => {
      await open(page, { theme });
      await page.locator('#dailyChallengeBtn').click();
      expect(await contrastOf(page, '#quizSessionProgress')).toBeGreaterThanOrEqual(4.5);
      for (let i = 0; i < 5; i += 1) {
        // 正解の行と不正解の行の両方を作る
        const pick = await page.evaluate((n) => (window.__currentParsedQuiz.correctIndex + (n % 2)) % 4, i);
        await page.locator('#quizChoices button').nth(pick).click();
        await page.locator('#quizNextBtn').click();
      }
      await page.locator('#quizSumExplanationsToggle').click();
      for (const row of ['.bg-green-50', '.bg-red-50']) {
        expect(await contrastOf(page, `#quizSumExplanationsList ${row} .text-gray-800`), `${theme} ${row}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(await contrastOf(page, '#quizSumExplanationsList .text-green-700')).toBeGreaterThanOrEqual(4.5);
      expect(await contrastOf(page, '#quizSumExplanationsList .text-red-700')).toBeGreaterThanOrEqual(4.5);
    });
  }

  test('headings in AI answers (dark)', async ({ page }) => {
    await open(page, { theme: 'dark' });
    await page.evaluate(() => {
      document.getElementById('modalContent').innerHTML = '<h2 id="probe">Heading</h2>';
      document.getElementById('aiModal').style.display = 'block';
    });
    expect(await contrastOf(page, '#probe')).toBeGreaterThanOrEqual(4.5);
  });
});
