export function escapeHtml(input) {
  return String(input)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function escapeRegExp(input) {
  return String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CHOICE_LABEL_RE = /^\s*[A-Da-d][.．:：)）]\s*/;

/**
 * 選択肢の並びを rand の順に入れ替え、'A. ' 形式の記号を振り直す（副作用なし）。
 *
 * 静的な問題バンクは正解が A に偏っている（Associate は 65 問中 62 問が A）。そのまま出すと
 * 「とりあえず A」で当たるため、出題のたびにここで並べ替える。乱数の消費量は選択肢の数だけで
 * 決まるので、同じシードなら ja / en で同じ並びになる。
 *
 * @param {string[]} choices 'A. ' 形式の選択肢
 * @param {number} correctIndex 並べ替え前の正解の位置
 * @param {() => number} rand 0 以上 1 未満を返す関数
 * @returns {{ choices: string[], correctIndex: number }}
 */
export function shuffleChoices(choices, correctIndex, rand) {
  const order = choices.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    choices: order.map((from, to) => `${String.fromCharCode(65 + to)}. ${String(choices[from]).replace(CHOICE_LABEL_RE, '')}`),
    correctIndex: order.indexOf(correctIndex),
  };
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The same hue, dark enough for white text on it (WCAG AA, 4.5:1). Colors that already are stay as they are.
 * @param {string} hex e.g. '#f59e0b'
 */
export function labelFill(hex) {
  const rgb = String(hex).match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)?.slice(1).map((v) => parseInt(v, 16));
  if (!rgb) return hex;
  let shade = rgb;
  for (let k = 1; 1.05 / (luminance(shade) + 0.05) < 4.6; k -= 0.02) shade = rgb.map((v) => Math.round(v * k));
  return `#${shade.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
