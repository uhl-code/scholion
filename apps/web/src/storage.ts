// Where this device keeps what the app stores (docs/tech/storage-sync.md#storage-adapters).
import { connectStorage, createMemoryFS, type VaultFS } from '@scholion/vault';
import storageWorker from '@scholion/vault/storage-worker?worker&url';
import { scriptAddress } from './script-address.ts';

const workerAddress = scriptAddress('storage-worker', storageWorker);

/** In the memory of the page everything ends with it, and the app has to say so. */
export type AppStorage =
  | { readonly place: 'browser'; readonly fs: VaultFS }
  | {
      readonly place: 'memory';
      readonly fs: VaultFS;
      readonly reason: 'no-https' | 'refused';
    };

const inMemory = (reason: 'no-https' | 'refused'): AppStorage => ({
  place: 'memory',
  fs: createMemoryFS(),
  reason,
});

/**
 * Opens the storage of this browser, once for the whole visit, or the memory of the page:
 * - `no-https`: the browser gives such a page neither the private file system nor Web Crypto,
 *   without which there are no data files;
 * - `refused`: it does not open the file system, as Safari in a private window.
 */
export async function openStorage(): Promise<AppStorage> {
  if (!isSecureContext) return inMemory('no-https');
  try {
    await navigator.storage.getDirectory();
  } catch {
    return inMemory('refused');
  }
  const worker = new Worker(workerAddress, { type: 'module' });
  return { place: 'browser', fs: connectStorage(worker) };
}

export interface StorageStatus {
  readonly place: AppStorage['place'];
  /** Whether the browser has promised to keep it when space runs short. */
  readonly persistence: Awaited<ReturnType<VaultFS['persistence']>>;
  /** What all of this site takes and may take, in bytes, as far as the browser tells. */
  readonly usage?: number | undefined;
  readonly quota?: number | undefined;
}

export async function storageStatus({
  fs,
  place,
}: Pick<AppStorage, 'fs' | 'place'>): Promise<StorageStatus> {
  if (place === 'memory') return { place, persistence: 'best-effort' };
  const [persistence, { usage, quota }] = await Promise.all([
    fs.persistence(),
    // Some browsers have no answer in a private window.
    navigator.storage.estimate().catch((): StorageEstimate => ({})),
  ]);
  return { place, persistence, usage, quota };
}

/** Asks the browser to keep what is stored; some of them ask the user in turn. */
export const askToKeep = (): Promise<boolean> => navigator.storage.persist().catch(() => false);
