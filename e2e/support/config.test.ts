import { describe, expect, it } from 'vitest';
import config from '../playwright.config.ts';

describe('the Playwright configuration', () => {
  it('M00-13a the e2e server is a fresh production preview on loopback only', () => {
    // docs/tech/security-privacy-legal.md#supply-chain: test servers never listen beyond loopback.
    const server = [config.webServer ?? []].flat();
    expect(server).toHaveLength(1);
    expect(server[0]).toMatchObject({ url: 'http://127.0.0.1:4390', reuseExistingServer: false });
    expect(server[0]?.command).toMatch(
      / vite preview --host 127\.0\.0\.1 --port 4390 --strictPort$/,
    );
    expect(config.use?.baseURL).toBe('http://127.0.0.1:4390');
  });

  it('M00-13a a focused or retried test never passes unnoticed', () => {
    expect(config.forbidOnly).toBe(true);
    expect(config.retries).toBe(0);
  });
});
