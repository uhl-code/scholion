import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRegionKeys } from './regions.ts';
import { showToast, Toasts } from './toast.tsx';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const place = () => screen.getByRole('status');
const pass = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};
const show = (...contents: Parameters<typeof showToast>) => {
  act(() => {
    showToast(...contents);
  });
};
const undo = () => screen.getByRole('button', { name: 'Undo' });
const deleted = (onPress: () => void = () => undefined) => ({
  message: 'Block deleted',
  action: { label: 'Undo', onPress },
});

function Page() {
  useRegionKeys();
  return (
    <>
      <button>Editor</button>
      <Toasts label="Notifications" />
    </>
  );
}

function renderPage(): HTMLElement {
  render(<Page />);
  const editor = screen.getByRole('button', { name: 'Editor' });
  act(() => {
    editor.focus();
  });
  return editor;
}

describe('a toast', () => {
  it('A11Y-02 appears in a status that is there before it, in a region with a name', () => {
    renderPage();
    const status = place();
    /** Firefox builds the status anew, and tells no screen reader, when these change with it. */
    const around = () =>
      [status, status.parentElement].map((element) => element?.cloneNode(false) as Element);
    const before = around().map(({ outerHTML }) => outerHTML);
    expect(status.textContent).toBe('');
    expect(screen.queryByRole('region')).toBeNull();
    show(deleted());
    expect(place()).toBe(status);
    expect(status.textContent).toBe('Block deletedUndo');
    expect(status.contains(screen.getByRole('region', { name: 'Notifications' }))).toBe(true);
    expect(around()[0]?.outerHTML).toBe(before[0]);
    expect(
      around()[1]
        ?.getAttributeNames()
        .filter((name) => name !== 'style'),
    ).toEqual(['data-react-aria-top-layer', 'class']);
  });

  it('M00-06d is gone after 8 seconds', () => {
    renderPage();
    show({ message: 'Exported' });
    pass(7999);
    expect(place().textContent).toBe('Exported');
    pass(1);
    expect(place().textContent).toBe('');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('M00-06d takes the place of the one before it, with 8 seconds of its own', () => {
    renderPage();
    show(deleted());
    pass(5000);
    show({ message: 'Exported' });
    expect(place().textContent).toBe('Exported');
    pass(7999);
    expect(place().textContent).toBe('Exported');
    pass(1);
    expect(place().textContent).toBe('');
  });

  it('A11Y-02 is read out again when it says the same as the one before it', () => {
    renderPage();
    show({ message: 'Exported' });
    const before = place().firstElementChild;
    show({ message: 'Exported' });
    expect(place().childElementCount).toBe(1);
    expect(place().firstElementChild).not.toBe(before);
  });

  it('A11Y-01 stays while the pointer or the focus is on it, and 8 seconds from then', () => {
    const editor = renderPage();
    show(deleted());
    pass(5000);
    const message = screen.getByText('Block deleted');
    fireEvent.pointerMove(message);
    act(() => {
      undo().focus();
    });
    pass(60_000);
    fireEvent.pointerLeave(message);
    pass(60_000);
    act(() => {
      editor.focus();
    });
    pass(7999);
    expect(place().textContent).toContain('Block deleted');
    pass(1);
    expect(place().textContent).toBe('');
  });

  it('A11Y-01 goes also when the pointer happens to lie where it comes up', () => {
    renderPage();
    show(deleted());
    fireEvent.pointerEnter(screen.getByText('Block deleted'));
    pass(8000);
    expect(place().textContent).toBe('');
  });

  it('A11Y-01 stays while its button has the focus and another window is in front', () => {
    renderPage();
    show(deleted());
    act(() => {
      undo().focus();
    });
    // What a browser sends then, with the button still the active element of the page.
    fireEvent.focusOut(undo());
    pass(60_000);
    expect(place().textContent).toContain('Block deleted');
  });

  it('A11Y-02 lets nothing take its place while it is in use, and then the latest', () => {
    const editor = renderPage();
    show(deleted());
    act(() => {
      undo().focus();
    });
    show({ message: 'Exported' });
    show({ message: 'Saved' });
    expect(place().textContent).toBe('Block deletedUndo');
    expect(document.activeElement).toBe(undo());
    act(() => {
      editor.focus();
    });
    expect(place().textContent).toBe('Saved');
    pass(8000);
    expect(place().textContent).toBe('');
  });

  it('M00-06d does its action once the focus is back, and goes', () => {
    const editor = renderPage();
    const focused: unknown[] = [];
    show(
      deleted(() => {
        focused.push(document.activeElement);
      }),
    );
    act(() => {
      undo().focus();
    });
    fireEvent.click(undo());
    expect(focused).toEqual([editor]);
    expect(place().textContent).toBe('');
  });

  it('M00-06d stays when its action has something to say', () => {
    renderPage();
    show(
      deleted(() => {
        showToast({ message: 'That did not work' });
      }),
    );
    fireEvent.click(undo());
    expect(place().textContent).toBe('That did not work');
  });

  it('A11Y-02 gives the focus back at Escape, before the next one comes', () => {
    const editor = renderPage();
    show(deleted());
    act(() => {
      undo().focus();
    });
    show({ message: 'Exported' });
    fireEvent.keyDown(undo(), { key: 'Escape' });
    expect(document.activeElement).toBe(editor);
    expect(place().textContent).toBe('Exported');
  });

  it('M00-06d leaves nothing behind for the next window', () => {
    renderPage();
    show(deleted());
    cleanup();
    renderPage();
    expect(place().textContent).toBe('');
  });
});
