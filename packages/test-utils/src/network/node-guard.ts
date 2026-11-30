// The network guard of test code that runs in Node (docs/tech/quality.md#no-live-network): unit,
// property and component tests (happy-dom runs in Node) and the Node side of Playwright specs.
// Every TCP and TLS client in Node opens its connection through net.Socket.prototype.connect —
// fetch and WebSocket (undici), http, https, http2, tls and net — so one wrapper there sees them
// all, and decides before any name is looked up. It catches mistakes, not deliberate evasion.
import { isIP, Socket } from 'node:net';
import { TLSSocket } from 'node:tls';
import { isLoopbackHost } from './loopback.ts';
import { createRequestLog, type WritableRequestLog } from './request-log.ts';

/** Error code of a stopped connection, for code that tells failures apart. */
export const NETWORK_GUARD_CODE = 'ERR_NETWORK_GUARD';

// Vitest loads every test file's modules afresh, but `net` is one per process (or worker thread),
// so the wrapper and its log live on the global object and are installed once.
const INSTALLED: unique symbol = Symbol.for('@scholion/test-utils/node-network-guard');

interface GuardHolder {
  [INSTALLED]?: WritableRequestLog;
}

type Connect = (this: Socket, ...args: unknown[]) => Socket;

type Target =
  | { readonly pipe: true; readonly path: string }
  | { readonly pipe: false; readonly host: string; readonly port: unknown };

/**
 * Installs the guard in this process, once, and returns its log, which the guard of happy-dom's
 * synchronous requests (happy-dom-guard.ts) shares. A connection to anything but loopback
 * (loopback.ts) is never opened: the socket fails with ERR_NETWORK_GUARD, as a refused
 * connection would, and the log notes it. Refuses to start when Node sends requests through a
 * proxy from the environment, because the guard would then see only the proxy.
 */
export function guardNodeNetwork(): WritableRequestLog {
  const holder = globalThis as GuardHolder;
  const installed = holder[INSTALLED];
  if (installed !== undefined) return installed;
  if (usesEnvProxy(process.env, process.execArgv)) {
    throw new Error(
      'The network guard of the tests cannot see through a proxy: Node sends requests to HTTP(S)_PROXY when NODE_USE_ENV_PROXY or --use-env-proxy is set, so the guard would only see the proxy. Unset both for test runs (docs/tech/quality.md#no-live-network).',
    );
  }

  const log = createRequestLog();
  const stop = (socket: Socket, request: string, later: boolean): Socket => {
    log.add(request);
    const error = Object.assign(
      new Error(
        `Blocked by the network guard of the tests: ${request} is not loopback (docs/tech/quality.md).`,
      ),
      { code: NETWORK_GUARD_CODE },
    );
    // Before connect() returns, stop on the next tick, as a refused connection would, so that
    // callers who set the socket up after connect() find it still open; once Node has looked up
    // the name, stop at once, because it connects right after the lookup event.
    if (later) {
      process.nextTick(() => {
        socket.destroy(error);
      });
    } else {
      socket.destroy(error);
    }
    return socket;
  };

  const prototype = Socket.prototype as unknown as { connect: Connect };
  const original = prototype.connect;
  prototype.connect = function guardedConnect(this: Socket, ...args: unknown[]): Socket {
    const target = targetOf(args);
    if (target.pipe) {
      if (isLocalPipe(target.path, process.platform)) return original.apply(this, args);
      return stop(this, `Node pipe ${target.path}`, true);
    }
    const kind = this instanceof TLSSocket ? 'TLS' : 'TCP';
    const where = `${isIP(target.host) === 6 ? `[${target.host}]` : target.host}:${String(target.port)}`;
    // Node passes the host to the resolver as written, brackets included.
    if (target.host.startsWith('[') || !isLoopbackHost(target.host)) {
      return stop(this, `Node ${kind} ${where}`, true);
    }
    if (isIP(target.host) === 0) {
      // `localhost` is resolved first — by dns.lookup, or by a lookup function of the caller's
      // (Playwright passes one) — and every address it yields must be loopback too. Node emits
      // `lookup` for each address before it connects, so destroying the socket here stops it.
      let stopped = false;
      this.on('lookup', (error: Error | null, address: unknown) => {
        if (stopped || error !== null || typeof address !== 'string' || isLoopbackHost(address)) {
          return;
        }
        stopped = true;
        stop(this, `Node ${kind} ${where} (resolved to ${address})`, false);
      });
    }
    return original.apply(this, args);
  };
  Object.defineProperty(holder, INSTALLED, { value: log });
  return log;
}

/**
 * Whether Node sends requests through the proxy in HTTP_PROXY or HTTPS_PROXY: with
 * NODE_USE_ENV_PROXY or --use-env-proxy (on the command line or in NODE_OPTIONS). Any value of
 * the variable but empty or 0 counts.
 */
export function usesEnvProxy(
  env: Readonly<Record<string, string | undefined>>,
  execArgv: readonly string[],
): boolean {
  const variable = env['NODE_USE_ENV_PROXY'];
  const options = (env['NODE_OPTIONS'] ?? '').split(/\s+/);
  return (
    (variable !== undefined && variable !== '' && variable !== '0') ||
    [...execArgv, ...options].includes('--use-env-proxy')
  );
}

/**
 * Unix sockets live on this machine. On Windows, only pipes named `\\.\pipe\…` or `\\?\pipe\…`
 * do: `\\server\pipe\…` and `\\?\UNC\server\…` open a pipe on another machine over SMB.
 */
export function isLocalPipe(path: string, platform: NodeJS.Platform): boolean {
  return platform !== 'win32' || /^\\\\[.?]\\pipe\\/i.test(path);
}

/** Where a connect call goes, read as Node's own normalizeArgs and lookupAndConnect read it. */
function targetOf(args: readonly unknown[]): Target {
  const [first, second] = args;
  // net.connect() and tls.connect() pass their arguments already normalised, as [options,
  // callback] marked with Node's internal symbol; any other array is itself the options object.
  const options: unknown = isNormalized(first) ? first[0] : first;
  if (typeof options === 'object' && options !== null) {
    const { path, host, port } = options as Record<string, unknown>;
    // Node takes any truthy path instead of a host: a Unix socket or a Windows named pipe.
    if (path) return { pipe: true, path: typeof path === 'string' ? path : `<${typeof path}>` };
    return { pipe: false, host: hostOf(host), port };
  }
  // connect(path) when the string is not a port number; connect(port[, host]) otherwise.
  if (typeof options === 'string' && !(Number(options) >= 0)) return { pipe: true, path: options };
  return {
    pipe: false,
    host: typeof second === 'string' ? hostOf(second) : 'localhost',
    port: options,
  };
}

function isNormalized(value: unknown): value is readonly unknown[] {
  return (
    Array.isArray(value) &&
    Object.getOwnPropertySymbols(value).some((symbol) => symbol.description === 'normalizedArgs')
  );
}

function hostOf(host: unknown): string {
  // Node connects to localhost when the host is missing or empty.
  if (host === undefined || host === null || host === '') return 'localhost';
  // Anything else that is not a string is no loopback spelling, so it is stopped.
  return typeof host === 'string' ? host : `<${typeof host}>`;
}
