// The Argon2id page of the spike lab (M00-09a, ADR-0012) in every engine on phone and tablet, as it
// is deployed: its worker, WebAssembly and fetches under the content security policy and Trusted
// Types, which the browser tests in spikes/ run without. M00-16 removes it with the lab.
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

interface Report {
  readonly error: string | null;
  readonly results: {
    readonly memoryKiB: number;
    readonly builds: readonly { readonly build: string; readonly error: string | null }[];
  };
}

test('M00-09a the Argon2id page unlocks with four builds and finds every key correct', async ({
  page,
}) => {
  test.slow();
  await page.goto(`${LAB_ORIGIN}/argon2id/?runs=1`);
  await page.getByRole('button', { name: 'Run' }).click();
  const json = page.getByRole('textbox', { name: 'Results as JSON' });
  await expect(json).toBeVisible({ timeout: 60_000 });
  const report = JSON.parse(await json.inputValue()) as Report;
  expect(report.error).toBeNull();
  expect(report.results.memoryKiB).toBe(64 * 1024);
  expect(report.results.builds.map(({ build, error }) => [build, error])).toEqual([
    ['hash-wasm', null],
    ['argon2id', null],
    ['@phi-ag/argon2', null],
    ['@noble/hashes', null],
  ]);
  await expectNoAxeViolations(page);
});
