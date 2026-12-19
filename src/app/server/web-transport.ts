// WebTransport (HTTP/3 over UDP) for Colyseus rooms (docs/networking.md). Colyseus's h3 transport
// would also serve matchmaking over HTTPS on its port: the game's own HTTP server does that, so
// this listener only accepts the WebTransport sessions and hands them to their rooms.
//
// The certificate is always the server's own: made at start, valid 10 days, and trusted by the
// browser through its SHA-256 fingerprint (`serverCertificateHashes`), which matchmaking hands
// out with each seat. Browsers only pin a certificate valid 14 days or less, so the listener
// makes a new one before the current one expires: no certificate file, no renewal outside.
import { H3Transport, generateWebTransportCertificate } from '@colyseus/h3-transport';
import { Http3Server, quicheLoaded } from '@fails-components/webtransport';

import type { WebTransportEndpoint } from '../../engine/net/game-connection.ts';

/** How long a made certificate is valid; browsers refuse to pin one valid over 14 days. */
const CERTIFICATE_DAYS = 10;
/** A certificate this old is replaced as soon as no WebTransport session is open. */
const RENEW_IDLE_MS = 24 * 60 * 60 * 1000;
/** A certificate this old is replaced even with sessions open: they reconnect, or fall back. */
const RENEW_FORCED_MS = 8 * 24 * 60 * 60 * 1000;
/** How often the listener checks its certificate's age. */
const RENEW_CHECK_MS = 10 * 60 * 1000;

interface Certificate {
  cert: string;
  key: string;
  fingerprint: number[];
  madeAt: number;
}

/** A certificate made now, valid CERTIFICATE_DAYS, trusted by its fingerprint. */
async function madeCertificate(): Promise<Certificate> {
  const made = await generateWebTransportCertificate([{ shortName: 'CN', value: 'localhost' }], {
    days: CERTIFICATE_DAYS,
  });
  return {
    cert: made.cert,
    key: made.private,
    fingerprint: made.fingerprint.split(':').map((hex: string) => parseInt(hex, 16)),
    madeAt: Date.now(),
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
  /** WebTransport sessions open now. */
  sessionCount(): number {
    return (this as unknown as { clients: unknown[] }).clients.length;
  }
  override shutdown(): void {
    const self = this as unknown as { h3Server?: Http3Server; isListening: boolean };
    self.isListening = false;
    self.h3Server?.stopServer();
  }
}

/**
 * Whether the native HTTP/3 library loads on this machine (its prebuilt binary needs glibc 2.38
 * or later). Its loader only logs a failure: importing the library again tells.
 */
async function http3Available(): Promise<boolean> {
  await quicheLoaded;
  // A name in a variable: the library's typings do not resolve through its exports.
  const http3Library = '@fails-components/webtransport-transport-http3-quiche';
  try {
    await import(http3Library);
    return true;
  } catch (error) {
    console.error('WebTransport unavailable, WebSocket only:', (error as Error).message);
    return false;
  }
}

/**
 * A session that closes before its first message (a tab closed or reloaded while joining, a
 * browser that gave up and fell back to WebSocket) rejects a read that @colyseus/h3-transport
 * never awaits (H3Client's initial message). Unhandled, that rejection would stop the whole
 * server and every room with it: it is logged and ignored; any other one still stops it.
 */
let sessionCloseGuarded = false;
function guardSessionClose(): void {
  if (sessionCloseGuarded) return;
  sessionCloseGuarded = true;
  process.on('unhandledRejection', (reason) => {
    const error = reason as Error | undefined;
    if (error?.name === 'WebTransportError' && error.message.startsWith('Session closed')) {
      console.warn('WebTransport session closed before joining');
      return;
    }
    throw reason;
  });
}

/**
 * Accepts WebTransport sessions on UDP `port` of `hostname`; `endpoint()` is what a seat tells the
 * browser (port and current fingerprint), `renew()` replaces the certificate now, `close` stops
 * it. Null when HTTP/3 cannot run here: players then join over WebSocket.
 */
export async function listenWebTransport(port: number, hostname: string) {
  if (!(await http3Available())) return null;
  guardSessionClose();
  let certificate = await madeCertificate();
  // The native server cannot swap its certificate: a new certificate means a new listener.
  let transport = new SessionsOnly({} as ConstructorParameters<typeof H3Transport>[0]);
  transport.start(port, hostname, certificate);
  const renew = async () => {
    const next = await madeCertificate();
    transport.shutdown();
    certificate = next;
    transport = new SessionsOnly({} as ConstructorParameters<typeof H3Transport>[0]);
    transport.start(port, hostname, certificate);
    console.log('WebTransport certificate renewed');
  };
  const renewal = setInterval(() => {
    const ageMs = Date.now() - certificate.madeAt;
    const idle = transport.sessionCount() === 0;
    if (ageMs >= RENEW_FORCED_MS || (idle && ageMs >= RENEW_IDLE_MS))
      renew().catch((error) => console.error('WebTransport renewal failed:', error));
  }, RENEW_CHECK_MS);
  renewal.unref();
  return {
    endpoint: (): WebTransportEndpoint => ({ port, fingerprint: certificate.fingerprint }),
    renew,
    close: () => {
      clearInterval(renewal);
      transport.shutdown();
    },
  };
}
