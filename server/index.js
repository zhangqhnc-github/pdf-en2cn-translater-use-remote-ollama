import { createApp } from './app.js';
import { createOllamaAdapter } from './ollama.js';

const app = createApp({
  ollama: createOllamaAdapter(),
  serveDist: process.argv.includes('--production'),
});
const server = app.listen(3001, '127.0.0.1', () => {
  console.log('Local PDF translator API: http://127.0.0.1:3001');
});
server.on('error', error => {
  console.error(`Cannot start local server: ${error.message}`);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
  });
}
