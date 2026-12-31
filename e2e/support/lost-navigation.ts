// WebKit can lose the first navigation of a page. Every page of ours sends
// `Cross-Origin-Opener-Policy`, so WebKit moves a new page to another process when the answer
// arrives. If the answer overtakes the old process's word that the navigation has started, as it can
// from a server on the same machine, WebKit cancels the navigation; Playwright 1.66 gets that message
// before the one about the request, ignores it, and waits for ever. Nothing of the page has run by
// then, so making the navigation again hides no fault of the app (docs/tech/quality.md#end-to-end-tests).
import { setTimeout as wait } from 'node:timers/promises';
import type { Page } from '@playwright/test';

/** How long the local server may take to answer at all; it needs milliseconds. */
const PATIENCE = 5_000;

/** Makes the first navigation of a new page once more if no answer to it is seen. */
export function repeatLostNavigation(
  page: Page,
  onLost: () => void,
  patience: number = PATIENCE,
): void {
  const goto = page.goto.bind(page);
  page.goto = async (...destination) => {
    // Later ones stay in the process they are in.
    page.goto = goto;
    let isAnswered = false;
    page.once('response', () => {
      isAnswered = true;
    });
    const settled = new AbortController();
    const first = goto(...destination);
    const isLost = await Promise.race([
      first.then(
        () => false,
        () => false,
      ),
      wait(patience, undefined, { signal: settled.signal }).then(
        () => !isAnswered,
        () => false,
      ),
    ]);
    settled.abort();
    if (!isLost) return first;
    onLost();
    return goto(...destination);
  };
}
