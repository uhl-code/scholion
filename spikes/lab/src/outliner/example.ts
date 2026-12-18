// The example outline of the lab's outliner page: a short legal argument with every kind of block
// the screen-reader checklist of M00-11d asks about (types, levels, a collapsed block).
import type { JSONContent } from '@scholion/spike-editor';

const block = (
  text: string,
  type = 'thought',
  children: JSONContent[] = [],
  collapsed = false,
): JSONContent => ({
  type: 'item',
  attrs: { type, collapsed },
  content: [{ type: 'line', content: [{ type: 'text', text }] }, ...children],
});

export const EXAMPLE: JSONContent = {
  type: 'doc',
  content: [
    block('Does the heir have to perform the contract?', 'question', [
      block('Yes: the estate passes as a whole, debts included.', 'claim', [
        block('Universal succession, § 1922 BGB', 'evidence'),
        block('Liability for the estate’s debts, § 1967 BGB', 'evidence'),
      ]),
      block('Unless the obligation was strictly personal.', 'contra', [
        block('Service contracts end with death, § 613 BGB', 'evidence'),
      ]),
    ]),
    block('Limitation periods', 'thought', [block('Look up § 199 BGB', 'todo')], true),
    block('Legacy is not the same as inheritance', 'definition'),
  ],
};
