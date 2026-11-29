import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setCount(count + 1);
      }}
    >
      Pressed {count}
    </button>
  );
}

it('M00-13 component tests render React into happy-dom and find elements by role', async () => {
  render(<Counter />);
  fireEvent.click(screen.getByRole('button', { name: 'Pressed 0' }));
  expect(await screen.findByRole('button', { name: 'Pressed 1' })).toBeInstanceOf(
    HTMLButtonElement,
  );
});

it('M00-13 the next component test starts with an empty document', () => {
  expect(document.body.childElementCount).toBe(0);
});
