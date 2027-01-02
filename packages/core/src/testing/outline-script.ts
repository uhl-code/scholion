// Random scripts for the outline on two devices (docs/tech/data-model.md, invariants 2, 3 and 6). A
// step holds its choices as plain numbers, which become a command only when the step runs, against
// what that device sees then: so every command is one its author could have given there.
import * as fc from 'fast-check';
import type { LoroDoc } from 'loro-crdt';
import {
  type CallFailure,
  type Command,
  CommandLayer,
  createSection,
  deleteSection,
  editSectionText,
  moveSection,
  restoreSection,
  setSection,
  type UndoResult,
} from '../commands/index.ts';
import type { Place } from '../document/outline-changes.ts';
import { type Outline, readOutline, type Section } from '../document/outline.ts';
import { shownInTrash } from '../document/trash.ts';
import type { Ended } from '../document/ended.ts';
import { createProject, openProject } from '../document/project.ts';
import type { Environment } from '../environment.ts';
import type { Result } from '../result.ts';
import { SECTION_STATUSES, type SectionId, type SectionStatus } from '../schema/section.ts';
import { seededEnvironment } from './environment.ts';

export type DeviceName = 'a' | 'b';

/** One device: its document, and the layer through which its author changes it. */
export class Device {
  readonly name: DeviceName;
  readonly doc: LoroDoc;
  readonly environment: Environment;
  /** What its clock says: it stands still until a test puts it on. */
  time: number;
  layer: CommandLayer;

  constructor(name: DeviceName, doc: LoroDoc, environment: Environment) {
    this.name = name;
    this.doc = doc;
    this.time = environment.now();
    this.environment = { ...environment, now: () => this.time };
    this.layer = new CommandLayer(doc, this.environment);
  }

  get outline(): Outline {
    return readOutline(this.doc);
  }

  /** For what a test writes beside the commands, as another program would. */
  commit(origin: string): void {
    this.doc.commit({ origin });
  }

  /** What a test wrote beside the commands is committed first. */
  run<Args, Value, Failure, Prepared>(
    command: Command<Args, Value, Failure, Prepared>,
    args: NoInfer<Args>,
  ): Result<Value, Failure | CallFailure | Ended> {
    this.commit('foreign');
    return this.layer.run(command, args);
  }

  create(title: string, place: Place): SectionId {
    return must(this.run(createSection, { title, place: placeIn(place) }));
  }

  place(id: SectionId, place: Place): boolean {
    const isInOutline = this.outline.sections.some((section) => section.id === id);
    const args = { id, place: placeIn(place) };
    return must(isInOutline ? this.run(moveSection, args) : this.run(restoreSection, args));
  }

  trash(id: SectionId): void {
    must(this.run(deleteSection, { id }));
  }

  setStatus(id: SectionId, status: SectionStatus): void {
    must(this.run(setSection, { id, changes: { status } }));
  }

  /** Puts a word at the end of a title. */
  write(id: SectionId, word: string, field: 'title' | 'keyStatement' = 'title'): void {
    const { sections, trash, withdrawn } = this.outline;
    const now = [...sections, ...trash, ...withdrawn].find((section) => section.id === id)?.[field];
    const edit = { at: now?.length ?? 0, remove: '', insert: ` ${word}` };
    must(this.run(editSectionText, { id, field, edit }));
  }

  undo(): UndoResult {
    return this.layer.undo();
  }

  redo(): UndoResult {
    return this.layer.redo();
  }

  /** Takes over what the other device has done. */
  receive(other: Device): void {
    const from = this.doc.oplogVersion();
    must(this.layer.receive(other.doc.export({ mode: 'update', from })));
  }

  /** The app is closed and opened again, at once or later: nothing of before can be undone. */
  reopen(time = this.time): void {
    this.layer.free();
    this.time = time;
    this.layer = new CommandLayer(this.doc, this.environment);
  }

  free(): void {
    this.layer.free();
    this.doc.free();
  }
}

/** Commands name the end, because a file or a message knows no infinity. */
export const placeIn = <Where extends { readonly index: number }>(place: Where) => ({
  ...place,
  index: place.index === Infinity ? null : place.index,
});

/** What a test did not expect, or a script lets pass. */
export class Refused extends Error {
  readonly code: unknown;
  constructor(error: unknown) {
    super(JSON.stringify(error));
    this.code = (error as { code?: unknown }).code;
  }
}

export function must<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Refused(result.error);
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
  const candidates = step.kind === 'restore' ? shownInTrash(at.doc) : outline.sections;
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
