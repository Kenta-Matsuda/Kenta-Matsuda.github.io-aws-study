import { readdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// index.html loads Font Awesome Free 6.4.0. An icon that is not in it is drawn as a
// blinking "missing icon" mark, so a name from another edition must not slip in.
test('icons that Font Awesome Free 6.4.0 does not have are not used', () => {
  expect(read('assets/vendor/fontawesome/fontawesome.min.css')).toContain('Font Awesome Free 6.4.0');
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

// The icons are a font served from this site. A name that is not in the stylesheet draws nothing.
test('every icon used is in the vendored stylesheet', () => {
  const css = read('assets/vendor/fontawesome/fontawesome.min.css');
  const files = ['index.html', ...readdirSync(new URL('../js/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`)];
  const missing = new Set(files.flatMap((file) => [...read(file).matchAll(/(?<![\w/])fa-[a-z0-9-]*[a-z0-9]\b/g)].map(([name]) => name))
    .filter((name) => !css.includes(`.${name}:before`) && !css.includes(`.${name}{`) && !css.includes(`.${name},`)));
  expect([...missing]).toEqual([]);
  expect(read('index.html')).not.toMatch(/cdnjs|fonts\.googleapis/);
});
