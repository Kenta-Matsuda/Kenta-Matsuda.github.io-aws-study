/*
 * scripts/lib/brand-icon.mjs
 *
 * アプリアイコンと favicon の SVG マスターを組み立てる（scripts/generate-icons.mjs から使う）。
 *
 * アイコンは「濃紺のタイルに乗ったナビ丸（idle）」。マスコット本体は js/mascot.js の
 * アートをそのまま埋め込むので、マスコットを直すとアイコンも同じ形で追従する。
 *
 *   - iconSvg()                  : 角丸タイル（rx=112）・透過コーナー。192px 以上向け。
 *   - iconSvg({ maskable: true }): 全面塗り。OS が円や角丸で切り抜くので、モチーフ全体を
 *                                  中央 80% のセーフゾーン（半径 205px の円）に収める。
 *   - faviconSvg()               : 16〜48px 専用の簡略マーク（顔の窓 + コンパス星）。
 */

import { MASCOT_COLORS, mascotParts } from '../../js/mascot.js';

export const ICON_SIZE = 512;

// マスコット座標系（240x240）での体の中心。ここをタイル中心に合わせる。
const BODY_CENTER = { x: 120, y: 124 };

/**
 * @param {{ maskable?: boolean }} [options]
 * @returns {string} 512x512 の SVG 文字列
 */
export function iconSvg({ maskable = false } = {}) {
  const { defs, figure } = mascotParts('idle');
  const clip = defs.replace(/^<defs>|<\/defs>$/g, '');
  // maskable: 体の最遠点（中心から 90 単位）が半径 205px のセーフゾーンに収まる倍率。
  const scale = maskable ? 2.2 : 2.5;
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
 * 全身アイコンは 16px だと顔が 8px ほどに潰れるので、「タイル＝だるまの体」と見立てて
 * 顔の窓を大きく置き、下にコンパス星と衣のひだを添える。頬・瞳のハイライトなど 1px 未満に
 * なる細部は持たない。64x64 グリッド（16px 表示で 4 単位 = 1px）で、目は 16px 表示のとき
 * ちょうど 2x2px のマスに乗る位置（x 20–28 / 36–44, y 20–28）に置いている。
 * 星は顔の輪から 1px 以上離す（くっつけると 16px で「♀」記号に見えるため）。
 * @returns {string}
 */
export function faviconSvg() {
  const c = MASCOT_COLORS;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="AWS Study Navigator">
  <title>AWS Study Navigator</title>
  <rect width="64" height="64" rx="14" fill="#1b2740"/>
  <g fill="${c.amberLight}">
    <path d="M6 44Q5 56 16 62Q8 54 6 44Z"/>
    <path d="M58 44Q59 56 48 62Q56 54 58 44Z"/>
  </g>
  <path d="M32 46L34.6 51.4 40 54 34.6 56.6 32 62 29.4 56.6 24 54 29.4 51.4Z" fill="${c.amber}"/>
  <path d="M32 54V46L29.4 51.4ZM32 54H24L29.4 51.4ZM32 54H40L34.6 51.4ZM32 54V62L29.4 56.6Z" fill="${c.amberPale}"/>
  <ellipse cx="32" cy="23" rx="28" ry="20" fill="${c.amber}"/>
  <ellipse cx="32" cy="23" rx="24.5" ry="16.5" fill="${c.cream}"/>
  <g fill="none" stroke="${c.ink}" stroke-width="3.4" stroke-linecap="round">
    <path d="M16.5 16.5Q22.5 11.5 29 14.5"/>
    <path d="M47.5 16.5Q41.5 11.5 35 14.5"/>
  </g>
  <circle cx="24" cy="24" r="4.5" fill="${c.ink}"/>
  <circle cx="40" cy="24" r="4.5" fill="${c.ink}"/>
  <path d="M27.5 32Q32 36 36.5 32" fill="none" stroke="${c.ink}" stroke-width="2.8" stroke-linecap="round"/>
</svg>
`;
}
