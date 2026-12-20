// The built client is served compressed in the encoding a browser accepts, and whole otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { encodingFor, fromDirectory } from './client-assets.ts';

const SCRIPT = 'export const MODEL = "' + 'moucheron '.repeat(2000) + '";';
const PICTURE = Buffer.alloc(4096, 7);

async function withServer(run) {
  const directory = mkdtempSync(join(tmpdir(), 'client-assets-')) + '/';
  mkdirSync(directory + 'assets');
  writeFileSync(directory + 'index.html', '<!doctype html><title>Jeu</title>');
  writeFileSync(directory + 'assets/client-abc.js', SCRIPT);
  writeFileSync(directory + 'assets/picture-abc.png', PICTURE);
  const serve = fromDirectory(directory);
  const server = http.createServer((request, response) => serve(request, response, request.url));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const get = (path, accepted, method = 'GET') =>
    new Promise((resolve, reject) => {
      http
        .request({ port: server.address().port, host: '127.0.0.1', path, method }, (response) => {
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('end', () =>
            resolve({ headers: response.headers, body: Buffer.concat(chunks) }),
          );
        })
        .setHeader('accept-encoding', accepted)
        .on('error', reject)
        .end();
    });
  try {
    await run(get);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true });
  }
}

test('a script is served in brotli, in gzip or whole, as the browser accepts', () =>
  withServer(async (get) => {
    const brotli = await get('/assets/client-abc.js', 'gzip, deflate, br, zstd');
    assert.equal(brotli.headers['content-encoding'], 'br');
    assert.equal(brotliDecompressSync(brotli.body).toString(), SCRIPT);
    assert.ok(brotli.body.length < SCRIPT.length / 10);
    assert.equal(Number(brotli.headers['content-length']), brotli.body.length);
    assert.equal(brotli.headers.vary, 'accept-encoding');
    assert.match(brotli.headers['cache-control'], /immutable/);

    const zipped = await get('/assets/client-abc.js', 'gzip, deflate');
    assert.equal(zipped.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(zipped.body).toString(), SCRIPT);

    const whole = await get('/assets/client-abc.js', 'identity');
    assert.equal(whole.headers['content-encoding'], undefined);
    assert.equal(whole.body.toString(), SCRIPT);

    // The second answer in an encoding is the first one, kept.
    const again = await get('/assets/client-abc.js', 'br');
    assert.deepEqual(again.body, brotli.body);

    const head = await get('/assets/client-abc.js', 'br', 'HEAD');
    assert.equal(head.body.length, 0);
    assert.equal(Number(head.headers['content-length']), brotli.body.length);
  }));

test('pictures and small files are served as they are', () =>
  withServer(async (get) => {
    const picture = await get('/assets/picture-abc.png', 'gzip, br');
    assert.equal(picture.headers['content-encoding'], undefined);
    assert.deepEqual(picture.body, PICTURE);
    const page = await get('/', 'gzip, br');
    assert.equal(page.headers['content-encoding'], undefined);
    assert.equal(page.headers['cache-control'], 'no-cache');
    assert.match(page.body.toString(), /<title>Jeu<\/title>/);
  }));

test('an encoding refused with q=0 is not used', () => {
  assert.equal(encodingFor('br;q=0, gzip', '/assets/client.js', 5000), 'gzip');
  assert.equal(encodingFor('br;q=0.5, gzip', '/assets/client.js', 5000), 'br');
  assert.equal(encodingFor('gzip;q=0', '/assets/client.js', 5000), null);
  assert.equal(encodingFor(undefined, '/assets/client.js', 5000), null);
});
