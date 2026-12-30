import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { createMemoryFS, type MemoryFile } from './memory.ts';
import type { VaultFS } from './storage.ts';
import { bytesOf } from './testing/contract.ts';
import { createFaults } from './testing/faults.ts';

const path = fc.constantFrom('a', 'b', 'c/1', 'c/2', 'c/d/1', 'e/1');
const fault = fc.option(
  fc.record({ at: fc.constantFrom('write', 'rename'), written: fc.nat(300), stops: fc.boolean() }),
  { freq: 2 },
);
const write = fc.record({
  kind: fc.constant('write'),
  path,
  length: fc.nat(300),
  mode: fc.constantFrom('create', 'replace'),
  fault,
});
const step = fc.oneof(
  { weight: 4, arbitrary: write },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('remove'), path }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('rename'), path, to: path }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('restart') }) },
);

/** Every file that the folders lead to, with its content. */
async function everything(fs: VaultFS, folder = ''): Promise<Map<string, number[]>> {
  const found = new Map<string, number[]>();
  const list = await fs.list(folder);
  if (!list.ok) throw new Error(list.error.code);
  for (const { kind, name } of list.value) {
    const at = folder === '' ? name : `${folder}/${name}`;
    if (kind === 'folder') {
      for (const [below, content] of await everything(fs, at)) found.set(below, content);
      continue;
    }
    const read = await fs.read(at, 300);
    if (!read.ok) throw new Error(read.error.code);
    found.set(at, [...read.value]);
  }
  return found;
}

it('STO-02 whatever fails or stops, every file is as the last successful step left it', async () => {
  const seen = { failed: 0, stopped: 0 };
  await fc.assert(
    fc.property(fc.array(step, { minLength: 10, maxLength: 25 }), async (steps) => {
      const files = new Map<string, MemoryFile>();
      const expected = new Map<string, number[]>();
      let faults = createFaults();
      let fs = createMemoryFS({ files, device: faults.device });
      const restart = (): void => {
        faults = createFaults();
        fs = createMemoryFS({ files, device: faults.device });
      };
      for (const [index, action] of steps.entries()) {
        if (action.kind === 'restart') restart();
        else if (action.kind === 'remove') {
          expect((await fs.remove(action.path)).ok).toBe(expected.delete(action.path));
        } else if (action.kind === 'rename') {
          const content = expected.get(action.path);
          if ((await fs.rename(action.path, action.to)).ok) {
            if (content === undefined) throw new Error('A file that is not there was moved.');
            expected.delete(action.path);
            expected.set(action.to, content);
          }
        } else {
          const data = bytesOf(action.length, index);
          if (action.mode === 'create' && expected.has(action.path)) {
            expect(await fs.write(action.path, data, 'create')).toMatchObject({ ok: false });
            continue;
          }
          if (action.fault !== null) {
            const { at, written, stops } = action.fault;
            if (!stops) faults.fail(at, { code: 'full' }, written);
            else if (at === 'write') faults.stopAfter(written);
            else faults.stopBeforeInPlace();
            seen[stops ? 'stopped' : 'failed'] += 1;
          }
          const { ok } = await fs.write(action.path, data, action.mode);
          expect(ok).toBe(action.fault === null);
          if (ok) expected.set(action.path, [...data]);
          if (action.fault?.stops === true) restart();
        }
        expect(await everything(fs)).toEqual(expected);
      }
    }),
  );
  expect(Math.min(seen.failed, seen.stopped)).toBeGreaterThan(20);
});
