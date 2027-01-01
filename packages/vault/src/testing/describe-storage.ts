// Makes tests of the checks. An adapter's own test calls `describeStorage` with a way to open it on
// an empty storage.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_CHECKS, type StorageCheck, type StorageUnderTest } from './contract.ts';

/** CI is many times slower than a laptop, and some checks wait until a browser gives a file free. */
const TIME_LIMIT = 60_000;

export function describeStorage(name: string, create: () => Promise<StorageUnderTest>): void {
  describeChecks(`${name} keeps the contract of VaultFS`, STORAGE_CHECKS, create);
}

export function describeChecks<Storage extends StorageUnderTest>(
  title: string,
  checks: readonly StorageCheck<Storage>[],
  create: () => Promise<Storage>,
): void {
  describe(title, () => {
    let storage: Storage;
    beforeEach(async () => {
      storage = await create();
    });
    afterEach(async () => {
      await storage.dispose?.();
    });

    // Not `it.each`, which would read a "%" or "$" in a name.
    for (const check of checks) {
      it(
        check.name,
        async () => {
          await check.run(storage, (actual, expected) => {
            expect(actual).toEqual(expected);
          });
        },
        TIME_LIMIT,
      );
    }
  });
}
