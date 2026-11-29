import { describe, expect, it } from 'vitest';
import { chooseEngines, type Host } from './engines.ts';

const CACHYOS = 'NAME="CachyOS Linux"\nID=cachyos\nID_LIKE=arch\n';
const UBUNTU = 'NAME="Ubuntu"\nID=ubuntu\nID_LIKE=debian\nVERSION_ID="24.04"\n';
const MINT = 'NAME="Linux Mint"\nID=linuxmint\nID_LIKE="ubuntu debian"\n';
const DEBIAN = 'ID=debian\n';

function host(
  osRelease: string | undefined,
  env: Host['env'] = {},
  platform: Host['platform'] = 'linux',
): Host {
  return { env, platform, osRelease };
}

describe('the browser engines of this machine', () => {
  it('M00-13 CI runs all three engines, whatever the distribution', () => {
    expect(chooseEngines(host(CACHYOS, { CI: 'true' }))).toEqual({
      engines: ['chromium', 'firefox', 'webkit'],
    });
  });

  it('M00-13 Ubuntu, Debian and their derivatives run WebKit locally', () => {
    for (const osRelease of [UBUNTU, MINT, DEBIAN]) {
      expect(chooseEngines(host(osRelease)).engines).toContain('webkit');
    }
  });

  it('M00-13 macOS and Windows run WebKit locally', () => {
    expect(chooseEngines(host(undefined, {}, 'darwin')).engines).toContain('webkit');
    expect(chooseEngines(host(undefined, {}, 'win32')).engines).toContain('webkit');
  });

  it('M00-13 other Linux distributions leave WebKit out and say so', () => {
    for (const osRelease of [CACHYOS, undefined]) {
      const choice = chooseEngines(host(osRelease, { CI: 'false' }));
      expect(choice.engines).toEqual(['chromium', 'firefox']);
      expect(choice.notice).toMatch(/WebKit is left out.*runs in CI.*SCHOLION_WEBKIT=1/);
    }
  });

  it('M00-13 SCHOLION_WEBKIT forces WebKit in or out', () => {
    expect(chooseEngines(host(CACHYOS, { SCHOLION_WEBKIT: '1' })).engines).toContain('webkit');
    const off = chooseEngines(host(UBUNTU, { CI: 'true', SCHOLION_WEBKIT: '0' }));
    expect(off.engines).toEqual(['chromium', 'firefox']);
    expect(off.notice).toContain('SCHOLION_WEBKIT=0');
    expect(() => chooseEngines(host(UBUNTU, { SCHOLION_WEBKIT: 'yes' }))).toThrow(
      'SCHOLION_WEBKIT must be 0 or 1, not "yes".',
    );
  });
});
