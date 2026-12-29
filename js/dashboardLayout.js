/**
 * dashboardLayout.js — スマホを先に考えた画面の並べ方（docs/issues/mobile-first-dashboard.md）。
 *
 * 見た目の順番・Tab の順番・読み上げの順番をそろえるため、CSS の order ではなく要素そのものを動かす。
 *   - 1 列（1024px 未満）: 出題比率のグラフとフィードバック（#sidePanel）を学習内容の後ろへ、
 *     「アプリを追加」ボタンをフッターの中へ移す。
 *   - 受験日のカード: 768px 未満では閉じておく（見出しに残り日数が出る）。
 *
 * 初回の #sidePanel の移動は、描画の前に index.html の小さなスクリプトが済ませている。
 */

export const TWO_COLUMN_QUERY = '(min-width: 1024px)';
export const ROOMY_QUERY = '(min-width: 768px)';

/** 画面幅の条件を今の値と変化の両方で受け取る。matchMedia が無ければ PC 幅とみなす。 */
function watch(query, apply) {
  let mql = null;
  try {
    mql = window.matchMedia(query);
  } catch {
    /* 下で PC 幅として扱う */
  }
  apply(mql ? mql.matches : true);
  mql?.addEventListener?.('change', (event) => apply(event.matches));
}

/** 要素を動かすとフォーカスが外れるので、中にあったときは戻す。 */
function moveKeepingFocus(el, move) {
  const focused = el.contains(document.activeElement) ? document.activeElement : null;
  move();
  focused?.focus({ preventScroll: true });
}

function placeSidePanel(twoColumns) {
  const panel = document.getElementById('sidePanel');
  const main = panel?.closest('main');
  const content = main?.querySelector(':scope > section');
  if (!content) return;
  const isBefore = Boolean(panel.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (twoColumns === isBefore) return;
  moveKeepingFocus(panel, () => (twoColumns ? content.before(panel) : content.after(panel)));
}

function placeInstallButton(twoColumns) {
  const button = document.getElementById('pwaInstallBtn');
  const footer = document.querySelector('body > footer > .container');
  if (!button || !footer) return;
  if (twoColumns === (button.parentElement === document.body)) return;
  moveKeepingFocus(button, () => (twoColumns ? document.body : footer).prepend(button));
}

function wireExamDateCard() {
  const card = document.getElementById('examDateCard');
  if (!card) return;
  // 自分で開け閉めしたあとは、幅が変わってもそのままにする。
  let chosen = false;
  card.querySelector('summary')?.addEventListener('click', () => { chosen = true; });
  watch(ROOMY_QUERY, (roomy) => {
    if (!chosen) card.open = roomy;
  });
}

export function initDashboardLayout() {
  watch(TWO_COLUMN_QUERY, (twoColumns) => {
    placeSidePanel(twoColumns);
    placeInstallButton(twoColumns);
  });
  wireExamDateCard();
}

/**
 * ヘッダーの試験名。文字は常に全文で、スマホでは CSS が `short`（試験コード）を大きく出し、
 * どの試験にも付く "AWS Certified" を見えなくする（読み上げには残る）。
 */
export function setHeaderTitle(el, { title, short }) {
  if (!el) return;
  const prefix = /^AWS Certified\s+/.exec(title)?.[0] || '';
  el.dataset.short = short;
  el.textContent = title.slice(prefix.length);
  if (!prefix) return;
  const span = document.createElement('span');
  span.className = 'site-title-prefix';
  span.textContent = prefix;
  el.prepend(span);
}
