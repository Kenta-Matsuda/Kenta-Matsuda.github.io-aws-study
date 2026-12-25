import { getOpenAiApiKey } from './storage.js';
import { OPENAI_MODEL_CANDIDATES } from './config.js';
import { t } from './i18n.js';
import { classifyAiFailure, aiFailureMessageKey, isOnline, AiCallError, classifyHttpFailure, toAiCallError, createPersistenceTracker } from './aiErrors.js';

const DEFAULT_MODEL_CANDIDATES = ['gpt-5-mini', 'gpt-5'];

/**
 * Turn the last thrown error into a user-facing message.
 * Network drops surface as a bare "Failed to fetch", so they get an actionable
 * sentence instead (#169). Kept wrapped in `errors.generic` so existing failure
 * detection (which looks for that prefix) keeps working.
 */
function describeFailure(lastError) {
  const key = aiFailureMessageKey(classifyAiFailure(lastError, { online: isOnline() }));
  const msg = key ? t(key) : (lastError?.message ? String(lastError.message) : 'Unknown error');
  return t('errors.generic', { msg });
}

function getModelCandidates() {
  const fromConfig = Array.isArray(OPENAI_MODEL_CANDIDATES) ? OPENAI_MODEL_CANDIDATES : null;
  const list = (fromConfig?.length ? fromConfig : DEFAULT_MODEL_CANDIDATES)
    .map((m) => String(m || '').trim())
    .filter(Boolean);
  return Array.from(new Set(list));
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

/**
 * Non-streaming call to OpenAI Chat Completions API.
 */
export async function callOpenAi({ userPrompt, systemPrompt, onRequireApiKey, history }) {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    onRequireApiKey?.();
    return null;
  }

  const delays = [1000, 2000, 4000];
  const models = getModelCandidates();
  let lastError = null;

  // Build messages array: system + history (if any) + current user message
  const messages = [{ role: 'system', content: systemPrompt }];
  if (Array.isArray(history)) {
    for (const msg of history) {
      messages.push({ role: msg.role, content: msg.content });
    }
  }
  messages.push({ role: 'user', content: userPrompt });

  for (const model of models) {
    for (let i = 0; i < 3; i += 1) {
      try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.7,
          }),
        });

        if (!response.ok) {
          if (response.status === 404) {
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || `Model not found: ${model}`);
            break; // try next model
          }

          if (response.status === 401 || response.status === 403) {
            const detail = await readErrorMessage(response);
            throw new Error(
              detail || t('errors.invalidApiKey')
            );
          }

          if (response.status === 429) {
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
        return data.choices?.[0]?.message?.content || t('errors.noResponse');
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
 * Streaming call to OpenAI Chat Completions API.
 */
export async function callOpenAiStream({ userPrompt, systemPrompt, onRequireApiKey, onTextDelta, history }) {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    onRequireApiKey?.();
    return null;
  }

  const delays = [1000, 2000, 4000];
  const models = getModelCandidates();
  let lastError = null;

  // Build messages array: system + history (if any) + current user message
  const messages = [{ role: 'system', content: systemPrompt }];
  if (Array.isArray(history)) {
    for (const msg of history) {
      messages.push({ role: msg.role, content: msg.content });
    }
  }
  messages.push({ role: 'user', content: userPrompt });

  for (const model of models) {
    for (let i = 0; i < 3; i += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.7,
            stream: true,
          }),
        });

        if (!response.ok) {
          if (response.status === 404) {
            const detail = await readErrorMessage(response);
            lastError = new Error(detail || `Model not found: ${model}`);
            break;
          }

          if (response.status === 401 || response.status === 403) {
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
        const fullText = await consumeOpenAiSse({ response, onTextDelta });
        return fullText || t('errors.noResponse');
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
// Counterpart of callGeminiOnce (js/gemini.js): one attempt per model, typed
// AiCallError on failure; retries belong to the scheduler (js/aiScheduler.js).

/** As in js/gemini.js: a model that keeps answering 5xx this long is rested and the next candidate is used. */
const SERVER_ERROR_PATIENCE_MS = 10 * 1000;
const SERVER_ERROR_COOLDOWN_MS = 2 * 60 * 1000;

const onceState = {
  /** The API key the entries below were learned with; another key starts from scratch. */
  apiKey: null,
  /** model → timestamp until which it is skipped (Infinity: 404 for this key). */
  unavailableUntil: new Map(),
  /** Models that rejected a custom `temperature`. */
  noTemperature: new Set(),
  /** Models that rejected `response_format`. */
  noJsonMode: new Set(),
  serverErrors: createPersistenceTracker({ patienceMs: SERVER_ERROR_PATIENCE_MS }),
};

/** Forget what earlier calls learned about the models (done automatically when the API key changes). */
export function resetOpenAiOnceState() {
  onceState.apiKey = null;
  onceState.unavailableUntil.clear();
  onceState.noTemperature.clear();
  onceState.noJsonMode.clear();
  onceState.serverErrors.clear();
}

/**
 * One Chat Completions request, no retries.
 *
 * `json: true` asks for JSON mode (`response_format: json_object`; the prompts
 * of the pipeline all mention JSON, which that mode requires). Optional
 * parameters a model rejects with a 400 — JSON mode, or a custom temperature on
 * reasoning models — are dropped and the request is sent again; the model is
 * remembered once the plainer request went through.
 *
 * @param {{ userPrompt: string, systemPrompt?: string, json?: boolean, signal?: AbortSignal|null, now?: () => number }} opts
 * @returns {Promise<{ text: string, model: string }>}
 * @throws {AiCallError}
 */
export async function callOpenAiOnce({ userPrompt, systemPrompt, json = false, signal = null, now = Date.now }) {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) throw new AiCallError(t('errors.apiKeyMissing'), { kind: 'auth' });
  if (onceState.apiKey !== apiKey) {
    resetOpenAiOnceState();
    onceState.apiKey = apiKey;
  }

  const all = getModelCandidates();
  let models = all.filter((m) => (onceState.unavailableUntil.get(m) || 0) <= now());
  if (!models.length) {
    onceState.unavailableUntil.clear();
    models = all;
  }

  const messages = [
    ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
    { role: 'user', content: String(userPrompt ?? '') },
  ];
  let lastError = null;

  for (const model of models) {
    let useTemperature = !onceState.noTemperature.has(model);
    let useJson = Boolean(json) && !onceState.noJsonMode.has(model);
    const dropped = { temperature: false, json: false };
    // At most three requests per model: as asked, then with each optional parameter dropped.
    for (let pass = 0; pass < 3; pass += 1) {
      let response;
      try {
        // eslint-disable-next-line no-await-in-loop
        response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model,
            messages,
            ...(useTemperature ? { temperature: 0.7 } : {}),
            ...(useJson ? { response_format: { type: 'json_object' } } : {}),
          }),
          ...(signal ? { signal } : {}),
        });
      } catch (e) {
        throw toAiCallError(e, { signal });
      }

      if (response.ok) {
        onceState.serverErrors.ok(model);
        if (dropped.temperature) onceState.noTemperature.add(model);
        if (dropped.json) onceState.noJsonMode.add(model);
        let data = null;
        try {
          // eslint-disable-next-line no-await-in-loop
          data = await response.json();
        } catch (e) {
          if (signal?.aborted) throw toAiCallError(e, { signal });
          throw new AiCallError('response body is not JSON', { kind: 'server', status: response.status, cause: e });
        }
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== 'string' || !text.trim()) {
          throw new AiCallError(`empty response (finish_reason: ${data?.choices?.[0]?.finish_reason || 'unknown'})`, { kind: 'empty', status: response.status });
        }
        return { text, model };
      }

      let body = null;
      try {
        // eslint-disable-next-line no-await-in-loop
        body = await response.json();
      } catch { body = null; }
      const info = classifyHttpFailure({ status: response.status, body, headers: response.headers });
      const error = new AiCallError(info.message, { kind: info.kind, status: response.status, retryAfterMs: info.retryAfterMs });

      if (info.kind === 'bad-request' && (useTemperature || useJson)) {
        const said = info.message.toLowerCase();
        if (useTemperature && said.includes('temperature')) {
          useTemperature = false;
          dropped.temperature = true;
        } else if (useJson && /response_format|json/.test(said)) {
          useJson = false;
          dropped.json = true;
        } else {
          // The message names neither: send the plainest request once.
          if (useTemperature) dropped.temperature = true;
          if (useJson) dropped.json = true;
          useTemperature = false;
          useJson = false;
        }
        continue;
      }
      if (info.kind === 'not-found') {
        onceState.unavailableUntil.set(model, Infinity);
        lastError = error;
        break; // next model
      }
      if (info.kind === 'server' && onceState.serverErrors.failing(model, now())) {
        onceState.unavailableUntil.set(model, now() + SERVER_ERROR_COOLDOWN_MS);
        lastError = error;
        break; // the next model may be up
      }
      throw error;
    }
  }

  throw lastError || new AiCallError('no OpenAI model is available', { kind: 'not-found' });
}

async function consumeOpenAiSse({ response, onTextDelta }) {
  if (!response?.body || typeof response.body.getReader !== 'function') {
    throw new Error(t('errors.streamingUnsupported'));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  let buffer = '';
  let accumulated = '';

  while (true) {
    // eslint-disable-next-line no-await-in-loop
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');

    const lines = buffer.split('\n');
    // Keep the last (possibly incomplete) line in the buffer
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':')) continue; // comment or empty
      if (!trimmed.startsWith('data:')) continue;

      const dataStr = trimmed.slice('data:'.length).trim();
      if (dataStr === '[DONE]') continue;

      let parsed;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        continue;
      }

      const delta = parsed.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta) {
        accumulated += delta;
        onTextDelta?.(delta, accumulated);
      }
    }
  }

  // Flush remaining buffer
  if (buffer.trim()) {
    const trimmed = buffer.trim();
    if (trimmed.startsWith('data:')) {
      const dataStr = trimmed.slice('data:'.length).trim();
      if (dataStr && dataStr !== '[DONE]') {
        try {
          const parsed = JSON.parse(dataStr);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta) {
            accumulated += delta;
            onTextDelta?.(delta, accumulated);
          }
        } catch {
          // ignore
        }
      }
    }
  }

  return accumulated;
}
