// The sketch schema of editor.md as Tiptap nodes: `doc → item+` (editor.md has `item*`; the caret
// needs a block, ADR-0004), an `item` with `line item*`. An item is prosemirror-flat-list's list
// node: the group `flatList` is how its clipboard plugin finds it, and `kind` and `order` are
// attributes it reads. Not here yet: `derivedTo`, the `embed` and `ink` types, inline content.
import { getSchema, Node } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { listToDOM } from 'prosemirror-flat-list';
import { isBlockId } from './ids.ts';

/** Block types of editor.md; `thought` is the plain default. */
export const BLOCK_TYPES = [
  'thought',
  'question',
  'claim',
  'pro',
  'contra',
  'evidence',
  'definition',
  'example',
  'quote',
  'formula',
  'todo',
  'note',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const isBlockType = (value: unknown): value is BlockType =>
  typeof value === 'string' && (BLOCK_TYPES as readonly string[]).includes(value);

const SketchDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'item+',
});

const Text = Node.create({ name: 'text', group: 'inline' });

/** The text of a block, one paragraph without line breaks for now (ADR-0004, gaps). */
const Line = Node.create({
  name: 'line',
  content: 'text*',
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: () => ['p', { class: 'sketch-line' }, 0],
});

const Item = Node.create({
  name: 'item',
  group: 'flatList',
  content: 'line item*',
  defining: true,
  // Pasted HTML is foreign: an attribute comes only from the editor's own data attributes, checked,
  // never from what a web page's `<li type>` or `value` says.
  addAttributes: () => ({
    id: {
      default: '',
      rendered: false,
      parseHTML: (element) => {
        const id = element.getAttribute('data-block-id');
        return isBlockId(id) ? id : '';
      },
    },
    type: {
      default: 'thought',
      rendered: false,
      parseHTML: (element) => {
        const type = element.getAttribute('data-block-type');
        return isBlockType(type) ? type : 'thought';
      },
    },
    checked: {
      default: false,
      rendered: false,
      parseHTML: (element) => element.getAttribute('data-block-checked') === 'true',
    },
    // Pasted children are meant to be seen.
    collapsed: { default: false, rendered: false, parseHTML: () => false },
    kind: { default: 'bullet', rendered: false, parseHTML: () => 'bullet' },
    order: { default: null, rendered: false, parseHTML: () => null },
  }),
  parseHTML: () => [{ tag: 'li' }],
  // What the clipboard carries; the editor itself draws blocks with ItemView (item-view.ts).
  renderHTML: ({ node }) =>
    listToDOM({
      node,
      nativeList: true,
      getAttributes: (item) => ({
        'data-block-id': String(item.attrs['id']),
        'data-block-type': String(item.attrs['type']),
        ...(item.attrs['checked'] === true ? { 'data-block-checked': 'true' } : {}),
      }),
    }),
});

export const sketchNodes = [SketchDocument, Item, Line, Text];

/** The schema without an editor, for commands run on a plain EditorState. */
export const sketchSchema = (): Schema => getSchema(sketchNodes);
