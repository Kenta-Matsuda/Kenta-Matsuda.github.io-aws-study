/**
 * Request scheduler for the exam pipeline: bounded, self-adjusting concurrency
 * with one shared retry policy.
 *
 * The pipeline used to make its calls strictly one after another (a 65-question
 * mock exam with judging is about 200 requests), and every call retried on its
 * own. Running requests side by side needs the opposite: ONE place that knows
 * how many are in flight and what the provider said last.
 *
 * - At most `concurrency` requests are in flight; further calls queue in order.
 * - A rate limit (429) pauses EVERY request for as long as the provider asked
 *   (`retryAfterMs`), or by exponential backoff when it did not say, and halves
 *   the concurrency. The limit is raised by one again after `recoverAfter`
 *   consecutive successes (additive increase / multiplicative decrease), so the
 *   scheduler settles just below whatever the user's quota allows — the limits
 *   differ by tier and are not published per model, so they are not assumed.
 * - Server errors and dropped connections back off for that request only.
 * - Errors that waiting cannot fix (bad key, exhausted quota, bad request) are
 *   thrown at once, as is anything once its retry budget is used up.
 *
 * Pure module: no DOM / network / storage; timers and the clock are injectable.
 */

import { AiCallError, toAiCallError } from './aiErrors.js';

export const DEFAULT_CONCURRENCY = 4;

/** Retries allowed per failure kind for one call (on top of the first attempt). */
export const RETRY_BUDGET = Object.freeze({ 'rate-limit': 6, server: 3, network: 3, empty: 1 });

/** A provider asking for a longer wait than this is treated as an exhausted quota. */
const MAX_RATE_LIMIT_WAIT_MS = 120 * 1000;

function abortError() {
  return new AiCallError('aborted', { kind: 'aborted' });
}

/**
 * setTimeout as a promise; rejects with an `aborted` AiCallError when the
 * signal fires first.
 * @param {number} ms
 * @param {AbortSignal|null} [signal]
 * @returns {Promise<void>}
 */
export function sleep(ms, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    let timer = null;
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, Math.max(0, Number(ms) || 0));
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

/**
 * @param {object} [opts]
 * @param {number} [opts.concurrency]     upper bound of requests in flight
 * @param {number} [opts.minConcurrency]  floor the limit is never reduced below
 * @param {number} [opts.baseDelayMs]     first backoff step when the provider names no delay
 * @param {number} [opts.maxDelayMs]      backoff cap
 * @param {number} [opts.recoverAfter]    consecutive successes before the limit is raised by one
 * @param {Record<string, number>} [opts.retryBudget]
 * @param {() => number} [opts.now]
 * @param {(ms: number, signal?: AbortSignal|null) => Promise<void>} [opts.wait]
 * @param {() => number} [opts.random]
 * @param {(event: { type: string, [k: string]: unknown }) => void} [opts.onEvent]  'rate-limit' | 'retry' | 'limit'
 */
export function createAiScheduler({
  concurrency = DEFAULT_CONCURRENCY,
  minConcurrency = 1,
  baseDelayMs = 2000,
  maxDelayMs = 30000,
  recoverAfter = 6,
  retryBudget = RETRY_BUDGET,
  now = Date.now,
  wait = sleep,
  random = Math.random,
  onEvent = null,
} = {}) {
  const max = Math.max(1, Math.floor(Number(concurrency) || 1));
  const min = Math.max(1, Math.min(max, Math.floor(Number(minConcurrency) || 1)));
  let limit = max;
  let active = 0;
  let pausedUntil = 0;
  let streak = 0;
  /** Calls waiting for a free slot, first come first served. */
  const waiters = [];
  const stats = { calls: 0, retries: 0, rateLimited: 0, peak: 0 };

  const emit = (event) => { try { onEvent?.(event); } catch { /* observers never break the pipeline */ } };

  function pump() {
    while (active < limit && waiters.length) {
      active += 1;
      waiters.shift().grant();
    }
  }

  function takeSlot(signal) {
    if (active < limit && waiters.length === 0) {
      active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const waiter = { grant: null };
      const onAbort = () => {
        const i = waiters.indexOf(waiter);
        if (i >= 0) waiters.splice(i, 1);
        reject(abortError());
      };
      waiter.grant = () => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve();
      };
      waiters.push(waiter);
      signal?.addEventListener?.('abort', onAbort, { once: true });
    });
  }

  function release() {
    active -= 1;
    pump();
  }

  async function acquire(signal) {
    await takeSlot(signal);
    if (active > stats.peak) stats.peak = active;
    // The pause is waited out while HOLDING the slot, so that no more than
    // `limit` requests go out the moment it ends.
    try {
      for (let rest = pausedUntil - now(); rest > 0; rest = pausedUntil - now()) {
        // eslint-disable-next-line no-await-in-loop
        await wait(rest, signal);
      }
    } catch (e) {
      release();
      throw e;
    }
  }

  function noteSuccess() {
    streak += 1;
    if (limit < max && streak >= recoverAfter) {
      limit += 1;
      streak = 0;
      emit({ type: 'limit', limit });
      pump();
    }
  }

  function noteRateLimit(delayMs) {
    stats.rateLimited += 1;
    streak = 0;
    const t = now();
    // Several requests of one burst are refused together: shrink once per pause.
    const fresh = t >= pausedUntil;
    if (t + delayMs > pausedUntil) pausedUntil = t + delayMs;
    if (fresh && limit > min) {
      limit = Math.max(min, Math.floor(limit / 2));
      emit({ type: 'limit', limit });
    }
    emit({ type: 'rate-limit', delayMs, limit });
  }

  function backoffMs(error, used) {
    if (error.retryAfterMs != null) return error.retryAfterMs + 250 + Math.round(random() * 750);
    const step = Math.min(maxDelayMs, baseDelayMs * 2 ** used);
    return Math.round(step * (0.75 + random() * 0.5));
  }

  /**
   * Run one request through the scheduler.
   * @template T
   * @param {(ctx: { attempt: number, signal: AbortSignal|null }) => Promise<T>} task  one attempt; throw to fail
   * @param {{ signal?: AbortSignal|null }} [opts]
   * @returns {Promise<T>}
   * @throws {AiCallError}
   */
  async function run(task, { signal = null } = {}) {
    stats.calls += 1;
    const used = {};
    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) throw abortError();
      // eslint-disable-next-line no-await-in-loop
      await acquire(signal);
      let error = null;
      try {
        // Aborted between getting the slot and using it: the task is not started.
        if (signal?.aborted) throw abortError();
        // eslint-disable-next-line no-await-in-loop
        const result = await task({ attempt, signal });
        noteSuccess();
        return result;
      } catch (e) {
        error = toAiCallError(e, { signal });
      } finally {
        release();
      }
      if (signal?.aborted && !error.cancelled) throw abortError();
      const spent = used[error.kind] || 0;
      if (!error.retryable || spent >= (retryBudget[error.kind] ?? 0)) throw error;
      if (error.kind === 'rate-limit' && error.retryAfterMs != null && error.retryAfterMs > MAX_RATE_LIMIT_WAIT_MS) {
        throw new AiCallError(error.message, { kind: 'quota', status: error.status, cause: error });
      }
      used[error.kind] = spent + 1;
      stats.retries += 1;
      const delayMs = backoffMs(error, spent);
      emit({ type: 'retry', kind: error.kind, attempt, delayMs });
      if (error.kind === 'rate-limit') {
        noteRateLimit(delayMs); // waited out by every request, inside acquire()
      } else {
        // eslint-disable-next-line no-await-in-loop
        await wait(delayMs, signal);
      }
    }
  }

  return {
    run,
    /** Current concurrency limit (≤ the configured maximum). */
    get limit() { return limit; },
    /** Requests currently holding a slot. */
    get active() { return active; },
    /** Counters for logs / metrics. */
    snapshot() { return { ...stats, limit, active, queued: waiters.length, maxConcurrency: max }; },
  };
}
