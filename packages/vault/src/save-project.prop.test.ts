// A project lives through many starts of the app, and its storage fails and ends wherever it likes.
import { must, runStep, type Step, step } from '@scholion/core/testing';
import * as fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import { createFaults } from './testing/faults.ts';
import { App, DEVICE_ID, load, settled, type StoredFiles } from './testing/project-app.ts';

// Checksums at once instead of in another thread: so one turn of the event loop is enough for
// everything that waits, and a seed always gives the same. They only have to find what was cut off.
vi.mock('@scholion/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@scholion/crypto')>()),
  sha256: (bytes: Uint8Array) => {
    const sums = new Uint32Array(8).fill(1);
    for (const [at, byte] of bytes.entries()) {
      sums[at % 8] = Math.imul((sums[at % 8] ?? 0) ^ byte, 0x01000193) + at;
    }
    return Promise.resolve(new Uint8Array(sums.buffer));
  },
}));

type Action =
  | { readonly kind: 'edit'; readonly step: Exclude<Step, { kind: 'sync' }> }
  | { readonly kind: 'pass'; readonly ms: number }
  | { readonly kind: 'store' }
  | { readonly kind: 'fail'; readonly at: 'write' | 'rename' };

interface Life {
  readonly deviceId: string;
  readonly actions: readonly Action[];
  readonly end:
    | { readonly kind: 'closed' }
    /** Without a warning: in the middle of an action, or while so many bytes are being written. */
    | { readonly kind: 'killed'; readonly after: number; readonly written: number | 'all' | null };
}

const edit = step
  .filter((each) => each.kind !== 'sync')
  .map((each): Action => ({ kind: 'edit', step: each }));
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 8, arbitrary: edit },
  { weight: 5, arbitrary: fc.record({ kind: fc.constant('pass'), ms: fc.nat({ max: 1_500 }) }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'store' }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('fail'),
      at: fc.constantFrom<'write' | 'rename'>('write', 'rename'),
    }),
  },
);
const life: fc.Arbitrary<Life> = fc.record({
  deviceId: fc.constantFrom(DEVICE_ID, 'dev-0000else'),
  actions: fc.array(action, { maxLength: 12 }),
  end: fc.oneof(
    fc.constant({ kind: 'closed' } as const),
    fc.record({
      kind: fc.constant('killed'),
      after: fc.nat({ max: 12 }),
      written: fc.oneof(fc.nat({ max: 400 }), fc.constantFrom('all', null)),
    }),
  ),
});

/** Up to five starts of the app and as many checks in every run. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 200;

it(
  'VER-01 a reload restores exactly what was stored, and loses nothing confirmed',
  async () => {
    await fc.assert(
      fc.property(fc.array(life, { minLength: 1, maxLength: 5 }), async (lives) => {
        const files: StoredFiles = new Map();
        let before: { readonly app: App; readonly confirmed: Versions } | undefined;
        for (const [index, { deviceId, actions, end }] of lives.entries()) {
          const faults = createFaults();
          const options = { files, seed: index + 1, deviceId, device: faults.device };
          if (before !== undefined) await expectSame(files, before);
          const app = hasProject(files) ? await App.open(options) : App.create(options);
          expect(app.notices).toEqual([]);
          before = { app, confirmed: await live(app, faults, actions, end) };
        }
        if (before !== undefined) await expectSame(files, before);
      }),
    );
  },
  TIMEOUT_MS,
);

/** Whether the first file of the project has arrived at all. */
const hasProject = (files: StoredFiles): boolean =>
  [...files.keys()].some((path) => path.endsWith('.loro'));

type Versions = ReadonlyMap<string, number>;
const versionOf = ({ device }: App): Versions => device.doc.oplogVersion().toJSON();

/** Goes through all of it, and gives what the app said was stored. */
async function live(
  app: App,
  faults: ReturnType<typeof createFaults>,
  actions: readonly Action[],
  end: Life['end'],
): Promise<Versions> {
  let confirmed: Versions = new Map();
  let hasFaults = false;
  let waited = 0;
  for (const [index, each] of actions.entries()) {
    if (end.kind === 'killed' && end.after === index) {
      if (end.written === null) return confirmed;
      if (end.written === 'all') faults.stopBeforeInPlace();
      else faults.stopAfter(end.written);
      hasFaults = true;
    }
    if (each.kind === 'edit') {
      runStep(app.device, each.step, `w${String(index)}`);
      waited = 0;
    } else if (each.kind === 'pass') {
      await app.pass(each.ms, 1);
      waited += each.ms;
    } else if (each.kind === 'store') {
      const isStored = await app.writer.store();
      expect(isStored).toBe(app.writer.state.kind === 'saved');
    } else {
      faults.fail(each.at, { code: 'full' }, 50);
      hasFaults = true;
    }
    // Every change is stored within a second.
    if (waited >= 1_000 && !hasFaults) expect(app.writer.state).toEqual({ kind: 'saved' });
    if (app.writer.state.kind === 'saved') confirmed = versionOf(app);
  }
  if (end.kind === 'closed') {
    for (let attempt = 0; attempt < 15 && !(await app.writer.store()); attempt++);
    expect(app.writer.state).toEqual({ kind: 'saved' });
    confirmed = versionOf(app);
  }
  expect(app.errors).toEqual([]);
  // One that was killed never comes to its end.
  void app.writer.free();
  await settled(1);
  return confirmed;
}

/** What is stored: nothing less than the app said, and nothing else than what its author wrote. */
async function expectSame(
  files: StoredFiles,
  { app, confirmed }: { readonly app: App; readonly confirmed: Versions },
): Promise<void> {
  const { doc } = app.device;
  const { result, notices } = await load(files, { seed: 999 });
  expect(notices).toEqual([]);
  if (!result.ok) {
    expect([result.error, confirmed.size]).toEqual([{ code: 'nothing-stored' }, 0]);
    expect(hasProject(files)).toBe(false);
    return;
  }
  const stored = result.value.oplogVersion().toJSON() as Versions;
  for (const [peer, count] of confirmed) expect(stored.get(peer)).toBeGreaterThanOrEqual(count);
  const then = doc.forkAt(result.value.oplogFrontiers());
  expect(result.value.toJSON()).toEqual(then.toJSON());
  const fromHistory = must((await load(files, { isFromHistory: true })).result);
  expect(fromHistory.toJSON()).toEqual(then.toJSON());
  fromHistory.free();
  then.free();
  result.value.free();
  app.device.free();
}
