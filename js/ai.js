/**
 * AI provider façade.
 *
 * Decides whether to use Gemini or OpenAI based on the user's
 * stored preference and available API keys, then delegates to
 * the appropriate module.
 */

import { callGemini, callGeminiStream, callGeminiOnce, getPreferredGemini3Model } from './gemini.js';
import { callOpenAi, callOpenAiStream, callOpenAiOnce } from './openai.js';
import { callGeminiBatch, pollGeminiBatch, submitGeminiBatch } from './geminiBatch.js';
import { getAiProvider, getApiKey, getOpenAiApiKey } from './storage.js';
import { AiCallError } from './aiErrors.js';

/**
 * Determine which provider to actually use.
 * Falls back gracefully: if the preferred provider has no key, try the other.
 */
function resolveProvider() {
  const pref = getAiProvider(); // 'gemini' | 'openai'

  const hasGemini = Boolean(getApiKey());
  const hasOpenAi = Boolean(getOpenAiApiKey());

  if (pref === 'openai' && hasOpenAi) return 'openai';
  if (pref === 'gemini' && hasGemini) return 'gemini';

  // Preferred key missing → fall back to whichever is available
  if (hasOpenAi) return 'openai';
  if (hasGemini) return 'gemini';

  // Neither key set → return preference so the "require key" callback fires
  return pref || 'gemini';
}

/** The provider that will actually be used ('gemini' | 'openai'). */
export function getActiveProvider() {
  return resolveProvider();
}

export function getActiveProviderLabel() {
  const p = resolveProvider();
  return p === 'openai' ? 'OpenAI' : 'Gemini';
}

const BATCH_DISABLED_KEY = 'gemini_batch_unavailable';

/** Mark Batch API as unavailable for the current API key (persists). */
export function markAiBatchUnavailable() {
  try { localStorage.setItem(BATCH_DISABLED_KEY, '1'); } catch { /* ignore */ }
}

/** Clear the "batch unavailable" flag (e.g. when API key changes). */
export function clearAiBatchUnavailable() {
  try { localStorage.removeItem(BATCH_DISABLED_KEY); } catch { /* ignore */ }
}

function isBatchKnownUnavailable() {
  try { return localStorage.getItem(BATCH_DISABLED_KEY) === '1'; } catch { return false; }
}

/**
 * Returns true when the current provider/model combination
 * is eligible for the Gemini Batch API (Gemini provider + Gemini 3 model)
 * AND the Batch API hasn't already been observed to be unavailable.
 */
export function isAiBatchEligible() {
  if (isBatchKnownUnavailable()) return false;
  return resolveProvider() === 'gemini' && Boolean(getPreferredGemini3Model());
}

/**
 * Non-streaming AI call (provider-agnostic).
 * @param {Array<{role: string, content: string}>} [history] - conversation history for multi-turn chat
 * @param {Array<Object>} [tools] - Gemini built-in grounding tools (e.g. `[{ url_context: {} }]`).
 *   Ignored by the OpenAI provider, which has no equivalent wired up yet.
 */
export async function callAi({ userPrompt, systemPrompt, onRequireApiKey, history, tools }) {
  const provider = resolveProvider();

  if (provider === 'openai') {
    return callOpenAi({ userPrompt, systemPrompt, onRequireApiKey, history });
  }
  return callGemini({ userPrompt, systemPrompt, onRequireApiKey, history, tools });
}

/**
 * Streaming AI call (provider-agnostic).
 * @param {Array<{role: string, content: string}>} [history] - conversation history for multi-turn chat
 * @param {Array<Object>} [tools] - Gemini built-in grounding tools (e.g. `[{ url_context: {} }]`).
 *   Ignored by the OpenAI provider, which has no equivalent wired up yet.
 */
export async function callAiStream({ userPrompt, systemPrompt, onRequireApiKey, onTextDelta, history, tools }) {
  const provider = resolveProvider();

  if (provider === 'openai') {
    return callOpenAiStream({ userPrompt, systemPrompt, onRequireApiKey, onTextDelta, history });
  }
  return callGeminiStream({ userPrompt, systemPrompt, onRequireApiKey, onTextDelta, history, tools });
}

/**
 * How long one pipeline request may take before it is given up. `fetch` has no
 * timeout of its own, and a connection that stalls would otherwise hold its
 * slot for good: with questions generated behind the quiz, the learner would
 * simply never get the next one. Generous on purpose — a long question from a
 * thinking model can take a minute or more, and giving up on an answer that
 * was about to arrive wastes the request; a stalled slot only delays one
 * question while the other slots keep going.
 */
export const AI_CALL_TIMEOUT_MS = 180 * 1000;

/**
 * One AI request without retries, for the exam pipeline (provider-agnostic).
 *
 * Unlike callAi, a failure is THROWN as an AiCallError (js/aiErrors.js) that
 * says whether waiting helps, so the caller's scheduler (js/aiScheduler.js) can
 * pace several requests at once. `json` asks the provider for JSON output;
 * `signal` cancels the request. A request that gets no answer within
 * `timeoutMs` is cancelled and reported as a `network` failure (which the
 * scheduler retries) — not as `aborted`, which would mean the caller gave up.
 *
 * @param {{ userPrompt: string, systemPrompt?: string, json?: boolean, signal?: AbortSignal|null, timeoutMs?: number }} opts
 * @returns {Promise<{ text: string, model: string }>}
 */
export async function callAiOnce({ userPrompt, systemPrompt, json = false, signal = null, timeoutMs = AI_CALL_TIMEOUT_MS }) {
  if (signal?.aborted) throw new AiCallError('aborted', { kind: 'aborted' });
  // One signal for the provider call: fired by the caller's abort or by the timeout.
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const request = { userPrompt, systemPrompt, json, signal: controller.signal };
    return await (resolveProvider() === 'openai' ? callOpenAiOnce(request) : callGeminiOnce(request));
  } catch (err) {
    if (timedOut && !signal?.aborted) {
      throw new AiCallError(`no response within ${Math.round(timeoutMs / 1000)} s`, { kind: 'network', cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

/**
 * Batch AI call. Currently only supported for Gemini 3 family models
 * (which is when the Batch API gives the best cost/throughput tradeoff).
 *
 * Returns null when the active provider/model is not eligible for batching,
 * so callers can fall back to per-request calls.
 *
 * @param {Object} opts
 * @param {Array<{userPrompt:string,systemPrompt:string,history?:Array}>} opts.requests
 * @param {string} [opts.displayName]
 * @param {(info:{state:string,done:number,total:number,failed:number,pending:number})=>void} [opts.onProgress]
 * @param {(info:{name:string,model:string})=>void} [opts.onCreated] job created; persist `name` to resume later
 * @param {() => void} [opts.onRequireApiKey]
 * @param {() => boolean} [opts.shouldAbort]
 * @returns {Promise<{ texts:(string|null)[], errors:(string|null)[], model:string, name:string } | null>}
 */
export async function callAiBatch({
  requests,
  displayName,
  onProgress,
  onCreated,
  onRequireApiKey,
  shouldAbort,
}) {
  const provider = resolveProvider();
  if (provider !== 'gemini') return null;

  const model = getPreferredGemini3Model();
  if (!model) return null;

  const result = await callGeminiBatch({
    model,
    requests,
    displayName,
    onProgress,
    onCreated: onCreated ? ({ name }) => onCreated({ name, model }) : undefined,
    onRequireApiKey,
    shouldAbort,
  });
  if (!result) return null;
  return { ...result, model };
}

/**
 * Create a batch job without waiting for it (Gemini 3 only). The caller
 * persists the returned name and polls it with resumeAiBatch — the stages of
 * the exam job chain (js/examBatchChain.js) are run this way.
 *
 * @param {{ requests: Array<{userPrompt:string,systemPrompt:string}>, displayName?: string, model?: string }} opts
 * @returns {Promise<{ name: string, model: string } | null>} null when not eligible
 */
export async function submitAiBatch({ requests, displayName, model: preferred }) {
  if (resolveProvider() !== 'gemini') return null;
  const model = preferred || getPreferredGemini3Model();
  if (!model) return null;
  const name = await submitGeminiBatch({ model, requests, displayName });
  return { name, model };
}

/**
 * Resume polling a batch job created earlier (its name was persisted before the
 * page was closed). Gemini only; returns null for other providers.
 *
 * @param {{ jobName: string, total: number, model?: string, onProgress?: Function, shouldAbort?: () => boolean }} opts
 * @returns {Promise<{ texts:(string|null)[], errors:(string|null)[], model:string, name:string } | null>}
 */
export async function resumeAiBatch({ jobName, total, model, onProgress, shouldAbort }) {
  if (resolveProvider() !== 'gemini') return null;
  const result = await pollGeminiBatch({ name: jobName, total, onProgress, shouldAbort });
  return { ...result, model: model || getPreferredGemini3Model() || 'gemini-3', name: jobName };
}
