// Serves the browser client: the Vite build in `dist/` (production), or Vite itself in
// middleware mode (`npm run dev`). Only the entry page is touched: it opts into UDP.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

<<<<<<< HEAD:src/app/server/client-assets.ts
const DIST = new URL('../../../dist/', import.meta.url).pathname;
=======
const DIST = new URL('../dist/', import.meta.url).pathname;
>>>>>>> origin/main:server/client-assets.ts
const UDP_FLAG = '<head><script>globalThis.MOUCHERON_UDP=true;</script>';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const typeOf = (path: string): string =>
  TYPES[path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream';

export type ServeClient = (req: IncomingMessage, res: ServerResponse, path: string) => void;

/** Reads `dist/` once into memory; hashed files under `/assets/` are cached forever. */
function fromDist(): ServeClient {
  const files = new Map<string, Buffer>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else files.set('/' + file.slice(DIST.length), readFileSync(file));
    }
  };
  if (existsSync(DIST)) walk(DIST);
  const index = files.get('/index.html')?.toString('utf8').replace('<head>', UDP_FLAG);
  return (req, res, path) => {
    const body = path === '/' || path === '/index.html' ? index : files.get(path);
    if (body === undefined) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      return void res.end(
        JSON.stringify({ error: index ? 'Introuvable.' : 'Client non construit.' }),
      );
    }
    res.writeHead(200, {
      'content-type': typeOf(path === '/' ? '/index.html' : path),
      'cache-control': path.startsWith('/assets/')
        ? 'public,max-age=31536000,immutable'
        : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

/** Vite in middleware mode: modules compiled on request, hot reload on its own port. */
async function fromVite(): Promise<ServeClient> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { port: 24678 } },
    appType: 'custom',
  });
  return (req, res, path) => {
    if (path !== '/' && path !== '/index.html') return vite.middlewares(req, res);
<<<<<<< HEAD:src/app/server/client-assets.ts
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
=======
    const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
>>>>>>> origin/main:server/client-assets.ts
    vite
      .transformIndexHtml(path, html.replace('<head>', UDP_FLAG))
      .then((page) => {
        res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' });
        res.end(page);
      })
      .catch((error: Error) => {
        res.writeHead(500);
        res.end(error.message);
      });
  };
}

export function clientAssets(dev: boolean): ServeClient {
  if (!dev) return fromDist();
  const ready = fromVite();
  return (req, res, path) => void ready.then((serve) => serve(req, res, path));
}
