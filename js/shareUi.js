/**
 * shareUi.js — シェアカードのダイアログと、その入口（トーストのボタン・提案チップ・イベント）。
 *
 * 公開 API:
 *   initShareUi({ getContext, openModal, onXpAwarded })
 *   openShareDialog({ type, data, source })  … 開けたら true（Canvas が使えない環境では false）
 *   notifyShareMoment(kind, detail)          … 「シェアしたくなる出来事」が起きたことを知らせる
 *
 * ほかの機能からは、このモジュールを import せずに window イベントでも開ける:
 *   window.dispatchEvent(new CustomEvent('asn:share-request', { detail: { type: 'today' } }));
 *
 * X の投稿画面（web intent）には画像をあらかじめ添付できない。そのため投稿は次のどちらかで行う:
 *   - スマホ・タブレット: Web Share API に画像ファイルを渡す（共有シートから X を選ぶ）
 *   - PC: 画像をクリップボードにコピーして投稿画面を開き、貼り付けてもらう
 * どの経路でも「画像を保存」「画像をコピー」「テキストをコピー」を別ボタンで用意し、
 * 失敗したときは必ず次の手段をメッセージで案内する。
 *
 * 画像はブラウザ内で作る。外部サービスや画像ホスティングへの送信は行わない。
 */

import { trackEvent } from './analytics.js';
import { t, getLocale, onLocaleChange } from './i18n.js';
import { EXAM_MOCK_CONFIG } from './quiz.js';
import {
  addXp,
  getExamDateEntry,
  getQuizHistory,
  getStreakInfo,
  getUserName,
  getXpSummary,
  loadStudyState,
  onXpAwarded,
} from './storage.js';
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  buildShareCardModel,
  drawShareCard,
  isShareCardSupported,
  loadShareCardAssets,
  renderShareCardBlob,
} from './shareCard.js';
import {
  SHARE_BONUS_XP,
  SHARE_CARD_TYPE_IDS,
  X_POST_LIMIT,
  buildIntentUrl,
  buildResultShareData,
  buildShareDataSet,
  buildSharePostText,
  checkStreakMoment,
  claimShareBonus,
  computeShareStats,
  detectMobile,
  evaluateSharePrompt,
  getShareSummary,
  listShareCardTypes,
  loadShareState,
  localDayKey,
  markPromptAccepted,
  markPromptDismissed,
  markPromptIgnored,
  markPromptShown,
  pickInitialCardType,
  pickShareMethod,
  pickShareMoment,
  recordShare,
  registerMockResult,
  saveShareState,
  weightedLength,
} from './shareLogic.js';
import { canShowPrompt, recordUnsolicitedPrompt } from './promptGate.js';

/** ほかの機能がシェアダイアログを開くための window イベント名。detail: { type, data?, source? } */
export const SHARE_REQUEST_EVENT = 'asn:share-request';

const MODAL_ID = 'shareModal';
const PROMPT_VISIBLE_MS = 14000;
const PROMPT_CHECK_MS = 1500;
const MOMENT_TTL_MS = 2 * 60 * 60 * 1000;
const CLIPBOARD_TIMEOUT_MS = 4000;

// 同時に出すとうるさい要素（数秒で消えるトーストなど）。表示中は提案を待つ。
const BLOCKING_ELEMENT_IDS = [
  'milestoneToast', 'streakMilestoneToast', 'examPassToast', 'missionToast',
  'batchProgressToast', 'chatPanel',
];
// 閉じるまで出たままの要素。提案チップ（画面下の中央）と横に重なるときだけ待つ。
const PERSISTENT_ELEMENT_IDS = ['feedbackNudge'];
// 提案チップの幅（assets/share.css の .share-prompt の width と同じ値にする）。
const PROMPT_MAX_WIDTH = 540;
const PROMPT_SIDE_MARGIN = 24;

const TOAST_SHARE_TARGETS = [
  { toastId: 'milestoneToast', textId: 'milestoneToastText', type: 'title' },
  { toastId: 'streakMilestoneToast', textId: 'streakMilestoneToastText', type: 'streak' },
  { toastId: 'examPassToast', textId: 'examPassToastText', type: 'passed' },
];

const svg = (body) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  post: svg('<path d="M21 3L10 14M21 3l-6.5 18-4-8-8-4L21 3z"/>'),
  save: svg('<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/>'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
  text: svg('<path d="M5 6h14M5 11h14M5 16h9"/>'),
};

let options = { getContext: null, openModal: null, onXpAwarded: null, now: () => new Date() };
let initialized = false;
let ui = null;
let session = null;
let pendingMoments = [];
let promptTimer = 0;
let promptHideTimer = 0;
let promptEl = null;
let activePrompt = null;
let streakCheckTimer = 0;
let busyTimer = 0;
let summaryVerdict = null;
const lastMoments = {};
const resultVerdicts = new WeakMap();

// ─── 小さなヘルパー ──────────────────────────────────────────

const now = () => {
  try {
    const d = options.now();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  } catch {
    return new Date();
  }
};

const currentLocale = () => (getLocale() === 'ja' ? 'ja' : 'en');

function safeContext() {
  try {
    const ctx = typeof options.getContext === 'function' ? options.getContext() : null;
    return ctx && typeof ctx === 'object' ? ctx : {};
  } catch (err) {
    console.warn('[share] getContext failed:', err);
    return {};
  }
}

/** 称号 ID を現在の言語の称号名にする（辞書に無い ID は元の名前のまま）。 */
function localizedTitle(id, fallback) {
  if (!id) return String(fallback || '');
  const key = `milestones.${id}`;
  const label = t(key);
  return label !== key ? label : String(fallback || '');
}

function tabLabel(type) {
  if (type === 'weekly') return t('share.tabs.weekly');
  if (type === 'result') return t('share.tabs.result');
  if (type === 'title') return t('share.tabs.title');
  if (type === 'streak') return t('share.tabs.streak');
  if (type === 'passed') return t('share.tabs.passed');
  return t('share.tabs.today');
}

/** 試験設定に合格ラインの目安（passPct, 1〜100）があれば返す。現状の設定には無いので通常は undefined。 */
function passPctFor(examId) {
  const value = Number(EXAM_MOCK_CONFIG?.[examId]?.passPct);
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : undefined;
}

function isApplePlatform() {
  const nav = window.navigator || {};
  return /Mac|iPhone|iPad|iPod/i.test(String(nav.platform || nav.userAgent || ''));
}

const pasteKeys = () => (isApplePlatform() ? '⌘+V' : 'Ctrl+V');
const copyKeys = () => (isApplePlatform() ? '⌘+C' : 'Ctrl+C');

function applyStaticI18n(root) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
}

// ─── 学習記録 → カードの入力 ─────────────────────────────────

function collectContext(request = null) {
  const ctx = safeContext();
  const exam = ctx.exam && typeof ctx.exam === 'object' ? ctx.exam : null;
  const examId = String(exam?.id || '');
  const locale = currentLocale();
  const date = now();
  const xpSummary = getXpSummary();
  const streak = getStreakInfo();
  const stats = computeShareStats({ studyState: loadStudyState(), quizHistory: getQuizHistory(), now: date });
  const examHistory = examId ? getQuizHistory(examId) : [];
  const entry = examId ? getExamDateEntry(examId) : null;

  const dataSet = buildShareDataSet({
    name: getUserName() || '',
    exam,
    xpSummary,
    streak,
    stats,
    titleLabel: localizedTitle(xpSummary.milestoneId, xpSummary.title),
    nextTitleLabel: xpSummary.nextMilestoneId ? localizedTitle(xpSummary.nextMilestoneId, xpSummary.nextTitle) : '',
    examTotals: { answered: examHistory.length, correct: examHistory.filter((h) => h && h.isCorrect).length },
  });

  let resultData = null;
  const quiz = ctx.session;
  if (quiz && Array.isArray(quiz.answers) && quiz.answers.length > 0) {
    resultData = buildResultShareData({
      session: quiz,
      exam: examForSession(quiz, ctx) || exam,
      locale,
      passPct: passPctFor(quiz.examId),
    });
  } else if (lastMoments.result && date.getTime() - lastMoments.result.at < MOMENT_TTL_MS) {
    resultData = lastMoments.result.data;
  }
  if (request && request.type === 'result' && request.data) {
    // 道場の結果は模擬問題の結果とは別物なので、混ぜずに差し替える。
    resultData = request.data.kind === 'dojo' ? { ...request.data } : { ...(resultData || {}), ...request.data };
  }

  return {
    exam, examId, locale, date, stats, streak, dataSet, resultData, passed: Boolean(entry?.passed),
  };
}

function examForSession(quiz, ctx) {
  try {
    return typeof ctx.getExamById === 'function' && quiz?.examId ? ctx.getExamById(quiz.examId) : null;
  } catch {
    return null;
  }
}

// ─── ダイアログの DOM ────────────────────────────────────────

function dialogHtml() {
  // 並び順はスマホ（1 カラム）基準。広い画面では CSS が「プレビュー | 入力と操作」の 2 カラムに並べ替える。
  return `
    <div class="modal-content share-dialog">
      <div class="share-head">
        <h3 id="shareModalTitle" class="share-title" data-i18n="share.dialog.title"></h3>
        <button type="button" class="share-icon-btn" data-close-modal="${MODAL_ID}" data-i18n-aria="common.close">${ICONS.close}</button>
      </div>
      <div class="share-body">
        <div id="shareTabs" class="share-tabs" role="tablist" data-i18n-aria="share.dialog.tabsLabel"></div>
        <div id="sharePanel" class="share-grid" role="tabpanel">
          <div class="share-col">
            <div id="sharePreview" class="share-preview">
              <canvas id="sharePreviewCanvas" width="${SHARE_CARD_WIDTH}" height="${SHARE_CARD_HEIGHT}" aria-hidden="true"></canvas>
              <img id="sharePreviewImage" class="share-preview-image" alt="" hidden>
              <span id="sharePreviewBusy" class="share-preview-busy" data-i18n="share.dialog.previewLoading" hidden></span>
            </div>
            <div id="shareBonus" class="share-bonus">
              <span class="share-bonus-icon" aria-hidden="true">🎁</span>
              <span id="shareBonusText" class="share-bonus-text"></span>
              <span id="shareBonusMeta" class="share-bonus-meta"></span>
            </div>
            <p class="share-privacy" data-i18n="share.dialog.privacy"></p>
          </div>
          <div class="share-col">
            <div class="share-field">
              <div class="share-field-head">
                <label for="sharePostText" class="share-label" data-i18n="share.dialog.textLabel"></label>
                <span id="shareCounter" class="share-counter"></span>
              </div>
              <textarea id="sharePostText" class="share-textarea" rows="6" spellcheck="false"></textarea>
              <div class="share-field-foot">
                <span id="shareOverLimit" class="share-over" role="alert" hidden></span>
                <button type="button" id="shareResetTextBtn" class="share-link" data-i18n="share.dialog.resetText" hidden></button>
              </div>
            </div>
            <div class="share-primary">
              <button type="button" id="sharePostBtn" class="share-btn share-btn-primary">${ICONS.post}<span data-i18n="share.actions.post"></span></button>
              <p id="shareMethodHint" class="share-hint"></p>
            </div>
            <div class="share-actions">
              <button type="button" id="shareSaveBtn" class="share-btn share-btn-tile">${ICONS.save}<span data-i18n="share.actions.save"></span></button>
              <button type="button" id="shareCopyImageBtn" class="share-btn share-btn-tile">${ICONS.copy}<span data-i18n="share.actions.copyImage"></span></button>
              <button type="button" id="shareCopyTextBtn" class="share-btn share-btn-tile">${ICONS.text}<span data-i18n="share.actions.copyText"></span></button>
            </div>
            <div id="shareStatus" class="share-status" role="status" aria-live="polite" hidden>
              <span id="shareStatusText"></span>
              <button type="button" id="shareStatusOpenBtn" class="share-link share-status-open" data-i18n="share.actions.openX" hidden></button>
            </div>
            <div class="share-links">
              <button type="button" id="shareNativeBtn" class="share-link" data-i18n="share.actions.native" hidden></button>
              <button type="button" id="shareTextOnlyBtn" class="share-link" data-i18n="share.actions.textOnly"></button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
}

function ensureDialog() {
  if (ui) return ui;
  const modal = document.createElement('div');
  modal.id = MODAL_ID;
  modal.className = 'modal';
  modal.setAttribute('data-backdrop-close', 'true');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'shareModalTitle');
  modal.setAttribute('tabindex', '-1');
  modal.innerHTML = dialogHtml(); // 静的なテンプレートのみ（ユーザー入力は含まない）
  document.body.appendChild(modal);

  const $ = (id) => modal.querySelector(`#${id}`);
  ui = {
    modal,
    tabs: $('shareTabs'),
    panel: $('sharePanel'),
    preview: $('sharePreview'),
    canvas: $('sharePreviewCanvas'),
    image: $('sharePreviewImage'),
    busy: $('sharePreviewBusy'),
    text: $('sharePostText'),
    counter: $('shareCounter'),
    over: $('shareOverLimit'),
    resetBtn: $('shareResetTextBtn'),
    bonus: $('shareBonus'),
    bonusText: $('shareBonusText'),
    bonusMeta: $('shareBonusMeta'),
    postBtn: $('sharePostBtn'),
    hint: $('shareMethodHint'),
    saveBtn: $('shareSaveBtn'),
    copyImageBtn: $('shareCopyImageBtn'),
    copyTextBtn: $('shareCopyTextBtn'),
    status: $('shareStatus'),
    statusText: $('shareStatusText'),
    statusOpenBtn: $('shareStatusOpenBtn'),
    nativeBtn: $('shareNativeBtn'),
    textOnlyBtn: $('shareTextOnlyBtn'),
    imageUrl: '',
  };
  applyStaticI18n(modal);

  ui.tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-share-type]');
    if (tab) selectType(tab.dataset.shareType);
  });
  ui.tabs.addEventListener('keydown', onTabKeydown);
  ui.text.addEventListener('input', onTextInput);
  ui.resetBtn.addEventListener('click', onResetText);
  ui.postBtn.addEventListener('click', () => runAction(ui.postBtn, onPost));
  ui.saveBtn.addEventListener('click', () => runAction(ui.saveBtn, onSave));
  ui.copyImageBtn.addEventListener('click', () => runAction(ui.copyImageBtn, onCopyImage));
  ui.copyTextBtn.addEventListener('click', () => runAction(ui.copyTextBtn, onCopyText));
  ui.nativeBtn.addEventListener('click', () => runAction(ui.nativeBtn, onNativeShare));
  ui.textOnlyBtn.addEventListener('click', onTextOnly);
  ui.statusOpenBtn.addEventListener('click', () => openIntent(buildIntentUrl(ui.text.value)));
  return ui;
}

const isDialogOpen = () => Boolean(ui && ui.modal.style.display === 'block');

function showModal() {
  if (typeof options.openModal === 'function') {
    options.openModal(ui.modal);
    return;
  }
  ui.modal.style.display = 'block';
  ui.modal.focus({ preventScroll: true });
}

// ─── 開く・タブ ──────────────────────────────────────────────

/**
 * シェアダイアログを開く。
 * @param {{ type?: string, data?: object, source?: string }} [request]
 *   `data` は、その種別のカードの入力を上書きする（例: 解放したばかりの称号、節目の日数）。
 * @returns {boolean} 開けたら true。Canvas が使えない環境では false（呼び出し側がテキストのみの投稿に切り替える）。
 */
export function openShareDialog({ type = 'today', data, source = 'direct' } = {}) {
  let supported = false;
  try {
    supported = isShareCardSupported();
  } catch {
    supported = false;
  }
  if (!supported) return false;

  try {
    const requested = SHARE_CARD_TYPE_IDS.includes(type) ? type : 'today';
    const hasData = Boolean(data && typeof data === 'object');
    const request = { type: requested, data: hasData ? data : null };
    const ctx = collectContext(request);
    const types = listShareCardTypes({
      requested,
      hasResult: Boolean(ctx.resultData),
      streakDays: ctx.streak?.current,
      passed: ctx.passed,
    });
    const initial = hasData && types.includes(requested)
      ? requested
      : pickInitialCardType({ requested, types, stats: ctx.stats });

    ensureDialog();
    hidePrompt();
    session = {
      ctx,
      request,
      types,
      type: '',
      source: String(source || 'direct').slice(0, 24),
      overrides: hasData && requested !== 'result' ? { [requested]: data } : {},
      texts: new Map(),
      counted: new Set(),
      model: null,
      blob: null,
      rendering: null,
      renderSeq: 0,
      env: null,
    };
    renderTabs();
    setStatus(null);
    renderBonus(false);
    selectType(initial);
    showModal();
    trackEvent('share_open', { card_type: initial, source: session.source });
    return true;
  } catch (err) {
    console.warn('[share] open failed:', err);
    return false;
  }
}

function dataFor(type) {
  const s = session;
  if (type === 'result') return { ...(s.ctx.resultData || {}), name: s.ctx.dataSet.today.name };
  const data = { ...(s.ctx.dataSet[type] || s.ctx.dataSet.today), ...(s.overrides[type] || {}) };
  // 称号は ID で渡されていれば、いまの表示言語の名前にする。
  if (data.titleId) data.titleLabel = localizedTitle(data.titleId, data.titleLabel);
  return data;
}

function renderTabs() {
  ui.tabs.replaceChildren();
  ui.tabs.hidden = session.types.length < 2;
  for (const type of session.types) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `shareTab-${type}`;
    tab.className = 'share-tab';
    tab.dataset.shareType = type;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'sharePanel');
    tab.textContent = tabLabel(type);
    ui.tabs.appendChild(tab);
  }
}

function onTabKeydown(event) {
  if (!session) return;
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  let index = session.types.indexOf(session.type);
  if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = session.types.length - 1;
  else if (keys[event.key]) index = (index + keys[event.key] + session.types.length) % session.types.length;
  else return;
  event.preventDefault();
  selectType(session.types[index]);
  ui.tabs.querySelector(`[data-share-type="${session.type}"]`)?.focus();
}

function selectType(type) {
  const s = session;
  if (!s || !s.types.includes(type)) return;
  s.type = type;
  for (const tab of ui.tabs.querySelectorAll('[data-share-type]')) {
    const active = tab.dataset.shareType === type;
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
    if (active) tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  ui.panel.setAttribute('aria-labelledby', `shareTab-${type}`);

  const data = dataFor(type);
  s.model = buildShareCardModel(type, data, { locale: s.ctx.locale, now: s.ctx.date, t });
  ui.text.value = s.texts.has(type) ? s.texts.get(type) : defaultText(type);
  updateCounter();
  renderPreview();
}

function defaultText(type) {
  return buildSharePostText(type, dataFor(type), { locale: session.ctx.locale, t });
}

// ─── プレビューと PNG ────────────────────────────────────────

function renderPreview() {
  const s = session;
  const seq = ++s.renderSeq;
  const model = s.model;
  const ctx2d = ui.canvas.getContext('2d');
  s.blob = null;
  setPreviewImage(null);
  // すぐ終わるときはちらつかせない。時間がかかるときだけ「作成中」を出す。
  window.clearTimeout(busyTimer);
  busyTimer = window.setTimeout(() => {
    if (session === s && seq === s.renderSeq && !s.blob) ui.busy.hidden = false;
  }, 350);

  // まず画像無しですぐ描き、マスコットなどが読めたら描き直す。
  try {
    drawShareCard(ctx2d, model, {});
  } catch (err) {
    console.warn('[share] draw failed:', err);
  }

  s.rendering = (async () => {
    const assets = await loadShareCardAssets(model).catch(() => ({}));
    if (seq !== s.renderSeq) return null;
    try {
      drawShareCard(ctx2d, model, assets);
    } catch (err) {
      console.warn('[share] draw with images failed:', err);
    }
    // 描いたカードを先に画面へ出してから PNG を作る（PNG 化は同期処理で、0.1 秒ほどかかる）。
    // ボタンを押した時点で画像ができていれば、共有シートやクリップボードをすぐ呼べる。
    await afterNextPaint();
    if (seq !== s.renderSeq) return null;
    // 画像が原因で書き出せないときは、renderShareCardBlob が画像無しで描き直す。
    const blob = await renderShareCardBlob(model, { assets });
    if (seq !== s.renderSeq) return null;
    s.blob = blob;
    s.env = detectEnv(blob);
    setPreviewImage(blob, model.alt);
    window.clearTimeout(busyTimer);
    ui.busy.hidden = true;
    renderMethodHint();
    return blob;
  })().catch((err) => {
    console.warn('[share] render failed:', err);
    if (seq === s.renderSeq) {
      window.clearTimeout(busyTimer);
      ui.busy.hidden = true;
      setStatus('error', t('share.status.renderFailed'), { openLink: true });
    }
    return null;
  });
  renderMethodHint();
}

/** 次の描画が済むまで待つ（タブが裏にあって描画が止まっているときは、少し待って先へ進む）。 */
function afterNextPaint() {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 150);
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.clearTimeout(timer);
        resolve();
      }, 0);
    });
  });
}

/** プレビューを <img> にしておくと、長押し・右クリックでも保存 / コピーできる。 */
function setPreviewImage(blob, alt = '') {
  if (ui.imageUrl) {
    URL.revokeObjectURL(ui.imageUrl);
    ui.imageUrl = '';
  }
  if (!blob) {
    ui.image.hidden = true;
    ui.image.removeAttribute('src');
    return;
  }
  ui.imageUrl = URL.createObjectURL(blob);
  ui.image.src = ui.imageUrl;
  ui.image.alt = alt;
  ui.image.hidden = false;
}

/** いま表示しているカードの PNG。描画中なら終わるまで待つ（作れなければ null）。 */
async function getBlob() {
  const s = session;
  while (s && s === session && !s.blob && s.rendering) {
    const pending = s.rendering;
    await pending;
    if (s.rendering === pending) break; // 待っている間にタブが替わっていなければ終わり
  }
  return s && s === session ? s.blob : null;
}

function makeFile(blob) {
  return new File([blob], session?.model?.fileName || 'aws-study-card.png', { type: 'image/png' });
}

function detectEnv(blob) {
  const nav = window.navigator || {};
  const isMobile = detectMobile({
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    uaDataMobile: nav.userAgentData?.mobile,
  });
  let canShareFiles = false;
  if (blob && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      canShareFiles = nav.canShare({ files: [makeFile(blob)] }) === true;
    } catch {
      canShareFiles = false;
    }
  }
  const canCopyImage = Boolean(nav.clipboard && typeof nav.clipboard.write === 'function' && typeof window.ClipboardItem === 'function');
  return { isMobile, canShareFiles, canCopyImage };
}

function renderMethodHint() {
  const env = session?.env || detectEnv(null);
  const method = pickShareMethod(env);
  if (method === 'web_share') ui.hint.textContent = t('share.dialog.hintWebShare');
  else if (method === 'clipboard_intent' && env.isMobile) ui.hint.textContent = t('share.dialog.hintClipboardMobile');
  else if (method === 'clipboard_intent') ui.hint.textContent = t('share.dialog.hintClipboard', { keys: pasteKeys() });
  else ui.hint.textContent = t('share.dialog.hintDownload');
  // PC でも共有シートが使えるときは、控えめな別ボタンとして出す。
  ui.nativeBtn.hidden = !(env.canShareFiles && method !== 'web_share');
}

// ─── 投稿テキスト ────────────────────────────────────────────

function updateCounter() {
  const used = weightedLength(ui.text.value);
  const over = used - X_POST_LIMIT;
  ui.counter.textContent = t('share.dialog.counter', { count: used, limit: X_POST_LIMIT });
  ui.counter.classList.toggle('is-over', over > 0);
  ui.over.hidden = over <= 0;
  ui.over.textContent = over > 0 ? t('share.dialog.overLimit', { over }) : '';
  ui.resetBtn.hidden = !session || !session.texts.has(session.type);
}

function onTextInput() {
  if (!session) return;
  session.texts.set(session.type, ui.text.value);
  updateCounter();
}

function onResetText() {
  if (!session) return;
  session.texts.delete(session.type);
  ui.text.value = defaultText(session.type);
  updateCounter();
  ui.text.focus();
}

// ─── ステータス表示 ──────────────────────────────────────────

/**
 * @param {'info'|'success'|'error'|null} kind
 * @param {string} [message]
 * @param {{ openLink?: boolean }} [extra] openLink: 「X の投稿画面を開く」ボタンを添える
 */
function setStatus(kind, message = '', { openLink = false } = {}) {
  if (!ui) return;
  ui.status.hidden = !kind;
  ui.status.className = `share-status${kind ? ` is-${kind}` : ''}`;
  ui.statusText.textContent = kind ? message : '';
  ui.statusOpenBtn.hidden = !(kind && openLink);
}

async function runAction(button, action) {
  if (!session || button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  try {
    await action();
  } catch (err) {
    console.warn('[share] action failed:', err);
    setStatus('error', t('share.status.unexpected'), { openLink: true });
  } finally {
    button.removeAttribute('aria-busy');
  }
}

// ─── 共有の実行 ──────────────────────────────────────────────

/** X の投稿画面を開く。ポップアップがブロックされても分からないので、必ず代わりのボタンも出す。 */
function openIntent(url) {
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch (err) {
    console.warn('[share] window.open failed:', err);
  }
}

/** 一定時間で諦める（許可ダイアログなどで返ってこない API のため）。 */
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function copyImage(blob) {
  const nav = window.navigator || {};
  if (!nav.clipboard || typeof nav.clipboard.write !== 'function' || typeof window.ClipboardItem !== 'function') return false;
  try {
    await withTimeout(nav.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]), CLIPBOARD_TIMEOUT_MS);
    return true;
  } catch (err) {
    console.warn('[share] image copy failed:', err);
    return false;
  }
}

function downloadBlob(blob, fileName) {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch (err) {
    console.warn('[share] download failed:', err);
    return false;
  }
}

function trackShareClick() {
  const s = session;
  const params = { method: 'x', exam_id: s.ctx.examId };
  if (s.type === 'result' && s.ctx.resultData?.total > 0) {
    params.score_pct = Math.round((s.ctx.resultData.correct / s.ctx.resultData.total) * 100);
  }
  trackEvent('share_click', params);
}

/** 「X で投稿する」 */
async function onPost() {
  const s = session;
  const text = ui.text.value;
  const intentUrl = buildIntentUrl(text);
  trackShareClick();

  // 画像ができていれば待たずに進む（共有シートとクリップボードは、クリックの直後でないと使えない）。
  const blob = s.blob || await getBlob();
  if (!blob) {
    // 画像を作れなかった: これまでどおりテキストだけで投稿できるようにする。
    openIntent(intentUrl);
    setStatus('error', t('share.status.renderFailed'), { openLink: true });
    return;
  }

  const env = s.env || detectEnv(blob);
  let prefix = '';
  if (pickShareMethod(env) === 'web_share') {
    try {
      await window.navigator.share({ files: [makeFile(blob)], text });
      setStatus('success', t('share.status.shared'));
      completeShare('web_share');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        setStatus('info', t('share.status.shareCancelled'));
        return;
      }
      console.warn('[share] navigator.share failed:', err);
      prefix = `${t('share.status.shareFailed')} `;
    }
  }

  const copied = env.canCopyImage ? await copyImage(blob) : false;
  const saved = copied ? false : downloadBlob(blob, s.model.fileName);
  openIntent(intentUrl);
  if (copied) {
    const message = env.isMobile ? t('share.status.copiedMobile') : t('share.status.copiedDesktop', { keys: pasteKeys() });
    setStatus('success', `${prefix}${message} ${t('share.status.popupHint')}`, { openLink: true });
    completeShare('clipboard_intent');
  } else if (saved) {
    setStatus('success', `${prefix}${t('share.status.savedThenAttach', { file: s.model.fileName })} ${t('share.status.popupHint')}`, { openLink: true });
    completeShare('download_intent');
  } else {
    setStatus('error', `${prefix}${t('share.status.saveFailed')} ${t('share.status.popupHint')}`, { openLink: true });
  }
}

/** 「画像を保存」 */
async function onSave() {
  const blob = session.blob || await getBlob();
  if (!blob) {
    setStatus('error', t('share.status.renderFailed'), { openLink: true });
    return;
  }
  if (downloadBlob(blob, session.model.fileName)) {
    setStatus('success', t('share.status.imageSaved', { file: session.model.fileName }));
    completeShare('save');
  } else {
    setStatus('error', t('share.status.saveFailed'));
  }
}

/** 「画像をコピー」 */
async function onCopyImage() {
  const blob = session.blob || await getBlob();
  if (!blob) {
    setStatus('error', t('share.status.renderFailed'), { openLink: true });
    return;
  }
  if (await copyImage(blob)) {
    setStatus('success', t('share.status.imageCopied'));
    completeShare('copy_image');
  } else {
    setStatus('error', t('share.status.imageCopyFailed'));
  }
}

/** 「テキストをコピー」 */
async function onCopyText() {
  const text = ui.text.value;
  let ok = false;
  try {
    if (window.navigator.clipboard && typeof window.navigator.clipboard.writeText === 'function') {
      await withTimeout(window.navigator.clipboard.writeText(text), CLIPBOARD_TIMEOUT_MS);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      ui.text.focus();
      ui.text.select();
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
  }
  if (ok) {
    setStatus('success', t('share.status.textCopied'));
  } else {
    ui.text.focus();
    ui.text.select();
    setStatus('error', t('share.status.textCopyFailed', { keys: copyKeys() }));
  }
}

/** 「ほかのアプリで共有」（PC の共有シート） */
async function onNativeShare() {
  const blob = session.blob || await getBlob();
  if (!blob) {
    setStatus('error', t('share.status.renderFailed'), { openLink: true });
    return;
  }
  try {
    await window.navigator.share({ files: [makeFile(blob)], text: ui.text.value });
    setStatus('success', t('share.status.shared'));
    completeShare('native');
  } catch (err) {
    if (err && err.name === 'AbortError') {
      setStatus('info', t('share.status.shareCancelled'));
      return;
    }
    console.warn('[share] navigator.share failed:', err);
    setStatus('error', t('share.status.nativeFailed'));
  }
}

/** 「画像なしで X の投稿画面を開く」（従来どおりのテキスト投稿） */
function onTextOnly() {
  if (!session) return;
  trackShareClick();
  openIntent(buildIntentUrl(ui.text.value));
  setStatus('info', t('share.status.textOnlyOpened'), { openLink: true });
  completeShare('intent_text');
}

/** シェアを 1 回完了した: 回数を記録し、今日まだならボーナス XP を付ける。 */
function completeShare(method) {
  const s = session;
  if (!s) return;
  trackEvent('share_complete', { card_type: s.type, method });

  const date = now();
  let state = loadShareState();
  if (!s.counted.has(s.type)) {
    s.counted.add(s.type);
    state = recordShare(state, { type: s.type, now: date });
  }
  const claim = claimShareBonus(state, date);
  // 先に受け取り済みを保存してから XP を付ける（途中で失敗しても二重には付かない）。
  saveShareState(claim.state);

  if (claim.awarded) {
    try {
      const result = addXp({ examId: s.ctx.examId, amount: claim.amount, reason: 'share' });
      if (typeof options.onXpAwarded === 'function') options.onXpAwarded(result);
    } catch (err) {
      console.warn('[share] bonus XP failed:', err);
    }
  }
  renderBonus(claim.awarded);
  renderEntryBadges();
}

function renderBonus(justAwarded) {
  if (!ui) return;
  const summary = getShareSummary(loadShareState(), now());
  ui.bonus.classList.toggle('is-claimed', !summary.bonusAvailable);
  if (justAwarded) ui.bonusText.textContent = t('share.bonus.claimedNow', { xp: SHARE_BONUS_XP });
  else if (summary.bonusAvailable) ui.bonusText.textContent = t('share.bonus.available', { xp: SHARE_BONUS_XP });
  else ui.bonusText.textContent = t('share.bonus.claimedToday');
  const parts = [];
  if (summary.monthCount > 0) parts.push(t('share.bonus.monthCount', { count: summary.monthCount }));
  if (summary.shareStreak >= 2) parts.push(t('share.bonus.streak', { days: summary.shareStreak }));
  ui.bonusMeta.textContent = parts.join(' ・ ');
}

// ─── 入口: ダッシュボードのボタン・クイズ結果・トースト ──────────

/** ダッシュボードの「X に投稿」ボタンに、今日のボーナスが残っていることを小さく示す。 */
function renderEntryBadges() {
  const available = getShareSummary(loadShareState(), now()).bonusAvailable;
  const button = document.getElementById('tweetBtn');
  if (button) {
    let pill = button.querySelector('.share-bonus-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'share-bonus-pill';
      button.appendChild(pill);
    }
    pill.textContent = t('share.bonus.pill', { xp: SHARE_BONUS_XP });
    pill.title = t('share.bonus.available', { xp: SHARE_BONUS_XP });
    pill.hidden = !available;
  }
  if (document.getElementById('shareScoreNote')) renderSummaryNote(summaryVerdict);
}

/** クイズ結果のシェアボタンの下に、自己ベストの知らせとボーナスの案内を出す。 */
function renderSummaryNote(verdict) {
  const row = document.getElementById('quizSumShareScore');
  if (!row) return;
  let note = document.getElementById('shareScoreNote');
  if (!note) {
    note = document.createElement('p');
    note.id = 'shareScoreNote';
    note.className = 'share-row-note';
    row.appendChild(note);
  }
  summaryVerdict = verdict || null;
  const parts = [];
  if (verdict) {
    parts.push(verdict.previous == null
      ? t('share.personalBest.first', { pct: verdict.pct })
      : t('share.personalBest.improved', { prev: verdict.previous, pct: verdict.pct }));
  }
  if (getShareSummary(loadShareState(), now()).bonusAvailable) {
    parts.push(t('share.bonus.available', { xp: SHARE_BONUS_XP }));
  }
  note.textContent = parts.join(' ／ ');
  note.classList.toggle('is-best', Boolean(verdict));
  note.hidden = parts.length === 0;
}

function wireToastShare({ toastId, textId, type }) {
  const toast = document.getElementById(toastId);
  const text = document.getElementById(textId);
  if (!toast || !text || toast.querySelector('.share-toast-btn')) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'share-toast-btn';
  button.dataset.shareToast = type;
  button.textContent = t('share.toast.share');
  text.insertAdjacentElement('afterend', button);
  button.addEventListener('click', () => {
    toast.classList.add('hidden');
    const moment = lastMoments[type];
    dropPendingMoments(type);
    openShareDialog({ type, data: moment?.data, source: 'toast' });
  });

  // トーストは数秒で消える。ポインターやフォーカスが乗っている間は、押す前に消えないよう残す。
  let closedByUser = false;
  let releaseTimer = 0;
  const isHeld = () => toast.matches(':hover') || toast.contains(document.activeElement);
  toast.addEventListener('click', (event) => {
    if (event.target.closest('button')) closedByUser = true;
  }, true);
  const release = () => {
    if (isHeld() && !closedByUser) {
      releaseTimer = window.setTimeout(release, 800);
    } else {
      toast.classList.add('hidden');
    }
  };
  new MutationObserver(() => {
    if (!toast.classList.contains('hidden')) {
      closedByUser = false;
      return;
    }
    if (closedByUser || !isHeld()) return;
    toast.classList.remove('hidden');
    window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(release, 800);
  }).observe(toast, { attributes: true, attributeFilter: ['class'] });
}

function relabelToastButtons() {
  document.querySelectorAll('.share-toast-btn').forEach((button) => {
    button.textContent = t('share.toast.share');
  });
}

// ─── 出来事（moment）と提案チップ ─────────────────────────────

/**
 * 「シェアしたくなる出来事」が起きたことを知らせる（ui.js から呼ぶ）。
 * ここでは記録して提案の候補にするだけで、ダイアログは開かない。
 *
 * @param {'title'|'streak'|'passed'|'result'|'today'} kind
 * @param {object} [detail]
 *   title: { unlocked: [{ id, title, xp }] } / streak: { days } / passed: { exam } / result: { session } / today: {}
 */
export function notifyShareMoment(kind, detail = {}) {
  if (!initialized) return;
  try {
    if (kind === 'title') momentTitle(detail);
    else if (kind === 'streak') momentStreak(detail);
    else if (kind === 'passed') momentPassed(detail);
    else if (kind === 'result') momentResult(detail);
    else if (kind === 'today') queueMoment({ type: 'today' });
  } catch (err) {
    console.warn('[share] moment failed:', err);
  }
}

function momentTitle({ unlocked } = {}) {
  const latest = Array.isArray(unlocked) ? unlocked[unlocked.length - 1] : null;
  if (!latest) return;
  const data = {
    titleId: String(latest.id || ''),
    titleLabel: localizedTitle(latest.id, latest.title),
    milestoneXp: Number(latest.xp) || 0,
    fresh: true,
  };
  queueMoment({ type: 'title', data });
}

function momentStreak({ days } = {}) {
  const count = Math.round(Number(days) || 0);
  if (count < 1) return;
  const info = getStreakInfo();
  saveShareState(checkStreakMoment(loadShareState(), { days: count, hadActivityToday: true, now: now() }).state);
  queueMoment({ type: 'streak', data: { days: Math.max(count, Number(info?.current) || 0), fresh: true }, days: count });
}

function momentPassed({ exam } = {}) {
  if (!exam || !exam.code) return;
  queueMoment({ type: 'passed', data: { examCode: exam.code, examTitle: exam.title || '' }, code: exam.code });
}

function momentResult({ session: quiz } = {}) {
  if (!quiz || !Array.isArray(quiz.answers) || quiz.answers.length === 0) {
    renderSummaryNote(null);
    return;
  }
  const ctx = safeContext();
  const data = buildResultShareData({
    session: quiz,
    exam: examForSession(quiz, ctx) || ctx.exam || null,
    locale: currentLocale(),
    passPct: passPctFor(quiz.examId),
  });
  data.name = getUserName() || '';
  lastMoments.result = { data, at: now().getTime() };

  // 同じセッションの結果画面が描き直されても、自己ベストの判定は 1 回だけにする。
  let verdict = resultVerdicts.get(quiz);
  if (verdict === undefined) {
    verdict = null;
    if (quiz.mode === 'mock' && !quiz._isDailyChallenge && data.total > 0) {
      const pct = Math.round((data.correct / data.total) * 100);
      const res = registerMockResult(loadShareState(), { examId: quiz.examId, pct, total: data.total });
      saveShareState(res.state);
      if (res.personalBest) {
        verdict = { pct, previous: res.previousBest };
        queueMoment({ type: 'result', data, pct });
      }
    }
    resultVerdicts.set(quiz, verdict);
  }
  renderSummaryNote(verdict);
}

function queueMoment(moment) {
  const entry = { ...moment, createdAt: now().getTime() };
  if (entry.data) lastMoments[entry.type] = { data: entry.data, at: entry.createdAt };
  pendingMoments.push(entry);
  if (!promptTimer) promptTimer = window.setInterval(checkPrompt, PROMPT_CHECK_MS);
}

function dropPendingMoments(type) {
  pendingMoments = pendingMoments.filter((m) => m.type !== type);
}

function stopPromptTimer() {
  window.clearInterval(promptTimer);
  promptTimer = 0;
}

function isUiBusy() {
  if (document.hidden) return true;
  for (const modal of document.querySelectorAll('.modal')) {
    if (modal.style.display === 'block') return true;
  }
  for (const id of BLOCKING_ELEMENT_IDS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return true;
  }
  for (const id of PERSISTENT_ELEMENT_IDS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden') && overlapsPromptZone(el)) return true;
  }
  // フィードバックの質問カード（js/pulseUi.js）とは同時に出さず、出た直後もしばらく待つ。
  const pulseCard = document.getElementById('pulsePromptCard');
  if (pulseCard && !pulseCard.hidden) return true;
  if (!canShowPrompt('share')) return true;
  return false;
}

/** 提案チップを出す場所（画面下の中央）と、要素が横方向に重なるか。 */
function overlapsPromptZone(el) {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const viewport = window.innerWidth || document.documentElement.clientWidth || 0;
  const width = Math.min(PROMPT_MAX_WIDTH, viewport - PROMPT_SIDE_MARGIN);
  const left = (viewport - width) / 2;
  const gap = 12;
  return rect.right + gap > left && rect.left - gap < left + width;
}

function checkPrompt() {
  const date = now();
  const today = localDayKey(date);
  pendingMoments = pendingMoments.filter((m) => (
    date.getTime() - m.createdAt < MOMENT_TTL_MS && localDayKey(new Date(m.createdAt)) === today
  ));
  if (!pendingMoments.length) {
    stopPromptTimer();
    return;
  }
  if (activePrompt) return;
  const state = loadShareState();
  const verdict = evaluateSharePrompt(state, { now: date, busy: isUiBusy() });
  if (verdict.reason === 'busy') return; // クイズ中・ほかの表示が出ている間は待つ
  const moment = pickShareMoment(pendingMoments);
  pendingMoments = [];
  stopPromptTimer();
  if (!verdict.show || !moment) return; // 今日はもう出した / 間隔を空けている
  saveShareState(markPromptShown(state, date));
  showPrompt(moment);
}

function promptHeadline(moment) {
  if (moment.type === 'title') {
    return t('share.prompt.title', { title: localizedTitle(moment.data?.titleId, moment.data?.titleLabel) });
  }
  if (moment.type === 'streak') return t('share.prompt.streak', { days: moment.days });
  if (moment.type === 'passed') return t('share.prompt.passed', { code: moment.code });
  if (moment.type === 'result') return t('share.prompt.result', { pct: moment.pct });
  return t('share.prompt.today');
}

function ensurePrompt() {
  if (promptEl) return promptEl;
  const el = document.createElement('div');
  el.id = 'sharePrompt';
  el.className = 'share-prompt';
  el.setAttribute('role', 'region');
  el.hidden = true;

  const body = document.createElement('div');
  body.className = 'share-prompt-body';
  body.setAttribute('aria-live', 'polite');
  const headline = document.createElement('strong');
  headline.id = 'sharePromptTitle';
  headline.className = 'share-prompt-title';
  const sub = document.createElement('span');
  sub.id = 'sharePromptSub';
  sub.className = 'share-prompt-sub';
  body.append(headline, sub);

  const go = document.createElement('button');
  go.type = 'button';
  go.id = 'sharePromptGoBtn';
  go.className = 'share-prompt-go';
  const close = document.createElement('button');
  close.type = 'button';
  close.id = 'sharePromptCloseBtn';
  close.className = 'share-prompt-close';
  close.innerHTML = ICONS.close; // 静的な SVG のみ

  el.append(body, go, close);
  document.body.appendChild(el);

  go.addEventListener('click', () => {
    const moment = activePrompt;
    hidePrompt();
    if (!moment) return;
    saveShareState(markPromptAccepted(loadShareState()));
    trackEvent('share_prompt', { card_type: moment.type, action: 'accepted' });
    openShareDialog({ type: moment.type, data: moment.data, source: 'prompt' });
  });
  close.addEventListener('click', () => {
    const moment = activePrompt;
    hidePrompt();
    if (!moment) return;
    saveShareState(markPromptDismissed(loadShareState(), now()));
    trackEvent('share_prompt', { card_type: moment.type, action: 'dismissed' });
  });
  promptEl = el;
  return el;
}

function renderPromptText() {
  if (!promptEl || !activePrompt) return;
  promptEl.setAttribute('aria-label', t('share.prompt.label'));
  promptEl.querySelector('#sharePromptTitle').textContent = promptHeadline(activePrompt);
  promptEl.querySelector('#sharePromptSub').textContent = getShareSummary(loadShareState(), now()).bonusAvailable
    ? t('share.prompt.subBonus', { xp: SHARE_BONUS_XP })
    : t('share.prompt.sub');
  promptEl.querySelector('#sharePromptGoBtn').textContent = t('share.prompt.go');
  promptEl.querySelector('#sharePromptCloseBtn').setAttribute('aria-label', t('share.prompt.dismiss'));
}

function showPrompt(moment) {
  ensurePrompt();
  activePrompt = moment;
  renderPromptText();
  promptEl.hidden = false;
  recordUnsolicitedPrompt('share');
  trackEvent('share_prompt', { card_type: moment.type, action: 'shown' });
  window.clearTimeout(promptHideTimer);
  promptHideTimer = window.setTimeout(onPromptTimeout, PROMPT_VISIBLE_MS);
}

function onPromptTimeout() {
  if (!activePrompt || !promptEl) return;
  // 読んでいる・操作しようとしている間は消さない。
  if (promptEl.matches(':hover') || promptEl.contains(document.activeElement)) {
    promptHideTimer = window.setTimeout(onPromptTimeout, 4000);
    return;
  }
  const moment = activePrompt;
  const coveredByOtherUi = isUiBusy();
  hidePrompt();
  if (coveredByOtherUi) return; // ほかの表示に隠れていた分は「無視された」と数えない
  saveShareState(markPromptIgnored(loadShareState(), now()));
  trackEvent('share_prompt', { card_type: moment.type, action: 'ignored' });
}

function hidePrompt() {
  window.clearTimeout(promptHideTimer);
  promptHideTimer = 0;
  activePrompt = null;
  if (promptEl) promptEl.hidden = true;
}

/** XP が入るたびに、連続学習が節目（3 / 7 / 14 / … 日）に届いたかを確かめる。 */
function scheduleStreakCheck() {
  window.clearTimeout(streakCheckTimer);
  streakCheckTimer = window.setTimeout(() => {
    try {
      const info = getStreakInfo();
      const res = checkStreakMoment(loadShareState(), {
        days: info.current,
        hadActivityToday: info.hadActivityToday,
        now: now(),
      });
      if (!res.reached) return;
      saveShareState(res.state);
      queueMoment({ type: 'streak', data: { days: res.days, fresh: true }, days: res.days });
    } catch (err) {
      console.warn('[share] streak check failed:', err);
    }
  }, 600);
}

// ─── テキストのみの投稿（Canvas が使えない環境） ───────────────

function shareTextOnly({ type = 'today', data } = {}) {
  try {
    const kind = SHARE_CARD_TYPE_IDS.includes(type) ? type : 'today';
    const ctx = collectContext();
    const base = kind === 'result' ? (ctx.resultData || {}) : (ctx.dataSet[kind] || {});
    const text = buildSharePostText(kind, { ...base, ...(data || {}) }, { locale: ctx.locale, t });
    trackEvent('share_click', { method: 'x', exam_id: ctx.examId });
    openIntent(buildIntentUrl(text));
  } catch (err) {
    console.warn('[share] text-only share failed:', err);
  }
}

// ─── 初期化 ──────────────────────────────────────────────────

function onLocaleChanged() {
  relabelToastButtons();
  renderEntryBadges();
  renderPromptText();
  if (!ui) return;
  applyStaticI18n(ui.modal);
  if (!isDialogOpen() || !session) return;
  // 開いたまま言語が変わったら、カードも投稿テキストもその言語で作り直す。
  const type = session.type;
  session.ctx = collectContext(session.request);
  session.texts.clear();
  renderTabs();
  renderBonus(false);
  setStatus(null);
  selectType(session.types.includes(type) ? type : session.types[0]);
}

/**
 * シェア機能を初期化する（ui.js の initApp から 1 回だけ呼ぶ）。
 *
 * @param {{
 *   getContext?: () => { exam?: object | null, session?: object | null, getExamById?: (id: string) => object },
 *   openModal?: (modal: HTMLElement) => void,
 *   onXpAwarded?: (result: object) => void,
 *   now?: () => Date,
 * }} [opts]
 *   getContext: 選択中の試験と、直近のクイズセッション（あれば）を返す。
 *   openModal: ui.js のモーダルを開く関数（フォーカスの移動と復帰をほかのモーダルと揃えるため）。
 *     閉じる操作（× / Esc / 背景クリック）は、ui.js の共通処理がそのまま面倒を見る。
 *   onXpAwarded: シェアボーナスの XP を付けたあとに呼ぶ（称号トーストや XP 表示の更新用）。
 */
export function initShareUi(opts = {}) {
  options = { ...options, ...opts };
  if (initialized) return { openShareDialog, notifyShareMoment };
  initialized = true;

  window.addEventListener(SHARE_REQUEST_EVENT, (event) => {
    const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
    const request = { type: detail.type, data: detail.data, source: detail.source || 'event' };
    if (!openShareDialog(request)) shareTextOnly(request);
  });
  onLocaleChange(onLocaleChanged);
  onXpAwarded(scheduleStreakCheck);
  TOAST_SHARE_TARGETS.forEach(wireToastShare);
  renderEntryBadges();
  return { openShareDialog, notifyShareMoment };
}
