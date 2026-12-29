import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * Static guard: every translation key the app references literally must exist
 * in BOTH shipped dictionaries (js/locales/ja.json and en.json).
 *
 * Why: `t()` returns the key itself when a translation is missing, so a key
 * that drifts from the dictionary shows up on screen as raw text. That is how
 * the exam-date panel came to display "examDate.title" / "examDate.empty": the
 * `examDate` block sat under `dashboard` in both locale files while index.html
 * and js/ui.js referenced it as a top-level `examDate.*` key. The existing
 * mirror test (tests/locale-registry.spec.mjs) only compares ja and en with
 * each other, so a key missing from both passed unnoticed.
 *
 * This spec needs no browser. It scans:
 *   - `t('a.b')` / `t("a.b")` calls with a literal key in index.html and js/*.js
 *   - `data-i18n`, `data-i18n-placeholder`, `data-i18n-title`,
 *     `data-i18n-aria` and `data-i18n-tmpl` attributes in index.html and js/*.js
 * Keys built at runtime (template literals, concatenation) cannot be found by a
 * scan; the families we know of are listed in DYNAMIC_KEY_FAMILIES below.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const LOCALES = { ja: readJson('js/locales/ja.json'), en: readJson('js/locales/en.json') };

function resolveKey(dict, key) {
  let node = dict;
  for (const part of key.split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

const KEY_PATTERNS = [
  /\bt\(\s*'([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)'/g,
  /\bt\(\s*"([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)"/g,
  /data-i18n(?:-placeholder|-title|-aria|-tmpl)?="([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)"/g,
];

function sourceFiles() {
  const jsFiles = readdirSync(join(ROOT, 'js'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => `js/${name}`);
  return ['index.html', ...jsFiles];
}

/** @returns {Map<string, Set<string>>} key -> files that reference it */
function collectReferencedKeys() {
  const found = new Map();
  for (const rel of sourceFiles()) {
    const source = readFileSync(join(ROOT, rel), 'utf8');
    for (const pattern of KEY_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(source))) {
        const key = match[1];
        if (!found.has(key)) found.set(key, new Set());
        found.get(key).add(rel);
      }
    }
  }
  return found;
}

// Key families assembled at runtime. Each entry lists the concrete keys the
// code can produce, so a renamed or mis-nested family still fails here.
const DYNAMIC_KEY_FAMILIES = {
  // js/examSchedule.js messageKeyForStage(): `examDate.stage.${stage}`
  'examDate.stage': ['far', 'soon', 'imminent', 'today', 'past'],
};

test.describe('i18n key coverage (static)', () => {
  test('the scan finds the keys it is meant to guard', () => {
    const keys = collectReferencedKeys();
    // A broken regex would make the next test pass vacuously.
    expect(keys.size).toBeGreaterThan(200);
    expect(keys.has('examDate.title')).toBe(true);
    expect(keys.has('examDate.empty')).toBe(true);
  });

  test('every literal key referenced in index.html and js/*.js exists in ja and en', () => {
    const missing = [];
    for (const [key, files] of collectReferencedKeys()) {
      for (const [locale, dict] of Object.entries(LOCALES)) {
        if (resolveKey(dict, key) === undefined) {
          missing.push(`${locale}: ${key} (used in ${[...files].join(', ')})`);
        }
      }
    }
    expect(missing, `Missing translations:\n${missing.join('\n')}`).toEqual([]);
  });

  test('runtime-assembled key families exist in ja and en', () => {
    const missing = [];
    for (const [prefix, leaves] of Object.entries(DYNAMIC_KEY_FAMILIES)) {
      for (const leaf of leaves) {
        const key = `${prefix}.${leaf}`;
        for (const [locale, dict] of Object.entries(LOCALES)) {
          if (resolveKey(dict, key) === undefined) missing.push(`${locale}: ${key}`);
        }
      }
    }
    expect(missing, `Missing translations:\n${missing.join('\n')}`).toEqual([]);
  });
});

test.describe('exam date panel renders translated text', () => {
  for (const locale of ['ja', 'en']) {
    test(`no raw examDate.* key is shown (${locale})`, async ({ page }) => {
      await page.addInitScript((lang) => {
        localStorage.setItem('asn_locale', lang);
        localStorage.setItem(
          'asn_study_state_v1',
          JSON.stringify({
            schemaVersion: 2,
            profile: { name: 'testuser' },
            xp: { total: 0, history: [], weekRing: [] },
            quizHistory: [],
          }),
        );
      }, locale);
      await page.goto('/#clf');
      await page.waitForSelector('#examDatePanelTitle', { state: 'attached' });

      const expected = LOCALES[locale].examDate;
      await expect(page.locator('#examDateMessage')).toHaveText(expected.empty);
      await expect(page.locator('#examDateSaveBtn')).toHaveText(expected.save);
      await expect(page.locator('#examDatePanelTitle')).not.toContainText('examDate.');
      await expect(page.locator('#examDatePanelTitle')).toContainText('CLF-C02');
    });
  }
});
