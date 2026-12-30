// The storage worker. The app builds and starts it, and talks to it through `connectStorage`.
import { createOpfsFS } from './opfs.ts';
import { serveStorage, type StorageWorkerScope } from './serve-storage.ts';

serveStorage(globalThis as unknown as StorageWorkerScope, createOpfsFS());
