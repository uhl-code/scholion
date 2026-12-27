// What helps whoever checks a screen — the pseudo-locales and the pages below /dev/ — is in every build
// but one for the public (docs/tech/platforms-release.md#test-aids).
import { fileURLToPath } from 'node:url';
import { build, resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasTestAids } from './test-aids.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The scripts of a build. */
async function buildApp() {
  const result = await build({ root: ROOT, logLevel: 'silent', build: { write: false } });
  if (!('output' in result)) throw new Error('expected one build');
  return result.output.filter((file) => file.type === 'chunk');
}
type Chunk = Awaited<ReturnType<typeof buildApp>>[number];

const hasDevPage = (chunk: Chunk): boolean =>
  chunk.moduleIds.some((id) => id.replaceAll('\\', '/').includes('/apps/web/src/dev/'));

/** The scripts that load with the first page: the entry and all that it imports statically. */
function firstPage(chunks: readonly Chunk[]): Chunk[] {
  const loaded = new Set(chunks.filter((chunk) => chunk.isEntry));
  // A set also visits what is added to it on the way.
  for (const chunk of loaded) {
    for (const each of chunks) if (chunk.imports.includes(each.fileName)) loaded.add(each);
  }
  return [...loaded];
}

describe('the test aids of a build', () => {
  it('M00-06 the gallery is a script of its own, which the first page does not load', async () => {
    vi.stubEnv('SCHOLION_TEST_AIDS', undefined);
    const chunks = await buildApp();
    expect(chunks.filter(hasDevPage)).toHaveLength(1);
    expect(firstPage(chunks).length).toBeGreaterThan(0);
    expect(firstPage(chunks).filter(hasDevPage)).toEqual([]);
    expect(chunks.map((chunk) => chunk.code).join('\n')).not.toContain('__TEST_AIDS__');
  }, 60_000);

  it('M00-06, I18N-05 a build for the public has neither the gallery nor the pseudo-locales', async () => {
    vi.stubEnv('SCHOLION_TEST_AIDS', 'off');
    expect((await buildApp()).filter(hasDevPage)).toEqual([]);
    const { define } = await resolveConfig({ root: ROOT, logLevel: 'silent' }, 'build');
    expect(define?.['__TEST_AIDS__']).toBe('false');
  }, 60_000);

  it('M00-06 only `off` leaves them out, and a slip stops the build', () => {
    expect([undefined, 'on', 'off'].map(hasTestAids)).toEqual([true, true, false]);
    for (const slip of ['', 'false', '0', 'OFF']) {
      expect(() => hasTestAids(slip)).toThrow('SCHOLION_TEST_AIDS');
    }
  });
});
