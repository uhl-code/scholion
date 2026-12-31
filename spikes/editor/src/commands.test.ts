// The outliner's commands on a plain EditorState (M00-11, editor.md, interaction.md "Sketch").
import { describe, expect, it } from 'vitest';
import { collapse, expand } from './collapse.ts';
import { TextSelection } from '@tiptap/pm/state';
import { indent, moveDown, moveUp, outdent, sketchKeys } from './commands.ts';
import { isBlockId } from './ids.ts';
import { places } from './structure.ts';
import { caretBlock, idOf, outline, run, sketch, stateAt } from './testing/sketch.ts';
import { findBlock, leaveZoom, setZoom, zoomedId, zoomIntoBlock, zoomPath } from './zoom.ts';

const keys = sketchKeys({ undo: () => false, redo: () => false, step: (command) => command });
const key = (name: string) => {
  const command = keys[name];
  if (command === undefined) throw new Error(`no command for ${name}`);
  return command;
};

const three = sketch({ text: 'one' }, { text: 'two' }, { text: 'three' });

/** A state whose selection runs from the start of one block's text to the end of another's. */
function selecting(doc: ReturnType<typeof sketch>, from: string, to: string) {
  const start = findBlock(doc, idOf(from));
  const end = findBlock(doc, idOf(to));
  if (start === null || end === null) throw new Error('no such blocks');
  const state = stateAt(doc, from);
  const selection = TextSelection.create(doc, start.pos + 2, end.pos + 2 + to.length);
  return state.apply(state.tr.setSelection(selection));
}

describe('the outliner commands', () => {
  it('M00-11 Enter at the end of a block starts a new block below it', () => {
    const after = run(stateAt(three, 'one'), key('Enter'));
    expect(after && outline(after.doc)).toEqual(['one', '', 'two', 'three']);
  });

  it('M00-11 Enter in the middle splits the block, and every block keeps an ID of its own', () => {
    const after = run(stateAt(three, 'two', 1), key('Enter'));
    if (after === null) throw new Error('Enter did not apply');
    expect(outline(after.doc)).toEqual(['one', 't', 'wo', 'three']);
    const ids = places(after.doc).map(({ node }) => node.attrs['id'] as unknown);
    expect(ids.every(isBlockId)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('M00-11 Tab indents a block under the one above, Shift+Tab takes it back out', () => {
    const indented = run(stateAt(three, 'two'), indent);
    if (indented === null) throw new Error('Tab did not apply');
    expect(outline(indented.doc)).toEqual([{ one: ['two'] }, 'three']);
    expect(caretBlock(indented)).toBe('two');
    const back = run(indented, outdent);
    expect(back && outline(back.doc)).toEqual(['one', 'two', 'three']);
  });

  it('M00-11 Tab on a first block declines, so that the key moves focus on', () => {
    expect(run(stateAt(three, 'one'), indent)).toBeNull();
    const nested = sketch({ text: 'one', children: [{ text: 'child' }] });
    expect(run(stateAt(nested, 'child'), indent)).toBeNull();
  });

  it('M00-11 Shift+Tab on a top-level block declines', () => {
    expect(run(stateAt(three, 'two'), outdent)).toBeNull();
  });

  it('M00-11 Enter in an empty top-level block starts another block below it', () => {
    const doc = sketch({ text: 'one' }, { text: '' }, { text: 'two' });
    const after = run(stateAt(doc, ''), key('Enter'));
    expect(after && outline(after.doc)).toEqual(['one', '', '', 'two']);
  });

  it('M00-11 Enter in an empty nested block takes it out one level', () => {
    const doc = sketch({ text: 'one', children: [{ text: '' }] }, { text: 'two' });
    const after = run(stateAt(doc, ''), key('Enter'));
    expect(after && outline(after.doc)).toEqual(['one', '', 'two']);
  });

  it('M00-11 Alt+↓ and Alt+↑ move a block with its children past its sibling', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'child' }] }, { text: 'two' });
    const down = run(stateAt(doc, 'one'), moveDown);
    if (down === null) throw new Error('Alt+↓ did not apply');
    expect(outline(down.doc)).toEqual(['two', { one: ['child'] }]);
    expect(caretBlock(down)).toBe('one');
    const up = run(down, moveUp);
    expect(up && outline(up.doc)).toEqual([{ one: ['child'] }, 'two']);
  });

  it('M00-11 Backspace at the start of a block joins it to the block above', () => {
    const after = run(stateAt(three, 'two', 0), key('Backspace'));
    if (after === null) throw new Error('Backspace did not apply');
    expect(outline(after.doc)).toEqual(['onetwo', 'three']);
    expect(after.selection.$from.parentOffset).toBe('one'.length);
  });

  it('M00-11 Backspace joins the last block shown above, and its children take its place', () => {
    const doc = sketch(
      { text: 'one', children: [{ text: 'deep' }] },
      { text: 'two', children: [{ text: 'kept' }] },
    );
    const after = run(stateAt(doc, 'two', 0), key('Backspace'));
    expect(after && outline(after.doc)).toEqual([{ one: ['deeptwo'] }, 'kept']);
    const collapsed = sketch(
      { text: 'one', collapsed: true, children: [{ text: 'hidden' }] },
      { text: 'two' },
    );
    const joined = run(stateAt(collapsed, 'two', 0), key('Backspace'));
    expect(joined && outline(joined.doc)).toEqual([{ onetwo: ['hidden'] }]);
  });

  it('M00-11 Backspace at the start of a first child joins its parent', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'a', children: [{ text: 'b' }] }] });
    const after = run(stateAt(doc, 'a', 0), key('Backspace'));
    expect(after && outline(after.doc)).toEqual([{ onea: ['b'] }]);
  });

  it('M00-11 Backspace at the start of the first block declines', () => {
    expect(run(stateAt(three, 'one', 0), key('Backspace'))).toBeNull();
  });

  it('M00-11 Tab indents a block with its children', () => {
    const doc = sketch({ text: 'one' }, { text: 'two', children: [{ text: 'c' }] });
    const after = run(stateAt(doc, 'two'), indent);
    if (after === null) throw new Error('Tab did not apply');
    expect(outline(after.doc)).toEqual([{ one: [{ two: ['c'] }] }]);
    expect(caretBlock(after)).toBe('two');
  });

  it('M00-11 Tab under a collapsed block opens it, so the block stays in sight', () => {
    const doc = sketch(
      { text: 'one', collapsed: true, children: [{ text: 'c' }] },
      { text: 'two' },
    );
    const after = run(stateAt(doc, 'two'), indent);
    expect(after && outline(after.doc)).toEqual([{ one: ['c', 'two'] }]);
    expect(after?.doc.firstChild?.attrs['collapsed']).toBe(false);
  });

  it('M00-11 Shift+Tab outdents a block with its children', () => {
    const doc = sketch(
      { text: 'one', children: [{ text: 'child', children: [{ text: 'gc' }] }] },
      { text: 'two' },
    );
    const after = run(stateAt(doc, 'child'), outdent);
    if (after === null) throw new Error('Shift+Tab did not apply');
    expect(outline(after.doc)).toEqual(['one', { child: ['gc'] }, 'two']);
    expect(caretBlock(after)).toBe('child');
  });

  it('M00-11 Shift+Tab keeps the block in its place: the blocks below it become its children', () => {
    const doc = sketch({
      text: 'one',
      children: [{ text: 'a', children: [{ text: 'x' }] }, { text: 'b' }],
    });
    const after = run(stateAt(doc, 'a'), outdent);
    expect(after && outline(after.doc)).toEqual(['one', { a: ['x', 'b'] }]);
  });

  it('M00-11 Tab and Shift+Tab take every block the selection touches', () => {
    const state = selecting(three, 'two', 'three');
    const indented = run(state, indent);
    if (indented === null) throw new Error('Tab did not apply');
    expect(outline(indented.doc)).toEqual([{ one: ['two', 'three'] }]);
    expect(indented.selection.empty).toBe(false);
    const back = run(indented, outdent);
    expect(back && outline(back.doc)).toEqual(['one', 'two', 'three']);
  });

  it('M00-11 Alt+↑ and Alt+↓ never take a block out of its parent', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'a' }, { text: 'b' }] }, { text: 'two' });
    expect(run(stateAt(doc, 'a'), moveUp)).toBeNull();
    expect(run(stateAt(doc, 'b'), moveDown)).toBeNull();
    const down = run(stateAt(doc, 'a'), moveDown);
    expect(down && outline(down.doc)).toEqual([{ one: ['b', 'a'] }, 'two']);
  });

  it('M00-11 Enter at the end of a block whose children show starts its first child', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'c' }] });
    const after = run(stateAt(doc, 'one'), key('Enter'));
    if (after === null) throw new Error('Enter did not apply');
    expect(outline(after.doc)).toEqual([{ one: ['', 'c'] }]);
    expect(caretBlock(after)).toBe('');
  });

  it('M00-11 Enter at the end of a collapsed block starts a block after it, the children stay hidden', () => {
    const doc = sketch(
      { text: 'one', collapsed: true, children: [{ text: 'c' }] },
      { text: 'two' },
    );
    const after = run(stateAt(doc, 'one'), key('Enter'));
    expect(after && outline(after.doc)).toEqual([{ one: ['c'] }, '', 'two']);
    expect(after?.doc.firstChild?.attrs['collapsed']).toBe(true);
  });

  it('M00-11 Enter in the middle leaves the block its ID, children and collapsed state', () => {
    const doc = sketch({
      text: 'onetwo',
      collapsed: true,
      type: 'claim',
      children: [{ text: 'c' }],
    });
    const after = run(stateAt(doc, 'onetwo', 3), key('Enter'));
    if (after === null) throw new Error('Enter did not apply');
    expect(outline(after.doc)).toEqual(['one', { two: ['c'] }]);
    const [above, kept] = places(after.doc);
    expect(above?.node.attrs['type']).toBe('claim');
    expect(kept?.node.attrs).toMatchObject({ id: idOf('onetwo'), collapsed: true });
    expect(caretBlock(after)).toBe('two');
  });

  it('M00-11 Enter at the start of a block starts an empty block above it', () => {
    const after = run(stateAt(three, 'two', 0), key('Enter'));
    if (after === null) throw new Error('Enter did not apply');
    expect(outline(after.doc)).toEqual(['one', '', 'two', 'three']);
    expect(caretBlock(after)).toBe('two');
  });

  it('M00-11 Delete at the end of a block joins the next block to it', () => {
    const after = run(stateAt(three, 'one'), key('Delete'));
    if (after === null) throw new Error('Delete did not apply');
    expect(outline(after.doc)).toEqual(['onetwo', 'three']);
    expect(after.selection.$from.parentOffset).toBe('one'.length);
  });

  it('M00-11 Delete at the end of a collapsed block joins the next block shown, never a hidden one', () => {
    const doc = sketch(
      { text: 'one', collapsed: true, children: [{ text: 'hidden' }] },
      { text: 'two' },
    );
    const after = run(stateAt(doc, 'one'), key('Delete'));
    expect(after && outline(after.doc)).toEqual([{ onetwo: ['hidden'] }]);
    expect(after?.doc.firstChild?.attrs['collapsed']).toBe(true);
    const open = sketch({ text: 'one', children: [{ text: 'a', children: [{ text: 'b' }] }] });
    const joined = run(stateAt(open, 'one'), key('Delete'));
    expect(joined && outline(joined.doc)).toEqual([{ onea: ['b'] }]);
  });

  it('M00-11 Delete at the end of the last block declines', () => {
    expect(run(stateAt(three, 'three'), key('Delete'))).toBeNull();
  });

  it('M00-11 Mod+↑ collapses the block the caret is in, Mod+↓ expands it', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'child' }] }, { text: 'two' });
    const collapsed = run(stateAt(doc, 'one'), collapse);
    expect(collapsed?.doc.firstChild?.attrs['collapsed']).toBe(true);
    if (collapsed === null) return;
    const expanded = run(collapsed, expand);
    expect(expanded?.doc.firstChild?.attrs['collapsed']).toBe(false);
  });

  it('M00-11 a collapse from another device or from undo takes the caret out of hidden children', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'child' }] }, { text: 'two' });
    const state = stateAt(doc, 'child');
    // A plain transaction, as the binding applies a change of `collapsed` from Loro.
    const after = state.apply(state.tr.setNodeAttribute(0, 'collapsed', true));
    expect(caretBlock(after)).toBe('one');
    expect(after.selection.$from.parentOffset).toBe('one'.length);
  });

  it('M00-11 Mod+↑ in a block without children hides nothing', () => {
    const doc = sketch({ text: 'one', children: [{ text: 'child' }] });
    expect(run(stateAt(doc, 'child'), collapse)).toBeNull();
  });
});

describe('zoom', () => {
  const doc = sketch(
    { text: 'one', children: [{ text: 'child', children: [{ text: 'grandchild' }] }] },
    { text: 'two' },
  );

  it('M00-11 Mod+Shift+. zooms into the block, Esc leaves', () => {
    const zoomed = run(stateAt(doc, 'child'), zoomIntoBlock);
    if (zoomed === null) throw new Error('zoom did not apply');
    expect(zoomedId(zoomed)).toBe(idOf('child'));
    expect(zoomPath(zoomed).map(({ text }) => text)).toEqual(['one', 'child']);
    const left = run(zoomed, leaveZoom);
    expect(left && zoomedId(left)).toBeNull();
  });

  it('M00-11 Esc without a zoom is left to the browser and other handlers', () => {
    expect(run(stateAt(doc, 'two'), leaveZoom)).toBeNull();
  });

  it('M00-11 the caret stays inside the zoomed block', () => {
    const zoomed = run(stateAt(doc, 'two'), setZoom(idOf('child')));
    if (zoomed === null) throw new Error('zoom did not apply');
    expect(caretBlock(zoomed)).toBe('child');
  });

  it('M00-11 in a zoom, no key moves text out of the zoomed block', () => {
    const intoOne = run(stateAt(doc, 'child'), setZoom(idOf('one')));
    if (intoOne === null) throw new Error('zoom did not apply');
    expect(run(intoOne, outdent)).toBeNull();
    const intoChild = run(stateAt(doc, 'child', 0), zoomIntoBlock);
    if (intoChild === null) throw new Error('zoom did not apply');
    for (const name of ['Backspace', 'Tab', 'Shift-Tab', 'Alt-ArrowUp', 'Alt-ArrowDown']) {
      expect(run(intoChild, key(name)), name).toBeNull();
    }
    const atGrandchild = run(stateAt(doc, 'grandchild'), setZoom(idOf('child')));
    if (atGrandchild === null) throw new Error('zoom did not apply');
    expect(run(atGrandchild, key('Delete'))).toBeNull();
  });

  it('M00-11 Mod+↑ in the zoomed block declines: its children are what the reader asked for', () => {
    const zoomed = run(stateAt(doc, 'child'), zoomIntoBlock);
    if (zoomed === null) throw new Error('zoom did not apply');
    expect(run(zoomed, collapse)).toBeNull();
  });

  it('M00-11 Enter in the zoomed block’s own line starts its first child', () => {
    const zoomed = run(stateAt(doc, 'two'), zoomIntoBlock);
    if (zoomed === null) throw new Error('zoom did not apply');
    const after = run(zoomed, key('Enter'));
    expect(after && outline(after.doc)).toEqual([
      { one: [{ child: ['grandchild'] }] },
      { two: [''] },
    ]);
  });

  it('M00-11 Ctrl+Home and Ctrl+End go to the first and last line shown, in a zoom its own', () => {
    const start = run(stateAt(doc, 'grandchild'), key('Ctrl-Home'));
    expect(start && [caretBlock(start), start.selection.$from.parentOffset]).toEqual(['one', 0]);
    const end = run(stateAt(doc, 'one'), key('Ctrl-End'));
    expect(end && [caretBlock(end), end.selection.$from.parentOffset]).toEqual(['two', 3]);
    const zoomed = run(stateAt(doc, 'grandchild'), setZoom(idOf('child')));
    if (zoomed === null) throw new Error('zoom did not apply');
    const first = run(zoomed, key('Ctrl-Home'));
    expect(first && caretBlock(first)).toBe('child');
    const last = run(first ?? zoomed, key('Ctrl-End'));
    expect(last && caretBlock(last)).toBe('grandchild');
    const hidden = sketch(
      { text: 'one' },
      { text: 'two', collapsed: true, children: [{ text: 'c' }] },
    );
    const toHidden = run(stateAt(hidden, 'one'), key('Ctrl-End'));
    expect(toHidden && caretBlock(toHidden)).toBe('two');
  });

  it('M00-11 deleting the zoomed block ends the zoom', () => {
    const zoomed = run(stateAt(doc, 'child'), zoomIntoBlock);
    if (zoomed === null) throw new Error('zoom did not apply');
    const child = zoomed.doc.firstChild?.child(1);
    if (child === undefined) throw new Error('no child');
    const pos = 1 + (zoomed.doc.firstChild?.firstChild?.nodeSize ?? 0);
    const after = zoomed.apply(zoomed.tr.delete(pos, pos + child.nodeSize));
    expect(zoomedId(after)).toBeNull();
  });
});

describe('places for screen readers', () => {
  it('M00-11 gives every block its level, position and number of siblings', () => {
    const doc = sketch(
      { text: 'one', children: [{ text: 'a' }, { text: 'b' }] },
      { text: 'two' },
      { text: 'three' },
    );
    expect(places(doc).map(({ node, place }) => [node.firstChild?.textContent, place])).toEqual([
      ['one', { level: 1, position: 1, siblings: 3, children: 2 }],
      ['a', { level: 2, position: 1, siblings: 2, children: 0 }],
      ['b', { level: 2, position: 2, siblings: 2, children: 0 }],
      ['two', { level: 1, position: 2, siblings: 3, children: 0 }],
      ['three', { level: 1, position: 3, siblings: 3, children: 0 }],
    ]);
  });
});
