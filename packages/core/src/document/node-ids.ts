// Under which ID a node of a tree is known, whatever its data says. Another device or program can
// leave an ID out, write something else, or give one to several nodes (docs/tech/data-model.md).
import type { LoroDoc, LoroMap, TreeID } from 'loro-crdt';
import { type Id, type IdPrefix, isId, standInId } from '../id.ts';

/** A node with its data, which Loro makes anew every time it is asked for. */
export interface NodeData {
  readonly id: TreeID;
  readonly data: LoroMap;
}

/**
 * The ID of every node. Of several nodes with the same one the oldest keeps it, so that an honest
 * copy never takes an identity away; a forged one can, because it says itself how old it is. The stand-in for the others comes from the node alone, so every
 * device finds the same.
 */
export function idsOf<Prefix extends IdPrefix>(
  doc: LoroDoc,
  prefix: Prefix,
  nodes: readonly NodeData[],
): ReadonlyMap<TreeID, Id<Prefix>> {
  const age = byAge(doc);
  const owners = new Map<Id<Prefix>, TreeID>();
  const others: TreeID[] = [];
  for (const { id: node, data } of nodes) {
    const id = data.get('id');
    const owner = isId(id, prefix) ? owners.get(id) : undefined;
    if (!isId(id, prefix) || (owner !== undefined && age(owner, node) < 0)) {
      others.push(node);
    } else {
      owners.set(id, node);
      if (owner !== undefined) others.push(owner);
    }
  }
  for (const node of others.sort(age)) {
    const id = standInId(prefix, node, (taken) => owners.has(taken));
    owners.set(id, node);
  }
  return new Map([...owners].map(([id, node]) => [node, id]));
}

interface Age {
  readonly lamport: number;
  readonly peer: bigint;
  readonly counter: number;
}

/** Orders nodes by when they were made, the same on every device. */
function byAge(doc: LoroDoc): (a: TreeID, b: TreeID) => number {
  const lamportOf = lamportTimes(doc);
  const ages = new Map<TreeID, Age>();
  const ageOf = (node: TreeID): Age => {
    const known = ages.get(node);
    if (known !== undefined) return known;
    const [counter, peer] = node.split('@') as [string, `${number}`];
    const age = {
      lamport: lamportOf(peer, Number(counter)),
      peer: BigInt(peer),
      counter: Number(counter),
    };
    ages.set(node, age);
    return age;
  };
  return (first, second) => {
    const [a, b] = [ageOf(first), ageOf(second)];
    if (a.lamport !== b.lamport) return a.lamport < b.lamport ? -1 : 1;
    return a.peer === b.peer ? a.counter - b.counter : a.peer < b.peer ? -1 : 1;
  };
}

/** Operations of one device that follow each other, and the Lamport time of the first. */
interface Span {
  readonly counter: number;
  readonly length: number;
  readonly lamport: number;
}

/**
 * Finds the Lamport time of operations. Loro hands out a change with its message, which can be long,
 * so each is asked for once. It does not find what is not committed yet: that is the latest.
 */
function lamportTimes(doc: LoroDoc): (peer: `${number}`, counter: number) => number {
  const known = new Map<string, Span[]>();
  return (peer, counter) => {
    const spans = known.get(peer) ?? [];
    known.set(peer, spans);
    // The first that does not end before the operation.
    let low = 0;
    for (let high = spans.length; low < high;) {
      const middle = Math.floor((low + high) / 2);
      const span = spans[middle];
      if (span !== undefined && span.counter + span.length <= counter) low = middle + 1;
      else high = middle;
    }
    let span = spans[low];
    if (span === undefined || span.counter > counter) {
      try {
        span = doc.getChangeAt({ peer, counter });
      } catch {
        return Infinity;
      }
      spans.splice(low, 0, { counter: span.counter, length: span.length, lamport: span.lamport });
    }
    return span.lamport + counter - span.counter;
  };
}
