// The network guard of the end-to-end tests (docs/tech/quality.md#end-to-end-tests). Every test
// browser gets a proxy of its own, and only loopback bypasses it. The proxy is a trap: it refuses
// every request, so none reaches its destination, and it notes each one it receives. Unlike
// Playwright's routes it also sees redirect hops, workers, service workers, beacons, contexts a
// test opens itself, and the requests Playwright sends for a test (page.request, route.fetch).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';

/** The refusal a page or worker receives, so that whoever debugs it learns why. */
const REFUSAL = 'Blocked by the network guard of the end-to-end tests (docs/tech/quality.md).';

/**
 * Hosts the browser reaches directly. Naming them also stops Playwright from adding Chromium's
 * `<-loopback>` rule, which would send the app's own loopback traffic into the trap.
 */
export const LOOPBACK_BYPASS = 'localhost,127.0.0.1,[::1]';

export interface NetworkTrap {
  /** Proxy address for the browser and for Playwright's request contexts. */
  readonly server: string;
  /** Starts a test; what arrived since the previous test ended belongs to no test. */
  readonly beginTest: () => void;
  /** Ends a test and returns what arrived during it. */
  readonly endTest: () => string[];
  /** Stops the trap and returns what arrived outside any test, such as a beacon sent on close. */
  readonly close: () => Promise<string[]>;
}

export async function startNetworkTrap(): Promise<NetworkTrap> {
  let caught: string[] = [];
  const outsideTests: string[] = [];
  // A plain request through a proxy names its whole URL; the response is what the page gets. A
  // refusal, unlike a dropped connection, also keeps Firefox from retrying the same request.
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    caught.push(`${request.method ?? 'GET'} ${request.url ?? ''}`);
    response.writeHead(502, { 'content-type': 'text/plain', connection: 'close' }).end(REFUSAL);
  });
  // HTTPS and WebSockets ask the proxy for a tunnel (CONNECT host:port), which it never opens.
  const refuseTunnel = (request: IncomingMessage, socket: Duplex, kind: string): void => {
    caught.push(`${kind} ${request.url ?? ''}`);
    socket.end(`HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  server.on('connect', (request: IncomingMessage, socket: Duplex) => {
    refuseTunnel(request, socket, 'CONNECT');
  });
  server.on('upgrade', (request: IncomingMessage, socket: Duplex) => {
    refuseTunnel(request, socket, 'WebSocket');
  });
  // A connection dropped mid-request is the trap working, not an error.
  server.on('clientError', (_error, socket: Duplex) => {
    socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The network trap is not listening on TCP.');
  }

  const take = (): string[] => {
    const taken = caught;
    caught = [];
    return taken;
  };
  return {
    server: `http://127.0.0.1:${String(address.port)}`,
    beginTest: () => {
      outsideTests.push(...take());
    },
    endTest: take,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
      });
      return [...outsideTests, ...take()];
    },
  };
}

/** Failure message for requests the trap caught, a repeated one counted once; empty when none. */
export function networkReport(requests: readonly string[], when: string): string[] {
  if (requests.length === 0) return [];
  const counts = new Map<string, number>();
  for (const request of requests) counts.set(request, (counts.get(request) ?? 0) + 1);
  return [
    `Network guard: ${when}, ${String(requests.length)} request(s) went to an address outside loopback and were stopped. Tests use recorded responses (page.route(…).fulfill(…)), never the network (docs/tech/quality.md):`,
    ...[...counts].map(
      ([request, count]) => `  ${request}${count > 1 ? ` (${String(count)}×)` : ''}`,
    ),
  ];
}
