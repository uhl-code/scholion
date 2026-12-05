import { afterEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://scholion-beta.example.workers.dev';

/** The configuration as Playwright loads it; it reads the address when it is imported. */
async function load(address: string | undefined): Promise<typeof import('./playwright.config.ts')> {
  vi.resetModules();
  vi.stubEnv('SCHOLION_DEPLOYMENT_URL', address);
  return import('./playwright.config.ts');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the configuration of the deployment test', () => {
  it('M00-15c its model is a fresh production preview on loopback only', async () => {
    const { default: config } = await load(ORIGIN);
    // docs/tech/security-privacy-legal.md#supply-chain: test servers never listen beyond loopback.
    const server = [config.webServer ?? []].flat();
    expect(server).toHaveLength(1);
    expect(server[0]).toMatchObject({ url: 'http://127.0.0.1:4392', reuseExistingServer: false });
    expect(server[0]?.command).toMatch(
      / vite preview --host 127\.0\.0\.1 --port 4392 --strictPort$/,
    );
  });

  it('M00-15c it tests only the deployment it is given, and never passes unnoticed', async () => {
    const { default: config } = await load(`${ORIGIN}/`);
    expect(config.use?.baseURL).toBe(ORIGIN);
    expect(config.use?.serviceWorkers).toBe('block');
    expect(config.forbidOnly).toBe(true);
    expect(config.retries).toBe(0);
    expect(
      config.projects?.map(({ name, use }) => [name, use?.browserName, use?.javaScriptEnabled]),
    ).toEqual([
      ['headers', undefined, undefined],
      // Browsers read Cloudflare's trace page only, without running any script.
      ['chromium', 'chromium', false],
      ['firefox', 'firefox', false],
    ]);
    await expect(load(undefined)).rejects.toThrow(/SCHOLION_DEPLOYMENT_URL/);
    await expect(load('http://scholion-beta.example.workers.dev')).rejects.toThrow(
      /SCHOLION_DEPLOYMENT_URL/,
    );
  });
});
