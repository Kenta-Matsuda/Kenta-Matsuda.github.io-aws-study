/**
 * Controls for the study-reminder push notifications (js/push.js, issue #107).
 *
 * The same small control is drawn into every `[data-push-slot]`: "settings" (settings
 * dialog) and "hub" (daily hub). A slot is empty and
 * hidden while the backend is not ready, so nothing looks broken before the owner has
 * set it up. The DOM is built once per language and then only updated, so focus and
 * the live region survive a change.
 */

import { getFeedbackApiBaseUrl } from './feedbackApi.js';
import { getLocale, onLocaleChange, t } from './i18n.js';
import {
  disablePush, effectiveSendTime, enablePush, getPushStatus, onPushChange, rememberExamForPush, setPushTime, startPush, syncPush,
} from './push.js';
import { getStudyReminderEnabled, onXpAwarded } from './storage.js';
import { escapeHtml } from './utils.js';

const START_DELAY_MS = 1500; // after the first paint; nothing here is urgent
const TIME_SETTLE_MS = 800; // iOS fires "change" for every turn of the time wheel
const STUDY_SETTLE_MS = 1500;

let busy = false;
let wanted = false; // where the switch is heading while busy
let notice = ''; // key of a message about the last action, '' = the normal status

const slots = () => [...document.querySelectorAll('[data-push-slot]')];

function isPhone() {
  try { return matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

function build(slot) {
  const name = slot.getAttribute('data-push-slot');
  const id = `push-${name}`;
  const steps = ['push.iosStep1', 'push.iosStep2', 'push.iosStep3'];
  const privacy = getLocale() === 'ja' ? './privacy/#push' : './en/privacy/#push';
  slot.className = 'push-box';
  slot.innerHTML = `
    <label class="push-switch" data-push-part="switch">
      <span>${escapeHtml(isPhone() ? t('push.label') : t('push.labelDesktop'))}</span>
      <input type="checkbox" role="switch" id="${id}-switch" aria-describedby="${id}-status">
    </label>
    <div class="push-time" data-push-part="time">
      <label for="${id}-time">${escapeHtml(t('push.timeLabel'))}</label>
      <input type="time" id="${id}-time" step="900" required>
    </div>
    <details class="push-ios" data-push-part="ios">
      <summary>${escapeHtml(t('push.iosTitle'))}</summary>
      <ol>${steps.map((key) => `<li>${escapeHtml(t(key))}</li>`).join('')}</ol>
      <p>${escapeHtml(t('push.iosNote'))}</p>
    </details>
    <p class="push-status" id="${id}-status" role="status"></p>
    <button type="button" class="push-retry" data-push-part="retry">${escapeHtml(t('push.retry'))}</button>
    <p class="push-note" data-push-part="note">${escapeHtml(t('push.note'))} <a href="${privacy}">${escapeHtml(t('push.privacyLink'))}</a></p>`;
  slot.querySelector('[role="switch"]').addEventListener('change', onToggle);
  slot.querySelector('input[type="time"]').addEventListener('change', onTimeChange);
  slot.querySelector('.push-retry').addEventListener('click', onRetry);
}

function statusText({ view, ios, time, registered, paused }) {
  if (busy) return t('push.statusBusy');
  if (view === 'denied') return ios ? t('push.deniedIos') : t('push.denied');
  if (view === 'unsupported') return t('push.unsupported');
  if (view === 'on') {
    if (paused) return t('push.statusPaused');
    return registered ? t('push.statusOn', { time: effectiveSendTime(time) }) : t('push.statusPending');
  }
  if (notice === 'failed') return t('push.failed');
  if (notice === 'dismissed') return t('push.dismissed');
  if (notice === 'unsupported') return t('push.unsupported');
  if (notice === 'off-later') return t('push.statusOffLater');
  return view === 'off' ? t('push.statusOff') : '';
}

function render() {
  const status = getPushStatus();
  const { view, time } = status;
  const text = statusText(status);
  // One reminder is enough: the one that needs the page to be open only stays for people
  // who cannot use push, or who still have it on (so that they can turn it off).
  const local = document.getElementById('studyReminderLocal');
  if (local) local.hidden = (view === 'on' || view === 'off') && !getStudyReminderEnabled();
  for (const slot of slots()) {
    const compact = slot.getAttribute('data-push-slot') === 'hub';
    // The hub does not keep telling people what their browser cannot do, or that they
    // blocked notifications (unless just now).
    const quiet = view === 'unsupported' || (view === 'denied' && notice !== 'denied');
    const show = view !== 'hidden' && !(compact && quiet);
    slot.hidden = !show;
    if (!show) continue;
    if (!slot.firstElementChild) build(slot);
    slot.dataset.pushView = view;
    const part = (name, visible) => { slot.querySelector(`[data-push-part="${name}"]`).hidden = !visible; };
    const switchable = view === 'on' || view === 'off';
    part('switch', switchable);
    part('time', view === 'on' || (view === 'off' && !compact));
    part('ios', view === 'ios-install');
    part('retry', !busy && ((view === 'on' && !status.registered && !status.paused) || (view === 'off' && notice === 'failed')));
    part('note', !compact && (switchable || view === 'ios-install'));
    const toggle = slot.querySelector('[role="switch"]');
    toggle.checked = busy ? wanted : view === 'on';
    toggle.setAttribute('aria-disabled', busy ? 'true' : 'false');
    const input = slot.querySelector('input[type="time"]');
    if (document.activeElement !== input) input.value = time;
    const line = slot.querySelector('.push-status');
    if (line.textContent !== text) line.textContent = text;
    line.hidden = !text;
  }
}

/** Run one action; a second tap while it runs is ignored (the switch keeps its focus). */
async function act(on, fn) {
  busy = true;
  wanted = on;
  notice = '';
  // Inside the tap, before any await: the browser ties the permission prompt to it.
  const running = fn();
  render();
  try {
    notice = await running;
  } catch (err) {
    console.warn('[push] action failed:', err);
    notice = 'failed';
  } finally {
    busy = false;
    render();
  }
}

function onToggle(event) {
  const wantOn = event.target.checked;
  if (busy) {
    event.target.checked = !wantOn;
    return;
  }
  if (wantOn) act(true, enablePush);
  else act(false, async () => (await disablePush() ? '' : 'off-later'));
}

function onRetry(event) {
  if (busy) return;
  // The button disappears while it works; keep the keyboard position in this control.
  event.currentTarget.closest('[data-push-slot]').querySelector('[role="switch"]').focus();
  const wasOn = getPushStatus().view === 'on';
  act(true, wasOn ? async () => { await syncPush(); return ''; } : enablePush);
}

let timeTimer = null;
function onTimeChange(event) {
  const input = event.target;
  const time = setPushTime(input.value);
  if (!input.value) input.value = time; // cleared: back to the time in force
  render();
  clearTimeout(timeTimer);
  timeTimer = setTimeout(() => { if (getPushStatus().view === 'on') syncPush(); }, TIME_SETTLE_MS);
}

let initialized = false;

/** Wire the controls. Call it after the daily hub has drawn its slot. */
export function initPushUi() {
  if (initialized) return;
  initialized = true;
  render();
  if (!getFeedbackApiBaseUrl()) return;

  onPushChange(render);
  onLocaleChange(() => {
    for (const slot of slots()) slot.replaceChildren();
    render();
    syncPush(); // the reminder is written in the display language
  });

  let studyTimer = null;
  onXpAwarded(() => {
    clearTimeout(studyTimer);
    studyTimer = setTimeout(() => syncPush(), STUDY_SETTLE_MS);
  });
  window.addEventListener('online', () => syncPush());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      rememberExamForPush();
      return;
    }
    render(); // the permission may have been changed in the settings meanwhile
    startPush();
  });
  setTimeout(() => startPush(), START_DELAY_MS);
}
