// STO-02: the results of /dev/storage can be copied, and the page says so if they cannot.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Report } from './storage-report.tsx';

const setClipboard = (value: unknown): void => {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
};
const press = async (outcome: string): Promise<void> => {
  render(<Report lines={['Place: this browser', 'Kept: best-effort']} />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy results' }));
  await waitFor(() => {
    expect(screen.getByRole('status').textContent).toBe(outcome);
  });
};
const REFUSED = 'The browser does not allow it. Select the text above and copy it.';

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('the results of the storage page', () => {
  it('STO-02 copies all lines, after the name of the browser', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    await press('Copied.');
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${navigator.userAgent}\nPlace: this browser\nKept: best-effort`,
    );
  });

  it('STO-02 says so if the browser refuses', async () => {
    setClipboard({ writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) });
    await press(REFUSED);
  });

  it('STO-02 says so if there is no clipboard, as without HTTPS', async () => {
    setClipboard(undefined);
    await press(REFUSED);
  });
});
