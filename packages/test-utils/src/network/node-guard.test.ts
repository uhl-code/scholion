// The guard is already installed by the setup file of this project (vitest/network-setup.ts). Each
// test here claims what it stopped with endTest(), so that the setup file finds nothing left.
import type { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, get, type Server } from 'node:http';
import { connect as connectHttp2 } from 'node:http2';
import { get as getHttps } from 'node:https';
import { connect, type LookupFunction, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { connect as connectTls } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { guardNodeNetwork, isLocalPipe, NETWORK_GUARD_CODE, usesEnvProxy } from './node-guard.ts';

/** TEST-NET-1 and the IPv6 documentation prefix never answer (RFC 5737, RFC 3849). */
const REMOTE = '192.0.2.1';
const REMOTE_V6 = '2001:db8::1';

const guard = guardNodeNetwork();

function codeOf(error: unknown): unknown {
  if (!(error instanceof Error)) return undefined;
  // fetch reports a failed connection as TypeError('fetch failed') with the socket's error as cause.
  const cause = error.cause instanceof Error ? error.cause : error;
  return (cause as NodeJS.ErrnoException).code;
}

function fetchCode(url: string): Promise<unknown> {
  return fetch(url).then(
    () => 'answered',
    (error: unknown) => codeOf(error),
  );
}

function errorCode(emitter: EventEmitter): Promise<unknown> {
  return new Promise((resolve) => {
    emitter.once('error', (error: unknown) => {
      resolve(codeOf(error));
    });
  });
}

describe('the network guard in Node', () => {
  const servers: Server[] = [];
  let folder = '';
  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((resolve) => {
            server.close(resolve);
          }),
      ),
    );
    if (folder !== '') rmSync(folder, { recursive: true, force: true });
    folder = '';
  });

  async function serve(where: string | { port: 0; host: string }): Promise<Server> {
    const server = createServer((_request, response) => {
      response.end('local');
    });
    servers.push(server);
    await new Promise<void>((resolve) => {
      if (typeof where === 'string') server.listen(where, resolve);
      else server.listen(where.port, where.host, resolve);
    });
    return server;
  }

  function portOf(server: Server): number {
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('Not on TCP.');
    return address.port;
  }

  it('M00-13d stops every Node client on its way to a remote address, before any lookup', async () => {
    const codes = [
      await fetchCode(`http://${REMOTE}/data.json`),
      // A name is never looked up: without the guard this would fail with ENOTFOUND instead.
      await fetchCode('https://example.invalid/'),
      await errorCode(get(`http://${REMOTE}/`)),
      await errorCode(getHttps(`https://${REMOTE}/`)),
      await errorCode(connectTls({ host: REMOTE, port: 443 })),
      await errorCode(connect(443, REMOTE_V6)),
      await errorCode(connectHttp2(`https://${REMOTE}`)),
      await new Promise((resolve) => {
        new WebSocket(`ws://${REMOTE}/socket`).addEventListener('error', () => {
          resolve(NETWORK_GUARD_CODE);
        });
      }),
    ];

    expect(codes).toEqual(Array.from({ length: 8 }, () => NETWORK_GUARD_CODE));
    expect(guard.endTest()).toEqual([
      'Node TCP 192.0.2.1:80',
      'Node TLS example.invalid:443',
      'Node TCP 192.0.2.1:80',
      'Node TLS 192.0.2.1:443',
      'Node TLS 192.0.2.1:443',
      'Node TCP [2001:db8::1]:443',
      'Node TLS 192.0.2.1:443',
      'Node TCP 192.0.2.1:80',
    ]);
  });

  it('M00-13d lets connections to loopback and to local sockets through', async () => {
    const port = portOf(await serve({ port: 0, host: '127.0.0.1' }));
    folder = mkdtempSync(path.join(tmpdir(), 'scholion-guard-'));
    const socketPath =
      process.platform === 'win32'
        ? `\\\\.\\pipe\\scholion-guard-${String(process.pid)}`
        : path.join(folder, 'guard.sock');
    await serve(socketPath);

    const viaSocket = await new Promise<string>((resolve, reject) => {
      get({ socketPath, path: '/' }, (response) => {
        response.setEncoding('utf8').on('data', resolve);
      }).on('error', reject);
    });

    expect(await (await fetch(`http://127.0.0.1:${String(port)}/`)).text()).toBe('local');
    expect(await (await fetch(`http://localhost:${String(port)}/`)).text()).toBe('local');
    expect(viaSocket).toBe('local');
    // Allowed, so it reaches the address: nothing listens on ::1 here, which refuses it.
    expect(await fetchCode(`http://[::1]:${String(port)}/`)).not.toBe(NETWORK_GUARD_CODE);
    expect(guard.endTest()).toEqual([]);
  });

  it('M00-13d localhost passes only to the loopback addresses it resolves to', async () => {
    const port = portOf(await serve({ port: 0, host: '127.0.0.1' }));
    // Playwright resolves names with a lookup function of its own; so could a test's DNS stub.
    const resolvingTo =
      (address: string): LookupFunction =>
      (_host, options, callback) => {
        if (options.all === true) callback(null, [{ address, family: 4 }]);
        else callback(null, address, 4);
      };
    const toLoopback = connect({ host: 'localhost', port, lookup: resolvingTo('127.0.0.1') });
    const connected = await new Promise((resolve, reject) => {
      toLoopback.once('connect', resolve).once('error', reject);
    });
    toLoopback.destroy();
    const toRemote = connect({ host: 'localhost', port, lookup: resolvingTo(REMOTE) });

    expect(connected).toBeUndefined();
    expect(await errorCode(toRemote)).toBe(NETWORK_GUARD_CODE);
    expect(guard.endTest()).toEqual([`Node TCP localhost:${String(port)} (resolved to ${REMOTE})`]);
  });

  it('M00-13d connect arguments are read as Node reads them', async () => {
    const socket = new Socket();
    // connect(port, callback) goes to localhost; a function is no host.
    const local = errorCode(socket.connect(1, () => undefined));
    // Node passes a bracketed host to the resolver as written, so it is not taken as ::1.
    const bracketed = errorCode(connect({ host: '[::1]', port: 1 }));
    // An array without Node's internal mark is itself the options object, whatever its first item.
    const crafted = Object.assign([{ path: '/tmp/scholion-guard.sock' }], {
      host: REMOTE,
      port: 80,
    });
    const array = errorCode(new Socket().connect(crafted as unknown as { port: number }));

    expect(await local).not.toBe(NETWORK_GUARD_CODE);
    expect(await bracketed).toBe(NETWORK_GUARD_CODE);
    expect(await array).toBe(NETWORK_GUARD_CODE);
    expect(guard.endTest()).toEqual(['Node TCP [::1]:1', 'Node TCP 192.0.2.1:80']);
  });

  it('M00-13d on Windows, only pipes on this machine are local', () => {
    expect(isLocalPipe('/run/user/1000/app.sock', 'linux')).toBe(true);
    expect(isLocalPipe('\\\\.\\pipe\\scholion', 'win32')).toBe(true);
    expect(isLocalPipe('\\\\?\\PIPE\\scholion', 'win32')).toBe(true);
    expect(isLocalPipe('\\\\server\\pipe\\scholion', 'win32')).toBe(false);
    expect(isLocalPipe('\\\\?\\UNC\\server\\pipe\\scholion', 'win32')).toBe(false);
    expect(isLocalPipe('scholion', 'win32')).toBe(false);
  });

  it('M00-13d the guard refuses to start when Node would send requests through a proxy', () => {
    expect(usesEnvProxy({}, [])).toBe(false);
    expect(usesEnvProxy({ NODE_USE_ENV_PROXY: '' }, [])).toBe(false);
    expect(usesEnvProxy({ NODE_USE_ENV_PROXY: '0' }, [])).toBe(false);
    expect(usesEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:3128' }, [])).toBe(false);
    expect(usesEnvProxy({ NODE_USE_ENV_PROXY: '1' }, [])).toBe(true);
    expect(usesEnvProxy({}, ['--use-env-proxy'])).toBe(true);
    expect(usesEnvProxy({ NODE_OPTIONS: '--max-old-space-size=4096 --use-env-proxy' }, [])).toBe(
      true,
    );
  });

  it('M00-13d the guard is installed once per process', () => {
    const wrapped = Reflect.get(Socket.prototype, 'connect') as unknown;

    expect(guardNodeNetwork()).toBe(guard);
    expect(Reflect.get(Socket.prototype, 'connect')).toBe(wrapped);
  });
});
