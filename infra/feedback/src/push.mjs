// Study-reminder push notifications (issue #107): the routes behind the Function
// URL, plus the time and key helpers shared with the sender (pushSender.mjs).
//
//   GET  /push/key          -> { ok, enabled, publicKey? }
//   POST /push/subscribe    { token, subscription: { endpoint, keys: { p256dh, auth } }, time, timeZone, lang, key, studiedDay? }
//                           -> { ok, created, sendTime, nextAt }
//   POST /push/studied      { token, day }  -> { ok }   (404 not_subscribed: the client registers again)
//   POST /push/unsubscribe  { token }       -> { ok, removed }
//
// A device is identified only by a random 128-bit token made in the browser; its
// hash is stored, never the token. No name, exam or study content is stored.
//
// Data model (same single table as feedback / leaderboard, pk/sk + TTL):
//   pk push#sub#<idHash>      sk sub        endpoint, p256dh, auth, send_time, tz, lang, key_id,
//                                           slot, last_seen, studied_day?, last_sent_day?, paused?, ttl
//   pk push#slot#<HH:MM UTC>  sk <idHash>   pointer the sender finds with one Query (no Scan)
//   pk push#run               sk <slot ISO> slots the sender has finished, ttl 2 days
//   pk push#config            sk vapid      public key, written by the sender
//
// The subscription item is the truth. A slot row whose subscription is gone or
// names another slot is stale; the sender deletes it when it meets one. That is
// why the writes below need no transaction, only an order: new slot row first,
// then the subscription, then the old slot row.

import { createHash } from 'node:crypto';
import { HttpError, json } from './http.mjs';
import { b64url, decodeB64url, isP256PublicKey, normalizePushEndpoint } from './webpush.mjs';

export const SLOT_MINUTES = 15;
export const SLOT_MS = SLOT_MINUTES * 60 * 1000;
export const SUBSCRIPTION_TTL_DAYS = 180;
export const MAX_PUSH_BODY_BYTES = 4096;
const CONFIG_CACHE_MS = 60 * 1000;
const DAY_MS = 86400 * 1000;

const TOKEN_RE = /^[a-f0-9]{32}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ZONE_RE = /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/;

export const CONFIG_KEY = Object.freeze({ pk: { S: 'push#config' }, sk: { S: 'vapid' } });
export const subscriptionKey = (id) => ({ pk: { S: `push#sub#${id}` }, sk: { S: 'sub' } });
export const slotRowKey = (slot, id) => ({ pk: { S: `push#slot#${slot}` }, sk: { S: id } });

export function idForToken(token) {
  return createHash('sha256').update(`push|${token}`).digest('hex').slice(0, 40);
}

/** Short fingerprint of the VAPID public key a subscription was made with. */
export const keyIdOf = (publicKey) => String(publicKey || '').slice(0, 24);

// ─── local time ─────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');
const formatters = new Map();

function formatterFor(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function isTimeZone(value) {
  if (!TIME_ZONE_RE.test(String(value ?? ''))) return false;
  try { formatterFor(value); return true; } catch { return false; }
}

/** The wall clock of a zone at a moment, as if it were UTC (ms). */
function wallClockMs(ms, timeZone) {
  const p = {};
  for (const { type, value } of formatterFor(timeZone).formatToParts(ms)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

const offsetMs = (ms, timeZone) => wallClockMs(ms, timeZone) - Math.floor(ms / 1000) * 1000;

/** Local calendar day 'YYYY-MM-DD' of a moment. */
export function localDay(ms, timeZone) {
  return new Date(wallClockMs(ms, timeZone)).toISOString().slice(0, 10);
}

/**
 * The moment a local day + 'HH:MM' happens. A time skipped by a daylight-saving
 * change happens as much later as was skipped; a time that occurs twice counts
 * the first time.
 */
export function zonedTimeToMs(day, time, timeZone) {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const before = offsetMs(wall - DAY_MS, timeZone);
  const after = offsetMs(wall + DAY_MS, timeZone);
  const candidates = [wall - before, wall - after].filter((ms) => wallClockMs(ms, timeZone) === wall);
  return candidates.length ? Math.min(...candidates) : wall - before;
}

/** First occurrence of a local time strictly after `afterMs`. */
export function nextOccurrence(afterMs, time, timeZone) {
  const today = Date.parse(`${localDay(afterMs, timeZone)}T00:00:00Z`);
  for (let i = 0; ; i += 1) {
    const at = zonedTimeToMs(new Date(today + i * DAY_MS).toISOString().slice(0, 10), time, timeZone);
    if (at > afterMs || i > 3) return at;
  }
}

/**
 * The quarter hour a chosen time is sent at: never earlier than chosen, and never
 * on the next day (23:46 and later become 23:45).
 */
export function toSendTime(time) {
  const [h, m] = time.split(':').map(Number);
  const minutes = Math.min(Math.ceil((h * 60 + m) / SLOT_MINUTES) * SLOT_MINUTES, 24 * 60 - SLOT_MINUTES);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Slot key (UTC 'HH:MM', quarter hours) of a moment. */
export function slotOf(ms) {
  return new Date(Math.ceil(ms / SLOT_MS) * SLOT_MS).toISOString().slice(11, 16);
}

// ─── validation ─────────────────────────────────────────────

function readToken(body) {
  const token = String(body?.token ?? '');
  if (!TOKEN_RE.test(token)) throw new HttpError(400, 'invalid_token');
  return token;
}

/** A client's local day: real, and within a day of the server's clock. */
function readDay(value, nowMs) {
  const day = String(value ?? '');
  const ms = DAY_RE.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  if (!(Math.abs(ms - Math.floor(nowMs / DAY_MS) * DAY_MS) <= DAY_MS)) throw new HttpError(400, 'invalid_day');
  return day;
}

export function validateSubscribe(body, nowMs) {
  const token = readToken(body);
  const endpoint = normalizePushEndpoint(body?.subscription?.endpoint);
  if (!endpoint) throw new HttpError(400, 'unsupported_push_service');
  const p256dh = decodeB64url(body.subscription?.keys?.p256dh, 65);
  const auth = decodeB64url(body.subscription?.keys?.auth, 16);
  if (!p256dh || !auth || !isP256PublicKey(p256dh)) throw new HttpError(400, 'invalid_keys');
  const time = String(body.time ?? '');
  if (!TIME_RE.test(time)) throw new HttpError(400, 'invalid_time');
  const timeZone = String(body.timeZone ?? '');
  if (!isTimeZone(timeZone)) throw new HttpError(400, 'invalid_time_zone');
  return {
    id: idForToken(token),
    endpoint,
    p256dh: b64url(p256dh),
    auth: b64url(auth),
    sendTime: toSendTime(time),
    timeZone,
    lang: /^ja\b/i.test(String(body.lang ?? '')) ? 'ja' : 'en',
    key: String(body.key ?? ''),
    studiedDay: body.studiedDay ? readDay(body.studiedDay, nowMs) : null,
  };
}

/** Push bodies are tiny; refuse the megabytes that /feedback has to accept. */
export function assertPushBodySize(event) {
  if (String(event?.body ?? '').length > MAX_PUSH_BODY_BYTES) throw new HttpError(413, 'payload_too_large');
}

// ─── routes ─────────────────────────────────────────────────

export function createPushRoutes({ ddb, table, now, env, enforceRateLimit }) {
  let cached = null; // { at, publicKey }

  /** The public key the sender published, or '' while push is off or not set up. */
  async function currentPublicKey() {
    if (env.PUSH_ENABLED !== 'true' || env.ACCEPT_SUBMISSIONS !== 'true') return '';
    const at = now().getTime();
    if (!cached || at - cached.at >= CONFIG_CACHE_MS) {
      const out = await ddb.getItem({ TableName: table, Key: CONFIG_KEY });
      cached = { at, publicKey: out?.Item?.public_key?.S || '' };
    }
    return cached.publicKey;
  }

  async function handleKey() {
    const publicKey = await currentPublicKey();
    return json(200, publicKey ? { ok: true, enabled: true, publicKey } : { ok: true, enabled: false });
  }

  async function handleSubscribe(body, ipHash) {
    const nowMs = now().getTime();
    const sub = validateSubscribe(body, nowMs);
    const publicKey = await currentPublicKey();
    if (!publicKey) throw new HttpError(503, 'push_disabled');
    // Made with another VAPID key: the push service would refuse every message.
    if (sub.key !== publicKey) throw new HttpError(409, 'key_changed');
    await enforceRateLimit('push', ipHash);

    const nextAt = nextOccurrence(nowMs, sub.sendTime, sub.timeZone);
    const slot = slotOf(nextAt);
    const nowSec = Math.floor(nowMs / 1000);
    const ttl = { N: String(nowSec + SUBSCRIPTION_TTL_DAYS * 86400) };
    await ddb.putItem({ TableName: table, Item: { ...slotRowKey(slot, sub.id), type: { S: 'push_slot' }, ttl } });

    const values = {
      ':type': { S: 'push_subscription' },
      ':endpoint': { S: sub.endpoint },
      ':p256dh': { S: sub.p256dh },
      ':auth': { S: sub.auth },
      ':time': { S: sub.sendTime },
      ':tz': { S: sub.timeZone },
      ':lang': { S: sub.lang },
      ':key': { S: keyIdOf(publicKey) },
      ':slot': { S: slot },
      ':seen': { N: String(nowSec) },
      ':ttl': ttl,
    };
    let set = 'SET #type = :type, endpoint = :endpoint, p256dh = :p256dh, #auth = :auth, send_time = :time, tz = :tz, '
      + 'lang = :lang, key_id = :key, slot = :slot, last_seen = :seen, #ttl = :ttl';
    if (sub.studiedDay) {
      set += ', studied_day = :studied';
      values[':studied'] = { S: sub.studiedDay };
    }
    const out = await ddb.updateItem({
      TableName: table,
      Key: subscriptionKey(sub.id),
      UpdateExpression: `${set} REMOVE paused`,
      ExpressionAttributeNames: { '#type': 'type', '#auth': 'auth', '#ttl': 'ttl' },
      ExpressionAttributeValues: values,
      ReturnValues: 'ALL_OLD',
    });
    const previous = out?.Attributes?.slot?.S;
    if (previous && previous !== slot) await ddb.batchDelete(table, [slotRowKey(previous, sub.id)]);
    return json(200, { ok: true, created: !previous, sendTime: sub.sendTime, nextAt: new Date(nextAt).toISOString() });
  }

  async function handleStudied(body, ipHash) {
    const nowMs = now().getTime();
    const id = idForToken(readToken(body));
    const day = readDay(body.day, nowMs);
    await enforceRateLimit('push', ipHash);
    const nowSec = Math.floor(nowMs / 1000);
    try {
      await ddb.updateItem({
        TableName: table,
        Key: subscriptionKey(id),
        UpdateExpression: 'SET studied_day = :day, last_seen = :seen, #ttl = :ttl',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeNames: { '#ttl': 'ttl' },
        ExpressionAttributeValues: {
          ':day': { S: day },
          ':seen': { N: String(nowSec) },
          ':ttl': { N: String(nowSec + SUBSCRIPTION_TTL_DAYS * 86400) },
        },
      });
    } catch (err) {
      if (err?.name === 'ConditionalCheckFailedException') throw new HttpError(404, 'not_subscribed');
      throw err;
    }
    return json(200, { ok: true });
  }

  async function handleUnsubscribe(body, ipHash) {
    const id = idForToken(readToken(body));
    await enforceRateLimit('push_leave', ipHash);
    const out = await ddb.getItem({ TableName: table, Key: subscriptionKey(id), ConsistentRead: true });
    const slot = out?.Item?.slot?.S;
    await ddb.batchDelete(table, [subscriptionKey(id), ...(slot ? [slotRowKey(slot, id)] : [])]);
    return json(200, { ok: true, removed: Boolean(out?.Item) });
  }

  return { handleKey, handleSubscribe, handleStudied, handleUnsubscribe };
}
