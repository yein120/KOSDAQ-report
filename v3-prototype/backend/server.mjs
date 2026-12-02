import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { demo } from './demo.mjs';
import { createEngine } from './engine.mjs';
import { runGraph } from './graph.mjs';
import { RunError } from './market.mjs';
import { createStore } from './store.mjs';

async function loadEnvFile() {
  const candidates = [resolve('backend/.env'), resolve('.env')];
  for (const file of candidates) {
    try {
      const { readFile } = await import('node:fs/promises');
      const contents = await readFile(file, 'utf8');
      for (const line of contents.split(/\r?\n/)) {
        const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (!match || Object.hasOwn(process.env, match[1])) continue;
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

async function loadConfig() {
  const mode = process.env.FINANCE_MODE ?? 'live';
  if (mode === 'demo') return demo;
  if (mode !== 'live') throw new Error('FINANCE_MODE must be live or demo.');
  const configPath = resolve(process.env.FINANCE_CONFIG_MODULE ?? 'backend/opendart-config.mjs');
  const { default: supplied } = await import(pathToFileURL(configPath));
  if (!['themes', 'profiles'].every(key => Array.isArray(supplied?.options?.[key]))) throw new Error('Invalid team options.');
  return { ...supplied, mode: 'live', upstreamReady: typeof supplied.upstream === 'function' };
}

function send(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff' });
  response.end(JSON.stringify(data));
}

async function jsonBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) throw new RunError('input_error');
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > 4096) throw new RunError('input_error');
  }
  try { return JSON.parse(body); } catch { throw new RunError('input_error'); }
}

await loadEnvFile();
const port = Number(process.env.FINANCE_API_PORT ?? 4100);
const config = await loadConfig();
const store = createStore({ path: config.mode === 'live' ? config.dbPath : undefined, retention: config.retention });
const engine = createEngine(config, store, runGraph);
const server = createServer(async (request, response) => {
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host) ||
      request.headers['sec-fetch-site'] === 'cross-site' || request.headers.origin) return send(response, 403, { error: 'forbidden' });
  const { pathname } = new URL(request.url, `http://127.0.0.1:${port}`);
  try {
    if (request.method === 'GET' && pathname === '/api/health') return send(response, 200, { ok: true, workflow: 'LangGraph', ...engine.status });
    if (request.method === 'POST' && pathname === '/api/runs') {
      if (!engine.status.upstreamReady) return send(response, 503, { error: 'upstream_unavailable' });
      return send(response, 201, await engine.start(await jsonBody(request)));
    }
    const match = pathname.match(/^\/api\/runs\/([0-9a-f-]{36})(?:\/(events|resume))?$/);
    if (match) {
      const [, id, operation] = match;
      if (operation === 'resume' && request.method === 'POST') return send(response, 200, await engine.resume(id));
      if (request.method === 'GET') {
        const result = engine.read(id);
        if (operation === 'events') {
          const events = engine.trail(id);
          return send(response, result || events.length ? 200 : 404, result || events.length ? { events } : { error: 'not_found' });
        }
        if (result && !operation) return send(response, 200, result);
      }
    }
    return send(response, 404, { error: 'not_found' });
  } catch (error) {
    const code = error instanceof RunError ? error.code : 'internal_error';
    return send(response, { input_error: 400, not_found: 404, conflict: 409 }[code] ?? 500, { error: code });
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Backend http://127.0.0.1:${port} (${config.mode})`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => store.close()));
