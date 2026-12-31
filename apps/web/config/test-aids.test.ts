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

/** All files of a build. */
async function buildApp() {
  const result = await build({ root: ROOT, logLevel: 'silent', build: { write: false } });
  if (!('output' in result)) throw new Error('expected one build');
  return result.output;
}
type File = Awaited<ReturnType<typeof buildApp>>[number];
type Chunk = Extract<File, { type: 'chunk' }>;

const scripts = (files: readonly File[]): Chunk[] => files.filter((file) => file.type === 'chunk');

const hasDevPage = (chunk: Chunk): boolean =>
  chunk.moduleIds.some((id) => id.replaceAll('\\', '/').includes('/apps/web/src/dev/'));

/** The worker of the storage checks, which fails on purpose. */
const isCheckWorker = (fileName: string): boolean => fileName.includes('opfs-worker');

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
  it('M00-06 the pages below /dev/ are scripts that the first page does not load', async () => {
    vi.stubEnv('SCHOLION_TEST_AIDS', undefined);
    const files = await buildApp();
    const chunks = scripts(files);
    const starts = chunks.filter((chunk) => hasDevPage(chunk) && chunk.isDynamicEntry);
    expect(starts.map(({ name }) => name).toSorted()).toEqual(['gallery', 'storage']);
    expect(files.map(({ fileName }) => fileName).filter(isCheckWorker)).toHaveLength(1);
    expect(firstPage(chunks).length).toBeGreaterThan(0);
    expect(firstPage(chunks).filter(hasDevPage)).toEqual([]);
    expect(chunks.map((chunk) => chunk.code).join('\n')).not.toContain('__TEST_AIDS__');
  }, 60_000);

  it('M00-06, I18N-05 a build for the public has neither these pages nor the pseudo-locales', async () => {
    vi.stubEnv('SCHOLION_TEST_AIDS', 'off');
    const files = await buildApp();
    expect(scripts(files).filter(hasDevPage)).toEqual([]);
    expect(files.map(({ fileName }) => fileName).filter(isCheckWorker)).toEqual([]);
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
