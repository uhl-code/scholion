import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './button.tsx';
import { Dialog } from './dialog.tsx';
import { LeaveProvider } from './open.tsx';

afterEach(cleanup);

type Props = Partial<ComponentProps<typeof Dialog>>;

function Question(props: Props) {
  return (
    <Dialog title="Delete for good?" trigger={<Button>Delete</Button>} dismiss="Cancel" {...props}>
      Nothing brings it back.
      <input aria-label="Why" />
    </Dialog>
  );
}

const isOpen = (): boolean => screen.queryByText('Nothing brings it back.') !== null;
/** Also while the page behind the dialog is hidden from everyone who looks by role. */
const trigger = () => screen.getByRole('button', { name: 'Delete', hidden: true });
const wayOut = () => screen.getByRole('button', { name: 'Cancel' });
const press = (element: HTMLElement) => {
  fireEvent.click(element);
};
const escape = () => {
  const target = document.activeElement ?? document.body;
  fireEvent.keyDown(target, { key: 'Escape' });
  fireEvent.keyUp(target, { key: 'Escape' });
};
/** What Enter in a field does. */
const submit = () => {
  const { form } = screen.getByRole<HTMLInputElement>('textbox');
  if (form === null) throw new Error('The field is in no form.');
  fireEvent.submit(form);
};

describe('a dialog', () => {
  it('A11Y-02 is named by its title, takes the focus and gives it back', async () => {
    render(<Question />);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    act(() => {
      trigger().focus();
    });
    press(trigger());
    const dialog = screen.getByRole('dialog', { name: 'Delete for good?' });
    // A frame later after a click without a pointer, as a screen reader makes it.
    await waitFor(() => {
      expect(document.activeElement).toBe(dialog);
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Delete for good?' })).toBeDefined();
    escape();
    expect(isOpen()).toBe(false);
    // Without a frame in between, in which a key would reach nothing.
    expect(document.activeElement).toBe(trigger());
  });

  it('M00-06c does its action by the button or by Enter in a field, and stays open until told', () => {
    const onPress = vi.fn<(close: () => void) => void>();
    render(<Question action={{ label: 'Send', onPress }} />);
    press(trigger());
    press(screen.getByRole('button', { name: 'Send' }));
    submit();
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(isOpen()).toBe(true);
    act(() => {
      onPress.mock.lastCall?.[0]();
    });
    expect(isOpen()).toBe(false);
  });

  it('A11Y-02 for what nothing can undo is read out with its text and takes no Enter in a field', () => {
    const onPress = vi.fn();
    render(<Question action={{ label: 'Delete now', kind: 'irreversible', onPress }} />);
    press(trigger());
    const dialog = screen.getByRole('alertdialog', { name: 'Delete for good?' });
    const description = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe('Nothing brings it back.');
    submit();
    expect(onPress).not.toHaveBeenCalled();
    press(screen.getByRole('button', { name: 'Delete now' }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('M00-06c with something to lose stays open and leads to its way out', () => {
    render(<Question keepsInput />);
    press(trigger());
    act(() => {
      screen.getByRole('textbox').focus();
    });
    escape();
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(wayOut());
    press(wayOut());
    expect(isOpen()).toBe(false);
  });

  it('M00-06c begins afresh each time it opens', () => {
    const onOpen = vi.fn();
    render(<Question onOpen={onOpen} />);
    press(trigger());
    press(wayOut());
    expect(onOpen).toHaveBeenCalledOnce();
    press(trigger());
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('M00-06c closes when the view goes, even with something to lose', () => {
    const closers = new Set<() => void>();
    const onLeave = (close: () => void) => {
      closers.add(close);
      return () => closers.delete(close);
    };
    render(
      <LeaveProvider onLeave={onLeave}>
        <Question keepsInput />
      </LeaveProvider>,
    );
    press(trigger());
    expect(isOpen()).toBe(true);
    act(() => {
      for (const close of closers) close();
    });
    expect(isOpen()).toBe(false);
  });
});
