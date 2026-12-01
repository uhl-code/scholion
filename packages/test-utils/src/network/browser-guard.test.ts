import { get } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../engines.ts';
import {
  type BrowserNetworkGuard,
  type GuardCommandContext,
  startBrowserNetworkGuard,
} from './browser-guard.ts';
import { LOOPBACK_BYPASS } from './trap.ts';

let guard: BrowserNetworkGuard | undefined;
afterEach(async () => {
  await guard?.close();
  guard = undefined;
});

async function start(engines: readonly Engine[]): Promise<BrowserNetworkGuard> {
  guard = await startBrowserNetworkGuard(engines);
  return guard;
}

/** Vitest's command context, as far as the guard reads it. */
function page(engine: string, sessionId = 'session-1'): GuardCommandContext {
  return { sessionId, project: { config: { browser: { name: engine } } } };
}

/** Asks a trap for `url` as a browser would ask its proxy; the trap refuses it. */
function throughTrap(proxy: string, url: string): Promise<number | undefined> {
  const { hostname, port } = new URL(proxy);
  return new Promise((resolve, reject) => {
    get({ host: hostname, port, path: url }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
}

describe('the network guard of Vitest browser mode', () => {
  it('M00-13e each engine has a trap of its own, and a test learns what its engine stopped', async () => {
    const { proxyFor, commands } = await start(['chromium', 'firefox']);
    expect(proxyFor('chromium').bypass).toBe(LOOPBACK_BYPASS);
    expect(proxyFor('chromium').server).not.toBe(proxyFor('firefox').server);

    commands.networkGuardBeginTest(page('chromium'));
    commands.networkGuardBeginTest(page('firefox'));
    expect(await throughTrap(proxyFor('chromium').server, 'http://192.0.2.1/data.json')).toBe(502);

    expect(commands.networkGuardEndTest(page('chromium'))).toEqual([
      'GET http://192.0.2.1/data.json',
    ]);
    expect(commands.networkGuardEndTest(page('firefox'))).toEqual([]);
  });

  it('M00-13e what arrives between tests belongs to no test', async () => {
    const { proxyFor, commands } = await start(['chromium']);
    expect(await throughTrap(proxyFor('chromium').server, 'http://192.0.2.1/at-import')).toBe(502);
    commands.networkGuardBeginTest(page('chromium'));
    expect(commands.networkGuardEndTest(page('chromium'))).toEqual([]);
    expect(commands.networkGuardTakeOutsideTests(page('chromium'))).toEqual([
      'GET http://192.0.2.1/at-import',
    ]);
  });

  it('M00-13e a test that starts while another page of its engine is inside a test fails', async () => {
    const { commands } = await start(['chromium', 'firefox']);
    commands.networkGuardBeginTest(page('chromium', 'a'));
    // Concurrent tests of one file share a page; that is allowed.
    commands.networkGuardBeginTest(page('chromium', 'a'));
    expect(() => {
      commands.networkGuardBeginTest(page('chromium', 'b'));
    }).toThrow('Network guard: two test files ran in chromium at the same time');
    commands.networkGuardBeginTest(page('firefox', 'b'));

    commands.networkGuardEndTest(page('chromium', 'a'));
    expect(() => {
      commands.networkGuardBeginTest(page('chromium', 'b'));
    }).toThrow();
    commands.networkGuardEndTest(page('chromium', 'a'));
    expect(() => {
      commands.networkGuardBeginTest(page('chromium', 'b'));
    }).not.toThrow();
  });

  it('M00-13e a command from an engine without a trap fails', async () => {
    const { commands } = await start(['chromium']);
    expect(() => commands.networkGuardTakeOutsideTests(page('webkit'))).toThrow(
      'The network guard has no trap for the browser "webkit".',
    );
  });

  it('M00-13e closing the traps returns what arrived after the last test, by engine, once', async () => {
    const { proxyFor, close } = await start(['chromium', 'firefox']);
    expect(await throughTrap(proxyFor('firefox').server, 'http://192.0.2.1/beacon')).toBe(502);
    expect(await close()).toEqual(['firefox: GET http://192.0.2.1/beacon']);
    // Closing again changes nothing.
    expect(await close()).toEqual(['firefox: GET http://192.0.2.1/beacon']);
  });

  it('M00-13e every load of the configuration in one process gets the same traps, until they are closed', async () => {
    // Vitest loads the configuration again for the browser project, with a copy of this module;
    // the check after the run must close the traps the browsers use.
    const first = await start(['chromium']);
    vi.resetModules();
    const copy = await import('./browser-guard.ts');
    expect(copy.startBrowserNetworkGuard).not.toBe(startBrowserNetworkGuard);
    const second = await copy.startBrowserNetworkGuard(['chromium']);
    expect(second.proxyFor('chromium').server).toBe(first.proxyFor('chromium').server);

    expect(await throughTrap(first.proxyFor('chromium').server, 'http://192.0.2.1/late')).toBe(502);
    expect(await second.close()).toEqual(['chromium: GET http://192.0.2.1/late']);

    // A closed guard makes way for a new one, with new traps.
    const third = await start(['chromium']);
    expect(third.proxyFor('chromium').server).not.toBe(first.proxyFor('chromium').server);
  });

  it('M00-13e a second guard for other engines in the same process fails', async () => {
    await start(['chromium']);
    await expect(startBrowserNetworkGuard(['chromium', 'firefox'])).rejects.toThrow(
      'The network guard of the browsers already runs for chromium, not chromium,firefox.',
    );
  });
});
