/**
 * mascot.js — ブランドマスコット「ナビ助」(Navisuke) の SVG アートと描画ヘルパー。
 *
 * ナビ助は、頭にコンパスの針をのせた一頭身のキャラクター。丸い体がそのまま顔で、
 * 小さな手と足でテクテク歩く。針は気持ちに合わせて傾く。表情はころころ変わる。
 * デザインの意図・使い方のルールは docs/issues/brand-mascot.md を参照。
 *
 * このファイルがアートの唯一の原本（single source of truth）:
 *   - `mascotSvg(mood)` が 240x240 の独立した SVG 文字列を返す（純粋関数・DOM 不要）。
 *   - `assets/mascot/mascot-<mood>.svg` は `node scripts/generate-mascot.mjs` が
 *     この関数の出力をそのまま書き出したもの（tests/brand-assets.spec.mjs が一致を検査）。
 *   - 画面内では `renderMascot()` が同じ SVG をインライン展開するので、
 *     assets/mascot.css からまばたき・手振り・足踏みをアニメーションできる。
 *
 * 体（`.mascot-body`）と足のジオメトリは全ムードで同一。ムードごとに変わるのは
 * 眉・目・口・手・針の傾き・小物・エフェクトだけ。
 *
 * Pure module except `renderMascot` / `hydrateMascots`, which touch the DOM they are given.
 */

export const MASCOT_MOODS = Object.freeze([
  'idle', 'happy', 'cheer', 'think', 'sleepy', 'wave', 'surprise', 'oops', 'proud', 'sage',
]);
export const MASCOT_DEFAULT_MOOD = 'idle';
export const MASCOT_VIEWBOX = '0 0 240 240';
export const MASCOT_ASSET_DIR = './assets/mascot/';

/** Brand palette used by the artwork (documented in docs/issues/brand-mascot.md). */
export const MASCOT_COLORS = Object.freeze({
  // 体: 白い面でも暗い面でも沈まない明るさのミント。輪郭は ink。
  mint: '#4cc9b8',
  mintDark: '#2fae9f',
  mintLight: '#9beadd',
  limb: '#3fbfae',
  ink: '#1f2a40',
  amber: '#ff9900',
  amberLight: '#ffb84d',
  amberPale: '#ffc266',
  cream: '#fff6e6',
  white: '#ffffff',
  cheek: '#ff9aa8',
  tongue: '#ff8a8a',
  indigo: '#818cf8',
  violet: '#c084fc',
  shadow: '#0f1b2d',
});

/**
 * @param {string} mood
 * @returns {string} a known mood name (unknown values fall back to `idle`)
 */
export function normalizeMascotMood(mood) {
  return MASCOT_MOODS.includes(mood) ? mood : MASCOT_DEFAULT_MOOD;
}

/**
 * URL of the standalone SVG file for a mood (for `<img>` / `new Image()` / OG templates).
 * @param {string} mood
 * @param {string} [base] directory that holds the mascot files
 * @returns {string}
 */
export function mascotSrc(mood, base = MASCOT_ASSET_DIR) {
  const dir = String(base || '');
  const sep = dir === '' || dir.endsWith('/') ? '' : '/';
  return `${dir}${sep}mascot-${normalizeMascotMood(mood)}.svg`;
}

// ─── Artwork ────────────────────────────────────────────────────────────────

const C = MASCOT_COLORS;
const LINE = `stroke="${C.ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`;
const FACE_LINE = `fill="none" stroke="${C.ink}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"`;

// 丸い体 = 顔（全ムード共通）。中心 (120, 129)、足の裏は y=226。
const BODY_PATH = 'M120 58C171 58 204 88 204 130C204 174 171 200 120 200C69 200 36 174 36 130C36 88 69 58 120 58Z';

const BODY = `<g class="mascot-body" id="mascot-body">
      <path d="${BODY_PATH}" fill="${C.mint}"/>
      <g clip-path="url(#mascot-clip)">
        <path d="M24 154Q120 216 216 154V210H24Z" fill="${C.mintDark}"/>
        <ellipse cx="80" cy="79" rx="20" ry="9" transform="rotate(-28 80 79)" fill="${C.mintLight}"/>
      </g>
      <path d="${BODY_PATH}" fill="none" ${LINE}/>
    </g>`;

/** A short leg with a round boot. `side` is the viewer's side ('l' | 'r'). */
function leg(side) {
  const x = side === 'l' ? 96 : 144;
  return `<g class="mascot-leg mascot-leg--${side}" id="mascot-leg-${side}">
        <path d="M${x} 188V210" stroke="${C.ink}" stroke-width="23" stroke-linecap="round"/>
        <path d="M${x} 188V210" stroke="${C.limb}" stroke-width="13" stroke-linecap="round"/>
        <path d="M${x - 20} 226Q${x - 20} 208 ${x} 208Q${x + 20} 208 ${x + 20} 226Z" fill="${C.amber}" ${LINE}/>
      </g>`;
}

const LEGS = `${leg('l')}
      ${leg('r')}`;

/** コンパスの針。頭の上に立ち、気持ちに合わせて `tilt` 度だけ傾く。 */
function needle(tilt) {
  return `<g class="mascot-needle" id="mascot-needle"><g transform="rotate(${tilt} 120 62)">
        <path d="M120 5L136 35 120 65 104 35Z" fill="${C.cream}"/>
        <path d="M120 5L136 35H104Z" fill="${C.amber}"/>
        <path d="M120 5L136 35 120 65 104 35Z" fill="none" ${LINE}/>
        <circle cx="120" cy="35" r="4" fill="${C.ink}"/>
      </g></g>`;
}

const CHEEKS = `<g class="mascot-cheeks" fill="${C.cheek}">
        <ellipse cx="68" cy="149" rx="12" ry="7.5"/>
        <ellipse cx="172" cy="149" rx="12" ry="7.5"/>
      </g>`;

const BROWS = {
  soft: ['M77 98Q86 91 96 94', 'M163 98Q154 91 144 94'],
  up: ['M75 91Q85 83 96 87', 'M165 91Q155 83 144 87'],
  high: ['M72 82Q84 73 97 79', 'M168 82Q156 73 143 79'],
  think: ['M76 101Q87 97 98 102', 'M164 88Q153 78 142 86'],
  droopy: ['M74 104Q84 95 96 95', 'M166 104Q156 95 144 95'],
  worry: ['M72 104Q82 94 95 90', 'M168 104Q158 94 145 90'],
  smug: ['M74 98Q86 90 99 97', 'M166 87Q154 79 141 88'],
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

/** ぱっちりした目。大きいハイライトと小さいハイライトを 1 つずつ。 */
function openEyes(dx = 0, dy = 0) {
  const eye = (cx) => `<ellipse cx="${cx + dx}" cy="${124 + dy}" rx="13" ry="17" fill="${C.ink}"/>
        <circle cx="${cx + dx + 4.5}" cy="${117 + dy}" r="5.5" fill="${C.white}"/>
        <circle cx="${cx + dx - 5}" cy="${132 + dy}" r="2.6" fill="${C.white}"/>`;
  return eyesGroup(`${eye(87)}
        ${eye(153)}`);
}

const EYES = {
  open: openEyes(),
  look: openEyes(5, -5),
  joy: eyesGroup('<path d="M73 128Q87 108 101 128"/><path d="M139 128Q153 108 167 128"/>', ` ${FACE_LINE}`),
  closed: eyesGroup('<path d="M73 120Q87 134 101 120"/><path d="M139 120Q153 134 167 120"/>', ` ${FACE_LINE}`),
  squeeze: eyesGroup('<path d="M75 112L97 123 75 134"/><path d="M165 112L143 123 165 134"/>', ` ${FACE_LINE}`),
  dots: eyesGroup(`<circle cx="87" cy="122" r="18" fill="${C.white}" ${LINE}/><circle cx="87" cy="122" r="6" fill="${C.ink}"/>
        <circle cx="153" cy="122" r="18" fill="${C.white}" ${LINE}/><circle cx="153" cy="122" r="6" fill="${C.ink}"/>`),
  // 片目だけ薄く開けて、こちらの反応をうかがっている。
  peek: eyesGroup(`<path d="M73 120Q87 134 101 120" ${FACE_LINE}/>
        <path d="M140 119Q153 113 166 119V128Q164 141 153 141Q142 141 140 128Z" fill="${C.ink}"/><circle cx="157.5" cy="124" r="4.6" fill="${C.white}"/><circle cx="148" cy="133" r="2.2" fill="${C.white}"/>`),
};

const mouthLine = (d) => `<path class="mascot-mouth" d="${d}" fill="none" ${LINE}/>`;
const mouthOpen = (d, tongue) => `<g class="mascot-mouth"><path d="${d}" fill="${C.ink}"/><path d="${tongue}" fill="${C.tongue}"/></g>`;

const MOUTHS = {
  smile: mouthLine('M107 147Q114 155 120 148Q126 155 133 147'),
  open: mouthOpen('M104 144Q120 150 136 144Q135 167 120 167Q105 167 104 144Z', 'M111 161Q120 153 129 161Q126 167 120 167Q114 167 111 161Z'),
  big: mouthOpen('M98 142Q120 149 142 142Q141 174 120 174Q99 174 98 142Z', 'M107 166Q120 156 133 166Q128 174 120 174Q112 174 107 166Z'),
  hmm: mouthLine('M111 152Q119 146 129 150'),
  sleep: `<path class="mascot-mouth" d="M112 152Q120 146 128 152Q126 161 120 161Q114 161 112 152Z" fill="${C.ink}"/>`,
  gasp: `<ellipse class="mascot-mouth" cx="120" cy="157" rx="9" ry="12" fill="${C.ink}"/>`,
  wobble: mouthLine('M103 154Q108 147 114 153T126 153T138 151'),
  smirk: mouthLine('M109 150Q122 159 135 145'),
  smirkSmall: mouthLine('M112 145Q121 151 130 143'),
};

// 手の置き方（向かって左の座標。右は左右対称）。[x, y, 回転]
const ARM_POSES = {
  down: [35, 160, 30],
  up: [27, 100, -40],
  out: [24, 134, 82],
  hip: [47, 166, 62],
  chin: [92, 180, 32],
  high: [28, 96, -34],
};

/** 丸い手。CSS の transform と競合しないよう、位置は内側の <g> に持たせる。 */
function arm(side, pose) {
  const [x, y, r] = ARM_POSES[pose];
  const [px, rot] = side === 'l' ? [x, r] : [240 - x, -r];
  return `<g class="mascot-arm mascot-arm--${side}" id="mascot-arm-${side}">
        <rect transform="translate(${px} ${y}) rotate(${rot})" x="-13" y="-21" width="26" height="42" rx="13" fill="${C.limb}" ${LINE}/>
      </g>`;
}

/** Four-point compass sparkle centred on (cx, cy). */
function sparkle(cx, cy, r, fill) {
  const k = +(r * 0.3).toFixed(1);
  return `<path d="M${cx} ${cy - r}L${cx + k} ${cy - k} ${cx + r} ${cy} ${cx + k} ${cy + k} ${cx} ${cy + r} ${cx - k} ${cy + k} ${cx - r} ${cy} ${cx - k} ${cy - k}Z" fill="${fill}"/>`;
}

const FX = {
  cheer: `<g class="mascot-fx">
    ${sparkle(206, 34, 12, C.amberLight)}
    ${sparkle(36, 34, 9, C.violet)}
    ${sparkle(228, 158, 7, C.amber)}
    ${sparkle(12, 162, 6, C.amberLight)}
  </g>`,
  think: `<g class="mascot-fx" fill="${C.amberLight}">
    <circle cx="182" cy="58" r="4"/>
    <circle cx="198" cy="42" r="6"/>
    <circle cx="219" cy="22" r="9"/>
  </g>`,
  sleepy: `<g class="mascot-fx" fill="none" stroke="${C.indigo}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M170 56h11l-11 11h11"/>
    <path d="M188 33h14l-14 14h14"/>
    <path d="M209 8h17l-17 17h17"/>
  </g>`,
  wave: `<g class="mascot-fx" fill="none" stroke="${C.amberLight}" stroke-width="5" stroke-linecap="round">
    <path d="M233 58Q239 71 236 85"/>
    <path d="M192 54Q199 46 209 47"/>
  </g>`,
  surprise: `<g class="mascot-fx" fill="none" stroke="${C.amber}" stroke-width="6" stroke-linecap="round">
    <path d="M40 52L28 36"/>
    <path d="M66 36L61 18"/>
    <path d="M200 52L212 36"/>
    <path d="M174 36L179 18"/>
  </g>`,
  oops: `<g class="mascot-fx">
    <path d="M200 62Q213 80 213 88A13 13 0 0 1 187 88Q187 80 200 62Z" fill="#8fd3ff" ${LINE}/>
  </g>`,
  sage: `<g class="mascot-fx">
    ${sparkle(212, 48, 11, C.amberLight)}
    ${sparkle(30, 46, 8, C.violet)}
  </g>`,
  proud: `<g class="mascot-fx">
    ${sparkle(204, 58, 13, C.amberLight)}
    ${sparkle(222, 36, 7, C.amber)}
  </g>`,
};

// 小物。体の手前（顔より後ろか前か）に重ねる。
// 大賢者: 大きすぎる帽子と、ひもで結んだつけひげ。大人ぶっている子どもに見せる。
const SAGE_BEARD = `<g class="mascot-prop">
      <path d="M40 126Q58 156 90 164M200 126Q182 156 150 164" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linecap="round"/>
      <path d="M86 162Q103 152 120 161Q137 152 154 162Q158 182 144 191Q137 207 120 214Q103 207 96 191Q82 182 86 162Z" fill="${C.white}" ${LINE}/>
      <path d="M108 187Q111 196 117 200M132 187Q129 196 123 200" fill="none" stroke="#b9c3d6" stroke-width="4" stroke-linecap="round"/>
    </g>`;
const SAGE_HAT = `<g class="mascot-prop" transform="rotate(-7 120 80)">
      <path d="M72 84C82 46 98 14 146 5Q160 3 158 15Q149 25 146 36C150 54 160 70 170 84Z" fill="#6366f1" ${LINE}/>
      <path d="M77 66Q120 54 161 66L169 84H71Z" fill="${C.amber}" ${LINE}/>
      <ellipse cx="120" cy="88" rx="80" ry="11" fill="#4f46e5" ${LINE}/>
      ${sparkle(120, 38, 12, C.amberPale)}
    </g>`;

/**
 * Per-mood composition. `back` arms are drawn behind the body, `front` arms in front of it.
 * `needle` is the tilt of the compass needle; `tilt` rotates the whole figure around its feet.
 */
const MOOD_SPECS = {
  idle: { needle: 8, brows: 'soft', eyes: 'open', mouth: 'smile', back: [arm('l', 'down'), arm('r', 'down')] },
  happy: { needle: -12, brows: 'up', eyes: 'joy', mouth: 'open', back: [arm('l', 'down'), arm('r', 'down')] },
  cheer: { needle: 0, brows: 'up', eyes: 'joy', mouth: 'big', back: [arm('l', 'up'), arm('r', 'up')], fx: FX.cheer },
  think: { needle: 32, brows: 'think', eyes: 'look', mouth: 'hmm', back: [arm('l', 'down')], front: [arm('r', 'chin')], fx: FX.think },
  sleepy: {
    needle: -48, brows: 'droopy', eyes: 'closed', mouth: 'sleep', back: [arm('l', 'down'), arm('r', 'down')], tilt: -6, fx: FX.sleepy,
  },
  wave: { needle: 14, brows: 'up', eyes: 'open', mouth: 'open', back: [arm('l', 'down'), arm('r', 'high')], fx: FX.wave },
  surprise: { needle: 0, brows: 'high', eyes: 'dots', mouth: 'gasp', back: [arm('l', 'out'), arm('r', 'out')], fx: FX.surprise },
  oops: { needle: 58, brows: 'worry', eyes: 'squeeze', mouth: 'wobble', back: [arm('l', 'down'), arm('r', 'down')], fx: FX.oops },
  proud: { needle: 0, brows: 'smug', eyes: 'closed', mouth: 'smirk', front: [arm('l', 'hip'), arm('r', 'hip')], fx: FX.proud },
  sage: {
    needle: null, brows: null, eyes: 'peek', mouth: 'smirkSmall', under: SAGE_BEARD, over: SAGE_HAT, front: [arm('l', 'hip'), arm('r', 'hip')], fx: FX.sage,
  },
};

/**
 * Standalone SVG for a mood: `viewBox="0 0 240 240"`, transparent background, flat fills,
 * no external references. This exact string is what `assets/mascot/mascot-<mood>.svg` contains.
 * @param {string} mood one of MASCOT_MOODS (unknown values render `idle`)
 * @returns {string}
 */
export function mascotSvg(mood) {
  const name = normalizeMascotMood(mood);
  const { defs, shadow, figure, fx } = mascotParts(name);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MASCOT_VIEWBOX}" width="240" height="240" data-mood="${name}">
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
 * @returns {{ defs: string, shadow: string, figure: string, fx: string }}
 */
export function mascotParts(mood) {
  const name = normalizeMascotMood(mood);
  const spec = MOOD_SPECS[name];
  const pose = spec.tilt ? ` transform="rotate(${spec.tilt} 120 226)"` : '';
  const parts = [
    LEGS,
    ...(spec.back || []),
    spec.needle === null ? '' : needle(spec.needle),
    BODY,
    `<g class="mascot-face">
      ${[CHEEKS, spec.brows && brows(spec.brows), EYES[spec.eyes], spec.mouth && MOUTHS[spec.mouth]].filter(Boolean).join('\n      ')}
    </g>`,
    spec.under,
    spec.over,
    ...(spec.front || []),
  ].filter(Boolean).join('\n    ');
  return {
    defs: `<defs><clipPath id="mascot-clip"><path d="${BODY_PATH}"/></clipPath></defs>`,
    shadow: `<ellipse class="mascot-shadow" cx="120" cy="230" rx="62" ry="6" fill="${C.shadow}" opacity=".16"/>`,
    figure: `<g class="mascot-figure"><g class="mascot-pose"${pose}>
    ${parts}
  </g></g>`,
    fx: spec.fx || '',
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
 * @param {{ size?: number, animate?: boolean, label?: string, uid?: string|number }} [options]
 *   size: rendered width/height in px (omit to size with CSS); animate: enable the CSS idle
 *   animations; label: accessible name (omit/empty = decorative, hidden from assistive tech);
 *   uid: suffix that keeps ids unique per instance.
 * @returns {string}
 */
export function mascotMarkup(mood, { size, animate = false, label = '', uid = '' } = {}) {
  const name = normalizeMascotMood(mood);
  const px = Number(size);
  const dims = Number.isFinite(px) && px > 0 ? ` width="${px}" height="${px}"` : '';
  const a11y = label
    ? ` role="img" aria-label="${escapeAttr(label)}"`
    : ' aria-hidden="true"';
  const cls = `mascot mascot--${name}${animate ? ' mascot--animate' : ''}`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MASCOT_VIEWBOX}"${dims} class="${cls}" data-mood="${name}"${a11y} focusable="false">`;
  const svg = mascotSvg(name).replace(/^<svg[^>]*>/, open).trim();
  return uid === '' ? svg : scopeSvgIds(svg, uid);
}

let instanceCounter = 0;

/**
 * Inline the mascot into `container` so assets/mascot.css can animate it.
 * Re-rendering with the same arguments is a no-op, so running animations are not restarted.
 * @param {Element|null} container
 * @param {string} mood
 * @param {{ size?: number, animate?: boolean, label?: string }} [options]
 * @returns {Element|null} the inlined `<svg>` element
 */
export function renderMascot(container, mood, { size, animate = false, label = '' } = {}) {
  if (!container) return null;
  const name = normalizeMascotMood(mood);
  const key = [name, size ?? '', animate ? 1 : 0, label].join('|');
  if (container.dataset && container.dataset.mascotKey === key) {
    const existing = container.querySelector('svg.mascot');
    if (existing) return existing;
  }
  instanceCounter += 1;
  // Static markup built by this module; the only caller-provided text (label) is attribute-escaped.
  container.innerHTML = mascotMarkup(name, { size, animate, label, uid: `m${instanceCounter}` });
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

// 「今日のハイライト」の絵文字（js/ui.js generateDailyHighlight）→ ナビ助の表情。
const MOOD_BY_HIGHLIGHT_EMOJI = Object.freeze({
  '🔥': 'cheer',
  '🏆': 'proud',
  '🎯': 'cheer',
  '💪': 'happy',
  '🌟': 'happy',
  '✨': 'happy',
  '📚': 'happy',
  '⭐': 'happy',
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

/**
 * Mood that celebrates a milestone title (js/milestones.js). The higher titles make
 * ナビ助 act grown-up: 大賢者 wears a hat that is too big and a false beard.
 * @param {string} milestoneId
 * @returns {string}
 */
export function mascotMoodForMilestone(milestoneId) {
  if (milestoneId === 'sage') return 'sage';
  return milestoneId === 'king' || milestoneId === 'master' ? 'proud' : 'cheer';
}
