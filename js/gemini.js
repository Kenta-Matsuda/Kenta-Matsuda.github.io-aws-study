import { getApiKey } from './storage.js';
import { GEMINI_MODEL_CANDIDATES } from './config.js';
import { t } from './i18n.js';
import { classifyAiFailure, aiFailureMessageKey, isOnline, AiCallError, classifyHttpFailure, toAiCallError, createPersistenceTracker } from './aiErrors.js';

/**
 * Turn the last thrown error into a user-facing message.
 * Network drops (e.g. switching from mobile data to Wi-Fi mid-stream) surface as
 * a bare "Failed to fetch", so they get an actionable sentence instead (#169).
 * The message stays wrapped in `errors.generic` so existing failure detection
 * (which looks for that prefix) keeps working.
 */
function describeFailure(lastError) {
  const key = aiFailureMessageKey(classifyAiFailure(lastError, { online: isOnline() }));
  const msg = key ? t(key) : (lastError?.message ? String(lastError.message) : 'Unknown error');
  return t('errors.generic', { msg });
}

const DEFAULT_MODEL_CANDIDATES = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

function getModelCandidates() {
  const fromConfig = Array.isArray(GEMINI_MODEL_CANDIDATES) ? GEMINI_MODEL_CANDIDATES : null;
  const list = (fromConfig?.length ? fromConfig : DEFAULT_MODEL_CANDIDATES)
    .map((m) => String(m || '').trim())
    .map((m) => (m.startsWith('models/') ? m.slice('models/'.length) : m))
    .filter(Boolean);
  // De-dup while preserving order
  return Array.from(new Set(list));
}

/**
 * True when the given model id is in the Gemini 3 family
 * (e.g. "gemini-3.1-flash-lite", "gemini-3-flash-preview").
 */
export function isGemini3Model(model) {
  return /^gemini-3(\.|-|$)/i.test(String(model || '').trim());
}

/**
 * Returns the first configured Gemini 3 model id, or null.
 * Useful for routing to the Batch API which is only worth it
 * for the (slower / pricier) Gemini 3 family.
 */
export function getPreferredGemini3Model() {
  return getModelCandidates().find(isGemini3Model) || null;
}

async function readErrorMessage(response) {
  try {
    const data = await response.json();
    const msg = data?.error?.message;
    return msg ? String(msg) : null;
  } catch {
    return null;
  }
}

function buildUrl({ model, apiKey }) {
  const m = encodeURIComponent(String(model));
  return `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`;
}

function buildStreamUrl({ model, apiKey }) {
  const m = encodeURIComponent(String(model));
  // SSE stream
  return `https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse&key=${apiKey}`;
}

function extractTextFromCandidatePayload(payload) {
  if (!payload) return '';

  const candidate = Array.isArray(payload?.candidates) ? payload.candidates[0] : null;
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (p && typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('');
}

async function consumeSseText({ response, onTextDelta }) {
  if (!response?.body || typeof response.body.getReader !== 'function') {
    throw new Error(t('errors.streamingUnsupported'));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  let buffer = '';
  let accumulated = '';

  const flushEvent = (rawEvent) => {
    const lines = String(rawEvent || '')
      .replace(/\r\n/g, '\n')
      .split('\n');
    const dataLines = lines
      .map((l) => l.trimEnd())
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice('data:'.length).trimStart());
    if (!dataLines.length) return;
    const dataStr = dataLines.join('\n').trim();
    if (!dataStr || dataStr === '[DONE]') return;

    let parsed;
    try {
      parsed = JSON.parse(dataStr);
    } catch {
      return;
    }

    const payloads = Array.isArray(parsed) ? parsed : [parsed];
    for (const payload of payloads) {
      const text = extractTextFromCandidatePayload(payload);
      if (!text) continue;

      // The API may send full-so-far text or incremental chunks; normalize to delta.
      let delta = text;
      if (accumulated && text.startsWith(accumulated)) {
        delta = text.slice(accumulated.length);
        accumulated = text;
      } else {
        accumulated += text;
      }

      if (delta) onTextDelta?.(delta, accumulated);
    }
  };

  while (true) {
    // eslint-disable-next-line no-await-in-loop
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');

    // SSE events are separated by a blank line
    let sep;
    // eslint-disable-next-line no-cond-assign
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      flushEvent(rawEvent);
    }
  }

  // Flush remaining buffer if it ends without the final separator.
  if (buffer.trim()) flushEvent(buffer);

  return accumulated;
}

/**
 * Normalize the built-in tool list for the REST API.
 * Accepts e.g. [{ url_context: {} }] and drops anything falsy.
 */
function normalizeTools(tools) {
  if (!Array.isArray(tools)) return [];
  return tools.filter((tool) => tool && typeof tool === 'object');
}

/**
 * @param {Object} opts
 * @param {Array<Object>} [opts.tools] Built-in tools for grounding,
 *   e.g. `[{ url_context: {} }]`. Automatically dropped (and the request
 *   retried) when the selected model rejects them.
 */
export async function callGemini({ userPrompt, systemPrompt, onRequireApiKey, history, tools }) {
  const apiKey = getApiKey();
  if (!apiKey) {
    onRequireApiKey?.();
    return null;
  }

  // Build contents array: history (if any) + current user message
  const contents = [];
  if (Array.isArray(history)) {
    for (const msg of history) {
      const role = msg.role === 'assistant' ? 'model' : msg.role;
      contents.push({ role, parts: [{ text: msg.content }] });
    }
  }
  contents.push({ role: 'user', parts: [{ text: userPrompt }] });

  const requestedTools = normalizeTools(tools);
  const buildPayload = (withTools) => ({
    contents,
    systemInstruction: { parts: [{ text: systemPrompt }] },
    ...(withTools && requestedTools.length ? { tools: requestedTools } : {}),
  });

  const delays = [1000, 2000, 4000];

  const models = getModelCandidates();
  let lastError = null;

  for (const model of models) {
    const url = buildUrl({ model, apiKey });
    let useTools = requestedTools.length > 0;

    for (let i = 0; i < 3; i += 1) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPayload(useTools)),
        });

        if (!response.ok) {
          // 404 is often "model not found" or model not enabled for the API key.
          if (response.status === 404) {
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || `Server Error: 404 (model: ${model})`);
            break; // try next model
          }

          // A model or API revision that does not support the requested built-in
          // tools answers 400. Grounding is best-effort, so drop the tools and
          // retry instead of failing the whole request.
          if (response.status === 400 && useTools) {
            useTools = false;
            i -= 1; // the downgrade must not consume a retry attempt
            continue;
          }

          if (response.status === 400 || response.status === 401 || response.status === 403) {
            const detail = await readErrorMessage(response);
            throw new Error(
              detail || t('errors.invalidApiKey')
            );
          }

          if (response.status === 429) {
            // rate limit: retry
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || t('errors.rateLimited'));
            if (i === 2) throw lastError;
            await new Promise((r) => setTimeout(r, delays[i]));
            continue;
          }

          const detail = await readErrorMessage(response);
          lastError = new Error(detail || `Server Error: ${response.status}`);
          if (i === 2) throw lastError;
          await new Promise((r) => setTimeout(r, delays[i]));
          continue;
        }

        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || t('errors.noResponse');
      } catch (e) {
        lastError = e;
        if (i === 2) break;
        await new Promise((r) => setTimeout(r, delays[i]));
      }
    }
  }

  return describeFailure(lastError);
}

/**
 * @param {Object} opts
 * @param {Array<Object>} [opts.tools] Built-in tools for grounding,
 *   e.g. `[{ url_context: {} }]`. Automatically dropped (and the request
 *   retried) when the selected model rejects them.
 */
export async function callGeminiStream({
  userPrompt,
  systemPrompt,
  onRequireApiKey,
  onTextDelta,
  history,
  tools,
}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    onRequireApiKey?.();
    return null;
  }

  // Build contents array: history (if any) + current user message
  const contents = [];
  if (Array.isArray(history)) {
    for (const msg of history) {
      const role = msg.role === 'assistant' ? 'model' : msg.role;
      contents.push({ role, parts: [{ text: msg.content }] });
    }
  }
  contents.push({ role: 'user', parts: [{ text: userPrompt }] });

  const requestedTools = normalizeTools(tools);
  const buildPayload = (withTools) => ({
    contents,
    systemInstruction: { parts: [{ text: systemPrompt }] },
    ...(withTools && requestedTools.length ? { tools: requestedTools } : {}),
  });

  const delays = [1000, 2000, 4000];
  const models = getModelCandidates();
  let lastError = null;

  for (const model of models) {
    const url = buildStreamUrl({ model, apiKey });
    let useTools = requestedTools.length > 0;

    for (let i = 0; i < 3; i += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPayload(useTools)),
        });

        if (!response.ok) {
          if (response.status === 404) {
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || `Server Error: 404 (model: ${model})`);
            break;
          }

          // Tool-less retry: see callGemini for the rationale.
          if (response.status === 400 && useTools) {
            useTools = false;
            i -= 1;
            continue;
          }

          if (response.status === 400 || response.status === 401 || response.status === 403) {
            const detail = await readErrorMessage(response);
            throw new Error(
              detail || t('errors.invalidApiKey')
            );
          }

          if (response.status === 429) {
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || t('errors.rateLimited'));
            if (i === 2) throw lastError;
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, delays[i]));
            continue;
          }

          const detail = await readErrorMessage(response);
          lastError = new Error(detail || `Server Error: ${response.status}`);
          if (i === 2) throw lastError;
          // eslint-disable-next-line no-await-in-loop
          await new Promise((r) => setTimeout(r, delays[i]));
          continue;
        }

        // eslint-disable-next-line no-await-in-loop
        const finalText = await consumeSseText({ response, onTextDelta });
        return finalText || t('errors.noResponse');
      } catch (e) {
        lastError = e;
        if (i === 2) break;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, delays[i]));
      }
    }
  }

  return describeFailure(lastError);
}

// ─── Single-attempt call for the exam pipeline ──────────────
// callGemini / callGeminiStream above retry inside the call and answer with a
// sentence for the user. The exam pipeline runs several requests at once and
// lets ONE scheduler (js/aiScheduler.js) decide when to retry, so this variant
// makes exactly one attempt per model and throws a typed AiCallError.

/** How long a model is skipped after its daily quota ran out (the page rarely lives until the reset). */
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
/** Per-minute limits clear within a minute; 429s that outlast this are treated as an exhausted quota. */
const RATE_LIMIT_PATIENCE_MS = 90 * 1000;
/**
 * A model that keeps answering 5xx ("overloaded") for this long is rested and
 * the next candidate is used — what callGemini does after its three attempts.
 * Shorter than the scheduler's retries of one request, so the request that
 * finds the model still down moves on instead of failing.
 */
const SERVER_ERROR_PATIENCE_MS = 10 * 1000;
const SERVER_ERROR_COOLDOWN_MS = 2 * 60 * 1000;

const onceState = {
  /** The API key the entries below were learned with; another key starts from scratch. */
  apiKey: null,
  /** model → timestamp until which it is skipped (Infinity: not available for this key). */
  unavailableUntil: new Map(),
  /** Models that rejected `responseMimeType`; JSON mode is dropped for them. */
  jsonModeRejected: new Set(),
  rateLimits: createPersistenceTracker({ patienceMs: RATE_LIMIT_PATIENCE_MS }),
  serverErrors: createPersistenceTracker({ patienceMs: SERVER_ERROR_PATIENCE_MS }),
};

/** Forget what earlier calls learned about the models (done automatically when the API key changes). */
export function resetGeminiOnceState() {
  onceState.apiKey = null;
  onceState.unavailableUntil.clear();
  onceState.jsonModeRejected.clear();
  onceState.rateLimits.clear();
  onceState.serverErrors.clear();
}

function describeEmptyResponse(data) {
  const block = data?.promptFeedback?.blockReason;
  const finish = Array.isArray(data?.candidates) ? data.candidates[0]?.finishReason : null;
  const why = block ? `blockReason: ${block}` : (finish ? `finishReason: ${finish}` : 'no candidates');
  return `empty response (${why})`;
}

/**
 * One generateContent request, no retries.
 *
 * - `json: true` asks for `application/json` output, so the quiz / judge JSON
 *   contracts come back without code fences or prose. A model or API revision
 *   that rejects the setting (400) is called again without it — once, and the
 *   model is remembered.
 * - Model candidates are tried in order as in callGemini, but only moving on
 *   when a model cannot serve: 404 (not available for the key), an exhausted
 *   quota, or 5xx that keep coming. A per-minute 429 is thrown back so the
 *   scheduler can pause every in-flight request instead of spilling onto a
 *   different model.
 *
 * @param {{ userPrompt: string, systemPrompt?: string, json?: boolean, signal?: AbortSignal|null, now?: () => number }} opts
 * @returns {Promise<{ text: string, model: string }>}
 * @throws {AiCallError}
 */
export async function callGeminiOnce({ userPrompt, systemPrompt, json = false, signal = null, now = Date.now }) {
  const apiKey = getApiKey();
  if (!apiKey) throw new AiCallError(t('errors.apiKeyMissing'), { kind: 'auth' });
  // What was learned about the models (not available, out of quota) belongs to the key.
  if (onceState.apiKey !== apiKey) {
    resetGeminiOnceState();
    onceState.apiKey = apiKey;
  }

  const all = getModelCandidates();
  let models = all.filter((m) => (onceState.unavailableUntil.get(m) || 0) <= now());
  if (!models.length) {
    // Everything is marked unavailable: ask again rather than fail without a request.
    onceState.unavailableUntil.clear();
    models = all;
  }

  const contents = [{ role: 'user', parts: [{ text: String(userPrompt ?? '') }] }];
  let lastError = null;

  for (const model of models) {
    let useJson = Boolean(json) && !onceState.jsonModeRejected.has(model);
    let droppedJson = false;
    // At most two requests per model: with JSON mode, then without it.
    for (let pass = 0; pass < 2; pass += 1) {
      const payload = {
        contents,
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        ...(useJson ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
      };
      let response;
      try {
        // eslint-disable-next-line no-await-in-loop
        response = await fetch(buildUrl({ model, apiKey }), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          ...(signal ? { signal } : {}),
        });
      } catch (e) {
        throw toAiCallError(e, { signal });
      }

      if (response.ok) {
        onceState.rateLimits.ok(model);
        onceState.serverErrors.ok(model);
        // Only now is it known that JSON mode (and not the request) was the problem.
        if (droppedJson) onceState.jsonModeRejected.add(model);
        let data = null;
        try {
          // eslint-disable-next-line no-await-in-loop
          data = await response.json();
        } catch (e) {
          if (signal?.aborted) throw toAiCallError(e, { signal });
          throw new AiCallError('response body is not JSON', { kind: 'server', status: response.status, cause: e });
        }
        const text = extractTextFromCandidatePayload(data);
        if (!text.trim()) throw new AiCallError(describeEmptyResponse(data), { kind: 'empty', status: response.status });
        return { text, model };
      }

      let body = null;
      try {
        // eslint-disable-next-line no-await-in-loop
        body = await response.json();
      } catch { body = null; }
      const info = classifyHttpFailure({ status: response.status, body, headers: response.headers });
      const error = new AiCallError(info.message, { kind: info.kind, status: response.status, retryAfterMs: info.retryAfterMs });

      if (info.kind === 'bad-request' && useJson) {
        // Same best-effort downgrade as the built-in tools in callGemini.
        useJson = false;
        droppedJson = true;
        continue;
      }
      if (info.kind === 'not-found') {
        onceState.unavailableUntil.set(model, Infinity);
        lastError = error;
        break; // next model
      }
      if (info.kind === 'quota') {
        onceState.unavailableUntil.set(model, now() + QUOTA_COOLDOWN_MS);
        lastError = error;
        break; // the next model has its own quota
      }
      if (info.kind === 'rate-limit' && onceState.rateLimits.failing(model, now())) {
        // Not labelled as a daily quota, but it does not clear either.
        onceState.unavailableUntil.set(model, now() + QUOTA_COOLDOWN_MS);
        lastError = new AiCallError(info.message, { kind: 'quota', status: response.status });
        break;
      }
      if (info.kind === 'server' && onceState.serverErrors.failing(model, now())) {
        onceState.unavailableUntil.set(model, now() + SERVER_ERROR_COOLDOWN_MS);
        lastError = error;
        break; // the next model may be up
      }
      throw error;
    }
  }

  throw lastError || new AiCallError('no Gemini model is available', { kind: 'not-found' });
}
