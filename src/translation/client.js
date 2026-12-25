import { AppError } from '../../shared/contracts.js';

async function request(url, options, timeout) {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(timeout)])
    : AbortSignal.timeout(timeout);
  try {
    const response = await fetch(url, { ...options, signal });
    const data = await response.json();
    if (!response.ok) {
      throw new AppError(data.error?.code || 'API_ERROR',
        data.error?.message || 'Local service unavailable.', response.status,
        data.error?.retryable === true);
    }
    return data;
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason;
    if (error instanceof AppError) throw error;
    throw new AppError('CONNECTION', 'Cannot reach the local application service. Check that it is running.', 503, true);
  }
}

/** @returns {Promise<import('../../shared/contracts.js').Translation>} */
export async function translateChunk(chunk, { model, signal = undefined }) {
  const data = await request('/api/translate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, text: chunk.text }), signal,
  }, 190000);
  if (typeof data.text !== 'string' || !data.text.trim()) throw new AppError('INVALID_OUTPUT', 'Ollama returned no usable translation.', 502);
  return { ...chunk, text: data.text };
}

/** @returns {Promise<import('../../shared/contracts.js').Model[]>} */
export async function listModels({ signal = undefined } = {}) {
  const data = await request('/api/models', { signal }, 12000);
  if (!Array.isArray(data.models) || data.models.some(model => typeof model.name !== 'string' || !model.name)) {
    throw new AppError('INVALID_MODELS', 'The local service returned an invalid model list.', 502);
  }
  return data.models;
}
