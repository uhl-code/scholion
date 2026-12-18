import { describe, expect, it } from 'vitest';
import config from '../playwright.config.ts';

describe('the Playwright configuration', () => {
  it('M00-13a the e2e server is a fresh production preview on loopback only', () => {
    // docs/tech/security-privacy-legal.md#supply-chain: test servers never listen beyond loopback.
    const server = [config.webServer ?? []].flat();
    expect(server).toHaveLength(2);
    expect(server[0]).toMatchObject({ url: 'http://127.0.0.1:4390', reuseExistingServer: false });
    expect(server[0]?.command).toMatch(
      /^pnpm --dir \.\.\/apps\/web exec vite preview --host 127\.0\.0\.1 --port 4390 --strictPort$/,
    );
    expect(config.use?.baseURL).toBe('http://127.0.0.1:4390');
  });

  it('M00-11c the spike lab is a fresh production preview on loopback only, on a port of its own', () => {
    const lab = [config.webServer ?? []].flat()[1];
    expect(lab).toMatchObject({ url: 'http://127.0.0.1:4393', reuseExistingServer: false });
    expect(lab?.command).toMatch(
      /^pnpm --dir \.\.\/spikes\/lab exec vite preview --host 127\.0\.0\.1 --port 4393 --strictPort$/,
    );
  });

  it('M00-13a a focused or retried test never passes unnoticed', () => {
    expect(config.forbidOnly).toBe(true);
    expect(config.retries).toBe(0);
  });

  it('M00-13b screen comparisons allow no tolerance and never overwrite a baseline unasked', () => {
    // ADR-0015: the container renders the same pixels everywhere, so any difference beyond
    // Playwright's per-pixel colour threshold is a real change; baselines change only with
    // --update-snapshots on the command line.
    expect(config.expect?.toHaveScreenshot).toEqual({
      scale: 'css',
      animations: 'disabled',
      caret: 'hide',
    });
    expect(config.updateSnapshots).toBeUndefined();
    expect(config.snapshotPathTemplate).toBe(
      '{testDir}/{testFileDir}/__screenshots__/{testFileName}/{projectName}/{arg}{ext}',
    );
  });
});
