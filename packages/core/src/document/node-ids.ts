// Under which ID a node of a tree is known, whatever its data says. Another device or program can
// leave an ID out, write something else, or give one to several nodes (docs/tech/data-model.md).
import type { LoroDoc, LoroMap, TreeID } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId, type Id, type IdPrefix, isId } from '../id.ts';

/** A node with its data, which Loro makes anew every time it is asked for. */
export interface NodeData {
  readonly id: TreeID;
  readonly data: LoroMap;
}

/**
 * The ID of every node. Of several nodes with the same one the oldest keeps it, so that a copy never
 * takes an identity away. The stand-in for the others comes from the node alone, so every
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
    const id = createId(prefix, { randomBytes: bytesFrom(node) }, (taken) => owners.has(taken));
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
  const ages = new Map<TreeID, Age>();
  const ageOf = (node: TreeID): Age => {
    const known = ages.get(node);
    if (known !== undefined) return known;
    const [counter, peer] = node.split('@') as [string, `${number}`];
    const age = {
      lamport: lamportOf(doc, peer, Number(counter)),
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

/** Lamport time of an operation. Loro does not find what is not committed yet: that is the latest. */
function lamportOf(doc: LoroDoc, peer: `${number}`, counter: number): number {
  try {
    const change = doc.getChangeAt({ peer, counter });
    return change.lamport + counter - change.counter;
  } catch {
    return Infinity;
  }
}

/** Bytes that follow from a text (FNV-1a, 64 bits), for stand-ins: not for anything secret. */
function bytesFrom(text: string): Environment['randomBytes'] {
  let hash = 0xcbf29ce484222325n;
  const mix = (value: number): void => {
    hash = BigInt.asUintN(64, (hash ^ BigInt(value)) * 0x100000001b3n);
  };
  for (let index = 0; index < text.length; index++) mix(text.charCodeAt(index));
  return (length) =>
    Uint8Array.from({ length }, (_, index) => {
      mix(index);
      return Number(hash >> 56n);
    });
}
