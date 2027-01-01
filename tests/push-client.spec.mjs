import { createECDH } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test, expect } from '@playwright/test';
import { createDailyState, toDayString } from '../js/dailyRitual.js';
import { REMINDER_DAYS, buildReminders, reminderFor } from '../js/pushMessage.js';
import { effectiveSendTime, isIosDevice, pickPushView } from '../js/push.js';
import { PAUSE_AFTER_DAYS } from '../infra/feedback/src/pushSender.mjs';
import { idForToken, toSendTime, validateSubscribe } from '../infra/feedback/src/push.mjs';
import { LOCALE_REGISTRY } from '../js/localeRegistry.js';
import { generateVapidKeys } from '../infra/feedback/src/webpush.mjs';

/**
 * Study-reminder push notifications, client side (issue #107): js/push.js,
 * js/pushUi.js and the push part of sw.js. Pure logic and the service worker run in
 * Node; the last part uses the page with a fake push service and a mocked backend.
 */

const readLocale = (code) => JSON.parse(readFileSync(new URL(`../js/locales/${code}.json`, import.meta.url), 'utf8'));

test.describe('which controls are shown', () => {
  const env = { available: true, on: false, supported: true, ios: false, standalone: false, permission: 'default' };
  const view = (over) => pickPushView({ ...env, ...over });

  test('nothing at all until the backend is ready', () => {
    for (const over of [{}, { ios: true }, { supported: false }, { permission: 'denied' }]) expect(view({ ...over, available: false })).toBe('hidden');
  });

  test('every state of a device', () => {
    expect(view({})).toBe('off');
    expect(view({ permission: 'granted' })).toBe('off');
    expect(view({ permission: 'denied' })).toBe('denied');
    expect(view({ supported: false })).toBe('unsupported');
    expect(view({ on: true, permission: 'granted' })).toBe('on');
    // Still on (and possible to switch off) while the server is not answering.
    expect(view({ on: true, permission: 'granted', available: false })).toBe('on');
    // The permission was taken back in the browser settings.
    expect(view({ on: true, permission: 'denied' })).toBe('denied');
    expect(view({ on: true, permission: 'default' })).toBe('off');
  });

  test('iPhone and iPad need the Home Screen app first', () => {
    expect(view({ ios: true, supported: false })).toBe('ios-install');
    expect(view({ ios: true, standalone: true })).toBe('off');
    expect(view({ ios: true, standalone: true, supported: false })).toBe('unsupported'); // before iOS 16.4
    expect(isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })).toBe(true);
    expect(isIosDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true); // iPadOS
    expect(isIosDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
    expect(isIosDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 16)', platform: 'Linux armv81', maxTouchPoints: 5 })).toBe(false);
  });

  test('the time shown is the time the server uses', () => {
    for (let m = 0; m < 1440; m += 1) {
      const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      expect(effectiveSendTime(time)).toBe(toSendTime(time));
    }
  });

  test('ja and en have the same texts', () => {
    const flat = ({ message, ...rest }) => ({ ...rest, ...Object.fromEntries(Object.entries(message).map(([k, v]) => [`message.${k}`, v])) });
    const [ja, en] = [flat(readLocale('ja').push), flat(readLocale('en').push)];
    expect(Object.keys(en)).toEqual(Object.keys(ja));
    for (const key of Object.keys(ja)) {
      expect(ja[key].trim() && en[key].trim(), key).toBeTruthy();
      expect(en[key].match(/\{\{\w+\}\}/g), key).toEqual(ja[key].match(/\{\{\w+\}\}/g));
    }
  });
});

test.describe('what the reminder says', () => {
  const t = (key, vars = {}) => `${key.split('.').pop()} ${JSON.stringify(vars)}`;
  const daily = (streak, stamp = {}) => ({ ...createDailyState(), streak: { ...createDailyState().streak, ...streak }, stamp: { lastDay: '', day: 0, total: 0, ...stamp } });
  const at = (over) => reminderFor({ daily: daily({}), activeDays: [], today: '2027-01-10', day: '2027-01-10', t, ...over });
  const bodies = (over) => ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'].map((day) => at({ today: day, day, ...over(day) }).body.split(' ')[0]);

  test('a streak: how long it becomes by studying today', () => {
    const over = { daily: daily({ count: 4, through: '2027-01-09', lastActive: '2027-01-09' }, { lastDay: '2027-01-09', day: 4 }) };
    expect(at(over).title).toBe('streakTitle {"days":5}');
    // 10 XP for a right answer, 15 for the fifth stamp.
    expect(at(over).body).toContain('"total":25');
    // Not studied on the 10th either: the streak is over the day after, and so is the stamp card.
    const next = at({ ...over, day: '2027-01-11' });
    expect(next.title).toBe('freshTitle {"xp":10}');
    expect(next.body).toContain('"total":15');
    // With a rest ticket it goes on.
    const kept = daily({ count: 4, through: '2027-01-09', lastActive: '2027-01-09', freezes: 1 });
    expect(at({ daily: kept, day: '2027-01-11' }).title).toBe('streakTitle {"days":5}');
    expect(at({ daily: kept, day: '2027-01-12' }).title).toBe('freshTitle {"xp":10}');
  });

  test('the day that earns a rest ticket says so', () => {
    const six = { count: 6, through: '2027-01-09', lastActive: '2027-01-09' };
    expect(at({ daily: daily(six) })).toEqual({ title: 'streakTitle {"days":7}', body: 'ticketToday {"total":15}' });
    expect(at({ daily: daily({ ...six, freezes: 2 }) }).body).not.toContain('ticket'); // cannot hold more
  });

  test('the reasons take turns, and only true ones are given', () => {
    const yesterday = { '2027-01-10': '2027-01-09', '2027-01-11': '2027-01-10', '2027-01-12': '2027-01-11', '2027-01-13': '2027-01-12' };
    const streak = (day) => ({ daily: daily({ count: 2, through: yesterday[day], lastActive: yesterday[day] }) });
    expect(new Set(bodies((day) => ({ ...streak(day), remainingXp: 40, nextTitle: 'X' })))).toEqual(new Set(['xp', 'memory', 'ticket', 'rank']));
    expect(new Set(bodies((day) => ({ ...streak(day), remainingXp: 4000, nextTitle: 'X' })))).toEqual(new Set(['xp', 'memory', 'ticket']));
    expect(new Set(bodies(() => ({})))).toEqual(new Set(['xp', 'memory']));
  });

  test('there is a text for every day the server may send one', () => {
    const texts = buildReminders({ daily: daily({}), activeDays: ['2027-01-10'], today: '2027-01-10', t });
    expect(REMINDER_DAYS).toBeGreaterThan(PAUSE_AFTER_DAYS);
    expect(Object.keys(texts)).toHaveLength(REMINDER_DAYS);
    expect(texts['2027-01-11'].title).toBe('streakTitle {"days":2}');
    expect(texts['2027-01-24'].title).toBe('freshTitle {"xp":10}');
  });

  test('every language names AWS in the title and fits a notification', () => {
    for (const { code } of LOCALE_REGISTRY) {
      const { message } = readLocale(code).push;
      for (const key of ['streakTitle', 'freshTitle']) {
        expect(message[key], `${code} ${key}`).toContain('AWS');
        expect(message[key].length, `${code} ${key}`).toBeLessThanOrEqual(80);
      }
      for (const [key, text] of Object.entries(message)) expect(text.length, `${code} ${key}`).toBeLessThanOrEqual(160);
    }
  });
});

test.describe('service worker', () => {
  const SCOPE = 'https://example.com/site/';

  function loadWorker({ windows = [], stash = null, images = true } = {}) {
    const handlers = {};
    const seen = { shown: [], opened: [], focused: [], posted: [], subscribed: [] };
    const self = {
      location: { origin: 'https://example.com' },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      registration: {
        scope: SCOPE,
        showNotification: async (title, options) => { seen.shown.push({ title, ...options }); },
        pushManager: {
          subscribe: async (options) => {
            seen.subscribed.push(options);
            return { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/new', keys: { p256dh: 'p', auth: 'a' } }) };
          },
        },
      },
      clients: {
        matchAll: async () => windows.map((w) => ({
          visibilityState: 'hidden', ...w,
          focus: async () => { if (w.stuck) throw new Error('no'); seen.focused.push(w.url); return w; },
        })),
        openWindow: async (url) => { seen.opened.push(url); },
      },
    };
    vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), {
      self, URL, Request, Response, console, Promise, btoa,
      caches: {
        open: async (name) => ({
          match: async (path) => {
            if (name === 'asn-push') return stash ? new Response(JSON.stringify(stash)) : undefined;
            return images ? new Response(readFileSync(new URL(`../${path}`, import.meta.url))) : undefined;
          },
        }),
      },
      fetch: async (url, init) => { seen.posted.push({ url, body: JSON.parse(init.body), type: init.headers['content-type'] }); return new Response('{}'); },
    });
    const fire = async (type, event) => {
      const waits = [];
      handlers[type]({ waitUntil: (p) => waits.push(p), ...event });
      await Promise.all(waits);
      return waits.length;
    };
    return { fire, seen };
  }
  const data = (value) => ({ json: () => JSON.parse(value) });

  const reminder = data(JSON.stringify({ v: 1, type: 'study-reminder', lang: 'ja', title: 'サーバーの題名', body: 'サーバーの本文' }));

  test('a push shows the text written on this device for today, and replaces an older one', async () => {
    const day = toDayString(new Date());
    const { fire, seen } = loadWorker({ stash: { lang: 'ko', messages: { [day]: { title: '5일 연속', body: '오늘' }, '2020-01-01': { title: 'old', body: '' } } } });
    await fire('push', { data: reminder });
    expect(seen.shown).toHaveLength(1);
    expect(seen.shown[0]).toMatchObject({ title: '5일 연속', body: '오늘', lang: 'ko', tag: 'asn-study-reminder' });
  });

  test('without one it still says what it is about', async () => {
    for (const stash of [null, { exam: 'saa-c03' }, { lang: 'ja', messages: { '2020-01-01': { title: 'old', body: '' } } }]) {
      const { fire, seen } = loadWorker({ stash });
      await fire('push', { data: reminder });
      expect(seen.shown[0].title).toContain('AWS認定');
      expect(seen.shown[0].lang).toBe('ja');
    }
  });

  test('the pictures need no network when the notification appears', async () => {
    const { fire, seen } = loadWorker();
    await fire('push', { data: reminder });
    for (const [option, file] of [['icon', 'notification-icon.png'], ['badge', 'notification-badge.png']]) {
      const bytes = readFileSync(new URL(`../assets/${file}`, import.meta.url));
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      expect(seen.shown[0][option]).toBe(`data:image/png;base64,${bytes.toString('base64')}`);
    }
    const uncached = loadWorker({ images: false });
    await uncached.fire('push', { data: reminder });
    expect(uncached.seen.shown[0]).toMatchObject({ icon: `${SCOPE}assets/notification-icon.png`, badge: `${SCOPE}assets/notification-badge.png` });
  });

  test('a push that cannot be read still shows a notification', async () => {
    for (const bad of [null, data('not json'), data('null'), data('"text"'), data('{"title":5,"body":{},"type":["x"]}')]) {
      const { fire, seen } = loadWorker();
      expect(await fire('push', { data: bad })).toBe(1);
      expect(seen.shown).toHaveLength(1);
      expect(seen.shown[0]).toMatchObject({ title: 'AWS Study Navigator', body: '', tag: 'asn-notice' });
    }
  });

  const click = async (options) => {
    const { fire, seen } = loadWorker(options);
    let closed = false;
    await fire('notificationclick', { notification: { close: () => { closed = true; }, data: { url: 'https://evil.example/' } } });
    expect(closed).toBe(true);
    return seen;
  };

  test('a tap goes back to an open app tab without changing its page', async () => {
    const seen = await click({
      windows: [
        { url: `${SCOPE}exams/saa-c03/` }, // a static page of the site, not the app
        { url: `${SCOPE}#clf` },
        { url: `${SCOPE}index.html#saa`, visibilityState: 'visible' },
      ],
    });
    expect(seen.focused).toEqual([`${SCOPE}index.html#saa`]);
    expect(seen.opened).toEqual([]);
  });

  test('otherwise it opens this site at the exam used last, never an address from the message', async () => {
    expect((await click({ stash: { exam: 'saa-c03' } })).opened).toEqual([`${SCOPE}?utm_medium=reminder#saa-c03`]);
    expect((await click({ windows: [{ url: `${SCOPE}#clf`, stuck: true }] })).opened).toEqual([SCOPE]);
    for (const exam of ['//evil.example', '__beginner__', undefined, 7]) expect((await click({ stash: { exam } })).opened).toEqual([SCOPE]);
  });

  test('a push address replaced by the browser is registered again', async () => {
    const body = { token: 'a'.repeat(32), time: '21:00', timeZone: 'Asia/Tokyo', lang: 'ja', key: 'KEY' };
    const { fire, seen } = loadWorker({ stash: { url: 'https://api.example.test/push/subscribe', body } });
    await fire('pushsubscriptionchange', {});
    expect(seen.subscribed).toEqual([{ userVisibleOnly: true, applicationServerKey: 'KEY' }]);
    expect(seen.posted).toEqual([{
      url: 'https://api.example.test/push/subscribe',
      type: 'text/plain;charset=UTF-8',
      body: { ...body, subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/new', keys: { p256dh: 'p', auth: 'a' } } },
    }]);
    // Reminders are off on this device: nothing to renew.
    const idle = loadWorker();
    await idle.fire('pushsubscriptionchange', {});
    expect(idle.seen.posted).toEqual([]);
  });
});

test.describe('in the page', () => {
  test.use({ serviceWorkers: 'block' });
  test.describe.configure({ timeout: 90000 });

  const API = 'https://push-api.example.test';
  const CORS = { 'access-control-allow-origin': '*' };
  const SLOW = { timeout: 15000 };
  const VAPID = generateVapidKeys();

  function deviceKeys() {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    return { p256dh: ecdh.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 3).toString('base64url') };
  }

  /** The backend: checks every registration with the validator the Lambda uses. */
  async function mockBackend(page, { enabled = true, publicKey = VAPID.publicKey } = {}) {
    const server = { enabled, publicKey, offline: false, status: 200, calls: [], subs: new Map() };
    await page.route(`${API}/**`, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (!path.startsWith('/push/')) return route.fulfill({ status: 404, headers: CORS, json: {} });
      if (server.offline) return route.abort();
      const body = request.postData() ? JSON.parse(request.postData()) : null;
      server.calls.push({ path, body });
      const reply = (status, json) => route.fulfill({ status, headers: CORS, json });
      if (path === '/push/key') {
        return server.status === 200 ? reply(200, server.enabled ? { ok: true, enabled: true, publicKey: server.publicKey } : { ok: true, enabled: false }) : reply(server.status, {});
      }
      if (path === '/push/subscribe') {
        const sub = validateSubscribe(body, Date.now());
        if (body.key !== server.publicKey) return reply(409, { ok: false, error: 'key_changed' });
        const created = !server.subs.has(sub.id);
        server.subs.set(sub.id, body);
        return reply(200, { ok: true, created, sendTime: sub.sendTime });
      }
      const known = server.subs.has(idForToken(body.token));
      if (path === '/push/studied') return known ? reply(200, { ok: true }) : reply(404, { ok: false, error: 'not_subscribed' });
      server.subs.delete(idForToken(body.token));
      return reply(200, { ok: true, removed: known });
    });
    server.count = (path) => server.calls.filter((c) => c.path === path).length;
    server.last = (path) => server.calls.filter((c) => c.path === path).at(-1)?.body;
    return server;
  }

  async function boot(page, { api = API, answer = 'granted', permission = 'default', storage = {}, locale = 'ja' } = {}) {
    await page.addInitScript((seed) => {
      if (!sessionStorage.getItem('push_seeded')) {
        sessionStorage.setItem('push_seeded', '1');
        sessionStorage.setItem('fake_permission', seed.permission);
        localStorage.setItem('asn_locale', seed.locale);
        for (const [key, value] of Object.entries(seed.storage)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
      window.__ASN_FEEDBACK_API_URL__ = seed.api;
      // A browser push service that lives in sessionStorage, so it survives a reload.
      const read = () => JSON.parse(sessionStorage.getItem('fake_push') || 'null');
      const count = (name) => sessionStorage.setItem(name, String(Number(sessionStorage.getItem(name) || 0) + 1));
      const wrap = (s) => s && {
        options: { applicationServerKey: Uint8Array.from(s.key).buffer },
        toJSON: () => ({ endpoint: s.endpoint, keys: seed.keys }),
        unsubscribe: async () => { sessionStorage.removeItem('fake_push'); count('fake_unsubscribed'); return true; },
      };
      const pushManager = {
        getSubscription: async () => wrap(read()),
        subscribe: async ({ userVisibleOnly, applicationServerKey }) => {
          if (!userVisibleOnly || window.Notification.permission !== 'granted') throw new DOMException('no', 'NotAllowedError');
          count('fake_subscribed');
          sessionStorage.setItem('fake_push', JSON.stringify({
            endpoint: `https://fcm.googleapis.com/fcm/send/${sessionStorage.getItem('fake_subscribed')}`, key: [...applicationServerKey],
          }));
          return wrap(read());
        },
      };
      Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', { get: () => Promise.resolve({ pushManager }) });
      window.__shown = [];
      window.Notification = class {
        constructor(title) { window.__shown.push(title); }
        static get permission() { return sessionStorage.getItem('fake_permission'); }
        static async requestPermission() { count('fake_asked'); sessionStorage.setItem('fake_permission', seed.answer); return seed.answer; }
      };
    }, { api, answer, permission, storage, locale, keys: deviceKeys() });
    await page.goto('/#saa');
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
  }

  const pushState = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('asn_push_v1') || 'null'));
  const session = (page, key) => page.evaluate((k) => sessionStorage.getItem(k), key);
  const reload = async (page) => {
    await page.reload();
    await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
  };
  const settings = (page) => page.locator('[data-push-slot="settings"]');
  async function openSettings(page) {
    await page.locator('#settingsBtn').click();
    await expect(page.locator('#settingsModal')).toBeVisible();
    return settings(page);
  }
  const study = (page) => page.evaluate(async () => { (await import('/js/storage.js')).addXp({ amount: 10, reason: 'quiz' }); });
  async function turnOn(page) {
    const box = await openSettings(page);
    const toggle = box.getByRole('switch');
    await expect(toggle).toBeVisible(SLOW);
    await toggle.click();
    await expect(box.locator('.push-status')).toContainText('オンです', SLOW);
    return box;
  }

  test('without a backend, or before it is set up, the site shows no trace of it', async ({ page }) => {
    const server = await mockBackend(page, { enabled: false });
    await boot(page);
    await expect.poll(() => server.count('/push/key'), SLOW).toBe(1);
    await openSettings(page);
    await expect(page.locator('[data-push-slot]')).toHaveCount(2);
    for (const slot of await page.locator('[data-push-slot]').all()) await expect(slot).toBeHidden();
    await expect(page.locator('#studyReminderToggle')).toBeVisible();
    // Opening the settings asks again. Otherwise the answer is remembered for a while.
    await expect.poll(() => server.count('/push/key'), SLOW).toBe(2);
    await reload(page);
    await page.waitForTimeout(2500);
    expect(server.calls.map((c) => c.path)).toEqual(['/push/key', '/push/key']);
    expect(await session(page, 'fake_asked')).toBeNull();
  });

  test('set up a moment ago: opening the settings shows the switch without waiting', async ({ page }) => {
    const server = await mockBackend(page, { enabled: false });
    await boot(page);
    await expect.poll(async () => (await pushState(page))?.server?.key, SLOW).toBe('');
    server.enabled = true;
    const box = await openSettings(page);
    await expect(box.getByRole('switch')).toBeVisible(SLOW);
    await expect(page.locator('[data-push-slot="hub"]')).not.toHaveAttribute('hidden');
    // The older reminder, which needs the page to be open, steps aside.
    await expect(page.locator('#studyReminderToggle')).toBeHidden();
  });

  test('a backend deployed before this feature answers 404: hidden as well', async ({ page }) => {
    const server = await mockBackend(page);
    server.status = 404;
    await boot(page);
    await expect.poll(async () => (await pushState(page))?.server?.key, SLOW).toBe('');
    await openSettings(page);
    await expect(settings(page)).toBeHidden();
  });

  test('the texts of the next reminders stay on the device, in the display language', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    await turnOn(page);
    const today = () => page.evaluate(async () => {
      const { toDayString } = await import('/js/dailyRitual.js');
      const stash = await (await (await caches.open('asn-push')).match('./push-registration.json'))?.json();
      return { lang: stash?.lang, count: Object.keys(stash?.messages || {}).length, title: stash?.messages?.[toDayString(new Date())]?.title };
    });
    await expect.poll(today, SLOW).toEqual({ lang: 'ja', count: REMINDER_DAYS, title: 'AWS認定：今日の1問に正解で+10 XP' });
    await page.evaluate(async () => { await (await import('/js/i18n.js')).setLocale('en'); });
    await expect.poll(async () => (await today()).title, SLOW).toBe("AWS certification: +10 XP for today's question");
    // The subscription's keys are random base64url, so they can hold "XP" by chance: leave them out.
    const sent = JSON.stringify(server.calls, (name, value) => (name === 'keys' ? undefined : value));
    expect(sent).toContain('/push/subscribe');
    expect(sent).not.toContain('XP');
  });

  test('on, new time, a study day, off: the server hears each once', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    const box = await openSettings(page);
    const toggle = box.getByRole('switch');
    await expect(toggle).toBeVisible(SLOW);
    await expect(toggle).not.toBeChecked();
    // Permission is asked for by the tap, not by opening the page.
    expect(await session(page, 'fake_asked')).toBeNull();
    await box.locator('input[type="time"]').fill('20:10');
    expect(server.count('/push/subscribe')).toBe(0);

    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(box.locator('.push-status')).toContainText('毎日 20:15 ごろ', SLOW);
    expect(await session(page, 'fake_asked')).toBe('1');
    const first = server.last('/push/subscribe');
    expect(first).toMatchObject({ time: '20:10', lang: 'ja', key: VAPID.publicKey });
    expect(Object.keys(first).sort()).toEqual(['key', 'lang', 'subscription', 'time', 'timeZone', 'token']);

    await box.locator('input[type="time"]').fill('07:30');
    await expect.poll(() => server.last('/push/subscribe').time, SLOW).toBe('07:30');
    await expect(box.locator('.push-status')).toContainText('07:30');
    expect(server.count('/push/subscribe')).toBe(2);
    expect(server.subs.size).toBe(1);

    // The same day again: nothing to say. Then the first study of the day, and more of it.
    await reload(page);
    await page.waitForTimeout(2500);
    expect(server.count('/push/subscribe')).toBe(2);
    await study(page);
    await expect.poll(() => server.count('/push/studied'), SLOW).toBe(1);
    expect(server.last('/push/studied').token).toBe(first.token);
    await study(page);
    await page.waitForTimeout(2500);
    expect(server.count('/push/studied')).toBe(1);

    const again = await openSettings(page);
    await expect(again.getByRole('switch')).toBeChecked();
    await again.getByRole('switch').click();
    await expect(again.locator('.push-status')).toContainText('オフです', SLOW);
    expect(server.last('/push/unsubscribe')).toEqual({ token: first.token });
    expect(server.subs.size).toBe(0);
    expect(await session(page, 'fake_push')).toBeNull();
    expect(await pushState(page)).toMatchObject({ on: false, token: '', leave: [], time: '07:30' });
  });

  test('refusing the permission leaves it off and says how to allow it', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page, { answer: 'denied' });
    const box = await openSettings(page);
    await expect(box.getByRole('switch')).toBeVisible(SLOW);
    await box.getByRole('switch').click();
    await expect(box.locator('.push-status')).toContainText('ブロックされています');
    await expect(box.getByRole('switch')).toBeHidden();
    expect(server.count('/push/subscribe')).toBe(0);
    expect((await pushState(page)).on).toBe(false);
  });

  test('offline: turning on is finished later, turning off is told later', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    const box = await openSettings(page);
    await expect(box.getByRole('switch')).toBeVisible(SLOW);
    server.offline = true;
    await box.getByRole('switch').click();
    await expect(box.locator('.push-status')).toContainText('まだサーバーに登録できていません', SLOW);
    server.offline = false;
    await box.locator('.push-retry').click();
    await expect(box.locator('.push-status')).toContainText('オンです', SLOW);
    await expect(box.locator('.push-retry')).toBeHidden();
    await expect(box.getByRole('switch')).toBeFocused();
    const { token } = await pushState(page);

    server.offline = true;
    await box.getByRole('switch').click();
    await expect(box.locator('.push-status')).toContainText('次にオンラインになったとき', SLOW);
    expect(await pushState(page)).toMatchObject({ on: false, token: '', leave: [token] });
    expect(await session(page, 'fake_push')).toBeNull();

    server.offline = false;
    await reload(page);
    await expect.poll(() => server.count('/push/unsubscribe'), SLOW).toBe(1);
    await expect.poll(async () => (await pushState(page)).leave).toEqual([]);
    expect(server.subs.size).toBe(0);
  });

  test('"reset data" also stops the reminders on the server', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    await turnOn(page);
    page.on('dialog', (d) => d.accept());
    await Promise.all([page.waitForEvent('load'), page.locator('#resetLocalBtn').click()]);
    await expect.poll(() => server.subs.size, SLOW).toBe(0);
    await expect.poll(async () => (await pushState(page))?.token || '', SLOW).toBe('');
    expect(await session(page, 'fake_push')).toBeNull();
  });

  test('a replaced server key and an expired push address are renewed on the next day', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    await turnOn(page);
    const yesterday = () => page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('asn_push_v1'));
      localStorage.setItem('asn_push_v1', JSON.stringify({ ...s, seenDay: '2020-01-01' }));
    });

    server.publicKey = generateVapidKeys().publicKey;
    await yesterday();
    await reload(page);
    await expect.poll(() => server.last('/push/subscribe').key, SLOW).toBe(server.publicKey);
    expect(await session(page, 'fake_subscribed')).toBe('2');

    // The server had to delete the address (410): keeping it would never work again.
    server.subs.clear();
    await yesterday();
    await reload(page);
    await expect.poll(() => server.last('/push/subscribe').subscription.endpoint, SLOW).toMatch(/\/3$/);
    expect(server.subs.size).toBe(1);
  });

  test('the permission taken back in the browser: the server is told, and nothing asks again', async ({ page }) => {
    const server = await mockBackend(page);
    await boot(page);
    await turnOn(page);
    await page.evaluate(() => sessionStorage.setItem('fake_permission', 'denied'));
    await reload(page);
    await expect.poll(() => server.count('/push/unsubscribe'), SLOW).toBe(1);
    expect(await session(page, 'fake_asked')).toBe('1');
    await expect(await openSettings(page)).toContainText('ブロックされています');
    await expect(page.locator('[data-push-slot="hub"]')).toBeHidden();
  });

  test('the reminder inside the page stays quiet while push is on', async ({ page }) => {
    await mockBackend(page);
    const day = (offset) => { const d = new Date(Date.now() - offset * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    await boot(page, {
      storage: {
        asn_study_reminder: 'on',
        asn_study_state_v1: {
          schemaVersion: 2, profile: { name: 'testuser' }, quizHistory: [],
          xp: { total: 90, week: { baseDay: day(1), baseIndex: 0, buckets: [30, 30, 30, 0, 0, 0, 0] } },
        },
      },
    });
    await expect(page.locator('#streakNudge')).not.toHaveClass(/hidden/);
    await turnOn(page);
    await reload(page);
    await expect(page.locator('#streakNudge')).toHaveClass(/hidden/);
    expect(await page.evaluate(() => window.__shown)).toEqual([]);
  });

  test('the daily hub has the same switch; a phone screen does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await mockBackend(page);
    await boot(page, { locale: 'en' });
    const hub = page.locator('[data-push-slot="hub"]');
    await expect(hub.getByRole('switch')).toBeVisible(SLOW);
    await expect(hub.locator('input[type="time"]')).toBeHidden();
    await hub.getByRole('switch').focus();
    await page.keyboard.press('Space');
    await expect(hub.locator('.push-status')).toContainText('every day around', SLOW);
    await expect(hub.locator('input[type="time"]')).toBeVisible();
    for (const target of ['.push-switch', 'input[type="time"]']) {
      expect((await hub.locator(target).boundingBox()).height, target).toBeGreaterThanOrEqual(44);
    }
    const box = await hub.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, right: el.getBoundingClientRect().right }));
    expect(box.scroll).toBeLessThanOrEqual(box.client);
    expect(box.right).toBeLessThanOrEqual(320);
    // Both places show the same state.
    await expect((await openSettings(page)).getByRole('switch')).toBeChecked();
  });

  test.describe('on an iPhone, in the browser', () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });

    test('the three steps to the Home Screen are shown instead of a switch', async ({ page }) => {
      await mockBackend(page);
      await boot(page);
      const box = await openSettings(page);
      await expect(box.locator('summary')).toBeVisible(SLOW);
      await expect(box.getByRole('switch')).toBeHidden();
      await box.locator('summary').click();
      await expect(box.locator('li')).toHaveCount(3);
      await expect(box.locator('li').nth(1)).toContainText('ホーム画面に追加');
      await expect(box).toContainText('16.4');
    });
  });
});
