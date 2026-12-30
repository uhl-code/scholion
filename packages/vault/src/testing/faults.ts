// Faults on demand for the memory adapter (docs/tech/storage-sync.md#storage-adapters): each is for
// the next step that fits, without a clock and without chance.
import type { DeviceFault, DeviceStep, MemoryFSOptions } from '../memory.ts';
import type { StorageError } from '../storage.ts';

type Step = DeviceStep['step'];

export interface Faults {
  /** For `createMemoryFS`. */
  readonly device: NonNullable<MemoryFSOptions['device']>;
  /** The next step of this kind fails; of a write `written` bytes arrive before it does. */
  fail(step: Step, error: StorageError, written?: number): void;
  /** The app is gone once so many bytes of the next write have arrived. */
  stopAfter(written: number): void;
  /** The app is gone when all of the next write has arrived, but is not in place yet. */
  stopBeforeInPlace(): void;
  /** The next step of this kind waits for the function that comes back. */
  hold(step: Step): () => void;
}

export function createFaults(): Faults {
  const planned: { step: Step; fault: DeviceFault | Promise<undefined> }[] = [];
  const error: StorageError = { code: 'failed' };
  return {
    device({ step }) {
      const at = planned.findIndex((plan) => plan.step === step);
      return at === -1 ? undefined : planned.splice(at, 1)[0]?.fault;
    },
    fail(step, reason, written = 0) {
      planned.push({ step, fault: { error: reason, written } });
    },
    stopAfter(written) {
      planned.push({ step: 'write', fault: { error, written, stops: true } });
    },
    stopBeforeInPlace() {
      planned.push({ step: 'rename', fault: { error, stops: true } });
    },
    hold(step) {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      planned.push({ step, fault: promise });
      return () => {
        resolve(undefined);
      };
    },
  };
}
