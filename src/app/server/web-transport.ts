// WebTransport (HTTP/3 over UDP) for Colyseus rooms (docs/networking.md). Colyseus's h3 transport
// would also serve matchmaking over HTTPS on its port: the game's own HTTP server does that, so
// this listener only accepts the WebTransport sessions and hands them to their rooms.
//
// The certificate is the server's own (WEBTRANSPORT_CERT and WEBTRANSPORT_KEY, PEM files, a
// Let's Encrypt one in production), or else one made at start for a few days, whose SHA-256
// fingerprint the browser is given to trust it (local runs and tests).
import { readFileSync } from 'node:fs';
import { H3Transport, generateWebTransportCertificate } from '@colyseus/h3-transport';
import { Http3Server } from '@fails-components/webtransport';

import type { WebTransportEndpoint } from '../../engine/net/game-connection.ts';

interface Certificate {
  cert: string;
  key: string;
  fingerprint?: number[];
}

/** The certificate from its files, or one made now (valid 10 days), trusted by its fingerprint. */
export async function webTransportCertificate(
  files: { cert?: string; key?: string } = {},
): Promise<Certificate> {
  if (files.cert && files.key)
    return { cert: readFileSync(files.cert, 'utf8'), key: readFileSync(files.key, 'utf8') };
  const made = await generateWebTransportCertificate([{ shortName: 'CN', value: 'localhost' }], {
    days: 10,
  });
  return {
    cert: made.cert,
    key: made.private,
    fingerprint: made.fingerprint.split(':').map((hex: string) => parseInt(hex, 16)),
  };
}

// The h3 transport's session handling (H3Client, connectClientToRoom), without its HTTPS server.
class SessionsOnly extends H3Transport {
  start(port: number, hostname: string, certificate: Certificate): void {
    const self = this as unknown as {
      h3Server: Http3Server;
      isListening: boolean;
      acceptIncomingSessions(): Promise<void>;
    };
    self.h3Server = new Http3Server({
      host: hostname,
      port,
      secret: crypto.randomUUID(),
      cert: certificate.cert,
      privKey: certificate.key,
      defaultDatagramsReadableMode: 'bytes',
    });
    self.h3Server.startServer();
    self.isListening = true;
    void self.acceptIncomingSessions();
  }
  override shutdown(): void {
    const self = this as unknown as { h3Server?: Http3Server; isListening: boolean };
    self.isListening = false;
    self.h3Server?.stopServer();
  }
}

/** Accepts WebTransport sessions on UDP `port` of `hostname`; `close` stops it. */
export function listenWebTransport(port: number, hostname: string, certificate: Certificate) {
  const transport = new SessionsOnly({} as ConstructorParameters<typeof H3Transport>[0]);
  transport.start(port, hostname, certificate);
  const endpoint: WebTransportEndpoint = {
    port,
    ...(certificate.fingerprint ? { fingerprint: certificate.fingerprint } : {}),
  };
  return { endpoint, close: () => transport.shutdown() };
}
