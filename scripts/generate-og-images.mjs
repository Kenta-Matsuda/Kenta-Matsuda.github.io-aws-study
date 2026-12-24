#!/usr/bin/env node
/*
 * scripts/generate-og-images.mjs
 *
 * OG / X カード画像（1200x630 PNG）を生成する。
 *
 *   - assets/og/default.png      … サイトの既定カード（index.html の og:image / twitter:image）
 *   - assets/og/<称号>.png       … 称号ごとのカード（share/<id>.html の og:image）。
 *                                   js/milestones.js の全称号ぶんを作る。
 *
 * カードの文言・構図は scripts/lib/og-cards.mjs、マスコットは js/mascot.js が原本。
 * devDependency の Playwright（Chromium）で HTML テンプレートを撮影するだけなので、
 * 追加の画像ライブラリは不要で、何度でも再実行できる。
 *
 * 実行:
 *   node scripts/generate-og-images.mjs                  # 全カード
 *   node scripts/generate-og-images.mjs --only rookie,default
 *   node scripts/generate-og-images.mjs --html-dir tmp   # 撮影に使った HTML も書き出す（確認用）
 *   node scripts/generate-og-images.mjs --allow-any-font # 日本語フォント検査を無効化
 *
 * 注意:
 *   - 文字は実行マシンのシステムフォントで描かれる（Noto Sans JP → Hiragino Sans →
 *     BIZ UDPGothic → Yu Gothic UI → Meiryo の順）。日本語フォントが無い環境（素の Linux CI
 *     など）では文字化けした画像になるため、想定外のフォントが使われたら失敗させる。
 *   - 1 枚 300KB 以上になったら失敗する（X のカード画像は 5MB まで。以前の 8〜9MB の PNG は
 *     表示されていなかった）。重くなったらアートを単純化すること。JPEG には逃げない。
 */

import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { getOgCards, ogCardHtml, OG_WIDTH, OG_HEIGHT, OG_MAX_BYTES } from './lib/og-cards.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'assets', 'og');

const EXPECTED_FONTS = ['Noto Sans JP', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'BIZ UDPGothic', 'Yu Gothic UI', 'Meiryo'];

function parseArgs(argv) {
  const options = { only: null, htmlDir: null, allowAnyFont: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--only') options.only = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg === '--html-dir') options.htmlDir = resolve(String(argv[++i] || ''));
    else if (arg === '--allow-any-font') options.allowAnyFont = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

/** Font families Chromium actually used to paint the text of `selector`. */
async function usedFonts(client, rootNodeId, selector) {
  const { nodeId } = await client.send('DOM.querySelector', { nodeId: rootNodeId, selector });
  if (!nodeId) return [];
  const { fonts } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
  return fonts.map((f) => f.familyName);
}

const options = parseArgs(process.argv.slice(2));
const cards = getOgCards().filter((card) => !options.only || options.only.includes(card.id));
if (cards.length === 0) throw new Error(`No card matches --only ${options.only}`);

mkdirSync(OUT_DIR, { recursive: true });
if (options.htmlDir) mkdirSync(options.htmlDir, { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT }, deviceScaleFactor: 1 });
  const client = await page.context().newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');

  for (const card of cards) {
    const html = ogCardHtml(card);
    if (options.htmlDir) writeFileSync(join(options.htmlDir, `${card.id}.html`), html);
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    const { root } = await client.send('DOM.getDocument');
    const fonts = [...new Set([
      ...(await usedFonts(client, root.nodeId, '.title-line')),
      ...(await usedFonts(client, root.nodeId, '.bubble')),
    ])];
    const unexpected = fonts.filter((name) => !EXPECTED_FONTS.includes(name));
    if (unexpected.length && !options.allowAnyFont) {
      throw new Error(
        `${card.id}: text was rendered with ${unexpected.join(', ')}. Install a Japanese font (${EXPECTED_FONTS.join(' / ')}) ` +
        'or pass --allow-any-font if you have checked the output by eye.',
      );
    }

    const overflow = await page.evaluate(() => {
      const copy = document.querySelector('.copy');
      const tooWide = (el) => Boolean(el) && el.scrollWidth > copy.clientWidth + 1;
      return copy.scrollHeight > copy.clientHeight + 1
        || tooWide(document.getElementById('title'))
        || tooWide(document.getElementById('tagline'));
    });
    if (overflow) throw new Error(`${card.id}: the text does not fit the card. Shorten the copy in scripts/lib/og-cards.mjs.`);

    const file = join(OUT_DIR, card.file);
    await page.screenshot({ path: file, type: 'png', clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT } });
    const bytes = statSync(file).size;
    if (bytes >= OG_MAX_BYTES) {
      throw new Error(`assets/og/${card.file} is ${bytes} bytes (limit ${OG_MAX_BYTES}). Simplify the artwork.`);
    }
    console.log(`wrote assets/og/${card.file} (${OG_WIDTH}x${OG_HEIGHT}, ${(bytes / 1024).toFixed(1)} KB, font: ${fonts.join(', ')})`);
  }
} finally {
  await browser.close();
}
