import { test, expect } from '@playwright/test';
import { AiCallError, classifyHttpFailure, parseRetryAfterMs, toAiCallError } from '../js/aiErrors.js';
import { createAiScheduler, sleep, RETRY_BUDGET } from '../js/aiScheduler.js';
import { GEMINI_MODEL_CANDIDATES, OPENAI_MODEL_CANDIDATES } from '../js/config.js';

/**
 * The transport under the exam generator: typed provider errors
 * (js/aiErrors.js), single-attempt provider calls (callGeminiOnce /
 * callOpenAiOnce) and the scheduler that runs several of them at once and
 * owns every retry (js/aiScheduler.js).
 */

const RETRY_INFO = (delay) => ({ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay });
const QUOTA_FAILURE = (quotaId) => ({ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId }] });
const gError = (code, message, details = []) => ({ error: { code, message, status: 'X', details } });

test.describe('provider errors', () => {
  test('a 429 is a rate limit that says how long to wait, or an exhausted quota', () => {
    const perMinute = classifyHttpFailure({ status: 429, body: gError(429, 'Quota exceeded for metric: …', [QUOTA_FAILURE('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), RETRY_INFO('34s')]) });
    expect(perMinute).toMatchObject({ kind: 'rate-limit', retryAfterMs: 34000 });
    // A daily quota does not clear by waiting a minute.
    const perDay = classifyHttpFailure({ status: 429, body: gError(429, 'Quota exceeded', [QUOTA_FAILURE('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), RETRY_INFO('12s')]) });
    expect(perDay.kind).toBe('quota');
    // OpenAI: out of credit vs. a per-minute limit.
    expect(classifyHttpFailure({ status: 429, body: { error: { code: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' } } }).kind).toBe('quota');
    expect(classifyHttpFailure({ status: 429, body: { error: { type: 'insufficient_quota', message: 'x' } } }).kind).toBe('quota');
    expect(classifyHttpFailure({ status: 429, body: { error: { code: 'rate_limit_exceeded', message: 'Rate limit reached for gpt-5-mini on requests per min (RPM): Limit 500. Please try again in 120ms.' } } })).toMatchObject({ kind: 'rate-limit', retryAfterMs: 120 });
  });

  test('the wording of a 429 never decides: Gemini words per-minute limits as "check your plan and billing details" too', () => {
    // The sentence Gemini sends with every 429, whichever quota was hit.
    const WORDING = 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 15\nPlease retry in 34.07s.';
    expect(classifyHttpFailure({ status: 429, body: gError(429, WORDING, [QUOTA_FAILURE('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), RETRY_INFO('34s')]) })).toMatchObject({ kind: 'rate-limit', retryAfterMs: 34000 });
    // Without details the wait is read from the sentence — and it is still a rate limit.
    expect(classifyHttpFailure({ status: 429, body: gError(429, WORDING) })).toMatchObject({ kind: 'rate-limit', retryAfterMs: 34070 });
    // The quota id is what makes it a daily quota.
    expect(classifyHttpFailure({ status: 429, body: gError(429, WORDING, [QUOTA_FAILURE('GenerateRequestsPerDayPerProjectPerModel-FreeTier')]) }).kind).toBe('quota');
    // OpenAI's per-minute message for an account without a payment method links to its billing page.
    const openai = 'Rate limit reached for gpt-5-mini in organization org-x on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in 20s. Visit https://platform.openai.com/account/rate-limits to learn more. You can increase your rate limit by adding a payment method to your account at https://platform.openai.com/account/billing.';
    expect(classifyHttpFailure({ status: 429, body: { error: { message: openai, type: 'requests', code: 'rate_limit_exceeded' } } })).toMatchObject({ kind: 'rate-limit', retryAfterMs: 20000 });
  });

  test('the wait comes from RetryInfo, the Retry-After headers or the message', () => {
    expect(parseRetryAfterMs({ body: gError(429, 'x', [RETRY_INFO('1.5s')]) })).toBe(1500);
    expect(parseRetryAfterMs({ body: gError(429, 'Please retry in 34.07s.') })).toBe(34070);
    const headers = (map) => ({ get: (k) => map[k] ?? null });
    expect(parseRetryAfterMs({ body: {}, headers: headers({ 'retry-after': '7' }) })).toBe(7000);
    expect(parseRetryAfterMs({ body: {}, headers: headers({ 'retry-after-ms': '250', 'retry-after': '7' }) })).toBe(250);
    expect(parseRetryAfterMs({ body: gError(429, 'slow down') })).toBeNull();
    expect(parseRetryAfterMs()).toBeNull();
  });

  test('keys, missing models, bad requests and server trouble are told apart', () => {
    // Gemini reports an invalid key as a 400.
    expect(classifyHttpFailure({ status: 400, body: gError(400, 'API key not valid. Please pass a valid API key.') }).kind).toBe('auth');
    expect(classifyHttpFailure({ status: 400, body: gError(400, 'API key expired. Please renew the API key.') }).kind).toBe('auth');
    expect(classifyHttpFailure({ status: 401, body: { error: { message: 'Incorrect API key provided' } } }).kind).toBe('auth');
    expect(classifyHttpFailure({ status: 403, body: gError(403, 'Permission denied') }).kind).toBe('auth');
    expect(classifyHttpFailure({ status: 404, body: gError(404, 'models/x is not found') }).kind).toBe('not-found');
    expect(classifyHttpFailure({ status: 400, body: gError(400, 'Invalid JSON payload received. Unknown name "responseMimeType"') }).kind).toBe('bad-request');
    expect(classifyHttpFailure({ status: 503, body: gError(503, 'The model is overloaded.') }).kind).toBe('server');
    expect(classifyHttpFailure({ status: 408 }).kind).toBe('server');
    expect(classifyHttpFailure({ status: 500 }).message).toBe('HTTP 500');
  });

  test('AiCallError says whether waiting helps', () => {
    const kinds = (pick) => ['rate-limit', 'quota', 'auth', 'bad-request', 'not-found', 'server', 'network', 'aborted', 'empty', 'unknown'].filter((kind) => pick(new AiCallError('x', { kind })));
    expect(kinds((e) => e.retryable)).toEqual(['rate-limit', 'server', 'network', 'empty']);
    expect(kinds((e) => e.fatal)).toEqual(['quota', 'auth', 'bad-request']);
    expect(kinds((e) => e.cancelled)).toEqual(['aborted']);
    expect(new AiCallError('x', { retryAfterMs: -5 }).retryAfterMs).toBeNull();

    expect(toAiCallError(new TypeError('Failed to fetch')).kind).toBe('network');
    const abort = Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
    expect(toAiCallError(abort).kind).toBe('aborted');
    const controller = new AbortController();
    controller.abort();
    expect(toAiCallError(new Error('whatever'), { signal: controller.signal }).kind).toBe('aborted');
    expect(toAiCallError(new Error('boom')).kind).toBe('unknown');
    const same = new AiCallError('x', { kind: 'quota' });
    expect(toAiCallError(same)).toBe(same);
  });
});

// ─── Scheduler, on a virtual clock ──────────────────────────

function virtualClock() {
  const clock = { t: 0 };
  return {
    clock,
    now: () => clock.t,
    // Waiting advances the clock instead of sleeping.
    wait: async (ms) => { clock.t += ms; await Promise.resolve(); },
  };
}
const rateLimited = (retryAfterMs = null) => new AiCallError('slow down', { kind: 'rate-limit', status: 429, retryAfterMs });

test.describe('scheduler', () => {
  test('never lets more than `concurrency` requests out at once, in arrival order', async () => {
    const { now, wait } = virtualClock();
    const scheduler = createAiScheduler({ concurrency: 3, now, wait });
    let inFlight = 0;
    let peak = 0;
    const started = [];
    const task = (i) => () => new Promise((resolve) => {
      started.push(i);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      setTimeout(() => { inFlight -= 1; resolve(i); }, 5);
    });
    const out = await Promise.all(Array.from({ length: 10 }, (_, i) => scheduler.run(task(i))));
    expect(out).toEqual([...Array(10).keys()]);
    expect(started).toEqual([...Array(10).keys()]);
    expect(peak).toBe(3);
    expect(scheduler.snapshot()).toMatchObject({ calls: 10, retries: 0, rateLimited: 0, peak: 3, limit: 3, active: 0, queued: 0 });
  });

  test('a rate limit pauses EVERY request for the time the provider names, halves the limit once per burst, then recovers', async () => {
    const { clock, now, wait } = virtualClock();
    const events = [];
    const scheduler = createAiScheduler({ concurrency: 4, recoverAfter: 2, now, wait, random: () => 0, onEvent: (e) => events.push(e) });
    let calls = 0;
    const servedAt = [];
    const task = async () => {
      calls += 1;
      // The first burst of four is refused together.
      if (calls <= 4) throw rateLimited(30000);
      servedAt.push(clock.t);
      return calls;
    };
    const out = await Promise.all(Array.from({ length: 6 }, () => scheduler.run(task)));
    expect(out).toHaveLength(6);
    // Nothing was served before the pause (30 s + jitter floor of 250 ms) was over.
    expect(Math.min(...servedAt)).toBe(30250);
    // One burst: the limit went 4 → 2 once (not 4 → 2 → 1 → 1), then back up by one per 2 successes.
    expect(events.filter((e) => e.type === 'limit').map((e) => e.limit)).toEqual([2, 3, 4]);
    expect(scheduler.snapshot()).toMatchObject({ calls: 6, retries: 4, rateLimited: 4, limit: 4 });
    expect(scheduler.limit).toBe(4);
  });

  test('without a named delay the back-off doubles; the limit is never reduced below the floor', async () => {
    const { now, wait } = virtualClock();
    const events = [];
    const scheduler = createAiScheduler({ concurrency: 2, minConcurrency: 1, baseDelayMs: 1000, maxDelayMs: 5000, now, wait, random: () => 0.5, onEvent: (e) => events.push(e) });
    let calls = 0;
    await scheduler.run(async () => { calls += 1; if (calls <= 5) throw rateLimited(); return 'ok'; });
    // random = 0.5 → jitter factor 1: 1 s, 2 s, 4 s, then capped at 5 s.
    expect(events.filter((e) => e.type === 'retry').map((e) => e.delayMs)).toEqual([1000, 2000, 4000, 5000, 5000]);
    expect(scheduler.limit).toBe(1);
  });

  test('retry budgets: errors waiting cannot fix are thrown at once, the others a bounded number of times', async () => {
    const { now, wait } = virtualClock();
    const attemptsFor = async (error) => {
      const scheduler = createAiScheduler({ concurrency: 2, now, wait, random: () => 0 });
      let n = 0;
      const thrown = await scheduler.run(async () => { n += 1; throw error; }).catch((e) => e);
      return [n, thrown.kind];
    };
    expect(await attemptsFor(new AiCallError('bad key', { kind: 'auth' }))).toEqual([1, 'auth']);
    expect(await attemptsFor(new AiCallError('no credit', { kind: 'quota' }))).toEqual([1, 'quota']);
    expect(await attemptsFor(new AiCallError('bad request', { kind: 'bad-request' }))).toEqual([1, 'bad-request']);
    expect(await attemptsFor(new AiCallError('overloaded', { kind: 'server' }))).toEqual([1 + RETRY_BUDGET.server, 'server']);
    expect(await attemptsFor(new TypeError('Failed to fetch'))).toEqual([1 + RETRY_BUDGET.network, 'network']);
    expect(await attemptsFor(new AiCallError('blocked', { kind: 'empty' }))).toEqual([1 + RETRY_BUDGET.empty, 'empty']);
    expect(await attemptsFor(rateLimited(1000))).toEqual([1 + RETRY_BUDGET['rate-limit'], 'rate-limit']);
    // A provider asking for minutes of patience is out of quota for our purposes.
    expect(await attemptsFor(rateLimited(10 * 60 * 1000))).toEqual([1, 'quota']);
    // A bug in the task is not retried either.
    expect(await attemptsFor(new Error('undefined is not a function'))).toEqual([1, 'unknown']);
  });

  test('a server error backs off only the request that hit it', async () => {
    const { clock, now, wait } = virtualClock();
    const scheduler = createAiScheduler({ concurrency: 2, now, wait, random: () => 0.5 });
    let flaky = 0;
    const other = [];
    const a = scheduler.run(async () => { flaky += 1; if (flaky === 1) throw new AiCallError('overloaded', { kind: 'server' }); return 'a'; });
    const b = scheduler.run(async () => { other.push(clock.t); return 'b'; });
    expect(await Promise.all([a, b])).toEqual(['a', 'b']);
    expect(other).toEqual([0]);
    expect(scheduler.limit).toBe(2);
  });

  test('abort: a queued request, a paused request and a later run all reject as aborted', async () => {
    const hangingWait = (ms, signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new AiCallError('aborted', { kind: 'aborted' }))));
    const scheduler = createAiScheduler({ concurrency: 1, wait: hangingWait });
    const controller = new AbortController();
    const running = scheduler.run(({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))), { signal: controller.signal }).catch((e) => e.kind);
    const queued = scheduler.run(async () => 'never', { signal: controller.signal }).catch((e) => e.kind);
    await Promise.resolve();
    expect(scheduler.snapshot()).toMatchObject({ active: 1, queued: 1 });
    controller.abort();
    expect(await queued).toBe('aborted');
    expect(await running).toBe('aborted');
    expect(scheduler.snapshot()).toMatchObject({ active: 0, queued: 0 });
    expect(await scheduler.run(async () => 'x', { signal: controller.signal }).catch((e) => e.kind)).toBe('aborted');

    // Aborted while waiting out a rate-limit pause.
    const paused = createAiScheduler({ concurrency: 1, wait: hangingWait });
    const c2 = new AbortController();
    let n = 0;
    const p = paused.run(async () => { n += 1; throw rateLimited(60000); }, { signal: c2.signal }).catch((e) => e.kind);
    await new Promise((r) => setTimeout(r, 5));
    c2.abort();
    expect(await p).toBe('aborted');
    expect(n).toBe(1);
    expect(paused.active).toBe(0);
  });

  test('sleep resolves after the delay and rejects when aborted', async () => {
    await sleep(1);
    const controller = new AbortController();
    const waiting = sleep(10000, controller.signal).catch((e) => e.kind);
    controller.abort();
    expect(await waiting).toBe('aborted');
    expect(await sleep(1, controller.signal).catch((e) => e.kind)).toBe('aborted');
  });
});

// ─── Single-attempt provider calls, with fetch mocked ───────

function installFetch(script) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), body, signal: init.signal || null, headers: init.headers || {} });
    const res = await script(calls.length, { url: String(url), body, init });
    if (res instanceof Error) throw res;
    const status = res.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => res.body, headers: { get: (k) => (res.headers || {})[k] ?? null } };
  };
  return calls;
}
const gText = (text) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] } });
const modelOf = (call) => decodeURIComponent((call.url.match(/models\/([^:]+):generateContent/) || [])[1] || '');

test.describe('callGeminiOnce', () => {
  let gemini;
  const realFetch = globalThis.fetch;
  test.beforeAll(async () => {
    const store = new Map([['gemini_api_key', 'test-key'], ['openai_api_key', 'sk-test'], ['ai_provider', 'gemini']]);
    globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    gemini = await import('../js/gemini.js');
  });
  test.beforeEach(() => gemini.resetGeminiOnceState());
  test.afterAll(() => { globalThis.fetch = realFetch; });

  const [FIRST, SECOND] = GEMINI_MODEL_CANDIDATES;

  test('one request, JSON mode on demand, all text parts joined', async () => {
    const calls = installFetch(() => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }] } }));
    const controller = new AbortController();
    const res = await gemini.callGeminiOnce({ systemPrompt: 'SYS', userPrompt: 'USER', json: true, signal: controller.signal });
    expect(res).toEqual({ text: '{"a":1}', model: FIRST });
    expect(calls).toHaveLength(1);
    expect(modelOf(calls[0])).toBe(FIRST);
    expect(calls[0].body).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'USER' }] }],
      systemInstruction: { parts: [{ text: 'SYS' }] },
      generationConfig: { responseMimeType: 'application/json' },
    });
    expect(calls[0].signal).toBe(controller.signal);
    // Without `json` nothing is added to the request.
    await gemini.callGeminiOnce({ systemPrompt: 'SYS', userPrompt: 'USER' });
    expect(calls[1].body.generationConfig).toBeUndefined();
  });

  test('a model that rejects JSON mode is asked again without it, and remembered once that worked', async () => {
    const calls = installFetch((n) => (n === 1 ? { status: 400, body: gError(400, 'Invalid JSON payload received. Unknown name "responseMimeType"') } : gText('ok')));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', json: true })).text).toBe('ok');
    expect(calls.map((c) => Boolean(c.body.generationConfig))).toEqual([true, false]);
    await gemini.callGeminiOnce({ userPrompt: 'u', json: true });
    expect(calls).toHaveLength(3);
    expect(calls[2].body.generationConfig).toBeUndefined();
  });

  test('a request that is rejected either way is a bad request, and JSON mode is not blamed for it', async () => {
    const calls = installFetch((n) => (n <= 2 ? { status: 400, body: gError(400, 'The input token count exceeds the maximum') } : gText('ok')));
    const err = await gemini.callGeminiOnce({ userPrompt: 'u', json: true }).catch((e) => e);
    expect(err).toBeInstanceOf(AiCallError);
    expect(err).toMatchObject({ kind: 'bad-request', status: 400 });
    expect(calls).toHaveLength(2);
    await gemini.callGeminiOnce({ userPrompt: 'u', json: true });
    expect(calls[2].body.generationConfig).toEqual({ responseMimeType: 'application/json' });
    expect(modelOf(calls[2])).toBe(FIRST);
  });

  test('an invalid key is not mistaken for a JSON-mode problem', async () => {
    const calls = installFetch(() => ({ status: 400, body: gError(400, 'API key not valid. Please pass a valid API key.') }));
    const err = await gemini.callGeminiOnce({ userPrompt: 'u', json: true }).catch((e) => e);
    expect(err).toMatchObject({ kind: 'auth', fatal: true });
    expect(calls).toHaveLength(1);
  });

  test('a model the key cannot use (404) is skipped from then on', async () => {
    const calls = installFetch((n, { url }) => (url.includes(encodeURIComponent(FIRST)) ? { status: 404, body: gError(404, 'not found') } : gText('from second')));
    expect(await gemini.callGeminiOnce({ userPrompt: 'u' })).toEqual({ text: 'from second', model: SECOND });
    expect(calls.map(modelOf)).toEqual([FIRST, SECOND]);
    await gemini.callGeminiOnce({ userPrompt: 'u' });
    expect(calls.map(modelOf)).toEqual([FIRST, SECOND, SECOND]);
  });

  test('a per-minute 429 is handed to the scheduler; a daily quota moves on to the next model', async () => {
    let calls = installFetch(() => ({ status: 429, body: gError(429, 'Quota exceeded', [QUOTA_FAILURE('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), RETRY_INFO('21s')]) }));
    const err = await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e);
    expect(err).toMatchObject({ kind: 'rate-limit', status: 429, retryAfterMs: 21000, retryable: true });
    // Not spilled onto another model: the scheduler waits and asks the same one again.
    expect(calls.map(modelOf)).toEqual([FIRST]);

    gemini.resetGeminiOnceState();
    calls = installFetch((n, { url }) => (url.includes(encodeURIComponent(FIRST))
      ? { status: 429, body: gError(429, 'Quota exceeded', [QUOTA_FAILURE('GenerateRequestsPerDayPerProjectPerModel-FreeTier')]) }
      : gText('second has its own quota')));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u' })).model).toBe(SECOND);
    await gemini.callGeminiOnce({ userPrompt: 'u' });
    expect(calls.map(modelOf)).toEqual([FIRST, SECOND, SECOND]);
  });

  test('429s that do not clear within the patience window count as an exhausted quota', async () => {
    let t = 1_000_000;
    const now = () => t;
    const calls = installFetch((n, { url }) => (url.includes(encodeURIComponent(FIRST)) ? { status: 429, body: gError(429, 'Resource has been exhausted') } : gText('ok')));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).kind).toBe('rate-limit');
    t += 60_000;
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).kind).toBe('rate-limit');
    t += 31_000; // 91 s of nothing but 429s
    expect(await gemini.callGeminiOnce({ userPrompt: 'u', now })).toEqual({ text: 'ok', model: SECOND });
    expect(calls.map(modelOf)).toEqual([FIRST, FIRST, FIRST, SECOND]);
    // …and the first model is left alone for a while.
    await gemini.callGeminiOnce({ userPrompt: 'u', now });
    expect(modelOf(calls[4])).toBe(SECOND);
    t += 11 * 60_000;
    await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch(() => {});
    expect(modelOf(calls[5])).toBe(FIRST);
  });

  test('a success in between resets the patience window', async () => {
    let t = 0;
    const now = () => t;
    let n429 = true;
    const calls = installFetch(() => (n429 ? { status: 429, body: gError(429, 'slow down') } : gText('ok')));
    await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch(() => {});
    t += 80_000;
    n429 = false;
    await gemini.callGeminiOnce({ userPrompt: 'u', now });
    n429 = true;
    t += 80_000;
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).kind).toBe('rate-limit');
    expect(calls.map(modelOf)).toEqual([FIRST, FIRST, FIRST]);
  });

  test('an old 429 from an earlier session does not shorten the patience of a later one', async () => {
    let t = 0;
    const now = () => t;
    const calls = installFetch(() => ({ status: 429, body: gError(429, 'You exceeded your current quota, please check your plan and billing details.', [RETRY_INFO('30s')]) }));
    // One refusal, then the quiz is closed during the pause; nothing is asked for ten minutes.
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).kind).toBe('rate-limit');
    t += 10 * 60_000;
    // The first refusal of the next session is a rate limit like any other: wait and ask the same model again.
    expect(await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).toMatchObject({ kind: 'rate-limit', retryAfterMs: 30000 });
    t += 31_000;
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).kind).toBe('rate-limit');
    expect(calls.map(modelOf)).toEqual([FIRST, FIRST, FIRST]);
  });

  test('a model that keeps answering 5xx is rested and the next candidate serves', async () => {
    let t = 0;
    const now = () => t;
    const calls = installFetch((n, { url }) => (url.includes(encodeURIComponent(FIRST)) ? { status: 503, body: gError(503, 'The model is overloaded. Please try again later.') } : gText('from second')));
    // The scheduler's retries of one request: 0 s, ~2 s, ~6 s — still the first model…
    for (const at of [0, 2000, 6000]) {
      t = at;
      // eslint-disable-next-line no-await-in-loop
      expect(await gemini.callGeminiOnce({ userPrompt: 'u', now }).catch((e) => e)).toMatchObject({ kind: 'server', status: 503 });
    }
    // …at ~14 s it is still down: this request moves on instead of failing.
    t = 14000;
    expect(await gemini.callGeminiOnce({ userPrompt: 'u', now })).toEqual({ text: 'from second', model: SECOND });
    expect(calls.map(modelOf)).toEqual([FIRST, FIRST, FIRST, FIRST, SECOND]);
    // The first model is left alone for two minutes, then tried again.
    t = 60_000;
    await gemini.callGeminiOnce({ userPrompt: 'u', now });
    expect(modelOf(calls[5])).toBe(SECOND);
    t = 14000 + 2 * 60_000 + 1;
    await gemini.callGeminiOnce({ userPrompt: 'u', now });
    expect(calls.slice(6).map(modelOf)).toEqual([FIRST, SECOND]);
  });

  test('what was learned about the models belongs to the API key', async () => {
    const calls = installFetch((n, { url }) => (url.includes(encodeURIComponent(FIRST)) ? { status: 404, body: gError(404, 'not found') } : gText('ok')));
    await gemini.callGeminiOnce({ userPrompt: 'u' });
    await gemini.callGeminiOnce({ userPrompt: 'u' });
    expect(calls.map(modelOf)).toEqual([FIRST, SECOND, SECOND]);
    // Another key may well have access to the first model: it is asked again.
    localStorage.setItem('gemini_api_key', 'another-key');
    await gemini.callGeminiOnce({ userPrompt: 'u' });
    expect(calls.slice(3).map(modelOf)).toEqual([FIRST, SECOND]);
    expect(calls[3].url).toContain('key=another-key');
    localStorage.setItem('gemini_api_key', 'test-key');
  });

  test('empty answers, dropped connections, aborts and a missing key are typed', async () => {
    installFetch(() => ({ status: 200, body: { candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] } }));
    expect(await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e)).toMatchObject({ kind: 'empty', retryable: true, message: 'empty response (finishReason: SAFETY)' });
    installFetch(() => ({ status: 200, body: { promptFeedback: { blockReason: 'OTHER' } } }));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e)).message).toBe('empty response (blockReason: OTHER)');

    installFetch(() => new TypeError('Failed to fetch'));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e)).kind).toBe('network');

    const controller = new AbortController();
    controller.abort();
    installFetch(() => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
    expect((await gemini.callGeminiOnce({ userPrompt: 'u', signal: controller.signal }).catch((e) => e)).kind).toBe('aborted');

    installFetch(() => ({ status: 503, body: gError(503, 'The model is overloaded. Please try again later.') }));
    expect(await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e)).toMatchObject({ kind: 'server', status: 503 });

    const calls = installFetch(() => gText('x'));
    localStorage.removeItem('gemini_api_key');
    expect(await gemini.callGeminiOnce({ userPrompt: 'u' }).catch((e) => e)).toMatchObject({ kind: 'auth', fatal: true });
    expect(calls).toHaveLength(0);
    localStorage.setItem('gemini_api_key', 'test-key');
  });

  test('callAiOnce gives up a request that gets no answer — as a network failure, not as an abort', async () => {
    const ai = await import('../js/ai.js');
    // A connection that stalls: fetch settles only when its signal fires.
    let sent = 0;
    globalThis.fetch = (url, init = {}) => new Promise((_, reject) => {
      sent += 1;
      const abort = () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
      if (init.signal.aborted) abort();
      else init.signal.addEventListener('abort', abort);
    });
    const stalled = await ai.callAiOnce({ userPrompt: 'u', timeoutMs: 30 }).catch((e) => e);
    expect(stalled).toBeInstanceOf(AiCallError);
    // `network` is retried by the scheduler; `aborted` would have ended the whole generation.
    expect(stalled).toMatchObject({ kind: 'network', retryable: true, cancelled: false });
    expect(stalled.message).toMatch(/^no response within/);

    // The caller's own abort stays an abort — before or during the request.
    const controller = new AbortController();
    const pending = ai.callAiOnce({ userPrompt: 'u', signal: controller.signal, timeoutMs: 60000 }).catch((e) => e);
    await new Promise((r) => setTimeout(r, 5));
    controller.abort();
    expect(await pending).toMatchObject({ kind: 'aborted', cancelled: true });
    expect((await ai.callAiOnce({ userPrompt: 'u', signal: controller.signal, timeoutMs: 60000 }).catch((e) => e)).kind).toBe('aborted');
    // (An already aborted call sends nothing.)
    expect(sent).toBe(2);

    // An answer in time is returned as is, and nothing is left running.
    installFetch(() => gText('in time'));
    expect(await ai.callAiOnce({ userPrompt: 'u', json: true, timeoutMs: 60000 })).toEqual({ text: 'in time', model: FIRST });
    expect(ai.AI_CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(60000);
  });

  test('callOpenAiOnce: JSON mode and temperature are dropped for a model that rejects them', async () => {
    const openai = await import('../js/openai.js');
    openai.resetOpenAiOnceState();
    const [MODEL] = OPENAI_MODEL_CANDIDATES;
    const ok = (content) => ({ status: 200, body: { choices: [{ message: { content }, finish_reason: 'stop' }] } });
    let calls = installFetch((n) => (n === 1
      ? { status: 400, body: { error: { message: "Unsupported value: 'temperature' does not support 0.7 with this model. Only the default (1) value is supported.", type: 'invalid_request_error', param: 'temperature', code: 'unsupported_value' } } }
      : ok('{"x":1}')));
    expect(await openai.callOpenAiOnce({ systemPrompt: 'SYS', userPrompt: 'USER', json: true })).toEqual({ text: '{"x":1}', model: MODEL });
    expect(calls[0].body).toMatchObject({ model: MODEL, temperature: 0.7, response_format: { type: 'json_object' } });
    expect(calls[0].body.messages).toEqual([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }]);
    expect(calls[0].headers.Authorization).toBe('Bearer sk-test');
    expect(calls[1].body.temperature).toBeUndefined();
    expect(calls[1].body.response_format).toEqual({ type: 'json_object' });
    // Remembered: the next call does not send it in the first place.
    await openai.callOpenAiOnce({ userPrompt: 'USER', json: true });
    expect(calls).toHaveLength(3);
    expect(calls[2].body.temperature).toBeUndefined();

    openai.resetOpenAiOnceState();
    calls = installFetch(() => ({ status: 401, body: { error: { message: 'Incorrect API key provided: sk-test.', code: 'invalid_api_key' } } }));
    expect(await openai.callOpenAiOnce({ userPrompt: 'u' }).catch((e) => e)).toMatchObject({ kind: 'auth', status: 401 });
    expect(calls).toHaveLength(1);

    calls = installFetch(() => ({ status: 429, body: { error: { message: 'Rate limit reached. Please try again in 2s.', code: 'rate_limit_exceeded' } }, headers: { 'retry-after': '3' } }));
    expect(await openai.callOpenAiOnce({ userPrompt: 'u' }).catch((e) => e)).toMatchObject({ kind: 'rate-limit', retryAfterMs: 3000 });
  });
});
