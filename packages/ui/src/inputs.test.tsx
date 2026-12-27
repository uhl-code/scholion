import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './segmented-control.tsx';
import { TextField } from './text-field.tsx';

afterEach(cleanup);

/** The texts that `aria-describedby` points to, in the order a screen reader reads them. */
const described = (element: HTMLElement): string[] =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent ?? `nothing has the ID ${id}`);

describe('a text field', () => {
  it('A11Y-02 is named by its label, and nothing describes it without a help text', () => {
    render(<TextField label="Title" />);
    const field = screen.getByRole('textbox', { name: 'Title' });
    expect(described(field)).toEqual([]);
    expect(field.hasAttribute('aria-invalid')).toBe(false);
  });

  it('A11Y-02 is described by its help and its error, and keeps what was typed', () => {
    const show = (error?: string) => (
      <TextField
        label="DOI"
        description="Begins with 10."
        {...(error === undefined ? {} : { error })}
      />
    );
    const { rerender } = render(show());
    const field = screen.getByRole<HTMLInputElement>('textbox');
    expect(described(field)).toEqual(['Begins with 10.']);
    fireEvent.change(field, { target: { value: '11.1000' } });

    rerender(show('This is no DOI.'));
    expect(screen.getByRole('textbox')).toBe(field);
    expect(field.value).toBe('11.1000');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(described(field)).toEqual(['Begins with 10.', 'This is no DOI.']);

    rerender(show());
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(described(field)).toEqual(['Begins with 10.']);
    expect(screen.queryByText('This is no DOI.')).toBeNull();
  });

  it('A11Y-02 has a live region for its error before there is one', () => {
    const { rerender } = render(<TextField label="DOI" />);
    const region = document.querySelector('[aria-live=polite]');
    expect(region?.textContent).toBe('');
    rerender(<TextField label="DOI" error="This is no DOI." />);
    expect(document.querySelector('[aria-live=polite]')).toBe(region);
    expect(region?.textContent).toBe('This is no DOI.');
  });

  it('A11Y-02 takes an empty error for none', () => {
    render(<TextField label="DOI" error="" />);
    expect(screen.getByRole('textbox').hasAttribute('aria-invalid')).toBe(false);
    expect(document.querySelector('[aria-live=polite]')?.childElementCount).toBe(0);
  });

  describe('that finds an error when it loses the focus', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    function Checked() {
      const [isWrong, setIsWrong] = useState(false);
      return (
        <TextField
          label="DOI"
          error={isWrong ? 'This isn’t a DOI.' : undefined}
          onBlur={() => {
            setIsWrong(true);
          }}
        />
      );
    }
    const isShown = () => screen.queryByText('This isn’t a DOI.') !== null;
    const wait = (time: number) => {
      act(() => {
        vi.advanceTimersByTime(time);
      });
    };
    const leave = () => {
      const field = screen.getByRole('textbox');
      field.focus();
      act(() => {
        field.blur();
      });
    };

    it('M00-06b shows it at once with the keyboard', () => {
      render(<Checked />);
      leave();
      expect(isShown()).toBe(true);
    });

    it('M00-06b waits for the click of a press that is under way, however long it takes', () => {
      render(<Checked />);
      fireEvent.pointerDown(document.body);
      leave();
      wait(5000);
      expect(isShown()).toBe(false);
      fireEvent.pointerUp(document.body);
      fireEvent.click(document.body);
      expect(isShown()).toBe(false);
      wait(0);
      expect(isShown()).toBe(true);
    });

    it('M00-06b waits for the click of a finger that is lifted already, and not for ever', () => {
      render(<Checked />);
      fireEvent.pointerDown(document.body);
      fireEvent.pointerUp(document.body);
      leave();
      expect(isShown()).toBe(false);
      wait(300);
      expect(isShown()).toBe(true);
    });

    it('M00-06b shows it when the press turns into scrolling', () => {
      render(<Checked />);
      fireEvent.pointerDown(document.body);
      leave();
      fireEvent.pointerCancel(document.body);
      wait(0);
      expect(isShown()).toBe(true);
    });
  });

  it('A11Y-02 shows a code from left to right, and lets nothing correct it', () => {
    render(<TextField label="DOI" isCode />);
    const field = screen.getByRole('textbox');
    expect(field.getAttribute('dir')).toBe('ltr');
    expect(field.getAttribute('autocapitalize')).toBe('none');
    expect(field.getAttribute('spellcheck')).toBe('false');
    expect(screen.getByText('DOI').closest('[dir]')).toBeNull();
  });

  it('M00-06b gives its text to whoever listens, and none while it is disabled', () => {
    const change = vi.fn();
    const { rerender } = render(<TextField label="Title" onChange={change} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Peace' } });
    expect(change).toHaveBeenCalledExactlyOnceWith('Peace');
    rerender(<TextField label="Title" isDisabled />);
    expect(screen.getByRole('textbox').hasAttribute('disabled')).toBe(true);
  });
});

const VIEWS = [
  { value: 'sketch', label: 'Sketch', icon: <svg aria-hidden="true" /> },
  { value: 'text', label: 'Text' },
  { value: 'canvas', label: 'Canvas' },
] as const;
type View = (typeof VIEWS)[number]['value'];

describe('a segmented control', () => {
  function Views({ onChange }: { readonly onChange: (view: View) => void }) {
    const [view, setView] = useState<View>('text');
    return (
      <SegmentedControl
        aria-label="View"
        segments={VIEWS}
        value={view}
        onChange={(chosen) => {
          setView(chosen);
          onChange(chosen);
        }}
      />
    );
  }
  const chosen = () =>
    screen
      .getAllByRole<HTMLInputElement>('radio')
      .filter(({ checked }) => checked)
      .map(({ value }) => value);

  it('A11Y-02 is a named group of radio buttons, each named by its label', () => {
    render(<Views onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: 'View' })).not.toBeNull();
    for (const { label } of VIEWS)
      expect(screen.getByRole('radio', { name: label })).not.toBeNull();
    expect(chosen()).toEqual(['text']);
  });

  it('A11Y-02 is one stop for Tab, at the chosen segment, and the arrow keys choose', () => {
    const change = vi.fn();
    render(<Views onChange={change} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map(({ tabIndex }) => tabIndex)).toEqual([-1, 0, -1]);
    const press = (key: string) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
      fireEvent.keyUp(document.activeElement ?? document.body, { key });
    };
    radios[1]?.focus();
    press('ArrowRight');
    expect(chosen()).toEqual(['canvas']);
    expect(document.activeElement).toBe(radios[2]);
    press('ArrowRight');
    expect(chosen(), 'round to the first').toEqual(['sketch']);
    press('ArrowLeft');
    expect(chosen(), 'and back').toEqual(['canvas']);
    expect(change.mock.calls).toEqual([['canvas'], ['sketch'], ['canvas']]);
  });

  it('M00-06b tells of a choice once, and of none for the segment that is chosen already', () => {
    const change = vi.fn();
    render(<Views onChange={change} />);
    fireEvent.click(screen.getByText('Text'));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sketch'));
    expect(change).toHaveBeenCalledExactlyOnceWith('sketch');
  });

  it('M00-06b does nothing while it is disabled', () => {
    const change = vi.fn();
    render(
      <SegmentedControl
        aria-label="View"
        segments={VIEWS}
        value="text"
        onChange={change}
        isDisabled
      />,
    );
    fireEvent.click(screen.getByText('Sketch'));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole('radiogroup').getAttribute('aria-disabled')).toBe('true');
  });
});
