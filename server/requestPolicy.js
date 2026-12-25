import { AppError, MAX_CHUNK_POINTS } from '../shared/contracts.js';

export function requestPolicy({ allowedOrigins, allowedHosts }) {
  return (req, _res, next) => {
    const origin = req.get('Origin');
    if (!allowedHosts.includes(req.get('Host')) ||
        (origin && !allowedOrigins.includes(origin)) ||
        (req.method !== 'GET' && !origin)) {
      return next(new AppError('FORBIDDEN', 'Only the local application may use this API.', 403));
    }
    next();
  };
}

export function validateTranslation(req) {
  const body = req.body;
  if (!req.is('application/json') || !body || Array.isArray(body) ||
      Object.keys(body).sort().join(',') !== 'model,text' ||
      typeof body.model !== 'string' || !body.model.trim() || body.model.length > 200 ||
      typeof body.text !== 'string' || !body.text.trim() ||
      [...body.text].length > MAX_CHUNK_POINTS) {
    throw new AppError('INVALID_INPUT', 'Choose a local model and send 1-2,000 characters of text.');
  }
}
