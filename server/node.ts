/** Serves the built page and the API from one plain Node process: `npm run build && npm start`. Needs no packages at run time. */
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { makeApi, readSettings } from './api.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };
/** The same safety headers the hosted site sends, read from the same place, so what works here works there. */
const everywhere = (JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] })
  .headers.find((h) => h.source === '/(.*)')!.headers;
const SAFE = Object.fromEntries(everywhere.map((h) => [h.key.toLowerCase(), h.value]));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

export function serve(env = process.env, root = dist) {
  const settings = readSettings(env);
  const api = makeApi(settings);

  const toRequest = (req: IncomingMessage, res: ServerResponse) => {
    const gone = new AbortController();
    res.on('close', () => { if (!res.writableFinished) gone.abort(); });
    return new Request(`http://localhost${req.url}`, {
      method: req.method, signal: gone.signal, headers: { 'content-length': req.headers['content-length'] ?? '0' },
      ...(req.method === 'POST' ? { body: Readable.toWeb(req) as ReadableStream, duplex: 'half' } : {}),
    } as RequestInit);
  };
  const send = async (from: Response, res: ServerResponse) => {
    res.writeHead(from.status, Object.fromEntries(from.headers));
    if (!from.body) return res.end();
    Readable.fromWeb(from.body as import('node:stream/web').ReadableStream).on('error', () => res.destroy()).pipe(res);
  };

  return createServer(async (req, res) => {
    const visitor = req.socket.remoteAddress ?? 'unknown';
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (path === '/api/health') return void await send(await api.health(), res);
      const call = ({ '/api/run': api.run, '/api/words': api.words, '/api/policy': api.policy } as Record<string, typeof api.run | undefined>)[path];
      if (call) {
        if (req.method !== 'POST') return void res.writeHead(405, { allow: 'POST' }).end();
        return void await send(await call(toRequest(req, res), visitor), res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
      const wanted = join(root, normalize(decodeURIComponent(path)));
      const isFile = wanted.startsWith(root) && await stat(wanted).then((s) => s.isFile(), () => false);
      // Every other address gets the page, which shows its own "not found".
      const file = isFile ? wanted : join(root, 'index.html');
      res.writeHead(isFile || path === '/' ? 200 : 404, {
        ...SAFE, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': path.startsWith('/assets/') && isFile ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      if (req.method === 'HEAD') return void res.end();
      createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8787);
  serve().listen(port, () => console.log(`Ferret is at http://localhost:${port}. ${readSettings(process.env).model ? `Model: ${readSettings(process.env).model!.name}.` : 'No model key, so plain search does the work.'}`));
}
