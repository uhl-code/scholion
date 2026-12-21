// The typing page of the spike lab (M00-11a, ADR-0003) in every engine on phone and tablet, as it is
// deployed – with the content security policy and Trusted Types enforced, which the browser tests in
// spikes/ run without –, because the maintainer measures with it on the devices (M00-11e). A short
// section and few characters; the numbers themselves are the perf project's
// (e2e/perf/prose-typing.spec.ts). M00-16 removes it with the lab.
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

interface Report {
  readonly error: string | null;
  readonly results: {
    readonly byHand: Readonly<Record<string, { readonly keystrokes: number }>>;
  };
}

test('M00-11a the typing page measures three surfaces, by itself and while a person types', async ({
  page,
}) => {
  await page.goto(`${LAB_ORIGIN}/prose/?words=2000&characters=10`);
  await page.getByRole('button', { name: 'Run' }).click();
  for (const [index, done] of ['Next', 'Next', 'Finish'].entries()) {
    const button = page.getByRole('button', { name: done });
    await expect(page.getByText(`${String(index + 1)} of 3: type two sentences here`)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('textbox', { name: 'Text' })).toBeFocused();
    await page.keyboard.type('und so weiter');
    if (index === 0) await expectNoAxeViolations(page);
    await button.click();
  }
  const json = page.getByRole('textbox', { name: 'Results as JSON' });
  await expect(json).toBeVisible();
  const report = JSON.parse(await json.inputValue()) as Report;
  expect(report.error).toBeNull();
  const typed = Object.entries(report.results.byHand).map(([surface, hand]) => [
    surface,
    hand.keystrokes,
  ]);
  expect(typed).toEqual([
    ['loro', 13],
    ['prosemirror', 13],
    ['plain', 13],
  ]);
  await expect(page.getByRole('table')).toContainText('By hand, editor with Loro (13 characters)');
});
