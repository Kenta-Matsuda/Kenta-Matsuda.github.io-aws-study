/**
 * mascot.js — ブランドマスコット「ナビ丸」(Navimaru) の SVG アートと描画ヘルパー。
 *
 * ナビ丸は、開いた本を帽子のようにかぶった、丸い体のキャラクター。しおりが横にたれている。
 * 6 色から選べて、色ごとに性格（よくする表情と、ひとこと）が違う。
 * デザインの意図・使い方のルールは docs/issues/brand-mascot.md を参照。
 *
 * このファイルがアートの唯一の原本（single source of truth）:
 *   - `mascotSvg(mood, color)` が 240x240 の独立した SVG 文字列を返す（純粋関数・DOM 不要）。
 *   - `assets/mascot/mascot-<mood>.svg` は `node scripts/generate-mascot.mjs` が
 *     基本の色（そら）で書き出したもの（tests/brand-assets.spec.mjs が一致を検査）。
 *     ほかの色はファイルを持たず、`mascotImageSrc()` が data URL で返す。
 *   - 画面内では `renderMascot()` が同じ SVG をインライン展開するので、
 *     assets/mascot.css からまばたき・手振り・足踏みをアニメーションできる。
 *
 * 体（`.mascot-body`）と足のジオメトリは全ムードで同一。ムードごとに変わるのは
 * 眉・目・口・手・本の傾き・小物・エフェクトだけ。
 *
 * Pure module except `renderMascot` / `hydrateMascots` / `refreshMascots`, which touch the DOM they are given.
 */

import { MASCOT_BOOK_COLORS, MASCOT_ITEMS, mascotLookKey, normalizeMascotLook } from './mascotItems.js';

export const MASCOT_MOODS = Object.freeze([
  'idle', 'happy', 'laugh', 'cheer', 'wave', 'wink', 'sparkle', 'love', 'shy', 'hum',
  'think', 'idea', 'study', 'focus', 'surprise', 'oops', 'nervous', 'teary', 'cry', 'sulk',
  'dizzy', 'relief', 'sleepy', 'sleep', 'proud', 'pass', 'king', 'sage',
]);
export const MASCOT_DEFAULT_MOOD = 'idle';
export const MASCOT_VIEWBOX = '0 0 240 240';
export const MASCOT_ASSET_DIR = './assets/mascot/';

/** Colours every variant shares (documented in docs/issues/brand-mascot.md). */
export const MASCOT_COLORS = Object.freeze({
  ink: '#3a2f4a',
  white: '#ffffff',
  tongue: '#ff8a8a',
  page: '#b9c3d6',
  amber: '#ff9900',
  amberLight: '#ffb84d',
  amberPale: '#ffc266',
  cream: '#fff6e6',
  indigo: '#818cf8',
  violet: '#a78bfa',
  shadow: '#0f1b2d',
});

/**
 * The colour variants. body / dark / light: the round body, its shade and its shine;
 * accent: the book and the shoes; cheek: the cheeks and the bookmark.
 */
export const MASCOT_PALETTES = Object.freeze({
  sky: Object.freeze({ body: '#8fd0ff', dark: '#62b1ee', light: '#d6eeff', accent: '#ffb52e', cheek: '#ff9fb3' }),
  honey: Object.freeze({ body: '#ffd057', dark: '#f6b233', light: '#ffeeb5', accent: '#ff7a59', cheek: '#ff9a86' }),
  sakura: Object.freeze({ body: '#ffb8d2', dark: '#f792b6', light: '#ffe3ee', accent: '#7a5cf0', cheek: '#ff7fa6' }),
  tomato: Object.freeze({ body: '#ff9482', dark: '#ee6f5f', light: '#ffcabf', accent: '#ffc93d', cheek: '#f0525c' }),
  grape: Object.freeze({ body: '#c5b3ff', dark: '#a38cf0', light: '#e8e0ff', accent: '#ffc53d', cheek: '#ff9cc0' }),
  milk: Object.freeze({ body: '#fff6e6', dark: '#ecd9bb', light: '#ffffff', accent: '#ff8f6b', cheek: '#ffb3a8' }),
});
export const MASCOT_COLOR_IDS = Object.freeze(Object.keys(MASCOT_PALETTES));
export const MASCOT_DEFAULT_COLOR = 'sky';

/**
 * 色ごとの性格。`habit` は、同じ場面でもその色だけが見せる表情（書いていないムードはそのまま）、
 * `talk` は話しかけたときの 3 つのひとこと（`mascot.colors.<色>.line1..3`）に合わせる表情。
 * 答えを間違えた場面（oops）では、怒る・責めるように見える表情を使わない。
 */
export const MASCOT_CHARACTERS = Object.freeze({
  sky: Object.freeze({ habit: Object.freeze({}), talk: Object.freeze(['focus', 'study', 'happy']) }),
  honey: Object.freeze({ habit: Object.freeze({ idle: 'hum', sleepy: 'sleep', oops: 'relief' }), talk: Object.freeze(['hum', 'sleepy', 'happy']) }),
  sakura: Object.freeze({ habit: Object.freeze({ happy: 'love', oops: 'teary' }), talk: Object.freeze(['love', 'sparkle', 'wave']) }),
  tomato: Object.freeze({ habit: Object.freeze({ happy: 'sparkle', think: 'focus', oops: 'cry' }), talk: Object.freeze(['focus', 'cheer', 'proud']) }),
  grape: Object.freeze({ habit: Object.freeze({ happy: 'proud', think: 'study', oops: 'dizzy' }), talk: Object.freeze(['study', 'proud', 'idea']) }),
  milk: Object.freeze({ habit: Object.freeze({ happy: 'shy', oops: 'nervous' }), talk: Object.freeze(['shy', 'relief', 'wink']) }),
});

/**
 * @param {string} mood
 * @returns {string} a known mood name (unknown values fall back to `idle`)
 */
export function normalizeMascotMood(mood) {
  return MASCOT_MOODS.includes(mood) ? mood : MASCOT_DEFAULT_MOOD;
}

/**
 * @param {string} color
 * @returns {string} a known colour id (unknown values fall back to `sky`)
 */
export function normalizeMascotColor(color) {
  return MASCOT_COLOR_IDS.includes(color) ? color : MASCOT_DEFAULT_COLOR;
}

/**
 * The expression a colour shows for a mood (its habit), e.g. sakura looks lovestruck when happy.
 * @param {string} mood
 * @param {string} [color]
 * @returns {string}
 */
export function mascotMoodForColor(mood, color = MASCOT_DEFAULT_COLOR) {
  const name = normalizeMascotMood(mood);
  return MASCOT_CHARACTERS[normalizeMascotColor(color)].habit[name] || name;
}

/**
 * URL of the standalone SVG file for a mood in the default colour (for `<img>` / OG templates).
 * @param {string} mood
 * @param {string} [base] directory that holds the mascot files
 * @returns {string}
 */
export function mascotSrc(mood, base = MASCOT_ASSET_DIR) {
  const dir = String(base || '');
  const sep = dir === '' || dir.endsWith('/') ? '' : '/';
  return `${dir}${sep}mascot-${normalizeMascotMood(mood)}.svg`;
}

/**
 * Image URL for `<img>` / `new Image()` in any colour and look: the file for the default one,
 * a self-contained data URL for the others. The colour's habit is applied.
 * @param {string} mood
 * @param {string} [color]
 * @param {string} [base]
 * @param {{ book?: string, items?: string[] }} [look] book colour and items (js/mascotItems.js)
 * @returns {string}
 */
export function mascotImageSrc(mood, color = MASCOT_DEFAULT_COLOR, base = MASCOT_ASSET_DIR, look = {}) {
  const id = normalizeMascotColor(color);
  if (id === MASCOT_DEFAULT_COLOR && !mascotLookKey(normalizeMascotLook(look))) return mascotSrc(mood, base);
  return `data:image/svg+xml,${encodeURIComponent(mascotSvg(mascotMoodForColor(mood, id), id, look))}`;
}

// ─── Artwork ────────────────────────────────────────────────────────────────
//
// 体と顔は 240 グリッドで描き、最後に `translate(12 22.6) scale(.9)` で縮めて置く。
// 本の上に、王冠や、跳ね上がった本が入る余白を残すため。エフェクトは縮小の外側で描く。

const C = MASCOT_COLORS;
const line = (width = 5, color = C.ink) => `stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
const LINE = line();
const FACE_LINE = `fill="none" ${line(7)}`;
const FRAME = 'translate(12 22.6) scale(.9)';

// 丸い体 = 顔（全ムード共通）。
const BODY_PATH = 'M120 50C171 50 204 82 204 127C204 173 171 200 120 200C69 200 36 173 36 127C36 82 69 50 120 50Z';

const body = (p) => `<g class="mascot-body" id="mascot-body">
      <path d="${BODY_PATH}" fill="${p.body}"/>
      <g clip-path="url(#mascot-clip)">
        <path d="M24 156Q120 218 216 156V212H24Z" fill="${p.dark}"/>
        <ellipse cx="62" cy="92" rx="8" ry="15" transform="rotate(28 62 92)" fill="${p.light}"/>
      </g>
      <path d="${BODY_PATH}" fill="none" ${LINE}/>
    </g>`;

/** A short leg with a round shoe. `side` is the viewer's side ('l' | 'r'). */
function leg(side, p) {
  const x = side === 'l' ? 96 : 144;
  return `<g class="mascot-leg mascot-leg--${side}" id="mascot-leg-${side}">
        <path d="M${x} 188V210" stroke="${C.ink}" stroke-width="23" stroke-linecap="round"/>
        <path d="M${x} 188V210" stroke="${p.dark}" stroke-width="13" stroke-linecap="round"/>
        <path d="M${x - 20} 226Q${x - 20} 208 ${x} 208Q${x + 20} 208 ${x + 20} 226Z" fill="${p.accent}" ${LINE}/>
      </g>`;
}

/**
 * 帽子の本。背を上にして屋根のようにかぶる。`pose` は [横, 縦, 回転]。
 * しおり（`.mascot-ribbon`）は CSS でゆれるので、位置は内側のパスに持たせる。
 */
function bookHat([x, y, r], p, extra = '') {
  const at = x || y || r ? ` transform="translate(${x} ${y}) rotate(${r} 120 60)"` : '';
  return `<g class="mascot-hat" id="mascot-hat"><g${at}>
        <path d="M120 48L46 76Q44 84 52 88L120 62 188 88Q196 84 194 76Z" fill="${C.white}" ${LINE}/>
        <g class="mascot-ribbon" id="mascot-ribbon"><path d="M176 69L194 77V110L185 102 176 108Z" fill="${p.cheek}" ${line(4)}/></g>
        <path d="M120 18Q116 18 34 52Q28 56 31 63L38 76Q42 82 49 79L120 51 191 79Q198 82 202 76L209 63Q212 56 206 52Q124 18 120 18Z" fill="${p.book}" ${LINE}/>
        <path d="M120 19V50" fill="none" ${line(4)}/>${extra}
      </g></g>`;
}

function cheeks(kind, p) {
  if (kind === 'puff') {
    return `<g class="mascot-cheeks" fill="${p.cheek}">
        <ellipse cx="60" cy="152" rx="21" ry="18"/>
        <ellipse cx="180" cy="152" rx="21" ry="18"/>
      </g>`;
  }
  const [rx, ry] = kind === 'blush' ? [16, 10] : [12, 7.5];
  return `<g class="mascot-cheeks" fill="${p.cheek}">
        <ellipse cx="66" cy="152" rx="${rx}" ry="${ry}"/>
        <ellipse cx="174" cy="152" rx="${rx}" ry="${ry}"/>
      </g>`;
}

const BROWS = {
  soft: ['M77 100Q86 93 96 96', 'M163 100Q154 93 144 96'],
  up: ['M75 95Q85 87 96 91', 'M165 95Q155 87 144 91'],
  high: ['M72 92Q84 83 97 89', 'M168 92Q156 83 143 89'],
  think: ['M76 103Q87 99 98 104', 'M164 92Q153 82 142 90'],
  worry: ['M72 106Q82 96 95 93', 'M168 106Q158 96 145 93'],
  angry: ['M74 95L98 104', 'M166 95L142 104'],
  smug: ['M74 100Q86 92 99 99', 'M166 93Q154 85 141 93'],
};

function brows(kind) {
  const [l, r] = BROWS[kind];
  return `<g class="mascot-brows" fill="none" ${LINE}>
        <path d="${l}"/>
        <path d="${r}"/>
      </g>`;
}

const eyesGroup = (inner, attrs = '') => `<g class="mascot-eyes" id="mascot-eyes"${attrs}>
        ${inner}
      </g>`;
const bothEyes = (draw, attrs) => eyesGroup([87, 153].map(draw).join('\n        '), attrs);

/** Four-point sparkle centred on (cx, cy). */
function sparkle(cx, cy, r, fill) {
  const k = +(r * 0.3).toFixed(1);
  return `<path d="M${cx} ${cy - r}L${cx + k} ${cy - k} ${cx + r} ${cy} ${cx + k} ${cy + k} ${cx} ${cy + r} ${cx - k} ${cy + k} ${cx - r} ${cy} ${cx - k} ${cy - k}Z" fill="${fill}"/>`;
}

const heart = (x, y, s, fill) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 9C-14 -1 -10 -12 -4.5 -11Q-1 -10.5 0 -7Q1 -10.5 4.5 -11C10 -12 14 -1 0 9Z" fill="${fill}"/>`;

/** ぱっちりした目。大きいハイライトと小さいハイライトを 1 つずつ。 */
const openEye = (x, dx = 0, dy = 0) => `<ellipse cx="${x + dx}" cy="${126 + dy}" rx="13" ry="17" fill="${C.ink}"/><circle cx="${x + dx + 4.5}" cy="${119 + dy}" r="5.5" fill="${C.white}"/><circle cx="${x + dx - 5}" cy="${134 + dy}" r="2.6" fill="${C.white}"/>`;

const EYES = {
  open: bothEyes((x) => openEye(x)),
  look: bothEyes((x) => openEye(x, 5, -5)),
  down: bothEyes((x) => openEye(x, 0, 4)),
  joy: bothEyes((x) => `<path d="M${x - 14} 131Q${x} 111 ${x + 14} 131"/>`, ` ${FACE_LINE}`),
  closed: bothEyes((x) => `<path d="M${x - 14} 122Q${x} 136 ${x + 14} 122"/>`, ` ${FACE_LINE}`),
  squeeze: eyesGroup('<path d="M75 114L97 125 75 136"/><path d="M165 114L143 125 165 136"/>', ` ${FACE_LINE}`),
  dots: bothEyes((x) => `<circle cx="${x}" cy="126" r="18" fill="${C.white}" ${LINE}/><circle cx="${x}" cy="126" r="6" fill="${C.ink}"/>`),
  wink: eyesGroup(`${openEye(87)}
        <path d="M165 116L143 126 165 134" ${FACE_LINE}/>`),
  stars: bothEyes((x) => `<ellipse cx="${x}" cy="126" rx="16" ry="19" fill="${C.ink}"/>${sparkle(x, 124, 13, '#ffe27a')}<circle cx="${x + 7}" cy="137" r="2.6" fill="${C.white}"/>`),
  hearts: bothEyes((x) => heart(x, 127, 1.75, '#ff4f79')),
  teary: bothEyes((x) => `<ellipse cx="${x}" cy="126" rx="15" ry="18" fill="${C.ink}"/><circle cx="${x + 5}" cy="117" r="6.5" fill="${C.white}"/><circle cx="${x - 5}" cy="127" r="3.4" fill="${C.white}"/><path d="M${x - 11} 136Q${x} 129 ${x + 11} 136Q${x + 6} 144 ${x} 144Q${x - 6} 144 ${x - 11} 136Z" fill="#d9f2ff"/>`),
  cry: bothEyes((x) => `<path d="M${x - 14} 122Q${x} 136 ${x + 14} 122" ${FACE_LINE}/><path d="M${x - 9} 133V176Q${x} 184 ${x + 9} 176V133Q${x} 140 ${x - 9} 133Z" fill="#e6f7ff" ${line(3.5)}/>`),
  swirl: bothEyes((x) => `<path d="M${x} 125q3 -4 6 0q2 7 -6 8q-11 0 -11 -9q1 -12 13 -12q14 2 14 15"/>`, ` fill="none" ${LINE}`),
  half: bothEyes((x) => `<path d="M${x - 14} 122H${x + 14}Q${x + 13} 141 ${x} 141Q${x - 13} 141 ${x - 14} 122Z" fill="${C.ink}"/><circle cx="${x + 4}" cy="128" r="3.6" fill="${C.white}"/>`),
  fire: bothEyes((x) => `<ellipse cx="${x}" cy="126" rx="14" ry="17" fill="${C.ink}"/><path d="M${x} 112Q${x + 10} 122 ${x + 8} 131Q${x + 6} 138 ${x} 138Q${x - 6} 138 ${x - 8} 131Q${x - 8} 126 ${x - 4} 122Q${x - 2} 126 ${x} 124Q${x + 2} 118 ${x} 112Z" fill="#ff8a3d"/>`),
  side: bothEyes((x) => `<ellipse cx="${x - 6}" cy="128" rx="11" ry="14" fill="${C.ink}"/><circle cx="${x - 10}" cy="122" r="4.5" fill="${C.white}"/>`),
  // 片目だけ薄く開けて、こちらの反応をうかがっている。
  peek: eyesGroup(`<path d="M73 122Q87 136 101 122" ${FACE_LINE}/>
        <path d="M140 121Q153 115 166 121V130Q164 143 153 143Q142 143 140 130Z" fill="${C.ink}"/><circle cx="157.5" cy="126" r="4.6" fill="${C.white}"/><circle cx="148" cy="135" r="2.2" fill="${C.white}"/>`),
};

const mouthLine = (d) => `<path class="mascot-mouth" d="${d}" fill="none" ${LINE}/>`;
const mouthOpen = (d, tongue) => `<g class="mascot-mouth"><path d="${d}" fill="${C.ink}"/><path d="${tongue}" fill="${C.tongue}"/></g>`;
const mouthRound = (cy, rx, ry) => `<ellipse class="mascot-mouth" cx="120" cy="${cy}" rx="${rx}" ry="${ry}" fill="${C.ink}"/>`;

const MOUTHS = {
  smile: mouthLine('M107 149Q114 157 120 150Q126 157 133 149'),
  open: mouthOpen('M104 146Q120 152 136 146Q135 169 120 169Q105 169 104 146Z', 'M111 163Q120 155 129 163Q126 169 120 169Q114 169 111 163Z'),
  big: mouthOpen('M98 144Q120 151 142 144Q141 176 120 176Q99 176 98 144Z', 'M107 168Q120 158 133 168Q128 176 120 176Q112 176 107 168Z'),
  grin: `<g class="mascot-mouth"><path d="M99 145Q120 153 141 145Q139 169 120 169Q101 169 99 145Z" fill="${C.white}" ${LINE}/><path d="M102 156Q120 162 138 156" fill="none" ${line(3)}/></g>`,
  hmm: mouthLine('M111 154Q119 148 129 152'),
  flat: mouthLine('M111 152H129'),
  gasp: mouthRound(159, 9, 12),
  o: mouthRound(155, 6, 7),
  wobble: mouthLine('M103 156Q108 149 114 155T126 155T138 153'),
  frown: mouthLine('M108 158Q120 147 132 158'),
  wail: mouthOpen('M100 168Q102 146 120 146Q138 146 140 168Q120 161 100 168Z', 'M112 164Q120 156 128 164Q120 161 112 164Z'),
  smirk: mouthLine('M109 152Q122 161 135 147'),
  smirkSmall: mouthLine('M112 147Q121 153 130 145'),
  kiss: mouthLine('M116 147Q126 149 118 153Q126 156 116 160'),
  pout: mouthLine('M112 156Q120 149 128 156'),
  tongue: `<g class="mascot-mouth"><path d="M106 149Q120 160 134 149" fill="none" ${LINE}/><path d="M121 156Q122 168 129 166Q136 163 131 152" fill="${C.tongue}" ${line(4)}/></g>`,
};

// 手の置き方（向かって左の座標。右は左右対称）。[x, y, 回転]
const ARM_POSES = {
  down: [35, 160, 30],
  up: [27, 98, -40],
  out: [30, 134, 82],
  hip: [47, 168, 62],
  chin: [92, 182, 32],
  high: [24, 104, -34],
  cheek: [58, 160, 150],
  clasp: [98, 190, 62],
  fist: [40, 128, -14],
  point: [28, 118, -52],
  hold: [66, 192, 62],
};

/** 丸い手。CSS の transform と競合しないよう、位置は内側の <rect> に持たせる。 */
function arm(side, pose, p) {
  const [x, y, r] = ARM_POSES[pose];
  const [px, rot] = side === 'l' ? [x, r] : [240 - x, -r];
  return `<g class="mascot-arm mascot-arm--${side}" id="mascot-arm-${side}">
        <rect transform="translate(${px} ${y}) rotate(${rot})" x="-13" y="-21" width="26" height="42" rx="13" fill="${p.body}" ${LINE}/>
      </g>`;
}

const drop = (x, y) => `<path d="M${x} ${y}Q${x + 13} ${y + 18} ${x + 13} ${y + 26}A13 13 0 0 1 ${x - 13} ${y + 26}Q${x - 13} ${y + 18} ${x} ${y}Z" fill="#8fd3ff" ${LINE}/>`;
const fxLines = (color, width, paths) => `<g class="mascot-fx" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">
    ${paths.map((d) => `<path d="${d}"/>`).join('\n    ')}
  </g>`;
const fxGroup = (...items) => `<g class="mascot-fx">
    ${items.join('\n    ')}
  </g>`;

const FX = {
  laugh: fxGroup(`<path d="M22 100Q16 112 20 116A6 6 0 0 0 30 112Q30 106 22 100Z" fill="#8fd3ff" ${line(4)}/>`, `<path d="M218 100Q224 112 220 116A6 6 0 0 1 210 112Q210 106 218 100Z" fill="#8fd3ff" ${line(4)}/>`),
  cheer: fxGroup(sparkle(214, 34, 12, C.amberLight), sparkle(28, 32, 9, C.violet), sparkle(230, 158, 7, C.amber), sparkle(10, 162, 6, '#ff8fab')),
  shine: fxGroup(sparkle(214, 50, 13, C.amberLight), sparkle(230, 26, 7, C.amber)),
  hearts: fxGroup(heart(212, 40, 1.5, '#ff6f91'), heart(22, 50, 1.1, '#ff9fb8'), heart(228, 78, 0.8, '#ff9fb8')),
  steam: fxLines('#ff9fb3', 5, ['M34 44Q26 34 34 26T34 10', 'M206 44Q198 34 206 26T206 10']),
  note: fxGroup('<path d="M208 56V26L228 20V48" fill="none" stroke="#a78bfa" stroke-width="5" stroke-linejoin="round"/>', '<ellipse cx="202" cy="57" rx="8" ry="6" fill="#a78bfa"/>', '<ellipse cx="222" cy="49" rx="8" ry="6" fill="#a78bfa"/>'),
  dots: `<g class="mascot-fx" fill="${C.amberLight}">
    <circle cx="196" cy="48" r="4"/>
    <circle cx="209" cy="33" r="6"/>
    <circle cx="226" cy="14" r="8"/>
  </g>`,
  bulb: fxGroup(`<g transform="translate(206 32)"><path d="M-6 14H6V22H-6Z" fill="#cfd6e6" ${line(4)}/><circle r="15" fill="#ffe27a" ${line(4)}/><path d="M-28 -4H-23M-19 -22L-15 -18M0 -28V-23M19 -22L15 -18" fill="none" ${line(4, C.amberLight)}/></g>`),
  flame: fxGroup('<path d="M26 58Q14 42 24 26Q28 36 34 32Q32 22 40 12Q42 28 50 36Q54 50 42 60Z" fill="#ff8a3d"/>', '<path d="M204 58Q192 42 202 26Q206 36 212 32Q210 22 218 12Q220 28 228 36Q232 50 220 60Z" fill="#ff8a3d"/>'),
  bang: fxLines(C.amber, 6, ['M28 62L12 50', 'M212 62L228 50', 'M22 88L6 86', 'M218 88L234 86']),
  sweat: fxGroup(drop(214, 60)),
  vein: `<g class="mascot-fx" fill="none" ${line(5, '#ff5a5f')}><path d="M208 40Q208 50 198 50M216 40Q216 50 226 50M208 68Q208 58 198 58M216 68Q216 58 226 58"/></g>`,
  breath: fxGroup(`<path d="M200 128q10 -9 18 0q12 -2 11 9q-2 10 -13 8q-10 6 -16 -2q-10 -6 0 -15Z" fill="${C.white}" ${line(4)}/>`),
  zzz: fxLines(C.indigo, 5, ['M182 50h11l-11 11h11', 'M198 30h14l-14 14h14', 'M216 6h17l-17 17h17']),
  wave: fxLines(C.amberLight, 5, ['M233 78Q239 91 236 105', 'M204 76Q210 68 220 69']),
  confetti: fxGroup(
    '<rect x="20" y="38" width="10" height="6" rx="2" transform="rotate(30 25 41)" fill="#ff7a59"/>',
    '<rect x="206" y="34" width="10" height="6" rx="2" transform="rotate(-24 211 37)" fill="#7a5cf0"/>',
    '<rect x="38" y="10" width="10" height="6" rx="2" transform="rotate(-40 43 13)" fill="#62b1ee"/>',
    '<rect x="194" y="6" width="10" height="6" rx="2" transform="rotate(50 199 9)" fill="#ffc53d"/>',
    '<circle cx="14" cy="74" r="4" fill="#ffc53d"/>',
    '<circle cx="226" cy="70" r="4" fill="#ff8fab"/>',
  ),
};

const prop = (inner, attrs = '') => `<g class="mascot-prop"${attrs}>${inner}</g>`;
const PROPS = {
  glasses: () => prop(`<circle cx="87" cy="126" r="23" fill="${C.white}" fill-opacity=".25" ${LINE}/><circle cx="153" cy="126" r="23" fill="${C.white}" fill-opacity=".25" ${LINE}/><path d="M110 122Q120 116 130 122" fill="none" ${LINE}/>`),
  // 帽子の本を手に取って読んでいる。
  reading: (p) => prop(`<path d="M60 170L120 182 180 170V210L120 222 60 210Z" fill="${p.accent}" ${LINE}/><path d="M66 166Q96 160 120 176Q144 160 174 166V202Q144 198 120 212Q96 198 66 202Z" fill="${C.white}" ${LINE}/><path d="M120 176V211" fill="none" ${line(4)}/><path d="M78 178Q92 176 108 183M78 189Q92 187 108 194M162 178Q148 176 132 183M162 189Q148 187 132 194" fill="none" ${line(4, C.page)}/>`),
  bubble: () => prop('<circle cx="146" cy="160" r="21" fill="#e2f5ff" fill-opacity=".9" stroke="#7fbfe6" stroke-width="4"/><circle cx="153" cy="152" r="5" fill="#ffffff"/>'),
  crown: () => prop(`<path d="M92 24L87 -12 104 2 120 -20 136 2 153 -12 148 24Q120 12 92 24Z" fill="${C.amberLight}" ${LINE}/><circle cx="120" cy="6" r="4.5" fill="#ff6f91"/>`, ' transform="rotate(8 120 20)"'),
  // 大賢者: 大きすぎる帽子と、ひもで結んだつけひげ。大人ぶっている子どもに見せる。
  beard: () => prop(`<path d="M40 126Q58 156 90 166M200 126Q182 156 150 166" fill="none" ${line(3)}/><path d="M86 164Q103 154 120 163Q137 154 154 164Q158 184 144 193Q137 209 120 216Q103 209 96 193Q82 184 86 164Z" fill="${C.white}" ${LINE}/><path d="M108 189Q111 198 117 202M132 189Q129 198 123 202" fill="none" ${line(4, C.page)}/>`),
  wizard: () => prop(`<path d="M72 82C82 44 98 12 146 3Q160 1 158 13Q149 23 146 34C150 52 160 68 170 82Z" fill="#6f63e8" ${LINE}/><path d="M77 64Q120 52 161 64L169 82H71Z" fill="${C.amberLight}" ${LINE}/><ellipse cx="120" cy="86" rx="80" ry="11" fill="#574bd0" ${LINE}/>${sparkle(120, 36, 12, '#ffe27a')}`, ' transform="rotate(-7 120 80)"'),
};

/**
 * Per-mood composition. `hat`: pose of the book ([x, y, rotation]; null = no book on the head),
 * `arms`: [left, right] poses, `front`: which arms are drawn in front of the body,
 * `under` / `over`: props drawn over the face (before / after the book), `tilt`: rotates the figure around its feet.
 */
const FLAT = [0, 0, 0];
const MOOD_SPECS = {
  idle: { eyes: 'open', mouth: 'smile' },
  happy: { eyes: 'joy', brows: 'up', mouth: 'open', hat: [0, 0, -3] },
  laugh: { eyes: 'squeeze', mouth: 'big', arms: ['hip', 'hip'], front: 'lr', hat: [0, -4, 5], fx: 'laugh' },
  cheer: { eyes: 'joy', brows: 'up', mouth: 'big', arms: ['up', 'up'], hat: [0, -8, 0], fx: 'cheer' },
  wave: { eyes: 'open', brows: 'up', mouth: 'open', arms: ['down', 'high'], hat: [0, 0, -4], fx: 'wave' },
  wink: { eyes: 'wink', brows: 'up', mouth: 'tongue', hat: [0, 0, 5], fx: 'shine' },
  sparkle: { eyes: 'stars', brows: 'up', mouth: 'open', arms: ['fist', 'fist'], hat: [0, -4, 0] },
  love: { eyes: 'hearts', brows: 'up', mouth: 'open', arms: ['cheek', 'cheek'], front: 'lr', hat: [0, 0, -5], fx: 'hearts' },
  shy: { eyes: 'closed', brows: 'worry', mouth: 'wobble', arms: ['cheek', 'cheek'], front: 'lr', cheeks: 'blush', hat: [0, 3, 0], fx: 'steam' },
  hum: { eyes: 'closed', brows: 'up', mouth: 'kiss', hat: [0, 0, 6], fx: 'note' },
  think: { eyes: 'look', brows: 'think', mouth: 'hmm', arms: ['down', 'chin'], front: 'r', hat: [0, 0, 5], fx: 'dots' },
  idea: { eyes: 'open', brows: 'high', mouth: 'open', arms: ['down', 'point'], hat: [0, -6, -4], fx: 'bulb' },
  study: { eyes: 'down', brows: 'soft', mouth: 'flat', arms: ['hold', 'hold'], front: 'lr', hat: null, under: ['glasses', 'reading'] },
  focus: { eyes: 'fire', brows: 'angry', mouth: 'grin', arms: ['fist', 'fist'], fx: 'flame' },
  surprise: { eyes: 'dots', brows: 'high', mouth: 'gasp', arms: ['out', 'out'], hat: [0, -18, -4], fx: 'bang' },
  oops: { eyes: 'squeeze', brows: 'worry', mouth: 'wobble', hat: [6, 2, 10], fx: 'sweat' },
  nervous: { eyes: 'dots', brows: 'worry', mouth: 'wobble', arms: ['clasp', 'clasp'], front: 'lr', fx: 'sweat' },
  teary: { eyes: 'teary', brows: 'worry', mouth: 'frown', arms: ['clasp', 'clasp'], front: 'lr', hat: [0, 3, 0] },
  cry: { eyes: 'cry', brows: 'worry', mouth: 'wail', hat: [0, 3, 4] },
  sulk: { eyes: 'side', brows: 'angry', mouth: 'pout', arms: ['hip', 'hip'], front: 'lr', cheeks: 'puff', fx: 'vein' },
  dizzy: { eyes: 'swirl', brows: 'worry', mouth: 'wobble', tilt: -5, hat: [-6, 0, -9] },
  relief: { eyes: 'closed', brows: 'soft', mouth: 'o', arms: ['clasp', 'clasp'], front: 'lr', fx: 'breath' },
  sleepy: { eyes: 'half', brows: 'worry', mouth: 'o', tilt: -4, hat: [0, 3, -5] },
  sleep: { eyes: 'closed', mouth: 'smile', tilt: -6, hat: [-4, 5, -8], under: ['bubble'], fx: 'zzz' },
  proud: { eyes: 'closed', brows: 'smug', mouth: 'smirk', arms: ['hip', 'hip'], front: 'lr', fx: 'shine' },
  pass: { eyes: 'joy', brows: 'up', mouth: 'big', arms: ['up', 'up'], hat: [0, -34, -8], fx: 'confetti' },
  king: { eyes: 'closed', brows: 'smug', mouth: 'smirk', arms: ['hip', 'hip'], front: 'lr', over: ['crown'], fx: 'shine' },
  sage: { eyes: 'peek', mouth: 'smirkSmall', arms: ['hip', 'hip'], front: 'lr', hat: null, under: ['beard'], over: ['wizard'], fx: 'shine' },
};

/**
 * Standalone SVG for a mood: `viewBox="0 0 240 240"`, transparent background, flat fills,
 * no external references. In the default colour this exact string is what
 * `assets/mascot/mascot-<mood>.svg` contains.
 * @param {string} mood one of MASCOT_MOODS (unknown values render `idle`)
 * @param {string} [color] one of MASCOT_COLOR_IDS (unknown values render `sky`)
 * @param {{ book?: string, items?: string[] }} [look] book colour and items (js/mascotItems.js)
 * @returns {string}
 */
export function mascotSvg(mood, color = MASCOT_DEFAULT_COLOR, look = {}) {
  const name = normalizeMascotMood(mood);
  const { defs, shadow, figure, fx } = mascotParts(name, color, look);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MASCOT_VIEWBOX}" width="240" height="240" data-mood="${name}" data-color="${normalizeMascotColor(color)}">
  ${defs}
  ${shadow}
  ${figure}${fx ? `\n  ${fx}` : ''}
</svg>
`;
}

/**
 * The building blocks of one mood in the 240x240 coordinate system, for compositions that
 * embed the mascot in a larger SVG (app icon, OG image templates).
 * @param {string} mood
 * @param {string} [color]
 * @param {{ book?: string, items?: string[] }} [look] book colour and items (js/mascotItems.js)
 * @returns {{ defs: string, shadow: string, figure: string, fx: string }}
 */
export function mascotParts(mood, color = MASCOT_DEFAULT_COLOR, look = {}) {
  const spec = MOOD_SPECS[normalizeMascotMood(mood)];
  const { book, items: wornIds } = normalizeMascotLook(look);
  const palette = MASCOT_PALETTES[normalizeMascotColor(color)];
  const p = { ...palette, book: MASCOT_BOOK_COLORS[book] || palette.accent };
  const items = wornIds.map((id) => MASCOT_ITEMS[id]);
  const worn = (slot) => items.filter((i) => i.slot === slot).map((i) => i.draw()).join('');
  const [armL, armR] = spec.arms || ['down', 'down'];
  const front = spec.front || '';
  const arms = [['l', armL], ['r', armR]];
  const hat = spec.hat === undefined ? FLAT : spec.hat;
  const pose = spec.tilt ? ` transform="rotate(${spec.tilt} 120 226)"` : '';
  const parts = [
    worn('back'),
    leg('l', p),
    leg('r', p),
    ...arms.filter(([side]) => !front.includes(side)).map(([side, at]) => arm(side, at, p)),
    body(p),
    worn('wear'),
    `<g class="mascot-face">
      ${[cheeks(spec.cheeks, p), EYES[spec.eyes], spec.brows && brows(spec.brows), MOUTHS[spec.mouth]].filter(Boolean).join('\n      ')}
    </g>`,
    ...(spec.under || []).map((name) => PROPS[name](p)),
    !(spec.under || []).includes('glasses') && worn('face'),
    hat && bookHat(hat, p, (spec.over || []).includes('crown') ? '' : worn('hat')),
    ...(spec.over || []).map((name) => PROPS[name](p)),
    ...arms.filter(([side]) => front.includes(side)).map(([side, at]) => arm(side, at, p)),
    worn('side'),
  ].filter(Boolean).join('\n    ');
  return {
    defs: `<defs><clipPath id="mascot-clip"><path d="${BODY_PATH}"/></clipPath></defs>`,
    shadow: `<ellipse class="mascot-shadow" cx="120" cy="230" rx="56" ry="5.5" fill="${C.shadow}" opacity=".16"/>`,
    figure: `<g class="mascot-figure"><g class="mascot-pose"${pose}><g transform="${FRAME}">
    ${parts}
  </g></g></g>`,
    fx: spec.fx ? FX[spec.fx] : '',
  };
}

// ─── Inline rendering ───────────────────────────────────────────────────────

/**
 * Make the ids inside an SVG string unique to one instance, so several inlined
 * mascots can share a document (and a clipPath inside a `display:none` copy can
 * never be the one another copy resolves to).
 * @param {string} svg
 * @param {string|number} suffix
 * @returns {string}
 */
export function scopeSvgIds(svg, suffix) {
  const tag = String(suffix).replace(/[^A-Za-z0-9_-]/g, '');
  if (!tag) return String(svg);
  return String(svg)
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${id}-${tag}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${id}-${tag})`);
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Inline markup for one mascot instance (pure; `renderMascot` puts it in the DOM).
 * @param {string} mood
 * @param {{ size?: number, animate?: boolean, label?: string, uid?: string|number, color?: string }} [options]
 *   size: rendered width/height in px (omit to size with CSS); animate: enable the CSS idle
 *   animations; label: accessible name (omit/empty = decorative, hidden from assistive tech);
 *   uid: suffix that keeps ids unique per instance; color: colour variant (default `sky`).
 * @returns {string}
 */
export function mascotMarkup(mood, { size, animate = false, label = '', uid = '', color = MASCOT_DEFAULT_COLOR, look = {} } = {}) {
  const name = normalizeMascotMood(mood);
  const id = normalizeMascotColor(color);
  const px = Number(size);
  const dims = Number.isFinite(px) && px > 0 ? ` width="${px}" height="${px}"` : '';
  const a11y = label
    ? ` role="img" aria-label="${escapeAttr(label)}"`
    : ' aria-hidden="true"';
  const cls = `mascot mascot--${name}${animate ? ' mascot--animate' : ''}`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MASCOT_VIEWBOX}"${dims} class="${cls}" data-mood="${name}" data-color="${id}"${a11y} focusable="false">`;
  const svg = mascotSvg(name, id, look).replace(/^<svg[^>]*>/, open).trim();
  return uid === '' ? svg : scopeSvgIds(svg, uid);
}

let instanceCounter = 0;
let activeColor = MASCOT_DEFAULT_COLOR;
let activeLook = normalizeMascotLook();
const lastRender = new WeakMap(); // container → { mood, options }

/** The colour `renderMascot` uses (js/mascotColor.js sets it from the learner's choice). */
export function getActiveMascotColor() {
  return activeColor;
}

/**
 * Change the colour of every mascot that is (or will be) on the page.
 * @param {string} color
 * @param {ParentNode} [root]
 */
export function setActiveMascotColor(color, root = globalThis.document) {
  activeColor = normalizeMascotColor(color);
  refreshMascots(root);
}

/** The book colour and items `renderMascot` uses (js/mascotColor.js sets them from the learner's choice). */
export function getActiveMascotLook() {
  return activeLook;
}

/** Change what every mascot that is (or will be) on the page wears. */
export function setActiveMascotLook(look, root = globalThis.document) {
  activeLook = normalizeMascotLook(look);
  refreshMascots(root);
}

/** Draw the rendered mascots under `root` again (after the colour or the look changed). */
export function refreshMascots(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const container of root.querySelectorAll('[data-mascot-key]')) {
    const last = lastRender.get(container);
    if (last) renderMascot(container, last.mood, last.options);
  }
}

/**
 * Inline the mascot into `container` so assets/mascot.css can animate it.
 * Re-rendering with the same arguments is a no-op, so running animations are not restarted.
 * Without `color` it follows the active colour and look, including that colour's habits
 * (`exact: true` keeps the mood as it is). `look` dresses this one mascot differently.
 * @param {Element|null} container
 * @param {string} mood
 * @param {{ size?: number, animate?: boolean, label?: string, color?: string, exact?: boolean, look?: object }} [options]
 * @returns {Element|null} the inlined `<svg>` element
 */
export function renderMascot(container, mood, options = {}) {
  if (!container) return null;
  const { size, animate = false, label = '' } = options;
  const color = options.color ? normalizeMascotColor(options.color) : activeColor;
  const name = options.color || options.exact ? normalizeMascotMood(mood) : mascotMoodForColor(mood, color);
  const look = normalizeMascotLook(options.look || (options.color ? {} : activeLook));
  lastRender.set(container, { mood, options });
  const key = [name, color, size ?? '', animate ? 1 : 0, label, mascotLookKey(look)].join('|');
  if (container.dataset && container.dataset.mascotKey === key) {
    const existing = container.querySelector('svg.mascot');
    if (existing) return existing;
  }
  instanceCounter += 1;
  // Static markup built by this module; the only caller-provided text (label) is attribute-escaped.
  container.innerHTML = mascotMarkup(name, { size, animate, label, color, look, uid: `m${instanceCounter}` });
  if (container.dataset) {
    container.dataset.mascotKey = key;
    container.dataset.mascotMood = name;
  }
  return container.querySelector('svg.mascot');
}

/**
 * Render every `[data-mascot]` placeholder under `root`:
 *   <span data-mascot="cheer" data-mascot-size="48" data-mascot-animate="true"></span>
 * Optional `data-mascot-label` gives the accessible name (otherwise decorative).
 * @param {ParentNode} [root]
 * @returns {number} how many placeholders were rendered
 */
export function hydrateMascots(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const slots = root.querySelectorAll('[data-mascot]');
  for (const slot of slots) {
    const size = Number(slot.getAttribute('data-mascot-size'));
    renderMascot(slot, slot.getAttribute('data-mascot'), {
      size: Number.isFinite(size) && size > 0 ? size : undefined,
      animate: slot.getAttribute('data-mascot-animate') === 'true',
      label: slot.getAttribute('data-mascot-label') || '',
    });
  }
  return slots.length;
}

// 「今日のハイライト」の絵文字（js/ui.js generateDailyHighlight）→ ナビ丸の表情。
const MOOD_BY_HIGHLIGHT_EMOJI = Object.freeze({
  '🔥': 'focus',
  '🏆': 'proud',
  '🎯': 'cheer',
  '💪': 'focus',
  '🌟': 'sparkle',
  '✨': 'sparkle',
  '📚': 'study',
  '⭐': 'wink',
  '👍': 'happy',
  '📈': 'think',
  '🌅': 'wave',
});

/**
 * Mood that matches a dashboard-highlight emoji (unknown emoji → `idle`).
 * @param {string} emoji
 * @returns {string}
 */
export function mascotMoodForEmoji(emoji) {
  return MOOD_BY_HIGHLIGHT_EMOJI[emoji] || MASCOT_DEFAULT_MOOD;
}

const MOOD_BY_MILESTONE = Object.freeze({
  master: 'proud', grandmaster: 'proud', king: 'king', emperor: 'king', wise: 'sage', sage: 'sage', legend: 'sparkle', beyond: 'sparkle',
});

/**
 * Mood that celebrates a milestone title (js/milestones.js). The higher titles make
 * ナビ丸 act grown-up: 大賢者 wears a hat that is too big and a false beard.
 * @param {string} milestoneId
 * @returns {string}
 */
export function mascotMoodForMilestone(milestoneId) {
  return MOOD_BY_MILESTONE[milestoneId] || 'cheer';
}
