import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createHandler } from '../infra/feedback/src/index.mjs';
import { idForToken, isTimeZone, nextOccurrence, slotOf, toSendTime, zonedTimeToMs } from '../infra/feedback/src/push.mjs';
import { createSender, MESSAGES, PAUSE_AFTER_DAYS } from '../infra/feedback/src/pushSender.mjs';
import {
  b64url, encryptPayload, generateVapidKeys, normalizePushEndpoint, vapidAuthorization, vapidExpiry, vapidFromPrivateKey,
} from '../infra/feedback/src/webpush.mjs';
import { createStorableKeys } from '../scripts/generate-vapid-keys.mjs';

/**
 * Study-reminder push notifications, server side (issue #107): the routes on the
 * feedback Lambda and the scheduled sender. No browser, no network. DynamoDB is an
 * in-memory fake that evaluates the condition and update expressions it is given.
 */

const ORIGIN = 'https://kenta-matsuda.github.io';
const TOKEN = 'a'.repeat(32);
const TOKEN_B = 'b'.repeat(32);
const VAPID = generateVapidKeys();
const FCM = 'https://fcm.googleapis.com/fcm/send/device-a';

/** What a browser keeps for a subscription. */
function makeDevice() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = Buffer.alloc(16, 7);
  return { ecdh, auth, keys: { p256dh: b64url(ecdh.getPublicKey()), auth: b64url(auth) } };
}

/** RFC 8291 seen from the browser: written independently of the encryption code. */
function decrypt(body, device) {
  const salt = body.subarray(0, 16);
  expect(body.readUInt32BE(16)).toBe(4096);
  const asPublic = body.subarray(21, 21 + body[20]);
  const sealed = body.subarray(21 + body[20]);
  const hkdf = (ikm, s, info, n) => Buffer.from(hkdfSync('sha256', ikm, s, info, n));
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), device.ecdh.getPublicKey(), asPublic]);
  const ikm = hkdf(device.ecdh.computeSecret(asPublic), device.auth, info, 32);
  const d = createDecipheriv(
    'aes-128-gcm',
    hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
    hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );
  d.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
  expect(plain.at(-1)).toBe(2);
  return plain.subarray(0, -1).toString('utf8');
}

function makeDdb({ pageSize = 1000 } = {}) {
  const items = new Map();
  const calls = { query: 0, write: 0 };
  const keyOf = (k) => `${k.pk.S}|${k.sk.S}`;
  const scalar = (v) => (v === undefined ? undefined : ('N' in v ? Number(v.N) : (v.S ?? v.BOOL)));

  function holds(item, p) {
    if (!p.ConditionExpression) return true;
    const names = p.ExpressionAttributeNames || {};
    const js = p.ConditionExpression
      .replace(/attribute_not_exists\((\S+?)\)/g, (_, a) => `(get(${JSON.stringify(names[a] || a)}) === undefined)`)
      .replace(/attribute_exists\((\S+?)\)/g, (_, a) => `(get(${JSON.stringify(names[a] || a)}) !== undefined)`)
      .replace(/([\w#]+) (=|<) (:\w+)/g, (_, a, op, v) => `cmp(${JSON.stringify(names[a] || a)}, '${op}', '${v}')`)
      .replace(/\bAND\b/g, '&&').replace(/\bOR\b/g, '||');
    const get = (a) => item?.[a];
    const cmp = (a, op, v) => {
      const left = scalar(item?.[a]);
      const right = scalar(p.ExpressionAttributeValues[v]);
      return left !== undefined && (op === '=' ? left === right : left < right);
    };
    return new Function('get', 'cmp', `return ${js};`)(get, cmp);
  }
  function check(item, p) {
    if (holds(item, p)) return;
    const err = new Error('cond');
    err.name = 'ConditionalCheckFailedException';
    throw err;
  }

  return {
    items,
    calls,
    async getItem(p) { return { Item: structuredClone(items.get(keyOf(p.Key))) }; },
    async putItem(p) { calls.write += 1; items.set(keyOf(p.Item), structuredClone(p.Item)); },
    async deleteItem(p) { check(items.get(keyOf(p.Key)), p); calls.write += 1; items.delete(keyOf(p.Key)); },
    async batchDelete(_t, keys) { for (const k of keys) items.delete(keyOf(k)); },
    async updateItem(p) {
      const old = items.get(keyOf(p.Key));
      check(old, p);
      calls.write += 1;
      const item = structuredClone(old) || { ...p.Key };
      const names = p.ExpressionAttributeNames || {};
      const attr = (a) => names[a] || a;
      const [, add, set, remove] = p.UpdateExpression.match(/^(?:ADD (.+?) ?)?(?:SET (.+?) ?)?(?:REMOVE (.+))?$/);
      if (add) { const [a, v] = add.split(' '); item[attr(a)] = { N: String(Number(item[attr(a)]?.N || 0) + Number(p.ExpressionAttributeValues[v].N)) }; }
      if (set) for (const pair of set.split(',')) { const [a, v] = pair.split('=').map((s) => s.trim()); item[attr(a)] = p.ExpressionAttributeValues[v]; }
      if (remove) for (const a of remove.split(',')) delete item[attr(a.trim())];
      items.set(keyOf(p.Key), item);
      return { Attributes: structuredClone(p.ReturnValues === 'ALL_OLD' ? old : item) };
    },
    async query(p) {
      calls.query += 1;
      const v = p.ExpressionAttributeValues;
      const all = [...items.values()].filter((it) => it.pk.S === v[':pk'].S
        && (!v[':from'] || (it.sk.S >= v[':from'].S && it.sk.S <= v[':to'].S))).sort((a, b) => (a.sk.S < b.sk.S ? -1 : 1));
      const from = p.ExclusiveStartKey ? all.findIndex((it) => it.sk.S > p.ExclusiveStartKey.sk.S) : 0;
      const page = from < 0 ? [] : all.slice(from, from + pageSize);
      const more = from >= 0 && from + pageSize < all.length;
      return { Items: structuredClone(page), LastEvaluatedKey: more ? { pk: page.at(-1).pk, sk: page.at(-1).sk } : undefined };
    },
  };
}

function setup({ start = '2026-12-29T03:00:00Z', env = {}, privateKey = VAPID.privateKey, pageSize } = {}) {
  const ddb = makeDdb({ pageSize });
  const clock = { t: new Date(start) };
  const fullEnv = {
    TABLE_NAME: 'tbl', ALLOWED_ORIGINS: ORIGIN, ACCEPT_SUBMISSIONS: 'true', PUSH_ENABLED: 'true', HASH_SALT: 'salt',
    VAPID_SUBJECT: `${ORIGIN}/`, ...env,
  };
  const state = { privateKey, statuses: [], sent: [], remaining: 100000 };
  const device = makeDevice();
  const handler = createHandler({ ddb, getGithubToken: async () => null, env: fullEnv, now: () => clock.t });
  const run = createSender({
    ddb,
    env: fullEnv,
    now: () => clock.t,
    sleep: async () => {},
    getPrivateKey: async () => state.privateKey,
    fetchImpl: async (url, init) => {
      state.sent.push({ url, init, at: clock.t.toISOString() });
      const status = state.statuses.length ? state.statuses.shift() : 201;
      if (status === 0) throw new Error('timeout');
      return { status, headers: new Headers() };
    },
  });
  const request = (method, path, body, { origin = ORIGIN, ip = '203.0.113.5' } = {}) => handler({
    rawPath: path, headers: { origin }, requestContext: { http: { method, sourceIp: ip } },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }).then((res) => ({ status: res.statusCode, ...JSON.parse(res.body) }));
  const post = (path, body, opts) => request('POST', path, body, opts);
  const tick = (iso) => { if (iso) clock.t = new Date(iso); return run({}, { getRemainingTimeInMillis: () => state.remaining }); };
  const subscribe = (over = {}, opts) => post('/push/subscribe', {
    token: TOKEN, subscription: { endpoint: FCM, keys: device.keys }, time: '21:00', timeZone: 'Asia/Tokyo', lang: 'ja', key: VAPID.publicKey, ...over,
  }, opts);
  const sub = (token = TOKEN) => ddb.items.get(`push#sub#${idForToken(token)}|sub`);
  const rows = () => [...ddb.items.keys()].filter((k) => k.startsWith('push#slot#')).map((k) => k.slice(10, 15));
  return { ddb, clock, state, device, handler, request, post, tick, subscribe, sub, rows, env: fullEnv };
}

/** A setup in which the sender has already published the public key. */
async function ready(options) {
  const s = setup(options);
  await s.tick();
  return s;
}

test.describe('Web Push cryptography', () => {
  test('payload encryption reproduces the RFC 8291 Appendix A example', () => {
    const body = encryptPayload('When I grow up, I want to be a watermelon', {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    }, {
      salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'),
      serverPrivateKey: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'),
    });
    expect(b64url(body)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml'
      + 'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT'
      + 'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  test('a browser can decrypt it, and every message differs', () => {
    const device = makeDevice();
    const text = JSON.stringify({ title: 'AWS学習の時間です' });
    const a = encryptPayload(text, device.keys);
    const b = encryptPayload(text, device.keys);
    expect(decrypt(a, device)).toBe(text);
    expect(decrypt(b, device)).toBe(text);
    expect(a.equals(b)).toBe(false);
    expect(() => encryptPayload(text, { p256dh: 'AAAA', auth: device.keys.auth })).toThrow('invalid_subscription_keys');
    expect(() => encryptPayload(Buffer.alloc(4000), device.keys)).toThrow('payload_too_large');
  });

  test('the VAPID token is a valid ES256 JWT for one push service', () => {
    const vapid = vapidFromPrivateKey(VAPID.privateKey);
    expect(vapid.publicKey).toBe(VAPID.publicKey);
    const nowSec = 1798500000;
    const exp = vapidExpiry(nowSec);
    expect(exp - nowSec).toBeGreaterThan(6 * 3600 - 1);
    expect(exp - nowSec).toBeLessThanOrEqual(12 * 3600); // RFC 8292: 24 h at most
    expect(vapidExpiry(nowSec + 900)).toBe(exp); // stable between runs

    const header = vapidAuthorization({ audience: 'https://web.push.apple.com', subject: `${ORIGIN}/`, vapid, exp });
    const [, jwt, k] = header.match(/^vapid t=([\w.-]+), k=([\w-]+)$/);
    expect(k).toBe(VAPID.publicKey);
    const [h, p, sig] = jwt.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(Buffer.from(p, 'base64url'))).toEqual({ aud: 'https://web.push.apple.com', exp, sub: `${ORIGIN}/` });
    const pub = Buffer.from(k, 'base64url');
    const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33)) } });
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))).toBe(true);
  });

  test('a private key that is not one is refused, and generated keys can be passed to the AWS CLI', () => {
    for (const bad of ['', 'abc', VAPID.publicKey, 'A'.repeat(43)]) expect(() => vapidFromPrivateKey(bad), bad).toThrow();
    expect(vapidFromPrivateKey(`${VAPID.privateKey}\r\n`).publicKey).toBe(VAPID.publicKey); // pasted with a line end
    const made = ['-bad', '-worse', 'good'].map((privateKey) => ({ privateKey }));
    expect(createStorableKeys(() => made.shift()).privateKey).toBe('good');
  });
});

test.describe('push services a message may be sent to (SSRF)', () => {
  test('the services of the major browsers are accepted', () => {
    for (const url of [
      FCM,
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://eu.updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QABC',
      'https://wns2-par02p.notify.windows.com/w/?token=abc%2f',
      'https://fcm.googleapis.com:443/fcm/send/x',
    ]) expect(normalizePushEndpoint(url), url).toBeTruthy();
  });

  test('anything else is refused', () => {
    for (const url of [
      '', 'x', null, 'http://fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com:8443/x', 'https://user:pw@fcm.googleapis.com/x',
      'https://fcm.googleapis.com@evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evilfcm.googleapis.com/x',
      'https://evilpush.apple.com/x', 'https://push.apple.com.evil.example/', 'https://notify.windows.com.evil.example/',
      'https://169.254.169.254/latest/meta-data/', 'https://localhost/x', 'https://[::1]/x', 'https://storage.googleapis.com/x',
      'https://fcm.googleapis.com./x', 'https://fcm.googleapis.com/x#frag', 'ftp://web.push.apple.com/x', `https://web.push.apple.com/${'x'.repeat(1100)}`,
    ]) expect(normalizePushEndpoint(url), String(url)).toBeNull();
  });
});

test.describe('local time', () => {
  const iso = (ms) => new Date(ms).toISOString();

  test('a chosen time is rounded up to a quarter hour, but stays on the same day', () => {
    expect(['21:00', '21:01', '21:15', '00:00', '23:44', '23:46', '23:59'].map(toSendTime))
      .toEqual(['21:00', '21:15', '21:15', '00:00', '23:45', '23:45', '23:45']);
  });

  test('next occurrence: tomorrow when today has passed, any zone offset', () => {
    const at = Date.parse('2026-12-29T12:00:00Z'); // 21:00 in Tokyo
    expect(iso(nextOccurrence(at - 1, '21:00', 'Asia/Tokyo'))).toBe('2026-12-29T12:00:00.000Z');
    expect(iso(nextOccurrence(at, '21:00', 'Asia/Tokyo'))).toBe('2026-12-30T12:00:00.000Z');
    expect(slotOf(nextOccurrence(at, '07:30', 'Asia/Kathmandu'))).toBe('01:45'); // +05:45
    expect(slotOf(nextOccurrence(at, '20:00', 'Pacific/Kiritimati'))).toBe('06:00'); // +14
  });

  test('daylight saving: the wall-clock time stays, skipped and repeated times are handled', () => {
    const ny = 'America/New_York'; // 2027: starts 14 March, ends 7 November
    expect(iso(zonedTimeToMs('2027-03-13', '21:00', ny))).toBe('2027-03-14T02:00:00.000Z');
    expect(iso(zonedTimeToMs('2027-03-14', '21:00', ny))).toBe('2027-03-15T01:00:00.000Z');
    expect(iso(zonedTimeToMs('2027-03-14', '02:30', ny))).toBe('2027-03-14T07:30:00.000Z'); // skipped: 03:30 EDT
    expect(iso(zonedTimeToMs('2027-11-07', '01:30', ny))).toBe('2027-11-07T05:30:00.000Z'); // twice: the first one
    expect(iso(nextOccurrence(Date.parse('2027-11-07T05:30:00Z'), '01:30', ny))).toBe('2027-11-08T06:30:00.000Z');
  });

  test('only IANA names count as a time zone', () => {
    for (const ok of ['Asia/Tokyo', 'UTC', 'America/Argentina/Buenos_Aires', 'Etc/GMT+9']) expect(isTimeZone(ok), ok).toBe(true);
    for (const bad of ['', '+09:00', 'Mars/Base', 'x'.repeat(80), undefined, 'Asia/Tokyo; drop']) expect(isTimeZone(bad), String(bad)).toBe(false);
  });
});

test.describe('GET /push/key', () => {
  test('says "not enabled" until the owner has stored a key, then hands out the derived public key', async () => {
    const s = setup({ privateKey: null });
    expect(await s.tick()).toMatchObject({ status: 'no_key' });
    expect(await s.request('GET', '/push/key')).toEqual({ status: 200, ok: true, enabled: false });
    expect(await s.subscribe()).toMatchObject({ status: 503, error: 'push_disabled' });

    s.state.privateKey = VAPID.privateKey;
    await s.tick('2026-12-29T03:15:00Z');
    expect(await s.request('GET', '/push/key')).toEqual({ status: 200, ok: true, enabled: true, publicKey: VAPID.publicKey });

    // Removing the parameter switches it off again; a broken value does the same.
    s.state.privateKey = null;
    await s.tick('2026-12-29T03:30:00Z');
    expect((await s.request('GET', '/push/key')).enabled).toBe(false);
    s.state.privateKey = 'not a key';
    expect(await s.tick('2026-12-29T03:45:00Z')).toMatchObject({ ok: false, status: 'invalid_key' });
    // The private key is never stored in the table.
    expect(JSON.stringify([...s.ddb.items.values()])).not.toContain(VAPID.privateKey);
  });

  test('both kill switches turn it off, the origin check applies', async () => {
    for (const env of [{ PUSH_ENABLED: 'false' }, { ACCEPT_SUBMISSIONS: 'false' }]) {
      const s = await ready({ env });
      s.ddb.items.set('push#config|vapid', { pk: { S: 'push#config' }, sk: { S: 'vapid' }, public_key: { S: VAPID.publicKey } });
      expect((await s.request('GET', '/push/key')).enabled, JSON.stringify(env)).toBe(false);
      expect((await s.subscribe()).status).toBe(503);
    }
    const s = await ready();
    expect((await s.request('GET', '/push/key', undefined, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await s.request('GET', '/push/other')).status).toBe(404);
  });
});

test.describe('POST /push/*', () => {
  test('subscribe stores only what a reminder needs, under a hash of the token', async () => {
    const s = await ready();
    expect(await s.subscribe({ name: 'ナビ太郎', examId: 'saa-c03', time: '20:50' })).toEqual({
      status: 200, ok: true, created: true, sendTime: '21:00', nextAt: '2026-12-29T12:00:00.000Z',
    });
    expect(Object.keys(s.sub()).sort()).toEqual([
      'auth', 'endpoint', 'key_id', 'lang', 'last_seen', 'p256dh', 'pk', 'send_time', 'sk', 'slot', 'ttl', 'type', 'tz',
    ]);
    expect(s.sub().ttl.N).toBe(String(Date.parse('2026-12-29T03:00:00Z') / 1000 + 180 * 86400));
    const stored = JSON.stringify([...s.ddb.items.values()]);
    expect(stored).not.toContain(TOKEN);
    expect(stored).not.toContain('ナビ太郎');
    expect(stored).not.toContain('saa-c03');

    // The same device again (new time): one subscription, one slot row.
    expect(await s.subscribe({ time: '07:30' })).toMatchObject({ created: false, sendTime: '07:30' });
    expect(s.rows()).toEqual(['22:30']);
  });

  test('invalid input is refused before anything is written', async () => {
    const s = await ready();
    const before = s.ddb.items.size;
    const offCurve = b64url(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]));
    for (const [over, error] of [
      [{ token: 'short' }, 'invalid_token'],
      [{ subscription: { endpoint: 'https://evil.example/', keys: s.device.keys } }, 'unsupported_push_service'],
      [{ subscription: null }, 'unsupported_push_service'],
      [{ subscription: { endpoint: FCM, keys: { ...s.device.keys, p256dh: offCurve } } }, 'invalid_keys'],
      [{ subscription: { endpoint: FCM, keys: { ...s.device.keys, auth: 'AAAA' } } }, 'invalid_keys'],
      [{ subscription: { endpoint: FCM } }, 'invalid_keys'],
      [{ time: '24:00' }, 'invalid_time'],
      [{ time: '9:00' }, 'invalid_time'],
      [{ timeZone: 'Mars/Base' }, 'invalid_time_zone'],
      [{ studiedDay: '2020-01-01' }, 'invalid_day'],
    ]) expect(await s.subscribe(over), error).toMatchObject({ status: 400, error });
    expect(await s.subscribe({ key: generateVapidKeys().publicKey })).toMatchObject({ status: 409, error: 'key_changed' });
    expect(await s.post('/push/studied', { token: TOKEN, day: '2026-02-31x' })).toMatchObject({ status: 400, error: 'invalid_day' });
    expect((await s.post('/push/subscribe', `{"x":"${'y'.repeat(5000)}"}`)).status).toBe(413);
    expect((await s.subscribe({}, { origin: 'https://evil.example' })).status).toBe(403);
    expect(s.ddb.items.size).toBe(before);
  });

  test('studied needs a subscription and extends it', async () => {
    const s = await ready();
    expect(await s.post('/push/studied', { token: TOKEN, day: '2026-12-29' })).toMatchObject({ status: 404, error: 'not_subscribed' });
    expect(s.sub()).toBeUndefined();
    await s.subscribe();
    s.clock.t = new Date('2027-01-05T03:00:00Z');
    expect((await s.post('/push/studied', { token: TOKEN, day: '2027-01-05' })).status).toBe(200);
    expect(s.sub()).toMatchObject({ studied_day: { S: '2027-01-05' }, last_seen: { N: String(s.clock.t / 1000) } });
    expect(Number(s.sub().ttl.N)).toBe(s.clock.t / 1000 + 180 * 86400);
  });

  test('unsubscribe removes everything, also while submissions or push are switched off', async () => {
    for (const env of [{}, { ACCEPT_SUBMISSIONS: 'false' }, { PUSH_ENABLED: 'false' }]) {
      const s = await ready();
      await s.subscribe();
      Object.assign(s.env, env);
      expect(await s.post('/push/unsubscribe', { token: TOKEN }), JSON.stringify(env)).toEqual({ status: 200, ok: true, removed: true });
      expect(s.sub()).toBeUndefined();
      expect(s.rows()).toEqual([]);
      expect(await s.post('/push/unsubscribe', { token: TOKEN })).toMatchObject({ status: 200, removed: false });
    }
  });

  test('requests are limited per address, in buckets of their own', async () => {
    const s = await ready();
    const statuses = [];
    for (let i = 0; i < 61; i += 1) statuses.push((await s.subscribe()).status);
    expect(statuses.filter((x) => x === 200)).toHaveLength(60);
    expect(statuses.at(-1)).toBe(429);
    expect((await s.post('/push/unsubscribe', { token: TOKEN })).status).toBe(200);
    expect((await s.subscribe({}, { ip: '203.0.113.9' })).status).toBe(200);
  });
});

test.describe('the scheduled sender', () => {
  test('sends one encrypted reminder at the chosen time, and only then', async () => {
    const s = await ready();
    await s.subscribe();
    await s.tick('2026-12-29T11:45:03Z');
    expect(s.state.sent).toHaveLength(0);

    expect(await s.tick('2026-12-29T12:00:03Z')).toMatchObject({ status: 'done', counts: { sent: 1 }, open: 0 });
    const [{ url, init }] = s.state.sent;
    expect(url).toBe(FCM);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    expect(init.headers).toMatchObject({ 'content-encoding': 'aes128gcm', topic: 'study-reminder', urgency: 'normal' });
    // 21:00 in Tokyo: nothing may arrive after midnight.
    expect(Number(init.headers.ttl)).toBeGreaterThan(0);
    expect(Number(init.headers.ttl)).toBeLessThanOrEqual(3 * 3600);
    const message = JSON.parse(decrypt(init.body, s.device));
    expect(message).toMatchObject({ v: 1, type: 'study-reminder', lang: 'ja' });
    expect(MESSAGES.ja).toContainEqual({ title: message.title, body: message.body });

    // A second start of the same run, the next runs, and a lost "finished" marker: still one.
    await s.tick('2026-12-29T12:00:40Z');
    for (const key of [...s.ddb.items.keys()]) if (key.startsWith('push#run')) s.ddb.items.delete(key);
    await s.tick('2026-12-29T12:15:03Z');
    expect(s.state.sent).toHaveLength(1);

    await s.tick('2026-12-30T12:00:03Z');
    expect(s.state.sent).toHaveLength(2);
  });

  test('two runs at the same moment send one message', async () => {
    const s = await ready();
    await s.subscribe();
    s.clock.t = new Date('2026-12-29T12:00:03Z');
    await Promise.all([s.tick(), s.tick(), s.tick()]);
    expect(s.state.sent).toHaveLength(1);
  });

  test('no reminder on a day the person has studied; the next day is normal', async () => {
    const s = await ready();
    await s.subscribe();
    await s.post('/push/studied', { token: TOKEN, day: '2026-12-29' });
    expect((await s.tick('2026-12-29T12:00:03Z')).counts).toEqual({ skipped: 1 });
    await s.tick('2026-12-30T12:00:03Z');
    expect(s.state.sent).toHaveLength(1);
    // Studying is also known right after subscribing.
    await s.subscribe({ token: TOKEN_B, studiedDay: '2026-12-30' });
    expect(s.sub(TOKEN_B).studied_day.S).toBe('2026-12-30');
  });

  test('a time zone ahead of UTC: the studied day is the local one', async () => {
    const s = await ready({ start: '2026-12-29T20:00:00Z' }); // 05:00 on the 30th in Tokyo
    await s.subscribe({ time: '06:00' });
    await s.post('/push/studied', { token: TOKEN, day: '2026-12-29' });
    await s.tick('2026-12-29T21:00:03Z'); // 06:00 on the 30th
    expect(s.state.sent).toHaveLength(1);
  });

  test('daylight saving: 21:00 stays 21:00, once a day, in both directions', async () => {
    for (const [from, days, changeDay] of [['2027-03-12', 4, '2027-03-14'], ['2027-11-05', 4, '2027-11-07']]) {
      const s = await ready({ start: `${from}T12:00:00Z` });
      await s.subscribe({ timeZone: 'America/New_York', time: '21:00' });
      // Every quarter hour of those days, as the schedule does.
      for (let ms = s.clock.t.getTime(); ms < Date.parse(`${from}T12:00:00Z`) + days * 86400000; ms += 900000) await s.tick(ms);
      const local = s.state.sent.map(({ at }) => new Date(at).toLocaleString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 16));
      expect(local, changeDay).toEqual(Array.from({ length: days }, (_, i) => `${new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10)} 21:00`));
      expect(s.rows()).toHaveLength(1);
    }
  });

  test('a run that was missed on the day the clocks change is made up for by the next day', async () => {
    const s = await ready({ start: '2027-03-13T12:00:00Z' });
    await s.subscribe({ timeZone: 'America/New_York', time: '21:00' });
    expect(s.rows()).toEqual(['02:00']);
    await s.tick('2027-03-15T02:00:03Z'); // 22:00 on the 14th; the run of the 13th never happened
    expect(s.state.sent).toHaveLength(1);
    expect(s.rows()).toEqual(['01:00']);
  });

  test('missed runs are caught up within the hour, not later', async () => {
    const s = await ready();
    await s.subscribe();
    await s.tick('2026-12-29T12:45:03Z');
    expect(s.state.sent).toHaveLength(1);
    await s.tick('2026-12-30T13:00:03Z');
    expect(s.state.sent).toHaveLength(1);
  });

  test('404 and 410 delete the subscription', async () => {
    for (const status of [404, 410]) {
      const s = await ready();
      await s.subscribe();
      s.state.statuses = [status];
      expect((await s.tick('2026-12-29T12:00:03Z')).counts).toEqual({ gone: 1 });
      expect(s.sub()).toBeUndefined();
      expect(s.rows()).toEqual([]);
      expect(await s.subscribe()).toMatchObject({ created: true }); // tells the client that it was lost
    }
  });

  test('429 / 5xx: two tries a run, then again in the next runs, never after a success', async () => {
    const s = await ready();
    await s.subscribe();
    s.state.statuses = [503, 429];
    expect(await s.tick('2026-12-29T12:00:03Z')).toMatchObject({ counts: { retry: 1 }, open: 1 });
    expect(s.state.sent).toHaveLength(2);
    await s.tick('2026-12-29T12:15:03Z');
    expect(s.state.sent).toHaveLength(3);
    await s.tick('2026-12-29T12:30:03Z');
    expect(s.state.sent).toHaveLength(3);

    // A push service that stays down is given up after an hour.
    s.state.statuses = Array(100).fill(500);
    for (let i = 0; i < 12; i += 1) await s.tick(Date.parse('2026-12-30T12:00:03Z') + i * 900000);
    expect(s.state.sent.length - 3).toBe(8);
  });

  test('no answer or a refusal is not repeated that day, and logs hold no device address', async () => {
    const logged = [];
    const original = console.error;
    console.error = (...args) => logged.push(args.join(' '));
    try {
      for (const status of [0, 403, 400, 301]) {
        const s = await ready();
        await s.subscribe();
        s.state.statuses = [status];
        await s.tick('2026-12-29T12:00:03Z');
        await s.tick('2026-12-29T12:15:03Z');
        expect(s.state.sent, String(status)).toHaveLength(1);
        expect(s.sub()).toBeTruthy();
      }
    } finally {
      console.error = original;
    }
    expect(logged.join('\n')).toContain('push_rejected 403 fcm.googleapis.com');
    expect(logged.join('\n')).not.toContain('device-a');
  });

  test('one failing subscription does not stop the others, and paging reaches all of them', async () => {
    const s = await ready({ pageSize: 3 });
    for (let i = 0; i < 10; i += 1) await s.subscribe({ token: i.toString(16).repeat(32) }, { ip: `203.0.113.${i}` });
    s.sub('0'.repeat(32)).p256dh = { S: 'broken' };
    const original = console.error;
    console.error = () => {};
    try {
      expect(await s.tick('2026-12-29T12:00:03Z')).toMatchObject({ counts: { sent: 9, retry: 1 }, open: 1 });
    } finally {
      console.error = original;
    }
  });

  test('when time runs out the rest is left for the next run', async () => {
    const s = await ready();
    await s.subscribe();
    s.state.remaining = 5000;
    expect(await s.tick('2026-12-29T12:00:03Z')).toMatchObject({ open: 4 });
    expect(s.state.sent).toHaveLength(0);
    s.state.remaining = 100000;
    await s.tick('2026-12-29T12:15:03Z');
    expect(s.state.sent).toHaveLength(1);
  });

  test('reminders pause after two weeks without a visit and resume with the next one', async () => {
    const s = await ready();
    await s.subscribe();
    for (let i = 0; i < 30; i += 1) await s.tick(Date.parse('2026-12-29T12:00:03Z') + i * 86400000);
    expect(s.state.sent).toHaveLength(PAUSE_AFTER_DAYS);
    expect(s.rows()).toEqual([]);
    expect(s.sub().paused.BOOL).toBe(true);

    expect(await s.subscribe()).toMatchObject({ created: false });
    expect(s.sub().paused).toBeUndefined();
    await s.tick(new Date(s.clock.t.getTime() + 86400000));
    expect(s.state.sent).toHaveLength(PAUSE_AFTER_DAYS + 1);
  });

  test('a replaced VAPID key: old registrations are left alone until the client renews them', async () => {
    const s = await ready();
    await s.subscribe();
    const next = generateVapidKeys();
    s.state.privateKey = next.privateKey;
    expect((await s.tick('2026-12-29T12:00:03Z')).counts).toEqual({ old_key: 1 });
    expect(s.state.sent).toHaveLength(0);
    expect(await s.subscribe()).toMatchObject({ status: 409, error: 'key_changed' });
    expect(await s.subscribe({ key: next.publicKey })).toMatchObject({ status: 200, created: false });
    await s.tick('2026-12-30T12:00:03Z');
    expect(s.state.sent[0].init.headers.authorization).toContain(`k=${next.publicKey}`);
  });

  test('the kill switch stops the sender before it touches anything', async () => {
    const s = await ready();
    await s.subscribe();
    s.env.PUSH_ENABLED = 'false';
    const { query, write } = s.ddb.calls;
    expect(await s.tick('2026-12-29T12:00:03Z')).toEqual({ ok: true, status: 'disabled' });
    expect(s.ddb.calls).toEqual({ query, write });
    expect(s.state.sent).toHaveLength(0);
  });

  test('the wording asks for nothing urgent and is short enough for a phone', () => {
    for (const { title, body } of [...MESSAGES.ja, ...MESSAGES.en]) {
      expect(title.length).toBeLessThanOrEqual(40);
      expect(body.length).toBeLessThanOrEqual(80);
      expect(`${title}${body}`).not.toMatch(/途切れ|失|まだ|急|last chance|lose|don't|hurry/i);
    }
    expect(MESSAGES.en).toHaveLength(MESSAGES.ja.length);
  });
});

test.describe('SAM template', () => {
  const template = readFileSync(new URL('../infra/feedback/template.yaml', import.meta.url), 'utf8');
  const block = (name) => template.split(new RegExp(`\\n  ${name}:\\n`))[1].split(/\n  \w+:\n/)[0];

  test('only the sender can read the private key, and it can reach only push items', () => {
    expect(block('FeedbackFunction')).not.toContain('Vapid');
    const sender = block('PushSenderFunction');
    expect(sender).toContain('parameter${VapidPrivateKeyParam}');
    expect(sender).toContain("dynamodb:LeadingKeys: ['push#*']");
    expect(sender).not.toMatch(/dynamodb:(Scan|\*)|Resource: '\*'/);
    expect(sender).toContain('cron(0/15 * * * ? *)');
  });

  test('the parameter name avoids the prefixes SSM reserves', () => {
    const param = block('VapidPrivateKeyParam');
    const pattern = new RegExp(param.match(/AllowedPattern: (.+)/)[1]);
    expect(param.match(/Default: (.+)/)[1]).toMatch(pattern);
    expect('/aws-study/vapid').not.toMatch(pattern);
    expect('/ssm/vapid').not.toMatch(pattern);
  });
});
