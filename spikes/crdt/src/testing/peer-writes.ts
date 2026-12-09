// What the two-device property of M00-10e records about each device: what its own commands touched,
// and who changed a section's place or status when, so that it can tell what undo and redo may
// change and what the other device decided later.
import type { VersionVector } from 'loro-crdt';
import { History } from '../history.ts';
import type { Outline, SectionId } from '../outline.ts';
import type { Device } from './outline-script.ts';

/** The undo steps of the commands, and what each may change. */
export const KINDS: Readonly<Record<string, 'place' | 'title' | 'status'>> = {
  'outline.createSection': 'place',
  'outline.moveSection': 'place',
  'outline.trashSection': 'place',
  'outline.restoreSection': 'place',
  'outline.editTitle': 'title',
  'outline.setStatus': 'status',
};

export interface Peer {
  readonly name: Device;
  readonly outline: Outline;
  readonly history: History;
  readonly peer: `${number}`;
  /** Sections this device has seen. */
  readonly known: Set<SectionId>;
  /** What this device's own commands touched: undo and redo may change nothing else. */
  readonly words: Set<string>;
  readonly placed: Set<SectionId>;
  readonly restored: Set<SectionId>;
  readonly statused: Set<SectionId>;
}

export function peerOf(name: Device, outline: Outline, known: Iterable<SectionId>): Peer {
  return {
    name,
    outline,
    history: new History(outline),
    peer: outline.doc.peerIdStr,
    known: new Set(known),
    words: new Set(),
    placed: new Set(),
    restored: new Set(),
    statused: new Set(),
  };
}

/** How many of `peer`'s operations a version holds. */
export const opsOf = (version: VersionVector, peer: Peer): number => version.get(peer.peer) ?? 0;

type Attribute = 'place' | 'status';

/**
 * A change of a section's place or status, by the device that made it: `end` is that device's own
 * operation count after it, `knows` how many of the other device's operations it had seen.
 */
interface Write {
  readonly device: Device;
  readonly section: SectionId;
  readonly attribute: Attribute;
  readonly end: number;
  readonly knows: number;
}

export class Writes {
  readonly #all: Write[] = [];

  /** `peer` has just changed the attribute, having seen `knows` operations of the other device. */
  add(peer: Peer, section: SectionId, attribute: Attribute, knows: number): void {
    const end = opsOf(peer.outline.doc.oplogVersion(), peer);
    this.#all.push({ device: peer.name, section, attribute, end, knows });
  }

  /**
   * Whether `other` changed the attribute after it had seen `peer`'s last change of it, and `peer`
   * has that change: then undo and redo on `peer` must leave it. Read before the step. A move counts
   * only while it is the section's last move in effect: Loro drops a move that would close a cycle
   * (found by the property).
   */
  decidedLater(peer: Peer, other: Peer, section: SectionId, attribute: Attribute): boolean {
    const has = opsOf(peer.outline.doc.oplogVersion(), other);
    const ofSection = (device: Device): Write[] =>
      this.#all.filter(
        (w) => w.device === device && w.section === section && w.attribute === attribute,
      );
    const mine = ofSection(peer.name).at(-1);
    if (mine === undefined) return false;
    const later = (w: Write): boolean => w.knows >= mine.end && w.end <= has;
    const theirs = ofSection(other.name);
    if (attribute === 'status') return theirs.some(later);
    const last = peer.outline.lastMove(section);
    if (last?.peer !== other.peer) return false;
    // The write the last move belongs to: the first that ends after its counter.
    const effective = theirs.find((w) => w.end > last.counter);
    return effective !== undefined && later(effective);
  }
}
