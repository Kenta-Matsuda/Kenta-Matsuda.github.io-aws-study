/*
 * scripts/lib/brand-icon.mjs
 *
 * アプリアイコンと favicon の SVG マスターを組み立てる（scripts/generate-icons.mjs から使う）。
 *
 * アイコンは「濃紺のタイルに立つナビ助（idle）」。マスコット本体は js/mascot.js の
 * アートをそのまま埋め込むので、マスコットを直すとアイコンも同じ形で追従する。
 *
 *   - iconSvg()                  : 角丸タイル（rx=112）・透過コーナー。192px 以上向け。
 *   - iconSvg({ maskable: true }): 全面塗り。OS が円や角丸で切り抜くので、モチーフ全体を
 *                                  中央 80% のセーフゾーン（半径 205px の円）に収める。
 *   - faviconSvg()               : 16〜48px 専用の簡略マーク（顔のアップ）。
 */

import { MASCOT_COLORS, mascotParts } from '../../js/mascot.js';

export const ICON_SIZE = 512;

// マスコット座標系（240x240）での全身（針の先 y=5 〜 足の裏 y=226）の中心。ここをタイル中心に合わせる。
const BODY_CENTER = { x: 120, y: 117 };

/**
 * @param {{ maskable?: boolean }} [options]
 * @returns {string} 512x512 の SVG 文字列
 */
export function iconSvg({ maskable = false } = {}) {
  const { defs, figure } = mascotParts('idle');
  const clip = defs.replace(/^<defs>|<\/defs>$/g, '');
  // maskable: 全身の最遠点（中心から 118 単位。足先）が半径 205px のセーフゾーンに収まる倍率。
  const scale = maskable ? 1.7 : 1.95;
  const tx = +(ICON_SIZE / 2 - BODY_CENTER.x * scale).toFixed(2);
  const ty = +(ICON_SIZE / 2 - BODY_CENTER.y * scale).toFixed(2);
  const tile = maskable
    ? `<rect width="${ICON_SIZE}" height="${ICON_SIZE}" fill="url(#icon-bg)"/>`
    : `<rect width="${ICON_SIZE}" height="${ICON_SIZE}" rx="112" fill="url(#icon-bg)"/>`;
  const label = maskable ? 'AWS Study Navigator app icon (maskable)' : 'AWS Study Navigator app icon';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_SIZE}" height="${ICON_SIZE}" viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}" role="img" aria-label="${label}">
  <title>AWS Study Navigator</title>
  <defs>
    <linearGradient id="icon-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e2b46"/>
      <stop offset="1" stop-color="#0b1220"/>
    </linearGradient>
    <radialGradient id="icon-glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${MASCOT_COLORS.amber}" stop-opacity="0.5"/>
      <stop offset="1" stop-color="${MASCOT_COLORS.amber}" stop-opacity="0"/>
    </radialGradient>
    ${clip}
  </defs>
  ${tile}
  <circle cx="256" cy="256" r="${maskable ? 224 : 252}" fill="url(#icon-glow)"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})">
  ${figure}
  </g>
</svg>
`;
}

/**
 * 16〜48px 専用の簡略マーク（ブラウザタブ用 favicon）。
 *
 * 全身のアイコンは 16px だと顔が 5px ほどにつぶれるので、「タイル＝ナビ助の顔」と見立てて
 * 目と口だけを大きく置く。64x64 グリッド（16px 表示で 4 単位 = 1px）で、目は 16px 表示のとき
 * 2x3px のマスに乗る位置（x 16–24 / 40–48, y 24–36）に置いている。頭の針は、タイルの上端に
 * 琥珀色の三角として残す（ナビ助の目印）。
 * @returns {string}
 */
export function faviconSvg() {
  const c = MASCOT_COLORS;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="AWS Study Navigator">
  <title>AWS Study Navigator</title>
  <rect width="64" height="64" rx="14" fill="${c.mint}"/>
  <path d="M0 46Q32 62 64 46V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50Z" fill="${c.mintDark}"/>
  <path d="M32 0L40 0 32 16 24 0Z" fill="${c.amber}"/>
  <ellipse cx="20" cy="30" rx="4.6" ry="6.4" fill="${c.ink}"/>
  <ellipse cx="44" cy="30" rx="4.6" ry="6.4" fill="${c.ink}"/>
  <circle cx="21.6" cy="27.4" r="1.9" fill="${c.white}"/>
  <circle cx="45.6" cy="27.4" r="1.9" fill="${c.white}"/>
  <ellipse cx="11" cy="40" rx="4" ry="2.6" fill="${c.cheek}"/>
  <ellipse cx="53" cy="40" rx="4" ry="2.6" fill="${c.cheek}"/>
  <path d="M25 41Q32 49 39 41" fill="none" stroke="${c.ink}" stroke-width="3.4" stroke-linecap="round"/>
</svg>
`;
}
