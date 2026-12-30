// PLT-05: the page says that a newer version has arrived and reloads only when the user asks for it.
import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAKE_OVER } from './service-worker/contract.ts';
import { UpdateNotice } from './update-notice.tsx';
import { type Updates, watchUpdates } from './updates.ts';

type State = 'installing' | 'waiting' | 'active';

/** The browser's side: a registration whose service workers move on when a test says so. */
class Browser extends EventTarget {
  readonly registration = Object.assign(new EventTarget(), {
    installing: null as Worker | null,
    waiting: null as Worker | null,
    active: null as Worker | null,
  });
  controller: Worker | null = null;
  readonly register = vi.fn(() => Promise.resolve(this.registration));

  /** The browser has found a newer version and loads its files. */
  find(): Worker {
    const worker = new Worker();
    this.registration.installing = worker;
    this.registration.dispatchEvent(new Event('updatefound'));
    return worker;
  }
  move(worker: Worker, state: State): void {
    for (const name of ['installing', 'waiting', 'active'] as const) {
      if (this.registration[name] === worker) this.registration[name] = null;
    }
    this.registration[state] = worker;
    worker.dispatchEvent(new Event('statechange'));
  }
  /** The service worker answers this page from now on. */
  control(worker: Worker): void {
    this.controller = worker;
    this.dispatchEvent(new Event('controllerchange'));
  }
}
class Worker extends EventTarget {
  readonly postMessage = vi.fn();
}

const reloadPage = vi.fn();
let browser = new Browser();

/** Opens the page, as an earlier visit has left the browser. */
async function open(): Promise<Updates> {
  const updates = watchUpdates(browser as unknown as ServiceWorkerContainer, reloadPage);
  render(
    <I18nProvider i18n={setupI18n({ locale: 'en', messages: { en: {} } })}>
      <UpdateNotice updates={updates} />
    </I18nProvider>,
  );
  await act(async () => {
    await vi.waitFor(() => {
      expect(browser.register).toHaveBeenCalledExactlyOnceWith('/sw.js');
    });
  });
  return updates;
}

/** In a wide bar a button with words, in a narrow one an icon: this window has no styles and shows both. */
const names = (): string[] =>
  screen
    .queryAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);
const BOTH = ['Update app', 'Update available'];
const status = (): HTMLElement => screen.getByRole('status');

function press(role: 'button' | 'menuitem', name: string): void {
  fireEvent.click(screen.getByRole(role, { name }));
}

beforeEach(() => {
  browser = new Browser();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  reloadPage.mockReset();
});

describe('on a first visit', () => {
  it('PLT-05 the first version is no news', async () => {
    await open();
    const first = browser.find();
    act(() => {
      browser.move(first, 'waiting');
      browser.move(first, 'active');
      browser.control(first);
    });
    expect(names()).toEqual([]);
    expect(status().textContent).toBe('');
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('PLT-01 the app works on where the browser keeps nothing', async () => {
    browser.register.mockRejectedValue(new DOMException('private window', 'SecurityError'));
    await open();
    expect(names()).toEqual([]);
  });
});

describe('on a later visit', () => {
  beforeEach(() => {
    const current = new Worker();
    browser.registration.active = current;
    browser.controller = current;
  });

  it('PLT-05 a newer version shows once it is whole, and waits for the user', async () => {
    await open();
    const newer = browser.find();
    expect(names()).toEqual([]);
    act(() => {
      browser.move(newer, 'waiting');
    });
    expect(names()).toEqual(BOTH);
    expect(newer.postMessage).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('PLT-05 the status says it once, a moment later, and is silent again', async () => {
    await open();
    const place = status();
    const newer = browser.find();
    vi.useFakeTimers();
    act(() => {
      browser.move(newer, 'waiting');
    });
    // There before its text: screen readers read what changes, not what comes with it.
    expect(place.textContent).toBe('');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(status()).toBe(place);
    expect(place.textContent).toBe('An update of the app is ready.');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(place.textContent).toBe('');
    expect(names()).toEqual(BOTH);
  });

  it.each(['words', 'menu'])('PLT-05 the %s let it in and reload once it answers', async (way) => {
    await open();
    const newer = browser.find();
    act(() => {
      browser.move(newer, 'waiting');
    });
    if (way === 'words') press('button', 'Update app');
    else {
      // One step more, because an icon alone does not say what it does.
      press('button', 'Update available');
      expect(newer.postMessage).not.toHaveBeenCalled();
      press('menuitem', 'Update app');
    }
    expect(newer.postMessage).toHaveBeenCalledExactlyOnceWith(TAKE_OVER);
    // Too early: the version in use would answer once more.
    expect(reloadPage).not.toHaveBeenCalled();
    act(() => {
      browser.move(newer, 'active');
      browser.control(newer);
    });
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('PLT-05 a version that an earlier visit has loaded shows at once', async () => {
    browser.registration.waiting = new Worker();
    await open();
    expect(names()).toEqual(BOTH);
  });

  it('PLT-05 a version let in from another window reloads nothing here by itself', async () => {
    await open();
    const newer = browser.find();
    act(() => {
      browser.move(newer, 'active');
      browser.control(newer);
    });
    expect(reloadPage).not.toHaveBeenCalled();
    expect(names()).toEqual(BOTH);

    press('button', 'Update app');
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('PLT-05 the button reloads even when the newer version does not answer', async () => {
    browser.registration.waiting = new Worker();
    await open();
    vi.useFakeTimers();
    press('button', 'Update app');
    expect(reloadPage).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(reloadPage).toHaveBeenCalledOnce();
  });
});
