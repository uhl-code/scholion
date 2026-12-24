// The unlock page of the spike lab (M00-09h, ADR-0012) in every engine on phone and tablet, as it is
// deployed: a worker that starts the Argon2id worker of packages/crypto, under the content security
// policy and Trusted Types, which the browser tests in spikes/ run without. M00-16 removes it.
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

interface Outcome {
  readonly error: string | null;
}

interface Report {
  readonly error: string | null;
  readonly results: Readonly<Record<'unlocks' | 'derivations' | 'files', readonly Outcome[]>>;
}

test('M00-09h the unlock page opens a project, tries 128 MiB and encrypts changes', async ({
  page,
}) => {
  test.slow();
  await page.goto(`${LAB_ORIGIN}/unlock/?runs=1`);
  await page.getByRole('button', { name: 'Run' }).click();
  const json = page.getByRole('textbox', { name: 'Results as JSON' });
  await expect(json).toBeVisible({ timeout: 60_000 });
  const { error, results } = JSON.parse(await json.inputValue()) as Report;
  expect(error).toBeNull();
  const outcomes = [results.unlocks, results.derivations, results.files];
  expect(outcomes.map((each) => each.map((outcome) => outcome.error))).toEqual([
    [null, null],
    [null, null],
    [null, null],
  ]);
  await expectNoAxeViolations(page);
});
