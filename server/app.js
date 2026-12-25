import express from 'express';
import path from 'node:path';
import { AppError } from '../shared/contracts.js';
import { requestPolicy, validateTranslation } from './requestPolicy.js';

export function createApp({
  ollama,
  allowedOrigins = ['http://127.0.0.1:5173', 'http://127.0.0.1:3001'],
  allowedHosts = ['127.0.0.1:3001', '127.0.0.1:5173'],
  serveDist = false,
}) {
  const app = express();
  let busy = false;
  app.disable('x-powered-by');
  app.use(requestPolicy({ allowedOrigins, allowedHosts }));
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    if (serveDist) res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    next();
  });
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', express.json({ limit: '64kb' }));
  app.get('/api/models', async (_req, res) => {
    res.json({ models: await ollama.listModels({ signal: AbortSignal.timeout(10000) }) });
  });
  app.post('/api/translate', async (req, res) => {
    validateTranslation(req);
    if (busy) throw new AppError('BUSY', 'Another local translation is running. Wait and retry.', 429);
    busy = true;
    const controller = new AbortController();
    const abort = () => { if (!res.writableEnded) controller.abort(); };
    req.on('aborted', abort);
    res.on('close', abort);
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]);
      const models = await ollama.listModels({ signal });
      if (!models.some(item => item.name === req.body.model)) throw new AppError('INVALID_MODEL', 'Select an installed local model.');
      const text = await ollama.translate({ ...req.body, signal });
      if (typeof text !== 'string' || !text.trim()) throw new AppError('INVALID_OUTPUT', 'Ollama returned no translation.', 502);
      if (!controller.signal.aborted) res.json({ text });
    } finally {
      req.off('aborted', abort);
      res.off('close', abort);
      busy = false;
    }
  });
  app.use('/api', (_req, _res, next) => next(new AppError('NOT_FOUND', 'Unknown API endpoint.', 404)));
  if (serveDist) {
    const dist = path.resolve('dist');
    app.use(express.static(dist));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use((error, _req, res, _next) => {
    const known = error instanceof AppError;
    const tooLarge = error.type === 'entity.too.large';
    const invalidJson = error.type === 'entity.parse.failed';
    res.status(known ? error.status : tooLarge ? 413 : invalidJson ? 400 : 500).json({
      error: {
        code: known ? error.code : tooLarge ? 'TOO_LARGE' : invalidJson ? 'INVALID_JSON' : 'INTERNAL',
        message: known ? error.message : tooLarge ? 'Request exceeds 64 KiB.' : invalidJson ? 'Invalid JSON request.' : 'The local service could not complete the request.',
        retryable: known && error.retryable,
      },
    });
  });
  return app;
}
