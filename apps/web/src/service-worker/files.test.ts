// What the service worker keeps and answers (PLT-01, PLT-05), against a cache storage in memory. The
// same in real browsers: e2e/offline.spec.ts and e2e/updates.spec.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Version } from './contract.ts';
import { answer, fileFor, keep, takeOver } from './files.ts';

const ORIGIN = 'https://app.example';

/** The parts of `Cache` and `CacheStorage` that the service worker uses; names in order of creation. */
class MemoryCaches {
  readonly stored = new Map<string, Map<string, Response>>();

  readonly open = (name: string) => {
    const entries = this.stored.get(name) ?? new Map<string, Response>();
    this.stored.set(name, entries);
    return Promise.resolve({
      match: (address: string) => Promise.resolve(entries.get(address)?.clone()),
      put: (address: string, response: Response) => {
        entries.set(address, response);
        return Promise.resolve();
      },
      keys: () => Promise.resolve([...entries.keys()]),
    });
  };
  readonly keys = () => Promise.resolve([...this.stored.keys()]);
  readonly delete = (name: string) => Promise.resolve(this.stored.delete(name));
  readonly match = (address: string) => {
    for (const entries of this.stored.values()) {
      const response = entries.get(address);
      if (response !== undefined) return Promise.resolve(response.clone());
    }
    return Promise.resolve(undefined);
  };

  /** This, as the browser's own. */
  get storage(): CacheStorage {
    return this as unknown as CacheStorage;
  }
  /** Names of the caches of versions. */
  get versions(): string[] {
    return [...this.stored.keys()].filter((name) => name.startsWith('app-'));
  }
}

const version = (id: string, ...addresses: string[]): Version => ({
  id,
  files: Object.fromEntries(['/', ...addresses].map((address) => [address, `sha256-${id}`])),
});

let caches = new MemoryCaches();
const network = vi.fn<typeof fetch>();
beforeEach(() => {
  caches = new MemoryCaches();
  network.mockImplementation((address) =>
    Promise.resolve(new Response(`network: ${typeof address === 'string' ? address : 'request'}`)),
  );
  vi.stubGlobal('fetch', network);
});
afterEach(() => {
  vi.unstubAllGlobals();
  network.mockReset();
});

const install = (of: Version) => keep(of, caches.storage);
const activate = (of: Version) => takeOver(of, caches.storage);

describe('keeping a version', () => {
  it('PLT-01 every file comes past the HTTP cache and with its hash', async () => {
    await install(version('1', '/assets/a-1.js', '/favicon.svg'));
    expect(network.mock.calls.map(([address]) => address).sort()).toEqual([
      '/',
      '/assets/a-1.js',
      '/favicon.svg',
    ]);
    for (const [, options] of network.mock.calls) {
      expect(options).toEqual({ cache: 'reload', integrity: 'sha256-1', priority: 'low' });
    }
    expect(caches.stored.get('app-1')?.size).toBe(3);
  });

  it('PLT-01 nothing comes from an earlier version, whose copies may be old or changed', async () => {
    await install(version('1', '/assets/font.woff2'));
    await (await caches.open('app-1')).put('/assets/font.woff2', new Response('changed'));
    await install(version('2', '/assets/font.woff2'));
    const kept = await (await caches.open('app-2')).match('/assets/font.woff2');
    expect(await kept?.text()).toBe('network: /assets/font.woff2');
  });

  it('PLT-05 it fails when its files are gone before all have arrived', async () => {
    network.mockImplementation(async (address) => {
      if (address === '/assets/a-1.js') await caches.delete('app-1');
      return new Response('');
    });
    await expect(install(version('1', '/assets/a-1.js'))).rejects.toThrow('gone');
  });

  it.each([
    ['is missing', () => new Response('', { status: 404 })],
    [
      'comes from another address',
      () => Object.defineProperty(new Response('login'), 'redirected', { value: true }),
    ],
  ])('PLT-01 no version comes into use when a file %s', async (_case, response) => {
    network.mockImplementation((address) =>
      Promise.resolve(address === '/assets/a-1.js' ? response() : new Response('')),
    );
    await expect(install(version('1', '/assets/a-1.js'))).rejects.toThrow('/assets/a-1.js');
    expect(caches.stored.get('app-1')?.has('/assets/a-1.js')).toBe(false);
  });
});

describe('a newer version', () => {
  it('PLT-05 the version before stays for pages that are still open, older ones go', async () => {
    for (const id of ['1', '2', '3']) {
      await install(version(id));
      await activate(version(id));
    }
    expect(caches.versions).toEqual(['app-2', 'app-3']);
  });

  it('PLT-05 a version that never came into use does not take the place of the one in use', async () => {
    await install(version('1'));
    await activate(version('1'));
    // Nobody pressed “reload” before the next version arrived.
    await install(version('2'));
    await install(version('3'));
    await activate(version('3'));
    expect(caches.versions).toEqual(['app-1', 'app-3']);
  });

  it('PLT-05 a newer version that is still being loaded keeps its files', async () => {
    await install(version('1'));
    await activate(version('1'));
    await install(version('2'));
    // The user takes the second one while the third is on its way.
    network.mockImplementation(async (address) => {
      if (address === '/') await activate(version('2'));
      return new Response('');
    });
    await install(version('3', '/favicon.svg'));
    expect(caches.versions).toEqual(['app-1', 'app-2', 'app-3']);
    expect(caches.stored.get('app-3')?.size).toBe(2);
  });

  it('PLT-05 what others keep in this browser stays', async () => {
    await caches.open('downloads');
    await install(version('1'));
    await activate(version('1'));
    expect([...caches.stored.keys()]).toContain('downloads');
  });

  it('PLT-05 a version that comes back after another one is whole again', async () => {
    for (const id of ['1', '2', '1']) {
      await install(version(id));
      await activate(version(id));
    }
    expect(caches.versions).toEqual(['app-1', 'app-2']);
  });
});

describe('answering', () => {
  const current = version('2', '/assets/a-2.js', '/third-party-notices.txt');
  const request = (path: string, mode: RequestMode = 'no-cors', method = 'GET') => ({
    url: path.startsWith('/') ? ORIGIN + path : path,
    mode,
    method,
  });

  it.each([
    ['/', '/'],
    ['/?from=icon', '/'],
    ['/project/p-1/sketch', '/'],
    ['/no/such/page', '/'],
    ['/third-party-notices.txt', '/third-party-notices.txt'],
    // Below /assets/ a missing file must not become a page.
    ['/assets/gone-1.js', '/assets/gone-1.js'],
    ['/cdn-cgi/trace', undefined],
    ['https://elsewhere.example/', undefined],
  ])('PLT-01 a visit to %s gets %s', (path, file) => {
    expect(fileFor(request(path, 'navigate'), ORIGIN, current)).toBe(file);
  });

  it.each([
    ['/assets/a-2.js', '/assets/a-2.js'],
    ['/third-party-notices.txt', '/third-party-notices.txt'],
    ['/unknown.json', undefined],
    ['/constructor', undefined],
    ['https://doi.org/10.1000/182', undefined],
  ])('PLT-01 a page that asks for %s gets %s', (path, file) => {
    expect(fileFor(request(path), ORIGIN, current)).toBe(file);
  });

  it('PLT-01 only questions are answered, nothing that sends data', () => {
    expect(fileFor(request('/', 'navigate', 'POST'), ORIGIN, current)).toBeUndefined();
  });

  it('PLT-05 its own file first, then the version before, then the network', async () => {
    await install(version('1', '/assets/old-1.js'));
    await activate(version('1', '/assets/old-1.js'));
    network.mockImplementation((address) =>
      Promise.resolve(new Response(`2: ${typeof address === 'string' ? address : 'request'}`)),
    );
    await install(current);
    await activate(current);
    network.mockClear();

    const asked = new Request(`${ORIGIN}/`);
    const text = async (address: string) =>
      (await answer(address, asked, current, caches.storage)).text();
    expect(await text('/')).toBe('2: /');
    expect(await text('/assets/old-1.js')).toBe('network: /assets/old-1.js');
    expect(network).not.toHaveBeenCalled();
    // Gone from here too: whatever the host says.
    expect(await text('/assets/gone.js')).toBe('2: request');
    expect(network).toHaveBeenCalledExactlyOnceWith(asked);
  });
});
