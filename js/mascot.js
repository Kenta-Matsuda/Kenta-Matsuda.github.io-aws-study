/**
 * mascot.js — ブランドマスコット「ナビ丸」(Navimaru) の SVG アートと描画ヘルパー。
 *
 * ナビ丸は「合格祈願のだるま」×「コンパス（ナビゲーター）」のキャラクター。
 * 紺のだるまのお腹に、アプリアイコンと同じファセットのコンパス星を抱えている。
 * デザインの意図・使い方のルールは docs/issues/brand-mascot.md を参照。
 *
 * このファイルがアートの唯一の原本（single source of truth）:
 *   - `mascotSvg(mood)` が 240x240 の独立した SVG 文字列を返す（純粋関数・DOM 不要）。
 *   - `assets/mascot/mascot-<mood>.svg` は `node scripts/generate-mascot.mjs` が
 *     この関数の出力をそのまま書き出したもの（tests/brand-assets.spec.mjs が一致を検査）。
 *   - 画面内では `renderMascot()` が同じ SVG をインライン展開するので、
 *     assets/mascot.css からまばたき・ゆらゆら・手振りをアニメーションできる。
 *
 * 体（`.mascot-body`）のジオメトリは全ムードで同一。ムードごとに変わるのは
 * 眉・目・口・手・エフェクトだけ。
 *
 * Pure module except `renderMascot` / `hydrateMascots`, which touch the DOM they are given.
 */

export const MASCOT_MOODS = Object.freeze(['idle', 'happy', 'cheer', 'think', 'sleepy', 'wave']);
export const MASCOT_DEFAULT_MOOD = 'idle';
export const MASCOT_VIEWBOX = '0 0 240 240';
export const MASCOT_ASSET_DIR = './assets/mascot/';

/** Brand palette used by the artwork (documented in docs/issues/brand-mascot.md). */
export const MASCOT_COLORS = Object.freeze({
  navy: '#26344f',
  navyDark: '#1b2538',
  navyLight: '#3d5178',
  ink: '#1f2a40',
  amber: '#ff9900',
  amberLight: '#ffb84d',
  amberPale: '#ffc266',
  cream: '#fff6e6',
  white: '#ffffff',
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

// だるまのシルエット（全ムード共通）。中心 x=120、底辺 y=214。
const BODY_PATH = 'M120 34C166 34 200 70 204 122C208 174 178 214 120 214C62 214 32 174 36 122C40 70 74 34 120 34Z';

const BODY = `<g class="mascot-body" id="mascot-body">
      <path d="${BODY_PATH}" fill="${C.navyDark}"/>
      <g clip-path="url(#mascot-clip)">
        <ellipse cx="120" cy="70" rx="150" ry="120" fill="${C.navy}"/>
        <path d="${BODY_PATH}" fill="none" stroke="${C.navyLight}" stroke-width="4"/>
      </g>
      <g class="mascot-robe" fill="${C.amberLight}">
        <path d="M56 150Q48 190 88 206Q60 186 56 150Z"/>
        <path d="M74 157Q68 184 97 198Q77 181 74 157Z"/>
        <path d="M184 150Q192 190 152 206Q180 186 184 150Z"/>
        <path d="M166 157Q172 184 143 198Q163 181 166 157Z"/>
      </g>
      <g class="mascot-star">
        <path d="M120 152L127.8 169.2 145 177 127.8 184.8 120 202 112.2 184.8 95 177 112.2 169.2Z" fill="${C.amber}"/>
        <path d="M120 177V152L112.2 169.2ZM120 177H95L112.2 169.2ZM120 177H145L127.8 169.2ZM120 177V202L112.2 184.8Z" fill="${C.amberPale}"/>
      </g>
      <ellipse cx="120" cy="100" rx="66" ry="48" fill="${C.amber}"/>
      <ellipse cx="120" cy="100" rx="60" ry="42" fill="${C.cream}"/>
    </g>`;

const CHEEKS = `<g class="mascot-cheeks" fill="none" stroke="${C.amberLight}" stroke-width="5" stroke-linecap="round">
        <path d="M70 113Q72 122 81 126"/>
        <path d="M170 113Q168 122 159 126"/>
      </g>`;

const BROWS = {
  soft: ['M77 87Q91 74 108 81', 'M163 87Q149 74 132 81'],
  up: ['M76 83Q91 68 108 76', 'M164 83Q149 68 132 76'],
  think: ['M78 86Q93 80 108 85', 'M163 80Q149 66 132 74'],
  droopy: ['M76 91Q90 80 108 82', 'M164 91Q150 80 132 82'],
};

function brows(kind) {
  const [l, r] = BROWS[kind];
  return `<g class="mascot-brows" fill="none" stroke="${C.ink}" stroke-width="8" stroke-linecap="round">
        <path d="${l}"/>
        <path d="${r}"/>
      </g>`;
}

function openEyes(dx = 0, dy = 0) {
  const eye = (cx) => `<circle cx="${cx + dx}" cy="${105 + dy}" r="11.5" fill="${C.ink}"/>
        <circle cx="${cx + dx + 3.8}" cy="${101.2 + dy}" r="3.6" fill="${C.white}"/>`;
  return `<g class="mascot-eyes" id="mascot-eyes">
        ${eye(96)}
        ${eye(144)}
      </g>`;
}

const EYES = {
  open: openEyes(),
  look: openEyes(4, -4),
  joy: `<g class="mascot-eyes" id="mascot-eyes" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linecap="round">
        <path d="M86 109Q96 95 106 109"/>
        <path d="M134 109Q144 95 154 109"/>
      </g>`,
  half: `<g class="mascot-eyes" id="mascot-eyes" fill="${C.ink}">
        <path d="M84.5 105A11.5 11.5 0 0 0 107.5 105Z"/>
        <path d="M132.5 105A11.5 11.5 0 0 0 155.5 105Z"/>
      </g>`,
};

const MOUTHS = {
  smile: `<path class="mascot-mouth" d="M110 120Q120 130 130 120" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>`,
  open: `<path class="mascot-mouth" d="M108 119Q120 122 132 119Q131 132 120 132Q109 132 108 119Z" fill="${C.ink}"/>`,
  big: `<path class="mascot-mouth" d="M106 117Q120 121 134 117Q133 135 120 135Q107 135 106 117Z" fill="${C.ink}"/>`,
  hmm: `<path class="mascot-mouth" d="M114 125L126 122" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>`,
  yawn: `<ellipse class="mascot-mouth" cx="120" cy="125" rx="4.5" ry="5.5" fill="${C.ink}"/>`,
};

/** A floating mitten hand. `side` is the viewer's side ('l' | 'r'). */
function arm(side, x, y, rotate) {
  const thumbX = side === 'l' ? 10.5 : -10.5;
  return `<g class="mascot-arm mascot-arm--${side}" id="mascot-arm-${side}">
        <g transform="translate(${x} ${y}) rotate(${rotate})">
          <rect x="-8" y="6" width="16" height="12" rx="4" fill="${C.amber}"/>
          <ellipse cy="-1" rx="11.5" ry="12.5" fill="${C.amberLight}"/>
          <circle cx="${thumbX}" cy="2" r="5" fill="${C.amberLight}"/>
        </g>
      </g>`;
}

/** Four-point compass sparkle centred on (cx, cy). */
function sparkle(cx, cy, r, fill) {
  const k = +(r * 0.3).toFixed(1);
  return `<path d="M${cx} ${cy - r}L${cx + k} ${cy - k} ${cx + r} ${cy} ${cx + k} ${cy + k} ${cx} ${cy + r} ${cx - k} ${cy + k} ${cx - r} ${cy} ${cx - k} ${cy - k}Z" fill="${fill}"/>`;
}

const FX = {
  cheer: `<g class="mascot-fx">
    ${sparkle(218, 24, 11, C.amberLight)}
    ${sparkle(20, 26, 8, C.violet)}
    ${sparkle(226, 106, 6, C.amber)}
    ${sparkle(13, 100, 5, C.amberLight)}
  </g>`,
  think: `<g class="mascot-fx" fill="${C.amberLight}">
    <circle cx="186" cy="58" r="4"/>
    <circle cx="200" cy="41" r="6"/>
    <circle cx="219" cy="21" r="9"/>
  </g>`,
  sleepy: `<g class="mascot-fx" fill="none" stroke="${C.indigo}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M168 52h11l-11 11h11"/>
    <path d="M186 29h14l-14 14h14"/>
    <path d="M207 4h17l-17 17h17"/>
  </g>`,
  wave: `<g class="mascot-fx" fill="none" stroke="${C.amberLight}" stroke-width="5" stroke-linecap="round">
    <path d="M226 52Q233 66 229 82"/>
    <path d="M187 44Q197 38 208 42"/>
  </g>`,
};

/**
 * Per-mood composition. `armsBack` are drawn behind the body, `armsFront` in front of it.
 * `tilt` rotates the whole figure around the centre of its base (a daruma wobble).
 */
const MOOD_SPECS = {
  idle: { brows: 'soft', eyes: 'open', mouth: 'smile' },
  happy: { brows: 'up', eyes: 'joy', mouth: 'open' },
  cheer: { brows: 'up', eyes: 'joy', mouth: 'big', armsFront: [arm('l', 38, 60, -22), arm('r', 202, 60, 22)], fx: FX.cheer },
  think: { brows: 'think', eyes: 'look', mouth: 'hmm', armsFront: [arm('r', 160, 152, -10)], fx: FX.think },
  sleepy: { brows: 'droopy', eyes: 'half', mouth: 'yawn', tilt: -7, fx: FX.sleepy },
  wave: { brows: 'up', eyes: 'open', mouth: 'open', armsFront: [arm('r', 207, 70, 18)], fx: FX.wave },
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
  const back = (spec.armsBack || []).join('\n      ');
  const front = (spec.armsFront || []).join('\n      ');
  const pose = spec.tilt ? ` transform="rotate(${spec.tilt} 120 214)"` : '';
  const parts = [
    back,
    BODY,
    `<g class="mascot-face">
      ${brows(spec.brows)}
      ${EYES[spec.eyes]}
      ${CHEEKS}
      ${MOUTHS[spec.mouth]}
    </g>`,
    front,
  ].filter(Boolean).join('\n    ');
  return {
    defs: `<defs><clipPath id="mascot-clip"><path d="${BODY_PATH}"/></clipPath></defs>`,
    shadow: `<ellipse class="mascot-shadow" cx="120" cy="225" rx="54" ry="6" fill="${C.shadow}" opacity=".13"/>`,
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

// 「今日のハイライト」の絵文字（js/ui.js generateDailyHighlight）→ ナビ丸の表情。
const MOOD_BY_HIGHLIGHT_EMOJI = Object.freeze({
  '🔥': 'cheer',
  '🏆': 'cheer',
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
