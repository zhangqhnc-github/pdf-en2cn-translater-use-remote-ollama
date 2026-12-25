import { createApp } from '../../server/app.js';
import { createOllamaAdapter } from '../../server/ollama.js';
import { createFakeOllama } from './fakeOllama.js';

const fake = createFakeOllama().listen(14334, '127.0.0.1');
const server = createApp({
  ollama: createOllamaAdapter({ baseUrl: 'http://127.0.0.1:14334' }),
  allowedHosts: ['127.0.0.1:3101'],
  allowedOrigins: ['http://127.0.0.1:3101'],
  serveDist: true,
}).listen(3101, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
    fake.close();
    fake.closeAllConnections();
  });
}
