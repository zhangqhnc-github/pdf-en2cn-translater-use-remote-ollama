import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { loadOllamaConfig } from '../../server/config.js';
import { createOllamaAdapter } from '../../server/ollama.js';

let directory;
let configPath;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'pdf-ollama-config-'));
  configPath = join(directory, 'ollama.config.json');
});

afterEach(() => rmSync(directory, { recursive: true, force: true }));

test('uses the saved URL for model discovery and translation', async () => {
  writeFileSync(configPath, JSON.stringify({ baseUrl: ' http://192.0.2.6:11434/// ' }));
  const config = loadOllamaConfig({ env: {}, configPath });
  const urls = [];
  const adapter = createOllamaAdapter({
    ...config,
    fetchImpl: async url => {
      urls.push(url);
      if (url.endsWith('/api/tags')) return Response.json({
        models: [{ name: 'qwen-local', size: 1000, details: { format: 'gguf' } }],
      });
      if (url.endsWith('/api/show')) return Response.json({
        details: { format: 'gguf' }, model_info: { 'general.architecture': 'qwen' },
        capabilities: ['completion'],
      });
      return Response.json({ done: true, message: { content: '\u4f60\u597d' } });
    },
  });
  expect(await adapter.translate({ model: 'qwen-local', text: 'Hello' })).toBe('\u4f60\u597d');
  expect(urls).toEqual([
    'http://192.0.2.6:11434/api/tags',
    'http://192.0.2.6:11434/api/show',
    'http://192.0.2.6:11434/api/chat',
  ]);
});

test('environment override works without a configuration file', () => {
  expect(loadOllamaConfig({
    env: { OLLAMA_BASE_URL: 'https://ollama.example.test/proxy/' }, configPath,
  })).toEqual({ baseUrl: 'https://ollama.example.test/proxy' });
});

test('environment override takes precedence over the saved URL', () => {
  writeFileSync(configPath, JSON.stringify({ baseUrl: 'http://192.0.2.6:11434' }));
  expect(loadOllamaConfig({
    env: { OLLAMA_BASE_URL: 'http://192.0.2.7:11434' }, configPath,
  })).toEqual({ baseUrl: 'http://192.0.2.7:11434' });
});

test.each(['', '{broken json', '{}', 'null', '{"baseUrl": 11434}'])(
  'rejects invalid configuration rather than using a hard-coded host: %s', content => {
    writeFileSync(configPath, content);
    expect(() => loadOllamaConfig({ env: {}, configPath })).toThrow(/ollama.config.json|baseUrl/);
  },
);

test('reports a missing configuration file when there is no override', () => {
  expect(() => loadOllamaConfig({ env: {}, configPath })).toThrow(/ollama.config.json/);
});

test.each([
  'mac-mini-6.local:11434',
  'file:///etc/hosts',
  'http://user:password@192.0.2.6:11434',
  'http://192.0.2.6:11434/?key=secret',
  'http://192.0.2.6:11434/#fragment',
])('rejects invalid or ambiguous URL settings: %s', baseUrl => {
  expect(() => loadOllamaConfig({
    env: { OLLAMA_BASE_URL: baseUrl }, configPath,
  })).toThrow(/baseUrl/);
});
