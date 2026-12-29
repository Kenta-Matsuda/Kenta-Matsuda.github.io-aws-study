/**
 * Classification of AI request failures (issue #169).
 *
 * `fetch()` rejects with a bare `TypeError: Failed to fetch` when the connection
 * drops — for example when the phone switches from mobile data to Wi-Fi in the
 * middle of a streamed generation. Surfacing that raw message tells the user
 * nothing, so the provider modules map the failure to an actionable sentence.
 *
 * Kept free of DOM/i18n dependencies so it can be unit tested.
 */

/** @typedef {'offline' | 'network' | 'aborted' | 'unknown'} AiFailureKind */

const NETWORK_MESSAGE_RE = /(failed to fetch|network\s?error|network request failed|load failed|networkerror|err_(network|internet_disconnected|connection[_a-z]*)|connection (was )?(closed|reset|aborted)|socket hang up|fetch failed)/i;

/**
 * Classify a thrown error from an AI provider call.
 *
 * @param {unknown} error
 * @param {{ online?: boolean }} [opts] - `online` should be `navigator.onLine`.
 * @returns {AiFailureKind}
 */
export function classifyAiFailure(error, opts = {}) {
  const online = opts.online === undefined ? true : Boolean(opts.online);
  const name = (error && typeof error === 'object' && 'name' in error) ? String(error.name || '') : '';
  const message = (error && typeof error === 'object' && 'message' in error) ? String(error.message || '') : String(error ?? '');

  if (name === 'AbortError') return 'aborted';

  const looksNetwork = name === 'TypeError' || NETWORK_MESSAGE_RE.test(message);
  if (!looksNetwork) return 'unknown';

  // The browser knowing it is offline is the strongest signal we can give back.
  return online ? 'network' : 'offline';
}

/**
 * i18n key describing the failure, or null when we have nothing better to say
 * than the raw error message.
 *
 * @param {AiFailureKind} kind
 * @returns {string | null}
 */
export function aiFailureMessageKey(kind) {
  switch (kind) {
    case 'offline':
      return 'errors.offline';
    case 'network':
      return 'errors.networkInterrupted';
    case 'aborted':
      return 'errors.aborted';
    default:
      return null;
  }
}

/**
 * Read `navigator.onLine` defensively (non-browser runtimes have no navigator).
 * @returns {boolean}
 */
export function isOnline() {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return true;
  return navigator.onLine;
}

// ─── Typed failures for the exam pipeline ───────────────────
// The chat / explain paths turn every failure into a sentence for the user.
// The exam pipeline makes hundreds of calls, several at once, and has to decide
// per failure whether to wait and retry (rate limit), try another model (daily
// quota), or stop everything (bad key) — so its provider calls throw this.

/**
 * @typedef {'rate-limit' | 'quota' | 'auth' | 'bad-request' | 'not-found' | 'server' | 'network' | 'aborted' | 'empty' | 'unknown'} AiCallErrorKind
 *   rate-limit   429 that clears by waiting (per-minute limit)
 *   quota        429 that does not clear by waiting (daily quota, no credit)
 *   auth         missing / invalid key, no permission
 *   bad-request  the request itself is rejected (400)
 *   not-found    the model is not available for this key (404)
 *   server       5xx / 408
 *   network      fetch rejected (connection dropped)
 *   aborted      cancelled through the AbortSignal
 *   empty        200 without usable text (blocked or truncated to nothing)
 */

const RETRYABLE_KINDS = new Set(['rate-limit', 'server', 'network', 'empty']);
const FATAL_KINDS = new Set(['auth', 'quota', 'bad-request']);

export class AiCallError extends Error {
  /**
   * @param {string} message
   * @param {{ kind?: AiCallErrorKind, status?: number, retryAfterMs?: number|null, cause?: unknown }} [info]
   */
  constructor(message, { kind = 'unknown', status = 0, retryAfterMs = null, cause } = {}) {
    super(message);
    this.name = 'AiCallError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = Number.isFinite(retryAfterMs) && retryAfterMs >= 0 ? retryAfterMs : null;
    if (cause !== undefined) this.cause = cause;
  }

  /** Waiting and sending the same request again can succeed. */
  get retryable() { return RETRYABLE_KINDS.has(this.kind); }

  /** No retry of any request can succeed until the user changes something. */
  get fatal() { return FATAL_KINDS.has(this.kind); }

  get cancelled() { return this.kind === 'aborted'; }
}

/** "34s" / "34.5s" (google.rpc.Duration) or a bare number of seconds → ms. */
function durationToMs(value) {
  if (value == null) return null;
  const m = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*s?$/i);
  if (!m) return null;
  return Math.round(Number(m[1]) * 1000);
}

/**
 * How long the provider asked us to wait, from (in order) the `RetryInfo`
 * detail of a Google API error, the Retry-After headers, or the "retry in
 * 34.2s" / "try again in 120ms" sentence in the message. Null when it did not say.
 * @param {{ body?: any, headers?: { get(name: string): string|null }|null }} res
 * @returns {number|null}
 */
export function parseRetryAfterMs({ body, headers } = {}) {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  for (const d of details) {
    if (String(d?.['@type'] || '').endsWith('RetryInfo')) {
      const ms = durationToMs(d.retryDelay);
      if (ms != null) return ms;
    }
  }
  try {
    const ms = Number(headers?.get?.('retry-after-ms'));
    if (Number.isFinite(ms) && ms > 0) return Math.round(ms);
    const sec = durationToMs(headers?.get?.('retry-after'));
    if (sec != null && sec > 0) return sec;
  } catch { /* headers not readable (CORS) */ }
  const m = String(body?.error?.message || '').match(/(?:retry|try again) in\s+(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  if (m) return Math.round(Number(m[1]) * (m[2].toLowerCase() === 'ms' ? 1 : 1000));
  return null;
}

// Quota ids look like "GenerateRequestsPerDayPerProjectPerModel-FreeTier".
function isDailyQuota(body) {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  return details.some((d) => (Array.isArray(d?.violations) ? d.violations : [])
    .some((v) => /per\s*day/i.test(`${v?.quotaId || ''} ${v?.quotaMetric || ''}`)));
}

/**
 * Map a non-2xx provider response to an AiCallError kind. Works for the Gemini
 * (google.rpc.Status) and OpenAI error bodies.
 * @param {{ status: number, body?: any, headers?: any }} res
 * @returns {{ kind: AiCallErrorKind, retryAfterMs: number|null, message: string }}
 */
export function classifyHttpFailure({ status, body, headers } = {}) {
  const err = body?.error || {};
  const message = String(err.message || '').trim() || `HTTP ${status}`;
  // Machine-readable codes only: err.code (OpenAI: string; Google: the HTTP number), err.type, err.status.
  const code = `${err.code ?? ''} ${err.type ?? ''} ${err.status ?? ''}`.toLowerCase();
  const reasons = (Array.isArray(err.details) ? err.details : []).map((d) => String(d?.reason || '')).join(' ');
  const retryAfterMs = parseRetryAfterMs({ body, headers });
  const done = (kind) => ({ kind, retryAfterMs, message });

  // Gemini reports an invalid key as 400 INVALID_ARGUMENT / API_KEY_INVALID.
  if (status === 401 || status === 403 || /api[_ ]?key[_ ]?(is )?(not valid|invalid|expired)|API_KEY_INVALID|invalid_api_key|incorrect api key/i.test(`${message} ${reasons} ${code}`)) return done('auth');
  if (status === 429) {
    // Daily quota / no credit: waiting a minute does not help. Decided from the
    // quota id and the error code, NEVER from the wording: Gemini words every
    // 429 — per-minute limits included — as "You exceeded your current quota,
    // please check your plan and billing details", and OpenAI's per-minute
    // message can link to its billing page.
    if (isDailyQuota(body) || /insufficient_quota/.test(code)) return done('quota');
    return done('rate-limit');
  }
  if (status === 404) return done('not-found');
  if (status === 400 || status === 422) return done('bad-request');
  if (status === 408 || status >= 500) return done('server');
  return done('unknown');
}

/**
 * Tracks, per key (a model id), for how long one kind of failure has been
 * coming without a success in between — the single-attempt provider calls use
 * it to tell "this will pass" from "this model cannot serve right now".
 *
 * A run of failures counts from its first one. It starts over after a success
 * (`ok`), and when the previous failure is older than `staleMs`: a failure from
 * an earlier quiz session says nothing about now.
 * @param {{ patienceMs: number, staleMs?: number }} opts
 */
export function createPersistenceTracker({ patienceMs, staleMs = 5 * 60 * 1000 }) {
  /** @type {Map<string, { since: number, last: number }>} */
  const runs = new Map();
  return {
    /** Record a failure at `now`; true once the run has lasted `patienceMs`. */
    failing(key, now) {
      const run = runs.get(key);
      if (!run || now - run.last > staleMs) {
        runs.set(key, { since: now, last: now });
        return patienceMs <= 0;
      }
      run.last = now;
      return now - run.since >= patienceMs;
    },
    ok(key) { runs.delete(key); },
    clear() { runs.clear(); },
  };
}

/**
 * Wrap whatever a provider call threw as an AiCallError (idempotent).
 * @param {unknown} error
 * @param {{ signal?: AbortSignal|null }} [opts]
 * @returns {AiCallError}
 */
export function toAiCallError(error, { signal = null } = {}) {
  if (error instanceof AiCallError) return error;
  const name = (error && typeof error === 'object' && 'name' in error) ? String(error.name || '') : '';
  const message = (error && typeof error === 'object' && 'message' in error) ? String(error.message || '') : String(error ?? '');
  if (name === 'AbortError' || signal?.aborted) return new AiCallError(message || 'aborted', { kind: 'aborted', cause: error });
  if (name === 'TypeError' || NETWORK_MESSAGE_RE.test(message)) return new AiCallError(message || 'network error', { kind: 'network', cause: error });
  return new AiCallError(message || 'unknown error', { kind: 'unknown', cause: error });
}
