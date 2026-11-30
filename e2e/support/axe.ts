// Accessibility check of a page with axe-core (docs/ux/accessibility.md#testing): every view,
// every dialog and every gallery state calls it once it is on screen.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** WCAG 2.2 level A and AA, which Scholion promises, plus axe's best practices. */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** Fails with one line per violated rule — rule, impact, help and the offending elements. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const lines = violations.map(
    ({ id, impact, help, nodes }) =>
      `${id} (${impact ?? 'impact unknown'}): ${help} — ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
  );
  expect(lines, 'axe found accessibility violations').toEqual([]);
}
