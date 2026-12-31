// STO-02: what the page /dev/storage says about the checks, above all if one fails.
import type { CheckResult } from '@scholion/vault/device-check';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeviceCheck } from './storage-check.tsx';

const device = vi.hoisted(() => ({
  runDeviceCheck: vi.fn<(check: { readonly name: string }) => Promise<CheckResult>>(),
  findNameRules: vi.fn(),
  canCheckDevice: vi.fn(() => true),
  takeDevice: (run: () => Promise<unknown>) => run(),
}));
vi.mock('@scholion/vault/device-check', () => ({
  ...device,
  DEVICE_CHECKS: [
    { name: 'STO-02 writes' },
    { name: 'STO-02 replaces' },
    { name: 'STO-02 tidies' },
  ],
}));

const found = vi.fn();
const check = () => {
  render(<DeviceCheck onFound={found} />);
  fireEvent.click(screen.getByRole('button', { name: 'Check the storage' }));
};
const says = (text: string) =>
  waitFor(() => {
    expect(screen.getByRole('status').textContent).toBe(text);
  });

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  device.canCheckDevice.mockReturnValue(true);
});

describe('the check of the storage', () => {
  it('STO-02 says that every promise is kept, and which names the device tells apart', async () => {
    device.runDeviceCheck.mockImplementation(({ name }) =>
      Promise.resolve({ name, milliseconds: 500 }),
    );
    device.findNameRules.mockResolvedValue({ tellsCase: false, tellsNormalization: true });
    check();
    await says('The storage keeps every promise on this device.');
    const names = [
      'Upper and lower case: the same name',
      'Letters with an accent, in one piece or two: different names',
    ];
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(names);
    expect(found).toHaveBeenCalledExactlyOnceWith('check', [
      'Check: 3 of 3 promises kept, 1.5 s',
      ...names,
    ]);
  });

  it('STO-02 blames the storage for nothing where the browser lacks what the check needs', () => {
    device.canCheckDevice.mockReturnValue(false);
    render(<DeviceCheck onFound={found} />);
    expect(screen.getByText(/lacks something that the check needs/)).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('STO-02 names the promises that are broken, and goes on after one', async () => {
    device.runDeviceCheck.mockImplementation(({ name }) =>
      Promise.resolve({
        name,
        milliseconds: 100,
        ...(name.endsWith('replaces') ? { problem: 'the old file is gone' } : {}),
      }),
    );
    device.findNameRules.mockRejectedValue(new Error('no room'));
    check();
    await says('The storage breaks 1 of 3 promises.');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'STO-02 replaces: the old file is gone',
      'Names: Error: no room',
    ]);
    expect(found).toHaveBeenCalledExactlyOnceWith('check', [
      'Check: 2 of 3 promises kept, 0.3 s',
      'BROKEN STO-02 replaces: the old file is gone',
      'Names: Error: no room',
    ]);
  });
});
