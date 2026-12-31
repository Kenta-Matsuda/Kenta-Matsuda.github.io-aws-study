#!/usr/bin/env node
/*
 * scripts/generate-icons.mjs
 *
 * AWS Study Navigator のアプリアイコン（SVG マスター + PWA 用ラスター PNG）を生成する。
 *
 * アートの原本はコード側にある:
 *   - マスコット「ナビ丸」本体 … js/mascot.js
 *   - タイル・構図・favicon 用の簡略マーク … scripts/lib/brand-icon.mjs
 * このスクリプトは (1) そこから SVG マスターを書き出し、(2) devDependency の Playwright
 * （Chromium）でラスタライズして PNG を作る。追加の画像ライブラリは不要で、何度でも
 * 再実行できる（デザインを変えたら上記 2 ファイルを編集して再実行する）。
 *
 * 実行:
 *   node scripts/generate-icons.mjs
 *
 * 生成物 (すべて assets/ 配下):
 *   - icon.svg                512x512  透過角丸 (purpose any)       全身のナビ丸
 *   - icon-maskable.svg       512x512  全面塗り (purpose maskable)  セーフゾーン内モチーフ
 *   - favicon.svg             64x64    16〜48px 専用の簡略マーク（顔 + 本）
 *   - icon-192.png            192x192  ← icon.svg
 *   - icon-512.png            512x512  ← icon.svg
 *   - icon-maskable-512.png   512x512  ← icon-maskable.svg
 *   - apple-touch-icon.png    180x180  不透明 (iOS は透過部を黒く塗るため全面塗り) ← icon-maskable.svg
 *   - favicon-32.png          32x32    SVG favicon 非対応ブラウザ向け ← favicon.svg
 *   - notification-icon.png   192x192  通知に出すナビ丸（SVG は保存しない）
 *   - notification-badge.png  96x96    Android のステータスバー用の白い記号（同上）
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';
import { iconSvg, faviconSvg, notificationBadgeSvg, notificationIconSvg } from './lib/brand-icon.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = join(__dirname, '..', 'assets');

const MASTERS = [
  { out: 'icon.svg', svg: iconSvg() },
  { out: 'icon-maskable.svg', svg: iconSvg({ maskable: true }) },
  { out: 'favicon.svg', svg: faviconSvg() },
];

const TARGETS = [
  { out: 'icon-192.png', src: 'icon.svg', size: 192 },
  { out: 'icon-512.png', src: 'icon.svg', size: 512 },
  { out: 'icon-maskable-512.png', src: 'icon-maskable.svg', size: 512 },
  { out: 'apple-touch-icon.png', src: 'icon-maskable.svg', size: 180 },
  { out: 'favicon-32.png', src: 'favicon.svg', size: 32 },
  { out: 'notification-icon.png', svg: notificationIconSvg(), size: 192 },
  { out: 'notification-badge.png', svg: notificationBadgeSvg(), size: 96 },
];

for (const { out, svg } of MASTERS) {
  writeFileSync(join(ASSETS_DIR, out), svg);
  console.log(`wrote assets/${out}`);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { out, src, svg: inline, size } of TARGETS) {
    const svg = inline || readFileSync(join(ASSETS_DIR, src), 'utf8');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`,
    );
    await page.locator('svg').screenshot({ path: join(ASSETS_DIR, out), omitBackground: true });
    console.log(`wrote assets/${out} (${size}x${size})`);
  }
} finally {
  await browser.close();
}
