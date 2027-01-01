// The prose schema for a section stored as one Loro text (M00-11k). It differs from the one of
// M00-11a in two nodes: a footnote is one character of the text, without content – its words are a
// text of their own, for its own small editor – and `unknown` shows what a newer version of the app
// wrote, so that this one neither draws nor deletes it.
import { getSchema, Node } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { proseExtensions } from '../prose/schema.ts';

const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ id: { default: '', rendered: false, parseHTML: () => '' } }),
  renderHTML: () => ['sup', { class: 'prose-footnote' }],
});

const Unknown = Node.create({
  name: 'unknown',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ raw: { default: null, rendered: false, parseHTML: () => null } }),
  renderHTML: () => ['span', { class: 'prose-unknown' }],
});

/** Set where a line says so much that it is not written again for a name alone (lines.ts, ids.ts). */
export const LONG = { isLong: { default: null, rendered: false, parseHTML: () => null } };

export const sectionExtensions = [
  ...proseExtensions
    .filter(({ name }) => name !== 'footnote')
    .map((extension) =>
      extension instanceof Node && extension.name === 'paragraph'
        ? extension.extend({
            addAttributes() {
              return { ...this.parent?.(), ...LONG };
            },
          })
        : extension,
    ),
  Footnote,
  Unknown,
];

/** The schema without an editor. */
export const sectionSchema = (): Schema => getSchema(sectionExtensions);
