import { test, expect } from '@playwright/test';

// The top page on a phone (docs/issues/mobile-first-dashboard.md): one column in the order
// "today → study → everything else", no sideways scrolling, folds that work from the
// keyboard, and floating buttons that leave the last content free.

const NOW = new Date('2026-12-24T03:00:00Z'); // Thu 12:00 in Asia/Tokyo
const PHONES = [{ width: 360, height: 740 }, { width: 390, height: 844 }];

test.use({ timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });
test.describe.configure({ timeout: 90000 });

async function open(page, { viewport = PHONES[0], hash = '#sap', theme = 'light', locale = 'ja', storage = {} } = {}) {
  await page.setViewportSize(viewport);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(({ th, lc, seed }) => {
    if (sessionStorage.getItem('mfd_seeded')) return;
    sessionStorage.setItem('mfd_seeded', '1');
    localStorage.setItem('asn_locale', lc);
    localStorage.setItem('asn_theme', th);
    for (const [key, value] of Object.entries(seed)) {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
  }, { th: theme, lc: locale, seed: storage });
  await page.goto(`/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
}

/** Parts of the page this layout is responsible for that stick out of the screen. */
const stickingOut = (page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  const out = [];
  for (const el of document.querySelectorAll('header *, #dailyHub *, #learningStatusPanel *, #xpDashboard *, #sidePanel *, body > footer *')) {
    if (el.closest('.site-title-prefix, .dh-sr')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && (r.right > width + 1 || r.left < -1)) out.push(`${el.tagName}#${el.id}.${el.getAttribute('class')}`);
  }
  return out;
});

test.describe('phone layout', () => {
  for (const viewport of PHONES) {
    test(`${viewport.width}×${viewport.height}: study first, nothing sideways`, async ({ page }) => {
      await open(page, { viewport, hash: '#saa' });
      await expect(page.locator('#dhQuickLessons')).toBeVisible({ timeout: 30000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      expect(await stickingOut(page)).toEqual([]);

      // Same order in the document (Tab, screen readers) and on the screen.
      const blocks = await page.evaluate(() => {
        const ids = ['dailyHub', 'learningStatusPanel', 'xpDashboard', 'domainTabs', 'contentArea', 'sidePanel'];
        const all = [...document.querySelectorAll('*')];
        return ids.map((id) => {
          const el = document.getElementById(id);
          return { id, index: all.indexOf(el), top: el.getBoundingClientRect().top + window.scrollY };
        });
      });
      for (const key of ['index', 'top']) {
        expect([...blocks].sort((a, b) => a[key] - b[key]).map((b) => b.id)).toEqual(blocks.map((b) => b.id));
      }
      const cards = await page.locator('#dashboardCards [data-dash-card]').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.dataset.dashCard, left: Math.round(r.left), top: r.top };
      }));
      expect([...cards].sort((a, b) => a.top - b.top).map((c) => c.name)).toEqual(['quiz', 'missions', 'exam-date', 'record']);
      expect(new Set(cards.map((c) => c.left)).size).toBe(1);

      // Learn by Case and the dojo have one entry each: the daily hub's shortcuts.
      await expect(page.locator('#dhQuickDojo')).toBeVisible();
      await expect(page.locator('#lessonsEntry')).toBeHidden();
      await expect(page.locator('#dojoEntry')).toBeHidden();

      // Everything that can be pressed on the dashboard is big enough for a thumb.
      const small = await page.locator('#dashboardCards :is(button, input, summary)').evaluateAll((els) => els
        .map((el) => ({ id: el.id || el.textContent.trim(), h: el.getBoundingClientRect().height }))
        .filter((t) => t.h && t.h < 43.5));
      expect(small).toEqual([]);
    });

    test(`${viewport.width}×${viewport.height}: floating buttons leave the last content free`, async ({ page }) => {
      await open(page, { viewport });
      await page.evaluate(() => {
        const event = new Event('beforeinstallprompt');
        event.prompt = () => {};
        event.userChoice = Promise.resolve();
        window.dispatchEvent(event);
      });
      // "Add the app" is part of the footer instead of floating over the page.
      const install = page.locator('footer #pwaInstallBtn');
      await expect(install).toBeVisible();
      expect(await install.evaluate((el) => getComputedStyle(el).position)).toBe('static');

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const chat = page.locator('#chatFab');
      await expect(chat).toBeInViewport();
      await expect.poll(async () => {
        const last = await page.locator('body > footer > .container').boundingBox();
        const fab = await chat.boundingBox();
        return last.y + last.height <= fab.y;
      }).toBe(true);
    });
  }

  test('320 px and English: the parts of this layout stay on the screen', async ({ page }) => {
    await open(page, { viewport: { width: 320, height: 640 }, locale: 'en' });
    await page.locator('#skillRadarDetails > summary').click();
    await page.locator('#examDateCard > summary').click();
    expect(await stickingOut(page)).toEqual([]);
  });

  test('turning to a wide screen puts the sidebar back, and back again', async ({ page }) => {
    await open(page);
    const sidebarIsFirst = () => page.evaluate(() => Boolean(
      document.getElementById('sidePanel').compareDocumentPosition(document.getElementById('dailyHub')) & Node.DOCUMENT_POSITION_FOLLOWING));
    expect(await sidebarIsFirst()).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(sidebarIsFirst).toBe(true);
    await expect(page.locator('#examDateInput')).toBeVisible();
    await page.setViewportSize(PHONES[0]);
    await expect.poll(sidebarIsFirst).toBe(false);
    await expect(page.locator('#examDateInput')).toBeHidden();
  });

  test('the header shows the exam code and one line of the name; the full name stays readable', async ({ page }) => {
    await open(page); // SAP-C03: one of the longest names
    const title = page.locator('#siteTitle');
    await expect(title).toHaveText('AWS Certified Solutions Architect - Professional');
    await expect(page.getByRole('heading', { level: 1, name: /Solutions Architect - Professional/ })).toHaveCount(1);
    expect(await title.evaluate((el) => getComputedStyle(el, '::before').content)).toContain('SAP-C03');
    expect((await title.boundingBox()).height).toBeLessThan(50);

    await page.goto('/#beginner');
    await expect(title).toHaveText('初めてAWS認定を受験する');
    expect((await title.boundingBox()).height).toBeLessThan(50);
  });
});

test.describe('folds and shortcuts', () => {
  test('the exam date is set from the keyboard, and the closed card shows the countdown', async ({ page }) => {
    await open(page);
    const card = page.locator('#examDateCard');
    const summary = card.locator('summary');
    await expect(card).not.toHaveAttribute('open');
    await expect(summary).toContainText('SAP-C03');
    await expect(summary).toContainText('受験日を設定');

    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#examDateInput')).toBeVisible();
    await page.locator('#examDateInput').fill('2027-01-23');
    await page.locator('#examDateSaveBtn').click();
    await expect(summary).toContainText('あと30日');

    await summary.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#examDateInput')).toBeHidden();
    await expect(summary).toContainText('あと30日');
  });

  test('the skill chart is drawn at full size when it is opened', async ({ page }) => {
    const answer = (domainId, isCorrect) => ({
      examId: 'sap-c03', domainId, taskId: '', isCorrect, xpEarned: 5, question: `Q${domainId}`, choices: ['A. a', 'B. b'],
      correctIndex: 0, userAnswer: isCorrect ? 0 : 1, explanation: 'x', sessionId: 's', mode: 'quick5', answeredAt: '2026-12-23T03:00:00.000Z',
    });
    await open(page, { storage: { asn_quiz_history_v1: [answer(1, true), answer(2, true), answer(2, false)] } });
    const chart = page.locator('#skillRadarChart');
    await expect(chart).toBeHidden();
    await page.locator('#skillRadarDetails > summary').focus();
    await page.keyboard.press('Enter');
    await expect(chart).toBeVisible();

    await expect.poll(() => chart.evaluate((canvas) => {
      const r = canvas.getBoundingClientRect();
      if (r.width < 200 || r.height < 200 || !canvas.width || !canvas.height) return 'no size';
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return data.some((v, i) => i % 4 === 3 && v > 0) ? 'drawn' : 'blank';
    })).toBe('drawn');
    // The same numbers as text.
    const rows = page.locator('#skillRadarLegend li');
    await expect(rows.nth(0)).toContainText('100%');
    await expect(rows.nth(1)).toContainText('50%');
    await expect(rows.nth(2)).toContainText('-');

    await page.keyboard.press('Enter');
    await expect(chart).toBeHidden();
  });

  test("the daily hub's missions link goes to the missions card", async ({ page }) => {
    await open(page);
    await page.locator('#dhWaiting [data-dh-action="waiting-missions"]').click();
    await expect(page.locator('#missionsTitle')).toBeFocused();
    await expect(page.locator('#missionsTitle')).toBeInViewport();
    await expect(page.locator('#missionsList li').first()).toContainText('0/3');
  });

  test('the opt-in reminder is shown on the dashboard until it is closed', async ({ page }) => {
    await open(page, {
      storage: {
        asn_study_reminder: 'on',
        asn_study_state_v1: {
          schemaVersion: 2,
          profile: { name: 'testuser' },
          xp: {
            total: 100, week: { baseDay: '2026-12-23', baseIndex: 0, buckets: [40, 0, 0, 0, 0, 30, 30] }, // Wed 23, Tue 22, Mon 21,
            milestonesUnlocked: {}, lastUrlAwardedDay: {}, lastDailyFirstBonusDayByReason: {}, recentActions: [],
          },
        },
      },
    });
    await expect(page.locator('#streakNudge')).toBeVisible();
    await expect(page.locator('#streakNudgeText')).toContainText('3日連続');
    await page.locator('#streakNudgeCloseBtn').click();
    await expect(page.locator('#streakNudge')).toBeHidden();
  });

  for (const theme of ['light', 'dark']) {
    test(`button text has a contrast of at least 4.5:1 (${theme})`, async ({ page }) => {
      await open(page, { theme });
      await expect(page.locator('#dhStampBtn')).toBeVisible();
      const ratios = await page.evaluate(() => {
        const parse = (c) => c.match(/[\d.]+/g).map(Number);
        const lum = (rgb) => {
          const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        /** The background as painted: translucent layers over the first opaque one. */
        const backdrop = (el) => {
          if (!el) return [255, 255, 255];
          const [r, g, b, a = 1] = parse(getComputedStyle(el).backgroundColor);
          if (a === 1) return [r, g, b];
          return backdrop(el.parentElement).map((under, i) => [r, g, b][i] * a + under * (1 - a));
        };
        const ids = ['#dhStampBtn', '#dhStampBtnXp', '#dhNextStep', '#dhCalendarToggle', '#dashboardReviewBtn', '#examDateSaveBtn',
          '#examDateCountdown', '#openLeaderboardBtn', '#pwaInstallBtn', '.dash-badge', '.dash-mission__status'];
        return ids.map((selector) => {
          const el = document.querySelector(selector);
          const [hi, lo] = [lum(parse(getComputedStyle(el).color).slice(0, 3)), lum(backdrop(el))].sort((x, y) => y - x);
          return { selector, ratio: (hi + 0.05) / (lo + 0.05) };
        });
      });
      expect(ratios.filter((r) => r.ratio < 4.5)).toEqual([]);
    });
  }
});
