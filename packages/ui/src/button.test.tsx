import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './button.tsx';
import { ButtonLink } from './button-link.tsx';
import { IconButton } from './icon-button.tsx';

afterEach(cleanup);

describe('a button', () => {
  it('M00-06 does its action once per press', () => {
    const press = vi.fn();
    render(<Button onPress={press}>Compare</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('M00-06 does nothing while it is disabled', () => {
    const press = vi.fn();
    render(
      <Button isDisabled onPress={press}>
        Compare
      </Button>,
    );
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(press).not.toHaveBeenCalled();
  });

  it('A11Y-02 keeps its label and stays reachable while it waits, and takes no second press', () => {
    const press = vi.fn();
    const show = (loading?: string) => (
      <Button icon={<svg data-testid="icon" />} loading={loading} onPress={press}>
        Look up
      </Button>
    );
    const { rerender } = render(show());
    expect(screen.queryByTestId('icon')).not.toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();

    rerender(show('Looking up the DOI'));
    const button = screen.getByRole('button');
    expect(screen.queryByTestId('icon')).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe('Looking up the DOI');
    // Computed from its contents, where this library takes only the value of a progress bar.
    expect(screen.getByRole('button', { name: 'Looking up the DOI Look up' })).toBe(button);
    expect(button.textContent).toBe('Look up');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button);
    expect(press).not.toHaveBeenCalled();
  });

  it('M00-06 looks the same as a link and as a button', () => {
    render(
      <>
        <Button kind="primary">Open</Button>
        <ButtonLink href="/">Open</ButtonLink>
      </>,
    );
    expect(screen.getByRole('link').className).toBe(screen.getByRole('button').className);
  });
});

describe('an icon button', () => {
  it('A11Y-02 has its label as its name, and no state when it is an action', () => {
    render(
      <IconButton label="Close">
        <svg aria-hidden="true" />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button.hasAttribute('aria-pressed')).toBe(false);
  });

  it.each([true, false])('A11Y-02 says whether it is on: %s', (isSelected) => {
    render(
      <IconButton label="Inspector" isSelected={isSelected}>
        <svg aria-hidden="true" />
      </IconButton>,
    );
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe(String(isSelected));
  });
});
