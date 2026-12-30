/**
 * The mascot's wardrobe (js/wardrobe.js, js/mascotItems.js, docs/issues/mascot-wardrobe.md, #337).
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { MASCOT_MOODS, mascotImageSrc, mascotSvg } from '../js/mascot.js';
import { loadMascotLook } from '../js/mascotColor.js';
import { MASCOT_BOOK_COLORS, MASCOT_ITEMS, MASCOT_SLOTS, mascotLookKey, normalizeMascotLook } from '../js/mascotItems.js';
import { toggleItem } from '../js/wardrobe.js';

const ITEM_IDS = Object.keys(MASCOT_ITEMS);

test.describe('items and looks', () => {
  test('every item has a place, a price and a name in both languages', () => {
    expect(ITEM_IDS).toHaveLength(12);
    for (const code of ['ja', 'en']) {
      const { wardrobe } = JSON.parse(readFileSync(new URL(`../js/locales/${code}.json`, import.meta.url), 'utf8'));
      expect(Object.keys(wardrobe.items).sort()).toEqual([...ITEM_IDS].sort());
      expect(Object.keys(wardrobe.books).sort()).toEqual(['auto', ...Object.keys(MASCOT_BOOK_COLORS)].sort());
    }
    for (const [id, item] of Object.entries(MASCOT_ITEMS)) {
      expect(MASCOT_SLOTS, id).toContain(item.slot);
      expect(item.price, id).toBeGreaterThan(0);
    }
  });

  test('one item per place; unknown and not owned ones are dropped', () => {
    const plain = normalizeMascotLook(null);
    expect(plain).toEqual({ book: '', items: [] });
    expect(mascotLookKey(plain)).toBe('');
    expect(normalizeMascotLook({ book: 'toString', items: ['constructor', 'crown', 'clover', 'cape'] }))
      .toEqual({ book: '', items: ['clover', 'cape'] });
    const withScarf = toggleItem(plain, 'scarf');
    expect(toggleItem(withScarf, 'medal').items).toEqual(['medal']);
    expect(toggleItem(withScarf, 'scarf').items).toEqual([]);

    const storage = { getItem: () => JSON.stringify({ book: 'red', items: ['crown', 'cape'] }) };
    expect(loadMascotLook(storage, ['cape'])).toEqual({ book: 'red', items: ['cape'] });
    expect(loadMascotLook({ getItem: () => '{broken' }, [])).toEqual(plain);
  });

  test('items are drawn in every mood without colliding with the props of the mood', () => {
    for (const mood of MASCOT_MOODS) {
      for (const id of ITEM_IDS) expect(mascotSvg(mood, 'sky', { items: [id] }), `${mood} ${id}`).not.toContain('undefined');
    }
    const glasses = MASCOT_ITEMS.glasses.draw();
    expect(mascotSvg('idle', 'sky', { items: ['glasses'] })).toContain(glasses);
    expect(mascotSvg('study', 'sky', { items: ['glasses'] })).not.toContain(glasses);
    expect(mascotSvg('idle', 'sky', { book: 'green' })).toContain(MASCOT_BOOK_COLORS.green);
    // The plain look is still the file.
    expect(mascotImageSrc('idle')).toMatch(/mascot-idle\.svg$/);
    expect(mascotImageSrc('idle', 'sky', undefined, { items: ['cape'] })).toMatch(/^data:image/);
  });
});

test.describe('exchanging XP', () => {
  test.describe.configure({ timeout: 90_000 });

  test('try on, exchange and wear; the cumulative XP and the title stay (320 px)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() => {
      localStorage.setItem('asn_locale', 'ja');
      if (localStorage.getItem('asn_study_state_v1')) return;
      localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: 'test' }, xp: { total: 350 } }));
    });
    await page.goto('/#saa');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await expect(page.locator('#xpBalance')).toHaveText('350 XP');
    const title = await page.locator('#xpTitleBadge').textContent();

    await page.locator('#xpDashboard [data-open-wardrobe]').click();
    const dialog = page.getByRole('dialog', { name: 'ナビ丸の着せ替え' });
    await expect(dialog).toBeVisible();
    for (const box of await dialog.locator('.wardrobe-item, .mascot-picker__color').evaluateAll((els) => els.map((el) => {
      const { left, right, height } = el.getBoundingClientRect();
      return { left, right, height };
    }))) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(320);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    const item = (id) => dialog.locator(`[data-item="${id}"]`);
    const exchange = dialog.locator('#wardrobeExchange');
    // Too expensive: it can be tried on, not taken.
    await item('cape').click();
    await expect(item('cape')).toHaveAttribute('aria-pressed', 'true');
    await expect(exchange).toBeDisabled();
    await expect(exchange).toHaveText('あと 3,650 XP で交換できます');

    await item('clover').click();
    await expect(item('cape')).toHaveAttribute('aria-pressed', 'false');
    await expect(exchange).toHaveText('四つ葉を 100 XP で交換');
    await exchange.click();
    await expect(exchange).toBeHidden();
    await expect(dialog.locator('#wardrobeStatus')).toHaveText('四つ葉を手に入れました！');
    await expect(item('clover')).toBeFocused();
    await expect(item('clover')).toHaveAttribute('data-owned', 'true');
    await expect(dialog.locator('#wardrobeBalance')).toHaveText('250 XP');

    await dialog.getByRole('radio', { name: '緑' }).check();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#xpBalance')).toHaveText('250 XP');
    await expect(page.locator('#xpTotal')).toHaveText('350');
    await expect(page.locator('#xpTitleBadge')).toHaveText(title);

    // It is worn everywhere, and still after a reload.
    await page.reload();
    await page.waitForFunction(() => window.__APP_READY__ === true);
    const key = await page.locator('#highlightMascot').getAttribute('data-mascot-key');
    expect(key).toContain('green:clover');
    await expect(page.locator('#dhMascotImg')).toHaveAttribute('src', /^data:image/);

    // Once owned, a press takes it off and puts it on.
    await page.locator('#xpDashboard [data-open-wardrobe]').click();
    await item('clover').click();
    await expect(item('clover')).toHaveAttribute('aria-pressed', 'false');
    await expect(dialog.locator('#wardrobeBalance')).toHaveText('250 XP');
  });

  test('an item is exchanged once, and only with enough XP', async ({ page }) => {
    await page.goto('/#home');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    const result = await page.evaluate(async () => {
      const storage = await import('/js/storage.js');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: '' }, xp: { total: 250 } }));
      const first = storage.exchangeXpForItem('clover', 100);
      const again = storage.exchangeXpForItem('clover', 100);
      const tooMuch = storage.exchangeXpForItem('cape', 4000);
      storage.addXp({ amount: 10, reason: 'mission' });
      return { first, again, tooMuch, owned: storage.getOwnedItemIds(), summary: storage.getXpSummary() };
    });
    expect(result.first).toEqual({ bought: true, balanceXp: 150 });
    expect(result.again.bought).toBe(false);
    expect(result.tooMuch.bought).toBe(false);
    expect(result.owned).toEqual(['clover']);
    expect(result.summary).toMatchObject({ totalXp: 260, balanceXp: 160 });
  });

  test('the home page opens it too', async ({ page }) => {
    await page.goto('/#home');
    await page.waitForFunction(() => window.__APP_READY__ === true);
    await page.locator('#homeHero [data-open-wardrobe]').click();
    await expect(page.locator('#wardrobeModal')).toBeVisible();
  });
});
