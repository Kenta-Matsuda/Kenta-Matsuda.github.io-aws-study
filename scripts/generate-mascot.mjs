#!/usr/bin/env node
/*
 * scripts/generate-mascot.mjs
 *
 * マスコット「ナビ丸」の独立 SVG ファイルを書き出す。
 *
 * アートの原本は js/mascot.js の `mascotSvg(mood)`（全ムードで体のジオメトリを共有する。ファイルは基本の色だけ）。
 * このスクリプトはその出力を assets/mascot/mascot-<mood>.svg にそのまま保存するだけなので、
 * デザインを変えるときは js/mascot.js を編集してから再実行する。Playwright などの依存は不要。
 *
 * 実行:
 *   node scripts/generate-mascot.mjs          # 書き出し
 *   node scripts/generate-mascot.mjs --check  # 差分があれば exit 1（書き込まない）
 *
 * 生成物: assets/mascot/mascot-<mood>.svg（MASCOT_MOODS の全ムード）
 *   viewBox="0 0 240 240"・透過背景・各 8KB 以下・外部参照なし
 *   （tests/brand-assets.spec.mjs が検査する）。
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MASCOT_MOODS, mascotSvg } from '../js/mascot.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'assets', 'mascot');
const MAX_BYTES = 8 * 1024;
const checkOnly = process.argv.includes('--check');

mkdirSync(OUT_DIR, { recursive: true });

let stale = 0;
for (const mood of MASCOT_MOODS) {
  const file = join(OUT_DIR, `mascot-${mood}.svg`);
  const svg = mascotSvg(mood);
  const bytes = Buffer.byteLength(svg, 'utf8');
  if (bytes > MAX_BYTES) {
    throw new Error(`mascot-${mood}.svg is ${bytes} bytes (limit ${MAX_BYTES})`);
  }
  const current = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (current === svg) {
    console.log(`ok     assets/mascot/mascot-${mood}.svg (${bytes} bytes)`);
    continue;
  }
  stale += 1;
  if (checkOnly) {
    console.log(`stale  assets/mascot/mascot-${mood}.svg`);
  } else {
    writeFileSync(file, svg);
    console.log(`wrote  assets/mascot/mascot-${mood}.svg (${bytes} bytes)`);
  }
}

if (checkOnly && stale > 0) {
  console.error(`${stale} mascot file(s) are out of date. Run: node scripts/generate-mascot.mjs`);
  process.exit(1);
}
