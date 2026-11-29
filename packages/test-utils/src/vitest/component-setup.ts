// Setup file of the `component` project. Vitest's globals are off, so Testing Library cannot
// register its own cleanup; without it, one test's render would leak into the next.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
