// Which files a project is put together from, and what the app hears of the others.
import type { Bytes } from '@scholion/crypto';
import { brokenBy, ProjectLoader, readOutline, versionsIn } from '@scholion/core/document';
import { must, withStateOf } from '@scholion/core/testing';
import { projectKey } from '@scholion/crypto/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DataFileName, readDataFile, writeDataFile } from './data-file.ts';
import { loadProject } from './load-project.ts';
import { Precaution } from './precaution.ts';
import {
  App,
  type AppOptions,
  DEVICE_ID,
  FOLDER,
  load,
  storageOn,
  type StoredFiles,
} from './testing/project-app.ts';
import { paper } from './testing/paper.ts';
import { trap } from './testing/trap.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const KEY = { projectId: 'prj-0000test', key: await projectKey(1) };
const ROOT = `${FOLDER}/.scholion/`;
const OTHER = 'dev-0000else';

/** A session that stores a file of its own for every title. */
async function session(app: App, titles: readonly string[]): Promise<readonly DataFileName[]> {
  const before = new Set(app.files.keys());
  for (const title of titles) {
    app.write(title);
    expect(await app.writer.store()).toBe(true);
  }
  await app.writer.free();
  return [...app.files.keys()].filter((path) => !before.has(path)).map(nameOf);
}
const nameOf = (path: string): DataFileName => path.slice(ROOT.length) as DataFileName;

/** A new project, whose first file is of the first title. */
const create = async (titles: readonly string[], options: AppOptions = {}) => {
  const app = App.create(options);
  return { app, files: app.files, names: await session(app, titles) };
};

/** As a later task will write them, with everything in it that the app has. */
async function snapshot(app: App, name: DataFileName): Promise<void> {
  const payload = new Uint8Array(app.device.doc.export({ mode: 'snapshot' }));
  const versions = must(versionsIn(payload));
  const peer = app.device.doc.peerIdStr;
  const file = { kind: 'snapshot', peer, counter: 0, versions, payload } as const;
  must(await writeDataFile(storageOn(app.files), name, file));
}

async function titlesIn(files: StoredFiles): Promise<unknown> {
  const { result, notices } = await load(files);
  return [
    result.ok ? readOutline(result.value).sections.map(({ title }) => title) : result,
    notices,
  ];
}

/** The same as somebody else would do it to the folder. */
function change(files: StoredFiles, name: DataFileName, edit: (bytes: Bytes) => void): void {
  const file = files.get(ROOT + name);
  if (file === undefined) throw new Error('No such file');
  const bytes = file.bytes.slice();
  edit(bytes);
  files.set(ROOT + name, { ...file, bytes });
}
function rename(files: StoredFiles, from: DataFileName, to: DataFileName): void {
  const file = files.get(ROOT + from);
  if (file === undefined) throw new Error('No such file');
  files.delete(ROOT + from);
  files.set(ROOT + to, file);
}
const at = (names: readonly DataFileName[], index: number): DataFileName => {
  const name = names.at(index);
  if (name === undefined) throw new Error('No such file');
  return name;
};

/** How often each file is read. */
function reads(): { count: Map<string, number>; device: NonNullable<AppOptions['device']> } {
  const count = new Map<string, number>();
  return {
    count,
    device: ({ step, path }) => {
      if (step === 'read') count.set(nameOf(path), (count.get(nameOf(path)) ?? 0) + 1);
      return undefined;
    },
  };
}

describe('a project that is opened', () => {
  it('VER-01 is put together from the files of every session and device', async () => {
    const { files } = await create(['Eins', 'Zwei']);
    await session(await App.open({ files, seed: 2, deviceId: OTHER }), ['Drei']);
    await session(await App.open({ files, seed: 3 }), ['Vier']);
    expect(files.size).toBe(4);
    expect(await titlesIn(files)).toEqual([['Vier', 'Drei', 'Zwei', 'Eins'], []]);
  });

  it('VER-01 takes the best snapshot, and reads no more of a session than is missing', async () => {
    const { app, files, names } = await create(['Eins', 'Zwei', 'Drei']);
    await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
    const later = await App.open({ files, seed: 2 });
    const more = await session(later, ['Vier', 'Fünf']);
    await snapshot(later, `snapshots/${DEVICE_ID}-2.loro`);
    const last = await session(await App.open({ files, seed: 3 }), ['Sechs', 'Sieben']);

    const { count, device } = reads();
    const { result, notices } = await load(files, { device });
    expect(must(result).toJSON()).toEqual((await App.open({ files, seed: 4 })).device.doc.toJSON());
    expect(notices).toEqual([]);
    expect(Object.fromEntries(count)).toEqual({
      [`snapshots/${DEVICE_ID}-1.loro`]: 1,
      [`snapshots/${DEVICE_ID}-2.loro`]: 1,
      [at(names, 2)]: 1,
      [at(more, 1)]: 1,
      [at(last, 0)]: 1,
      [at(last, 1)]: 1,
    });
  });

  it('VER-01 knows the order of ten files and more', async () => {
    const { app, files } = await create(['1', '2', '3', '4', '5']);
    await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
    const second = await App.open({ files, seed: 2 });
    const titles = ['6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16'];
    await session(second, titles.slice(0, 5));
    await snapshot(second, `snapshots/${DEVICE_ID}-2.loro`);
    const taken = vi.spyOn(ProjectLoader.prototype, 'take');
    const more = await App.open({ files, seed: 3 });
    await session(more, titles);
    expect(((await titlesIn(files)) as [string[], unknown])[0]).toHaveLength(21);
    // None had to wait for another one.
    for (const { value } of taken.mock.results) {
      expect(value).toEqual({ ok: true, value: { isComplete: true } });
    }
  });

  it.each([
    { hier: ['Hier', 'Auch hier'], dort: ['Dort'] },
    { hier: ['Hier'], dort: ['Dort', 'Auch dort'] },
  ])(
    'VER-01 takes what only a lesser snapshot has, since update files may be gone',
    async (each) => {
      const { app, files } = await create(['Eins']);
      await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
      const mine = await App.open({ files, seed: 2 });
      const other = await App.open({ files, seed: 3, deviceId: OTHER });
      await session(mine, each.hier);
      await session(other, each.dort);
      await snapshot(mine, `snapshots/${DEVICE_ID}-2.loro`);
      await snapshot(other, `snapshots/${OTHER}-1.loro`);
      for (const path of files.keys()) if (path.startsWith(`${ROOT}sync/`)) files.delete(path);
      const [titles, notices] = (await titlesIn(files)) as [string[], unknown];
      expect(titles.toSorted()).toEqual(['Eins', ...each.hier, ...each.dort].toSorted());
      expect(notices).toEqual([]);
    },
  );

  it('ENC-01 is stored and opened encrypted, and takes in no plain file', async () => {
    const { files } = await create(['Eins', 'Zwei'], { encryption: KEY });
    const planted = await create(['Untergeschoben'], { seed: 2, deviceId: OTHER });
    for (const [path, file] of planted.files) files.set(path, file);
    const { result, notices } = await load(files, { encryption: KEY });
    expect(readOutline(must(result)).sections.map(({ title }) => title)).toEqual(['Zwei', 'Eins']);
    const problem = { code: 'not-encrypted' };
    expect(notices).toEqual([{ name: at(planted.names, 0), isTaken: false, problem }]);
  });

  it('VER-01 gives way between two files, when it is time', async () => {
    const { files } = await create(['Eins', 'Zwei', 'Drei']);
    const note = paper();
    const noted: (string | null)[] = [];
    const breathe = vi.fn(() => {
      if (breathe.mock.calls.length === 2) return undefined;
      return Promise.resolve().then(() => void noted.push(note.text));
    });
    const environment = { randomBytes: (length: number) => new Uint8Array(length) };
    const precaution = new Precaution(note);
    const project = storageOn(files);
    const options = { project, environment, isFromHistory: false, precaution, breathe };
    expect((await loadProject(options)).result.ok).toBe(true);
    expect(breathe).toHaveBeenCalledTimes(3);
    // Whoever closes the page just then has nothing against a file.
    expect(noted).toEqual([null, null]);
  });

  it('VER-01 passes over what sync tools and systems put beside the files', async () => {
    const { files } = await create(['Eins']);
    const stray = { bytes: new Uint8Array(3), modified: 0 };
    files.set(`${ROOT}sync/.DS_Store`, stray);
    files.set(`${ROOT}sync/${DEVICE_ID}/Thumbs.db`, stray);
    files.set(`${ROOT}sync/${DEVICE_ID}/1-1.loro/file`, stray);
    files.set(`${ROOT}snapshots/Thumbs.db`, stray);
    files.set(`${ROOT}snapshots/folder.loro/file`, stray);
    expect(await titlesIn(files)).toEqual([['Eins'], []]);
  });
});

describe('a project that cannot be opened', () => {
  it('VER-01 says that there is none', async () => {
    expect(await load(new Map())).toEqual({
      result: { ok: false, error: { code: 'nothing-stored' } },
      notices: [],
    });
  });

  it.each(['list', 'read'] as const)('VER-01 is not taken for none if %s fails', async (step) => {
    const { files, names } = await create(['Eins']);
    const error = { code: 'denied' } as const;
    const device: AppOptions['device'] = (reached) =>
      reached.step === step ? { error } : undefined;
    expect(await load(files, { device })).toEqual(
      step === 'list'
        ? { result: { ok: false, error }, notices: [] }
        : {
            result: { ok: false, error: { code: 'nothing-readable' } },
            notices: [{ name: at(names, 0), isTaken: false, problem: error }],
          },
    );
  });

  it('VER-01 is not taken for none if there is a file without any changes', async () => {
    const app = App.create();
    const { doc } = app.device;
    const payload = new Uint8Array(doc.export({ mode: 'update', from: doc.oplogVersion() }));
    const file = { kind: 'update', peer: '1', counter: 1, versions: new Map(), payload } as const;
    const name: DataFileName = `sync/${DEVICE_ID}/1-1.loro`;
    must(await writeDataFile(app.project, name, file));
    expect(await load(app.files)).toEqual({
      result: { ok: false, error: { code: 'nothing-readable' } },
      notices: [{ name, isTaken: true, problem: { code: 'other-record' } }],
    });
  });

  it('ENC-01 never opens as a plain one with an encrypted file in it', async () => {
    const { files, names } = await create(['Geheim'], { encryption: KEY });
    const planted = await create(['Untergeschoben'], { seed: 2, deviceId: OTHER });
    for (const [path, file] of planted.files) files.set(path, file);
    const notices = [{ name: at(names, 0), isTaken: false, problem: { code: 'encrypted' } }];
    const error = { code: 'encrypted' };
    expect(await load(files)).toEqual({ result: { ok: false, error }, notices });
    // Whichever of them comes first.
    const reversed = new Map([...files].reverse());
    expect(await load(reversed)).toEqual({ result: { ok: false, error }, notices });
  });

  it('VER-01 says so when its beginning is missing', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    files.delete(ROOT + at(names, 0));
    expect(await load(files)).toEqual({
      result: { ok: false, error: { code: 'unknown-format' } },
      notices: [{ name: at(names, 1), isTaken: false, problem: { code: 'waits' } }],
    });
  });
});

describe('a file with something wrong', () => {
  it('VER-01 is left out and stays if it is damaged, and what builds on it waits', async () => {
    const { files, names } = await create(['Eins', 'Zwei', 'Drei']);
    change(files, at(names, 1), (bytes) => bytes.fill(0, -4));
    const before = [...files];
    expect(await titlesIn(files)).toEqual([
      ['Eins'],
      [
        { name: at(names, 1), isTaken: false, problem: { code: 'damaged' } },
        { name: at(names, 2), isTaken: false, problem: { code: 'waits' } },
      ],
    ]);
    expect([...files]).toEqual(before);
  });

  it('VER-01 does not matter once a snapshot has the same', async () => {
    const { app, files, names } = await create(['Eins', 'Zwei', 'Drei']);
    await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
    change(files, at(names, 1), (bytes) => bytes.fill(0, -4));
    expect(await titlesIn(files)).toEqual([['Drei', 'Zwei', 'Eins'], []]);
    // The last one is where the loader begins to read, so it is reported all the same.
    change(files, at(names, 2), (bytes) => bytes.fill(0, 0, 4));
    const [titles, notices] = (await titlesIn(files)) as [unknown, { name: string }[]];
    expect(titles).toEqual(['Drei', 'Zwei', 'Eins']);
    expect(notices.map(({ name }) => name)).toEqual([at(names, 2), at(names, 1)]);
  });

  it('VER-01 is missed by those that build on it', async () => {
    const { files, names } = await create(['Eins', 'Zwei', 'Drei']);
    files.delete(ROOT + at(names, 1));
    expect(await titlesIn(files)).toEqual([
      ['Eins'],
      [{ name: at(names, 2), isTaken: false, problem: { code: 'waits' } }],
    ]);
  });

  it.each([
    { what: 'a name of its own', to: () => 'Kopie von Zwei' },
    {
      what: 'the name of another session',
      to: (name: string) => name.replace(/.*\/\d+/u, '7').slice(0, -5),
    },
    {
      what: 'a number written in another way',
      to: (name: string) => name.replace(/.*\/(\d+)-2.loro$/u, '$1-02'),
    },
  ])('VER-01 is taken in under $what, as sync tools give copies', async ({ to }) => {
    const { files, names } = await create(['Eins', 'Zwei', 'Drei']);
    const copy: DataFileName = `sync/${DEVICE_ID}/${to(at(names, 1))}.loro`;
    rename(files, at(names, 1), copy);
    expect(await titlesIn(files)).toEqual([
      ['Drei', 'Zwei', 'Eins'],
      [{ name: copy, isTaken: true, problem: { code: 'renamed' } }],
    ]);
  });

  it('VER-01 does not hide the ones before it under the name of a later one', async () => {
    const { files, names } = await create(['Eins', 'Zwei', 'Drei']);
    const [peer] = at(names, 0).slice(`sync/${DEVICE_ID}/`.length).split('-');
    const copy: DataFileName = `sync/${DEVICE_ID}/${String(peer)}-9.loro`;
    const first = files.get(ROOT + at(names, 0));
    if (first === undefined) throw new Error('No such file');
    // A snapshot that has the first one only makes the copy look as if everything were there.
    const early: StoredFiles = new Map([[ROOT + at(names, 0), first]]);
    await snapshot(await App.open({ files: early, seed: 3 }), `snapshots/${DEVICE_ID}-1.loro`);
    for (const [path, file] of early) files.set(path, file);
    files.set(ROOT + copy, first);
    expect(await titlesIn(files)).toEqual([
      ['Drei', 'Zwei', 'Eins'],
      [{ name: copy, isTaken: true, problem: { code: 'renamed' } }],
    ]);
  });

  it('VER-01 does not hide the others of a session either if it is not of that session', async () => {
    const { files, names } = await create(['Eins']);
    const mine = await App.open({ files, seed: 2 });
    const [peer, project] = [mine.device.doc.peerIdStr, mine.project];
    await session(mine, ['Zwei', 'Drei']);
    const first = must(await readDataFile(project, at(names, 0)));
    const name: DataFileName = `sync/${DEVICE_ID}/${peer}-99.loro`;
    must(await writeDataFile(project, name, { ...first, peer, counter: 99 }));
    // So that the first one is there already when the session is read.
    const order = new Map(
      [...files].sort(([one], [other]) => (one.includes(peer) ? 1 : other.includes(peer) ? -1 : 0)),
    );
    expect(await titlesIn(order)).toEqual([
      ['Drei', 'Zwei', 'Eins'],
      [{ name, isTaken: true, problem: { code: 'other-record' } }],
    ]);
  });

  it('VER-01 is taken in if it lies beside the folders of the devices', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const name: DataFileName = `sync/${at(names, 1).slice(`sync/${DEVICE_ID}/`.length)}`;
    rename(files, at(names, 1), name);
    expect(await titlesIn(files)).toEqual([
      ['Zwei', 'Eins'],
      [{ name, isTaken: true, problem: { code: 'renamed' } }],
    ]);
  });

  it('VER-01 that waits is not taken for one that only has another name', async () => {
    const { files, names } = await create(['Eins', 'Zwei', 'Drei']);
    const copy: DataFileName = `sync/${DEVICE_ID}/Kopie von Drei.loro`;
    rename(files, at(names, 2), copy);
    files.delete(ROOT + at(names, 1));
    expect(await titlesIn(files)).toEqual([
      ['Eins'],
      [{ name: copy, isTaken: false, problem: { code: 'waits' } }],
    ]);
  });

  it.each([
    { what: 'less', more: [] },
    { what: 'more', more: ['7'] },
  ])('VER-01 is taken by what is in it, not by what its record says: $what', async ({ more }) => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const project = storageOn(files);
    const file = must(await readDataFile(project, at(names, 1)));
    files.delete(ROOT + at(names, 1));
    const versions = new Map(
      more.length === 0
        ? [[file.peer, 1]]
        : [...file.versions, ...more.map((peer) => [peer, 1] as const)],
    );
    must(await writeDataFile(project, at(names, 1), { ...file, versions }));
    expect(await titlesIn(files)).toEqual([
      ['Zwei', 'Eins'],
      [{ name: at(names, 1), isTaken: true, problem: { code: 'other-record' } }],
    ]);
  });

  it.each([
    { what: 'not of Loro at all', payload: new Uint8Array([1, 2, 3]) },
    { what: 'cut off behind its beginning', payload: undefined },
  ])('VER-01 is left out if its bytes are $what', async ({ payload }) => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const project = storageOn(files);
    const file = must(await readDataFile(project, at(names, 1)));
    files.delete(ROOT + at(names, 1));
    const spoilt = payload ?? file.payload.slice(0, -5);
    must(await writeDataFile(project, at(names, 1), { ...file, payload: spoilt }));
    expect(await titlesIn(files)).toEqual([
      ['Eins'],
      [{ name: at(names, 1), isTaken: false, problem: { code: 'unreadable' } }],
    ]);
  });

  it('VER-01 is looked for again if it has gone since the folder was listed', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const last = at(names, 1);
    const copy: DataFileName = `sync/${DEVICE_ID}/Zwei.loro`;
    const move = ({ step }: { step: string }): undefined => {
      if (step === 'read' && files.has(ROOT + last)) rename(files, last, copy);
    };
    const { result, notices } = await load(files, { device: move });
    expect(readOutline(must(result)).sections).toHaveLength(2);
    expect(notices).toEqual([{ name: copy, isTaken: true, problem: { code: 'renamed' } }]);
  });

  it('VER-01 is reported if it is listed and still not there', async () => {
    const { files, names } = await create(['Eins']);
    const device = ({ step }: { step: string }) =>
      step === 'read' ? { error: { code: 'not-found' } as const } : undefined;
    expect(await load(files, { device })).toEqual({
      result: { ok: false, error: { code: 'nothing-readable' } },
      notices: [{ name: at(names, 0), isTaken: false, problem: { code: 'not-found' } }],
    });
  });

  it.each(['Neuer Ordner ', 'dev-0000else (Konflikt: Laptop)', 'DEV-00~1', 'dev.'])(
    'VER-01 does not keep the others from being read in a folder called “%s”',
    async (folder) => {
      const { files, names } = await create(['Eins']);
      const file = files.get(ROOT + at(names, 0));
      if (file === undefined) throw new Error('No such file');
      files.set(`${ROOT}sync/${folder}/1-1.loro`, file);
      const problem = { code: 'invalid-path' };
      expect(await titlesIn(files)).toEqual([
        ['Eins'],
        [{ name: `sync/${folder}`, isTaken: false, problem }],
      ]);
    },
  );

  it.each(['denied', 'not-found', 'failed'] as const)(
    'VER-01 is not waited for by the others if the folder of its device cannot be listed (%s)',
    async (code) => {
      const { files } = await create(['Eins']);
      await session(await App.open({ files, seed: 2, deviceId: OTHER }), ['Zwei']);
      const device: AppOptions['device'] = ({ step, path }) =>
        step === 'list' && path.endsWith(OTHER) ? { error: { code } } : undefined;
      const { result, notices } = await load(files, { device });
      expect(readOutline(must(result)).sections).toHaveLength(1);
      expect(notices).toEqual([{ name: `sync/${OTHER}`, isTaken: false, problem: { code } }]);
    },
  );

  it.each(['snapshots', 'sync'] as const)('VER-01 may stand in the place of %s', async (name) => {
    const { app, files } = await create(['Eins']);
    await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
    for (const path of files.keys()) if (path.startsWith(ROOT + name)) files.delete(path);
    files.set(ROOT + name, { bytes: new Uint8Array(3), modified: 0 });
    const notices = [{ name, isTaken: false, problem: { code: 'wrong-kind' } }];
    expect(await titlesIn(files)).toEqual([['Eins'], notices]);
    // And where it is all there is, the project is not taken for a new one.
    for (const path of files.keys()) if (path !== ROOT + name) files.delete(path);
    const error = { code: 'nothing-readable' };
    expect(await load(files)).toEqual({ result: { ok: false, error }, notices });
  });

  it('VER-01 is looked for again, too, if its folder had just gone', async () => {
    const { files } = await create(['Eins']);
    let isGone = true;
    const device: AppOptions['device'] = ({ step, path }) => {
      if (step !== 'list' || !path.endsWith(DEVICE_ID) || !isGone) return undefined;
      isGone = false;
      return { error: { code: 'not-found' } };
    };
    const { result, notices } = await load(files, { device });
    expect([result.ok, notices]).toEqual([true, []]);
  });

  it('VER-01 is no loss if it has gone since the folder was listed and a snapshot has it', async () => {
    const { app, files, names } = await create(['Eins', 'Zwei']);
    await snapshot(app, `snapshots/${DEVICE_ID}-1.loro`);
    const device = ({ step }: { step: string }): undefined => {
      if (step === 'read') files.delete(ROOT + at(names, 1));
    };
    const { result, notices } = await load(files, { device });
    expect([result.ok, notices]).toEqual([true, []]);
  });
});

describe('a file that Loro fails over', () => {
  /** Makes Loro fail over the files with these contents, as often as they are taken in. */
  async function breaking(
    files: StoredFiles,
    names: readonly DataFileName[],
    message = 'unreachable',
  ): Promise<void> {
    const project = storageOn(files);
    const payloads = await Promise.all(
      names.map(async (name) => String(must(await readDataFile(project, name)).payload)),
    );
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with their loader below
    const { take, covers } = ProjectLoader.prototype;
    const broken = new WeakSet<ProjectLoader>();
    const expectWhole = (loader: ProjectLoader): void => {
      if (broken.has(loader)) throw new Error('A broken document was asked again');
    };
    vi.spyOn(ProjectLoader.prototype, 'covers').mockImplementation(function (
      this: ProjectLoader,
      versions,
    ) {
      expectWhole(this);
      return covers.call(this, versions);
    });
    vi.spyOn(ProjectLoader.prototype, 'take').mockImplementation(function (
      this: ProjectLoader,
      payload,
    ) {
      expectWhole(this);
      if (!payloads.includes(String(payload))) return take.call(this, payload);
      broken.add(this);
      const error = brokenBy(trap(message));
      if (error === undefined) throw new Error('Not a trap');
      return { ok: false, error };
    });
  }

  it('M01-02b is left out, and the project opens with the others', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const more = await session(await App.open({ files, seed: 2 }), ['Drei', 'Vier']);
    await breaking(files, [at(names, 1), at(more, 1)]);
    const problem = { code: 'broken', isLoroBroken: false };
    const [titles, notices] = (await titlesIn(files)) as [unknown, unknown[]];
    expect(titles).toEqual(['Eins']);
    expect(notices).toEqual([
      { name: at(names, 1), isTaken: false, problem },
      { name: at(more, 1), isTaken: false, problem },
      { name: at(more, 0), isTaken: false, problem: { code: 'waits' } },
    ]);
  });

  it('M01-02b is taken by its history if it is a snapshot, and left out if that fails as well', async () => {
    const { app, files } = await create(['Eins']);
    const name: DataFileName = `snapshots/${DEVICE_ID}-1.loro`;
    await snapshot(app, name);
    const error = { code: 'broken', isLoroBroken: false } as const;
    const finish = vi.spyOn(ProjectLoader.prototype, 'finish');
    finish.mockReturnValueOnce({ ok: false, error });
    const problem = { code: 'other-state' };
    expect(await titlesIn(files)).toEqual([['Eins'], [{ name, isTaken: true, problem }]]);
    for (let time = 0; time < 2; time++) finish.mockReturnValueOnce({ ok: false, error });
    expect(await titlesIn(files)).toEqual([['Eins'], [{ name, isTaken: false, problem: error }]]);
    for (let time = 0; time < 2; time++) {
      finish.mockReturnValueOnce({ ok: false, error: { code: 'unreadable' } });
    }
    expect(await titlesIn(files)).toEqual([
      ['Eins'],
      [{ name, isTaken: false, problem: { code: 'unreadable' } }],
    ]);
    // Nothing more can be tried if Loro has to start again first.
    const over = { code: 'broken', isLoroBroken: true } as const;
    finish.mockClear().mockReturnValueOnce({ ok: false, error: over });
    expect(await load(files)).toEqual({
      result: { ok: false, error: over },
      notices: [{ name, isTaken: false, problem: over }],
    });
    expect(finish).toHaveBeenCalledTimes(1);
    // Without a snapshot nobody knows which one it is.
    files.delete(ROOT + name);
    finish.mockReturnValueOnce({ ok: false, error });
    expect(await load(files)).toEqual({ result: { ok: false, error }, notices: [] });
  });

  it('M01-02b is not taken for no file at all where there is no other one', async () => {
    const { files, names } = await create(['Eins']);
    await breaking(files, names);
    const { result, notices } = await load(files);
    expect(result).toEqual({ ok: false, error: { code: 'nothing-readable' } });
    expect(notices).toHaveLength(1);
  });

  it('M01-02b says so if Loro has to start again first', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    await breaking(files, [at(names, 1)], 'memory access out of bounds');
    const problem = { code: 'broken', isLoroBroken: true };
    expect(await load(files)).toEqual({
      result: { ok: false, error: problem },
      notices: [{ name: at(names, 1), isTaken: false, problem }],
    });
  });

  it('M01-02b does not go on for ever if it is Loro and not the files', async () => {
    const titles = Array.from({ length: 25 }, (_, index) => String(index));
    const { files, names } = await create(titles);
    await breaking(files, names);
    const { result, notices } = await load(files);
    expect(result).toEqual({ ok: false, error: { code: 'broken', isLoroBroken: false } });
    expect(notices).toHaveLength(21);
  });

  it.each([1, 2])(
    'M01-03d is a snapshot that cannot be taken in, at the first try or ever: %i',
    async (times) => {
      const { app, files } = await create(['Eins']);
      const name: DataFileName = `snapshots/${DEVICE_ID}-1.loro`;
      await snapshot(app, name);
      const stored = String(must(await readDataFile(app.project, name)).payload);
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its loader
      const { take } = ProjectLoader.prototype;
      let left = times;
      vi.spyOn(ProjectLoader.prototype, 'take').mockImplementation(function (
        this: ProjectLoader,
        payload,
      ) {
        if (String(payload) !== stored || left === 0) return take.call(this, payload);
        left -= 1;
        return { ok: false, error: { code: 'unreadable' } };
      });
      const problem = { code: times === 1 ? 'other-state' : 'unreadable' };
      expect(await titlesIn(files)).toEqual([['Eins'], [{ name, isTaken: times === 1, problem }]]);
    },
  );

  it('M01-03d is noted while it is read, and a snapshot until the project is open', async () => {
    const { app, files, names } = await create(['Eins']);
    const name: DataFileName = `snapshots/${DEVICE_ID}-1.loro`;
    await snapshot(app, name);
    const note = paper();
    const noted: [string, boolean][] = [];
    const device: AppOptions['device'] = ({ step, path }) => {
      const file = nameOf(path);
      if (step === 'read') noted.push([file, note.text?.includes(`"current":"${file}"`) ?? false]);
      return undefined;
    };
    expect((await load(files, { note, device })).result.ok).toBe(true);
    expect(noted).toEqual([
      [name, true],
      [at(names, 0), true],
    ]);
    const finish = vi.spyOn(ProjectLoader.prototype, 'finish').mockImplementation(() => {
      throw new Error('The page has ended');
    });
    for (let start = 0; start < 3; start++) await expect(load(files, { note })).rejects.toThrow();
    finish.mockRestore();
    const { result, notices } = await load(files, { note });
    expect([result.ok, notices]).toEqual([
      true,
      [{ name, isTaken: false, problem: { code: 'left-out' } }],
    ]);
  });

  it('M01-03d counts on if the project does not open for another reason', async () => {
    const { files, names } = await create(['Eins', 'Zwei']);
    const note = paper();
    const end = async (): Promise<void> => {
      const take = vi.spyOn(ProjectLoader.prototype, 'take').mockImplementation(() => {
        throw new Error('The page has ended');
      });
      await expect(load(files, { note })).rejects.toThrow();
      take.mockRestore();
    };
    await end();
    await end();
    const device: AppOptions['device'] = ({ step }) =>
      step === 'list' ? { error: { code: 'denied' } } : undefined;
    expect((await load(files, { note, device })).result).toMatchObject({
      error: { code: 'denied' },
    });
    await end();
    expect((await load(files, { note })).notices).toContainEqual({
      name: at(names, 0),
      isTaken: false,
      problem: { code: 'left-out' },
    });

    // And begins anew once it has opened.
    const another = paper();
    another.write(JSON.stringify({ current: null, ends: { [at(names, 0)]: 2 } }));
    expect((await load(files, { note: another })).notices).toEqual([]);
    expect(another.text).toBeNull();
  });

  it('M01-03d says so if Loro cannot even make a document any more', async () => {
    const { files } = await create(['Eins']);
    vi.spyOn(ProjectLoader.prototype, 'covers').mockImplementation(() => {
      throw trap('memory access out of bounds');
    });
    const error = { code: 'broken', isLoroBroken: true };
    expect(await load(files)).toEqual({ result: { ok: false, error }, notices: [] });
    const mistake = new Error('A mistake of ours');
    vi.spyOn(ProjectLoader.prototype, 'covers').mockImplementation(() => {
      throw mistake;
    });
    await expect(load(files)).rejects.toThrow(mistake);
  });

  it.each(['the page ends', 'Loro has to start again'])(
    'M01-03d is not touched any more when %s over it again and again',
    async (what) => {
      const { files, names } = await create(['Eins', 'Zwei']);
      const note = paper();
      const open = (): ReturnType<typeof load> => load(files, { note });
      if (what === 'the page ends') {
        // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its loader
        const { take } = ProjectLoader.prototype;
        const last = String(must(await readDataFile(storageOn(files), at(names, 1))).payload);
        vi.spyOn(ProjectLoader.prototype, 'take').mockImplementation(function (
          this: ProjectLoader,
          payload,
        ) {
          if (String(payload) === last) throw new Error('The page has ended');
          return take.call(this, payload);
        });
        for (let start = 0; start < 3; start++) await expect(open()).rejects.toThrow();
      } else {
        await breaking(files, [at(names, 1)], 'memory access out of bounds');
        for (let start = 0; start < 3; start++) expect((await open()).result.ok).toBe(false);
      }
      for (let start = 0; start < 2; start++) {
        const { result, notices } = await open();
        expect(readOutline(must(result)).sections).toHaveLength(1);
        const problem = { code: 'left-out' };
        expect(notices).toEqual([{ name: at(names, 1), isTaken: false, problem }]);
      }
      vi.restoreAllMocks();
      new Precaution(note).forget();
      expect(readOutline(must((await open()).result)).sections).toHaveLength(2);
      expect(note.text).toBeNull();
    },
  );
});

describe('M01-03d a snapshot whose state is not what its history says', () => {
  const name: DataFileName = `snapshots/${DEVICE_ID}-1.loro`;
  /** With the state of another document, as somebody would forge it who knows Loro. */
  async function forge(app: App, state: Uint8Array): Promise<void> {
    const { doc } = app.device;
    const payload = new Uint8Array(withStateOf(doc.export({ mode: 'snapshot' }), state));
    const versions = must(versionsIn(payload));
    const file = { kind: 'snapshot', peer: '1', counter: 0, versions, payload } as const;
    must(await writeDataFile(app.project, name, file));
  }

  it('does not keep the project from being opened', async () => {
    const { app, files } = await create(['Eins']);
    const { doc } = app.device;
    await forge(app, doc.forkAt([]).export({ mode: 'snapshot' }));
    const problem = { code: 'other-state' };
    expect(await titlesIn(files)).toEqual([['Eins'], [{ name, isTaken: true, problem }]]);
  });

  it('is not believed where others can write into the folder', async () => {
    const { app, files } = await create(['Eins']);
    const other = await create(['Untergeschoben'], { seed: 2 });
    await forge(app, other.app.device.doc.export({ mode: 'snapshot' }));
    const titles = async (isFromHistory: boolean): Promise<readonly string[]> => {
      const { result } = await load(files, { isFromHistory });
      return readOutline(must(result)).sections.map(({ title }) => title);
    };
    // On the device alone nobody but the app writes, and its checksum finds damage.
    expect(await titles(false)).toEqual(['Untergeschoben']);
    expect(await titles(true)).toEqual(['Eins']);
  });
});
