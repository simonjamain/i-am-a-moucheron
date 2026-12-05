// Serves the browser client: the Vite build in `dist/` (production), or Vite itself in
// middleware mode (`npm run dev`).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const DIST = new URL('../../../dist/', import.meta.url).pathname;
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

export type ServeClient = (
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
) => void;

/** Reads `dist/` once into memory; hashed files under `/assets/` are cached forever. */
function fromDist(): ServeClient {
  const files = new Map<string, Buffer>();
  const walk = (direction: string): void => {
    for (const name of readdirSync(direction)) {
      const file = join(direction, name);
      if (statSync(file).isDirectory()) walk(file);
      else files.set('/' + file.slice(DIST.length), readFileSync(file));
    }
  };
  if (existsSync(DIST)) walk(DIST);
  const index = files.get('/index.html')?.toString('utf8');
  return (request, response, path) => {
    const body = path === '/' || path === '/index.html' ? index : files.get(path);
    if (body === undefined) {
      response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      return void response.end(
        JSON.stringify({ error: index ? 'Introuvable.' : 'Client non construit.' }),
      );
    }
    response.writeHead(200, {
      'content-type': typeOf(path === '/' ? '/index.html' : path),
      'cache-control': path.startsWith('/assets/')
        ? 'public,max-age=31536000,immutable'
        : 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  };
}

/** Vite in middleware mode: modules compiled on request, hot reload on its own port. */
async function fromVite(): Promise<ServeClient> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { port: 24678 } },
    appType: 'custom',
  });
  return (request, response, path) => {
    if (path !== '/' && path !== '/index.html') return vite.middlewares(request, response);
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    vite
      .transformIndexHtml(path, html)
      .then((page) => {
        response.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' });
        response.end(page);
      })
      .catch((error: Error) => {
        response.writeHead(500);
        response.end(error.message);
      });
  };
}

export function clientAssets(dev: boolean): ServeClient {
  if (!dev) return fromDist();
  const ready = fromVite();
  return (request, response, path) => void ready.then((serve) => serve(request, response, path));
}
