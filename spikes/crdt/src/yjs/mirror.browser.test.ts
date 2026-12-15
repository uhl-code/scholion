// The Yjs mirror case by case, on Loro's web build as the generator uses it (M00-10b).
import { Cursor, LoroDoc, LoroList, LoroMap, LoroText } from 'loro-crdt/web';
import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { TEXT_STYLES } from '../doc.ts';
import { canonicalJson } from '../json.ts';
import { startLoro } from '../loro.ts';
import { loroShape } from '../testing/loro-shape.ts';
import { YjsMirror } from './mirror.ts';
import { yjsShape } from './shape.ts';

beforeAll(async () => {
  await startLoro(() => performance.now());
});

function mirrored(): { loro: LoroDoc; mirror: YjsMirror } {
  const loro = new LoroDoc();
  loro.configTextStyle(TEXT_STYLES);
  loro.getTree('outline').enableFractionalIndex(0);
  return { loro, mirror: YjsMirror.start(loro) };
}

const same = (loro: LoroDoc, mirror: YjsMirror): void => {
  expect(canonicalJson(yjsShape(mirror.doc))).toBe(canonicalJson(loroShape(loro)));
};

/** A paragraph as loro-prosemirror writes it: map, attributes, children, one run of text. */
function paragraph(loro: LoroDoc): LoroText {
  const doc = loro.getMap('prose:sec-1');
  doc.set('nodeName', 'doc');
  doc.setContainer('attributes', new LoroMap());
  const node = doc.setContainer('children', new LoroList()).insertContainer(0, new LoroMap());
  node.set('nodeName', 'paragraph');
  node.setContainer('attributes', new LoroMap()).set('id', 'par-1');
  return node.setContainer('children', new LoroList()).insertContainer(0, new LoroText());
}

describe('the Yjs mirror', () => {
  it('M00-10b writes ProseMirror documents as y-prosemirror does, marks as formatting', () => {
    const { loro, mirror } = mirrored();
    const text = paragraph(loro);
    text.insert(0, 'Ein Satz. ');
    loro.commit();
    text.insert(10, 'Noch einer. ');
    text.mark({ start: 0, end: 3 }, 'em', true);
    loro.commit();
    // "Satz." becomes "Wort".
    text.delete(4, 5);
    text.insert(4, 'Wort');
    loro.commit();

    const fragment = mirror.doc.getXmlFragment('prose:sec-1');
    const element = fragment.get(0);
    expect(element).toBeInstanceOf(Y.XmlElement);
    expect((element as Y.XmlElement).nodeName).toBe('paragraph');
    expect((element as Y.XmlElement).getAttribute('id')).toBe('par-1');
    const run = (element as Y.XmlElement).get(0);
    expect(run).toBeInstanceOf(Y.XmlText);
    expect((run as Y.XmlText).toDelta()).toEqual([
      { insert: 'Ein', attributes: { em: {} } },
      { insert: ' Wort Noch einer. ' },
    ]);
    same(loro, mirror);
  });

  it('M00-10b types unmarked text after a mark without taking the mark along', () => {
    const { loro, mirror } = mirrored();
    const text = paragraph(loro);
    text.insert(0, 'fett');
    text.mark({ start: 0, end: 4 }, 'link', 'https://example.org');
    loro.commit();
    text.insert(4, ' normal');
    loro.commit();
    same(loro, mirror);
  });

  it('M00-10b moves a section as a copy of its record under the new parent', () => {
    const { loro, mirror } = mirrored();
    const tree = loro.getTree('outline');
    const sections = ['sec-a', 'sec-b', 'sec-c'].map((id) => {
      const node = tree.createNode();
      node.data.set('id', id);
      node.data.setContainer('title', new LoroText()).insert(0, id.toUpperCase());
      return node;
    });
    loro.commit();
    const [a, b, c] = sections;
    if (a === undefined || b === undefined || c === undefined) throw new Error('three sections');
    tree.move(c.id, a.id, 0);
    loro.commit();
    const outline = mirror.doc.getMap('outline');
    const before = outline.get('sec-c');
    tree.move(c.id, b.id, 0);
    loro.commit();
    const after = outline.get('sec-c');
    expect(after).toBeInstanceOf(Y.Map);
    expect(after).not.toBe(before);
    expect((after as Y.Map<unknown>).get('parent')).toBe('sec-b');
    // The title of the copy is the one that later edits reach.
    (c.data.get('title') as LoroText).insert(5, '!');
    loro.commit();
    expect(String((after as Y.Map<unknown>).get('title'))).toBe('SEC-C!');
    same(loro, mirror);
  });

  it('M00-10b moves an inbox item as delete and insert of a copy', () => {
    const { loro, mirror } = mirrored();
    const inbox = loro.getMovableList('inbox');
    for (const id of ['nte-1', 'nte-2', 'nte-3']) {
      const item = inbox.insertContainer(inbox.length, new LoroMap());
      item.set('id', id);
      item.setContainer('text', new LoroText()).insert(0, `Gedanke ${id}`);
    }
    loro.commit();
    inbox.move(0, 2);
    loro.commit();
    const moved = inbox.get(2) as LoroMap;
    (moved.get('text') as LoroText).insert(0, '! ');
    inbox.delete(0, 1);
    loro.commit();
    same(loro, mirror);
  });

  it('M00-10b writes an anchor as a relative position at the same character', () => {
    const { loro, mirror } = mirrored();
    const text = paragraph(loro);
    text.insert(0, 'Erster Satz. ');
    loro.commit();
    // As the ledger does it: the sentence typed, then its record with an anchor, one commit.
    text.insert(13, 'Zweiter Satz. ');
    const record = loro.getMap('ledger').setContainer('snt-2', new LoroMap());
    record.set('anchor', text.getCursor(13)?.encode() ?? new Uint8Array());
    loro.commit();
    text.insert(0, 'Davor. ');
    loro.commit();

    const bytes = (mirror.doc.getMap('ledger').get('snt-2') as Y.Map<unknown>).get('anchor');
    const position = Y.createAbsolutePositionFromRelativePosition(
      Y.decodeRelativePosition(bytes as Uint8Array),
      mirror.doc,
    );
    expect(position?.index).toBe(20);
    expect(loro.getCursorPos(Cursor.decode(record.get('anchor') as Uint8Array))?.offset).toBe(20);
    same(loro, mirror);
  });

  it('M00-10b gives every Loro peer its own Yjs client and collects updates per batch', () => {
    const { loro, mirror } = mirrored();
    const sessions = loro.getList('sessions');
    loro.setPeerId(1n);
    sessions.push({ words: 1 });
    loro.commit();
    loro.setPeerId(2n ** 40n + 7n);
    sessions.push({ words: 2 });
    loro.commit();
    expect([...mirror.doc.store.clients.keys()].sort()).toEqual([1, 7]);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, mirror.takeUpdate());
    expect(copy.getArray('sessions').toJSON()).toEqual([{ words: 1 }, { words: 2 }]);
    expect(mirror.takeUpdate()).toEqual(Y.mergeUpdates([]));
  });

  it('M00-10b keeps a fork in step with the fork of the Loro document', () => {
    const { loro, mirror } = mirrored();
    const text = paragraph(loro);
    text.insert(0, 'Gemeinsam. ');
    loro.commit();
    const loroB = loro.fork();
    const mirrorB = mirror.fork(loroB);
    const textB = loroB.getContainerById(text.id) as LoroText;
    textB.insert(11, 'Nur B. ');
    loroB.commit();
    text.insert(0, 'Nur A. ');
    loro.commit();
    same(loroB, mirrorB);
    same(loro, mirror);
    loro.import(loroB.export({ mode: 'update' }));
    Y.applyUpdate(mirror.doc, Y.encodeStateAsUpdate(mirrorB.doc));
    same(loro, mirror);
  });
});
