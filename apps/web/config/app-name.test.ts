import { readFile } from 'node:fs/promises';
import { APP_NAME } from '@scholion/core';
import { expect, it } from 'vitest';
import { injectAppName } from './app-name.ts';

it('M00-03: the first paint shows APP_NAME as title and in the bar', async () => {
  const html = injectAppName(await readFile(new URL('../index.html', import.meta.url), 'utf8'));

  expect(html).toContain(`<title>${APP_NAME}</title>`);
  expect(html).toContain(`<span class="font-medium">${APP_NAME}</span>`);
  expect(html).not.toContain('%APP_NAME%');
});

it('M00-03: the injected name is escaped for HTML', () => {
  expect(injectAppName('<title>%APP_NAME%</title>', 'A & <B>')).toBe(
    '<title>A &amp; &lt;B&gt;</title>',
  );
});
