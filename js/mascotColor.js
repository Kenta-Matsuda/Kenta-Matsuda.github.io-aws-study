/**
 * mascotColor.js — ナビ丸の色と着せ替えの保存、話しかけたときのひとこと（docs/issues/brand-mascot.md）。
 *
 * - 選んだ色は localStorage（asn_mascot_color_v1）、本の色と着けているアイテムは asn_mascot_look_v1 に
 *   だけ保存する。未保存・壊れた値は「そら」で、何も着けない。
 * - 画面のナビ丸は js/mascot.js の `setActiveMascotColor()`・`setActiveMascotLook()` が
 *   まとめて塗り直す。`<img>` や canvas で
 *   描く側（js/dailyHub.js・js/shareCard.js）は、`getActiveMascot…()` で今の姿を読む。
 * - 選ぶ画面は js/wardrobe.js。#mascotTalkBtn のマークアップは index.html、見た目は assets/mascot.css。
 */

import {
  MASCOT_CHARACTERS,
  getActiveMascotColor,
  normalizeMascotColor,
  renderMascot,
  setActiveMascotColor,
  setActiveMascotLook,
} from './mascot.js';
import { normalizeMascotLook } from './mascotItems.js';
import { getOwnedItemIds } from './storage.js';
import { t, onLocaleChange } from './i18n.js';

export const MASCOT_COLOR_STORAGE_KEY = 'asn_mascot_color_v1';
export const MASCOT_LOOK_STORAGE_KEY = 'asn_mascot_look_v1';
/** Fired on `document` after the colour or the look changed. */
export const MASCOT_COLOR_EVENT = 'asn:mascot-color';

/** @returns {string} the saved colour, or the default when nothing usable is saved */
export function loadMascotColor(storage = globalThis.localStorage) {
  try {
    return normalizeMascotColor(storage?.getItem(MASCOT_COLOR_STORAGE_KEY));
  } catch {
    return normalizeMascotColor('');
  }
}

/** @returns {{ book: string, items: string[] }} the saved look; items that are not owned are left out */
export function loadMascotLook(storage = globalThis.localStorage, owned = getOwnedItemIds()) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(MASCOT_LOOK_STORAGE_KEY) || 'null');
  } catch {
    // Blocked storage or a broken value: the plain look.
  }
  return normalizeMascotLook(saved, (id) => owned.includes(id));
}

/** Save and apply the book colour and the items. The page follows even when they cannot be saved. */
export function chooseMascotLook(look, { storage = globalThis.localStorage, doc = globalThis.document } = {}) {
  const next = normalizeMascotLook(look);
  try {
    storage?.setItem(MASCOT_LOOK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the choice lasts until the page is closed.
  }
  setActiveMascotLook(next, doc);
  doc?.dispatchEvent?.(new CustomEvent(MASCOT_COLOR_EVENT, { detail: { look: next } }));
  return next;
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

/** Read the saved colour and look, then wire the mascot that answers when it is tapped. */
export function initMascotColor() {
  setActiveMascotColor(loadMascotColor());
  setActiveMascotLook(loadMascotLook());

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
    if (line && spoken) line.textContent = t(spoken);
  });
}
