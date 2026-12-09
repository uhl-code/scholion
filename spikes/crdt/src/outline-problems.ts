// The rules of the outline's tree (data-model.md, invariants 1 and 6), checked by the tests after
// every step; apart from outline.ts so that the class stays readable.
import type { LoroTree, TreeID } from 'loro-crdt';
import { isSectionId } from './outline-types.ts';

/** The IDs of the two hidden roots: the trash node and the nursery node. */
export interface HiddenRoots {
  readonly trash: TreeID;
  readonly nursery: TreeID;
}

/**
 * What breaks the outline's rules: a missing or misplaced hidden node, a deleted node (commands
 * never delete; the trash is a place), a node that is not a section, a section ID used twice, a
 * parent chain that does not end.
 */
export function treeProblems(tree: LoroTree, hidden: HiddenRoots): string[] {
  const problems: string[] = [];
  for (const kind of ['trash', 'nursery'] as const) {
    const id = hidden[kind];
    const node = tree.getNodeByID(id);
    if (node === undefined || tree.isNodeDeleted(id)) {
      problems.push(`the ${kind} node is gone`);
    } else if (node.parent() !== undefined) {
      problems.push(`the ${kind} node is not a root`);
    }
  }
  const seen = new Set<string>();
  const all = tree.nodes();
  for (const node of all) {
    if (tree.isNodeDeleted(node.id)) {
      problems.push(`node ${node.id} is deleted`);
      continue;
    }
    let depth = 0;
    for (let up = node.parent(); up !== undefined; up = up.parent()) {
      if (++depth > all.length) {
        problems.push(`the parents of ${node.id} never end`);
        break;
      }
    }
    if (node.id === hidden.trash || node.id === hidden.nursery) continue;
    const id = node.data.get('id');
    if (!isSectionId(id)) problems.push(`node ${node.id} is not a section`);
    else if (seen.has(id)) problems.push(`section ${id} appears twice`);
    else seen.add(id);
  }
  return problems;
}
