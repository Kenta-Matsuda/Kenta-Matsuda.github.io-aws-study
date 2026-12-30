/**
 * mascotColor.js — ナビ丸の色を選ぶ設定と、話しかけたときのひとこと（docs/issues/brand-mascot.md）。
 *
 * - 選んだ色は localStorage（asn_mascot_color_v1）にだけ保存する。未保存・壊れた値は「そら」。
 * - 画面のナビ丸は js/mascot.js の `setActiveMascotColor()` がまとめて塗り直す。`<img>` や canvas で
 *   描く側（js/dailyHub.js・js/shareCard.js）は、`getActiveMascotColor()` で今の色を読む。
 * - マークアップは index.html（#mascotPicker・#mascotTalkBtn）、見た目は assets/mascot.css。
 */

import {
  MASCOT_CHARACTERS,
  MASCOT_COLOR_IDS,
  MASCOT_PALETTES,
  getActiveMascotColor,
  normalizeMascotColor,
  renderMascot,
  setActiveMascotColor,
} from './mascot.js';
import { t, onLocaleChange } from './i18n.js';

export const MASCOT_COLOR_STORAGE_KEY = 'asn_mascot_color_v1';
/** Fired on `document` after the colour changed; `event.detail.color` is the new one. */
export const MASCOT_COLOR_EVENT = 'asn:mascot-color';

/** @returns {string} the saved colour, or the default when nothing usable is saved */
export function loadMascotColor(storage = globalThis.localStorage) {
  try {
    return normalizeMascotColor(storage?.getItem(MASCOT_COLOR_STORAGE_KEY));
  } catch {
    return normalizeMascotColor('');
  }
}

/** Save and apply a colour. The page follows even when it cannot be saved. */
export function chooseMascotColor(color, { storage = globalThis.localStorage, doc = globalThis.document } = {}) {
  const id = normalizeMascotColor(color);
  try {
    storage?.setItem(MASCOT_COLOR_STORAGE_KEY, id);
  } catch {
    // Storage is full or blocked: the choice lasts until the page is closed.
  }
  setActiveMascotColor(id, doc);
  doc?.dispatchEvent?.(new CustomEvent(MASCOT_COLOR_EVENT, { detail: { color: id } }));
  return id;
}

/**
 * What the mascot says next: its three lines in turn, each with its own expression.
 * @param {string} color
 * @param {number} turn 0, 1, 2, ... (wraps around)
 * @returns {{ mood: string, lineKey: string }}
 */
export function mascotTalk(color, turn = 0) {
  const id = normalizeMascotColor(color);
  const moods = MASCOT_CHARACTERS[id].talk;
  const index = ((Math.floor(Number(turn)) || 0) % moods.length + moods.length) % moods.length;
  return { mood: moods[index], lineKey: `mascot.colors.${id}.line${index + 1}` };
}

// ─── DOM ────────────────────────────────────────────────────────────────────

function renderPicker(root) {
  const color = getActiveMascotColor();
  const { mood, lineKey } = mascotTalk(color);
  for (const input of root.querySelectorAll('input[name="mascotColor"]')) input.checked = input.value === color;
  renderMascot(root.querySelector('#mascotPickerArt'), mood, { animate: true, color });
  root.querySelector('#mascotPickerTrait').textContent = t(`mascot.colors.${color}.trait`);
  root.querySelector('#mascotPickerLine').textContent = t(lineKey);
}

function buildColors(root) {
  const list = root.querySelector('#mascotPickerColors');
  list.replaceChildren(...MASCOT_COLOR_IDS.map((id) => {
    const label = document.createElement('label');
    label.className = 'mascot-picker__color';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'mascotColor';
    input.value = id;
    const dot = document.createElement('span');
    dot.className = 'mascot-picker__dot';
    dot.style.background = MASCOT_PALETTES[id].body;
    const name = document.createElement('span');
    name.dataset.i18n = `mascot.colors.${id}.name`;
    name.textContent = t(name.dataset.i18n);
    label.append(input, dot, name);
    return label;
  }));
}

/** Read the saved colour, then wire the setting and the mascot that answers when it is tapped. */
export function initMascotColor() {
  setActiveMascotColor(loadMascotColor());

  const picker = document.getElementById('mascotPicker');
  if (picker) {
    buildColors(picker);
    renderPicker(picker);
    picker.addEventListener('change', (event) => {
      if (event.target.name !== 'mascotColor') return;
      chooseMascotColor(event.target.value);
      renderPicker(picker);
    });
  }

  const button = document.getElementById('mascotTalkBtn');
  const line = document.getElementById('mascotLine');
  let turn = 0;
  let spoken = '';
  if (button && line) {
    button.addEventListener('click', () => {
      const { mood, lineKey } = mascotTalk(getActiveMascotColor(), turn);
      turn += 1;
      spoken = lineKey;
      renderMascot(document.getElementById('highlightMascot'), mood, { animate: true, exact: true });
      line.textContent = t(lineKey);
    });
    // The line belongs to the colour that said it.
    document.addEventListener(MASCOT_COLOR_EVENT, () => {
      turn = 0;
      spoken = '';
      line.textContent = '';
    });
  }

  onLocaleChange(() => {
    if (picker) renderPicker(picker);
    if (line && spoken) line.textContent = t(spoken);
  });
}
