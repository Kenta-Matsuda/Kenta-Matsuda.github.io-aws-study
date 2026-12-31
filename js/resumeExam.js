/**
 * resumeExam.js — 途中で閉じた模擬試験を、続きから解けるように残しておく（#314）。
 *
 * - 残すのは 1 つだけ。1 問でも答えた模擬試験（mode: 'mock'）を、答えるたび・閉じるとき・画面を離れるときに保存する。
 * - 残り時間は、閉じているあいだは減らない。
 * - DOM には触れない。画面とのつなぎは js/ui.js。
 */
export const RESUME_EXAM_STORAGE_KEY = 'asn_resume_exam_v1';

/** これより古い途中の試験は出さない（問題の内容が古くなるため）。 */
export const RESUME_EXAM_MAX_AGE_MS = 30 * 86400000;

const SESSION_FIELDS = [
  'examId', 'domainId', 'mode', 'timeLimitSec', 'preGenerate', 'answers', 'currentIndex', 'combo', 'maxCombo', 'totalXpEarned',
  'sessionId', 'setId', 'attemptId', '_isOfflineExam',
];

/**
 * 途中の試験を、保存する形にする。続きがない（未回答・全問回答済み・模擬試験以外）ときは null。
 * @param {object} session js/quiz.js createQuizSession() のセッション
 * @param {{ remainingSec: number, title?: string, request?: object, now?: number }} info
 */
export function snapshotExam(session, { remainingSec, title = '', request = null, now = Date.now() }) {
  if (session?.mode !== 'mock' || session.finishedAt || !session.answers?.length) return null;
  // 生成の途中で閉じた試験は、できている問題までを出題する。
  const questions = session.questions.filter(Boolean);
  if (session.currentIndex >= questions.length) return null;
  const kept = Object.fromEntries(SESSION_FIELDS.filter((key) => session[key] !== undefined).map((key) => [key, session[key]]));
  return {
    v: 1,
    savedAt: now,
    elapsedMs: Math.max(0, now - (Number(session.startedAt) || now)),
    remainingSec: Math.max(0, Math.round(Number(remainingSec) || 0)),
    title: String(title || ''),
    request,
    session: { ...kept, questions, questionCount: questions.length },
  };
}

/** 保存した内容から、セッションを組み立て直す。 */
export function restoreSession(saved, now = Date.now()) {
  return { ...saved.session, startedAt: now - saved.elapsedMs, finishedAt: null };
}

export function saveExam(snapshot, storage = globalThis.localStorage) {
  try {
    storage.setItem(RESUME_EXAM_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false; // 保存できないブラウザーでは、これまでどおり続きは残らない
  }
}

/** @returns {ReturnType<typeof snapshotExam>} 壊れている・古いときは null */
export function loadSavedExam({ storage = globalThis.localStorage, now = Date.now() } = {}) {
  try {
    const saved = JSON.parse(storage.getItem(RESUME_EXAM_STORAGE_KEY) || 'null');
    const { session } = saved || {};
    if (saved?.v !== 1 || !(now - saved.savedAt < RESUME_EXAM_MAX_AGE_MS)) return null;
    if (!Array.isArray(session?.questions) || !Array.isArray(session.answers)) return null;
    const next = session.questions[session.currentIndex];
    return Array.isArray(next?.choices) ? saved : null;
  } catch {
    return null;
  }
}

export function clearExam(storage = globalThis.localStorage) {
  try {
    storage.removeItem(RESUME_EXAM_STORAGE_KEY);
  } catch {
    // 消せなくても、古くなれば出なくなる
  }
}
