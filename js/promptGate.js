/**
 * こちらから話しかける表示どうしが重ならないようにする、小さな調整役。
 *
 * 対象は「頼まれていないのに出す」表示だけ:
 *   - シェアの提案チップ（js/shareUi.js の #sharePrompt）
 *   - フィードバックの質問カードと従来のお願いトースト（js/pulseUi.js の #pulsePromptCard / #feedbackNudge）
 *
 * それぞれの頻度（1 日 1 回まで、など）は各機能が自分で決める。ここで決めるのは
 * 「別の機能が出した直後には出さない」という間隔だけ。学習の区切りで提案が
 * 立て続けに出ると、どちらも読まれずに閉じられるため。
 *
 * 記録はページを開いている間だけ保持する（再読み込みで消える）。
 */

/** 別の機能が提案を出してから、次の提案まで空ける時間。 */
export const PROMPT_SPACING_MS = 10 * 60 * 1000;

const STATE_KEY = '__ASN_UNSOLICITED_PROMPT__';

function readState() {
  const value = globalThis[STATE_KEY];
  if (value && typeof value === 'object') return value;
  return { owner: '', at: 0 };
}

/**
 * 提案を出したことを記録する。
 * @param {string} owner 出した機能の名前（'share' | 'pulse' など）
 * @param {number} [now] ミリ秒
 */
export function recordUnsolicitedPrompt(owner, now = Date.now()) {
  globalThis[STATE_KEY] = { owner: String(owner || ''), at: Number(now) || 0 };
}

/**
 * いま提案を出してよいか。直前に出したのが自分自身なら、間隔は各機能のルールに任せる。
 * @param {string} owner
 * @param {number} [now] ミリ秒
 */
export function canShowPrompt(owner, now = Date.now()) {
  const { owner: lastOwner, at } = readState();
  if (!at || !lastOwner || lastOwner === String(owner || '')) return true;
  const elapsed = Number(now) - Number(at);
  // 時計が巻き戻った場合は待たせない。
  return !(elapsed >= 0 && elapsed < PROMPT_SPACING_MS);
}

/** テスト用: 記録を消す。 */
export function resetPromptGate() {
  delete globalThis[STATE_KEY];
}
