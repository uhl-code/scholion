// The Yjs baseline's loading side (M00-10b, ADR-0003): what a page needs to open the Yjs files of
// a project, without Loro, so that it measures Yjs alone (the lab's page `crdt-load/?crdt=yjs`,
// M00-10f). Writing them needs Loro and lives in baseline.ts, which the generator loads.
export { canonicalJson } from '../json.ts';
export { decodeFile, type ProjectFile } from '../files.ts';
export { canWriteFiles, readProjectFiles } from '../opfs.ts';
export type { YjsProject, YjsStats } from './baseline.ts';
export { type LoadedYjsProject, loadYjsProject, readYjsFirstView } from './load.ts';
export { sectionOrder, type Shape, yjsShape } from './shape.ts';
