import { readdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// index.html loads Font Awesome Free 6.4.0. An icon that is not in it is drawn as a
// blinking "missing icon" mark, so a name from another edition must not slip in.
test('icons that Font Awesome Free 6.4.0 does not have are not used', () => {
  const html = read('index.html');
  expect(html).toContain('/font-awesome/6.4.0/');
  const notAvailable = {
    'fa-sparkles': 'Pro only: use fa-wand-magic-sparkles',
    'fa-x-twitter': 'added in 6.4.2',
  };
  const sources = ['index.html', ...readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`)];
  const found = sources.flatMap((file) => Object.keys(notAvailable)
    .filter((name) => new RegExp(`\\b${name}\\b(?!-)`).test(read(file)))
    .map((name) => `${file}: ${name} (${notAvailable[name]})`));
  expect(found).toEqual([]);
});
