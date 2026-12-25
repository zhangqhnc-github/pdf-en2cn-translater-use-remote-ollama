import http from 'node:http';

export function createFakeOllama() {
  return http.createServer(async (req, res) => {
    const send = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/api/tags') return send({
      models: ['qwen-local', 'other-local'].map(name => ({ name, size: 1000, details: { format: 'gguf' } })),
    });
    if (req.url === '/api/show') return send({
      details: { format: 'gguf' }, model_info: { 'general.architecture': 'qwen' }, capabilities: ['completion'],
    });
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    const text = payload.messages[1].content;
    if (text.includes('FAIL')) return send({ error: 'Unavailable' }, 503);
    if (text.includes('SLOW')) await new Promise(resolve => setTimeout(resolve, 3000));
    const sourcePage = text.match(/Source page (\d+)/)?.[1];
    const translation = text.includes('LONG')
      ? '\u4e2d\u6587\u7ffb\u8bd1'.repeat(1000)
      : text === 'Annual Report' ? '\u5e74\u5ea6\u62a5\u544a'
        : `\u4f60\u597d\uff0c\u4e16\u754c\u3002\u53d1\u7968\u603b\u989d\uff1a123.45 USD${sourcePage ? `\n\u6e90\u9875${sourcePage}` : ''}`;
    send({ done: true, done_reason: 'stop', message: { role: 'assistant', content: translation } });
  });
}
