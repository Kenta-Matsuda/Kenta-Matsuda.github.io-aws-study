#!/usr/bin/env node
/**
 * assets/tailwind.css を作る（画面で使っている Tailwind のクラスだけを書き出す）。
 *
 *   npm install                            # 初回だけ（tailwindcss 3.4.17）
 *   node scripts/build-tailwind.mjs         # 作り直す
 *   node scripts/build-tailwind.mjs --check # 古くなっていないか確かめる
 *
 * index.html と js/ のソースからクラス名を拾う。クラス名は `bg-${color}-100` のように
 * 組み立てず、必ず全体を書くこと（組み立てた名前は拾えない）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}assets/tailwind.css`;
const require = createRequire(import.meta.url);
const tailwindcss = require('tailwindcss');
const postcss = createRequire(require.resolve('tailwindcss'))('postcss');

const config = { darkMode: 'class', content: [`${root}index.html`, `${root}js/**/*.js`] };
const { css } = await postcss([tailwindcss(config)])
  .process('@tailwind base;\n@tailwind components;\n@tailwind utilities;\n', { from: undefined });
const text = `/* scripts/build-tailwind.mjs で生成。手で直さない。 */\n${css.trim()}\n`;

if (process.argv.includes('--check')) {
  const current = (() => { try { return readFileSync(out, 'utf8'); } catch { return ''; } })();
  if (current !== text) {
    console.error('assets/tailwind.css が古くなっています。node scripts/build-tailwind.mjs を実行してください。');
    process.exit(1);
  }
  console.log('assets/tailwind.css は最新です。');
} else {
  writeFileSync(out, text);
  console.log(`assets/tailwind.css を書き出しました（${Math.round(text.length / 1024)} KB）。`);
}
