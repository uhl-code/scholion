# Storage, sync and backup

## Storage adapters

All persistence goes through one interface in `packages/vault`:

```ts
interface VaultFS {
  readonly kind: 'opfs' | 'fsa' | 'tauri' | 'memory';
  read(path: string): Promise<Uint8Array>;
  write(path: string, data: Uint8Array): Promise<void>;   // atomic: temp file + rename
  list(dir: string): Promise<{ name: string; kind: 'file' | 'dir'; size: number; mtime: number }[]>;
  remove(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  watch?(dir: string, onChange: (paths: string[]) => void): () => void;
  persistence(): Promise<'persistent' | 'best-effort' | 'unknown'>;
}
```

| Adapter | Where | Notes |
|---|---|---|
| `opfs` | All browsers (default) | Origin private file system; writes in the storage worker via synchronous access handles; projects under `/projects/<projectId>/` in the vault layout (mirror generated only on export) |
| `fsa` | Chromium-based browsers with the File System Access API (Chrome, Edge, Opera, Samsung Internet; Chrome on Android) | User picks a folder; handle persisted in IndexedDB; permission re-requested on a user gesture; not in Firefox and Safari; Brave disables the API by default |
| `tauri` | Desktop and mobile apps | Native file system limited to the folders the user chose; default `~/Documents/Scholion/`; native file watching |
| `memory` | Tests | Deterministic, with fault injection (failed writes, partial writes, slow I/O) |

## Persistence and browser realities

- After the first meaningful content, call `navigator.storage.persist()` and show the result in the data-safety indicator; show `navigator.storage.estimate()` usage.
- **Safari (iOS, iPadOS, macOS tabs):** WebKit deletes all script-writable storage of a site — including OPFS — after seven days of Safari use without interaction with that site. Web apps added to the Home Screen are exempt and have their own counter; `persist()` does not exempt a Safari tab. Home Screen apps also have *separate* storage from Safari tabs. Therefore the onboarding notice ([../ux/onboarding-and-help.md](../ux/onboarding-and-help.md#first-run)) recommends installing early and offers "Move my project" (archive export in Safari → import in the installed app).
- Private/incognito windows: show a clear notice that data disappears when the window closes; offer archive export.

## Canonical data files

Inside a project, `.scholion/` holds the Loro data:

```
.scholion/
├── sync/<deviceId>/<peerId>-<counter>.loro    one file per persisted batch (append-only, never modified)
└── snapshots/<deviceId>-<timestamp>.loro       full document state with history
```

The timestamp is UTC in the basic format of ISO 8601, `20261223T080000.000Z`: Windows allows no colon in a file name.

File format: six bytes (magic `SCHL`, format version, encryption suite), then the content: a metadata record (kind `update|snapshot`, peer ID, counter, version vector, SHA-256 of payload) followed by the Loro payload (`doc.export({ mode: 'update', from })` or `{ mode: 'snapshot' }`). Suite 0 is plain; in encrypted projects (suite 1) the header goes on and the content — metadata record included — is inside the ciphertext ([encryption.md](encryption.md#file-format-suite-1), which specifies both headers byte by byte; `packages/crypto` reads and writes them). The byte layout of the metadata record is specified here with M00-09. Each kind of file has a size limit, checked before the file is read, so that a planted file cannot fill the memory.

- **Persist**: the main thread exports the delta since the last persisted version vector (debounced 300 ms, max 1 s) and sends it to the storage worker, which writes the next counter file atomically.
- **Load**: read the metadata record of every snapshot (in an encrypted project that means decrypting the whole file, since nothing of it counts before its last segment has passed: about 10 ms for the 7 MB of a 300-page project, measured in Node on the cloud machine) → import the snapshot covering the most operations → import all update files whose operations are not covered (import is idempotent, the check only saves time) → verify checksums; corrupted files are skipped and reported, never deleted → move sections out of withdrawn ones, as after every import ([data-model.md](data-model.md#invariants-tested-with-property-tests), invariant 6).
- **Snapshot**: each device writes a new snapshot when its own update files since the last snapshot exceed 200 files or 10 MB, and when the app goes idle or closes.
- **Compaction**: a device deletes only its *own* update files, only when one of its own snapshots covers them, and only after a grace period of 7 days (so that sync tools have propagated the snapshot). Other devices' files are never deleted.
- **Single writer per device**: the Web Locks API ensures one tab writes a project; other tabs follow via BroadcastChannel.

## Backups

- Automatic rotating backups of every project as archives: 7 daily and 4 weekly. Browser: in OPFS (`/backups/<projectId>/`); desktop: `~/Documents/Scholion/Backups/` (configurable).
- Because browser-internal backups die with the browser profile, the data-safety indicator reminds calmly when no copy exists outside the device ("Export an archive or connect a folder").
- Restore: History → Backups → preview → restore as new project or replace (with snapshot).

## Archive format (`.scholion`)

ZIP with `mimetype` stored first and uncompressed (`application/vnd.scholion+zip`), `scholion.json`, the mirror files, `.scholion/snapshots/` (one compacted snapshot) and attachments. Archives of encrypted projects contain the key file and encrypted files only, no mirror. Import protections: maximum entry count and total uncompressed size, rejected absolute paths and `..` segments (zip slip), checksum verification.

## Sync

The CRDT makes every sync medium safe: devices exchange operation files, and merging is automatic and order-independent.

### Folder sync (SYN-01, P1)

- Projects live in a folder synced by any tool: Syncthing, Nextcloud, Proton Drive, Dropbox, iCloud Drive, Google Drive for desktop, a USB stick.
- Each device writes only its own files (`sync/<deviceId>/`, its snapshots, its mirror map), so sync tools never see conflicting writes to the canonical data.
- Mirror files are generated deterministically; if two devices generate them concurrently, sync tools may produce conflict copies. Scholion ignores and lists files matching conflict patterns (`(conflicted copy`, `.sync-conflict-`, `(Konflikt`, `- Copy (`) and regenerates the mirror. A setting "Write the readable files only on this device" avoids churn.
- Cloud placeholder files (iCloud, OneDrive-style "files on demand") are detected; the app asks to keep the folder downloaded.

### Direct cloud sync from the browser (SYN-02, P2)

- WebDAV first (Nextcloud and others; the server must allow CORS — documented for admins), then Dropbox and Google Drive with OAuth 2.0 PKCE from the browser using public client IDs registered by the project (no secrets, no server).
- Same per-device file layout in an app folder.

### Device pairing (SYN-03, P2)

WebRTC data channel between two devices on the same network; signaling by scanning QR codes (offer and answer); no third-party servers unless the user enables a public STUN server.

### Real-time collaboration (SYN-05, P2)

Prepared by the CRDT (presence via Loro's ephemeral store) but not built for 1.0.

## Encryption (ENC, SYN-04)

Encrypted projects are specified in [encryption.md](encryption.md). For storage and sync this means:

- Every file an encrypted project writes — updates, snapshots, attachments, change sets, caches, backups, archives — is encrypted in the storage worker before it reaches any adapter; adapters and sync tools only ever see ciphertext.
- Synced folders contain the encrypted files and, in `.scholion/keys/`, a key file with the wrapped project key. A device replaces a key file only by one for the same key ([why](encryption.md#key-files)); **no plain-text mirror** is written into them.
- Devices refuse unauthenticated changes of the project key in a synced folder ([encryption.md](encryption.md#keys)).

## Git (VER-11, P2)

The desktop app can put the mirror under git: `git init` in the project folder, `.gitignore` for `.scholion/cache/`, one commit per snapshot with the snapshot name as message. Canonical data stays in `.scholion/`.

## Network activity log (APP-11)

Every outbound request from the app (lookups, sync providers, optional AI providers, app updates) is recorded locally with time, host, purpose and size, viewable in Settings → Privacy. The log never contains request bodies.

## Tests

- Multi-device simulator in `packages/sync/src/testing/` (`@scholion/sync/testing`; it needs `core`, `vault` and `sync`, which `test-utils` may not import, [architecture.md](architecture.md#workspace-conventions)): N simulated devices with their own peers edit offline and exchange files through a simulated folder with random delays, reordering, duplication and conflict copies; property: all devices converge to identical state, no operation lost, invariants of [data-model.md](data-model.md#invariants-tested-with-property-tests) hold.
- Crash simulation: kill during write (partial temp files), corrupted payloads, missing files — load must succeed with a report.
- Encryption: see [encryption.md](encryption.md#tests); a failed authentication tag is reported, never ignored.
- Safari storage behaviour is tested manually on real devices each milestone (installed vs. tab).

## References (verified 2026-11-25)

- WebKit storage policy and the Home Screen exemption: https://progressivewebapps.com/caching/storage-quotas/
- `showDirectoryPicker` support (Chromium yes, Firefox and Safari no): https://caniuse.com/mdn-api_window_showdirectorypicker
