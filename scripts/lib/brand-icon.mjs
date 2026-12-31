/*
 * scripts/lib/brand-icon.mjs
 *
 * アプリアイコンと favicon の SVG マスターを組み立てる（scripts/generate-icons.mjs から使う）。
 *
 * アイコンは「濃紺のタイルに立つナビ丸（idle）」。マスコット本体は js/mascot.js の
 * アートをそのまま埋め込むので、マスコットを直すとアイコンも同じ形で追従する。
 *
 *   - iconSvg()                  : 角丸タイル（rx=112）・透過コーナー。192px 以上向け。
 *   - iconSvg({ maskable: true }): 全面塗り。OS が円や角丸で切り抜くので、モチーフ全体を
 *                                  中央 80% のセーフゾーン（半径 205px の円）に収める。
 *   - faviconSvg()               : 16〜48px 専用の簡略マーク（顔のアップ）。
 *   - notificationIconSvg()      : 通知用。40〜48px ほどで表示され、丸く切り抜かれることもあるので、
 *                                  本のぼうしと顔を大きく、明るい背景に置く。
 *   - notificationBadgeSvg()     : Android のステータスバー用。透過部分だけが使われるので白一色。
 */

import { MASCOT_COLORS, MASCOT_DEFAULT_COLOR, MASCOT_PALETTES, mascotParts } from '../../js/mascot.js';

export const ICON_SIZE = 512;

// マスコット座標系（240x240）での全身（本の背 y=39 〜 足の裏 y=226）の中心。ここをタイル中心に合わせる。
const BODY_CENTER = { x: 120, y: 132 };

/**
 * @param {{ maskable?: boolean }} [options]
 * @returns {string} 512x512 の SVG 文字列
 */
export function iconSvg({ maskable = false } = {}) {
  const { defs, figure } = mascotParts('idle');
  const clip = defs.replace(/^<defs>|<\/defs>$/g, '');
  // maskable: 全身の最遠点（中心から 105 単位。足先）が半径 205px のセーフゾーンに収まる倍率。
  const scale = maskable ? 1.94 : 2.2;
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
 * 全身のアイコンは 16px だと顔が 5px ほどにつぶれるので、「タイル＝ナビ丸の顔」と見立てて
 * 目と口だけを大きく置く。64x64 グリッド（16px 表示で 4 単位 = 1px）で、目は 16px 表示のとき
 * 2x3px のマスに乗る位置（x 16–24 / 40–48, y 28–40）に置いている。帽子の本は、タイルの上端に
 * 屋根の形の琥珀色として残す（ナビ丸の目印）。
 * @returns {string}
 */
export function faviconSvg() {
  const c = MASCOT_COLORS;
  const p = MASCOT_PALETTES[MASCOT_DEFAULT_COLOR];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="AWS Study Navigator">
  <title>AWS Study Navigator</title>
  <rect width="64" height="64" rx="14" fill="${p.body}"/>
  <path d="M0 48Q32 62 64 48V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50Z" fill="${p.dark}"/>
  <path d="M0 25L32 13 64 25V14A14 14 0 0 0 50 0H14A14 14 0 0 0 0 14Z" fill="${c.white}"/>
  <path d="M0 20L32 8 64 20V14A14 14 0 0 0 50 0H14A14 14 0 0 0 0 14Z" fill="${p.accent}"/>
  <path d="M32 0V8" stroke="${c.ink}" stroke-width="2.6"/>
  <ellipse cx="20" cy="34" rx="4.6" ry="6.4" fill="${c.ink}"/>
  <ellipse cx="44" cy="34" rx="4.6" ry="6.4" fill="${c.ink}"/>
  <circle cx="21.6" cy="31.4" r="1.9" fill="${c.white}"/>
  <circle cx="45.6" cy="31.4" r="1.9" fill="${c.white}"/>
  <ellipse cx="11" cy="44" rx="4" ry="2.6" fill="${p.cheek}"/>
  <ellipse cx="53" cy="44" rx="4" ry="2.6" fill="${p.cheek}"/>
  <path d="M25 45Q32 53 39 45" fill="none" stroke="${c.ink}" stroke-width="3.4" stroke-linecap="round"/>
</svg>
`;
}

/** @returns {string} 512x512 の SVG 文字列 */
export function notificationIconSvg() {
  const { defs, figure } = mascotParts('idle');
  // 本の背（y=39）からからだの下端までを、半径 256 の円に収める。足は切れてよい。
  const scale = 2.42;
  const tx = +(ICON_SIZE / 2 - BODY_CENTER.x * scale).toFixed(2);
  const ty = +(ICON_SIZE / 2 - 122 * scale).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_SIZE}" height="${ICON_SIZE}" viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}">
  <defs>${defs.replace(/^<defs>|<\/defs>$/g, '')}</defs>
  <rect width="${ICON_SIZE}" height="${ICON_SIZE}" fill="#fff4d6"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})">
  ${figure}
  </g>
</svg>
`;
}

/** @returns {string} 96x96 の SVG 文字列 */
export function notificationBadgeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <path d="M48 6L92 24V41L48 23L4 41V24Z" fill="#fff"/>
  <path fill-rule="evenodd" d="M48 30L83 44.5C85 49 86 53 86 57C86 77 70 91 48 91C26 91 10 77 10 57C10 53 11 49 13 44.5ZM34 50A5.5 8 0 1 0 34 66A5.5 8 0 1 0 34 50ZM62 50A5.5 8 0 1 0 62 66A5.5 8 0 1 0 62 50ZM38 72Q48 82 58 72L55 69.5Q48 76 41 69.5Z" fill="#fff"/>
</svg>
`;
}
