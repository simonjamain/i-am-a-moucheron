// The WebTransport listener in its own process, as in production: sessions that close before
// joining do not stop it, and a renewed certificate is pinned by its new fingerprint while the
// old one no longer opens a session. (In the test runner's process, the library's ignored
// rejection would be reported as the test's own failure.)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';

const listenerProcess = `
import { WebTransport, quicheLoaded } from '@fails-components/webtransport';
import { listenWebTransport } from './src/app/server/web-transport.ts';
const PORT = 24461;
async function opens(fingerprint) {
  const session = new WebTransport('https://127.0.0.1:' + PORT + '/', {
    serverCertificateHashes: [{ algorithm: 'sha-256', value: new Uint8Array(fingerprint) }],
  });
  const closed = session.closed.catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 3000));
  const opened = await Promise.race([session.ready.then(() => true, () => false), timeout]);
  if (opened) {
    session.close();
    await closed;
  }
  return opened;
}
await quicheLoaded;
const listener = await listenWebTransport(PORT, '127.0.0.1');
const first = listener.endpoint().fingerprint;
const firstOpens = await opens(first);
await listener.renew();
const second = listener.endpoint().fingerprint;
const result = {
  firstOpens,
  renewed: first.join() !== second.join(),
  secondOpens: await opens(second),
  firstAfterRenewal: await opens(first),
};
await new Promise((resolve) => setTimeout(resolve, 500));
listener.close();
console.log(JSON.stringify(result));
process.exit(0);
`;

test('closed sessions keep the listener up; a renewed certificate is pinned anew', async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', listenerProcess],
    { cwd: new URL('../../../', import.meta.url), timeout: 60_000 },
  );
  assert.deepEqual(JSON.parse(stdout.trim().split('\n').pop()), {
    firstOpens: true,
    renewed: true,
    secondOpens: true,
    firstAfterRenewal: false,
  });
});
