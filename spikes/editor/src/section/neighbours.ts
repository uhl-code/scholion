// Which groups next to each other are one for Loro (M00-11m): it has lines, and only what they say
// keeps the groups around them apart (lines.ts).
import type { Node } from '@tiptap/pm/model';
import type { Value } from 'loro-crdt/web';
import { isSame } from './lines.ts';

type Neighbour = Node | null | undefined;

const LISTS = ['bulletList', 'orderedList'];
const CELLS = ['tableCell', 'tableHeader'];

/** Whether the two have no name to tell them apart, and would be read as one. */
export const isOneInLoro = (node: Neighbour, next: Neighbour): boolean =>
  next?.type !== undefined &&
  node?.type === next.type &&
  (LISTS.includes(node.type.name) ||
    (node.type.name === 'unknownGroup' &&
      isSame(node.attrs['raw'] as Value, next.attrs['raw'] as Value)));

/** Whether two groups would be read as one because they have the same name. */
export const isOneByName = (node: Neighbour, next: Neighbour): boolean =>
  node?.attrs['id'] === next?.attrs['id'] &&
  (node?.type === next?.type ||
    [node, next].every((cell) => CELLS.includes(cell?.type.name ?? '')));
