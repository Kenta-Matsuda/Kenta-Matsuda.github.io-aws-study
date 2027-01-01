import { readFileSync, readdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { DOJO_CATALOG } from '../js/data/dojo-catalog.js';
import { DOJO_SCENARIOS, getDojoScenario } from '../js/data/dojo-scenarios.js';
import { buildCatalog } from '../scripts/sync-dojo-catalog.mjs';
import { listStaticModules } from '../scripts/sync-module-preload.mjs';
import {
  GENRES,
  PILLARS,
  collectTexts,
  countCombinations,
  enumerateSelections,
  findThreeStarSolutions,
  mixGenres,
  pickDailyScenario,
  shownOptions,
  simulate,
  validateScenario,
} from '../js/dojoEngine.js';
import {
  DOJO_STORAGE_KEY,
  DOJO_XP,
  applyDojoRun,
  emptyDojoProgress,
  getDojoOfTheDay,
  normalizeDojoProgress,
  summarizeDojo,
} from '../js/dojoProgress.js';

// Architecture Dojo (docs/issues/architecture-dojo.md).
// Part 1 checks the scenario data and the pure engine; part 2 drives the UI.

test.describe('architecture dojo: scenario data and engine', () => {
  test('there is at least one scenario and ids are unique', () => {
    expect(DOJO_SCENARIOS.length).toBeGreaterThan(0);
    const ids = DOJO_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(getDojoScenario(id)?.id).toBe(id);
    expect(getDojoScenario('no-such-scenario')).toBeNull();
  });

  test('the catalogue the app starts from matches the scenarios (node scripts/sync-dojo-catalog.mjs)', () => {
    expect(readFileSync('js/data/dojo-catalog.js', 'utf8')).toBe(buildCatalog());
    expect(DOJO_CATALOG.map((s) => s.id)).toEqual(DOJO_SCENARIOS.map((s) => s.id));
  });

  test('scenarios are loaded when they are opened, and are there offline', () => {
    const ids = DOJO_SCENARIOS.map((s) => s.id);
    expect(readdirSync('js/data/dojo').sort()).toEqual([...ids, 'shared'].map((id) => `${id}.js`).sort());
    const atStart = listStaticModules();
    expect(atStart).toContain('js/data/dojo-catalog.js');
    expect(atStart.filter((file) => file.startsWith('js/data/dojo/') || file === 'js/data/dojo-scenarios.js')).toEqual([]);
    const sw = readFileSync('sw.js', 'utf8');
    for (const id of [...ids, 'shared']) expect(sw, id).toContain(`'./js/data/dojo/${id}.js'`);
  });

  test('every genre has a few scenarios, not a wall of them', () => {
    for (const genre of GENRES) {
      const count = DOJO_CATALOG.filter((s) => s.genre === genre).length;
      expect(count, genre).toBeGreaterThanOrEqual(2);
      expect(count, `${genre}: split the genre`).toBeLessThanOrEqual(8);
    }
  });

  test('every scenario names the AWS page it is based on, and has its evidence on file', () => {
    const evidence = readFileSync('docs/issues/architecture-dojo-sources.md', 'utf8');
    for (const { id, source } of DOJO_SCENARIOS) {
      for (const locale of ['ja', 'en']) expect(source.url[locale], id).toMatch(/^https:\/\/(docs\.)?aws\.amazon\.com\/[^?#]+$/);
      // A case is an article on an AWS blog (some are only on the Japanese one) or a customer story.
      if (source.kind === 'case') expect(source.url.en, id).toMatch(/aws\.amazon\.com\/(jp\/)?(blogs|solutions\/case-studies)\//);
      expect(evidence, id).toContain(`\`${id}\``);
    }
    expect(DOJO_SCENARIOS.filter((s) => s.source.kind === 'case').length).toBeGreaterThan(0);
  });

  test('the place of an option in the list does not give the answer away', () => {
    const places = {};
    for (const scenario of DOJO_SCENARIOS) {
      for (const slot of scenario.slots) {
        const shown = shownOptions(scenario, slot);
        expect(shown.map((o) => o.id).sort()).toEqual(slot.options.map((o) => o.id).sort());
        expect(shownOptions(scenario, slot)).toEqual(shown);
        const place = shown.findIndex((o) => o.id === scenario.solution[slot.id]);
        places[place] = (places[place] || 0) + 1;
      }
    }
    const total = Object.values(places).reduce((a, b) => a + b, 0);
    for (const count of Object.values(places)) expect(count / total).toBeLessThan(0.5);
  });

  for (const scenario of DOJO_SCENARIOS) {
    test.describe(`scenario ${scenario.id}`, () => {
      test('passes validation (ids, attributes, rules, deep simulation of every combination)', () => {
        expect(validateScenario(scenario)).toEqual([]);
      });

      test('has at least one three-star solution, and the model answer is one of them', () => {
        const solutions = findThreeStarSolutions(scenario);
        expect(solutions.length).toBeGreaterThan(0);
        expect(solutions).toContainEqual(scenario.solution);
        // Not every design may win: the scenario has to discriminate.
        expect(solutions.length).toBeLessThan(countCombinations(scenario));
      });

      test('every documented tempting-wrong choice fails the requirement it names, with an explanation', () => {
        expect(scenario.traps.length).toBeGreaterThan(0);
        for (const trap of scenario.traps) {
          const result = simulate(scenario, { ...scenario.solution, ...trap.pick });
          const name = JSON.stringify(trap.pick);
          expect(result.complete, name).toBe(true);
          expect(result.stars, name).toBeLessThan(3);
          const req = result.requirements.find((r) => r.id === trap.fails);
          expect(req, name).toBeTruthy();
          expect(req.passed, name).toBe(false);
          expect(req.explained, name).toBe(true);
          expect(req.summary.ja.length, name).toBeGreaterThan(0);
          expect(req.summary.en.length, name).toBeGreaterThan(0);
          // Simulation checks are traced to the rule (and the slot) that caused the failure.
          const kinds = req.details.map((d) => d.kind);
          if (kinds.includes('flow') || kinds.includes('verdict')) {
            expect(req.why?.ja, name).toBeTruthy();
            expect(req.why?.en, name).toBeTruthy();
            expect(Object.keys(trap.pick), name).toContain(req.culprit);
          }
        }
      });

      test('simulate is deterministic and every score stays in bounds', () => {
        for (const selections of enumerateSelections(scenario)) {
          const a = simulate(scenario, selections);
          const b = simulate(scenario, { ...selections });
          expect(JSON.stringify(a)).toBe(JSON.stringify(b));
          expect(a.complete).toBe(true);
          expect([1, 2, 3]).toContain(a.stars);
          expect(a.score).toBeGreaterThanOrEqual(0);
          expect(a.score).toBeLessThanOrEqual(100);
          for (const [pillar, value] of Object.entries(a.pillars)) {
            expect(PILLARS).toContain(pillar);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);
          }
          expect(a.totals.served + a.totals.failed).toBe(a.totals.requests);
          expect(a.totals.blocked + a.totals.breached).toBe(a.totals.hostile);
          for (const value of Object.values(a.totals)) {
            expect(Number.isInteger(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
          }
          expect(a.requirements.length).toBe(scenario.requirements.length);
          const failed = a.requirements.filter((r) => !r.passed).length;
          expect(a.stars).toBe(failed === 0 ? 3 : failed === 1 ? 2 : 1);
          // The timeline: a baseline, then an impact and a settled phase per event.
          expect(a.phases.map((p) => p.id)).toEqual(['baseline', ...scenario.events.flatMap((e) => [`${e.id}:impact`, `${e.id}:settled`])]);
        }
      });

      test('an incomplete design is not simulated', () => {
        const result = simulate(scenario, {});
        expect(result.complete).toBe(false);
        expect(result.missing).toEqual(scenario.slots.map((s) => s.id));
      });

      test('all text has both Japanese and English, and links point at AWS documentation', () => {
        const texts = collectTexts(scenario);
        expect(texts.length).toBeGreaterThan(20);
        for (const { path, text } of texts) {
          expect(typeof text.ja, path).toBe('string');
          expect(typeof text.en, path).toBe('string');
          expect(text.ja.trim().length, path).toBeGreaterThan(0);
          expect(text.en.trim().length, path).toBeGreaterThan(0);
        }
        expect(scenario.learnMore.length).toBeGreaterThanOrEqual(2);
        expect(scenario.learnMore.length).toBeLessThanOrEqual(4);
        for (const link of scenario.learnMore) {
          expect(link.url.en).toMatch(/^https:\/\/docs\.aws\.amazon\.com\//);
          expect(link.url.ja).toMatch(/^https:\/\/docs\.aws\.amazon\.com\/ja_jp\//);
        }
        // Cost is a relative index: no currency anywhere in the scenario text.
        // 「ドル」 inside another katakana word (アイドル = idle) is not a currency.
        for (const { path, text } of texts) {
          expect(`${text.ja} ${text.en}`, path).not.toMatch(/[$¥]|USD|(?<![ァ-ヶー])ドル|円\b/);
        }
      });
    });
  }

  test('the scenario of the day is deterministic by local date and rotates', () => {
    const morning = new Date(2026, 11, 25, 9, 0, 0);
    const night = new Date(2026, 11, 25, 23, 59, 0);
    expect(getDojoOfTheDay(morning)?.id).toBeTruthy();
    expect(getDojoOfTheDay(morning).id).toBe(getDojoOfTheDay(night).id);
    expect(DOJO_SCENARIOS.map((s) => s.id)).toContain(getDojoOfTheDay(morning).id);

    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const day = (n) => pickDailyScenario(list, new Date(2026, 0, 1 + n, 12)).id;
    expect(day(0)).not.toBe(day(1));
    expect(day(1)).not.toBe(day(2));
    expect(day(0)).toBe(day(3));
    expect(new Set([day(0), day(1), day(2)]).size).toBe(3);
    expect(pickDailyScenario([], morning)).toBeNull();

    // One round brings every scenario once, and neighbouring days bring different genres.
    const round = DOJO_CATALOG.map((_, n) => getDojoOfTheDay(new Date(2027, 0, 1 + n, 12)));
    expect(new Set(round.map((s) => s.id)).size).toBe(DOJO_CATALOG.length);
    const repeats = round.filter((s, n) => n > 0 && s.genre === round[n - 1].genre).length;
    expect(repeats).toBeLessThanOrEqual(2);
    expect(mixGenres([{ id: 'a', genre: 'x' }, { id: 'b', genre: 'x' }, { id: 'c', genre: 'y' }]).map((s) => s.id)).toEqual(['a', 'c', 'b']);
  });

  test('rewards: first clear, new stars, daily bonus and a capped replay amount', () => {
    const now = new Date(2026, 11, 25, 10, 0, 0);
    let { progress, reward } = applyDojoRun(emptyDojoProgress(), { scenarioId: 'ha-web', stars: 1, score: 40, now });
    expect(reward).toMatchObject({ firstClear: true, newStars: 1, daily: false, replay: false, bestStars: 1 });
    expect(reward.xp).toBe(DOJO_XP.firstClear + DOJO_XP.perStar);

    ({ progress, reward } = applyDojoRun(progress, { scenarioId: 'ha-web', stars: 3, score: 100, featuredId: 'ha-web', now }));
    expect(reward).toMatchObject({ firstClear: false, newStars: 2, daily: true, bestStars: 3 });
    expect(reward.xp).toBe(2 * DOJO_XP.perStar + DOJO_XP.daily);

    // Nothing new to earn: a small amount, a few times per day, then nothing.
    for (let i = 0; i < DOJO_XP.replayRunsPerDay; i += 1) {
      ({ progress, reward } = applyDojoRun(progress, { scenarioId: 'ha-web', stars: 2, score: 60, featuredId: 'ha-web', now }));
      expect(reward.xp).toBe(DOJO_XP.replay);
      expect(reward.replay).toBe(true);
    }
    ({ progress, reward } = applyDojoRun(progress, { scenarioId: 'ha-web', stars: 3, score: 100, featuredId: 'ha-web', now }));
    expect(reward.xp).toBe(0);
    // The best result is kept even after a worse run.
    expect(progress.scenarios['ha-web']).toMatchObject({ stars: 3, score: 100, runs: DOJO_XP.replayRunsPerDay + 3 });

    // A new day resets the daily counters, not the stars.
    const tomorrow = new Date(2026, 11, 26, 8, 0, 0);
    ({ progress, reward } = applyDojoRun(progress, { scenarioId: 'ha-web', stars: 3, featuredId: 'ha-web', now: tomorrow }));
    expect(reward).toMatchObject({ daily: true, newStars: 0 });
    expect(reward.xp).toBe(DOJO_XP.daily);

    expect(summarizeDojo(progress)).toMatchObject({ total: DOJO_SCENARIOS.length, played: 1, mastered: 1, stars: 3 });
    // Garbage in storage never breaks the feature.
    expect(normalizeDojoProgress('nonsense')).toEqual(emptyDojoProgress());
    expect(normalizeDojoProgress({ scenarios: { x: { stars: 99, runs: 2 } } }).scenarios.x.stars).toBe(3);
    expect(DOJO_STORAGE_KEY).toBe('asn_dojo_v1');
  });
});

// ─────────────────────────────────────────────────────────────
// Browser
// ─────────────────────────────────────────────────────────────

const SCENARIO = 'ha-web';
const MODEL = { compute: 'asg-multi-az', session: 'dynamodb', data: 'rds-multi-az' };
const WEAK = { compute: 'one-big', session: 'local', data: 'rds-single' };

function seed(page, { theme = 'light', locale = 'ja' } = {}) {
  return page.addInitScript(([loc, th]) => {
    localStorage.setItem('asn_locale', loc);
    localStorage.setItem('asn_theme', th);
    if (!localStorage.getItem('asn_study_state_v1')) {
      localStorage.setItem('asn_study_state_v1', JSON.stringify({
        schemaVersion: 2,
        profile: { name: 'testuser' },
        xp: { total: 0, history: [], weekRing: [] },
        quizHistory: [],
      }));
    }
  }, [locale, theme]);
}

async function boot(page, query = '') {
  await page.goto(`/${query}#clf`);
  await page.waitForSelector('#dojoEntryBtn', { state: 'attached' }); // phones show the daily hub's shortcut instead
  // The app wires its handlers at the end of boot; clicking earlier does nothing.
  await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 90000 });
}

async function openScenario(page) {
  await page.click('#dojoEntryBtn');
  await page.waitForSelector('.dojo-picker');
  await page.click(`.dojo-cards [data-dojo-action="pick-scenario"][data-id="${SCENARIO}"]`);
  await page.waitForSelector('.dojo-play');
}

async function chooseByPointer(page, slot, option) {
  await page.click(`.dojo-pick[data-slot="${slot}"]`);
  await page.click(`.dojo-option[data-option="${option}"]`);
  await expect(page.locator(`.dojo-pick[data-slot="${slot}"]`)).toHaveClass(/is-set/);
}

async function chooseByKeyboard(page, slot, option) {
  await page.focus(`.dojo-node[data-slot="${slot}"][tabindex="0"]`);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dojo-option');
  for (let i = 0; i < 6; i += 1) {
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-option') || '');
    if (focused === option) break;
    await page.keyboard.press('ArrowDown');
  }
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-option'))).toBe(option);
  await page.keyboard.press('Enter');
  await expect(page.locator(`.dojo-pick[data-slot="${slot}"]`)).toHaveClass(/is-set/);
}

const pickerCards = (page) => page.locator('.dojo-cards [data-dojo-action="pick-scenario"]');
const cardIds = (page) => pickerCards(page).evaluateAll((els) => els.map((el) => el.getAttribute('data-id')));

const digits = (text) => Number(String(text || '').replace(/[^\d]/g, ''));

test.describe('architecture dojo: UI', () => {
  test.describe.configure({ timeout: 180000 });

  test('entry card opens the dojo; a weak design chosen by keyboard and pointer fails with explanations', async ({ page }) => {
    await seed(page);
    await boot(page, '?dojoSpeed=40');
    await expect(page.locator('#dojoEntry')).toBeVisible();
    await expect(page.locator('#dojoEntry')).not.toContainText('dojo.');

    await openScenario(page);
    await expect(page.locator('#dojoModal')).not.toContainText('dojo.');
    // The start button stays disabled until every slot has a choice.
    await expect(page.locator('.dojo-start')).toBeDisabled();
    await chooseByKeyboard(page, 'compute', WEAK.compute);
    await chooseByPointer(page, 'session', WEAK.session);
    await chooseByPointer(page, 'data', WEAK.data);
    await expect(page.locator('.dojo-start')).toBeEnabled();

    await page.click('.dojo-start');
    await page.waitForSelector('.dojo-debrief', { timeout: 60000 });
    await expect(page.locator('.dojo-debrief')).toHaveAttribute('data-stars', '1');
    await expect(page.locator('.dojo-result-req[data-req="az"]')).toHaveAttribute('data-status', 'fail');
    await expect(page.locator('.dojo-result-req[data-req="session"]')).toHaveAttribute('data-status', 'fail');
    // One large instance is sized for the peak, so the surge itself is survived.
    await expect(page.locator('.dojo-result-req[data-req="spike"]')).toHaveAttribute('data-status', 'pass');
    await expect(page.locator('[data-total="failed"]')).toHaveText(/[1-9]/, { timeout: 15000 });
    // No share prompt below three stars; the model answer is offered on request.
    await expect(page.locator('[data-dojo-action="share"]')).toHaveCount(0);
    await expect(page.locator('[data-dojo-action="toggle-model"]')).toBeVisible();
    await expect(page.locator('#dojoModal')).not.toContainText('dojo.');

    // Escape closes the modal and returns to the page.
    await page.keyboard.press('Escape');
    await expect(page.locator('#dojoModal')).toBeHidden();
  });

  test('the model answer shows the event banner and live counters, earns three stars and persists', async ({ page }) => {
    await seed(page);
    await boot(page, '?dojoSpeed=5');
    await openScenario(page);
    for (const [slot, option] of Object.entries(MODEL)) await chooseByPointer(page, slot, option);

    await page.evaluate(() => {
      window.__dojoShare = [];
      window.addEventListener('asn:share-request', (e) => window.__dojoShare.push(e.detail));
    });
    await page.click('.dojo-start');
    await page.waitForSelector('.dojo-banner.is-event[data-event="az-down"]', { timeout: 60000 });
    await expect(page.locator('.dojo-banner.is-event')).toContainText('AZ-a');
    expect(digits(await page.locator('[data-count="served"]').textContent())).toBeGreaterThan(0);
    expect(await page.locator('.dojo-zone[data-zone="az-a"]').count()).toBeGreaterThan(0);

    await page.waitForSelector('.dojo-debrief', { timeout: 60000 });
    await expect(page.locator('.dojo-debrief')).toHaveAttribute('data-stars', '3');
    for (const req of ['az', 'spike', 'session', 'cost']) {
      await expect(page.locator(`.dojo-result-req[data-req="${req}"]`)).toHaveAttribute('data-status', 'pass');
    }
    await expect(page.locator('[data-total="served"]')).toHaveText(/[1-9]/, { timeout: 15000 });
    await expect(page.locator('.dojo-debrief a[href^="https://docs.aws.amazon.com/"]').first()).toBeVisible();

    // Three stars offer sharing through the shared event contract.
    await page.click('[data-dojo-action="share"]');
    const shared = await page.evaluate(() => window.__dojoShare);
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({ type: 'result', data: { kind: 'dojo', stars: 3 } });
    expect(shared[0].data.scenarioTitle.length).toBeGreaterThan(0);

    // Progress and XP survive a reload.
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), DOJO_STORAGE_KEY);
    expect(stored.scenarios[SCENARIO]).toMatchObject({ stars: 3, runs: 1 });
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('asn_study_state_v1')).xp.total), { timeout: 15000 }).toBeGreaterThan(0);
    await page.reload();
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 90000 });
    const again = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), DOJO_STORAGE_KEY);
    expect(again.scenarios[SCENARIO].stars).toBe(3);
    await page.click('#dojoEntryBtn');
    await page.waitForSelector('.dojo-picker');
    // A scenario with three stars gives way to those left to play.
    expect(await cardIds(page)).not.toContain(SCENARIO);
    await page.click('.dojo-more');
    expect((await cardIds(page)).at(-1)).toBe(SCENARIO);
  });

  test('the picker lists one genre at a time and comes back to it', async ({ page }) => {
    await seed(page);
    await boot(page);
    await page.click('#dojoEntryBtn');
    await expect(page.locator('.dojo-genre')).toHaveCount(GENRES.length);
    for (const genre of GENRES) {
      await page.click(`.dojo-genre[data-genre="${genre}"]`);
      await expect(page.locator('.dojo-genre[aria-pressed="true"]')).toHaveAttribute('data-genre', genre);
      const ids = DOJO_SCENARIOS.filter((s) => s.genre === genre).map((s) => s.id);
      const first = await cardIds(page);
      expect(first.length, genre).toBe(Math.min(4, ids.length));
      if (ids.length > 4) {
        await expect(page.locator('.dojo-more')).toHaveText(`ほかの ${ids.length - 4} 問も見る`);
        await page.click('.dojo-more');
        await expect(pickerCards(page).nth(4)).toBeFocused();
      }
      await expect(page.locator('.dojo-more')).toHaveCount(0);
      const all = await cardIds(page);
      expect(all.slice(0, 4)).toEqual(first);
      expect([...all].sort()).toEqual([...ids].sort());
    }
    await expect(page.locator('#dojoModal')).not.toContainText('dojo.');

    // The list says what kind of source a scenario has; the title of the article would give the answer away.
    await page.click('.dojo-genre[data-genre="security"]');
    await expect(pickerCards(page).filter({ hasText: 'AWS ブログの事例' })).toHaveCount(DOJO_SCENARIOS.filter((s) => s.genre === 'security' && s.source.kind === 'case').length);
    await expect(page.locator('.dojo-picker')).not.toContainText('AWS WAF');

    await page.click('.dojo-cards [data-id="ddos-flood"]');
    await page.waitForSelector('.dojo-play');
    await expect(page.locator('#dojoTitle')).toBeFocused();
    await page.click('[data-dojo-action="back"]');
    await expect(page.locator('.dojo-genre[aria-pressed="true"]')).toHaveAttribute('data-genre', 'security');
  });

  test('a link opens its scenario, and the result names the source', async ({ page }) => {
    const scenario = getDojoScenario('dr-region');
    await seed(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#dojo=dr-region');
    await page.waitForSelector('.dojo-play', { timeout: 90000 });
    await expect(page.locator('#dojoTitle')).toHaveText(scenario.title.ja);
    await expect(page.locator('.dojo-play')).not.toContainText(scenario.source.title.ja);
    for (const [slot, option] of Object.entries(scenario.solution)) await chooseByPointer(page, slot, option);
    await page.click('.dojo-start');
    await expect(page.locator('.dojo-debrief')).toHaveAttribute('data-stars', '3');
    const source = page.locator('.dojo-block--source');
    await expect(source.locator('a')).toHaveAttribute('href', scenario.source.url.ja);
    await expect(source).toContainText(scenario.source.title.ja);
    await expect(source).toContainText(scenario.source.note.ja);
  });

  test('reduced motion goes straight to a static result', async ({ page }) => {
    await seed(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await openScenario(page);
    for (const [slot, option] of Object.entries(MODEL)) await chooseByPointer(page, slot, option);
    await page.click('.dojo-start');
    await page.waitForSelector('.dojo-debrief', { timeout: 20000 });
    await expect(page.locator('.dojo-debrief')).toHaveAttribute('data-static', 'true');
    await expect(page.locator('.dojo-debrief')).toHaveAttribute('data-stars', '3');
    await expect(page.locator('[data-dojo-action="skip"]')).toHaveCount(0);
  });

  test('fits a 360 px phone without horizontal scrolling, in dark mode', async ({ page }) => {
    await seed(page, { theme: 'dark' });
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, '?dojoSpeed=40');
    const overflow = () => page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      win: window.innerWidth,
      body: document.querySelector('.dojo-body')?.scrollWidth ?? 0,
      bodyClient: document.querySelector('.dojo-body')?.clientWidth ?? 0,
    }));

    await expect(page.locator('#dojoEntry')).toBeHidden();
    await page.click('#dhQuickDojo');
    await page.waitForSelector('.dojo-picker');
    let o = await overflow();
    expect(o.doc).toBeLessThanOrEqual(o.win);
    expect(o.body).toBeLessThanOrEqual(o.bodyClient);

    for (const genre of GENRES) {
      await page.click(`.dojo-genre[data-genre="${genre}"]`);
      o = await overflow();
      expect(o.body, genre).toBeLessThanOrEqual(o.bodyClient);
    }
    await page.click('.dojo-genre[data-genre="web"]');

    await page.click(`.dojo-cards [data-dojo-action="pick-scenario"][data-id="${SCENARIO}"]`);
    await page.waitForSelector('.dojo-play');
    o = await overflow();
    expect(o.doc).toBeLessThanOrEqual(o.win);
    expect(o.body).toBeLessThanOrEqual(o.bodyClient);

    // Dark mode sanity: the dialog surface is dark and a screenshot renders.
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
    const rgb = await page.evaluate(() => getComputedStyle(document.querySelector('.dojo-body')).backgroundColor);
    const [r, g, b] = rgb.match(/\d+/g).map(Number);
    expect((r + g + b) / 3).toBeLessThan(90);
    const shot = await page.screenshot();
    expect(shot.length).toBeGreaterThan(5000);

    // On a phone the diagram itself is the control: tap a slot, pick from the bottom sheet.
    for (const [slot, option] of Object.entries(WEAK)) {
      await page.click(`.dojo-node[data-slot="${slot}"][tabindex="0"]`);
      await page.click(`.dojo-option[data-option="${option}"]`);
    }
    await page.click('.dojo-start');
    await page.waitForSelector('.dojo-debrief', { timeout: 60000 });
    o = await overflow();
    expect(o.doc).toBeLessThanOrEqual(o.win);
    expect(o.body).toBeLessThanOrEqual(o.bodyClient);
  });
});

test.describe('architecture dojo: UI without the network', () => {
  // The service worker would answer from its cache, out of reach of page.route().
  test.use({ serviceWorkers: 'block' });
  test.describe.configure({ timeout: 180000 });

  test('a scenario that cannot be loaded is reported, and the list stays usable', async ({ page }) => {
    await seed(page);
    await boot(page);
    await page.route('**/js/data/dojo/ha-web.js', (route) => route.abort());
    await page.click('#dojoEntryBtn');
    await page.click(`.dojo-cards [data-id="${SCENARIO}"]`);
    await expect(page.locator('.dojo-picker__error')).toBeVisible();
    await expect(page.locator('.dojo-play')).toHaveCount(0);
    await page.click('.dojo-cards [data-id="static-global"]');
    await page.waitForSelector('.dojo-play');
  });
});
