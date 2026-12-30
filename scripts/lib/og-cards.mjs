/*
 * scripts/lib/og-cards.mjs
 *
 * OG / X カード画像（1200x630）の定義と HTML テンプレート（純粋関数・ブラウザ不要）。
 * scripts/generate-og-images.mjs がこれを Chromium でラスタライズして assets/og/*.png を作る。
 *
 * 方針:
 *   - フラットな塗りと線だけで描く（大きなグラデーションや写真は使わない）。PNG が 1 枚
 *     300KB 未満に収まり、X のカード画像の上限（5MB）に余裕で入るようにするため。
 *   - マスコットは js/mascot.js のアートをそのまま埋め込む。
 *   - AWS のロゴ・商標画像は使わない（文字の「AWS」だけ）。非公式サイトであることを明記する。
 */

import { MILESTONES } from '../../js/milestones.js';
import { MASCOT_COLORS, mascotParts } from '../../js/mascot.js';
import { faviconSvg } from './brand-icon.mjs';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_MAX_BYTES = 300 * 1024;

/**
 * 称号カードの PNG ファイル名。既存の共有リンクを壊さないよう、最初からある 5 枚の
 * ファイル名（`senior_architect` だけハイフンの `senior-architect.png`）をそのまま使う。
 * @param {string} id milestone id または 'default'
 * @returns {string}
 */
export function ogImageFileName(id) {
  return id === 'senior_architect' ? 'senior-architect.png' : `${id}.png`;
}

// 称号ごとの見せ方。line はナビ丸のひとこと（吹き出し）。"\n" で改行位置を指定できる。
const MILESTONE_CARD_STYLE = {
  beginner: { mood: 'wave', line: 'これから一緒に頑張ろう！' },
  rookie: { mood: 'sparkle', line: 'クラウドの知識、ぐんぐん成長中！' },
  traveler: { mood: 'hum', line: '雲の上へ、旅のはじまり！' },
  architect: { mood: 'cheer', line: 'アーキテクトへの第一歩！' },
  builder: { mood: 'happy', line: 'つくって、学んで、また一歩！' },
  solution_architect: {
    mood: 'think',
    line: '最適なソリューションを設計せよ！',
    titleLines: ['ソリューション', 'アーキテクト'],
  },
  guide: { mood: 'wink', line: 'もう、道に迷わない！' },
  senior_architect: { mood: 'cheer', line: '未来のクラウドをリードする、\n真の設計者となれ！' },
  artisan: { mood: 'idea', line: 'ひらめきも、積み重ねから！' },
  specialist: { mood: 'focus', line: '専門性を武器に、さらなる高みへ！' },
  navigator: { mood: 'laugh', line: 'ナビ丸と肩を並べる存在に！' },
  strategist: { mood: 'study', line: '次の一手は、もう見えている！' },
  master: { mood: 'proud', line: '積み重ねた学習が、\n揺るぎない実力に！' },
  grandmaster: {
    mood: 'pass',
    line: '達人の、そのまた先へ！',
    titleLines: ['AWS', 'グランドマスター'],
  },
  king: { mood: 'king', line: '学習の王者、ここに誕生！' },
  emperor: { mood: 'king', line: '見わたすかぎりの雲を治める！' },
  wise: { mood: 'sage', line: '問われる前に、答えを知る！' },
  sage: { mood: 'sage', line: 'クラウドの叡智を極めし者よ！' },
  legend: { mood: 'love', line: '語りつがれる学習者、\nここにあり！' },
  beyond: { mood: 'sparkle', line: 'ここから見る雲は、きれいだね！' },
};

/**
 * 生成する全カード（称号ごとに 1 枚 + サイトの既定カード 1 枚）。
 * @returns {Array<object>}
 */
export function getOgCards() {
  const milestoneCards = MILESTONES.map((m, index) => {
    const style = MILESTONE_CARD_STYLE[m.id];
    if (!style) throw new Error(`No OG card style for milestone "${m.id}" (add it to MILESTONE_CARD_STYLE)`);
    return {
      id: m.id,
      file: ogImageFileName(m.id),
      kind: 'milestone',
      rank: index + 1,
      rankCount: MILESTONES.length,
      kicker: '称号を解放',
      titleLines: style.titleLines || [m.title],
      line: style.line,
      footnote: m.xp > 0 ? `累計 ${m.xp.toLocaleString('en-US')} XP 到達` : '学習スタート',
      mood: style.mood,
    };
  });
  return [
    {
      id: 'default',
      file: ogImageFileName('default'),
      kind: 'site',
      rank: 0,
      rankCount: 0,
      kicker: '無料・登録不要',
      titleLines: ['AWS認定', '合格ナビゲーター'],
      tagline: 'AWS認定 全13資格対応・無料の学習ナビゲーター',
      line: '合格まで、いっしょに進もう！',
      footnote: '非公式の学習支援サイトです',
      mood: 'wave',
    },
    ...milestoneCards,
  ];
}

// ─── SVG パーツ ──────────────────────────────────────────────────────────────

const C = MASCOT_COLORS;
const BG = '#0f1b2d';
const DIAL = { cx: 934, cy: 322 };
const COPY_WIDTH = 560;

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 4 点のコンパス星（中心 cx,cy・外半径 r）。 */
function star(cx, cy, r, fill) {
  const k = +(r * 0.3).toFixed(1);
  return `<path d="M${cx} ${cy - r}L${cx + k} ${cy - k} ${cx + r} ${cy} ${cx + k} ${cy + k} ${cx} ${cy + r} ${cx - k} ${cy + k} ${cx - r} ${cy} ${cx - k} ${cy - k}Z" fill="${fill}"/>`;
}

/** マスコットの背後に置くコンパスの文字盤（リング + 目盛り + 方位の針）。 */
function dial(tier) {
  const { cx, cy } = DIAL;
  const ticks = [];
  for (let i = 0; i < 48; i += 1) {
    const major = i % 4 === 0;
    const a = (i * 7.5 * Math.PI) / 180;
    const r1 = major ? 258 : 266;
    const r2 = 278;
    const x1 = (cx + r1 * Math.sin(a)).toFixed(1);
    const y1 = (cy - r1 * Math.cos(a)).toFixed(1);
    const x2 = (cx + r2 * Math.sin(a)).toFixed(1);
    const y2 = (cy - r2 * Math.cos(a)).toFixed(1);
    ticks.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${major ? '#33486e' : '#22324f'}" stroke-width="${major ? 4 : 2.5}" stroke-linecap="round"/>`);
  }
  // 方位の針: 北だけ琥珀色（ナビゲーターの「北」）。
  const north = `<path d="M${cx} ${cy - 304}L${cx + 13} ${cy - 272}H${cx - 13}Z" fill="${C.amber}"/>`;
  const outer = tier >= 2 ? `<circle cx="${cx}" cy="${cy}" r="318" fill="none" stroke="#1a2942" stroke-width="2.5"/>` : '';
  return `<g>
    ${outer}
    <circle cx="${cx}" cy="${cy}" r="238" fill="#14223a"/>
    <circle cx="${cx}" cy="${cy}" r="238" fill="none" stroke="#22324f" stroke-width="3"/>
    ${ticks.join('\n    ')}
    ${north}
  </g>`;
}

/** ランクが上がるほど増える、文字盤まわりのきらめき。 */
function sparkles(tier) {
  const all = [
    [716, 92, 13, C.amberLight],
    [1146, 160, 10, C.amber],
    [1160, 474, 12, C.amberLight],
    [694, 486, 8, C.amber],
    [1102, 58, 7, C.violet],
    [672, 250, 7, C.indigo],
    [1176, 318, 7, C.amberPale],
    [752, 574, 9, C.violet],
    [1066, 596, 8, C.amberLight],
  ];
  const count = [0, 3, 4, 6, 9][tier] ?? 3;
  return all.slice(0, count).map(([x, y, r, fill]) => star(x, y, r, fill)).join('\n  ');
}

function mascotGroup(card) {
  const scale = 2.12;
  const { defs, figure, fx } = mascotParts(card.mood);
  const tx = +(DIAL.cx - 120 * scale).toFixed(1);
  const ty = +(DIAL.cy - 130 * scale).toFixed(1);
  return `${defs}
  <ellipse cx="${DIAL.cx}" cy="${DIAL.cy + 213}" rx="112" ry="13" fill="#0b1524"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})">
  ${figure}
  ${fx}
  </g>`;
}

function rankPips(card) {
  if (!card.rankCount) return '';
  const perRow = 10;
  const rows = Math.ceil(card.rankCount / perRow);
  const pips = [];
  for (let i = 0; i < card.rankCount; i += 1) {
    pips.push(star(12 + (i % perRow) * 27, 12 + Math.floor(i / perRow) * 26, 11, i < card.rank ? C.amberLight : '#263755'));
  }
  const [w, h] = [perRow * 27, rows * 26 - 2];
  return `<svg class="pips" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${pips.join('')}</svg>`;
}

/**
 * 1 枚ぶんの HTML（1200x630 のビューポートで撮影する前提）。
 * タイトルは `fitTitle()` が列幅に収まるフォントサイズへ縮める（テンプレート末尾の script）。
 * @param {object} card getOgCards() の要素
 * @returns {string}
 */
export function ogCardHtml(card) {
  const tier = card.kind === 'site' ? 1 : card.rank <= 4 ? 1 : card.rank <= 9 ? 2 : card.rank <= 14 ? 3 : 4;
  // Only the root loses its size (the CSS sets it); the shapes inside keep theirs.
  const mark = faviconSvg().replace(/^<svg[^>]*>/, (root) => root.replace('<svg ', '<svg class="mark" ').replace(/\s(width|height)="64"/g, ''));
  const title = card.titleLines.map((line, i) => `<span class="title-line${card.kind === 'site' && i === 0 ? ' title-line--plain' : ''}">${esc(line)}</span>`).join('');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${esc(card.id)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; overflow: hidden; background: ${BG}; }
  body {
    position: relative;
    color: #fff;
    font-family: 'Noto Sans JP', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'BIZ UDPGothic', 'Yu Gothic UI', Meiryo, sans-serif;
    font-feature-settings: 'palt';
    -webkit-font-smoothing: antialiased;
  }
  .art { position: absolute; inset: 0; display: block; }
  .copy { position: absolute; left: 72px; top: 52px; width: ${COPY_WIDTH}px; height: 526px; display: flex; flex-direction: column; }
  .main { margin: auto 0; display: flex; flex-direction: column; padding-bottom: 6px; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 27px; font-weight: 700; letter-spacing: 0.02em; color: #dbe4f3; white-space: nowrap; }
  .mark { width: 46px; height: 46px; flex: none; display: block; }
  .kicker { align-self: flex-start; padding: 7px 20px 8px; border: 2.5px solid ${C.amber}; border-radius: 999px; font-size: 24px; font-weight: 800; letter-spacing: 0.08em; color: ${C.amberLight}; white-space: nowrap; }
  .title { margin-top: 14px; font-weight: 900; line-height: 1.16; letter-spacing: 0.01em; color: ${C.amberLight}; white-space: nowrap; }
  .title-line { display: block; width: max-content; }
  .title-line--plain { color: #fff; font-size: 0.66em; }
  .tagline { margin-top: 14px; font-size: 24px; font-weight: 700; color: #dbe4f3; white-space: nowrap; }
  .bubble { position: relative; align-self: flex-start; margin-top: 26px; max-width: ${COPY_WIDTH - 20}px; padding: 15px 26px 17px; border-radius: 22px; background: ${C.cream}; color: ${C.ink}; font-size: 29px; font-weight: 800; line-height: 1.35; }
  .bubble::after { content: ''; position: absolute; right: -19px; top: 50%; margin-top: -13px; border: 13px solid transparent; border-left: 20px solid ${C.cream}; border-right: 0; }
  .foot { display: flex; align-items: center; gap: 20px; font-size: 23px; font-weight: 700; color: #9fb0cc; white-space: nowrap; }
  .pips { display: block; flex: none; }
</style>
</head>
<body>
<svg class="art" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="${BG}"/>
  ${dial(tier)}
  ${sparkles(tier)}
  ${mascotGroup(card)}
</svg>
<div class="copy">
  <div class="brand">${mark}<span>AWS認定 合格ナビゲーター</span></div>
  <div class="main">
    <div class="kicker">${esc(card.kicker)}</div>
    <div class="title" id="title">${title}</div>
    ${card.tagline ? `<div class="tagline" id="tagline">${esc(card.tagline)}</div>` : ''}
    <div class="bubble">${esc(card.line).replace(/\n/g, '<br>')}</div>
  </div>
  <div class="foot">${rankPips(card)}<span>${esc(card.footnote)}</span></div>
</div>
<script>
  // タイトルを列幅に収まる最大サイズへ。1 行なら最大 92px、2 行なら最大 78px。
  (function fitTitle() {
    var el = document.getElementById('title');
    var lines = el.querySelectorAll('.title-line').length;
    var size = lines > 1 ? 78 : 92;
    var max = ${COPY_WIDTH};
    el.style.fontSize = size + 'px';
    while (size > 40 && el.scrollWidth > max) { size -= 1; el.style.fontSize = size + 'px'; }
  })();
</script>
</body>
</html>
`;
}
