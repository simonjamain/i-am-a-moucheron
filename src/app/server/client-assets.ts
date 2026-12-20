// Serves the browser client: the Vite build in `dist/` (production), or Vite itself in
// middleware mode (`npm run dev`).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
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

/** Files worth compressing: text and WebAssembly (images already are compressed). */
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.wasm', '.json', '.svg']);
/** Below this size a compressed answer saves nothing worth its header. */
const SMALLEST_COMPRESSED = 1024;
const compressBrotli = promisify(brotliCompress),
  compressGzip = promisify(gzip);
type Encoding = 'br' | 'gzip';

/** The encoding a request accepts for `path`, brotli first; null sends the file as it is. */
export function encodingFor(
  accepted: string | undefined,
  path: string,
  size: number,
): Encoding | null {
  if (!accepted || size < SMALLEST_COMPRESSED) return null;
  if (!COMPRESSIBLE.has(path.slice(path.lastIndexOf('.')))) return null;
  const accepts = (encoding: string): boolean =>
    accepted.split(',').some((entry) => {
      const [name, ...parameters] = entry.split(';').map((part) => part.trim().toLowerCase());
      return name === encoding && !parameters.some((parameter) => /^q=0(\.0*)?$/.test(parameter));
    });
  return accepts('br') ? 'br' : accepts('gzip') ? 'gzip' : null;
}

/**
 * Brotli quality 5: a second for the whole client, within a few percent of the slowest quality
 * (the models are base64 text, which no quality shrinks much further).
 */
const compress = (body: Buffer, encoding: Encoding): Promise<Buffer> =>
  encoding === 'br'
    ? compressBrotli(body, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 5,
          [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
        },
      })
    : compressGzip(body);

export type ServeClient = (
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
) => void;

/**
 * Reads `directory` once into memory; hashed files under `/assets/` are cached forever. A file
 * is compressed the first time a browser asks for it in an encoding, and that answer is kept.
 */
export function fromDirectory(directory: string): ServeClient {
  const files = new Map<string, Buffer>();
  const walk = (direction: string): void => {
    for (const name of readdirSync(direction)) {
      const file = join(direction, name);
      if (statSync(file).isDirectory()) walk(file);
      else files.set('/' + file.slice(directory.length), readFileSync(file));
    }
  };
  if (existsSync(directory)) walk(directory);
  const index = files.get('/index.html');
  const compressed = new Map<string, Promise<Buffer>>();
  return (request, response, path) => {
    const file = path === '/' ? '/index.html' : path;
    const body = files.get(file);
    if (body === undefined) {
      response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      return void response.end(
        JSON.stringify({ error: index ? 'Introuvable.' : 'Client non construit.' }),
      );
    }
    const send = (content: Buffer, encoding: Encoding | null): void => {
      response.writeHead(200, {
        'content-type': typeOf(file),
        'content-length': content.length,
        'cache-control': path.startsWith('/assets/')
          ? 'public,max-age=31536000,immutable'
          : 'no-cache',
        vary: 'accept-encoding',
        ...(encoding ? { 'content-encoding': encoding } : {}),
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    };
    const accepted = request.headers['accept-encoding'];
    const encoding = encodingFor(
      Array.isArray(accepted) ? accepted.join(',') : accepted,
      file,
      body.length,
    );
    if (!encoding) return send(body, null);
    const key = encoding + ' ' + file;
    let ready = compressed.get(key);
    if (!ready) compressed.set(key, (ready = compress(body, encoding)));
    // A file that does not compress goes out as it is, like one whose compression failed.
    ready.then(
      (smaller) => (smaller.length < body.length ? send(smaller, encoding) : send(body, null)),
      () => send(body, null),
    );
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
  if (!dev) return fromDirectory(DIST);
  const ready = fromVite();
  return (request, response, path) => void ready.then((serve) => serve(request, response, path));
}
