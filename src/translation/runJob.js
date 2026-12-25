import { AppError } from '../../shared/contracts.js';
import { translateChunk } from './client.js';

function abortable(work, signal) {
  signal?.throwIfAborted();
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(work).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/**
 * @param {{chunks: import('../../shared/contracts.js').Chunk[], model: string, cachedTranslations?: import('../../shared/contracts.js').Translation[], translate?: typeof translateChunk, signal?: AbortSignal, onProgress?: (progress: import('../../shared/contracts.js').Progress) => void, onChunk?: (translation: import('../../shared/contracts.js').Translation) => void}} options
 */
export async function runJob({
  chunks, model, cachedTranslations = [], translate = translateChunk,
  signal, onProgress = () => {}, onChunk = () => {},
}) {
  const cached = new Map(cachedTranslations.map(item => [item.id, item]));
  const result = [];
  const progress = sourcePage => onProgress({
    phase: 'translating', sourcePage, completedChunks: result.length, totalChunks: chunks.length,
  });
  progress(chunks[0]?.sourcePage ?? null);
  for (const chunk of chunks) {
    signal?.throwIfAborted();
    let translated = cached.get(chunk.id);
    if (!translated) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          translated = await abortable(translate(chunk, { model, signal }), signal);
          signal?.throwIfAborted();
          if (!translated || translated.id !== chunk.id || translated.sourcePage !== chunk.sourcePage ||
              translated.index !== chunk.index || typeof translated.text !== 'string' || !translated.text.trim()) {
            throw new AppError('INVALID_OUTPUT', 'Invalid translation response.');
          }
          break;
        } catch (error) {
          if (signal?.aborted) throw signal.reason;
          if (!error.retryable || attempt === 1) throw error;
          await abortable(new Promise(resolve => setTimeout(resolve, 1000)), signal);
        }
      }
      onChunk(translated);
    }
    result.push(translated);
    progress(chunk.sourcePage);
  }
  return result;
}
