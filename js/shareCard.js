/**
 * shareCard.js — X などに添付する「シェアカード」（1200×675 の PNG）を作る。
 *
 *  - `buildShareCardModel(type, data, { locale, now, t })`
 *      学習記録からカードの中身（見出し・数値・バー・配色テーマ・マスコットの表情・代替テキスト）を
 *      表すプレーンなオブジェクトを作る。DOM にも時計にも触れないピュア関数。
 *  - `drawShareCard(ctx, model, assets)`
 *      Canvas 2D コンテキスト（OffscreenCanvas でも可）にカードを描く。文字はすべて
 *      「縮小 → 省略記号」の順で幅に収めるので、長い名前や試験名でもはみ出さない。
 *  - `renderShareCardBlob(model)`
 *      マスコットとサイトアイコンを読み込んで描き、PNG の Blob を返す。
 *
 * カードはすべてブラウザ内で描く（外部サービス・画像ホスティング・サーバー送信は無い）。
 * 載るのは、ユーザーが自分で付けた表示名と本人の学習記録だけ。
 *
 * マスコット画像（assets/mascot/mascot-<mood>.svg）は別作業で追加される。読み込めなければ
 * 同じ場所に種別ごとのメダル風エンブレムを描くので、マスコット無しでもレイアウトは完成する。
 */

import { t as defaultT } from './i18n.js';
import { getActiveMascotColor, getActiveMascotLook, mascotImageSrc } from './mascot.js';
import {
  SHARE_CARD_TYPE_IDS,
  addLocalDays,
  clampText,
  getSiteDisplayUrl,
  localDayKey,
  splitGraphemes,
} from './shareLogic.js';

export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 675;
export const SHARE_CARD_TYPES = SHARE_CARD_TYPE_IDS;
export const SHARE_MASCOT_MOODS = Object.freeze(['idle', 'happy', 'cheer', 'think', 'sleepy', 'wave', 'proud', 'sage']);

/** 「今日の積み上げ」カードが日替わりで使うテーマ。連続する 2 日が同じ色にならない。 */
export const TODAY_THEME_IDS = Object.freeze(['navy', 'dusk', 'mint', 'paper']);

const W = SHARE_CARD_WIDTH;
const H = SHARE_CARD_HEIGHT;
const PAD = 64;
const FOOTER_H = 92;
const FOOTER_Y = H - FOOTER_H;
const TAU = Math.PI * 2;

// システムフォントだけを使う（Web フォントは読み込まない）。英数字は欧文フォント、かな・漢字は
// 後ろに並べた日本語フォント（Hiragino Sans / Yu Gothic / Noto Sans JP）が文字単位で受け持つ。
const FONT_TEXT = '"Segoe UI", "Helvetica Neue", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", "Noto Sans CJK JP", Roboto, Arial, sans-serif';
const FONT_NUM = FONT_TEXT;

/**
 * 配色テーマ。サイトのネイビー / アンバー / インディゴを基調にしている。
 * accent は塗り用、accentText は文字用（背景に対して AA のコントラストを満たす色）。
 */
export const SHARE_CARD_THEMES = Object.freeze({
  navy: {
    bg: ['#24344d', '#0d1522'], glow: 'rgba(255, 153, 0, 0.30)', glow2: 'rgba(99, 102, 241, 0.26)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(255, 255, 255, 0.13)',
    text: '#ffffff', muted: 'rgba(226, 232, 240, 0.80)',
    accent: '#ffb53f', accentDeep: '#ff8a00', accentText: '#ffbf55', accentInk: '#1a2334',
    second: '#8b93ff',
    panel: 'rgba(255, 255, 255, 0.075)', panelBorder: 'rgba(255, 255, 255, 0.15)', track: 'rgba(255, 255, 255, 0.16)',
    footer: 'rgba(6, 10, 18, 0.58)', footerText: '#ffffff', footerMuted: 'rgba(203, 213, 225, 0.86)', footerAccent: '#ffbf55',
  },
  dusk: {
    bg: ['#4338ca', '#1e1b4b'], glow: 'rgba(236, 72, 153, 0.34)', glow2: 'rgba(56, 189, 248, 0.22)',
    pattern: 'rgba(255, 255, 255, 0.11)', ring: 'rgba(255, 255, 255, 0.15)',
    text: '#ffffff', muted: 'rgba(224, 231, 255, 0.84)',
    accent: '#fbbf24', accentDeep: '#f59e0b', accentText: '#fcd34d', accentInk: '#221d57',
    second: '#f9a8d4',
    panel: 'rgba(255, 255, 255, 0.10)', panelBorder: 'rgba(255, 255, 255, 0.18)', track: 'rgba(255, 255, 255, 0.18)',
    footer: 'rgba(15, 12, 48, 0.62)', footerText: '#ffffff', footerMuted: 'rgba(199, 210, 254, 0.88)', footerAccent: '#fcd34d',
  },
  mint: {
    bg: ['#0f5257', '#0a2233'], glow: 'rgba(94, 234, 212, 0.26)', glow2: 'rgba(255, 153, 0, 0.20)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(255, 255, 255, 0.14)',
    text: '#ffffff', muted: 'rgba(204, 251, 241, 0.82)',
    accent: '#5eead4', accentDeep: '#14b8a6', accentText: '#7ff0de', accentInk: '#06313a',
    second: '#ffbf55',
    panel: 'rgba(255, 255, 255, 0.085)', panelBorder: 'rgba(255, 255, 255, 0.16)', track: 'rgba(255, 255, 255, 0.17)',
    footer: 'rgba(4, 18, 28, 0.58)', footerText: '#ffffff', footerMuted: 'rgba(186, 230, 225, 0.88)', footerAccent: '#7ff0de',
  },
  paper: {
    bg: ['#fffaf0', '#ffe9c7'], glow: 'rgba(255, 153, 0, 0.26)', glow2: 'rgba(99, 102, 241, 0.14)',
    pattern: 'rgba(26, 35, 52, 0.11)', ring: 'rgba(26, 35, 52, 0.12)',
    text: '#1a2334', muted: 'rgba(26, 35, 52, 0.72)',
    accent: '#ff9900', accentDeep: '#f97316', accentText: '#b45309', accentInk: '#1a2334',
    second: '#4f46e5',
    panel: 'rgba(255, 255, 255, 0.82)', panelBorder: 'rgba(26, 35, 52, 0.10)', track: 'rgba(26, 35, 52, 0.11)',
    footer: '#1a2334', footerText: '#ffffff', footerMuted: 'rgba(203, 213, 225, 0.88)', footerAccent: '#ffbf55',
  },
  ocean: {
    bg: ['#0f4c81', '#0b1c33'], glow: 'rgba(56, 189, 248, 0.30)', glow2: 'rgba(255, 153, 0, 0.18)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(255, 255, 255, 0.14)',
    text: '#ffffff', muted: 'rgba(219, 234, 254, 0.84)',
    accent: '#ffb53f', accentDeep: '#ff8a00', accentText: '#ffc766', accentInk: '#0d2440',
    second: '#7dd3fc',
    panel: 'rgba(255, 255, 255, 0.085)', panelBorder: 'rgba(255, 255, 255, 0.16)', track: 'rgba(255, 255, 255, 0.17)',
    footer: 'rgba(5, 14, 28, 0.60)', footerText: '#ffffff', footerMuted: 'rgba(191, 219, 254, 0.88)', footerAccent: '#ffc766',
  },
  indigo: {
    bg: ['#312e81', '#111827'], glow: 'rgba(129, 140, 248, 0.36)', glow2: 'rgba(255, 153, 0, 0.18)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(255, 255, 255, 0.14)',
    text: '#ffffff', muted: 'rgba(224, 231, 255, 0.84)',
    accent: '#ffb53f', accentDeep: '#ff8a00', accentText: '#ffc766', accentInk: '#1c1a4d',
    second: '#a5b4fc',
    panel: 'rgba(255, 255, 255, 0.085)', panelBorder: 'rgba(255, 255, 255, 0.16)', track: 'rgba(255, 255, 255, 0.17)',
    footer: 'rgba(8, 10, 24, 0.60)', footerText: '#ffffff', footerMuted: 'rgba(199, 210, 254, 0.88)', footerAccent: '#ffc766',
  },
  gold: {
    bg: ['#3b2a14', '#141b2b'], glow: 'rgba(250, 204, 21, 0.32)', glow2: 'rgba(99, 102, 241, 0.22)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(253, 224, 71, 0.20)',
    text: '#ffffff', muted: 'rgba(254, 243, 199, 0.84)',
    accent: '#fcd34d', accentDeep: '#f59e0b', accentText: '#fde68a', accentInk: '#3a2607',
    second: '#fdba74',
    panel: 'rgba(255, 255, 255, 0.085)', panelBorder: 'rgba(253, 224, 71, 0.22)', track: 'rgba(255, 255, 255, 0.17)',
    footer: 'rgba(10, 10, 16, 0.60)', footerText: '#ffffff', footerMuted: 'rgba(253, 230, 138, 0.86)', footerAccent: '#fde68a',
  },
  flame: {
    bg: ['#7c2d12', '#1c1017'], glow: 'rgba(251, 146, 60, 0.42)', glow2: 'rgba(244, 63, 94, 0.22)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(255, 237, 213, 0.16)',
    text: '#ffffff', muted: 'rgba(255, 237, 213, 0.86)',
    accent: '#fdba74', accentDeep: '#f97316', accentText: '#fed7aa', accentInk: '#3b1408',
    second: '#fde047',
    panel: 'rgba(255, 255, 255, 0.09)', panelBorder: 'rgba(255, 237, 213, 0.20)', track: 'rgba(255, 255, 255, 0.18)',
    footer: 'rgba(16, 8, 10, 0.60)', footerText: '#ffffff', footerMuted: 'rgba(254, 215, 170, 0.86)', footerAccent: '#fed7aa',
  },
  laurel: {
    bg: ['#065f46', '#0b1f2a'], glow: 'rgba(250, 204, 21, 0.30)', glow2: 'rgba(52, 211, 153, 0.24)',
    pattern: 'rgba(255, 255, 255, 0.10)', ring: 'rgba(253, 224, 71, 0.20)',
    text: '#ffffff', muted: 'rgba(209, 250, 229, 0.86)',
    accent: '#fcd34d', accentDeep: '#f59e0b', accentText: '#fde68a', accentInk: '#06382b',
    second: '#6ee7b7',
    panel: 'rgba(255, 255, 255, 0.09)', panelBorder: 'rgba(255, 255, 255, 0.18)', track: 'rgba(255, 255, 255, 0.18)',
    footer: 'rgba(4, 18, 20, 0.60)', footerText: '#ffffff', footerMuted: 'rgba(167, 243, 208, 0.88)', footerAccent: '#fde68a',
  },
});

// ─── モデル（ピュア） ─────────────────────────────────────────

function toDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function count(value) {
  return Math.max(0, Math.round(num(value)));
}

function localeTag(locale) {
  return locale === 'ja' ? 'ja-JP' : 'en-US';
}

function fmtInt(value, locale) {
  const n = count(value);
  try {
    return new Intl.NumberFormat(localeTag(locale)).format(n);
  } catch {
    return String(n);
  }
}

function weekdayShort(date, locale) {
  try {
    return new Intl.DateTimeFormat(localeTag(locale), { weekday: 'short' }).format(date);
  } catch {
    return '';
  }
}

function monthShort(date) {
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date);
  } catch {
    return String(date.getMonth() + 1);
  }
}

/** 2026.12.24（木） / Dec 24, 2026 (Thu) */
function fmtLongDate(date, locale) {
  const wd = weekdayShort(date, locale);
  if (locale === 'ja') {
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}.${mm}.${dd}（${wd}）`;
  }
  return `${monthShort(date)} ${date.getDate()}, ${date.getFullYear()} (${wd})`;
}

/** 12/24 / Dec 24 */
function fmtShortDate(date, locale) {
  if (locale === 'ja') return `${date.getMonth() + 1}/${date.getDate()}`;
  return `${monthShort(date)} ${date.getDate()}`;
}

function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : null;
}

function percent(correct, total) {
  const tot = count(total);
  if (tot <= 0) return null;
  return Math.round((Math.min(tot, count(correct)) / tot) * 100);
}

/**
 * 「12問」「5 days」「6/7日」のような値を、大きく描く数値部分と小さく描く単位に分ける。
 * @returns {{ value: string, unit: string }}
 */
export function splitValueUnit(text) {
  const str = String(text ?? '').trim();
  const m = /^([+\-−]?[\d][\d,.:/]*)\s*(.*)$/.exec(str);
  if (!m) return { value: str, unit: '' };
  return { value: m[1], unit: m[2] };
}

function stat(id, icon, label, text) {
  return { id, icon, label, ...splitValueUnit(text) };
}

/**
 * 「今日の積み上げ」カードのテーマ。日付だけで決まる（同じ日なら何度開いても同じ）。
 * @param {Date} [now]
 * @returns {string} TODAY_THEME_IDS のいずれか
 */
export function getTodayThemeId(now = new Date()) {
  const d = toDate(now);
  const dayNumber = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  const n = TODAY_THEME_IDS.length;
  return TODAY_THEME_IDS[((dayNumber % n) + n) % n];
}

function emptyModel(type, locale) {
  return {
    type,
    variant: '',
    locale,
    width: W,
    height: H,
    theme: 'navy',
    mood: 'idle',
    glyph: 'bolt',
    name: '',
    initial: '',
    examCode: '',
    kicker: '',
    dateLabel: '',
    headline: '',
    headlineUnit: '',
    sub: [],
    stats: [],
    bars: [],
    barsKind: null,
    barsLabel: '',
    gauge: null,
    rating: null,
    progress: null,
    dots: [],
    dotsLabel: '',
    footer: { site: '', tagline: '', url: '', hashtag: '' },
    alt: '',
    fileName: '',
  };
}

/**
 * カードの中身を組み立てる。
 *
 * @param {'today'|'weekly'|'result'|'title'|'streak'|'passed'} type
 * @param {object} data 種別ごとの入力（下の各 builder を参照）。共通: `name`, `examCode`
 * @param {{ locale?: string, now?: Date, t?: (key: string, params?: object) => string }} [options]
 *   `t` を省略するとアプリの現在のロケールで翻訳する。テストでは辞書から作った翻訳関数を渡す。
 * @returns {object} プレーンなオブジェクト（JSON 化できる）
 */
export function buildShareCardModel(type, data = {}, { locale = 'ja', now = new Date(), t = defaultT } = {}) {
  const kind = SHARE_CARD_TYPE_IDS.includes(type) ? type : 'today';
  const loc = locale === 'ja' ? 'ja' : 'en';
  const date = toDate(now);
  const input = data && typeof data === 'object' ? data : {};

  const model = emptyModel(kind, loc);
  model.name = clampText(input.name, 30) || t('share.card.anonymous');
  model.initial = (splitGraphemes(model.name)[0] || '').toUpperCase();
  model.examCode = clampText(input.examCode, 14);
  model.dateLabel = fmtLongDate(date, loc);
  model.footer = {
    site: t('share.card.site'),
    tagline: t('share.card.tagline'),
    url: getSiteDisplayUrl(),
    hashtag: t('share.card.hashtag'),
  };
  model.fileName = `aws-study-${kind}-${localDayKey(date)}.png`;

  const ctx = { loc, date, t };
  if (kind === 'weekly') buildWeekly(model, input, ctx);
  else if (kind === 'result') buildResult(model, input, ctx);
  else if (kind === 'title') buildTitle(model, input, ctx);
  else if (kind === 'streak') buildStreak(model, input, ctx);
  else if (kind === 'passed') buildPassed(model, input, ctx);
  else buildToday(model, input, ctx);
  return model;
}

/** data: { xpToday, answeredToday, correctToday, streakDays, titleLabel, totalXp } */
function buildToday(model, data, { loc, date, t }) {
  const xp = count(data.xpToday);
  const answered = count(data.answeredToday);
  const accuracy = percent(data.correctToday, answered);
  const streak = count(data.streakDays);
  const title = clampText(data.titleLabel, 40);
  const total = fmtInt(data.totalXp, loc);
  const active = xp > 0 || answered > 0;

  model.theme = getTodayThemeId(date);
  model.mood = !active ? 'sleepy' : (xp >= 100 || answered >= 10 ? 'cheer' : 'happy');
  model.glyph = 'bolt';
  model.kicker = t('share.card.todayKicker');
  model.headline = active ? `+${fmtInt(xp, loc)}` : t('share.card.todayNotYet');
  model.headlineUnit = active ? 'XP' : '';
  model.sub = [title ? t('share.card.todaySub', { title, total }) : t('share.card.totalXp', { total })];
  model.stats = [
    stat('answered', 'check', t('share.card.statAnswered'), t('share.card.valueQuestions', { n: fmtInt(answered, loc) })),
    stat('accuracy', 'target', t('share.card.statAccuracy'), accuracy == null ? t('share.card.valueNone') : t('share.card.valuePercent', { n: accuracy })),
    stat('streak', 'flame', t('share.card.statStreak'), streak === 1
      ? t('share.card.valueDay', { n: fmtInt(streak, loc) })
      : t('share.card.valueDays', { n: fmtInt(streak, loc) })),
  ];
  model.alt = t('share.card.todayAlt', {
    name: model.name,
    date: model.dateLabel,
    xp: fmtInt(xp, loc),
    answered: fmtInt(answered, loc),
    accuracy: accuracy == null ? t('share.card.valueNone') : `${accuracy}%`,
    streak: fmtInt(streak, loc),
  });
}

function normalizeDays(days, date) {
  const src = Array.isArray(days) ? days.slice(-7) : [];
  const out = [];
  for (let i = 0; i < 7; i += 1) {
    const fallback = addLocalDays(date, i - 6);
    const raw = src[i - (7 - src.length)] || null;
    const parsed = raw ? parseDayKey(raw.date) : null;
    const xp = count(raw?.xp);
    const answered = count(raw?.answered);
    out.push({
      date: parsed || fallback,
      xp,
      answered,
      correct: Math.min(answered, count(raw?.correct)),
    });
  }
  return out;
}

/** data: { days: [{ date: 'YYYY-MM-DD', xp, answered, correct }] ×7（古い日 → 今日） } */
function buildWeekly(model, data, { loc, date, t }) {
  const days = normalizeDays(data.days, date);
  const xp = days.reduce((acc, d) => acc + d.xp, 0);
  const answered = days.reduce((acc, d) => acc + d.answered, 0);
  const correct = days.reduce((acc, d) => acc + d.correct, 0);
  const accuracy = percent(correct, answered);
  const activeDays = days.filter((d) => d.xp > 0 || d.answered > 0).length;
  const maxXp = Math.max(0, ...days.map((d) => d.xp));
  const bestIndex = maxXp > 0 ? days.findIndex((d) => d.xp === maxXp) : -1;
  const range = `${fmtShortDate(days[0].date, loc)} – ${fmtShortDate(days[6].date, loc)}`;

  model.theme = 'ocean';
  model.mood = activeDays === 0 ? 'sleepy' : (activeDays >= 5 ? 'cheer' : 'wave');
  model.glyph = 'chart';
  model.kicker = t('share.card.weeklyKicker');
  model.dateLabel = range;
  model.headline = `+${fmtInt(xp, loc)}`;
  model.headlineUnit = 'XP';
  model.sub = [bestIndex >= 0
    ? t('share.card.weeklyBest', {
      date: `${fmtShortDate(days[bestIndex].date, loc)}${loc === 'ja' ? `（${weekdayShort(days[bestIndex].date, loc)}）` : ''}`,
      xp: fmtInt(maxXp, loc),
    })
    : t('share.card.weeklyEmpty')];
  model.stats = [
    stat('answered', 'check', t('share.card.statAnswered'), t('share.card.valueQuestions', { n: fmtInt(answered, loc) })),
    stat('accuracy', 'target', t('share.card.statAccuracy'), accuracy == null ? t('share.card.valueNone') : t('share.card.valuePercent', { n: accuracy })),
    stat('active', 'calendar', t('share.card.statActiveDays'), t('share.card.valueActiveDays', { n: activeDays })),
  ];
  model.barsKind = 'days';
  model.bars = days.map((d, i) => ({
    label: weekdayShort(d.date, loc),
    value: d.xp,
    valueLabel: d.xp > 0 ? fmtInt(d.xp, loc) : '',
    ratio: maxXp > 0 ? d.xp / maxXp : 0,
    highlight: i === bestIndex,
    current: i === 6,
  }));
  model.alt = t('share.card.weeklyAlt', {
    name: model.name,
    range,
    xp: fmtInt(xp, loc),
    answered: fmtInt(answered, loc),
    accuracy: accuracy == null ? t('share.card.valueNone') : `${accuracy}%`,
    days: activeDays,
  });
}

function resultModeLabel(mode, t) {
  if (mode === 'mock') return t('share.mode.mock');
  if (mode === 'daily') return t('share.mode.daily');
  if (mode === 'quick5') return t('share.mode.quick5');
  if (mode === 'speed') return t('share.mode.speed');
  return t('share.mode.quiz');
}

function fmtDuration(seconds) {
  const s = count(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * data: { mode, modeLabel?, correct, total, passPct?, domains?: [{ label, correct, total }],
 *         maxCombo?, xpEarned?, elapsedSec? }
 */
function buildResult(model, data, { loc, t }) {
  if (data.kind === 'dojo') {
    buildDojoResult(model, data, { t });
    return;
  }
  const total = count(data.total);
  const correct = Math.min(total, count(data.correct));
  const score = percent(correct, total) ?? 0;
  const passPct = num(data.passPct);
  const hasPass = passPct > 0 && passPct <= 100;
  const mode = clampText(data.modeLabel, 28) || resultModeLabel(data.mode, t);

  model.theme = 'indigo';
  model.mood = score >= 80 ? 'cheer' : (score >= 60 ? 'happy' : 'think');
  model.glyph = 'target';
  model.kicker = t('share.card.resultKicker', { mode });
  model.headline = t('share.card.resultHeadline', { correct: fmtInt(correct, loc), total: fmtInt(total, loc) });
  model.gauge = {
    ratio: score / 100,
    value: String(score),
    unit: '%',
    caption: t('share.card.resultScore'),
    passRatio: hasPass ? passPct / 100 : null,
    passLabel: hasPass ? t('share.card.resultPassLine', { pct: Math.round(passPct) }) : '',
  };

  const domains = (Array.isArray(data.domains) ? data.domains : [])
    .map((d) => ({ label: clampText(d?.label, 60), pct: percent(d?.correct, d?.total) }))
    .filter((d) => d.label && d.pct != null)
    .slice(0, 6);
  if (domains.length) {
    model.barsKind = 'domains';
    model.barsLabel = t('share.card.resultDomains');
    model.bars = domains.map((d) => ({ label: d.label, value: d.pct, valueLabel: `${d.pct}%`, ratio: d.pct / 100, highlight: false, current: false }));
  } else {
    if (count(data.maxCombo) > 0) model.stats.push(stat('combo', 'bolt', t('share.card.statMaxCombo'), fmtInt(data.maxCombo, loc)));
    if (count(data.xpEarned) > 0) model.stats.push(stat('xp', 'star', t('share.card.statXpEarned'), t('share.card.valueXp', { n: fmtInt(data.xpEarned, loc) })));
    if (count(data.elapsedSec) > 0) model.stats.push(stat('time', 'clock', t('share.card.statTime'), fmtDuration(data.elapsedSec)));
  }
  model.alt = t('share.card.resultAlt', {
    name: model.name,
    exam: model.examCode,
    mode,
    score,
    correct: fmtInt(correct, loc),
    total: fmtInt(total, loc),
  });
}

/**
 * アーキテクチャ道場の結果（js/dojoUi.js が `asn:share-request` で渡す）。
 * data: { kind: 'dojo', scenarioTitle, stars }（stars は 1〜3）
 */
function buildDojoResult(model, data, { t }) {
  const stars = Math.max(1, Math.min(3, count(data.stars) || 1));
  const scenario = clampText(data.scenarioTitle, 48) || t('share.card.dojoFallback');
  model.variant = 'dojo';
  model.theme = 'indigo';
  model.mood = stars >= 3 ? 'cheer' : (stars === 2 ? 'happy' : 'think');
  model.glyph = 'star';
  model.kicker = t('share.card.dojoKicker');
  model.headline = scenario;
  model.rating = { value: stars, max: 3, label: t('share.card.dojoStars', { stars }) };
  model.sub = [t(stars >= 3 ? 'share.card.dojoSubClear' : 'share.card.dojoSubRetry')];
  model.alt = t('share.card.dojoAlt', { name: model.name, scenario, stars });
}

/** data: { titleLabel, totalXp, fresh?, milestoneXp?, nextTitleLabel?, remainingXp?, progress01? } */
function buildTitle(model, data, { loc, t }) {
  const title = clampText(data.titleLabel, 44) || t('share.card.titleFallback');
  const total = fmtInt(data.totalXp, loc);
  const fresh = Boolean(data.fresh);
  const next = clampText(data.nextTitleLabel, 40);

  model.theme = 'gold';
  model.mood = fresh ? 'cheer' : 'happy';
  model.glyph = 'star';
  model.kicker = fresh ? t('share.card.titleKickerFresh') : t('share.card.titleKickerCurrent');
  model.headline = title;
  model.sub = [fresh && count(data.milestoneXp) > 0
    ? t('share.card.titleReached', { xp: fmtInt(data.milestoneXp, loc) })
    : t('share.card.totalXp', { total })];
  model.progress = next
    ? {
      ratio: Math.max(0, Math.min(1, num(data.progress01))),
      label: t('share.card.titleNext', { next, remaining: fmtInt(data.remainingXp, loc) }),
    }
    : { ratio: 1, label: t('share.card.titleMax') };
  model.alt = t('share.card.titleAlt', { name: model.name, title, total });
}

/** data: { days, fresh?, activeDays?: boolean[7]（古い日 → 今日） } */
function buildStreak(model, data, { loc, date, t }) {
  const days = count(data.days);
  const fresh = Boolean(data.fresh);
  const flags = Array.isArray(data.activeDays) && data.activeDays.length === 7
    ? data.activeDays.map(Boolean)
    : Array.from({ length: 7 }, (_, i) => i >= 7 - Math.min(7, days));

  model.theme = 'flame';
  model.mood = fresh || days >= 7 ? 'cheer' : 'happy';
  model.glyph = 'flame';
  model.kicker = fresh ? t('share.card.streakKickerFresh') : t('share.card.streakKicker');
  model.headline = fmtInt(days, loc);
  model.headlineUnit = days === 1 ? t('share.card.streakUnitOne') : t('share.card.streakUnit');
  model.sub = [t('share.card.streakSub')];
  model.dotsLabel = t('share.card.streakDots');
  model.dots = flags.map((active, i) => ({ label: weekdayShort(addLocalDays(date, i - 6), loc), active, current: i === 6 }));
  model.alt = t('share.card.streakAlt', { name: model.name, days: fmtInt(days, loc) });
}

/** data: { examTitle, totalXp, answered, correct } */
function buildPassed(model, data, { loc, t }) {
  const answered = count(data.answered);
  const accuracy = percent(data.correct, answered);
  const exam = clampText(data.examTitle, 90);

  model.theme = 'laurel';
  model.mood = 'cheer';
  model.glyph = 'trophy';
  model.kicker = t('share.card.passedKicker');
  model.headline = t('share.card.passedHeadline');
  model.sub = exam ? [exam] : [];
  model.stats = [
    stat('xp', 'star', t('share.card.statTotalXp'), fmtInt(data.totalXp, loc)),
    stat('answered', 'check', t('share.card.statAnswered'), t('share.card.valueQuestions', { n: fmtInt(answered, loc) })),
    stat('accuracy', 'target', t('share.card.statAccuracy'), accuracy == null ? t('share.card.valueNone') : t('share.card.valuePercent', { n: accuracy })),
  ];
  model.alt = t('share.card.passedAlt', { name: model.name, code: model.examCode, exam });
}

/**
 * ロケール辞書（js/locales/<lang>.json を読んだオブジェクト）から翻訳関数を作る。
 * i18n.js の `t()` と同じ規則（ドット区切りキー・`{{name}}` の差し込み・無ければキーを返す）。
 * アプリの現在のロケールとは別の言語でカードを作りたいとき（テスト・確認用）に使う。
 */
export function createCardTranslator(dict, fallbackDict) {
  const resolve = (source, key) => {
    let node = source;
    for (const part of String(key).split('.')) {
      if (node == null || typeof node !== 'object') return undefined;
      node = node[part];
    }
    return typeof node === 'string' ? node : undefined;
  };
  return (key, params) => {
    let value = resolve(dict, key);
    if (value === undefined && fallbackDict) value = resolve(fallbackDict, key);
    if (value === undefined) return key;
    if (params) {
      for (const [k, v] of Object.entries(params)) value = value.split(`{{${k}}}`).join(String(v));
    }
    return value;
  };
}

// ─── 描画ヘルパー ─────────────────────────────────────────────

function setFont(ctx, weight, size, family) {
  ctx.font = `${weight} ${size}px ${family}`;
}

/**
 * 幅に収まるよう、末尾を「…」に置き換えた文字列を返す（絵文字などの途中では切らない）。
 * フォントは呼び出し側が ctx.font に設定しておく。
 */
export function ellipsizeToWidth(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (!str || !(maxWidth > 0)) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  const parts = splitGraphemes(str);
  let lo = 0;
  let hi = parts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${parts.slice(0, mid).join('').trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${parts.slice(0, lo).join('').trimEnd()}…` : '…';
}

/** 「まず縮める → それでも入らなければ省略」で、幅に収まる文字列とサイズを決める。 */
function fitText(ctx, text, { maxWidth, weight = 700, size, minSize = size, family = FONT_TEXT }) {
  const str = String(text ?? '');
  let px = size;
  setFont(ctx, weight, px, family);
  while (px > minSize && ctx.measureText(str).width > maxWidth) {
    px = Math.max(minSize, px - 2);
    setFont(ctx, weight, px, family);
  }
  const out = ellipsizeToWidth(ctx, str, maxWidth);
  return { text: out, size: px, width: out ? ctx.measureText(out).width : 0 };
}

/** すべての文字描画はここを通す（maxWidth 必須）。描いた幅とサイズを返す。 */
function drawText(ctx, text, x, y, opts) {
  const { color, align = 'left', baseline = 'alphabetic' } = opts;
  const fitted = fitText(ctx, text, opts);
  if (!fitted.text) return fitted;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(fitted.text, x, y);
  return fitted;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRadial(ctx, cx, cy, r, color) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

function accentGradient(ctx, theme, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, theme.accent);
  g.addColorStop(1, theme.accentDeep);
  return g;
}

/** 決定的な疑似乱数（紙吹雪などの配置がレンダリングのたびに変わらないようにする）。 */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ─── アイコン（絵文字はフォント依存で見た目が変わるため、パスで描く） ───

/** 単位正方形（中心が原点、一辺 1）で描いたパスを、中心 (cx, cy)・大きさ size に写す。 */
function withUnitBox(ctx, cx, cy, size, draw) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size, size);
  draw();
  ctx.restore();
}

function flamePath(ctx) {
  ctx.beginPath();
  ctx.moveTo(0.03, -0.5);
  ctx.bezierCurveTo(0.07, -0.28, 0.34, -0.16, 0.34, 0.14);
  ctx.bezierCurveTo(0.34, 0.36, 0.18, 0.5, 0, 0.5);
  ctx.bezierCurveTo(-0.19, 0.5, -0.34, 0.36, -0.34, 0.16);
  ctx.bezierCurveTo(-0.34, 0.02, -0.26, -0.08, -0.19, -0.17);
  ctx.bezierCurveTo(-0.17, -0.07, -0.13, -0.01, -0.07, 0.02);
  ctx.bezierCurveTo(-0.13, -0.2, -0.06, -0.38, 0.03, -0.5);
  ctx.closePath();
}

function flameCorePath(ctx) {
  ctx.beginPath();
  ctx.moveTo(0.01, 0.1);
  ctx.bezierCurveTo(0.1, 0.19, 0.16, 0.27, 0.16, 0.35);
  ctx.bezierCurveTo(0.16, 0.44, 0.09, 0.5, 0, 0.5);
  ctx.bezierCurveTo(-0.09, 0.5, -0.16, 0.44, -0.16, 0.35);
  ctx.bezierCurveTo(-0.16, 0.26, -0.07, 0.2, 0.01, 0.1);
  ctx.closePath();
}

function starPath(ctx, points = 5, inner = 0.2, outer = 0.5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function boltPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(0.1, -0.5);
  ctx.lineTo(-0.3, 0.08);
  ctx.lineTo(-0.03, 0.08);
  ctx.lineTo(-0.12, 0.5);
  ctx.lineTo(0.3, -0.1);
  ctx.lineTo(0.03, -0.1);
  ctx.closePath();
}

/**
 * 小さなアイコンを 1 色で描く。
 * @param {'check'|'target'|'flame'|'bolt'|'star'|'calendar'|'clock'|'chart'|'trophy'} name
 */
function drawIcon(ctx, name, cx, cy, size, color) {
  withUnitBox(ctx, cx, cy, size, () => {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (name === 'flame') {
      flamePath(ctx);
      ctx.fill();
    } else if (name === 'bolt') {
      boltPath(ctx);
      ctx.fill();
    } else if (name === 'star') {
      starPath(ctx, 5, 0.21, 0.5);
      ctx.fill();
    } else if (name === 'target') {
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, 0.42, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 0.16, 0, TAU);
      ctx.fill();
    } else if (name === 'calendar') {
      ctx.lineWidth = 0.1;
      roundRectPath(ctx, -0.42, -0.36, 0.84, 0.8, 0.14);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.42, -0.1);
      ctx.lineTo(0.42, -0.1);
      ctx.moveTo(-0.2, -0.5);
      ctx.lineTo(-0.2, -0.28);
      ctx.moveTo(0.2, -0.5);
      ctx.lineTo(0.2, -0.28);
      ctx.stroke();
    } else if (name === 'clock') {
      ctx.lineWidth = 0.11;
      ctx.beginPath();
      ctx.arc(0, 0, 0.42, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -0.22);
      ctx.lineTo(0, 0.02);
      ctx.lineTo(0.17, 0.12);
      ctx.stroke();
    } else if (name === 'chart') {
      roundRectPath(ctx, -0.42, 0.06, 0.22, 0.4, 0.06);
      ctx.fill();
      roundRectPath(ctx, -0.11, -0.18, 0.22, 0.64, 0.06);
      ctx.fill();
      roundRectPath(ctx, 0.2, -0.46, 0.22, 0.92, 0.06);
      ctx.fill();
    } else if (name === 'trophy') {
      trophyShape(ctx);
    } else {
      // check
      ctx.lineWidth = 0.17;
      ctx.beginPath();
      ctx.moveTo(-0.36, 0.02);
      ctx.lineTo(-0.1, 0.28);
      ctx.lineTo(0.38, -0.26);
      ctx.stroke();
    }
  });
}

function trophyShape(ctx) {
  // カップ
  ctx.beginPath();
  ctx.moveTo(-0.27, -0.44);
  ctx.lineTo(0.27, -0.44);
  ctx.lineTo(0.27, -0.2);
  ctx.bezierCurveTo(0.27, 0.02, 0.14, 0.15, 0, 0.15);
  ctx.bezierCurveTo(-0.14, 0.15, -0.27, 0.02, -0.27, -0.2);
  ctx.closePath();
  ctx.fill();
  // 取っ手
  ctx.lineWidth = 0.075;
  ctx.beginPath();
  ctx.moveTo(-0.27, -0.36);
  ctx.bezierCurveTo(-0.5, -0.36, -0.48, -0.06, -0.2, -0.03);
  ctx.moveTo(0.27, -0.36);
  ctx.bezierCurveTo(0.5, -0.36, 0.48, -0.06, 0.2, -0.03);
  ctx.stroke();
  // 脚と台
  ctx.fillRect(-0.055, 0.13, 0.11, 0.2);
  roundRectPath(ctx, -0.2, 0.32, 0.4, 0.12, 0.04);
  ctx.fill();
}

// ─── 背景・共通パーツ ────────────────────────────────────────

/** 種別ごとの「ビジュアル枠」（マスコット or エンブレムを置く場所）。 */
function visualZone(model) {
  if (model.variant === 'dojo') return { cx: 966, cy: 328, size: 318, corner: false };
  if (model.type === 'weekly' || model.type === 'result') return { cx: 1050, cy: 112, size: 172, corner: true };
  return { cx: 966, cy: 328, size: 318, corner: false };
}

function drawBackground(ctx, theme, model, zone) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, theme.bg[0]);
  g.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  fillRadial(ctx, zone.cx, zone.cy, zone.corner ? 360 : 440, theme.glow);
  fillRadial(ctx, 60, H - 30, 460, theme.glow2);

  // ドットのグリッド。右上ほど濃く、左下に向かって消えていく。
  ctx.fillStyle = theme.pattern;
  for (let y = 21; y < FOOTER_Y; y += 30) {
    for (let x = 21; x < W; x += 30) {
      const fade = Math.max(0, Math.min(1, (x / W) * 1.05 + (1 - y / H) * 0.55 - 0.42));
      if (fade <= 0.03) continue;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  if (model.type === 'passed') drawConfetti(ctx, theme);
  if (model.type === 'streak') drawEmbers(ctx, theme, zone);
}

function drawConfetti(ctx, theme) {
  const rand = seeded(20261224);
  const colors = [theme.accent, theme.second, '#ffffff', theme.accentDeep, '#f9a8d4', '#93c5fd'];
  for (let i = 0; i < 150; i += 1) {
    const x = rand() * W;
    const y = rand() * (FOOTER_Y - 30);
    const size = 7 + rand() * 9;
    const angle = rand() * TAU;
    const alpha = 0.55 + rand() * 0.35;
    const color = colors[Math.floor(rand() * colors.length)];
    const round = rand() < 0.3;
    // 文字が載る左側（見出し〜数値タイル）には置かない。
    if (x < 810 && y > 112) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (round) {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.32, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillRect(-size / 2, -size * 0.2, size, size * 0.4);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawEmbers(ctx, theme, zone) {
  const rand = seeded(777);
  for (let i = 0; i < 26; i += 1) {
    const x = zone.cx + (rand() - 0.5) * 430;
    const y = zone.cy + (rand() - 0.62) * 430;
    const r = 2 + rand() * 4.5;
    ctx.globalAlpha = 0.18 + rand() * 0.42;
    ctx.fillStyle = rand() < 0.5 ? theme.accent : theme.second;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHeader(ctx, theme, model) {
  const cy = 78;
  const r = 28;
  const ax = PAD + r;
  ctx.fillStyle = accentGradient(ctx, theme, ax - r, cy - r, ax + r, cy + r);
  ctx.beginPath();
  ctx.arc(ax, cy, r, 0, TAU);
  ctx.fill();
  drawText(ctx, model.initial, ax, cy + 1, {
    weight: 800, size: 28, family: FONT_NUM, color: theme.accentInk, align: 'center', baseline: 'middle', maxWidth: r * 1.5,
  });

  const nameX = PAD + r * 2 + 16;
  const showChip = Boolean(model.examCode) && model.type !== 'passed';
  const name = drawText(ctx, model.name, nameX, cy + 1, {
    weight: 700, size: 30, color: theme.text, baseline: 'middle', maxWidth: showChip ? 420 : 620,
  });
  if (showChip) drawChip(ctx, theme, model.examCode, nameX + name.width + 18, cy, { height: 42, size: 22, maxWidth: 200 });
}

function drawChip(ctx, theme, text, x, cy, { height, size, maxWidth }) {
  const padX = Math.round(height * 0.42);
  const fitted = fitText(ctx, text, { maxWidth: maxWidth - padX * 2, weight: 800, size, family: FONT_NUM });
  const w = fitted.width + padX * 2;
  roundRectPath(ctx, x, cy - height / 2, w, height, height / 2);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitted.text, x + padX, cy + 1);
  return w;
}

function drawKicker(ctx, theme, model, y, maxWidth) {
  roundRectPath(ctx, PAD, y - 30, 7, 36, 3.5);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  const x = PAD + 22;
  const kicker = drawText(ctx, model.kicker, x, y, { weight: 800, size: 34, minSize: 26, color: theme.accentText, maxWidth: maxWidth * 0.62 });
  const rest = maxWidth - 22 - kicker.width - 24;
  if (model.dateLabel && rest > 120) {
    drawText(ctx, model.dateLabel, x + kicker.width + 24, y, { weight: 600, size: 25, minSize: 20, family: FONT_NUM, color: theme.muted, maxWidth: rest });
  }
}

/** 数値（大）+ 単位（小）を同じベースラインに並べる。 */
function drawHero(ctx, theme, model, y, { size, minSize, unitSize, maxWidth }) {
  const unit = model.headlineUnit;
  let unitWidth = 0;
  if (unit) {
    setFont(ctx, 800, unitSize, FONT_NUM);
    unitWidth = Math.min(maxWidth * 0.45, ctx.measureText(unit).width) + 18;
  }
  const hero = drawText(ctx, model.headline, PAD - 4, y, {
    weight: 800, size, minSize, family: FONT_NUM, color: theme.text, maxWidth: maxWidth - unitWidth,
  });
  if (unit) {
    drawText(ctx, unit, PAD - 4 + hero.width + 18, y, {
      weight: 800, size: unitSize, family: FONT_NUM, color: theme.accentText, maxWidth: maxWidth - hero.width - 18,
    });
  }
  return hero;
}

function drawStatTile(ctx, theme, item, x, y, w, h) {
  roundRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();

  const inner = 22;
  const labelY = y + Math.min(38, h * 0.3);
  drawIcon(ctx, item.icon, x + inner + 11, labelY, 22, theme.accentText);
  drawText(ctx, item.label, x + inner + 32, labelY + 1, {
    weight: 700, size: 21, minSize: 16, color: theme.muted, baseline: 'middle', maxWidth: w - inner * 2 - 32,
  });

  const baseY = y + h - Math.min(28, h * 0.22);
  const valueSize = Math.min(58, Math.round(h * 0.44));
  const unitGap = item.unit === '%' ? 4 : 8;
  let unitWidth = 0;
  if (item.unit) {
    setFont(ctx, 700, 24, FONT_TEXT);
    unitWidth = Math.min((w - inner * 2) * 0.5, ctx.measureText(item.unit).width) + unitGap;
  }
  const value = drawText(ctx, item.value, x + inner, baseY, {
    weight: 800, size: valueSize, minSize: 30, family: FONT_NUM, color: theme.text, maxWidth: w - inner * 2 - unitWidth,
  });
  if (item.unit) {
    drawText(ctx, item.unit, x + inner + value.width + unitGap, baseY, {
      weight: 700, size: 24, minSize: 18, color: theme.muted, maxWidth: w - inner * 2 - value.width - unitGap,
    });
  }
}

function drawStatRow(ctx, theme, stats, x, y, totalWidth, h, { gap = 18, maxTileWidth = Infinity } = {}) {
  const items = stats.slice(0, 4);
  if (!items.length) return;
  const w = Math.min(maxTileWidth, (totalWidth - gap * (items.length - 1)) / items.length);
  items.forEach((item, i) => drawStatTile(ctx, theme, item, x + (w + gap) * i, y, w, h));
}

/** 幅が狭いカラム用: 1 枚のパネルに「アイコン + ラベル ……… 値」を縦に並べる。 */
function drawStatList(ctx, theme, stats, x, y, w, h) {
  const items = stats.slice(0, 4);
  if (!items.length) return;
  roundRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();

  const inner = 24;
  const rowH = h / items.length;
  items.forEach((item, i) => {
    const cy = y + rowH * (i + 0.5);
    if (i > 0) {
      ctx.fillStyle = theme.panelBorder;
      ctx.fillRect(x + inner, Math.round(y + rowH * i), w - inner * 2, 1.5);
    }
    drawIcon(ctx, item.icon, x + inner + 12, cy, 24, theme.accentText);

    // 値（右寄せ）: 数値 + 単位をひとまとまりで測ってから描く。
    const valueSize = Math.min(40, Math.round(rowH * 0.7));
    const unitGap = item.unit === '%' ? 3 : 6;
    let unitWidth = 0;
    if (item.unit) {
      setFont(ctx, 700, 22, FONT_TEXT);
      unitWidth = ctx.measureText(item.unit).width + unitGap;
    }
    const right = x + w - inner;
    const maxValueWidth = w * 0.5 - unitWidth;
    const value = fitText(ctx, item.value, { maxWidth: maxValueWidth, weight: 800, size: valueSize, minSize: 26, family: FONT_NUM });
    if (item.unit) {
      drawText(ctx, item.unit, right, cy + valueSize * 0.33, { weight: 700, size: 22, color: theme.muted, align: 'right', maxWidth: unitWidth });
    }
    drawText(ctx, item.value, right - unitWidth, cy + valueSize * 0.33, {
      weight: 800, size: valueSize, minSize: 26, family: FONT_NUM, color: theme.text, align: 'right', maxWidth: maxValueWidth,
    });
    drawText(ctx, item.label, x + inner + 38, cy + 1, {
      weight: 700, size: 24, minSize: 18, color: theme.muted, baseline: 'middle', maxWidth: w - inner * 2 - 38 - value.width - unitWidth - 16,
    });
  });
}

/** メダル風のエンブレム。マスコットが無いときにビジュアル枠へ描く。 */
function drawMedallion(ctx, theme, glyph, cx, cy, r) {
  if (glyph === 'star' || glyph === 'trophy') {
    // リボン
    ctx.fillStyle = theme.second;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + dir * r * 0.42, cy + r * 0.7);
      ctx.rotate(dir * -0.26);
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, 0);
      ctx.lineTo(r * 0.25, 0);
      ctx.lineTo(r * 0.25, r * 0.78);
      ctx.lineTo(0, r * 0.6);
      ctx.lineTo(-r * 0.25, r * 0.78);
      ctx.closePath();
      ctx.globalAlpha = 0.92;
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = r * 0.35;
  ctx.shadowOffsetY = r * 0.1;
  ctx.fillStyle = accentGradient(ctx, theme, cx - r, cy - r, cx + r, cy + r);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.restore();

  // ハイライトと内側のリング
  const shine = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  shine.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  shine.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shine;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.035);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, 0, TAU);
  ctx.stroke();

  const size = r * 1.02;
  if (glyph === 'flame') {
    withUnitBox(ctx, cx, cy + r * 0.02, size * 1.08, () => {
      ctx.fillStyle = theme.accentInk;
      flamePath(ctx);
      ctx.fill();
      ctx.fillStyle = theme.second;
      flameCorePath(ctx);
      ctx.fill();
    });
  } else {
    drawIcon(ctx, glyph, cx, cy + (glyph === 'trophy' ? r * 0.02 : 0), size, theme.accentInk);
  }

  // きらめき
  ctx.fillStyle = theme.accentText;
  for (const [dx, dy, s] of [[-1.28, -0.86, 0.2], [1.22, -1.02, 0.28], [1.36, 0.74, 0.16]]) {
    withUnitBox(ctx, cx + dx * r, cy + dy * r, r * s * 2, () => {
      starPath(ctx, 4, 0.14, 0.5);
      ctx.fill();
    });
  }
}

function drawVisual(ctx, theme, model, assets, zone) {
  const { cx, cy, size } = zone;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.ring;
  for (const k of [0.6, 0.8]) {
    ctx.beginPath();
    ctx.arc(cx, cy, size * k, 0, TAU);
    ctx.stroke();
  }
  if (assets && assets.mascot) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.47, size * 0.3, size * 0.045, 0, 0, TAU);
    ctx.fill();
    ctx.drawImage(assets.mascot, cx - size / 2, cy - size / 2, size, size);
  } else {
    drawMedallion(ctx, theme, model.glyph, cx, cy, size * (zone.corner ? 0.34 : 0.36));
  }
}

function drawFooter(ctx, theme, model, assets) {
  ctx.fillStyle = theme.footer;
  ctx.fillRect(0, FOOTER_Y, W, FOOTER_H);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(0, FOOTER_Y, W, 1.5);

  let x = PAD;
  if (assets && assets.icon) {
    const s = 54;
    const iy = FOOTER_Y + (FOOTER_H - s) / 2;
    ctx.save();
    roundRectPath(ctx, x, iy, s, s, 13);
    ctx.clip();
    ctx.drawImage(assets.icon, x, iy, s, s);
    ctx.restore();
    x += s + 16;
  }
  drawText(ctx, model.footer.site, x, FOOTER_Y + 43, { weight: 800, size: 27, minSize: 22, color: theme.footerText, maxWidth: 460 });
  drawText(ctx, model.footer.url, x, FOOTER_Y + 71, { weight: 500, size: 18, minSize: 14, family: FONT_NUM, color: theme.footerMuted, maxWidth: 620 });
  drawText(ctx, model.footer.hashtag, W - PAD, FOOTER_Y + 43, {
    weight: 800, size: 25, minSize: 20, color: theme.footerAccent, align: 'right', maxWidth: 380,
  });
  drawText(ctx, model.footer.tagline, W - PAD, FOOTER_Y + 71, {
    weight: 600, size: 18, minSize: 14, color: theme.footerMuted, align: 'right', maxWidth: 380,
  });
}

// ─── 種別ごとのレイアウト ────────────────────────────────────

const LEFT_W = 716; // ビジュアル枠が右にあるレイアウトでの、左カラムの幅

function paintToday(ctx, theme, model) {
  drawKicker(ctx, theme, model, 160, LEFT_W);
  if (model.headlineUnit) {
    drawHero(ctx, theme, model, 322, { size: 176, minSize: 92, unitSize: 66, maxWidth: LEFT_W });
  } else {
    drawText(ctx, model.headline, PAD, 304, { weight: 800, size: 96, minSize: 52, color: theme.text, maxWidth: LEFT_W });
  }
  drawText(ctx, model.sub[0] || '', PAD, 376, { weight: 600, size: 27, minSize: 21, color: theme.muted, maxWidth: LEFT_W });
  drawStatRow(ctx, theme, model.stats, PAD, 412, LEFT_W, 134);
}

function paintWeekly(ctx, theme, model) {
  const leftW = 470;
  drawKicker(ctx, theme, model, 160, 780);
  drawHero(ctx, theme, model, 300, { size: 128, minSize: 72, unitSize: 50, maxWidth: leftW });
  drawText(ctx, model.sub[0] || '', PAD, 348, { weight: 600, size: 25, minSize: 19, color: theme.muted, maxWidth: leftW });
  drawStatList(ctx, theme, model.stats, PAD, 380, leftW, 166);
  drawDayChart(ctx, theme, model.bars, { x: 574, y: 200, w: W - PAD - 574, h: 346 });
}

function drawDayChart(ctx, theme, bars, { x, y, w, h }) {
  roundRectPath(ctx, x, y, w, h, 26);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();

  const padX = 26;
  const top = y + 62;
  const base = y + h - 58;
  const chartH = base - top;
  const slot = (w - padX * 2) / Math.max(1, bars.length);
  const barW = Math.min(48, slot * 0.62);

  // 目盛り線
  ctx.fillStyle = theme.track;
  for (const k of [0, 0.5, 1]) ctx.fillRect(x + padX, Math.round(base - chartH * k), w - padX * 2, 1.5);

  bars.forEach((bar, i) => {
    const cx = x + padX + slot * (i + 0.5);
    const barH = bar.value > 0 ? Math.max(10, chartH * Math.min(1, bar.ratio)) : 6;
    const by = base - barH;
    roundRectPath(ctx, cx - barW / 2, by, barW, barH, Math.min(12, barW / 2, barH / 2));
    if (bar.value <= 0) ctx.fillStyle = theme.track;
    else if (bar.highlight) ctx.fillStyle = accentGradient(ctx, theme, cx, by, cx, base);
    else ctx.fillStyle = theme.second;
    ctx.globalAlpha = bar.value > 0 && !bar.highlight ? 0.78 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (bar.valueLabel) {
      if (bar.highlight) drawIcon(ctx, 'star', cx, by - 44, 18, theme.accentText);
      drawText(ctx, bar.valueLabel, cx, by - 12, {
        weight: 800, size: 21, minSize: 14, family: FONT_NUM, color: bar.highlight ? theme.accentText : theme.text, align: 'center', maxWidth: slot - 6,
      });
    }
    drawText(ctx, bar.label, cx, base + 36, {
      weight: bar.current ? 800 : 600, size: 22, minSize: 15, color: bar.current ? theme.text : theme.muted, align: 'center', maxWidth: slot - 6,
    });
    if (bar.current) {
      roundRectPath(ctx, cx - 12, base + 44, 24, 4, 2);
      ctx.fillStyle = theme.accent;
      ctx.fill();
    }
  });
}

function paintResult(ctx, theme, model) {
  if (model.variant === 'dojo') {
    paintDojo(ctx, theme, model);
    return;
  }
  drawKicker(ctx, theme, model, 160, 820);
  const gaugeBottom = drawGauge(ctx, theme, model.gauge, 218, 366, 132);
  if (model.gauge && model.gauge.passLabel) {
    const ly = Math.min(FOOTER_Y - 22, gaugeBottom + 30);
    const label = fitText(ctx, model.gauge.passLabel, { maxWidth: 300, weight: 700, size: 20, minSize: 15 });
    const startX = 218 - (label.width + 24) / 2;
    drawPassPin(ctx, theme, startX + 8, ly, 7);
    drawText(ctx, model.gauge.passLabel, startX + 24, ly + 1, {
      weight: 700, size: 20, minSize: 15, color: theme.muted, baseline: 'middle', maxWidth: 300,
    });
  }

  const x = 432;
  const w = W - PAD - x;
  drawText(ctx, model.headline, x, 272, { weight: 800, size: 58, minSize: 34, color: theme.text, maxWidth: w });
  if (model.barsKind === 'domains' && model.bars.length) {
    drawText(ctx, model.barsLabel, x, 322, { weight: 700, size: 21, minSize: 16, color: theme.accentText, maxWidth: w });
    drawDomainBars(ctx, theme, model.bars, { x, y: 340, w, h: 212 });
  } else if (model.stats.length) {
    drawStatRow(ctx, theme, model.stats, x, 330, w, 150, { maxTileWidth: 260 });
  }
}

/** アーキテクチャ道場: シナリオ名 + 星（3 つ中いくつ）+ ひとこと。マスコットは右の大きい枠。 */
function paintDojo(ctx, theme, model) {
  drawKicker(ctx, theme, model, 160, LEFT_W);
  const layout = layoutHeadline(ctx, model.headline, {
    maxWidth: LEFT_W, weight: 800, family: FONT_TEXT, oneLine: 72, oneLineMin: 54, twoLine: 60, minSize: 40,
  });
  const lineH = layout.size * 1.2;
  let y = 276 - (lineH * layout.lines.length) / 2 + layout.size * 0.86;
  for (const line of layout.lines) {
    drawText(ctx, line, PAD - 2, y, { weight: 800, size: layout.size, color: theme.text, maxWidth: LEFT_W });
    y += lineH;
  }

  const rating = model.rating || { value: 0, max: 3, label: '' };
  const size = 92;
  const gap = 20;
  const cy = 420;
  for (let i = 0; i < rating.max; i += 1) {
    const cx = PAD + size / 2 + i * (size + gap);
    const on = i < rating.value;
    drawIcon(ctx, 'star', cx, cy, size, on ? accentGradient(ctx, theme, cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2) : theme.track);
  }
  const labelX = PAD + rating.max * (size + gap) + 8;
  drawText(ctx, rating.label, labelX, cy + 2, {
    weight: 700, size: 28, minSize: 20, color: theme.muted, baseline: 'middle', maxWidth: PAD + LEFT_W - labelX,
  });
  drawText(ctx, model.sub[0] || '', PAD, 524, { weight: 700, size: 30, minSize: 22, color: theme.accentText, maxWidth: LEFT_W });
}

function drawGauge(ctx, theme, gauge, cx, cy, r) {
  const lineWidth = 30;
  if (!gauge) return cy + r;
  ctx.lineCap = 'round';
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = theme.track;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();

  const ratio = Math.max(0, Math.min(1, gauge.ratio));
  if (ratio > 0) {
    ctx.strokeStyle = accentGradient(ctx, theme, cx - r, cy - r, cx + r, cy + r);
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(0.9999, ratio));
    ctx.stroke();
  }

  if (gauge.passRatio != null) {
    // 合格ラインの目安: リング上のピン（凡例の丸と同じ形）
    const a = -Math.PI / 2 + TAU * gauge.passRatio;
    drawPassPin(ctx, theme, cx + Math.cos(a) * r, cy + Math.sin(a) * r, lineWidth / 2 - 3);
  }

  // 中央の数値（数値 + % をひとまとまりで中央寄せ）
  const inner = (r - lineWidth / 2) * 2 - 44;
  setFont(ctx, 800, 46, FONT_NUM);
  const unitW = ctx.measureText(gauge.unit).width;
  const value = fitText(ctx, gauge.value, { maxWidth: inner - unitW - 6, weight: 800, size: 112, minSize: 60, family: FONT_NUM });
  const startX = cx - (value.width + 6 + unitW) / 2;
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, 800, value.size, FONT_NUM);
  ctx.fillText(value.text, startX, cy + 30);
  drawText(ctx, gauge.unit, startX + value.width + 6, cy + 30, { weight: 800, size: 46, family: FONT_NUM, color: theme.accentText, maxWidth: unitW + 2 });
  drawText(ctx, gauge.caption, cx, cy + 70, { weight: 700, size: 21, minSize: 15, color: theme.muted, align: 'center', maxWidth: inner - 30 });
  return cy + r + lineWidth / 2;
}

function drawPassPin(ctx, theme, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = theme.text;
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.34);
  ctx.strokeStyle = theme.accentInk;
  ctx.stroke();
}

function drawDomainBars(ctx, theme, bars, { x, y, w, h }) {
  const n = bars.length;
  const rowH = Math.min(56, h / n);
  const pctW = 80;
  const barW = 196;
  const barH = n > 4 ? 12 : 14;
  bars.forEach((bar, i) => {
    const cy = y + rowH * i + rowH / 2;
    const bx = x + w - pctW - barW;
    drawText(ctx, bar.label, x, cy + 1, {
      weight: 600, size: n > 4 ? 20 : 22, minSize: 18, color: theme.text, baseline: 'middle', maxWidth: bx - x - 20,
    });
    roundRectPath(ctx, bx, cy - barH / 2, barW, barH, barH / 2);
    ctx.fillStyle = theme.track;
    ctx.fill();
    const fillW = Math.max(barH, barW * Math.max(0, Math.min(1, bar.ratio)));
    if (bar.ratio > 0) {
      roundRectPath(ctx, bx, cy - barH / 2, fillW, barH, barH / 2);
      ctx.fillStyle = accentGradient(ctx, theme, bx, cy, bx + barW, cy);
      ctx.fill();
    }
    drawText(ctx, bar.valueLabel, x + w, cy + 1, {
      weight: 800, size: n > 4 ? 23 : 25, family: FONT_NUM, color: theme.text, align: 'right', baseline: 'middle', maxWidth: pctW - 10,
    });
  });
}

/**
 * 見出しを 1〜2 行に収める。1 行で入らなければ、行幅がなるべく揃う位置で折り返す
 * （英語は空白、日本語は Intl.Segmenter の単語境界。使えなければ文字単位）。
 */
function layoutHeadline(ctx, text, { maxWidth, weight, family, oneLine, oneLineMin = oneLine, twoLine, minSize }) {
  const str = String(text ?? '');
  for (let px = oneLine; px >= oneLineMin; px -= 2) {
    setFont(ctx, weight, px, family);
    if (ctx.measureText(str).width <= maxWidth) return { lines: [str], size: px };
  }

  const pieces = segmentWords(str);
  for (let px = twoLine; px >= minSize; px -= 2) {
    setFont(ctx, weight, px, family);
    let best = null;
    for (let i = 1; i < pieces.length; i += 1) {
      const a = pieces.slice(0, i).join('').trim();
      const b = pieces.slice(i).join('').trim();
      if (!a || !b) continue;
      const wa = ctx.measureText(a).width;
      const wb = ctx.measureText(b).width;
      if (wa > maxWidth || wb > maxWidth) continue;
      const spread = Math.abs(wa - wb);
      if (!best || spread < best.spread) best = { lines: [a, b], spread };
    }
    if (best) return { lines: best.lines, size: px };
  }
  setFont(ctx, weight, minSize, family);
  return { lines: [ellipsizeToWidth(ctx, str, maxWidth)], size: minSize };
}

function segmentWords(text) {
  if (/\s/.test(text)) return text.split(/(?<=\s)/);
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const words = Array.from(new Intl.Segmenter('ja', { granularity: 'word' }).segment(text), (s) => s.segment);
      if (words.length > 1) return words;
    } catch {
      // fall through
    }
  }
  return splitGraphemes(text);
}

function paintTitle(ctx, theme, model) {
  drawKicker(ctx, theme, model, 160, LEFT_W);
  const layout = layoutHeadline(ctx, model.headline, {
    maxWidth: LEFT_W, weight: 800, family: FONT_TEXT, oneLine: 100, oneLineMin: 74, twoLine: 86, minSize: 48,
  });
  const lineH = layout.size * 1.18;
  const blockH = lineH * layout.lines.length;
  let y = 312 - blockH / 2 + layout.size * 0.86;
  for (const line of layout.lines) {
    drawText(ctx, line, PAD - 2, y, { weight: 800, size: layout.size, color: theme.text, maxWidth: LEFT_W });
    y += lineH;
  }
  drawText(ctx, model.sub[0] || '', PAD, 448, { weight: 700, size: 30, minSize: 22, color: theme.accentText, maxWidth: LEFT_W });
  if (model.progress) {
    drawText(ctx, model.progress.label, PAD, 500, { weight: 600, size: 24, minSize: 18, color: theme.muted, maxWidth: LEFT_W });
    const bw = 640;
    roundRectPath(ctx, PAD, 520, bw, 16, 8);
    ctx.fillStyle = theme.track;
    ctx.fill();
    const fw = Math.max(16, bw * model.progress.ratio);
    roundRectPath(ctx, PAD, 520, fw, 16, 8);
    ctx.fillStyle = accentGradient(ctx, theme, PAD, 528, PAD + bw, 528);
    ctx.fill();
  }
}

function paintStreak(ctx, theme, model) {
  drawKicker(ctx, theme, model, 160, LEFT_W);
  drawHero(ctx, theme, model, 348, { size: 216, minSize: 110, unitSize: 68, maxWidth: LEFT_W });
  drawText(ctx, model.sub[0] || '', PAD, 404, { weight: 600, size: 28, minSize: 21, color: theme.muted, maxWidth: LEFT_W });

  const r = 25;
  const step = 80;
  model.dots.slice(0, 7).forEach((dot, i) => {
    const cx = PAD + r + step * i;
    const cy = 470;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    if (dot.active) {
      ctx.fillStyle = accentGradient(ctx, theme, cx - r, cy - r, cx + r, cy + r);
      ctx.fill();
      drawIcon(ctx, 'check', cx, cy + 1, 28, theme.accentInk);
    } else {
      ctx.lineWidth = 3;
      ctx.strokeStyle = theme.track;
      ctx.stroke();
    }
    drawText(ctx, dot.label, cx, cy + 58, {
      weight: dot.current ? 800 : 600, size: 21, minSize: 14, color: dot.current ? theme.text : theme.muted, align: 'center', maxWidth: step - 8,
    });
  });
}

function paintPassed(ctx, theme, model) {
  drawKicker(ctx, theme, model, 160, LEFT_W);
  drawText(ctx, model.headline, PAD - 2, 278, { weight: 800, size: 98, minSize: 60, color: theme.text, maxWidth: LEFT_W });
  let y = 346;
  if (model.examCode) {
    drawText(ctx, model.examCode, PAD, y, { weight: 800, size: 54, minSize: 36, family: FONT_NUM, color: theme.accentText, maxWidth: LEFT_W });
    y += 40;
  } else {
    y -= 14;
  }
  drawText(ctx, model.sub[0] || '', PAD, y, { weight: 600, size: 26, minSize: 19, color: theme.text, maxWidth: LEFT_W });
  drawStatRow(ctx, theme, model.stats, PAD, 416, LEFT_W, 132);
}

const PAINTERS = {
  today: paintToday,
  weekly: paintWeekly,
  result: paintResult,
  title: paintTitle,
  streak: paintStreak,
  passed: paintPassed,
};

/**
 * カードを描く。
 * @param {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} ctx 1200×675 のキャンバスのコンテキスト
 * @param {object} model buildShareCardModel の戻り値
 * @param {{ mascot?: CanvasImageSource | null, icon?: CanvasImageSource | null }} [assets]
 *   読み込めた画像だけを渡す。mascot が無ければ種別ごとのエンブレムを描く。
 */
export function drawShareCard(ctx, model, assets = {}) {
  const theme = SHARE_CARD_THEMES[model.theme] || SHARE_CARD_THEMES.navy;
  const zone = visualZone(model);
  ctx.save();
  ctx.globalAlpha = 1;
  drawBackground(ctx, theme, model, zone);
  drawVisual(ctx, theme, model, assets, zone);
  drawHeader(ctx, theme, model);
  (PAINTERS[model.type] || paintToday)(ctx, theme, model);
  drawFooter(ctx, theme, model, assets);
  ctx.restore();
}

// ─── 画像の読み込みと PNG 化 ──────────────────────────────────

const imageCache = new Map();
// 読み込めなかった画像を、次に読み直すまでの間隔。
const FAILED_IMAGE_RETRY_MS = 20000;

function loadImageElement(src, timeoutMs) {
  return new Promise((resolve) => {
    if (typeof Image !== 'function') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.decoding = 'async';
    img.src = src;
  });
}

/**
 * SVG を取得し、width / height が無ければ補ってから画像として読み込む。
 * （viewBox だけの SVG は、ブラウザによっては canvas に描けないため）
 */
async function loadSvgImage(url, size, timeoutMs) {
  if (typeof fetch !== 'function' || typeof DOMParser !== 'function' || typeof URL.createObjectURL !== 'function') {
    return loadImageElement(url, timeoutMs);
  }
  let text;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    text = await res.text();
  } catch {
    return loadImageElement(url, timeoutMs);
  }
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg') return null;
  if (!svg.getAttribute('width') || !svg.getAttribute('height')) {
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
  }
  const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    return await loadImageElement(blobUrl, timeoutMs);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * 画像を 1 枚読み込む（結果は URL ごとにキャッシュ）。失敗・タイムアウト時は null。
 * 失敗は少しの間だけ覚えておき、そのあとは読み直す（一時的な通信エラーで、ずっと画像無しにならないように）。
 * @returns {Promise<HTMLImageElement | null>}
 */
export function loadShareImage(url, { size = 512, timeoutMs = 4000 } = {}) {
  const key = String(url);
  if (!imageCache.has(key)) {
    const task = (/\.svg(?:$|[?#])/i.test(key) ? loadSvgImage(key, size, timeoutMs) : loadImageElement(key, timeoutMs))
      .catch(() => null)
      .then((image) => {
        if (!image) {
          const timer = setTimeout(() => {
            if (imageCache.get(key) === task) imageCache.delete(key);
          }, FAILED_IMAGE_RETRY_MS);
          if (timer && typeof timer.unref === 'function') timer.unref();
        }
        return image;
      });
    imageCache.set(key, task);
  }
  return imageCache.get(key);
}

/** 画像の URL の基準（index.html のある場所）。 */
function pageBaseUrl() {
  if (typeof document !== 'undefined' && document.baseURI) return document.baseURI;
  if (typeof location !== 'undefined' && location.href) return location.href;
  return 'http://localhost/';
}

/** マスコット画像の URL。基本の姿は assets/mascot/mascot-<mood>.svg、ほかの色や着せ替えは data URL。 */
export function getMascotUrl(mood, baseUrl = pageBaseUrl(), color = getActiveMascotColor(), look = getActiveMascotLook()) {
  const safe = SHARE_MASCOT_MOODS.includes(mood) ? mood : 'idle';
  return new URL(mascotImageSrc(safe, color, 'assets/mascot/', look), baseUrl).href;
}

/**
 * カードに使う画像（マスコットとサイトアイコン）を読み込む。読み込めなかったものは null。
 * @returns {Promise<{ mascot: HTMLImageElement | null, icon: HTMLImageElement | null }>}
 */
export async function loadShareCardAssets(model, { baseUrl = pageBaseUrl() } = {}) {
  const [mascot, icon] = await Promise.all([
    loadShareImage(getMascotUrl(model?.mood, baseUrl), { size: 480 }),
    loadShareImage(new URL('assets/icon.svg', baseUrl).href, { size: 512 }),
  ]);
  return { mascot, icon };
}

/** カード用のキャンバス（1200×675）を作る。作れない環境では null。 */
export function createShareCanvas() {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    return canvas;
  }
  if (typeof OffscreenCanvas === 'function') {
    try {
      return new OffscreenCanvas(W, H);
    } catch {
      // fall through
    }
  }
  return null;
}

/** Canvas 2D でカードを描ける環境か。 */
export function isShareCardSupported() {
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      return Boolean(document.createElement('canvas').getContext('2d'));
    }
    return typeof OffscreenCanvas === 'function' && Boolean(new OffscreenCanvas(1, 1).getContext('2d'));
  } catch {
    return false;
  }
}

/** `data:image/png;base64,...` を Blob にする。PNG でなければ null。 */
function pngDataUrlToBlob(dataUrl) {
  const prefix = 'data:image/png;base64,';
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) return null;
  const binary = atob(dataUrl.slice(prefix.length));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

/**
 * キャンバスを PNG の Blob にする。
 *
 * <canvas> では toDataURL（同期処理）を使う。toBlob() や OffscreenCanvas の convertToBlob() は
 * ブラウザの空き時間や GPU の処理を待つので、ページが忙しいと数秒かかることがある。
 * シェアはボタンを押した直後に画像が要る（共有シートやクリップボードはユーザー操作の直後しか
 * 使えない）ため、すぐ結果が返る方法を優先する。
 *
 * @returns {Promise<Blob>}
 */
export function canvasToPngBlob(canvas) {
  if (typeof canvas.toDataURL === 'function' && typeof atob === 'function') {
    try {
      const blob = pngDataUrlToBlob(canvas.toDataURL('image/png'));
      if (blob) return Promise.resolve(blob);
    } catch (err) {
      return Promise.reject(err);
    }
  }
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('toBlob_unavailable'));
      return;
    }
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob_failed'))), 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}

async function paintPngBlob(model, assets, canvas) {
  const surface = canvas || createShareCanvas();
  // willReadFrequently: CPU 側で描くキャンバスにして、書き出すときの GPU からの読み戻し待ちを避ける。
  const ctx = surface ? surface.getContext('2d', { willReadFrequently: true }) : null;
  if (!ctx) throw new Error('canvas_unavailable');
  drawShareCard(ctx, model, assets);
  return canvasToPngBlob(surface);
}

/**
 * カードを PNG（1200×675）にする。
 * @param {object} model
 * @param {{ assets?: object, canvas?: HTMLCanvasElement | OffscreenCanvas, baseUrl?: string }} [options]
 *   `assets` を渡すと読み込みを省く（`{}` ならマスコット無しで描く）。
 * @returns {Promise<Blob>}
 */
export async function renderShareCardBlob(model, { assets, canvas, baseUrl } = {}) {
  const resolved = assets || await loadShareCardAssets(model, baseUrl ? { baseUrl } : {});
  try {
    return await paintPngBlob(model, resolved, canvas);
  } catch (err) {
    // 画像が原因でキャンバスを書き出せない環境では、画像無しで描き直す。
    if (!resolved.mascot && !resolved.icon) throw err;
    return paintPngBlob(model, {}, null);
  }
}
