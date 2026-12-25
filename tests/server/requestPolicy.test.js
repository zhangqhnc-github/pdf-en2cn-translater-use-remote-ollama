import { test, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app.js';
import { AppError } from '../../shared/contracts.js';

test('translates a chunk using an installed local model', async () => {
  const ollama = {
    listModels: async () => [{ name: 'qwen-local' }],
    translate: async () => '\u4f60\u597d',
  };
  const app = createApp({ ollama });
  const response = await request(app).post('/api/translate')
    .set('Host', '127.0.0.1:3001')
    .set('Origin', 'http://127.0.0.1:5173')
    .send({ model: 'qwen-local', text: 'Hello' });
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ text: '\u4f60\u597d' });
});

const adapter = {
  listModels: async () => [{ name: 'qwen-local' }],
  translate: async () => '\u4f60\u597d',
};
function post(app, body = { model: 'qwen-local', text: 'Hello' }) {
  return request(app).post('/api/translate').set('Host', '127.0.0.1:3001')
    .set('Origin', 'http://127.0.0.1:5173').send(body);
}

test.each([
  ['evil.example:3001', 'http://127.0.0.1:5173'],
  ['127.0.0.1:3001', 'https://evil.example'],
  ['127.0.0.1:3001', 'null'],
])('rejects an untrusted host/origin %s %s', async (host, origin) => {
  const response = await request(createApp({ ollama: adapter })).post('/api/translate')
    .set('Host', host).set('Origin', origin).send({ model: 'qwen-local', text: 'Hello' });
  expect(response.status).toBe(403);
});

test('requires an origin for translation but permits loopback discovery', async () => {
  const app = createApp({ ollama: adapter });
  expect((await request(app).get('/api/models').set('Host', '127.0.0.1:3001')).body.models)
    .toEqual([{ name: 'qwen-local' }]);
  expect((await request(app).post('/api/translate').set('Host', '127.0.0.1:3001')
    .send({ model: 'qwen-local', text: 'Hello' })).status).toBe(403);
});

test.each([
  { model: 'unknown', text: 'Hello' },
  { model: 'qwen-local', text: '' },
  { model: 'qwen-local', text: 'a'.repeat(2001) },
  { model: 'qwen-local', text: 'Hello', url: 'https://evil.example' },
])('rejects invalid translation input without inference', async body => {
  const response = await post(createApp({ ollama: adapter }), body);
  expect(response.status).toBe(400);
});

test('bounds JSON bytes and requires JSON content type', async () => {
  const app = createApp({ ollama: adapter });
  expect((await post(app, { model: 'qwen-local', text: 'a'.repeat(70_000) })).status).toBe(413);
  expect((await request(app).post('/api/translate').set('Host', '127.0.0.1:3001')
    .set('Origin', 'http://127.0.0.1:5173').set('Content-Type', 'text/plain')
    .send('Hello')).status).toBe(400);
});

test('rejects concurrent inference and releases admission after failure', async () => {
  let release;
  const firstStarted = new Promise(resolve => { release = resolve; });
  let fail;
  let calls = 0;
  const app = createApp({ ollama: {
    ...adapter,
    translate: async () => {
      if (calls++ === 0) {
        release();
        return new Promise((_resolve, reject) => { fail = reject; });
      }
      return 'translated';
    },
  } });
  const first = post(app).then(response => response);
  await firstStarted;
  const second = await post(app);
  fail(new AppError('UPSTREAM', 'Unavailable', 502, true));
  expect(second.status).toBe(429);
  expect((await first).status).toBe(502);
  expect((await post(app)).status).toBe(200);
});
