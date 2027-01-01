import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test.describe('keyboard and screen-reader accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const state = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
      localStorage.setItem('asn_locale', 'en');
    });
    await page.goto('/#clf');
    await page.waitForSelector('#siteTitle');
    // The button and the cards are in the HTML: a click before the page is wired does nothing.
    await expect(page.locator('#quizModeCards .quiz-mode-card').first()).toHaveAttribute('aria-checked', 'true');
  });

  test('quiz mode cards are a keyboard-operable radio group', async ({ page }) => {
    await page.click('#mainStudyCtaBtn');
    const group = page.locator('#quizModeCards');
    await expect(group).toHaveAttribute('role', 'radiogroup');
    const cards = group.locator('.quiz-mode-card');
    await expect(cards).toHaveCount(4);
    await expect(cards.nth(0)).toHaveAttribute('role', 'radio');
    await expect(cards.nth(0)).toHaveAttribute('aria-checked', 'true');
    await expect(cards.nth(0)).toHaveAttribute('tabindex', '0');
    await expect(cards.nth(1)).toHaveAttribute('tabindex', '-1');

    await cards.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(cards.nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(cards.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(cards.nth(0)).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate(() => document.activeElement?.dataset.quizMode)).toBe('speed');

    await page.keyboard.press('End');
    await expect(cards.nth(3)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Home');
    await expect(cards.nth(0)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press(' ');
    await expect(cards.nth(0)).toHaveAttribute('aria-checked', 'true');
  });

  test('dialog has an accessible name, traps focus, closes on Escape and restores focus', async ({ page }) => {
    const trigger = page.locator('#mainStudyCtaBtn');
    await trigger.click();
    const modal = page.locator('#quizModeModal');
    await expect(modal).toHaveAttribute('role', 'dialog');
    await expect(modal).toHaveAttribute('aria-modal', 'true');
    const labelId = await modal.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    await expect(page.locator(`#${labelId}`)).toHaveText(/Select Quiz Mode/);
    expect(await page.evaluate(() => document.querySelector('#quizModeModal').contains(document.activeElement))).toBe(true);

    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.querySelector('#quizModeModal').contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('mainStudyCtaBtn');
  });

  test('icon-only controls have accessible names and focus is visible', async ({ page }) => {
    for (const selector of ['#settingsBtn', '#sidebarToggleBtn', '#sidebarCloseBtn', '[data-close-modal="quizModeModal"]']) {
      const label = await page.locator(selector).first().getAttribute('aria-label');
      expect(label, selector).toBeTruthy();
    }
    const css = fs.readFileSync(path.join(ROOT, 'assets', 'a11y.css'), 'utf8');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('outline');
  });

  test('a learner can answer the daily challenge with the keyboard', async ({ page }) => {
    await page.locator('#dailyChallengeBtn').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#quizQuestion:not(.hidden)');

    for (let i = 0; i < 5; i += 1) {
      await page.locator('#quizChoices button').first().focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#quizResult')).toBeVisible();
      await expect(page.locator('#quizResult')).toHaveAttribute('aria-live', 'polite');
      await page.locator('#quizNextBtn').focus();
      await page.keyboard.press('Enter');
    }

    await expect(page.locator('#quizSummary')).toBeVisible();
    await expect(page.locator('#quizSummary')).toHaveAttribute('aria-live', 'polite');
  });
});