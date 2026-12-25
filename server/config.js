import { readFileSync } from 'node:fs';

export function loadOllamaConfig({
  env = process.env,
  configPath = new URL('../ollama.config.json', import.meta.url),
} = {}) {
  let baseUrl = env.OLLAMA_BASE_URL;
  if (!baseUrl) {
    try {
      baseUrl = JSON.parse(readFileSync(configPath, 'utf8'))?.baseUrl;
    } catch {
      throw new Error('Cannot read ollama.config.json. Check that it exists and contains valid JSON, or set OLLAMA_BASE_URL.');
    }
  }
  try {
    if (typeof baseUrl !== 'string') throw new Error();
    const url = new URL(baseUrl.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash) throw new Error();
    return { baseUrl: url.href.replace(/\/+$/, '') };
  } catch {
    throw new Error('Invalid Ollama baseUrl. Set baseUrl in ollama.config.json or OLLAMA_BASE_URL to an HTTP(S) URL without credentials, query parameters, or a fragment.');
  }
}
