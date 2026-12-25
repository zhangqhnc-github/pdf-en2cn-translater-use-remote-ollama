import { test, expect } from 'vitest';
import { runJob } from '../../src/translation/runJob.js';
import { AppError } from '../../shared/contracts.js';

const chunks = [
  { id: '1:0', sourcePage: 1, index: 0, text: 'Hello' },
  { id: '2:0', sourcePage: 2, index: 0, text: 'Goodbye' },
];
test('returns translations in source order and reports completed progress', async () => {
  const progress = [];
  const result = await runJob({
    chunks, model: 'local-model', translate: async chunk => ({ ...chunk, text: `${chunk.sourcePage}` }),
    onProgress: value => progress.push(value.completedChunks),
  });
  expect(result.map(item => item.text)).toEqual(['1', '2']);
  expect(progress).toEqual([0, 1, 2]);
});
test('retains successful chunks for explicit retry without re-translating them', async () => {
  const completed = [];
  await expect(runJob({
    chunks, model: 'local-model',
    translate: async chunk => {
      if (chunk.sourcePage === 2) throw new AppError('INVALID_OUTPUT', 'Empty');
      return { ...chunk, text: '\u4f60\u597d' };
    }, onChunk: item => completed.push(item),
  })).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  expect(completed).toEqual([{ ...chunks[0], text: '\u4f60\u597d' }]);
  const result = await runJob({
    chunks, model: 'local-model', cachedTranslations: completed,
    translate: async chunk => {
      if (chunk.sourcePage === 1) throw new Error('Successful source was unnecessarily translated again');
      return { ...chunk, text: '\u518d\u89c1' };
    },
  });
  expect(result.map(item => item.text)).toEqual(['\u4f60\u597d', '\u518d\u89c1']);
});
test('retries a transient error exactly once, never permanent or truncated output', async () => {
  let attempts = 0;
  expect(await runJob({
    chunks: [chunks[0]], model: 'local-model',
    translate: async chunk => {
      if (attempts++ === 0) throw new AppError('TIMEOUT', 'Timeout', 504, true);
      return { ...chunk, text: 'translated' };
    },
  })).toEqual([{ ...chunks[0], text: 'translated' }]);
  let permanentAttempts = 0;
  await expect(runJob({
    chunks: [chunks[0]], model: 'local-model',
    translate: async () => {
      permanentAttempts++;
      throw new AppError('INVALID_OUTPUT', 'Truncated', 502, false);
    },
  })).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  expect(permanentAttempts).toBe(1);
});
test('aborts promptly even if a late upstream response ignores cancellation', async () => {
  const controller = new AbortController();
  let resolveTranslation;
  const pending = new Promise(resolve => { resolveTranslation = resolve; });
  const work = runJob({
    chunks, model: 'local-model', signal: controller.signal, translate: () => pending,
  });
  controller.abort();
  await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  resolveTranslation({ ...chunks[0], text: 'late' });
});
