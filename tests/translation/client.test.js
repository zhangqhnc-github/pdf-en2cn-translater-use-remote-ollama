import { test, expect, vi, afterEach } from 'vitest';
import { translateChunk, listModels } from '../../src/translation/client.js';

afterEach(() => vi.unstubAllGlobals());
const chunk = { id: '2:0', sourcePage: 2, index: 0, text: 'Hello' };
test('sends text only to the same-origin API and retains source identity', async () => {
  let sent;
  vi.stubGlobal('fetch', async (url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return Response.json({ text: '\u4f60\u597d' });
  });
  expect(await translateChunk(chunk, { model: 'local-model' })).toEqual({ ...chunk, text: '\u4f60\u597d' });
  expect(sent).toEqual({ url: '/api/translate', body: { model: 'local-model', text: 'Hello' } });
});
test('rejects empty output and preserves retryability from API errors', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ text: ' ' }));
  await expect(translateChunk(chunk, { model: 'local-model' })).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  vi.stubGlobal('fetch', async () => Response.json({
    error: { code: 'TIMEOUT', message: 'Try again', retryable: true },
  }, { status: 504 }));
  await expect(translateChunk(chunk, { model: 'local-model' })).rejects.toMatchObject({ retryable: true });
});
test('validates discovery response before exposing models', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ models: [{ name: 'local-model' }] }));
  expect(await listModels()).toEqual([{ name: 'local-model' }]);
});
