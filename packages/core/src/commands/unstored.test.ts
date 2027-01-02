// What is to be stored, in which pieces, and what is left of it when Loro fails.
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it, vi } from 'vitest';
import { type Ended, type ProjectDocument, ProjectLoader } from '../document/index.ts';
import { createProject, openProject } from '../document/project.ts';
import { seededEnvironment } from '../testing/environment.ts';
import { must } from '../testing/outline-script.ts';
import { trap } from '../testing/quiet-loro.ts';
import { editBriefText } from './brief.ts';
import { CommandLayer } from './command-layer.ts';
import { type Batch, Unstored } from './unstored.ts';

function start(
  doc: ProjectDocument = createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(1)),
) {
  const layer = new CommandLayer(doc, seededEnvironment(2));
  const onMore = vi.fn();
  const unstored = new Unstored(doc, layer, onMore);
  const ask = (insert: string): void => {
    must(layer.run(editBriefText, { field: 'question', edit: { at: 0, remove: '', insert } }));
  };
  return { doc, layer, unstored, onMore, ask };
}

/** What a document is that has taken in these pieces alone. */
function load(batches: readonly Batch[]): unknown {
  const loader = new ProjectLoader({ environment: seededEnvironment(3) });
  for (const { payload } of batches) must(loader.take(payload));
  return must(loader.finish()).toJSON();
}

describe('what nobody has stored yet', () => {
  it('VER-01 is the new project from its first operation on', () => {
    const { doc, unstored } = start();
    expect(unstored.isEmpty).toBe(false);
    expect(load(unstored.batches())).toEqual(doc.toJSON());
  });

  it('VER-01 comes in one piece, however many commands there were', () => {
    const { doc, unstored, onMore, ask } = start();
    ask('Darf man das?');
    ask('Und was folgt daraus?');
    expect(onMore).toHaveBeenCalledTimes(2);
    const batches = unstored.batches();
    expect(batches).toHaveLength(1);
    expect(batches[0]?.end).toBe(doc.oplogVersion().get(doc.peerIdStr));
    expect(load(batches)).toEqual(doc.toJSON());
  });

  it('VER-01 begins where the last stored piece ended', () => {
    const { doc, unstored, ask } = start();
    const [first] = unstored.batches();
    if (first === undefined) throw new Error('Nothing to store');
    ask('Was kam, während gespeichert wurde?');
    unstored.isStored(first);
    expect(unstored.isEmpty).toBe(false);
    ask('Und danach?');
    const [second] = unstored.batches();
    if (second === undefined) throw new Error('Nothing to store');
    expect(second.payload.length).toBeLessThan(first.payload.length);
    expect(load([first, second])).toEqual(doc.toJSON());
    unstored.isStored(second);
    expect(unstored.isEmpty).toBe(true);
    expect(unstored.batches()).toEqual([]);
  });

  it('VER-01 has in it what this session wrote, and nothing of others', () => {
    const mine = start();
    const other = start(
      must(openProject(mine.doc.export({ mode: 'snapshot' }), seededEnvironment(5))),
    );
    expect(other.unstored.isEmpty).toBe(true);
    other.ask('Von nebenan');
    must(mine.layer.receive(other.doc.export({ mode: 'update' })));
    mine.ask('Von hier');
    const peers = mine.unstored.batches().map(({ payload }) => {
      const doc = new LoroDoc();
      return [...(doc.import(payload).pending ?? doc.oplogVersion().toJSON()).keys()];
    });
    expect(peers).toEqual([[mine.doc.peerIdStr]]);
  });

  it('VER-01 is there commit by commit once the document is broken, which is not asked again', () => {
    const { doc, layer, unstored, ask } = start();
    ask('Eins');
    ask('Zwei');
    const said = doc.toJSON() as unknown;
    layer.failed(trap('unreachable'));
    const asked = vi.spyOn(doc, 'export');
    const batches = unstored.batches();
    expect(asked).not.toHaveBeenCalled();
    expect(batches).toHaveLength(3);
    expect(load(batches)).toEqual(said);
  });

  it('VER-01 leaves a broken document alone when it is freed', () => {
    const doc = createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(1));
    const stop = vi.fn();
    const subscribed = vi.spyOn(doc, 'subscribeLocalUpdates').mockReturnValue(stop);
    const layer = { ended: undefined as Ended | undefined, failed: () => undefined };
    const [whole, broken] = [new Unstored(doc, layer), new Unstored(doc, layer)];
    expect(subscribed).toHaveBeenCalledTimes(2);
    whole.free();
    expect(stop).toHaveBeenCalledTimes(1);
    layer.ended = { code: 'broken', isLoroBroken: false };
    broken.free();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('VER-01 is there commit by commit when Loro fails over the piece, which ends the document', () => {
    const { doc, layer, unstored, ask } = start();
    ask('Eins');
    const said = doc.toJSON() as unknown;
    const asked = vi.spyOn(doc, 'export').mockImplementation(() => {
      throw trap('unreachable');
    });
    const batches = unstored.batches();
    expect(layer.ended).toEqual({ code: 'broken', isLoroBroken: false });
    expect(load(batches)).toEqual(said);
    expect(unstored.batches()).toEqual(batches);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('VER-01 does not hide a mistake of ours', () => {
    const { doc, unstored, ask } = start();
    ask('Eins');
    vi.spyOn(doc, 'export').mockImplementation(() => {
      throw new TypeError('ours');
    });
    expect(() => unstored.batches()).toThrow('ours');
  });

  it('VER-01 goes no further once it is freed', () => {
    const { unstored, onMore, ask } = start();
    unstored.free();
    ask('Eins');
    expect(onMore).not.toHaveBeenCalled();
  });
});
