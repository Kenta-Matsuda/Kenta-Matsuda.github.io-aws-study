/**
 * Study-reminder push notifications, client side (issue #107).
 *
 * One reminder a day at a time the learner picks, delivered by the browser's push
 * service while the site is closed. The backend (infra/feedback, push.mjs) sends it
 * unless the learner has studied that day. Off by default.
 *
 * - `GET /push/key` says whether the backend is ready and which VAPID key to use, so
 *   nothing changes here when the owner sets it up. Until then the feature is hidden.
 * - A device is known to the server only by a random token (like js/leaderboard.js).
 *   The token of a registration that must be deleted is kept in `leave` until the
 *   server has confirmed it, also across "reset data".
 * - Every visit renews the registration once a day: the server pauses reminders after
 *   two weeks without one. Changes made offline go out with the next sync.
 *
 * The controls are in js/pushUi.js, the notification itself is shown by sw.js.
 */

import { loadDailyState } from './dailyStore.js';
import { activeDaysFromOffsets, toDayString } from './dailyRitual.js';
import { getFeedbackApiBaseUrl } from './feedbackApi.js';
import { getLocale, t } from './i18n.js';
import { buildReminders } from './pushMessage.js';
import { getLastExamId, getRecentDailyXp, getStreakInfo, getXpSummary } from './storage.js';

const STORAGE_KEY = 'asn_push_v1';
// Read by sw.js (it has no localStorage): what it needs to renew a registration the
// browser replaced, the texts of the next reminders, and the exam to open. Keep the names
// in step with sw.js.
export const PUSH_STASH_CACHE = 'asn-push';
export const PUSH_STASH_URL = './push-registration.json';

const REQUEST_TIMEOUT_MS = 10000;
const SW_READY_TIMEOUT_MS = 15000;
const RETRY_BASE_MS = 30000;
const RETRY_MAX_MS = 10 * 60 * 1000;
const KEY_MAX_AGE_MS = 6 * 3600 * 1000;
// "Not set up yet" is asked again sooner, so the switch appears soon after the setup.
const KEY_MAX_AGE_DISABLED_MS = 3600 * 1000;
const MAX_PENDING_LEAVES = 5;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const today = () => toDayString(new Date());

// ─── pure helpers ───────────────────────────────────────────

/** The quarter hour a chosen time is sent at. Mirrors toSendTime() in infra/feedback/src/push.mjs. */
export function effectiveSendTime(time) {
  const [h, m] = time.split(':').map(Number);
  const minutes = Math.min(Math.ceil((h * 60 + m) / 15) * 15, 24 * 60 - 15);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** iPhone / iPad. iPadOS reports itself as a Mac, but no Mac has a touch screen. */
export function isIosDevice({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/**
 * Which controls to show.
 *   hidden       the backend is not ready (or not known yet): the site looks as if there were no push
 *   ios-install  iPhone / iPad in a browser tab: Web Push needs the Home Screen app
 *   unsupported / denied / off / on
 * @param {{ available: boolean, on: boolean, supported: boolean, ios: boolean, standalone: boolean, permission: string }} env
 */
export function pickPushView({ available, on, supported, ios, standalone, permission }) {
  if (on && supported && permission === 'granted') return 'on';
  if (!available) return 'hidden';
  if (ios && !standalone) return 'ios-install';
  if (!supported) return 'unsupported';
  if (permission === 'denied') return 'denied';
  return 'off';
}

export function base64UrlToBytes(text) {
  const binary = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function bytesToBase64Url(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ─── state ──────────────────────────────────────────────────

/*
 * on / token / time   the learner's choice and this device's anonymous token
 * sent                fingerprint of the registration the server accepted last ('' = none yet)
 * seenDay             local day of that registration
 * studiedDay          last local day the server was told about
 * leave               tokens whose deletion the server has not confirmed yet
 * server              { at, key } last answer of /push/key ('' = not ready)
 */
function emptyState() {
  return { on: false, token: '', time: '', sent: '', seenDay: '', studiedDay: '', leave: [], server: null };
}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (parsed && typeof parsed === 'object') {
      return { ...emptyState(), ...parsed, leave: Array.isArray(parsed.leave) ? parsed.leave : [] };
    }
  } catch { /* fall through */ }
  return emptyState();
}

function patch(changes) {
  const next = { ...load(), ...changes };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage full / blocked */ }
  return next;
}

const changeListeners = new Set();
/** Called whenever the view may have changed. */
export function onPushChange(fn) { changeListeners.add(fn); }
function notifyChange() { for (const fn of changeListeners) fn(); }

function environment() {
  const ios = isIosDevice(navigator);
  let standalone = navigator.standalone === true;
  try { standalone = standalone || matchMedia('(display-mode: standalone)').matches; } catch { /* old browser */ }
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { ios, standalone, supported, permission: supported ? Notification.permission : 'default' };
}

export function getPushTime() {
  const saved = load().time;
  return TIME_RE.test(saved) ? saved : loadDailyState().reminder.time;
}

/** Everything the controls need. `registered` is false while the server has not confirmed yet. */
export function getPushStatus() {
  const s = load();
  const env = environment();
  const available = Boolean(getFeedbackApiBaseUrl() && s.server?.key);
  return {
    view: getFeedbackApiBaseUrl() ? pickPushView({ ...env, available, on: s.on }) : 'hidden',
    ios: env.ios,
    time: getPushTime(),
    registered: Boolean(s.sent),
    paused: s.on && s.server?.key === '', // switched off on the server
  };
}

/** True when the server will remind this device today, so the page itself must not. */
export function isPushActive() {
  const { view, registered, paused } = getPushStatus();
  return view === 'on' && registered && !paused;
}

// ─── network ────────────────────────────────────────────────

/** @returns {Promise<{ status: number, data: object }>} status 0 = no answer */
async function request(path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${getFeedbackApiBaseUrl()}${path}`, body === undefined ? { signal: ctrl.signal } : {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
      keepalive: true, // "reset data" reloads the page right after
      signal: ctrl.signal,
    });
    return { status: res.status, data: (await res.json().catch(() => null)) || {} };
  } catch {
    return { status: 0, data: {} };
  } finally {
    clearTimeout(timer);
  }
}

/** The server's VAPID key: '' = not ready, null = could not ask. */
async function serverKey({ fresh = false } = {}) {
  const { server } = load();
  const age = Date.now() - Number(server?.at || 0);
  if (!fresh && server && age >= 0 && age < (server.key ? KEY_MAX_AGE_MS : KEY_MAX_AGE_DISABLED_MS)) return server.key;
  const { status, data } = await request('/push/key');
  // 404: the deployed backend is older than this feature.
  if (status !== 200 && status !== 404) return null;
  const key = data.enabled === true && typeof data.publicKey === 'string' ? data.publicKey : '';
  patch({ server: { at: Date.now(), key } });
  return key;
}

async function serviceWorker() {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('service_worker_timeout')), SW_READY_TIMEOUT_MS); });
  try { return await Promise.race([navigator.serviceWorker.ready, timeout]); } finally { clearTimeout(timer); }
}

let stashQueue = Promise.resolve();
function writeStash(changes) {
  stashQueue = stashQueue.then(async () => {
    if (!load().on) return; // switched off meanwhile
    const cache = await caches.open(PUSH_STASH_CACHE);
    const old = await (await cache.match(PUSH_STASH_URL))?.json().catch(() => null);
    await cache.put(PUSH_STASH_URL, new Response(JSON.stringify({ ...old, ...changes }), { headers: { 'content-type': 'application/json' } }));
  }).catch(() => { /* only a convenience for sw.js */ });
  return stashQueue;
}

/** Write the texts of the next reminders for sw.js. They stay on the device. */
function writeReminders() {
  try {
    const { today: day, offsets } = getRecentDailyXp();
    const daily = loadDailyState();
    const { remainingXp, nextTitle } = getXpSummary();
    const messages = buildReminders({
      daily, activeDays: activeDaysFromOffsets({ today: day, offsets, log: daily.log }), today: day, remainingXp, nextTitle, t,
    });
    return writeStash({ messages, lang: getLocale() });
  } catch (err) {
    console.warn('[push] reminder texts failed:', err); // sw.js has a general text
    return Promise.resolve();
  }
}

async function browserSubscription(key) {
  const { pushManager } = await serviceWorker();
  const existing = await pushManager.getSubscription();
  if (existing) {
    const usedKey = existing.options?.applicationServerKey;
    if (!usedKey || bytesToBase64Url(usedKey) === key) return existing;
    await existing.unsubscribe(); // made with a VAPID key that has been replaced
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) });
}

async function dropBrowserSubscription() {
  try {
    if (!environment().supported) return;
    await (await (await serviceWorker()).pushManager.getSubscription())?.unsubscribe();
  } catch { /* the server side is removed anyway */ }
}

const studiedToday = () => getStreakInfo().hadActivityToday;

/**
 * Register this device, or renew it.
 * @returns {Promise<'ok'|'paused'|'retry'|'unsupported'|'failed'>}
 */
async function register({ renewed = false, fresh = false } = {}) {
  const s = load();
  const day = today();
  const key = await serverKey({ fresh: fresh || s.seenDay !== day });
  if (key === null) return 'retry';
  if (!key) return 'paused';

  let subscription;
  try {
    subscription = await browserSubscription(key);
  } catch (err) {
    console.warn('[push] subscribe failed:', err);
    patch({ sent: '' });
    return 'failed';
  }
  const settings = {
    time: getPushTime(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    lang: getLocale(),
    key,
  };
  const { endpoint, keys } = subscription.toJSON();
  const fingerprint = JSON.stringify([endpoint, settings]);
  if (s.sent === fingerprint && s.seenDay === day) return 'ok';

  const registration = { token: s.token, ...settings };
  await writeStash({ url: `${getFeedbackApiBaseUrl()}/push/subscribe`, body: registration });
  const studied = studiedToday();
  const { status, data } = await request('/push/subscribe', {
    ...registration, subscription: { endpoint, keys }, ...(studied ? { studiedDay: day } : {}),
  });
  if (status === 200) {
    if (data.created && s.sent && !renewed) {
      // The server had dropped this device: its push address had expired. Get a new one.
      patch({ sent: '' });
      await subscription.unsubscribe().catch(() => {});
      return register({ renewed: true });
    }
    patch({ sent: fingerprint, seenDay: day, ...(studied ? { studiedDay: day } : {}) });
    return 'ok';
  }
  if (status === 409 && !fresh) return register({ renewed, fresh: true });
  if (data.error === 'unsupported_push_service') return 'unsupported';
  return 'retry';
}

async function flushLeaves() {
  for (const token of load().leave) {
    const { status } = await request('/push/unsubscribe', { token });
    const done = status === 200 || (status >= 400 && status < 500 && status !== 429);
    if (!done) return false;
    patch({ leave: load().leave.filter((x) => x !== token) });
  }
  return true;
}

/** Forget the registration here, and queue its deletion on the server. */
async function leaveNow() {
  const s = load();
  const { time, server } = s;
  const leave = [...new Set([...s.leave, s.token].filter(Boolean))].slice(-MAX_PENDING_LEAVES);
  patch({ ...emptyState(), time, server, leave });
  await stashQueue;
  try { await caches.delete(PUSH_STASH_CACHE); } catch { /* nothing to delete */ }
  const [left] = await Promise.all([flushLeaves(), dropBrowserSubscription()]);
  return left;
}

// ─── one operation at a time ────────────────────────────────

let chain = Promise.resolve();
function exclusive(fn) {
  const run = chain.then(fn);
  chain = run.catch(() => {});
  return run.finally(notifyChange);
}

let failures = 0;
let retryTimer = null;
function scheduleRetry(failed) {
  clearTimeout(retryTimer);
  if (!failed) { failures = 0; return; }
  retryTimer = setTimeout(() => syncPush(), Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** failures));
  failures += 1;
}

/** Bring the server up to date with this device. Safe to call often: it sends only what changed. */
export function syncPush() {
  if (!getFeedbackApiBaseUrl()) return Promise.resolve('off');
  return exclusive(async () => {
    let result = 'off';
    // Permission taken back in the browser settings: the registration is dead.
    if (load().on && environment().permission !== 'granted') await leaveNow();
    const left = await flushLeaves();
    if (load().on) {
      await writeReminders();
      result = await register();
      const day = today();
      if (result === 'ok' && load().studiedDay !== day && studiedToday()) {
        const { status } = await request('/push/studied', { token: load().token, day });
        if (status === 200) patch({ studiedDay: day });
        else if (status === 404) {
          patch({ seenDay: '' });
          result = await register();
        } else result = 'retry';
      }
    }
    scheduleRetry(!left || result === 'retry');
    return result;
  });
}

// ─── actions ────────────────────────────────────────────────

/**
 * Turn reminders on. Call it straight from the tap: the browser asks for permission here.
 * @returns {Promise<'ok'|'retry'|'paused'|'denied'|'dismissed'|'unsupported'|'failed'>}
 *   'retry' = on, but the server has not confirmed yet (it is tried again by itself)
 */
export async function enablePush() {
  let permission = Notification.permission;
  if (permission !== 'granted') permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed';
  return exclusive(async () => {
    if (!load().on) patch({ on: true, token: randomToken(), sent: '', seenDay: '', studiedDay: '' });
    await writeReminders();
    const result = await register();
    if (['paused', 'unsupported', 'failed'].includes(result)) await leaveNow();
    else scheduleRetry(result === 'retry');
    return result;
  });
}

/** Turn reminders off. @returns {Promise<boolean>} false = the server is told later */
export function disablePush() {
  return exclusive(async () => {
    const left = await leaveNow();
    scheduleRetry(!left);
    return left;
  });
}

/** Save the time; the server hears about it with the next syncPush(). @returns {string} the time in force */
export function setPushTime(time) {
  if (TIME_RE.test(time)) patch({ time });
  return getPushTime();
}

/**
 * Part of "reset data": also stops the reminders. The token stays until the server
 * has confirmed the deletion; it is the only thing that can ask for it.
 */
export async function resetPush() {
  if (localStorage.getItem(STORAGE_KEY) === null) return;
  patch({ time: '' });
  if (getFeedbackApiBaseUrl()) await disablePush();
  if (!load().leave.length) localStorage.removeItem(STORAGE_KEY);
}

/** The settings are opening: a remembered "not set up yet" is asked again now, not in an hour. */
export async function recheckPush() {
  if (!getFeedbackApiBaseUrl() || load().server?.key) return;
  await exclusive(() => serverKey({ fresh: true }));
}

/** Start-up: learn whether the backend is ready, then renew or clean up. */
export async function startPush() {
  if (!getFeedbackApiBaseUrl()) return;
  await exclusive(() => serverKey());
  const s = load();
  if (s.on || s.leave.length) await syncPush();
  // Site data was cleared but the browser kept the subscription: nobody could switch it off.
  else if (environment().permission === 'granted') await exclusive(() => (load().on ? null : dropBrowserSubscription()));
}

/** The page is being left: the exam a tapped notification opens, and the texts as of now. */
export function prepareReminder() {
  if (!load().on) return;
  writeStash({ exam: getLastExamId() });
  writeReminders();
}
