/**
 * js/home.js — 全試験のトップページ（`#home`、またはハッシュなし）。
 *
 * 同じページの中で「トップページ」と「試験のページ」を切り替える。切り替えの指示は
 * js/ui.js（setExam / showHome）が出し、このモジュールは次の 2 つを受け持つ。
 *
 * - 何を表示するかを決める純粋関数（DOM・localStorage に触れない。tests/home.spec.mjs）
 * - トップページの描画と、2 つの画面の表示・非表示
 *
 * 進み具合は、試験のページの #learningStatusPanel と同じ examProgressPercent() で計算する。
 * docs/issues/exam-home.md
 */
import { EXAM_CATEGORIES, EXAM_ID_TO_HASH, toCurrentExamId } from './exams.js';
import { EXAM_LIFECYCLE } from './data/exam-lifecycle.js';
import { getActiveLifecyclePhase } from './examLifecycle.js';
import { describeExamSchedule, parseExamDate } from './examSchedule.js';
import { getExamDateEntry, getLastExamId, getQuizHistory, getUserName } from './storage.js';
import { showHomeScene } from './homeScene.js';
import { getLocale, t } from './i18n.js';

/** 試験の一覧（js/ui.js の試験メニュー）でトップページを表す、試験ではない ID。 */
export const HOME_VIEW_ID = '__home__';

/** 進み具合 100% とみなす回答数（1 試験あたり）。 */
export const PROGRESS_TARGET_QUESTIONS = 100;

/** まだ何も始めていない人に、一覧の中ですすめる試験。どちらも Foundational。 */
export const FIRST_EXAM_IDS = Object.freeze(['clf-c02', 'aif-c01']);

// ─── 純粋関数 ────────────────────────────────────────────────

/** ハッシュがトップページを指すか（ハッシュなし、または `#home`）。 */
export function isHomeHash(hash) {
  const name = String(hash || '').replace(/^#/, '').toLowerCase();
  return name === '' || name === 'home';
}

/**
 * ページを開いたときに、トップページから始めるか。index.html のインラインスクリプトも同じ判定をする。
 *
 * - ハッシュなし・`#home` … トップページ
 * - `#saa` など … その試験。ただし、前回の試験のハッシュが付いたままの URL を開き直しただけなら
 *   トップページ（#329）。試験を見ているあいだは URL に `#saa` が付くので、ブックマークや
 *   アドレスバーの候補からは、いつもこの形で開かれる。リンクをたどって来たとき（referrer あり）と
 *   再読み込み・「戻る」では、これまでどおり試験を開く。
 * - utm_medium=reminder … 前回の試験。リマインダーや通知は「今日の学習」へ直接戻るためのリンク
 *
 * @param {{ hash?: string, search?: string, lastExamId?: string, referrer?: string, navigationType?: string }} input
 */
export function startsAtHome({ hash = '', search = '', lastExamId = '', referrer = '', navigationType = '' } = {}) {
  const name = String(hash || '').replace(/^#/, '').toLowerCase();
  if (name === 'home') return true;
  if (/[?&]utm_medium=reminder(&|$)/.test(String(search || ''))) return false;
  if (!name) return true;
  const last = String(lastExamId || '');
  return Boolean(last) && (name === last || name === last.split('-')[0]) && !referrer && navigationType === 'navigate';
}

/** startsAtHome() に渡す、いま開いたページの情報。 */
export function pageVisit() {
  return {
    hash: location.hash,
    search: location.search,
    lastExamId: getLastExamId(),
    referrer: document.referrer,
    navigationType: performance.getEntriesByType('navigation')[0]?.type || '',
  };
}

/** 回答数から進み具合（0〜100 の整数）を求める。 */
export function examProgressPercent(answered) {
  const count = Math.max(0, Number(answered) || 0);
  return Math.min(100, Math.round((count / PROGRESS_TARGET_QUESTIONS) * 100));
}

/** 試験名から、どの試験にも付く "AWS Certified" を除く。 */
export function shortExamName(exam) {
  return String(exam?.title || '').replace(/^AWS Certified\s+/, '').replace(/\s+-\s+/g, ' – ');
}

/** 一覧での試験名。見出しにレベルがあるので、末尾の " – Associate" なども除く。 */
export function listExamName(exam, levelName) {
  const name = shortExamName(exam);
  const suffix = ` – ${levelName}`;
  return name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}

export function examHref(examId) {
  return `#${EXAM_ID_TO_HASH[examId] || examId}`;
}

/**
 * 改定・廃止・一般提供前の状態。発表が無ければ null。
 * `kind` は `date` の意味: 'until' = 受験できる最終日、'from' = 一般提供の開始日、
 * 'replaced' = 後継（`successor`）に切り替わる日。言語によって先に終わる試験があるので、
 * 改定予定の試験には「最終日」ではなく切り替わる日を出す（MLA-C01 の英語版は終了済み）。
 * @returns {{ status: string, kind: 'until'|'from'|'replaced'|null, date: Date|null, successor: string } | null}
 */
export function examStatus(examId, now = new Date(), lifecycle = EXAM_LIFECYCLE) {
  const phase = getActiveLifecyclePhase(lifecycle[examId], now);
  if (!phase) return null;
  const successor = lifecycle[examId].successorCode || '';
  const until = phase.until ? parseExamDate(phase.until) : null;
  if (!until) return { status: phase.status, kind: null, date: null, successor };
  if (phase.status === 'retiring') return { status: phase.status, kind: 'until', date: until, successor };
  // 改定予定・一般提供前のフェーズは、切り替わる日の前の日に終わる（js/data/exam-lifecycle.js）。
  const next = new Date(until.getFullYear(), until.getMonth(), until.getDate() + 1);
  return { status: phase.status, kind: phase.status === 'upcoming' ? 'from' : 'replaced', date: next, successor };
}

/** 受験予定日までの日数。未登録・合格済み・過ぎた日付は null。 */
export function daysToExam(entry, now = new Date()) {
  if (!entry?.date || entry.passed) return null;
  const { daysUntil } = describeExamSchedule(entry.date, now);
  return daysUntil != null && daysUntil >= 0 ? daysUntil : null;
}

/**
 * トップページに表示する内容をまとめる。
 * @param {object} input
 * @param {Array<{ id: string, code: string, title: string }>} input.exams 公開中の試験
 * @param {Array<{ examId?: string }>} [input.history] クイズの履歴（新しい順）
 * @param {string} [input.lastExamId] 最後に開いた試験
 * @param {(examId: string) => object|null} [input.examDateOf] 受験予定日
 * @param {Date} [input.now]
 * @returns {{ current: object|null, groups: Array<{ id: string, labelJa: string, labelEn: string, exams: object[] }> }}
 */
export function buildHomeModel({ exams, history = [], lastExamId = '', examDateOf = () => null, now = new Date(), lifecycle = EXAM_LIFECYCLE }) {
  const answered = new Map();
  for (const entry of history) answered.set(entry?.examId, (answered.get(entry?.examId) || 0) + 1);

  const cards = new Map(exams.map((exam) => [exam.id, {
    id: exam.id,
    code: exam.code,
    name: shortExamName(exam),
    href: examHref(exam.id),
    started: answered.has(exam.id),
    progress: examProgressPercent(answered.get(exam.id)),
    status: examStatus(exam.id, now, lifecycle),
  }]));

  // 最後に開いた試験が分からないときは、最後に問題を解いた試験。
  const currentId = [lastExamId, ...history.map((entry) => entry?.examId)]
    .map((id) => (id ? toCurrentExamId(id) : ''))
    .find((id) => cards.has(id));
  const current = currentId ? { ...cards.get(currentId), days: daysToExam(examDateOf(currentId), now) } : null;

  const groups = EXAM_CATEGORIES
    .map(({ id, labelJa, labelEn, examIds }) => ({
      id,
      labelJa,
      labelEn,
      exams: examIds.map((examId) => cards.get(examId)).filter(Boolean)
        .map((card) => ({ ...card, name: listExamName(exams.find((exam) => exam.id === card.id), labelEn) })),
    }))
    .filter((group) => group.exams.length > 0);

  return { current, groups };
}

// ─── 表示する文言 ────────────────────────────────────────────

function formatDate(date) {
  const locale = getLocale();
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : locale, { year: 'numeric', month: locale === 'ja' ? 'numeric' : 'short', day: 'numeric' });
}

/** 改定・廃止・一般提供前の試験に添える日付。 */
function statusDetail({ kind, date, successor }) {
  if (!date) return '';
  if (kind === 'from') return t('home.availableFrom', { date: formatDate(date) });
  if (kind === 'replaced') return t('home.replacedOn', { date: formatDate(date), successor });
  return t('home.lastDay', { date: formatDate(date) });
}

function daysText(days) {
  if (days === 0) return t('home.examToday');
  if (days === 1) return t('home.examTomorrow');
  return t('home.examInDays', { days });
}

// ─── DOM ─────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 進み具合の棒。数値は隣に文字で出すので、支援技術には読ませない。 */
function progressBar(progress) {
  const track = el('span', 'home-bar');
  track.setAttribute('aria-hidden', 'true');
  const fill = el('span', 'home-bar__fill');
  fill.style.width = `${progress}%`;
  track.append(fill);
  return track;
}

/** 部分の間に空白を入れて、読み上げで単語がつながらないようにする。 */
function appendParts(link, parts) {
  parts.filter(Boolean).forEach((part, index) => link.append(...(index ? [' ', part] : [part])));
  return link;
}

function examName(name) {
  const node = el('span', 'home-exam__name', name);
  node.lang = 'en';
  return node;
}

/**
 * 一覧の試験へのリンク。リンクの名前は中の文字そのもの（「SAA-C03 Solutions Architect 進み 40%」）。
 * @param {string} hint はじめての方へのひとこと（無ければ空文字）
 */
function examCard(exam, hint) {
  const link = el('a', 'home-exam');
  link.href = exam.href;
  link.dataset.homeExam = exam.id;
  let badge = null;
  let detail = '';
  if (exam.status) {
    badge = el('span', 'home-badge', t(`examLifecycle.badge.${exam.status.status}`));
    badge.dataset.status = exam.status.status;
    detail = statusDetail(exam.status);
  }
  appendParts(link, [
    el('span', 'home-exam__code', exam.code),
    badge,
    examName(exam.name),
    detail && el('span', 'home-exam__meta', detail),
    hint && el('span', 'home-exam__meta', hint),
    exam.started && el('span', 'home-exam__meta', t('home.progress', { percent: exam.progress })),
  ]);
  if (exam.started) link.append(progressBar(exam.progress));
  return link;
}

/** 前回の続きへ入る、いちばん大きなボタン。 */
function continueLink(exam) {
  const link = el('a', 'home-cta');
  link.href = exam.href;
  link.dataset.homeExam = exam.id;
  appendParts(link, [
    el('span', 'home-cta__label', t('home.continueTitle')),
    el('span', 'home-cta__code', exam.code),
    examName(exam.name),
    el('span', 'home-cta__meta', t('home.progress', { percent: exam.progress })),
    exam.days !== null && el('span', 'home-cta__meta', daysText(exam.days)),
  ]);
  link.append(progressBar(exam.progress));
  return link;
}

/** 試験の一覧まで下りるボタン。ハッシュは画面の切り替えに使っているので、リンクにはしない。 */
function chooseButton(className) {
  const button = el('button', className, t('home.choose'));
  button.type = 'button';
  button.addEventListener('click', () => {
    const heading = $('homeListTitle');
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  });
  return button;
}

function beginnerGuideLink() {
  const link = el('a', 'home-textlink', t('home.beginnerGuide'));
  link.href = '#beginner';
  return link;
}

function renderStart(box, { current }) {
  if (current) box.replaceChildren(continueLink(current), chooseButton('home-choose'));
  else box.replaceChildren(chooseButton('home-cta home-cta--choose'));
}

function renderGroups(box, { current, groups }) {
  const isJa = getLocale() === 'ja';
  const nodes = [];
  for (const group of groups) {
    const heading = el('h3', 'home-h3', isJa ? group.labelJa : group.labelEn);
    heading.id = `homeGroup-${group.id}`;
    // 見出しも試験レベルの英語名（Foundational など）。
    heading.lang = 'en';
    const list = el('ul', 'home-grid');
    // list-style を消した <ul> を、Safari の VoiceOver がリストとして読むようにする。
    list.setAttribute('role', 'list');
    list.setAttribute('aria-labelledby', heading.id);
    for (const exam of group.exams) {
      const item = el('li');
      // まだ何も始めていない人にだけ、最初の一歩になる試験を示す。
      item.append(examCard(exam, !current && FIRST_EXAM_IDS.includes(exam.id) ? t(`home.firstExam.${exam.id}`) : ''));
      list.append(item);
    }
    nodes.push(heading, list);
  }
  box.replaceChildren(...nodes);
}

/** トップページを、保存されている記録から描き直す。 */
export function renderHome({ exams, now = new Date() }) {
  const start = $('homeStart');
  const list = $('homeExams');
  if (!start || !list) return;
  const model = buildHomeModel({
    exams, history: getQuizHistory(), lastExamId: getLastExamId(), examDateOf: getExamDateEntry, now,
  });
  renderStart(start, model);
  renderGroups(list, model);
  const more = $('homeMore');
  more?.replaceChildren(beginnerGuideLink());
  showHomeScene({ name: getUserName(), returning: Boolean(model.current) });
  document.title = t('home.docTitle');
}

/**
 * 表示する画面を切り替える。`data-view` は assets/home.css と、描画前に走る index.html の
 * インラインスクリプトも使う。
 * @param {'home'|'exam'} view
 */
export function setVisibleView(view) {
  const isHome = view === 'home';
  document.documentElement.dataset.view = view;
  for (const id of ['homeMain', 'homeBrand']) $(id)?.toggleAttribute('hidden', !isHome);
  for (const id of ['examMain', 'homeLink', 'siteTitle', 'siteSubtitle']) $(id)?.toggleAttribute('hidden', isHome);
  $('skipLink')?.setAttribute('href', isHome ? '#homeMain' : '#examMain');
}

/**
 * 画面を切り替えたあと、先頭へ戻して見出し（h1）を読み上げさせる。
 * 利用者が自分で移動したときだけ呼ぶ（最初の表示では呼ばない）。
 */
export function focusViewHeading() {
  window.scrollTo(0, 0);
  // クイズなどのダイアログを開いたまま「戻る」を押したときは、ダイアログから出さない。
  if ([...document.querySelectorAll('.modal')].some((modal) => modal.style.display === 'block')) return;
  const heading = document.documentElement.dataset.view === 'home' ? $('homeTitle') : $('siteTitle');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** 「本文へ移動」。ハッシュは画面の切り替えに使っているので、変えずに本文へ移す。 */
export function wireSkipLink() {
  $('skipLink')?.addEventListener('click', (event) => {
    event.preventDefault();
    const main = $(event.currentTarget.getAttribute('href').slice(1));
    if (!main) return;
    // ふだんから tabindex を付けておくと、本文の空白をクリックしたときに Tab の開始位置が変わる。
    main.setAttribute('tabindex', '-1');
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true });
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  });
}
