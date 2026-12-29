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
