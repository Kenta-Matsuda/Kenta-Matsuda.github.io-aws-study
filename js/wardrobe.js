/**
 * wardrobe.js — ナビ丸の着せ替えの画面（docs/issues/mascot-wardrobe.md）。
 *
 * - 体の色と本の色は無料。アイテムは所持 XP と交換する（js/storage.js exchangeXpForItem）。
 * - 持っていないアイテムを押すと試着になり、交換ボタンが出る。持っているアイテムは、押すと着ける・はずす。
 * - 保存と塗り直しは js/mascotColor.js、絵と値段は js/mascotItems.js、枠は index.html #wardrobeModal。
 */
import { MASCOT_COLOR_IDS, MASCOT_PALETTES, getActiveMascotColor, getActiveMascotLook, renderMascot } from './mascot.js';
import { chooseMascotColor, chooseMascotLook, mascotTalk } from './mascotColor.js';
import { MASCOT_BOOK_COLORS, MASCOT_ITEMS, normalizeMascotLook } from './mascotItems.js';
import { exchangeXpForItem, getOwnedItemIds, getXpSummary } from './storage.js';
import { t, getLocale, onLocaleChange } from './i18n.js';

const ITEM_IDS = Object.keys(MASCOT_ITEMS).sort((a, b) => MASCOT_ITEMS[a].price - MASCOT_ITEMS[b].price);

/** Put an item on, or take it off when it is already worn (one item per place). */
export function toggleItem(look, id) {
  const items = look.items.includes(id) ? look.items.filter((worn) => worn !== id) : [...look.items, id];
  return normalizeMascotLook({ ...look, items });
}

const $ = (id) => document.getElementById(id);
const number = (value) => Number(value).toLocaleString(getLocale());

let trying = ''; // the item being tried on, not owned yet

function colorChoice({ group, value, color, nameKey, checked }) {
  const label = document.createElement('label');
  label.className = 'mascot-picker__color';
  const input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: group, value, checked });
  const dot = document.createElement('span');
  dot.className = 'mascot-picker__dot';
  dot.style.background = color;
  const name = document.createElement('span');
  name.textContent = t(nameKey);
  label.append(input, dot, name);
  return label;
}

function buildColors() {
  const color = getActiveMascotColor();
  const { book } = getActiveMascotLook();
  $('mascotPickerColors').replaceChildren(...MASCOT_COLOR_IDS.map((id) => colorChoice({
    group: 'mascotColor', value: id, color: MASCOT_PALETTES[id].body, nameKey: `mascot.colors.${id}.name`, checked: id === color,
  })));
  $('wardrobeBooks').replaceChildren(...['', ...Object.keys(MASCOT_BOOK_COLORS)].map((id) => colorChoice({
    group: 'mascotBook', value: id, color: MASCOT_BOOK_COLORS[id] || MASCOT_PALETTES[color].accent, nameKey: `wardrobe.books.${id || 'auto'}`, checked: id === book,
  })));
}

function buildItems() {
  $('wardrobeItems').replaceChildren(...ITEM_IDS.map((id) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wardrobe-item';
    button.dataset.item = id;
    const art = document.createElement('span');
    art.className = 'mascot-slot wardrobe-item__art';
    const name = document.createElement('span');
    name.className = 'wardrobe-item__name';
    name.textContent = t(`wardrobe.items.${id}`);
    const state = document.createElement('span');
    state.className = 'wardrobe-item__state';
    button.append(art, name, state);
    return button;
  }));
}

/** The stage at the top, the item states and the exchange button. */
function render({ mood } = {}) {
  const color = getActiveMascotColor();
  const look = getActiveMascotLook();
  const owned = getOwnedItemIds();
  const { balanceXp } = getXpSummary();
  const talk = mascotTalk(color);

  const shown = trying ? toggleItem(look, trying) : look;
  renderMascot($('mascotPickerArt'), mood || talk.mood, { animate: true, exact: true, look: shown });
  $('mascotPickerTrait').textContent = t(`mascot.colors.${color}.trait`);
  $('mascotPickerLine').textContent = t(talk.lineKey);
  $('wardrobeBalance').textContent = `${number(balanceXp)} XP`;

  for (const button of $('wardrobeItems').children) {
    const id = button.dataset.item;
    const has = owned.includes(id);
    button.setAttribute('aria-pressed', String(shown.items.includes(id)));
    button.dataset.owned = String(has);
    renderMascot(button.querySelector('.wardrobe-item__art'), 'idle', { exact: true, look: { book: look.book, items: [id] } });
    button.querySelector('.wardrobe-item__state').textContent = has ? t('wardrobe.owned') : `${number(MASCOT_ITEMS[id].price)} XP`;
  }

  // The button takes the place of the words, so the list below does not jump.
  $('mascotPickerTrait').hidden = Boolean(trying);
  $('mascotPickerLine').hidden = Boolean(trying);
  const exchange = $('wardrobeExchange');
  exchange.hidden = !trying;
  if (trying) {
    const { price } = MASCOT_ITEMS[trying];
    const short = price - balanceXp;
    exchange.disabled = short > 0;
    exchange.textContent = short > 0
      ? t('wardrobe.short', { xp: number(short) })
      : t('wardrobe.exchange', { item: t(`wardrobe.items.${trying}`), xp: number(price) });
  }
}

function pressItem(id) {
  if (getOwnedItemIds().includes(id)) {
    trying = '';
    chooseMascotLook(toggleItem(getActiveMascotLook(), id));
  } else {
    trying = trying === id ? '' : id;
  }
  $('wardrobeStatus').textContent = '';
  render();
}

function exchange(onExchanged) {
  const id = trying;
  if (!id) return;
  const { bought } = exchangeXpForItem(id, MASCOT_ITEMS[id].price);
  if (!bought) {
    render();
    return;
  }
  trying = '';
  chooseMascotLook(toggleItem(getActiveMascotLook(), id));
  render({ mood: 'cheer' });
  $('wardrobeStatus').textContent = t('wardrobe.done', { item: t(`wardrobe.items.${id}`) });
  // The button that was pressed is gone: go on from the item.
  $('wardrobeItems').querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true });
  onExchanged();
}

/**
 * @param {{ openModal: (modal: Element) => void, onExchanged: () => void }} options
 *   onExchanged: the XP left has changed (redraw where it is shown)
 */
export function initWardrobe({ openModal, onExchanged }) {
  const modal = $('wardrobeModal');
  if (!modal) return;

  const draw = () => {
    buildColors();
    buildItems();
    render();
  };
  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-open-wardrobe]')) return;
    trying = '';
    $('wardrobeStatus').textContent = '';
    draw();
    openModal(modal);
  });
  modal.addEventListener('change', ({ target }) => {
    if (target.name === 'mascotColor') chooseMascotColor(target.value);
    else if (target.name === 'mascotBook') chooseMascotLook({ ...getActiveMascotLook(), book: target.value });
    else return;
    // 「おまかせ」の丸は、体の色に合わせて変わる。
    $('wardrobeBooks').querySelector('.mascot-picker__dot').style.background = MASCOT_PALETTES[getActiveMascotColor()].accent;
    render();
  });
  $('wardrobeItems').addEventListener('click', (event) => {
    const button = event.target.closest('[data-item]');
    if (button) pressItem(button.dataset.item);
  });
  $('wardrobeExchange').addEventListener('click', () => exchange(onExchanged));
  onLocaleChange(() => { if (modal.style.display === 'block') draw(); });
}
