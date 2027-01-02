// The one place where the document of a project comes into being, new or from stored bytes, so that
// every document has its marks configured and a peer of its own (docs/tech/data-model.md).
import { decodeImportBlobMeta, LoroDoc, type PeerID } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import { BRIEF_TEXTS } from '../schema/brief.ts';
import { FORMAT_VERSION } from '../schema/meta.ts';
import { briefText } from './brief.ts';
import { type Broken, brokenBy } from './ended.ts';
import { configureMarks } from './marks.ts';
import { addPacks, ensurePacks, readMeta, writeMeta } from './meta.ts';
import { ensureHiddenNodes } from './outline-nodes.ts';
import { ensureSketchRoots } from './sketch-nodes.ts';
import { configureTrees } from './trees.ts';

export interface NewProject {
  readonly title: string;
  /** The language of the work, as a BCP 47 tag. */
  readonly contentLang: string;
  readonly packIds?: readonly string[];
}

/** Not what Loro writes, or damaged. */
export interface Unreadable {
  readonly code: 'unreadable';
}

export type TakeFailure =
  | Unreadable
  /** They build on changes that are not among them. */
  | { readonly code: 'incomplete' }
  /** Loro failed over them, and the document with it. */
  | Broken;

export type OpenFailure =
  /** It does not say in which format it is: not a project, or damaged by another program. */
  | { readonly code: 'unknown-format' }
  /** A later version of the app wrote it in a format this one does not know. */
  | { readonly code: 'newer-format'; readonly formatVersion: number };

/** The origin of the commit that makes a project, which nothing takes back. */
const ORIGIN = 'sys:project.create';

/** An empty document for one editing session: Loro wants a peer that no other session uses. */
function newDocument({ randomBytes }: Pick<Environment, 'randomBytes'>): LoroDoc {
  const doc = new LoroDoc();
  doc.setPeerId(newPeer(randomBytes));
  configureMarks(doc);
  return doc;
}

/** 63 random bits: Loro keeps the highest number of 64 for itself. */
function newPeer(randomBytes: Environment['randomBytes']): bigint {
  const bits = randomBytes(8).reduce((sum, byte) => sum * 256n + BigInt(byte), 0n);
  return BigInt.asUintN(63, bits);
}

export function createProject(
  { title, contentLang, packIds = [] }: NewProject,
  environment: Environment,
): LoroDoc {
  const doc = newDocument(environment);
  configureTrees(doc);
  writeMeta(doc, {
    formatVersion: FORMAT_VERSION,
    projectId: createId('prj', environment, () => false),
    title,
    createdAt: new Date(environment.now()).toISOString(),
    contentLang,
  });
  ensurePacks(doc);
  addPacks(doc, packIds);
  for (const field of BRIEF_TEXTS) briefText(doc, field);
  ensureHiddenNodes(doc);
  ensureSketchRoots(doc);
  doc.commit({ origin: ORIGIN });
  return doc;
}

/** For those who hand a document on and have nothing else to do with Loro. */
export type ProjectDocument = LoroDoc;

/** How many operations of each session there are, by its peer ID. */
export type Versions = ReadonlyMap<string, number>;

/** What Loro makes of bytes from outside: it throws over those that it cannot read. */
function attempt<Value>(work: () => Value): Result<Value, Unreadable | Broken> {
  try {
    return success(work());
  } catch (error) {
    return failure(brokenBy(error) ?? { code: 'unreadable' });
  }
}

/**
 * Up to which operation of each session these bytes go, by what Loro wrote at their beginning.
 * Nothing is unpacked for that, and nothing but the beginning is checked.
 */
export const versionsIn = (payload: Uint8Array): Result<Versions, Unreadable | Broken> =>
  attempt(() => decodeImportBlobMeta(payload, false).partialEndVersionVector.toJSON());

/** The document is of no use any more, Loro is. */
const SPOILT = { code: 'broken', isLoroBroken: false } as const;

export interface LoaderOptions {
  readonly environment: Pick<Environment, 'randomBytes'>;
  /**
   * A snapshot says twice what the project is like: in its history, and as its state at the end,
   * which Loro takes as it stands. From the history alone it takes far longer, but then a snapshot
   * can say nothing else than what its changes lead to.
   */
  readonly isFromHistory?: boolean;
}

/** A stored project on its way into a document, one file after the other, in any order. */
export class ProjectLoader {
  readonly #doc: LoroDoc;

  constructor({ environment, isFromHistory = false }: LoaderOptions) {
    this.#doc = newDocument(environment);
    // While a document is detached, Loro takes in changes and leaves out the state they come with.
    if (isFromHistory) this.#doc.detach();
  }

  /**
   * Takes in what `LoroDoc.export` wrote, a snapshot or an update. Whether all of it could be put in
   * place: the rest waits for changes that it builds on. After `broken` this loader is of no use.
   */
  take(payload: Uint8Array): Result<{ readonly isComplete: boolean }, TakeFailure> {
    const mode = attempt(() => decodeImportBlobMeta(payload, false).mode);
    if (!mode.ok) return mode;
    // Nothing of ours writes a file without the changes before it (docs/tech/versioning.md).
    if (mode.value === 'shallow-snapshot') return failure({ code: 'incomplete' });
    const taken = attempt(() => this.#doc.import(payload).pending === null);
    if (!taken.ok) return taken;
    // Once there is a history, Loro believes no state any more that comes with others. And what it
    // cannot carry out shows here, where everybody knows whose it is.
    if (this.#doc.isDetached() && this.#doc.opCount() > 0) {
      const latest = attempt(() => {
        this.#doc.checkoutToLatest();
      });
      // It is in the document now, and will not go away.
      if (!latest.ok) return latest.error.code === 'broken' ? latest : failure(SPOILT);
    }
    return success({ isComplete: taken.value });
  }

  /** Whether all these operations are in the document: by what Loro says, not by any record. */
  covers(versions: Versions): boolean {
    const there = this.#doc.oplogVersion();
    return [...versions].every(([peer, count]) => (there.get(peer as PeerID) ?? 0) >= count);
  }

  /**
   * The document, if what was taken in makes a project that this version can write in. `unreadable`
   * is the state of a snapshot.
   */
  finish(): Result<LoroDoc, OpenFailure | Unreadable | Broken> {
    const whole = attempt(() => {
      // Loro unpacks a state only when it is read. Read part by part, a forged one makes it panic;
      // read as a whole, it only says so (docs/decisions/0003-crdt-loro.md).
      this.#doc.toJSON();
      // Not before: Loro panics over a forged state if its trees have been asked for already.
      configureTrees(this.#doc);
    });
    if (!whole.ok) return whole;
    const { formatVersion } = readMeta(this.#doc).value;
    if (formatVersion === null) return failure({ code: 'unknown-format' });
    return formatVersion > FORMAT_VERSION
      ? failure({ code: 'newer-format', formatVersion })
      : success(this.#doc);
  }
}

/** Opens what `LoroDoc.export` wrote, a snapshot or all updates of a project. */
export function openProject(
  bytes: Uint8Array,
  environment: Pick<Environment, 'randomBytes'>,
): Result<LoroDoc, OpenFailure | TakeFailure> {
  const loader = new ProjectLoader({ environment });
  const taken = loader.take(bytes);
  if (!taken.ok) return taken;
  return taken.value.isComplete ? loader.finish() : failure({ code: 'incomplete' });
}
