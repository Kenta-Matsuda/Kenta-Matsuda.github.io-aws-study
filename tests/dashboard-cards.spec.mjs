import fs from 'node:fs';
import { test, expect } from '@playwright/test';

// The study dashboard (docs/issues/mobile-first-dashboard.md). It replaced an auto-rotating
// carousel, so this file keeps what issue #168 asked for and adds what the cards promise:
// - the question-generation entry point comes first, and there is no promotion
// - nothing moves by itself and nothing is hidden behind arrows or dots

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const CARD_ORDER = ['quiz', 'missions', 'exam-date', 'record'];

test.describe('dashboard cards: files', () => {
  test('the cards are in reading order and the carousel is gone', () => {
    const html = read('index.html');
    expect([...html.matchAll(/data-dash-card="([^"]+)"/g)].map((m) => m[1])).toEqual(CARD_ORDER);
    for (const file of ['index.html', 'js/ui.js', 'js/dailyHub.js', 'assets/a11y.css', 'assets/dashboard.css']) {
      expect(read(file), file).not.toMatch(/dashboard-carousel|carouselTrack|carouselDots|initDashboardCarousel/);
    }
    // The order on screen is the order in the document (Tab, screen readers).
    expect(read('assets/dashboard.css')).not.toMatch(/[\s;{]order\s*:/);
  });

  test('a button in the daily hub keeps the colours of its own class', () => {
    // ".dh button { color: inherit }" outweighed ".dh-btn-primary" and put dark text on indigo.
    expect(read('assets/daily.css')).not.toMatch(/^\.dh button\s*\{/m);
  });

  test('a paragraph or heading keeps the margin of its own class', () => {
    // ".dh p { margin: 0 }" outweighed ".dh-stamp-msg" and glued the note to the button above it.
    expect(read('assets/daily.css')).not.toMatch(/^\.dh (?:p|h\d|ol|ul)\s*[,{]/m);
    expect(read('assets/dojo.css')).not.toMatch(/^\.dojo-modal (?:p|h\d|ol|ul)\s*[,{]/m);
  });
});

async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('asn_locale', 'ja');
    localStorage.setItem('asn_study_state_v1', JSON.stringify({
      schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [],
    }));
  });
  await page.goto('/#clf');
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

test.describe('dashboard cards: page', () => {
  test('the quiz launcher comes first and no promotion is shown', async ({ page }) => {
    await open(page);
    const cards = page.locator('#dashboardCards [data-dash-card]');
    await expect(cards).toHaveCount(CARD_ORDER.length);
    await expect(cards.first()).toHaveAttribute('data-dash-card', 'quiz');
    for (const card of await cards.all()) await expect(card).toBeVisible();
    for (const id of ['dashboardQuizBtn', 'dashboardReviewBtn', 'dashboardExamSetsBtn', 'dailyChallengeBtn', 'offlineExamBtn']) {
      await expect(cards.first().locator(`#${id}`)).toBeVisible();
    }
    await expect(page.locator('#xpDashboard a[href*="amzn."], #xpDashboard a[href*="techbookfest"]')).toHaveCount(0);
  });

  test('the note under the stamp button has room, and form controls follow the dark theme', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('asn_theme', 'dark'));
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await expect(page.locator('#dhStampBtn')).toBeVisible();
    const gap = await page.evaluate(() => document.getElementById('dhStampMsg').getBoundingClientRect().top
      - document.getElementById('dhStampBtn').getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(8);
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('#studyReminderToggle')).toHaveCSS('color-scheme', 'dark');
  });

  test('nothing moves by itself', async ({ page }) => {
    await page.clock.install();
    await open(page);
    // The place in the grid counts: heights may still settle while fonts and icons load.
    const layout = () => page.evaluate(() => {
      const box = document.getElementById('dashboardCards').getBoundingClientRect();
      return [...document.querySelectorAll('#dashboardCards [data-dash-card]')].map((el) => {
        const r = el.getBoundingClientRect();
        return [el.dataset.dashCard, Math.round(r.left - box.left), Math.round(r.width), r.top >= box.top - 1];
      });
    });
    const before = await layout();
    await page.clock.runFor(60000);
    expect(await layout()).toEqual(before);
  });

  test('on a PC the cards use two columns, the sidebar stays on the left and the exam date is open', async ({ page }) => {
    await open(page);
    const box = (selector) => page.locator(selector).boundingBox();
    const quiz = await box('[data-dash-card="quiz"]');
    const missions = await box('[data-dash-card="missions"]');
    expect(missions.x).toBeGreaterThan(quiz.x + quiz.width - 1);
    expect(Math.abs(missions.y - quiz.y)).toBeLessThan(2);
    expect((await box('#sidePanel')).x).toBeLessThan((await box('#dailyHub')).x);
    await expect(page.locator('#examDateInput')).toBeVisible();
    await expect(page.locator('#dojoEntry')).toBeVisible();
  });

  test('the ranking button and the study record show the XP and the title', async ({ page }) => {
    await open(page);
    const record = page.locator('[data-dash-card="record"]');
    await expect(record).toContainText('学習の記録');
    await expect(record.locator('#xpTotal')).toHaveText('0');
    await expect(record.locator('#xpTitleBadge')).not.toHaveText('-');
    await expect(record.locator('#openLeaderboardBtn')).toBeVisible();
    await expect(record.getByRole('progressbar', { name: '次の称号までの進み具合' })).toBeVisible();
    await expect(page.locator('#xpRecentActions')).toBeHidden();
  });
});
