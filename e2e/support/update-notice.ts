// The notice “Update app” in the bar: how a test finds and uses it, and how it appears without a newer
// version, for the tests of how it looks and what axe says about it. That it appears for a real one is
// tested in e2e/updates.spec.ts.
import type { Locator, Page } from '@playwright/test';

/** Its words, and the name of the icon that a phone shows instead. */
const WORDS = {
  en: ['Update app', 'Update available'],
  de: ['App aktualisieren', 'Update verfügbar'],
};

export const updateNotice = (page: Page, language: keyof typeof WORDS = 'en'): Locator =>
  page
    .getByRole('banner')
    .getByRole('button', { name: new RegExp(`^(${WORDS[language].join('|')})$`) });

/** Asks for the newer version: with the button, or with the menu behind the icon. */
export async function pressUpdate(page: Page, language: keyof typeof WORDS = 'en'): Promise<void> {
  const notice = updateNotice(page, language);
  const [words = '', name] = WORDS[language];
  // Asked before the press, after which the page may be another one.
  const isIcon = (await notice.getAttribute('aria-label')) === name;
  await notice.click();
  if (isIcon) {
    await page.getByRole('menuitem', { name: words }).click();
  }
}

/** What the page listens to for the moment at which the newer version is there. */
const ARRIVAL = 'pretended-update';

/**
 * Before the first visit: the browser will say that it loads a newer version. The function that comes
 * back says in the open page that it has arrived.
 */
export async function pretendUpdate(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript((arrival) => {
    const worker = Object.assign(new EventTarget(), { postMessage: () => undefined });
    const workers: Record<'installing' | 'waiting', EventTarget | null> = {
      installing: worker,
      waiting: null,
    };
    const registration = Object.assign(new EventTarget(), workers);
    Object.defineProperties(ServiceWorkerContainer.prototype, {
      register: { value: () => Promise.resolve(registration) },
      controller: { get: () => worker },
    });
    addEventListener(arrival, () => {
      [registration.installing, registration.waiting] = [null, worker];
      worker.dispatchEvent(new Event('statechange'));
    });
  }, ARRIVAL);
  return () =>
    page.evaluate((arrival) => {
      dispatchEvent(new Event(arrival));
    }, ARRIVAL);
}
