import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AppMark } from './app-mark.tsx';

it('A11Y-02 a screen reader hears nothing of the mark, because the name stands beside it', () => {
  const { container } = render(<AppMark />);
  expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
});
