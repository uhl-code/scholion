import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const CONFIG = fileURLToPath(new URL('../vite.config.ts', import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the pseudo-locales in a build', () => {
  // Loads the build's plugins, which on a busy machine takes longer than one test may.
  beforeAll(async () => {
    await resolveConfig({ configFile: CONFIG, logLevel: 'silent' }, 'build');
  }, 60_000);

  it.each([
    ['are offered unless told otherwise', undefined, 'true'],
    ['are left out of a build for the public', 'off', 'false'],
  ])('I18N-05 %s', async (_, value, expected) => {
    vi.stubEnv('SCHOLION_PSEUDO_LOCALES', value);
    const { define } = await resolveConfig({ configFile: CONFIG, logLevel: 'silent' }, 'build');
    expect(define?.['__PSEUDO_LOCALES__']).toBe(expected);
  });
});
