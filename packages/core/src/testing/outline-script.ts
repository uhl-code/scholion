// Random scripts for the outline on two devices (docs/tech/data-model.md, invariants 2, 3 and 6). A
// step holds its choices as plain numbers, which become a command only when the step runs, against
// what that device sees then: so every command is one its author could have given there.
import * as fc from 'fast-check';
import { type LoroDoc, UndoManager } from 'loro-crdt';
import {
  bearSection,
  type Place,
  placeSection,
  repairSection,
  rescueStranded,
  sectionText,
  trashSection,
  writeSection,
} from '../document/outline-changes.ts';
import { ensureHiddenNodes } from '../document/outline-nodes.ts';
import { type Outline, readOutline, type Section, shownInTrash } from '../document/outline.ts';
import { createProject, openProject } from '../document/project.ts';
import type { Environment } from '../environment.ts';
import type { Result } from '../result.ts';
import { SECTION_STATUSES, type SectionId, type SectionStatus } from '../schema/section.ts';
import { seededEnvironment } from './environment.ts';

/** Origins that undo leaves out begin with this. */
export const SYSTEM = 'sys:';
export type DeviceName = 'a' | 'b';

/** One device: its document, and the undo manager as the command layer will have it. */
export class Device {
  readonly name: DeviceName;
  readonly doc: LoroDoc;
  readonly environment: Environment;
  readonly undoManager: UndoManager;

  constructor(name: DeviceName, doc: LoroDoc, environment: Environment) {
    this.name = name;
    this.doc = doc;
    this.environment = environment;
    this.undoManager = new UndoManager(doc, {
      mergeInterval: 0,
      excludeOriginPrefixes: [SYSTEM],
    });
  }

  get outline(): Outline {
    return readOutline(this.doc);
  }

  commit(origin: string): void {
    this.doc.commit({ origin });
  }

  create(title: string, place: Place): SectionId {
    const id = bearSection(this.doc, { parent: place.parent, title }, this.environment);
    this.commit(`${SYSTEM}bear`);
    must(placeSection(this.doc, id, place));
    this.commit('create');
    return id;
  }

  /** What the command layer does before an author's change, in a commit that undo leaves out. */
  #prepare(id: SectionId): void {
    ensureHiddenNodes(this.doc);
    must(repairSection(this.doc, id));
    this.commit(`${SYSTEM}repair`);
  }

  place(id: SectionId, place: Place): boolean {
    this.#prepare(id);
    const isChanged = must(placeSection(this.doc, id, place));
    this.commit('place');
    return isChanged;
  }

  trash(id: SectionId): void {
    this.#prepare(id);
    must(trashSection(this.doc, id, this.environment));
    this.commit('trash');
  }

  setStatus(id: SectionId, status: SectionStatus): void {
    this.#prepare(id);
    must(writeSection(this.doc, id, { status }));
    this.commit('status');
  }

  /** Puts a word at the end of a title. */
  write(id: SectionId, word: string, field: 'title' | 'keyStatement' = 'title'): void {
    this.#prepare(id);
    const text = must(sectionText(this.doc, id, field));
    text.insert(text.length, ` ${word}`);
    this.commit('write');
  }

  undo(): void {
    this.undoManager.undo();
    this.#rescue();
  }

  redo(): void {
    this.undoManager.redo();
    this.#rescue();
  }

  /** Takes over what the other device has done. */
  receive(other: Device): void {
    this.doc.import(other.doc.export({ mode: 'update', from: this.doc.oplogVersion() }));
    this.#rescue();
  }

  #rescue(): void {
    rescueStranded(this.doc);
    this.commit(`${SYSTEM}rescue`);
  }

  free(): void {
    this.undoManager.free();
    this.doc.free();
  }
}

export function must<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

/** Both have seen the same after it. */
export function exchange(a: Device, b: Device): void {
  // Moving sections out of withdrawn ones writes, so a second round tells the other device of it.
  for (let round = 0; round < 2; round++) {
    b.receive(a);
    a.receive(b);
  }
}

/**
 * The same project on two devices, with `titles` at the top of its outline. `seed` decides the peers
 * too, whose order settles what Loro does with changes of the same time.
 */
export function twoDevices(
  titles: readonly string[] = [],
  seed = 1,
): { a: Device; b: Device; ids: SectionId[] } {
  const environment = seededEnvironment(seed);
  const origin = createProject({ title: 'T', contentLang: 'de' }, environment);
  const maker = new Device('a', origin, environment);
  const ids = titles.map((title, index) => maker.create(title, { parent: null, index }));
  const bytes = origin.export({ mode: 'snapshot' });
  maker.free();
  const open = (name: DeviceName): Device =>
    new Device(name, must(openProject(bytes, environment)), environment);
  return { a: open('a'), b: open('b'), ids };
}

const pick = fc.nat({ max: 999 });

export type Step =
  | {
      readonly device: DeviceName;
      readonly kind: 'create' | 'move' | 'trash' | 'restore' | 'word' | 'status';
      readonly section: number;
      readonly parent: number;
      readonly index: number;
    }
  | { readonly device: DeviceName; readonly kind: 'undo' | 'redo'; readonly times: number }
  | { readonly kind: 'sync'; readonly to: DeviceName | 'both' };

const device = fc.constantFrom<DeviceName>('a', 'b');

export const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 7,
    arbitrary: fc.record({
      device,
      // Moves come most often, so that both devices often move the same section.
      kind: fc.constantFrom(
        'create',
        'create',
        'move',
        'move',
        'move',
        'trash',
        'restore',
        'word',
        'status',
      ),
      section: pick,
      parent: pick,
      index: fc.nat({ max: 5 }),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      device,
      kind: fc.constantFrom('undo', 'undo', 'redo'),
      // In a row, so that undo often reaches what the other device has built on.
      times: fc.integer({ min: 1, max: 4 }),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ kind: fc.constant('sync'), to: fc.constantFrom('a', 'b', 'both') }),
  },
);

const choose = <T>(items: readonly T[], at: number): T | undefined => items[at % items.length];

/** The sections a section can go into: those of the outline that are not in it. */
function parentsFor({ sections }: Outline, moving?: Section): (SectionId | null)[] {
  const inside = new Set(moving === undefined ? [] : [moving.id]);
  for (const { id, parent } of sections) if (parent !== null && inside.has(parent)) inside.add(id);
  return [null, ...sections.map(({ id }) => id).filter((id) => !inside.has(id))];
}

/** Runs a step of one device, or nothing when it finds nothing to act on. */
export function runStep(at: Device, step: Exclude<Step, { kind: 'sync' }>, word: string): void {
  if ('times' in step) {
    for (let time = 0; time < step.times; time++) at[step.kind]();
    return;
  }
  const { outline } = at;
  const candidates = step.kind === 'restore' ? shownInTrash(outline) : outline.sections;
  const section = step.kind === 'create' ? undefined : choose(candidates, step.section);
  if (step.kind !== 'create' && section === undefined) return;
  const parent = choose(parentsFor(outline, section), step.parent) ?? null;
  const place = { parent, index: step.index };
  if (section === undefined) {
    at.create(word, place);
  } else if (step.kind === 'move' || step.kind === 'restore') {
    at.place(section.id, place);
  } else if (step.kind === 'trash') {
    at.trash(section.id);
  } else if (step.kind === 'word') {
    at.write(section.id, word, step.index > 3 ? 'keyStatement' : 'title');
  } else {
    at.setStatus(section.id, choose(SECTION_STATUSES, step.index) ?? 'idea');
  }
}

/**
 * Waits for the next task; a property does so once per run. `free()` releases a Loro document only
 * once every handle into it is finalized, which Node does between tasks (M00-10e).
 */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    (globalThis as unknown as { setTimeout: (run: () => void, ms: number) => void }).setTimeout(
      resolve,
      0,
    );
  });
}
