/**
 * js/homeScene.js — トップページの入口で、ナビ丸を動かし、あいさつする。
 *
 * - あいさつ: 名前を登録していれば名前で呼ぶ。ナビ丸を押すと、色ごとのひとことに変わる
 *   （設定やダッシュボードのナビ丸と同じ言葉。js/mascotColor.js）
 * - 動き: 歩いて出てきて、丘の上で本を読んだり鼻歌を歌ったりし、しばらくすると眠る。押すと起きる
 * - 空の動きは CSS だけ（assets/home-scene.css）。ここでは、止める・再開するの切り替えだけをする
 *
 * docs/issues/exam-home.md
 */
import { getActiveMascotColor, renderMascot } from './mascot.js';
import { MASCOT_COLOR_EVENT, mascotTalk } from './mascotColor.js';
import { t } from './i18n.js';

/** 「動きを止める」を選んだら 'off'。このブラウザーにだけ保存する。 */
export const HOME_MOTION_STORAGE_KEY = 'asn_home_motion_v1';

/**
 * ナビ丸がすることの順番。`to` は歩いていく先（-1 = 左の端、0 = まん中、1 = 右の端）、
 * `mood` はその場で見せる表情と長さ。最後まで行くと眠って、押されるまでそのまま。
 */
export const HOME_ACTS = Object.freeze([
  { mood: 'wave', ms: 4200 },
  { to: 1 },
  { mood: 'study', ms: 5200 },
  { mood: 'idea', ms: 2600 },
  { to: -1 },
  { mood: 'hum', ms: 4600 },
  { mood: 'happy', ms: 3000 },
  { to: 0 },
  { mood: 'cheer', ms: 3600 },
  { mood: 'think', ms: 3600 },
  { to: 1 },
  { mood: 'wink', ms: 2600 },
  { to: 0 },
  { mood: 'sparkle', ms: 3600 },
  { mood: 'idle', ms: 5000 },
  { mood: 'sleepy', ms: 5200 },
  { mood: 'sleep', ms: 0 },
].map(Object.freeze));

const ENTER_MS = 1900;
const WALK_PX_PER_SECOND = 42;
const TALK_MS = 5200;

/** はじめに言うあいさつ。 */
export function homeGreeting({ name = '', returning = false } = {}) {
  const trimmed = String(name || '').trim();
  if (trimmed) return { key: 'home.greetingName', params: { name: trimmed } };
  return { key: returning ? 'home.greetingBack' : 'home.lead', params: {} };
}

// ─── DOM ─────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

let wired = false;
let greeting = homeGreeting();
let entered = false;
let onScreen = false;
let step = 0;
let position = 0; // 今いる場所（px）
let turn = 0;
let timer = 0;

function isStopped() {
  try {
    return localStorage.getItem(HOME_MOTION_STORAGE_KEY) === 'off';
  } catch {
    return false;
  }
}
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const moves = () => !isStopped() && !reducedMotion();

function say(text) {
  const bubble = $('homeGreeting');
  if (bubble.textContent === text) return;
  bubble.textContent = text;
  if (moves()) bubble.animate([{ transform: 'scale(0.9)' }, { transform: 'scale(1.04)' }, { transform: 'none' }], 260);
}

function pose(mood, { exact = false } = {}) {
  renderMascot($('homeMascot'), mood, { animate: moves(), exact });
}

function next(ms) {
  clearTimeout(timer);
  timer = setTimeout(act, ms);
}

/** ふきだしの下から出ない範囲で歩き、かかる時間（ms）を返す。 */
function walk(to) {
  const range = Math.max(0, Math.min(
    $('homeGreeting').offsetWidth / 2 - 34,
    ($('homeHero').offsetWidth - $('homeMascot').offsetWidth) / 2,
  ));
  const target = Math.round(to * range);
  const ms = Math.round((Math.abs(target - position) / WALK_PX_PER_SECOND) * 1000);
  const walker = $('homeWalker');
  walker.style.transition = `transform ${ms}ms linear`;
  walker.style.transform = `translateX(${target}px)`;
  position = target;
  pose('happy', { exact: true }); // 足踏みする表情。色ごとのくせに変えると、足が止まる
  return ms;
}

function act() {
  if (!onScreen || !moves()) return;
  const current = HOME_ACTS[step];
  if (!current) return;
  step += 1;
  if ('to' in current) next(walk(current.to));
  else {
    pose(current.mood);
    if (current.ms) next(current.ms);
  }
}

function enter() {
  entered = true;
  const walker = $('homeWalker');
  walker.style.visibility = '';
  walker.classList.add('is-entering');
  walker.addEventListener('animationend', (event) => {
    if (event.target === walker) walker.classList.remove('is-entering');
  });
  pose('happy', { exact: true });
  next(ENTER_MS);
}

/** 今の設定と、見えているかどうかに合わせて、動かすか止める。 */
function update() {
  const hero = $('homeHero');
  const stopped = isStopped();
  hero.dataset.motion = stopped ? 'off' : 'on';
  hero.toggleAttribute('data-away', !onScreen);
  const button = $('homeMotionBtn');
  button.hidden = reducedMotion();
  const label = t(stopped ? 'home.motionPlay' : 'home.motionStop');
  button.setAttribute('aria-label', label);
  button.title = label;

  clearTimeout(timer);
  if (!moves()) {
    const walker = $('homeWalker');
    walker.style.visibility = '';
    walker.style.transition = '';
    walker.style.transform = '';
    position = 0;
    step = 0;
    pose('wave');
  } else if (onScreen) {
    if (entered) act();
    else enter();
  }
}

function burst(button) {
  for (let i = 0; i < 7; i += 1) {
    const star = document.createElement('i');
    star.className = 'home-burst';
    button.append(star);
    const angle = (Math.PI * 2 * i) / 7 - Math.PI / 2;
    const away = `translate(${Math.round(Math.cos(angle) * 120)}px, ${Math.round(Math.sin(angle) * 105)}px) scale(0.3) rotate(120deg)`;
    star.animate([{ transform: 'scale(0.6)', opacity: 1 }, { transform: away, opacity: 0 }], { duration: 700, easing: 'ease-out' })
      .finished.then(() => star.remove(), () => star.remove());
  }
}

function talk() {
  const asleep = $('homeMascot').dataset.mascotMood === 'sleep';
  const { mood, lineKey } = mascotTalk(getActiveMascotColor(), turn);
  turn += 1;
  say(t(lineKey));
  if (!moves()) {
    pose(mood, { exact: true });
    return;
  }
  // 歩いているとちゅうなら、その場で止まって話す。
  const walker = $('homeWalker');
  position = Math.round(new window.DOMMatrixReadOnly(getComputedStyle(walker).transform).m41);
  walker.classList.remove('is-entering');
  walker.style.transition = '';
  walker.style.transform = `translateX(${position}px)`;

  const button = $('homeMascotBtn');
  button.animate([{ transform: 'none' }, { transform: 'translateY(-22px) scale(0.98, 1.03)' }, { transform: 'scale(1.04, 0.95)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  burst(button);
  step = 1; // 話したら、また歩きだす
  if (!asleep) {
    pose(mood, { exact: true });
    next(TALK_MS);
    return;
  }
  pose('surprise');
  clearTimeout(timer);
  timer = setTimeout(() => {
    pose(mood, { exact: true });
    next(TALK_MS);
  }, 900);
}

function wire() {
  wired = true;
  $('homeMascotBtn').addEventListener('click', talk);
  $('homeMotionBtn').addEventListener('click', () => {
    try {
      if (isStopped()) localStorage.removeItem(HOME_MOTION_STORAGE_KEY);
      else localStorage.setItem(HOME_MOTION_STORAGE_KEY, 'off');
    } catch {
      return; // 保存できないブラウザーでは切り替えられない
    }
    update();
  });
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', update);
  // ひとことは、それを言った色のもの。色が変わったら、あいさつに戻す。
  document.addEventListener(MASCOT_COLOR_EVENT, () => {
    turn = 0;
    say(t(greeting.key, greeting.params));
  });
  // 下の一覧を見ているあいだと、試験のページを開いているあいだは止める。
  new IntersectionObserver((entries) => {
    const visible = entries[entries.length - 1].isIntersecting;
    if (visible === onScreen) return;
    onScreen = visible;
    update();
  }).observe($('homeHero'));
}

/** トップページを描くたびに呼ぶ（js/home.js renderHome）。 */
export function showHomeScene({ name, returning }) {
  if (!$('homeHero')) return;
  greeting = homeGreeting({ name, returning });
  say(t(greeting.key, greeting.params));
  if (!wired) wire();
  // 歩いて出てくるまでは見せない（まん中に一瞬出てから左へ飛ばないように）。
  if (!entered && moves()) $('homeWalker').style.visibility = 'hidden';
  const label = t(isStopped() ? 'home.motionPlay' : 'home.motionStop');
  $('homeMotionBtn').setAttribute('aria-label', label);
  $('homeMotionBtn').title = label;
}
