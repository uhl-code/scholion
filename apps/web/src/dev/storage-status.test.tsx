// STO-01: what the page /dev/storage says about the storage of the browser.
import { createMemoryFS } from '@scholion/vault';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppStorage } from '../storage.ts';
import { Status } from './storage-status.tsx';

const manager = {
  estimate: vi.fn<() => Promise<StorageEstimate>>(),
  persist: vi.fn<() => Promise<boolean>>(),
};
const persistence = vi.fn<AppStorage['fs']['persistence']>();
const found = vi.fn();

const show = (reason?: 'no-https' | 'refused') => {
  const fs = { ...createMemoryFS(), persistence };
  const storage: AppStorage =
    reason === undefined ? { place: 'browser', fs } : { place: 'memory', fs, reason };
  return render(<Status storage={storage} onFound={found} />);
};
const facts = (): Record<string, string | null> =>
  Object.fromEntries(
    screen
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent ?? null]),
  );

beforeEach(() => {
  Object.defineProperty(navigator, 'storage', { value: manager, configurable: true });
  manager.estimate.mockResolvedValue({ usage: 1_500_000, quota: 2_000_000_000 });
  persistence.mockResolvedValue('best-effort');
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  Reflect.deleteProperty(navigator, 'storage');
});

describe('the status of the storage', () => {
  it('STO-01 says where it is, whether the browser keeps it and how much space there is', async () => {
    show();
    await screen.findByRole('button', { name: 'Ask the browser to keep it' });
    expect(facts()).toEqual({
      Place: 'The private storage of this browser, on this device',
      Kept: 'Not promised. The browser may clear it when space runs short.',
      Space: '1.5 MB used of about 2,000 MB',
    });
    expect(found).toHaveBeenLastCalledWith('status', [
      'Place: this browser',
      'Kept: best-effort',
      'Space: 1.5 MB used of about 2,000 MB',
    ]);
  });

  it.each([
    [true, 'persistent', 'The browser keeps it.', /^Yes\./],
    [false, 'best-effort', 'The browser did not promise it.', /^Not promised\./],
  ] as const)(
    'STO-01 asks the browser to keep it and shows the answer: %s',
    async (answer, then, message, kept) => {
      show();
      const button = await screen.findByRole('button', { name: 'Ask the browser to keep it' });
      manager.persist.mockResolvedValue(answer);
      persistence.mockResolvedValue(then);
      fireEvent.click(button);
      await waitFor(() => {
        expect(screen.getByRole('status').textContent).toBe(message);
      });
      expect(facts()['Kept']).toMatch(kept);
    },
  );

  it('STO-01 says so if the browser tells nothing about the space', async () => {
    manager.estimate.mockResolvedValue({});
    persistence.mockResolvedValue('unknown');
    show();
    await screen.findByRole('button');
    expect(facts()).toMatchObject({
      Kept: 'The browser does not say.',
      Space: 'The browser does not say.',
    });
  });

  it.each([
    ['no-https', 'did not come over HTTPS'],
    ['refused', 'Open the page in a normal window. If this is one, allow'],
  ] as const)(
    'STO-01 says that nothing is stored, why, and offers nothing: %s',
    async (reason, text) => {
      show(reason);
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain('gone when the page closes');
      expect(alert.textContent).toContain(text);
      expect(screen.queryByRole('button')).toBeNull();
      expect(manager.estimate).not.toHaveBeenCalled();
      expect(found).toHaveBeenLastCalledWith('status', [`Place: memory of the page (${reason})`]);
    },
  );
});
