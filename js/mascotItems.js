/**
 * mascotItems.js — ナビ丸の着せ替え（docs/issues/mascot-wardrobe.md）。本の色、アイテムの絵と値段（所持 XP）だけの純粋データ。
 *
 * 座標は js/mascot.js の体と同じ 240 グリッド（縮小の内側）。`slot` で重ねる場所が決まる（同じ場所に着けられるのは 1 つ）:
 *   back = 体のうしろ / wear = 体の上・顔の下 / face = 目の上 / hat = 帽子の本といっしょに動く / side = 足もとの横
 * どの表情でも口（y 176 まで）と目を隠さないように描く。
 */

const INK = '#3a2f4a';
const line = (width = 5, color = INK) => `stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
const L4 = line(4);

const star = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r * 0.56 : r;
    pts.push(`${(cx + d * Math.cos(a)).toFixed(1)} ${(cy + d * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
};

/** 本の色。選ばなければ、体の色に合わせた色（js/mascot.js のパレットの accent）になる。 */
export const MASCOT_BOOK_COLORS = Object.freeze({
  red: '#ef5a4e',
  orange: '#ff8f3f',
  yellow: '#ffc93d',
  green: '#5fc77e',
  blue: '#4c9df0',
  purple: '#7a5cf0',
  pink: '#ff8fb5',
  white: '#fff6e6',
  black: '#5a5470',
});

export const MASCOT_SLOTS = Object.freeze(['hat', 'face', 'wear', 'back', 'side']);

export const MASCOT_ITEMS = Object.freeze({
  clover: { slot: 'hat', price: 100, draw: () => `<g transform="translate(76 40) rotate(-22)"><path d="M0 4Q6 14 2 22" fill="none" ${line(4, '#3f9a5a')}/>${[0, 90, 180, 270].map((r) => `<path transform="rotate(${r + 45})" d="M0 0C-13 -5 -12 -18 -5 -18Q-1 -18 0 -14Q1 -18 5 -18C12 -18 13 -5 0 0Z" fill="#6fd08a" ${line(3.5)}/>`).join('')}</g>` },
  ribbon: { slot: 'hat', price: 300, draw: () => `<g transform="translate(74 42) rotate(-22)"><path d="M0 0Q-14 -20 -30 -15Q-36 0 -30 15Q-14 20 0 0Z" fill="#ff6f91" ${L4}/><path d="M0 0Q14 -20 30 -15Q36 0 30 15Q14 20 0 0Z" fill="#ff6f91" ${L4}/><path d="M-13 -4L-22 -7M-13 4L-22 7M13 -4L22 -7M13 4L22 7" fill="none" ${line(3)}/><circle r="8.5" fill="#ff9fb8" ${L4}/></g>` },
  crown: { slot: 'hat', price: 10000, draw: () => `<g transform="translate(120 20)"><path d="M-30 4L-36 -28 -16 -14 0 -36 16 -14 36 -28 30 4Q0 -6 -30 4Z" fill="#ffc53d" ${line()}/><circle cy="-12" r="5" fill="#ff6f91" ${line(3)}/><circle cx="-36" cy="-29" r="4" fill="#fff6e6" ${line(3)}/><circle cx="36" cy="-29" r="4" fill="#fff6e6" ${line(3)}/><circle cy="-37" r="4" fill="#fff6e6" ${line(3)}/></g>` },
  glasses: { slot: 'face', price: 500, draw: () => `<circle cx="87" cy="126" r="25" fill="#ffffff" fill-opacity=".25"/><circle cx="153" cy="126" r="25" fill="#ffffff" fill-opacity=".25"/>${[line(10), line(5, '#4fc3a1')].map((s) => `<path d="M62 126a25 25 0 1 0 50 0a25 25 0 1 0 -50 0M128 126a25 25 0 1 0 50 0a25 25 0 1 0 -50 0M112 122Q120 117 128 122M62 121L42 115M178 121L198 115" fill="none" ${s}/>`).join('')}` },
  starshades: { slot: 'face', price: 2000, draw: () => `<path d="M64 120L42 114M176 120L198 114M108 124Q120 117 132 124" fill="none" ${line(5)}/><path d="${star(86, 127, 32)}" fill="#ffd057" ${line()}/><path d="${star(154, 127, 32)}" fill="#ffd057" ${line()}/><path d="${star(86, 127, 20)}" fill="#4a3f8f"/><path d="${star(154, 127, 20)}" fill="#4a3f8f"/><path d="M80 120L86 116M148 120L154 116" fill="none" ${line(4, '#ffffff')}/>` },
  bowtie: { slot: 'wear', price: 200, draw: () => `<path d="M120 190Q102 174 86 180Q82 190 86 201Q102 206 120 190Z" fill="#5b7cfa" ${L4}/><path d="M120 190Q138 174 154 180Q158 190 154 201Q138 206 120 190Z" fill="#5b7cfa" ${L4}/><rect x="112" y="182" width="16" height="16" rx="6" fill="#8ea6ff" ${L4}/>` },
  scarf: { slot: 'wear', price: 800, draw: () => `<path d="M43 158Q68 183 120 183Q172 183 197 158Q206 172 193 187Q168 213 120 213Q72 213 47 187Q34 172 43 158Z" fill="#ff7a59" ${line()}/><path d="M66 176L58 196M97 183L94 210M143 183L146 210" fill="none" ${line(8, '#ffd9a8')}/><path d="M150 196L176 190 188 226 162 232Z" fill="#ff7a59" ${line()}/><path d="M158 216L182 210" fill="none" ${line(7, '#ffd9a8')}/><rect x="146" y="180" width="32" height="27" rx="10" transform="rotate(-12 162 193)" fill="#ff9576" ${line()}/>` },
  medal: { slot: 'wear', price: 1000, draw: () => `<path d="M88 180L112 190 120 204 128 190 152 180" fill="none" ${line(13)}/><path d="M88 180L112 190 120 204 128 190 152 180" fill="none" ${line(6, '#5b7cfa')}/><circle cx="120" cy="206" r="17" fill="#ffc53d" ${line()}/><path d="${star(120, 206, 9.5)}" fill="#fff6e6"/>` },
  overalls: { slot: 'wear', price: 1500, draw: () => `<path d="M40 148Q56 172 88 182M200 148Q184 172 152 182" fill="none" ${line(18)}/><path d="M40 148Q56 172 88 182M200 148Q184 172 152 182" fill="none" ${line(9, '#4f7fd6')}/><path d="M48 176Q70 190 84 179H156Q170 190 192 176Q186 200 170 214H126L120 206 114 214H70Q54 200 48 176Z" fill="#4f7fd6" ${line()}/><path d="M104 186H136V197Q120 204 104 197Z" fill="#7aa4ee" ${line(3.5)}/><circle cx="87" cy="182" r="6" fill="#ffc53d" ${line(3.5)}/><circle cx="153" cy="182" r="6" fill="#ffc53d" ${line(3.5)}/>` },
  happi: { slot: 'wear', price: 2500, draw: () => `<path d="M36 146Q54 180 106 180L114 214H40Q30 190 36 146ZM204 146Q186 180 134 180L126 214H200Q210 190 204 146Z" fill="#e8483f" ${line()}/><path d="M38 146Q56 178 108 180L116 212M202 146Q184 178 132 180L124 212" fill="none" ${line(17)}/><path d="M38 146Q56 178 108 180L116 212M202 146Q184 178 132 180L124 212" fill="none" ${line(8, '#fff6e6')}/><path d="M46 202l7 -7 7 7 7 -7 7 7 7 -7 7 7M152 202l7 -7 7 7 7 -7 7 7 7 -7 7 7" fill="none" ${line(4, '#ffd9a8')}/>` },
  cape: { slot: 'back', price: 4000, draw: () => `<path d="M58 78Q14 130 8 206Q22 200 36 212Q50 202 66 214H174Q190 202 204 212Q218 200 232 206Q226 130 182 78Z" fill="#d6455d" ${line()}/><path d="M34 150Q26 176 25 200M206 150Q214 176 215 200" fill="none" ${line(4, '#a92e47')}/>` },
  cloud: { slot: 'side', price: 6000, draw: () => `<g transform="translate(222 208)"><path d="M-24 14Q-36 12 -34 0Q-32 -10 -22 -9Q-18 -24 -3 -23Q9 -22 12 -11Q25 -12 26 1Q26 13 13 14Z" fill="#ffffff" ${line()}/><circle cx="-11" cy="-2" r="3" fill="${INK}"/><circle cx="6" cy="-2" r="3" fill="${INK}"/><path d="M-6 4Q-2.5 8 1 4" fill="none" ${line(3)}/><ellipse cx="-18" cy="4" rx="4" ry="2.6" fill="#ff9fb3"/><ellipse cx="13" cy="4" rx="4" ry="2.6" fill="#ff9fb3"/></g>` },
});

/**
 * 保存した見た目を、使える形にそろえる: 知らない色やアイテムを捨て、同じ場所はあとの 1 つだけにする。
 * @param {{ book?: string, items?: string[] }} [look]
 * @param {(id: string) => boolean} [owns] 持っているアイテムだけを残すとき
 * @returns {{ book: string, items: string[] }}
 */
export function normalizeMascotLook(look, owns = () => true) {
  const bySlot = new Map();
  for (const id of Array.isArray(look?.items) ? look.items : []) {
    if (Object.hasOwn(MASCOT_ITEMS, id) && owns(id)) bySlot.set(MASCOT_ITEMS[id].slot, id);
  }
  const book = typeof look?.book === 'string' && Object.hasOwn(MASCOT_BOOK_COLORS, look.book) ? look.book : '';
  return { book, items: MASCOT_SLOTS.filter((slot) => bySlot.has(slot)).map((slot) => bySlot.get(slot)) };
}

/** 見た目が同じなら同じ文字列。何も変えていなければ空。 */
export function mascotLookKey({ book = '', items = [] } = {}) {
  return book || items.length ? `${book}:${items.join('+')}` : '';
}
