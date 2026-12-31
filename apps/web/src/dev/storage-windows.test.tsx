// STO-02: what the page /dev/storage says when the other window does not answer, cannot store its
// work, or when there are no locks. Two real windows: e2e/storage.spec.ts.
import { createMemoryFS, type SeatEvents } from '@scholion/vault';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Windows } from './storage-windows.tsx';

const seat = { isWriter: false, takeOver: vi.fn(), announce: vi.fn(), leave: vi.fn() };
const joinProject = vi.hoisted(() => vi.fn());
vi.mock('@scholion/vault', async (original) => ({
  ...(await original<typeof import('@scholion/vault')>()),
  joinProject,
}));

const found = vi.fn();
/** What the page would tell the seat of its window. */
const events = (): SeatEvents => joinProject.mock.calls[0]?.[1] as SeatEvents;
const open = async (joined: unknown) => {
  joinProject.mockResolvedValue(joined);
  const view = render(<Windows fs={createMemoryFS()} onFound={found} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  return view;
};
const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
const role = (): string | null => screen.getByRole('status').textContent;
const happened = (): (string | null)[] =>
  screen.getAllByRole('listitem').map((item) => item.textContent.slice('00:00:00 '.length));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('the two windows', () => {
  it('STO-02 says after five seconds that the window that writes does not answer', async () => {
    await open({ ok: true, value: seat });
    expect(role()).toBe('Another window writes; this one reads.');
    fireEvent.click(screen.getByRole('button', { name: 'Write in this window' }));
    expect(seat.takeOver).toHaveBeenCalledOnce();
    await pass(4_999);
    expect(happened()).toEqual(['opened and reads', 'asks to write']);
    await pass(1);
    expect(happened().at(-1)).toBe('no answer for 5 s');
    act(() => {
      events().onWriter(true);
    });
    expect(role()).toBe('This window writes.');
  });

  it('STO-02 an answer in time is the only thing that is said', async () => {
    await open({ ok: true, value: seat });
    fireEvent.click(screen.getByRole('button', { name: 'Write in this window' }));
    act(() => {
      events().onRefused('unsaved');
    });
    await pass(10_000);
    expect(role()).toBe('Another window writes; this one reads.');
    expect(happened()).toEqual([
      'opened and reads',
      'asks to write',
      'the writer cannot store its work',
    ]);
  });

  it('STO-02 stores before it hands over, and leaves no file behind', async () => {
    const fs = createMemoryFS();
    const write = vi.spyOn(fs, 'write');
    joinProject.mockResolvedValue({ ok: true, value: { ...seat, isWriter: true } });
    render(<Windows fs={fs} onFound={found} />);
    await pass(0);
    await act(async () => {
      expect(await events().handOver()).toBe(true);
    });
    expect(write).toHaveBeenCalledOnce();
    expect(await fs.list('dev')).toEqual({ ok: true, value: [] });
  });

  it('STO-02 says how long its timers stood still, as in the background', async () => {
    await open({ ok: true, value: seat });
    vi.setSystemTime(Date.now() + 180_000);
    await pass(1_000);
    expect(happened().at(-1)).toBe('its timers stood still for 181 s');
  });

  it('STO-02 without locks no window may write, and the page offers nothing', async () => {
    await open({ ok: false, error: { code: 'unavailable' } });
    expect(role()).toBe('The browser gives no locks, so no window may write.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('STO-02 leaves the project with the page', async () => {
    const { unmount } = await open({ ok: true, value: seat });
    unmount();
    expect(seat.leave).toHaveBeenCalledOnce();
  });
});
