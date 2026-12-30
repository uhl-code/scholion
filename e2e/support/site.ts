// The app at an address of its own that can lose its network and get a newer version, for the tests
// of offline use and updates (e2e/offline.spec.ts, e2e/updates.spec.ts). It hands every request on to
// `vite preview`, so the answers are those of the deployment, and stops for good when it goes offline:
// Playwright's own offline switch does not reach service workers in every engine.
import { createHash } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Locator, Page } from '@playwright/test';
import { listedIn, withList } from './service-worker.ts';

interface Answer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
}

function ask(origin: string, path: string, method: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    httpRequest(new URL(path, origin), { method }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('error', reject);
      response.on('end', () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(parts),
        });
      });
    })
      .on('error', reject)
      .end();
  });
}

/** The body may have changed, and then neither the length nor the tag of the original fits. */
const LEFT_OUT = ['content-length', 'etag', 'connection'];
/**
 * With it Playwright's WebKit warns by itself about every second document of a tab
 * (docs/tech/quality.md#end-to-end-tests), and the tests here reload.
 */
const LEFT_OUT_IN_WEBKIT = [...LEFT_OUT, 'cross-origin-opener-policy'];

const integrity = (content: string | Buffer): string =>
  `sha256-${createHash('sha256').update(content).digest('base64')}`;

/** A newer version, made from the build: another page and, if asked for, a file that is gone. */
interface Release {
  readonly page: Buffer;
  readonly serviceWorker: Buffer;
  readonly gone: string | undefined;
}

export interface Site {
  readonly origin: string;
  /** What the browser has asked for since the last `forget`, as paths. */
  readonly requests: readonly string[];
  readonly forget: () => void;
  /** From now on nobody answers here. */
  readonly goOffline: () => Promise<void>;
  /** From now on this file arrives with other content than in the build. */
  readonly corrupt: (path: string) => void;
  /** From now on this file does not arrive before the function that comes back is called. */
  readonly hold: (path: string) => () => void;
  /**
   * Puts a newer version here, whose page says so (`versionOf`). `gone`, a file of the version
   * before, has another name there, as after a change of its content. `isBroken`: the app does not
   * start from its page.
   */
  readonly deploy: (
    version: string,
    changes?: { readonly gone?: string; readonly isBroken?: boolean },
  ) => Promise<void>;
}

/** The newer version that a page was made from; no such element in the page of the build itself. */
export const versionOf = (page: Page): Locator => page.locator('meta[name="e2e-version"]');

/** `name` with another hash, as the build would give it. */
const renamed = (name: string): string => name.replace(/-[\w-]{8}(?=\.\w+$)/, '-RENAMED0');

export async function startSite(
  build: string,
  browserName: string,
): Promise<Site & { stop: () => Promise<void> }> {
  const leftOut = browserName === 'webkit' ? LEFT_OUT_IN_WEBKIT : LEFT_OUT;
  const held = new Map<string, Promise<void>>();
  const requests: string[] = [];
  let release: Release | undefined;
  let corrupted: string | undefined;

  const answer = async (path: string, method: string): Promise<Answer> => {
    await held.get(path);
    if (release?.gone !== undefined) {
      if (path === release.gone) path = '/assets/no-such-file.js';
      else if (path === renamed(release.gone)) path = release.gone;
    }
    const original = await ask(build, path, method);
    if (path === corrupted) return { ...original, body: Buffer.from('something else') };
    if (release === undefined) return original;
    if (path === '/sw.js') return { ...original, body: release.serviceWorker };
    return path === '/' ? { ...original, body: release.page } : original;
  };

  const server = createServer((request, response) => {
    const path = request.url ?? '/';
    requests.push(path);
    answer(path, request.method ?? 'GET').then(
      ({ status, headers, body }) => {
        const kept = Object.entries(headers).filter(([name]) => !leftOut.includes(name));
        response.writeHead(status, Object.fromEntries(kept));
        response.end(body);
      },
      () => {
        response.destroy();
      },
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  let stopped: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    stopped ??= new Promise((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
    return stopped;
  };

  return {
    origin: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    requests,
    forget: () => {
      requests.length = 0;
    },
    goOffline: stop,
    corrupt: (path) => {
      corrupted = path;
    },
    hold: (path) => {
      let arrive = (): void => undefined;
      held.set(
        path,
        new Promise((resolve) => {
          arrive = resolve;
        }),
      );
      return arrive;
    },
    deploy: async (id, { gone, isBroken = false } = {}) => {
      const [page, serviceWorker] = await Promise.all(
        ['/', '/sw.js'].map(async (path) => (await ask(build, path, 'GET')).body.toString()),
      );
      if (page === undefined || serviceWorker === undefined) throw new Error('no build to change');
      let newer = page.replace('</head>', `<meta name="e2e-version" content="${id}"></head>`);
      if (isBroken) newer = newer.replaceAll('type="module"', 'type="text/none"');
      const { files } = listedIn(serviceWorker);
      const list = Object.entries({ ...files, '/': integrity(newer) }).map(
        ([path, hash]): [string, string] => [path === gone ? renamed(path) : path, hash],
      );
      release = {
        page: Buffer.from(newer),
        serviceWorker: Buffer.from(
          withList(serviceWorker, { id, files: Object.fromEntries(list) }),
        ),
        gone,
      };
    },
    stop,
  };
}
