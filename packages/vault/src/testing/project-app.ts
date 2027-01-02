// A project on a device, from opening it to the end of the app, for tests of storing and loading.
import type { Environment } from '@scholion/core';
import { createProject, type ProjectDocument } from '@scholion/core/document';
import { Device, FakeClock, must, seededEnvironment } from '@scholion/core/testing';
import type { ProjectStorage } from '../data-file.ts';
import { type FileNotice, loadProject } from '../load-project.ts';
import { createMemoryFS, type MemoryFile, type MemoryFSOptions } from '../memory.ts';
import { type Note, Precaution } from '../precaution.ts';
import { ProjectWriter, type SaveState } from '../save-project.ts';
import { paper } from './paper.ts';

export const DEVICE_ID = 'dev-0000test';
export const FOLDER = 'projects/prj-0000test';

export type StoredFiles = Map<string, MemoryFile>;

export interface AppOptions {
  readonly files?: StoredFiles;
  readonly seed?: number;
  readonly deviceId?: string;
  readonly device?: MemoryFSOptions['device'];
  readonly encryption?: ProjectStorage['encryption'];
  readonly isFromHistory?: boolean;
  /** What the last start has left. */
  readonly note?: Note;
}

/** What is in `files`, as the app sees it after a start. */
export const storageOn = (
  files: StoredFiles,
  { device, encryption = 'none' }: Pick<AppOptions, 'device' | 'encryption'> = {},
  now: () => number = () => 0,
): ProjectStorage => ({
  fs: createMemoryFS({ files, now, ...(device === undefined ? {} : { device }) }),
  folder: FOLDER,
  encryption,
});

/** An app with the project open, which stores what its author does. */
export class App {
  readonly files: StoredFiles;
  readonly clock = new FakeClock();
  readonly project: ProjectStorage;
  readonly device: Device;
  readonly writer: ProjectWriter;
  readonly states: SaveState[] = [];
  readonly errors: unknown[] = [];
  readonly notices: readonly FileNotice[];

  constructor(
    doc: ProjectDocument,
    environment: Environment,
    { files = new Map(), deviceId = DEVICE_ID, ...options }: AppOptions = {},
    notices: readonly FileNotice[] = [],
  ) {
    this.files = files;
    this.notices = notices;
    this.project = storageOn(files, options, () => this.clock.time);
    this.device = new Device('a', doc, environment);
    this.writer = new ProjectWriter({
      project: this.project,
      deviceId,
      doc,
      layer: this.device.layer,
      schedule: this.clock.schedule,
      onState: (state) => void this.states.push(state),
      report: (error) => void this.errors.push(error),
    });
  }

  static create({ seed = 1, ...options }: AppOptions = {}): App {
    const environment = seededEnvironment(seed);
    const doc = createProject({ title: 'T', contentLang: 'de' }, environment);
    return new App(doc, environment, options);
  }

  static async open({ seed = 1, ...options }: AppOptions & { files: StoredFiles }): Promise<App> {
    const environment = seededEnvironment(seed);
    const { result, notices } = await load(options.files, { seed, ...options });
    return new App(must(result), environment, options, notices);
  }

  /** Lets time pass, and everything that was waiting for it come to its end. */
  async pass(ms: number, turns?: number): Promise<void> {
    this.clock.pass(ms);
    await settled(turns);
  }

  write(title: string): void {
    this.device.create(title, { parent: null, index: 0 });
  }

  get titles(): string[] {
    return this.device.outline.sections.map(({ title }) => title);
  }
}

export function load(
  files: StoredFiles,
  {
    seed = 1,
    isFromHistory = false,
    note = paper(),
    ...options
  }: Omit<AppOptions, 'files' | 'deviceId'> = {},
): ReturnType<typeof loadProject> {
  return loadProject({
    project: storageOn(files, options),
    environment: seededEnvironment(seed),
    isFromHistory,
    precaution: new Precaution(note),
    breathe: () => undefined,
  });
}

/** Checksums are computed beside the script, so a few turns of the event loop are needed. */
export async function settled(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
}
