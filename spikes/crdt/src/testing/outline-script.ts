// Scripts for the outline's property tests: a base outline that a third device made, two devices
// that start from it, and steps for either. A step holds intentions as plain numbers; they become
// a command only when the step runs, against what that device sees then, so every command a
// script runs is one a user could have given there.
import * as fc from 'fast-check';
import { LoroDoc } from 'loro-crdt';
import { Outline, type Place, type SectionId, type SectionStatus, titleWords } from '../outline.ts';

export const STATUSES = [
  'idea',
  'sketched',
  'drafted',
  'revised',
  'final',
] as const satisfies readonly SectionStatus[];

const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';

/** The `n`-th section ID of a run: valid IDs that never repeat. */
export function sectionId(n: number): SectionId {
  let suffix = '';
  for (let rest = n, digit = 0; digit < 8; digit++, rest = Math.floor(rest / 32)) {
    suffix = (CROCKFORD[rest % 32] ?? '0') + suffix;
  }
  return `sec-${suffix}`;
}

/** Picks: numbers that choose among what is there when the step runs. */
const pick = fc.nat({ max: 999 });

/** Section `i` goes under the earlier section `parent % (i + 1)`, or to the top when that is `i`. */
export interface BaseSection {
  readonly parent: number;
  readonly words: number;
}

export const baseOutlineOf = (
  minLength: number,
  maxLength: number,
): fc.Arbitrary<readonly BaseSection[]> =>
  fc.array(fc.record({ parent: pick, words: fc.integer({ min: 1, max: 3 }) }), {
    minLength,
    maxLength,
  });

export const baseOutline = baseOutlineOf(3, 12);

export type Intent =
  | { readonly kind: 'create'; readonly parent: number; readonly index: number }
  | {
      readonly kind: 'move';
      readonly section: number;
      readonly parent: number;
      readonly index: number;
    }
  | { readonly kind: 'trash'; readonly section: number }
  | {
      readonly kind: 'restore';
      readonly section: number;
      readonly parent: number;
      readonly index: number;
    }
  | { readonly kind: 'insertWord'; readonly section: number; readonly at: number }
  | {
      readonly kind: 'deleteWords';
      readonly section: number;
      readonly from: number;
      readonly count: number;
    }
  | { readonly kind: 'setStatus'; readonly section: number; readonly status: SectionStatus };

export type EditIntent = Extract<Intent, { kind: 'insertWord' | 'deleteWords' | 'setStatus' }>;

/** Edits of a section's data, which the focused property gives the second device. */
export const editIntent: fc.Arbitrary<EditIntent> = fc.oneof(
  fc.record({ kind: fc.constant('insertWord'), section: pick, at: pick }),
  fc.record({
    kind: fc.constant('deleteWords'),
    section: pick,
    from: pick,
    count: fc.integer({ min: 1, max: 2 }),
  }),
  fc.record({
    kind: fc.constant('setStatus'),
    section: pick,
    status: fc.constantFrom(...STATUSES),
  }),
);

/** Moves come most often, so that the two devices often move and edit the same section. */
export const intent: fc.Arbitrary<Intent> = fc.oneof(
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant('create'), parent: pick, index: pick }),
  },
  {
    weight: 4,
    arbitrary: fc.record({ kind: fc.constant('move'), section: pick, parent: pick, index: pick }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('trash'), section: pick }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('restore'),
      section: pick,
      parent: pick,
      index: pick,
    }),
  },
  { weight: 6, arbitrary: editIntent },
);

export type Device = 'a' | 'b';
export type Step =
  { readonly device: Device; readonly intent: Intent } | { readonly sync: 'a→b' | 'b→a' | 'both' };

export const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ device: fc.constantFrom('a', 'b'), intent }) },
  { weight: 1, arbitrary: fc.record({ sync: fc.constantFrom('a→b', 'b→a', 'both') }) },
);

/** A step on one device with an undo stack (M00-10c): a command, undo or redo. */
export type HistoryStep = { readonly intent: Intent } | { readonly history: 'undo' | 'redo' };

export const historyStep: fc.Arbitrary<HistoryStep> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ intent }) },
  { weight: 2, arbitrary: fc.record({ history: fc.constantFrom('undo', 'redo') }) },
);

/**
 * A step on two devices with an undo stack each (M00-10e): a command, undo or redo up to four times
 * in a row, or a sync. Undo comes in runs, so that a device often reaches a command it gave before
 * the other device wrote into what that command made.
 */
export type PeerStep =
  | { readonly device: Device; readonly intent: Intent }
  | { readonly device: Device; readonly history: 'undo' | 'redo'; readonly times: number }
  | { readonly sync: 'a→b' | 'b→a' | 'both' };

const device = fc.constantFrom<Device>('a', 'b');

export const peerStep: fc.Arbitrary<PeerStep> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ device, intent }) },
  {
    weight: 4,
    arbitrary: fc.record({
      device,
      history: fc.constantFrom('undo', 'undo', 'redo'),
      times: fc.integer({ min: 1, max: 4 }),
    }),
  },
  { weight: 3, arbitrary: fc.record({ sync: fc.constantFrom('a→b', 'b→a', 'both') }) },
);

/** What a command did, for the test's own account of what the outline must hold. */
export type Effect =
  | {
      readonly kind: 'created';
      readonly section: SectionId;
      readonly parent: SectionId | null;
      readonly word: string;
    }
  | { readonly kind: 'moved'; readonly section: SectionId; readonly place: Place }
  | { readonly kind: 'trashed' | 'restored'; readonly section: SectionId }
  | { readonly kind: 'wordInserted'; readonly section: SectionId; readonly word: string }
  | { readonly kind: 'wordsDeleted'; readonly section: SectionId; readonly words: string[] }
  | { readonly kind: 'statusSet'; readonly section: SectionId; readonly status: SectionStatus };

/** New section IDs and title words of one run: unique across both devices. */
export class Names {
  #sections = 0;
  readonly #words = new Map<string, number>();
  #clock = 0;

  section(): SectionId {
    return sectionId(++this.#sections);
  }

  /** `o1`, `a1`, `b1` …: the base's words and each device's, never repeated. */
  word(prefix: 'o' | Device): string {
    const next = (this.#words.get(prefix) ?? 0) + 1;
    this.#words.set(prefix, next);
    return `${prefix}${String(next)}`;
  }

  now(): string {
    return new Date(Date.UTC(2026, 11, 7, 0, 0, ++this.#clock)).toISOString();
  }
}

const choose = <T>(items: readonly T[], at: number): T | undefined => items[at % items.length];

/**
 * Runs `intent` on the outline of `device` as the command a user there could give, or does
 * nothing when there is nothing to give it to (no section, no word, an empty trash).
 */
export function runIntent(
  outline: Outline,
  device: Device,
  intent: Intent,
  names: Names,
): Effect | null {
  const sections = outline.sections();
  switch (intent.kind) {
    case 'create': {
      const section = names.section();
      const word = names.word(device);
      const parent = choose([null, ...sections], intent.parent) ?? null;
      outline.createSection(section, { parent, index: intent.index }, word);
      return { kind: 'created', section, parent, word };
    }
    case 'move':
    case 'restore': {
      // What the trash view lists: deleted sections, and withdrawn ones another device wrote into.
      const candidates = intent.kind === 'move' ? sections : outline.shownInTrash();
      const section = choose(candidates, intent.section);
      if (section === undefined) return null;
      const inside = outline.subtree(section);
      const parents = [null, ...sections.filter((id) => !inside.includes(id))];
      const place = { parent: choose(parents, intent.parent) ?? null, index: intent.index };
      if (intent.kind === 'move') {
        outline.moveSection(section, place);
        return { kind: 'moved', section, place };
      }
      outline.restoreSection(section, place);
      return { kind: 'restored', section };
    }
    case 'trash': {
      const section = choose(sections, intent.section);
      if (section === undefined) return null;
      outline.trashSection(section, names.now());
      return { kind: 'trashed', section };
    }
    case 'insertWord': {
      const section = choose(sections, intent.section);
      if (section === undefined) return null;
      const word = names.word(device);
      outline.insertWord(
        section,
        intent.at % (titleWords(outline.title(section)).length + 1),
        word,
      );
      return { kind: 'wordInserted', section, word };
    }
    case 'deleteWords': {
      const section = choose(sections, intent.section);
      if (section === undefined) return null;
      const count = titleWords(outline.title(section)).length;
      if (count === 0) return null;
      const words = outline.deleteWords(section, intent.from % count, intent.count);
      return { kind: 'wordsDeleted', section, words };
    }
    case 'setStatus': {
      const section = choose(sections, intent.section);
      if (section === undefined) return null;
      outline.setStatus(section, intent.status);
      return { kind: 'statusSet', section, status: intent.status };
    }
  }
}

/** Sends `to` what `from` has and `to` lacks, as one update: what file sync delivers. */
export function syncInto(to: Outline, from: Outline): void {
  to.doc.import(from.doc.export({ mode: 'update', from: to.doc.oplogVersion() }));
}

export interface Devices {
  readonly a: Outline;
  readonly b: Outline;
  /** Every section of the base, in document order, where it was born and the words of its title. */
  readonly base: readonly {
    readonly section: SectionId;
    readonly parent: SectionId | null;
    readonly words: readonly string[];
  }[];
}

/**
 * The base, made on a third device, opened on two devices. `swap` swaps their peer IDs: Loro
 * breaks ties between concurrent changes by peer ID, so both orders must be tried.
 */
export function startDevices(base: readonly BaseSection[], swap: boolean, names: Names): Devices {
  const originDoc = new LoroDoc();
  originDoc.setPeerId(3n);
  const origin = Outline.create(originDoc);
  const made: { section: SectionId; parent: SectionId | null; words: string[] }[] = [];
  base.forEach(({ parent, words: count }, index) => {
    const section = names.section();
    const words = Array.from({ length: count }, () => names.word('o'));
    const at = parent % (index + 1);
    const place = { parent: at === index ? null : (made[at]?.section ?? null), index: parent };
    origin.createSection(section, place, words.map((word) => ` ${word} `).join(''));
    made.push({ section, parent: place.parent, words });
  });
  const snapshot = origin.doc.export({ mode: 'snapshot' });
  const open = (peer: bigint): Outline => {
    const doc = new LoroDoc();
    doc.setPeerId(peer);
    doc.import(snapshot);
    return new Outline(doc);
  };
  origin.doc.free();
  return { a: open(swap ? 2n : 1n), b: open(swap ? 1n : 2n), base: made };
}

/**
 * Waits for the next task; a property awaits it once per run. `free()` releases a Loro document
 * only once every JS handle into it, down to the nodes and texts a read returns, is finalized, and
 * Node runs finalizers between tasks. fast-check starts no task between runs, so without this a
 * property keeps the documents of all its runs: 3,000 runs took 876 MB of WASM memory, and 10,000
 * ran out of it; with this, 12 MB (M00-10e).
 */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
