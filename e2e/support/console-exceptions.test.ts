// The console guard's exceptions (support/test.ts) are for the spike lab's known library errors and
// for the guards' own self-test only: the app's specs name none (docs/tech/quality.md).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const E2E = fileURLToPath(new URL('..', import.meta.url));
const ALLOWED = ['lab/', 'guards/'];

/** Spec and fixture files of the end-to-end tests, relative to e2e/. */
function specs(folder: string): string[] {
  return readdirSync(path.join(E2E, folder), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) {
      return ['node_modules', 'test-results'].includes(entry.name) ? [] : specs(relative);
    }
    return /\.(spec|fixture)\.ts$/.test(entry.name) ? [relative] : [];
  });
}

describe('console exceptions', () => {
  it('M00-11c only the spike lab and the guards self-test name console exceptions', () => {
    const naming = specs('').filter((file) =>
      readFileSync(path.join(E2E, file), 'utf8').includes('consoleExceptions'),
    );
    expect(naming.length).toBeGreaterThan(0);
    expect(naming.filter((file) => !ALLOWED.some((folder) => file.startsWith(folder)))).toEqual([]);
  });
});
