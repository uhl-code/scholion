import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './button.tsx';
import { Menu, type MenuGroups } from './menu.tsx';
import { LeaveProvider } from './open.tsx';
import { Select, SelectField, type SelectOption } from './select.tsx';

afterEach(cleanup);

type Style = 'footnotes' | 'numbers' | 'german';
const STYLES: readonly SelectOption<Style>[] = [
  { value: 'footnotes', label: 'Footnotes' },
  { value: 'numbers', label: 'Numbers' },
  { value: 'german', label: 'Wie im Kommentar', lang: 'de' },
];

interface ChoiceProps {
  readonly first: Style;
  readonly onChange?: (value: Style) => void;
}

function Choice({ first, onChange }: ChoiceProps) {
  const [value, setValue] = useState(first);
  return (
    <Select
      label="Citations:"
      options={STYLES}
      value={value}
      onChange={(chosen) => {
        setValue(chosen);
        onChange?.(chosen);
      }}
    />
  );
}

const isOpen = (role: 'listbox' | 'menu'): boolean => screen.queryByRole(role) !== null;

describe('a select', () => {
  it('A11Y-02 is a button named by its label and its value', () => {
    render(<Choice first="german" />);
    const button = screen.getByRole('button', { name: 'Citations: Wie im Kommentar' });
    expect(button.querySelector('[lang=de]')?.textContent).toBe('Wie im Kommentar');
    expect(button.getAttribute('aria-haspopup')).toBe('listbox');
  });

  it('M00-06a chooses only in its open list: a letter or an arrow on the button changes nothing', () => {
    const change = vi.fn();
    render(<Choice first="footnotes" onChange={change} />);
    for (const key of ['n', 'ArrowRight']) {
      fireEvent.keyDown(screen.getByRole('button'), { key });
      fireEvent.keyUp(screen.getByRole('button'), { key });
    }
    expect(change).not.toHaveBeenCalled();
    expect(isOpen('listbox')).toBe(false);
  });

  it('M00-06a marks the current entry and says once what was chosen', () => {
    const change = vi.fn();
    render(<Choice first="numbers" onChange={change} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('Numbers');
    fireEvent.click(screen.getByRole('option', { name: 'Wie im Kommentar' }));
    expect(change.mock.calls).toEqual([['german']]);
    expect(isOpen('listbox')).toBe(false);
    expect(screen.getByRole('button', { name: 'Citations: Wie im Kommentar' })).toBeTruthy();
  });

  it('A11Y-02 gives the focus back in the moment in which it closes', () => {
    render(<Choice first="footnotes" />);
    const button = screen.getByRole('button');
    act(() => {
      button.focus();
    });
    fireEvent.click(button);
    const option = screen.getByRole('option', { name: 'Footnotes' });
    act(() => {
      option.focus();
    });
    fireEvent.keyDown(option, { key: 'Escape' });
    expect(isOpen('listbox')).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('M00-06a leaves the choice alone when it closes with Escape', () => {
    const change = vi.fn();
    render(<Choice first="numbers" onChange={change} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.keyDown(screen.getByRole('option', { selected: true }), { key: 'Escape' });
    expect(isOpen('listbox')).toBe(false);
    expect(change).not.toHaveBeenCalled();
  });

  it('A11Y-02 has a name inside its list, because the page behind is inert', () => {
    render(<Choice first="numbers" />);
    fireEvent.click(screen.getByRole('button'));
    for (const role of ['dialog', 'listbox']) {
      const named = screen.getByRole(role, { name: 'Citations:' });
      const name = document.getElementById(named.getAttribute('aria-labelledby') ?? '');
      expect(screen.getByRole('dialog').contains(name), role).toBe(true);
    }
  });

  it('M00-06a does not open while it is disabled', () => {
    render(<Select label="A" options={STYLES} value="numbers" onChange={vi.fn()} isDisabled />);
    fireEvent.click(screen.getByRole('button'));
    expect(isOpen('listbox')).toBe(false);
  });
});

describe('a select in a form', () => {
  it('A11Y-02 is named by its label and its value and described by its help', () => {
    const change = vi.fn();
    render(
      <SelectField
        label="Citations"
        description="For the whole project"
        options={STYLES}
        value="numbers"
        onChange={change}
      />,
    );
    const button = screen.getByRole('button', { name: 'Citations Numbers' });
    const help = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toBe('For the whole project');

    // As in the forms of the systems; in the select above the same key does nothing.
    fireEvent.keyDown(button, { key: 'f' });
    expect(change.mock.calls).toEqual([['footnotes']]);

    fireEvent.click(screen.getByText('Citations', { selector: 'label, span' }));
    expect(document.activeElement).toBe(button);
    expect(isOpen('listbox')).toBe(false);
  });
});

const actions = (onAction: (id: string) => void): MenuGroups => {
  const entry = (id: string, more = {}) => ({
    id,
    label: id,
    onAction: () => {
      onAction(id);
    },
    ...more,
  });
  return [
    [entry('Delete', { isDestructive: true, shortcut: 'Del' }), entry('Duplicate')],
    [entry('Discard', { isDestructive: true })],
    [entry('Move', { isDisabled: true })],
  ];
};

const showMenu = (onAction: (id: string) => void) =>
  render(<Menu label="This block" trigger={<Button>Block</Button>} groups={actions(onAction)} />);

describe('a menu', () => {
  it('M00-06a puts what takes something away at the end, behind a line', () => {
    showMenu(vi.fn());
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    const parts = [
      ...screen.getByRole('menu').querySelectorAll('[role=menuitem], [role=separator]'),
    ];
    expect(
      parts.map((part) =>
        part.role === 'separator' ? '—' : part.querySelector('span')?.textContent,
      ),
    ).toEqual(['Duplicate', '—', 'Move', '—', 'Delete', 'Discard']);
  });

  it('M00-06a does an action once and closes, and a disabled one does nothing', () => {
    const act = vi.fn();
    showMenu(act);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move' }));
    expect(act).not.toHaveBeenCalled();
    expect(isOpen('menu')).toBe(true);
    fireEvent.click(screen.getByRole('menuitem', { name: /^Delete/ }));
    expect(act.mock.calls).toEqual([['Delete']]);
    expect(isOpen('menu')).toBe(false);
  });

  it('A11Y-02 has a name inside it, and the keys of an entry belong to its name', () => {
    showMenu(vi.fn());
    fireEvent.click(screen.getByRole('button'));
    const menu = screen.getByRole('menu', { name: 'This block' });
    const name = document.getElementById(menu.getAttribute('aria-labelledby') ?? '');
    expect(screen.getByRole('dialog', { name: 'This block' }).contains(name)).toBe(true);
    const remove = screen.getByRole('menuitem', { name: 'Delete Del' });
    expect(remove.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('a view that goes', () => {
  it.each([
    ['listbox', <Choice key="select" first="numbers" />],
    [
      'menu',
      <Menu key="menu" label="A" trigger={<Button>Block</Button>} groups={actions(vi.fn())} />,
    ],
  ] as const)('A11Y-02 takes its open %s with it', (role, control: ReactNode) => {
    const closers = new Set<() => void>();
    const onLeave = (close: () => void) => {
      closers.add(close);
      return () => closers.delete(close);
    };
    render(<LeaveProvider onLeave={onLeave}>{control}</LeaveProvider>);
    expect(closers.size, 'closed, it waits for nothing').toBe(0);
    fireEvent.click(screen.getByRole('button'));
    expect(isOpen(role)).toBe(true);
    act(() => {
      for (const close of closers) close();
    });
    expect(isOpen(role)).toBe(false);
    expect(closers.size).toBe(0);
  });
});
