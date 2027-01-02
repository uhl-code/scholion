// The one place where the document of a project comes into being, new or from stored bytes, so that
// every document has its marks configured and a peer of its own (docs/tech/data-model.md).
import { LoroDoc } from 'loro-crdt';
import type { Environment } from '../environment.ts';
import { createId } from '../id.ts';
import { failure, type Result, success } from '../result.ts';
import { BRIEF_TEXTS } from '../schema/brief.ts';
import { FORMAT_VERSION } from '../schema/meta.ts';
import { briefText } from './brief.ts';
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

export type OpenFailure =
  /** Not what Loro writes, or damaged. */
  | { readonly code: 'unreadable' }
  /** They build on changes that are not among them. */
  | { readonly code: 'incomplete' }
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
  configureTrees(doc);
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

/** Opens what `LoroDoc.export` wrote, a snapshot or all updates of a project. */
export function openProject(
  bytes: Uint8Array,
  environment: Pick<Environment, 'randomBytes'>,
): Result<LoroDoc, OpenFailure> {
  const doc = newDocument(environment);
  try {
    // `pending` names changes that were left out, because others that they build on are missing.
    if (doc.import(bytes).pending !== null) return failure({ code: 'incomplete' });
  } catch {
    return failure({ code: 'unreadable' });
  }
  // Nothing of ours writes a file without the changes before it (docs/tech/versioning.md).
  if (doc.isShallow()) return failure({ code: 'incomplete' });
  const { formatVersion } = readMeta(doc).value;
  if (formatVersion === null) return failure({ code: 'unknown-format' });
  return formatVersion > FORMAT_VERSION
    ? failure({ code: 'newer-format', formatVersion })
    : success(doc);
}
