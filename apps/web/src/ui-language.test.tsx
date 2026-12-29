import { availableLocales } from '@scholion/i18n';
import { loadMessages } from '@scholion/i18n/catalogs';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { App } from './app.tsx';
import { createAppRouter } from './routes.ts';
import { chooseLanguage, startLanguage } from './ui-language.ts';

vi.mock('@scholion/i18n/catalogs', async (original) => {
  const real = await original<typeof import('@scholion/i18n/catalogs')>();
  return { ...real, loadMessages: vi.fn(real.loadMessages) };
});

const LANGUAGES = availableLocales(true);
const KEY = 'scholion.ui-language';

/** The language and direction of the page. */
const shown = (): string[] => [document.documentElement.lang, document.documentElement.dir];

const button = (): HTMLElement => screen.getByRole('button', { name: /^(Sprache|Language): / });

/** Picks a language from the list and waits until it has loaded, or failed to. */
async function choose(name: string): Promise<void> {
  fireEvent.click(button());
  await act(async () => {
    fireEvent.click(screen.getByRole('option', { name }));
    await Promise.allSettled([vi.mocked(loadMessages).mock.results.at(-1)?.value]);
    // What the app does with the result are microtasks, which all run before the next task.
    await new Promise((resolve) => setTimeout(resolve));
  });
}

beforeEach(() => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-AT', 'en']);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

describe('the language of the first screen', () => {
  it('I18N-01 is the one the browser asks for, and asking stores nothing', async () => {
    await startLanguage(LANGUAGES);
    expect(shown()).toEqual(['de', 'ltr']);
    expect(localStorage.length).toBe(0);
  });

  it('I18N-01 is the one chosen on an earlier visit', async () => {
    localStorage.setItem(KEY, 'ar-XB');
    await startLanguage(LANGUAGES);
    expect(shown()).toEqual(['ar-XB', 'rtl']);
  });

  it('I18N-01 follows the browser when the stored choice is no language of this build', async () => {
    for (const stored of ['ar-XB', 'fr', '', '{"locale":"en"}', '__proto__']) {
      localStorage.setItem(KEY, stored);
      await startLanguage(availableLocales(false));
      expect(shown(), stored).toEqual(['de', 'ltr']);
    }
  });
});

describe('a choice of language', () => {
  it('I18N-01 lasts for the visit where the browser blocks storage', async () => {
    const blocked = (): never => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    await startLanguage(LANGUAGES);
    await chooseLanguage('en');
    expect(shown()).toEqual(['en', 'ltr']);
  });

  it('I18N-01 the last one wins, however long an earlier one takes to load', async () => {
    let arrive = (): void => undefined;
    const slow = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    vi.mocked(loadMessages).mockImplementationOnce(async () => {
      await slow;
      return {};
    });
    const german = chooseLanguage('de');
    await chooseLanguage('ar-XB');
    arrive();
    await german;
    expect(shown()).toEqual(['ar-XB', 'rtl']);
    expect(localStorage.getItem(KEY)).toBe('ar-XB');
  });

  it('I18N-01 whose loading fails after a later one is no failure', async () => {
    let fail = (): void => undefined;
    const slow = new Promise<never>((_, reject) => {
      fail = () => {
        reject(new TypeError('Failed to fetch'));
      };
    });
    await startLanguage(LANGUAGES);
    vi.mocked(loadMessages).mockReturnValueOnce(slow);
    const overtaken = chooseLanguage('en');
    expect(await chooseLanguage('ar-XB')).toBe('shown');
    fail();
    expect(await overtaken).toBe('overtaken');
    expect(shown()).toEqual(['ar-XB', 'rtl']);
  });

  it('I18N-01 that cannot be loaded leaves the language and says what to do, every time', async () => {
    await startLanguage(LANGUAGES);
    const router = createAppRouter({ history: createMemoryHistory() });
    await router.load();
    render(<App router={router} languages={LANGUAGES} languageMissing={false} />);
    expect(screen.queryByRole('alert')).toBeNull();

    const messages: HTMLElement[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      vi.mocked(loadMessages).mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await choose('English');
      const message = await screen.findByRole('alert');
      expect(message.textContent).toBe(
        'Die Sprache ließ sich nicht laden. Verbindung prüfen, Seite neu laden und die Sprache noch einmal wählen.',
      );
      expect(button().getAttribute('aria-describedby')).toBe(message.id);
      expect(screen.getByRole('button', { name: 'Seite neu laden' })).toBeTruthy();
      messages.push(message);
    }
    // A new element each time: a screen reader reads an alert when it appears.
    expect(messages[0]).not.toBe(messages[1]);
    expect(shown()).toEqual(['de', 'ltr']);
    expect(localStorage.getItem(KEY)).toBeNull();

    await choose('English');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button().hasAttribute('aria-describedby')).toBe(false);
    expect(within(screen.getByRole('banner')).getByRole('status').textContent).toBe('English');
  });
});

describe('the start of the app', () => {
  /** Runs the entry of the app on the page of `index.html`; its first `failures` loads fail. */
  async function start(failures: number): Promise<void> {
    const app = /<div id="root">[\s\S]*(?=<script)/.exec(page)?.[0] ?? '';
    const painted = new DOMParser().parseFromString(app, 'text/html');
    document.body.replaceChildren(...painted.body.childNodes);
    vi.stubGlobal('__TEST_AIDS__', true);
    vi.resetModules();
    const catalogs = await import('@scholion/i18n/catalogs');
    for (let failed = 0; failed < failures; failed += 1) {
      vi.mocked(catalogs.loadMessages).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    }
    await act(async () => {
      await import('./index.ts');
    });
  }

  it('I18N-01 shows the app in the language of the visitor', async () => {
    await start(0);
    expect(shown()).toEqual(['de', 'ltr']);
    expect(button().textContent).toBe('Sprache: Deutsch');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('I18N-01 is in English and says so when the language of the visitor does not load', async () => {
    await start(1);
    expect(shown()).toEqual(['en', 'ltr']);
    expect(screen.getByRole('alert').textContent).toMatch(/^The language could not be loaded\./);
    expect(localStorage.length).toBe(0);
  });

  it('I18N-01 says what to do when no language loads', async () => {
    await start(2);
    const message = screen.getByRole('alert');
    expect(message.textContent).toMatch(
      /The page has not loaded yet\.[\s\S]*Die Seite ist noch nicht geladen\./,
    );
    // Without the class it shows at once, not after ten seconds (e2e/shell.spec.ts).
    expect(message.classList.contains('appear-late')).toBe(false);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
