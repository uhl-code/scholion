// The storage worker's stand-in and the Argon2id worker of packages/crypto in each engine.
import { expect, it } from 'vitest';
import { startStorageWorker } from './ask.ts';
import { benchmarkUnlock } from './benchmark.ts';
// Only the workers need these; imported here, Vite finds their packages before the tests start
// instead of reloading the page in the middle of one.
import 'hash-wasm';
import '@scholion/crypto';
import labIndexHtml from '../../index.html?raw';
import pageHtml from '../../unlock/index.html?raw';

const ask = startStorageWorker();

it('M00-09h a worker opens a project with the key that its own Argon2id worker derives', async () => {
  // Fails if a key differs from the one that Python computed, or a file does not open again.
  const results = await benchmarkUnlock({ runs: 1, files: 3 }, { ask });
  for (const { total, error } of [...results.unlocks, ...results.derivations, ...results.files]) {
    expect(error).toBeNull();
    expect(total?.runs).toBeGreaterThan(0);
  }
  expect(results.unlocks[1]?.total?.minMs).toBeGreaterThan(0);
}, 60_000);

it('M00-09h a failure in the worker reaches the page', async () => {
  await expect(ask({ kind: 'unlock', passes: 4 })).rejects.toThrow('no key file with 4 passes');
});

it('M00-09h the page is linked from the start page and loads its entry', () => {
  const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
  const links = [...parse(labIndexHtml).querySelectorAll('a')].map((a) => a.getAttribute('href'));
  expect(links).toContain('/unlock/');
  const page = parse(pageHtml);
  expect(page.getElementById('lab')).not.toBeNull();
  expect(page.querySelector('script')?.getAttribute('src')).toBe('/src/unlock/main.ts');
});
