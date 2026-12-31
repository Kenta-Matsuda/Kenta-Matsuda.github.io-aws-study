// Limits that keep the public endpoint cheap when it is abused.
//
//   burst()   per address, in memory, before a body is parsed or DynamoDB is touched
//   perIp()   per address and route, counted in DynamoDB
//   daily()   everyone together, per UTC day: for what costs more than a table write
//             (screenshots kept in S3, screenshots served, GitHub issues)
//
// They do not cap the bill by themselves: that is the reserved concurrency and the
// table's maximum throughput (template.yaml) together with costGuard.mjs.

import { createHash } from 'node:crypto';
import { HttpError } from './http.mjs';

// Requests one address may make per minute and container.
export const BURST_PER_MINUTE = 120;
const MAX_TRACKED = 5000;
const DAY_MS = 86400 * 1000;

// Per-IP limits: [bucket seconds, max requests per bucket]
export const RATE_LIMITS = {
  feedback: [600, 3],
  votes: [60, 30],
  events: [60, 60],
  leaderboard: [60, 20],
  leaderboard_leave: [600, 5],
  // Phones on a mobile network share addresses, so leave room for several people.
  push: [600, 60],
  push_leave: [600, 30],
};

// Per UTC day, all visitors together.
export const DAILY_LIMITS = {
  feedback: 30,
  image_upload: 30,
  // GitHub shows issue images through its own cache, so few requests reach us.
  image_view: 100,
};

/**
 * The part of an address that belongs to one customer. A single IPv6 line owns a
 * whole /64, so counting full IPv6 addresses would count nothing.
 */
export function clientNetwork(ip) {
  const s = String(ip);
  if (!s.includes(':')) return s;
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = s.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':')}::/64`;
}

export function hashIp(ip, salt) {
  return createHash('sha256').update(`${salt}|${clientNetwork(ip)}`).digest('hex').slice(0, 32);
}

const isConditionFailure = (err) => err?.name === 'ConditionalCheckFailedException';

export function createLimits({ ddb, table, now }) {
  let burstMinute = -1;
  const burstCounts = new Map();
  // Refusals already known: key -> ms until which the answer cannot change.
  const refused = new Map();

  const isRefused = (key) => (refused.get(key) || 0) > now().getTime();
  function refuse(key, untilMs) {
    if (refused.size >= MAX_TRACKED) refused.clear();
    refused.set(key, untilMs);
  }

  function burst(ipHash) {
    const minute = Math.floor(now().getTime() / 60000);
    if (minute !== burstMinute || burstCounts.size >= MAX_TRACKED) {
      burstMinute = minute;
      burstCounts.clear();
    }
    const n = (burstCounts.get(ipHash) || 0) + 1;
    burstCounts.set(ipHash, n);
    if (n > BURST_PER_MINUTE) throw new HttpError(429, 'rate_limited');
  }

  /** Add to a counter unless that takes it over its maximum. */
  async function count({ key, pk, sk, amount, max, ttlSec, untilMs, code }) {
    if (isRefused(key)) throw new HttpError(429, code);
    try {
      await ddb.updateItem({
        TableName: table,
        Key: { pk: { S: pk }, sk: { S: sk } },
        UpdateExpression: 'ADD n :one SET #ttl = :ttl',
        ConditionExpression: 'attribute_not_exists(n) OR n < :max',
        ExpressionAttributeNames: { '#ttl': 'ttl' },
        ExpressionAttributeValues: {
          ':one': { N: String(amount) },
          ':max': { N: String(max - amount + 1) },
          ':ttl': { N: String(ttlSec) },
        },
      });
    } catch (err) {
      if (!isConditionFailure(err)) throw err;
      // A smaller amount could still fit, so only a full counter is remembered.
      if (amount === 1) refuse(key, untilMs);
      throw new HttpError(429, code);
    }
  }

  function perIp(kind, ipHash) {
    const [bucketSec, max] = RATE_LIMITS[kind];
    const bucket = Math.floor(now().getTime() / 1000 / bucketSec);
    return count({
      key: `${kind}#${ipHash}`,
      pk: `rl#${kind}#${ipHash}`,
      sk: String(bucket),
      amount: 1,
      max,
      ttlSec: (bucket + 2) * bucketSec,
      untilMs: (bucket + 1) * bucketSec * 1000,
      code: 'rate_limited',
    });
  }

  function daily(kind, amount = 1) {
    const day = Math.floor(now().getTime() / DAY_MS);
    return count({
      key: `daily#${kind}`,
      pk: `quota#${kind}`,
      sk: new Date(day * DAY_MS).toISOString().slice(0, 10),
      amount,
      max: DAILY_LIMITS[kind],
      ttlSec: (day + 3) * 86400,
      untilMs: (day + 1) * DAY_MS,
      code: 'daily_limit',
    });
  }

  return { burst, perIp, daily };
}
