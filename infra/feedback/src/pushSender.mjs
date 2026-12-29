// Study-reminder sender (issue #107). EventBridge Scheduler runs it every 15
// minutes; it sends the reminders whose local time has come.
//
// One run:
//   1. Read the VAPID private key from SSM. No key = push is not set up: tell the
//      API (push#config) and stop. Otherwise publish the public key there, so the
//      key has to be stored in one place only and the public API never sees it.
//   2. For the current quarter hour and the ones of the last hour that no run has
//      finished, Query the slot rows and handle each subscription.
//
// Nobody is notified twice for a day: a conditional write on the subscription
// (last_sent_day) claims the day BEFORE sending. Overlapping runs, retries and
// re-processed slots all lose that condition. The claim is given back only when
// the push service itself said "not now" (429 / 5xx); a timeout stays claimed,
// because the message may have been delivered.
//
// Daylight saving: a row sits in the UTC slot of its next occurrence. After each
// visit the next occurrence is computed again and the row moves if its slot did.

import {
  CONFIG_KEY, SLOT_MS, keyIdOf, localDay, nextOccurrence, slotOf, slotRowKey, subscriptionKey, zonedTimeToMs,
} from './push.mjs';
import { postPush, vapidAuthorization, vapidExpiry, vapidFromPrivateKey } from './webpush.mjs';

// Current slot + 3 earlier ones: a reminder is at most about an hour late.
export const SLOTS_PER_RUN = 4;
export const PAUSE_AFTER_DAYS = 14;
export const CONCURRENCY = 20;
export const MAX_ATTEMPTS = 2;
const MAX_RETRY_DELAY_MS = 2000;
// Stop starting new work this long before the Lambda timeout: one subscription
// needs at most two 5 s requests and one 2 s pause.
const TIME_RESERVE_MS = 15000;
const RUN_MARKER_TTL_DAYS = 2;
const MAX_MESSAGE_TTL_SEC = 4 * 3600;
const DAY_MS = 86400 * 1000;
const TOPIC = 'study-reminder';

// Friendly, short, no guilt and no countdown. One per day, in turn.
export const MESSAGES = {
  ja: [
    { title: 'AWS学習の時間です', body: '今日の1問から始めてみませんか？ 2〜3分で終わります。' },
    { title: '今日の1問、用意できています', body: 'すきま時間に1問だけでも、知識は積み重なります。' },
    { title: '少しだけ学習しませんか？', body: '無理のない範囲で大丈夫です。気になる問題を1つどうぞ。' },
  ],
  en: [
    { title: 'Time for a little AWS study', body: "Start with today's question. It takes two or three minutes." },
    { title: "Today's question is ready", body: 'Even one question in a spare moment adds up.' },
    { title: 'Fancy a quick question?', body: 'Go at your own pace. Pick one that interests you.' },
  ],
};

export function messageFor(lang, day) {
  const list = MESSAGES[lang] || MESSAGES.en;
  return list[Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS) % list.length];
}

const isConditionFailure = (err) => err?.name === 'ConditionalCheckFailedException';

async function forEachLimit(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await fn(item);
    }
  }));
}

export function createSender(deps) {
  const {
    ddb, // { getItem, putItem, updateItem, deleteItem, query }
    getPrivateKey, // async () => string | null (null = the parameter does not exist)
    fetchImpl = fetch,
    now = () => new Date(),
    sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    env = process.env,
  } = deps;
  const table = env.TABLE_NAME;
  const authorizations = new Map(); // reused between runs of the same container

  async function publishKey(publicKey) {
    const out = await ddb.getItem({ TableName: table, Key: CONFIG_KEY });
    if ((out?.Item?.public_key?.S || '') === publicKey) return;
    if (publicKey) {
      await ddb.putItem({
        TableName: table,
        Item: { ...CONFIG_KEY, type: { S: 'push_config' }, public_key: { S: publicKey }, updated_at: { S: now().toISOString() } },
      });
    } else {
      await ddb.deleteItem({ TableName: table, Key: CONFIG_KEY });
    }
  }

  const deleteRow = (slot, id) => ddb.deleteItem({ TableName: table, Key: slotRowKey(slot, id) });

  /** Put the row where the next occurrence will look for it. */
  async function moveRow(sub, id, slot, slotMs) {
    const nextSlot = slotOf(nextOccurrence(slotMs, sub.send_time.S, sub.tz.S));
    if (nextSlot === slot) return;
    await ddb.putItem({
      TableName: table,
      Item: { ...slotRowKey(nextSlot, id), type: { S: 'push_slot' }, ttl: sub.ttl },
    });
    try {
      await ddb.updateItem({
        TableName: table,
        Key: subscriptionKey(id),
        UpdateExpression: 'SET slot = :next',
        ConditionExpression: 'slot = :slot AND send_time = :time AND tz = :tz',
        ExpressionAttributeValues: { ':next': { S: nextSlot }, ':slot': { S: slot }, ':time': sub.send_time, ':tz': sub.tz },
      });
    } catch (err) {
      // Changed by the person meanwhile: their write wins, our new row is stale.
      if (!isConditionFailure(err)) throw err;
      return;
    }
    await deleteRow(slot, id);
  }

  async function pause(sub, id, slot) {
    try {
      await ddb.updateItem({
        TableName: table,
        Key: subscriptionKey(id),
        UpdateExpression: 'SET paused = :yes',
        ConditionExpression: 'last_seen = :seen',
        ExpressionAttributeValues: { ':yes': { BOOL: true }, ':seen': sub.last_seen },
      });
    } catch (err) {
      if (isConditionFailure(err)) return 'skipped'; // they just came back
      throw err;
    }
    await deleteRow(slot, id);
    return 'paused';
  }

  /** Claim the day; returns the fresh subscription, or null when there is nothing to send. */
  async function claim(id, slot, day) {
    try {
      const out = await ddb.updateItem({
        TableName: table,
        Key: subscriptionKey(id),
        UpdateExpression: 'SET last_sent_day = :day',
        ConditionExpression: 'slot = :slot AND (attribute_not_exists(last_sent_day) OR last_sent_day < :day)'
          + ' AND (attribute_not_exists(studied_day) OR studied_day < :day)',
        ExpressionAttributeValues: { ':day': { S: day }, ':slot': { S: slot } },
        ReturnValues: 'ALL_NEW',
      });
      return out.Attributes;
    } catch (err) {
      if (isConditionFailure(err)) return null;
      throw err;
    }
  }

  async function releaseClaim(id, day) {
    try {
      await ddb.updateItem({
        TableName: table,
        Key: subscriptionKey(id),
        UpdateExpression: 'REMOVE last_sent_day',
        ConditionExpression: 'last_sent_day = :day',
        ExpressionAttributeValues: { ':day': { S: day } },
      });
    } catch (err) {
      if (!isConditionFailure(err)) throw err;
    }
  }

  async function forget(sub, id, slot) {
    try {
      await ddb.deleteItem({
        TableName: table,
        Key: subscriptionKey(id),
        ConditionExpression: 'endpoint = :endpoint',
        ExpressionAttributeValues: { ':endpoint': sub.endpoint },
      });
    } catch (err) {
      if (isConditionFailure(err)) return; // already registered again with a new address
      throw err;
    }
    await deleteRow(slot, id);
  }

  async function deliver(sub, day, authorizationFor) {
    const endpoint = sub.endpoint.S;
    const text = messageFor(sub.lang?.S, day);
    // Useless tomorrow: the push service drops it at local midnight at the latest.
    const nextDay = new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
    const untilMidnight = Math.floor((zonedTimeToMs(nextDay, '00:00', sub.tz.S) - now().getTime()) / 1000);
    const message = {
      endpoint,
      keys: { p256dh: sub.p256dh.S, auth: sub.auth.S },
      payload: JSON.stringify({ v: 1, type: TOPIC, lang: sub.lang?.S === 'ja' ? 'ja' : 'en', ...text }),
      ttlSec: Math.max(60, Math.min(MAX_MESSAGE_TTL_SEC, untilMidnight)),
      topic: TOPIC,
      authorization: authorizationFor(new URL(endpoint).origin),
      fetchImpl,
    };
    let result;
    for (let attempt = 1; ; attempt += 1) {
      result = await postPush(message);
      const retryable = result.status === 429 || result.status >= 500;
      if (!retryable || attempt >= MAX_ATTEMPTS) return result.status;
      await sleep(Math.min(MAX_RETRY_DELAY_MS, result.retryAfterMs || 500));
    }
  }

  /** @returns {Promise<string>} what happened; 'retry' keeps the slot open for the next run */
  async function handleRow(id, slot, slotMs, { keyId, authorizationFor }) {
    const sub = (await ddb.getItem({ TableName: table, Key: subscriptionKey(id), ConsistentRead: true }))?.Item;
    if (!sub || sub.slot?.S !== slot || sub.paused?.BOOL) {
      await deleteRow(slot, id);
      return 'stale';
    }
    if (now().getTime() / 1000 - Number(sub.last_seen?.N || 0) > PAUSE_AFTER_DAYS * 86400) return pause(sub, id, slot);

    const day = localDay(slotMs, sub.tz.S);
    const lateMs = slotMs - zonedTimeToMs(day, sub.send_time.S, sub.tz.S);
    // Not this slot's turn: the clocks changed since the row was placed.
    if (lateMs < 0 || lateMs > SLOTS_PER_RUN * SLOT_MS) {
      await moveRow(sub, id, slot, slotMs);
      return 'moved';
    }

    let outcome = 'skipped';
    if (sub.key_id?.S !== keyId) {
      outcome = 'old_key'; // registered with a previous VAPID key; the app renews it on the next visit
    } else {
      const claimed = await claim(id, slot, day);
      if (claimed) {
        const status = await deliver(claimed, day, authorizationFor);
        if (status >= 200 && status < 300) outcome = 'sent';
        else if (status === 404 || status === 410) {
          await forget(claimed, id, slot);
          return 'gone';
        } else if (status === 429 || status >= 500) {
          await releaseClaim(id, day);
          return 'retry';
        } else {
          outcome = status === 0 ? 'no_answer' : 'rejected';
          // The address identifies a device: log only the push service and the status.
          if (status) console.error('push_rejected', status, new URL(claimed.endpoint.S).hostname);
        }
      }
    }
    await moveRow(sub, id, slot, slotMs);
    return outcome;
  }

  async function finishedSlots(fromMs, toMs) {
    const out = await ddb.query({
      TableName: table,
      KeyConditionExpression: 'pk = :pk AND sk BETWEEN :from AND :to',
      ExpressionAttributeValues: {
        ':pk': { S: 'push#run' }, ':from': { S: new Date(fromMs).toISOString() }, ':to': { S: new Date(toMs).toISOString() },
      },
    });
    return new Set((out?.Items || []).map((item) => item.sk.S));
  }

  /** @returns {Promise<boolean>} true when every row of the slot is done */
  async function processSlot(slotMs, context, counts, hasTime) {
    const slot = slotOf(slotMs);
    let complete = true;
    let startKey;
    do {
      const page = await ddb.query({
        TableName: table,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': { S: `push#slot#${slot}` } },
        ProjectionExpression: 'sk',
        ExclusiveStartKey: startKey,
      });
      await forEachLimit((page?.Items || []).map((item) => item.sk.S), CONCURRENCY, async (id) => {
        if (!hasTime()) { complete = false; return; }
        let outcome;
        try {
          outcome = await handleRow(id, slot, slotMs, context);
        } catch (err) {
          // One bad row must not stop the others.
          console.error('push_row_failed', err?.name || 'Error', err?.message || '');
          outcome = 'retry';
        }
        counts[outcome] = (counts[outcome] || 0) + 1;
        if (outcome === 'retry') complete = false;
      });
      startKey = page?.LastEvaluatedKey;
      if (startKey && !hasTime()) return false;
    } while (startKey);
    return complete;
  }

  return async function run(_event, lambdaContext) {
    if (env.PUSH_ENABLED !== 'true') return { ok: true, status: 'disabled' };

    const privateKey = await getPrivateKey();
    if (!privateKey) {
      await publishKey('');
      return { ok: true, status: 'no_key' };
    }
    let vapid;
    try {
      vapid = vapidFromPrivateKey(privateKey);
    } catch (err) {
      console.error('push_invalid_vapid_key', err.message);
      await publishKey('');
      return { ok: false, status: 'invalid_key' };
    }
    await publishKey(vapid.publicKey);

    const exp = vapidExpiry(Math.floor(now().getTime() / 1000));
    const context = {
      keyId: keyIdOf(vapid.publicKey),
      authorizationFor: (audience) => {
        const wanted = `${exp}|${vapid.publicKey}`;
        if (authorizations.get(audience)?.wanted !== wanted) {
          authorizations.set(audience, { wanted, value: vapidAuthorization({ audience, subject: env.VAPID_SUBJECT, vapid, exp }) });
        }
        return authorizations.get(audience).value;
      },
    };
    const hasTime = () => (lambdaContext?.getRemainingTimeInMillis?.() ?? Infinity) > TIME_RESERVE_MS;

    const current = Math.floor(now().getTime() / SLOT_MS) * SLOT_MS;
    const oldest = current - (SLOTS_PER_RUN - 1) * SLOT_MS;
    const finished = await finishedSlots(oldest, current);
    const counts = {};
    let open = 0;
    // The current slot first: if time runs out, the late ones wait.
    for (let slotMs = current; slotMs >= oldest; slotMs -= SLOT_MS) {
      const iso = new Date(slotMs).toISOString();
      if (finished.has(iso)) continue;
      if (hasTime() && await processSlot(slotMs, context, counts, hasTime)) {
        await ddb.putItem({
          TableName: table,
          Item: {
            pk: { S: 'push#run' },
            sk: { S: iso },
            type: { S: 'push_run' },
            ttl: { N: String(Math.floor(slotMs / 1000) + RUN_MARKER_TTL_DAYS * 86400) },
          },
        });
      } else {
        open += 1;
      }
    }
    const summary = { ok: true, status: 'done', counts, open };
    console.log('push_run', JSON.stringify(summary));
    return summary;
  };
}

// --- AWS wiring (only evaluated in Lambda; tests import createSender) ---

let cachedRun = null;

async function buildAwsSender() {
  const {
    DynamoDBClient, GetItemCommand, PutItemCommand, UpdateItemCommand, DeleteItemCommand, QueryCommand,
  } = await import('@aws-sdk/client-dynamodb');
  const { SSMClient, GetParameterCommand } = await import('@aws-sdk/client-ssm');
  const dynamo = new DynamoDBClient({});
  const ssm = new SSMClient({});
  return createSender({
    ddb: {
      getItem: (p) => dynamo.send(new GetItemCommand(p)),
      putItem: (p) => dynamo.send(new PutItemCommand(p)),
      updateItem: (p) => dynamo.send(new UpdateItemCommand(p)),
      deleteItem: (p) => dynamo.send(new DeleteItemCommand(p)),
      query: (p) => dynamo.send(new QueryCommand(p)),
    },
    // Read on every run (96 a day), so a new or removed key takes effect without a deploy.
    getPrivateKey: async () => {
      try {
        const out = await ssm.send(new GetParameterCommand({ Name: process.env.VAPID_PRIVATE_KEY_PARAM, WithDecryption: true }));
        return out.Parameter?.Value || null;
      } catch (err) {
        if (err?.name === 'ParameterNotFound') return null;
        throw err; // a passing SSM problem must not switch push off
      }
    },
  });
}

export async function handler(event, context) {
  if (!cachedRun) cachedRun = await buildAwsSender();
  return cachedRun(event, context);
}
