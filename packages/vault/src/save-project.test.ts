// When the changes of an author are stored, and what happens when that fails.
import { trap } from './testing/trap.ts';
import { describe, expect, it, vi } from 'vitest';
import { MAX_FILE_BYTES } from './data-file.ts';
import { createFaults } from './testing/faults.ts';
import { App, DEVICE_ID, FOLDER, load, settled } from './testing/project-app.ts';

const names = ({ files }: App): string[] =>
  [...files.keys()].map((path) => path.slice(`${FOLDER}/.scholion/sync/${DEVICE_ID}/`.length));
const file = (app: App, counter: number): string =>
  `${app.device.doc.peerIdStr}-${String(counter)}.loro`;

describe('a project that is being written', () => {
  it('VER-01 is stored once the author has paused', async () => {
    const app = App.create();
    expect(app.states).toEqual([{ kind: 'unsaved' }]);
    await app.pass(299);
    app.write('Eins');
    await app.pass(299);
    expect(app.files.size).toBe(0);
    await app.pass(1);
    expect(names(app)).toEqual([file(app, 1)]);
    expect(app.states).toEqual([{ kind: 'unsaved' }, { kind: 'saved' }]);
    expect(app.clock.count).toBe(0);

    app.write('Zwei');
    await app.pass(300);
    expect(names(app)).toEqual([file(app, 1), file(app, 2)]);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Zwei', 'Eins']);
  });

  it('VER-01 is stored every second while the author writes without a pause', async () => {
    const app = App.create();
    for (let time = 0; time < 2_000; time += 100) {
      app.write(String(time));
      await app.pass(100);
    }
    expect(app.files.size).toBe(2);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toHaveLength(20);
  });

  it('VER-01 is stored at once when the app is asked to', async () => {
    const app = App.create();
    app.write('Eins');
    expect(await app.writer.store()).toBe(true);
    expect(app.writer.state).toEqual({ kind: 'saved' });
    expect(app.clock.count).toBe(0);
    expect(await app.writer.store()).toBe(true);
    expect(app.files.size).toBe(1);
  });

  it('VER-01 counts as stored only with what was written in the meantime', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    const goOn = faults.hold('write');
    const first = app.writer.store();
    await settled();
    app.write('Währenddessen');
    const second = app.writer.store();
    const goOnAgain = faults.hold('write');
    goOn();
    await settled();
    expect(app.states).toEqual([{ kind: 'unsaved' }]);
    goOnAgain();
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(app.states).toEqual([{ kind: 'unsaved' }, { kind: 'saved' }]);
    expect(names(app)).toEqual([file(app, 1), file(app, 2)]);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Währenddessen']);
  });

  it('VER-01 is stored later, while a slow write holds up the next one', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    const goOn = faults.hold('write');
    await app.pass(300);
    app.write('Eins');
    await app.pass(1_000);
    app.write('Zwei');
    goOn();
    await settled();
    expect(app.writer.state).toEqual({ kind: 'saved' });
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Zwei', 'Eins']);
  });
});

describe('storage that fails', () => {
  it('VER-01 is tried again with the next change, and every five seconds without one', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    for (let time = 0; time < 3; time++) faults.fail('write', { code: 'full' }, 7);
    const failed = { kind: 'failed', error: { code: 'full' } };
    await app.pass(300);
    expect(app.writer.state).toEqual(failed);
    await app.pass(4_999);
    expect(app.states).toEqual([{ kind: 'unsaved' }, failed]);
    await app.pass(1);
    expect(app.states).toEqual([{ kind: 'unsaved' }, failed, failed]);

    app.write('Eins');
    await app.pass(300);
    expect(app.states).toHaveLength(4);
    expect(app.files.size).toBe(0);
    await app.pass(5_000);
    expect(app.writer.state).toEqual({ kind: 'saved' });
    expect(app.clock.count).toBe(0);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Eins']);
  });

  it('VER-01 is stored a second later, too, if the failure took its time', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    const goOn = faults.hold('write');
    faults.fail('rename', { code: 'full' });
    const writeFor = async (ms: number): Promise<void> => {
      for (let time = 0; time < ms; time += 100) {
        app.write(String(time));
        await app.pass(100);
      }
    };
    await app.pass(300);
    // The author goes on, and the limit passes while the file is still being written.
    await writeFor(1_200);
    goOn();
    await settled();
    expect(app.writer.state.kind).toBe('failed');
    await writeFor(1_000);
    expect(app.files.size).toBe(1);
  });

  it('VER-01 is stored piece by piece if it is too much for one file by now', async () => {
    const app = App.create();
    await app.writer.store();
    for (const title of ['Eins', 'Zwei', 'Drei']) app.write(title.repeat(1_000));
    const limit = vi.spyOn(MAX_FILE_BYTES, 'update', 'get').mockReturnValue(10_000);
    expect(await app.writer.store()).toBe(true);
    limit.mockRestore();
    expect(app.writer.state).toEqual({ kind: 'saved' });
    expect(app.files.size).toBeGreaterThan(2);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toHaveLength(3);
  });

  it('VER-01 tells whoever asked', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    faults.fail('rename', { code: 'denied' });
    expect(await app.writer.store()).toBe(false);
    expect(app.writer.state).toEqual({ kind: 'failed', error: { code: 'denied' } });
    expect(await app.writer.store()).toBe(true);
  });

  it('VER-01 writes the next file where one is there that seemed to have failed', async () => {
    const app = App.create();
    await app.writer.store();
    const [path, stored] = [...app.files][0] ?? [];
    if (path === undefined || stored === undefined) throw new Error('Nothing stored');
    app.files.set(path.replace('-1.loro', '-2.loro'), stored);
    app.write('Eins');
    expect(await app.writer.store()).toBe(true);
    expect(names(app)).toEqual([file(app, 1), file(app, 2), file(app, 3)]);
    expect(app.files.get(path)).toBe(stored);
  });

  it('VER-01 a mistake of ours is reported and tried again as well', async () => {
    const app = App.create({ deviceId: 'not a name' });
    await app.pass(300);
    expect(app.errors).toEqual([expect.any(TypeError)]);
    expect(app.writer.state).toEqual({ kind: 'failed', error: { code: 'failed' } });
    expect(app.clock.count).toBe(1);
  });
});

describe('the end', () => {
  it('VER-01 of several files that are to be stored none comes before one that failed', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    await app.pass(300);
    app.write('Eins');
    app.write('Zwei');
    app.device.layer.failed(trap('unreachable'));
    faults.fail('write', { code: 'full' });
    expect(await app.writer.store()).toBe(false);
    expect(names(app)).toEqual([file(app, 1)]);
    expect(await app.writer.store()).toBe(true);
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Zwei', 'Eins']);
  });

  it('VER-01 what was written before Loro failed is stored', async () => {
    const app = App.create();
    await app.pass(300);
    app.write('Eins');
    app.write('Zwei');
    app.device.layer.failed(trap('unreachable'));
    await app.pass(300);
    expect(app.writer.state).toEqual({ kind: 'saved' });
    expect((await App.open({ files: app.files, seed: 2 })).titles).toEqual(['Zwei', 'Eins']);
    await app.writer.free();
  });

  it('VER-01 nothing is written any more once the writer is freed', async () => {
    const app = App.create();
    await app.writer.store();
    app.write('Eins');
    await app.writer.free();
    app.write('Zwei');
    expect(app.clock.count).toBe(0);
    expect(await app.writer.store()).toBe(false);
    expect(app.files.size).toBe(1);
  });

  it('VER-01 a writer that is freed never says that everything is stored', async () => {
    const app = App.create();
    await app.writer.store();
    await app.writer.free();
    app.write('Eins');
    expect(await app.writer.store()).toBe(false);
  });

  it('VER-01 a write that is under way when the writer is freed is not followed by another', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    const goOn = faults.hold('write');
    const storing = app.writer.store();
    await settled();
    app.write('Eins');
    const end = vi.fn();
    const freeing = app.writer.free().then(end);
    await settled();
    expect(end).not.toHaveBeenCalled();
    goOn();
    await freeing;
    expect(app.files.size).toBe(1);
    expect(await storing).toBe(false);
    expect(app.files.size).toBe(1);
    expect((await load(app.files)).notices).toEqual([]);
  });

  it('VER-01 nor by what was written one by one before Loro failed', async () => {
    const faults = createFaults();
    const app = App.create({ device: faults.device });
    for (const title of ['Eins', 'Zwei', 'Drei']) app.write(title);
    app.device.layer.failed(trap('unreachable'));
    const goOn = faults.hold('write');
    const storing = app.writer.store();
    await settled();
    const freeing = app.writer.free();
    goOn();
    await freeing;
    expect(await storing).toBe(false);
    await settled();
    expect(names(app)).toEqual([file(app, 1)]);
  });

  it.each(['full', undefined] as const)(
    'VER-01 nobody hears of the last write of a writer that is freed (%s)',
    async (code) => {
      const faults = createFaults();
      const app = App.create({ device: faults.device });
      const goOn = faults.hold('write');
      if (code !== undefined) faults.fail('rename', { code });
      const storing = app.writer.store();
      await settled();
      const freeing = app.writer.free();
      goOn();
      await freeing;
      expect(await storing).toBe(false);
      expect(app.files.size).toBe(code === undefined ? 1 : 0);
      expect(app.states).toEqual([{ kind: 'unsaved' }]);
      expect(app.clock.count).toBe(0);
    },
  );
});
