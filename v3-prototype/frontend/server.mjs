import { readFile } from 'node:fs/promises';
import { createServer, request as proxy } from 'node:http';

const port = Number(process.env.FINANCE_UI_PORT ?? 4173);
const apiPort = Number(process.env.FINANCE_API_PORT ?? 4100);
const assets = {
  '/': ['index.html', 'text/html'],
  '/styles.css': ['styles.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
};

createServer(async (request, response) => {
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host) ||
      request.headers['sec-fetch-site'] === 'cross-site') {
    response.writeHead(403).end();
    return;
  }
  const { pathname } = new URL(request.url, `http://127.0.0.1:${port}`);
  if (pathname.startsWith('/api/')) {
    const upstream = proxy({ host: '127.0.0.1', port: apiPort, path: request.url, method: request.method,
      headers: { 'content-type': request.headers['content-type'] ?? 'application/json' } }, incoming => {
      response.writeHead(incoming.statusCode, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      incoming.pipe(response);
    });
    upstream.on('error', () => response.writeHead(502, { 'content-type': 'application/json' }).end('{"error":"backend_unavailable"}'));
    request.pipe(upstream);
    return;
  }
  if (request.method !== 'GET' || !assets[pathname]) return response.writeHead(404).end();
  const [file, type] = assets[pathname];
  try {
    const body = await readFile(new URL(`./${file}`, import.meta.url));
    response.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'" });
    response.end(body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Frontend http://127.0.0.1:${port}`));
