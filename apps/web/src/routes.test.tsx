// The addresses inside the app (M00-05d): which view each one shows, and where the focus goes on the
// way from one to the next.
import { APP_NAME } from '@scholion/core';
import { availableLocales } from '@scholion/i18n';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app.tsx';
import { createAppRouter } from './routes.ts';
import { chooseLanguage } from './ui-language.ts';

const QUESTION = 'What question should this work answer?';
const NOT_HERE = 'This project is not on this device';
const UNKNOWN = 'There is no page at this address';

/** Opens the app at an address, as the browser does after the page has arrived. */
async function open(address: string) {
  const router = createAppRouter({ history: createMemoryHistory({ initialEntries: [address] }) });
  await router.load();
  render(<App router={router} languages={availableLocales(true)} languageMissing={false} />);
  return router;
}

const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });

beforeEach(async () => {
  await chooseLanguage('en');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.title = '';
});

describe('the view at an address', () => {
  it.each([
    ['/', QUESTION, APP_NAME],
    ['/?from=mail#x', QUESTION, APP_NAME],
    ['/project/p-1234abcd', NOT_HERE, `${NOT_HERE} – ${APP_NAME}`],
    ['/project/p-1234abcd/', NOT_HERE, `${NOT_HERE} – ${APP_NAME}`],
    ['/project/p-1234abcd/sketch/b-1?x=1', NOT_HERE, `${NOT_HERE} – ${APP_NAME}`],
    ['/project', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    ['/project/', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    ['/projects/p-1234abcd', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    ['/constructor', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    // Nothing that can be typed breaks the page.
    ['/%E0%A4%A', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    ['/project/%E0%A4%A', UNKNOWN, `${UNKNOWN} – ${APP_NAME}`],
    ['/project/%3Cimg%20src=x%3E?a=%', NOT_HERE, `${NOT_HERE} – ${APP_NAME}`],
  ])('M00-05d %s', async (address, title, tab) => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    await open(address);
    expect(heading().textContent).toBe(title);
    expect(document.title).toBe(tab);
    // The page has just opened; the browser reads it from the top.
    expect(document.activeElement).toBe(document.body);
    for (const spy of complaints) expect(spy).not.toHaveBeenCalled();
  });

  it('M00-05d the query of an address stays text, whatever it holds', async () => {
    const nested = '['.repeat(20_000) + ']'.repeat(20_000);
    const { state } = await open(`/?a=${nested}&b=1&c=%7B%22d%22%3Atrue%7D&__proto__=x`);
    expect(state.location.search).toEqual(
      Object.fromEntries([
        ['a', nested],
        ['b', '1'],
        ['c', '{"d":true}'],
        ['__proto__', 'x'],
      ]),
    );
    expect(heading().textContent).toBe(QUESTION);
  });

  it('M00-05d the first frame already has the view', async () => {
    const router = createAppRouter({
      history: createMemoryHistory({ initialEntries: ['/project/p-1'] }),
    });
    await router.load();
    const { container } = render(
      <App router={router} languages={availableLocales(true)} languageMissing={false} />,
    );
    expect(container.querySelector('main h1')?.textContent).toBe(NOT_HERE);
  });
});

describe('the gallery of the components', () => {
  const GALLERY = '/dev/gallery';
  const missing = () => Promise.reject(new Error('not asked for'));
  const NONE = { gallery: missing, storage: missing };

  async function openWith(options: Parameters<typeof createAppRouter>[0]): Promise<void> {
    const history = createMemoryHistory({ initialEntries: [GALLERY] });
    const router = createAppRouter({ ...options, history });
    await router.load();
    render(<App router={router} languages={availableLocales(true)} languageMissing={false} />);
  }

  it('M00-06 opens at its address where the build has it', async () => {
    await openWith({
      devPages: { ...NONE, gallery: async () => (await import('./dev/gallery.tsx')).Gallery },
    });
    expect(heading().textContent).toBe('Gallery');
    expect(document.title).toBe(`Gallery – ${APP_NAME}`);
  });

  it('M00-06 is an unknown address in a build for the public', async () => {
    await openWith({});
    expect(heading().textContent).toBe(UNKNOWN);
  });
});

describe('a step inside the app', () => {
  it('M00-05d, A11Y-02 leads back to the start, and the focus goes to the heading there', async () => {
    const router = await open('/project/p-1234abcd');
    const bar = screen.getByRole('banner');
    fireEvent.click(screen.getByRole('link', { name: 'Go to the start page' }));

    await waitFor(() => {
      expect(heading().textContent).toBe(QUESTION);
    });
    expect(router.state.location.pathname).toBe('/');
    expect(document.activeElement).toBe(heading());
    expect(document.title).toBe(APP_NAME);
    // Not a new page: the bar with what is open in it stays.
    expect(screen.getByRole('banner')).toBe(bar);

    act(() => {
      router.history.back();
    });
    await waitFor(() => {
      expect(heading().textContent).toBe(NOT_HERE);
    });
    expect(document.activeElement).toBe(heading());
  });

  it('M00-05d leaves a click that asks for a new tab to the browser', async () => {
    const router = await open('/somewhere');
    const link = screen.getByRole('link', { name: 'Go to the start page' });
    const stay = vi.fn((event: Event) => {
      event.preventDefault();
    });
    addEventListener('click', stay);
    fireEvent.click(link, { ctrlKey: true });
    removeEventListener('click', stay);
    expect(link.getAttribute('href')).toBe('/');
    expect(router.state.location.pathname).toBe('/somewhere');
  });
});

it('I18N-01 the title of the page changes with the language', async () => {
  await open('/somewhere');
  await act(async () => {
    await chooseLanguage('de');
  });
  expect(heading().textContent).toBe('Unter dieser Adresse gibt es keine Seite');
  expect(document.title).toBe(`Unter dieser Adresse gibt es keine Seite – ${APP_NAME}`);
});
