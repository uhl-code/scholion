// What a project says about itself (docs/tech/data-model.md#meta-and-brief).
import { z } from 'zod';
import { type Id, isId } from '../id.ts';
import { catalogId, languageTag, type TreeNodeId, treeNodeId } from './values.ts';

// Zod would otherwise try `new Function`, which the CSP of the app refuses (ADR-0012).
z.config({ jitless: true });

/** The version of the stored format that this code writes (docs/tech/architecture.md#resilience). */
export const FORMAT_VERSION = 1;

/** The fields of the map `meta` that hold one value each. */
export const metaFields = {
  formatVersion: z.int().positive(),
  projectId: z.custom<Id<'prj'>>((value) => isId(value, 'prj')),
  title: z.string(),
  createdAt: z.iso.datetime(),
  contentLang: languageTag,
  trashRootId: treeNodeId,
  nurseryRootId: treeNodeId,
  unsortedRootId: treeNodeId,
};

export interface ProjectMeta {
  readonly formatVersion: number | null;
  readonly projectId: Id<'prj'> | null;
  readonly title: string;
  /** In UTC, as ISO 8601 writes it. */
  readonly createdAt: string | null;
  /** The language of the work, as a BCP 47 tag; `und` where it is not known. */
  readonly contentLang: string;
  readonly packIds: readonly string[];
  readonly trashRootId: TreeNodeId | null;
  readonly nurseryRootId: TreeNodeId | null;
  readonly unsortedRootId: TreeNodeId | null;
}

/** What a field means that is missing or cannot be read. */
export const META_DEFAULTS: ProjectMeta = {
  formatVersion: null,
  projectId: null,
  title: '',
  createdAt: null,
  contentLang: 'und',
  packIds: [],
  trashRootId: null,
  nurseryRootId: null,
  unsortedRootId: null,
};

/** A project uses a few packs. */
export const MAX_PACKS = 50;
export const packIds = z.array(catalogId).max(MAX_PACKS);
