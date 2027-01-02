# Storage, sync and backup

## Storage adapters

All persistence goes through one interface in `packages/vault` (`src/storage.ts`):

```ts
interface VaultFS {
  readonly kind: 'opfs' | 'fsa' | 'tauri' | 'memory';
  read(path: string, maxBytes: number): Promise<Result<Bytes, StorageError>>;
  write(path: string, data: Uint8Array, mode: 'create' | 'replace'): Promise<Result<undefined, StorageError>>;
  list(folder: string): Promise<Result<readonly StorageEntry[], StorageError>>;
  remove(path: string): Promise<Result<undefined, StorageError>>;
  rename(from: string, to: string): Promise<Result<undefined, StorageError>>;
  tidy(folder: string, time: number): Promise<Result<undefined, StorageError>>;
  watch?(folder: string, onChange: (paths: readonly string[]) => void): () => void;
  persistence(): Promise<'persistent' | 'best-effort' | 'unknown'>;
}

type StorageEntry =
  | { kind: 'file'; name: string; bytes: number; modified: number }
  | { kind: 'folder'; name: string };
```

| Adapter | Where | Notes |
|---|---|---|
| `opfs` | All browsers (default) | Origin private file system; runs in the storage worker, because only a worker may write with synchronous access handles; [what the browsers do differently](#the-browsers-private-file-system); projects under `/projects/<projectId>/` in the vault layout (mirror generated only on export) |
| `fsa` | Chromium-based browsers with the File System Access API (Chrome, Edge, Opera, Samsung Internet; Chrome on Android) | User picks a folder; handle persisted in IndexedDB; permission re-requested on a user gesture; not in Firefox and Safari; Brave disables the API by default |
| `tauri` | Desktop and mobile apps | Native file system limited to the folders the user chose; default `~/Documents/Scholion/`; native file watching |
| `memory` | Tests; the app where a browser offers no storage | Ends with the page. Takes a clock and a hook in front of every step of the device, through which tests inject faults without timers or chance: failed, partial and slow writes, and an app that ends in the middle (`createFaults` in `@scholion/vault/testing`) |

### What every adapter promises

One series of checks (`packages/vault/src/testing/contract.ts`) holds every adapter to this. `describeStorage` in `@scholion/vault/testing` makes tests of them; they need no test runner, so that the page `/dev/storage` can run them on a phone or a tablet (`@scholion/vault/device-check`), together with what only the browser's private file system can get wrong:

- **Failures are results**, never exceptions, so that they also survive the way from the storage worker to the page: `invalid-path`, `not-found`, `wrong-kind` (a folder where a file is expected, or the reverse), `exists`, `too-large`, `full`, `denied`, `failed`.
- **A write is all or nothing.** The bytes go into a temporary file in the same folder, are flushed, and the file is renamed, or the system's own equivalent is used. Whoever reads the path sees what was there before or all of the new content, also if the app or the browser ends at any moment. After a power cut it is up to the device; [in Chromium](#the-browsers-private-file-system) a file replaced in the last seconds can be gone. Of two simultaneous writes one wins whole.
- **Nothing is replaced by accident.** Every write says whether it may replace a file (`replace`) or not (`create`; of two at the same time one gets `exists`). `rename` never replaces. Where other programs write into the same folder, a system may not be able to check and rename in one step; that moment remains.
- **Temporary files** are called `.scholion-<id>.tmp`. Adapters do not list them, and no path may name one. What an interrupted write left behind goes only with `tidy`, for a folder and everything below it: the app calls it for what is older than a day when it opens a project for writing (until then another device or window may still be writing the file), and for all of it when encryption is turned on and before a project is deleted, because nothing else would find the plain text in it. One that cannot be removed, as while it is being written, does not hold up the others, but `tidy` then fails. A write that has only just begun may escape it, so whoever wants all of it gone is the [single writer](#reading-and-writing-them) and has no write running.
- **Reading has a limit**, given with every call and compared with the size of the file before any of it is read. If the file grows in between, no more than the limit is read.
- `write` and `rename` make the folders they need. An empty folder may remain and means nothing. `list` gives what is directly in a folder, in the order of the names, and nothing for a folder that is not there; a root that cannot be reached — a disk removed, a permission withdrawn — is an error, so that it never looks like an empty project.
- `remove` and `rename` work on single files, never on folders.
- **Symbolic links** that lead out of the root are not followed: a path through one is `denied`, and `list` leaves them out. Only the adapters for real folders meet any (M08), so their own tests cover this, as well as a root that has gone.

### The browser's private file system

Measured in the engines of Playwright 1.66 for M00-09e (Chromium 161, Firefox 162, WebKit 27.2); the browser tests of the adapter hold it to the consequences.

- **`move(folder, name)` replaces a file in one step** in all three. With the name alone, WebKit refuses.
- **Nothing moves a file only if the name is free**, and moving onto a folder ends badly: Firefox replaces the folder with everything in it, WebKit puts the file inside it. So the adapter looks first and then moves, both under one Web Lock, `scholion-files`, that every window of the app takes before it changes what has a name. The content is written before that, without the lock.
- **A file that is replaced while it is read** breaks the reading off in Chromium and Firefox; WebKit gives a mixture, as many bytes as the old file had with the content of the new one. So reading takes the same lock, shared.
- **A window that hangs** while it holds the lock would hold up all others. A call that has waited for its turn for 30 seconds fails.
- **A power cut in Chromium:** it notes the new place of a replaced file without waiting for the disk, and deletes the old content at once (read in its source on 2026-12-30: `OverwritingMoveFile` and its caller). If the power fails in the seconds after, both can be gone. Data files are never replaced, so at most the last seconds of work are lost. For what is replaced and cannot be made again, `scholion.json` and the key files, the version before stays under another name until a later start (M01-03b, M01-22b).
- **Firefox lists a folder in portions** and passes over names if others go meanwhile, so `tidy` reads all names of a folder before it removes the first.
- **When a worker ends in the middle**, the lock is free at once and its open file a few milliseconds later. What it left is removed by `tidy`, as above.
- **WebKit opens no private file system in a private window**, as Safari does not; `getDirectory()` fails there with an unspecific error. Chromium and Firefox give a private window one that goes with it.
- An open file cannot be moved or removed (WebKit replaces one all the same). `persist()` exists only on the page, not in a worker.
- Upper and lower case and the Unicode normalization forms are different names in all three on Linux, and in Brave on Android (Galaxy S21 FE, 2027-01-01). In Safari on the iPad (27.2, 2027-01-01) upper and lower case are different names, but a letter with an accent in one piece and in two is the same name; [the rules for paths](#paths) already ask the app never to rely on it.

The page reaches the adapter with `connectStorage`, which has the same interface. If the worker does not start or fails with an error, it is ended, and every call that waits and every later one gets `failed`; whether those that waited were carried out, only the storage can tell. A worker that no longer answers is ended with `close` before another one starts, so that no write of the old one can come after those of the new one.

### Where the browser offers no storage

`openStorage` in `apps/web/src/storage.ts` opens the storage of the app. It takes the `memory` adapter where the page did not come over HTTPS or where the browser opens no private file system, and says which of the two it was, because the way out differs: the address with `https://`, or a normal window. The app has to tell the user in both cases that everything ends with the page (M01-16a).

WebKit's error in a private window does not differ from one that passes. As soon as projects are stored, the app must not open empty after such a failure: it tries again, and where it has stored something in this browser before it says that the storage cannot be reached instead of taking the memory (M01-03a).

### Checking a device

The page `/dev/storage` ([test aid](platforms-release.md#test-aids), in English) shows for the device it is opened on:

- where the storage is, whether the browser has promised to keep it, with a button that asks for it, and how much space there is;
- whether it keeps every promise above: the checks of the adapters, one window at a time, on storage folders and with a lock of their own, so that a window with a project never waits for them, and whether upper and lower case and the normalization forms make different names. The folders are removed afterwards, or before the next check if the page was closed in the middle. The checks need `createWritable`, which the app does not; where it is missing, the page says so;
- how two windows share a test project: which of them writes, how a take-over goes, and for how long the timers of a window in the background stood still.

The results can be copied as text. The page sends nothing.

### Paths

Relative to the root of the adapter, with `/` between the parts. Every adapter checks every path itself, because it is the last place before the file system and paths also come from archives, synced folders and AI answers. A path is refused if one of its parts

- is empty, `.` or `..`, so also if the path starts or ends with `/`;
- ends with a dot or a space: Windows drops these, and `.. ` would become `..`;
- has a control character, half of a surrogate pair, or one of `\ : * ? " < > |`: on Windows these are syntax or forbidden (`C:`, `file:stream`);
- is a device on Windows, with or without an ending: `CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, `COM0`–`COM9`, `LPT0`–`LPT9` (also with `¹`, `²`, `³`);
- is another way into a file: a short name as Windows gives it (`SCHOLI~1`: up to six characters, `~`, digits, and an ending of at most three characters), or `..namedfork` (macOS);
- is `.scholion` or `scholion.json` in any other spelling, compared after Unicode normalization form NFKC, without characters that show nothing (`Default_Ignorable_Code_Point`) and in lower case, because some systems open the real one under it;
- has more than 255 bytes in UTF-8;
- is the name of a temporary file;

or if the whole path has more than 1,024 bytes (the limit of macOS) or more than 32 parts.

The same rules hold on every system, so that a project written on one opens on every other. A file that another program has put into the folder under such a name is listed but cannot be opened; the app reports it. Two paths that differ only in upper and lower case, or only in their Unicode normalization form, are the same file on some systems: the app never gives out two such names, and whoever takes over names from outside, an archive or a change set, refuses two of them.

## Persistence and browser realities

- After the first meaningful content, call `navigator.storage.persist()` and show the result in the data-safety indicator. The space used is the sum of the sizes of the files the app keeps, never the `usage` of `navigator.storage.estimate()`; its `quota` is only the upper limit. Brave 159 on the Galaxy S21 FE gave 2,147.5 MB (2 GiB), and the browser's tab kept its storage as best effort only (2027-01-01).
- **WebKit's `usage` is too high.** It adds at least 1 MB for every new file opened for writing and takes nothing off when the file is replaced or removed, until it counts anew: when the total reaches the quota, and after the browser has started again. Measured on 2027-01-01 in Playwright's WebKit: one run of the check at `/dev/storage` adds 106 MB and leaves no file behind, two runs gave 213.9 MB (the iPad had shown 214.8 MB); 2,500 new small files of 1 MB each by that count, far past the quota of 1,049 MB, were all written. So nothing is refused because of it, but an app that saves a new file each time would seem to fill the device. The notice "storage almost full" therefore goes by the app's own sum against the quota, and by a write that failed for lack of space.
- **Safari (iOS, iPadOS, macOS tabs):** WebKit deletes all script-writable storage of a site — including OPFS — after seven days of Safari use without interaction with that site. Web apps added to the Home Screen are exempt and have their own counter; `persist()` does not exempt a Safari tab. Home Screen apps also have *separate* storage from Safari tabs. Therefore the onboarding notice ([../ux/onboarding-and-help.md](../ux/onboarding-and-help.md#first-run)) recommends installing early and offers "Move my project" (archive export in Safari → import in the installed app). Nobody has tried this on a device yet (M01-16a).
- Private/incognito windows: show a clear notice that data disappears when the window closes; offer archive export.

## Canonical data files

Inside a project, `.scholion/` holds the Loro data:

```
.scholion/
├── sync/<deviceId>/<peerId>-<counter>.loro    one file per persisted batch (append-only, never modified)
└── snapshots/<deviceId>-<timestamp>.loro       full document state with history
```

The timestamp is UTC in the basic format of ISO 8601, `20261223T080000.000Z`: Windows allows no colon in a file name.

File format: six bytes (magic `SCHL`, format version, encryption suite), then the content: a [metadata record](#metadata-record) followed by the Loro payload (`doc.export`: for an update file `{ mode: 'updates-in-range', spans }` with the operations of its session alone, for a snapshot `{ mode: 'snapshot' }`). Suite 0 is plain; in encrypted projects (suite 1) the header goes on and the content — metadata record included — is inside the ciphertext ([encryption.md](encryption.md#file-format-suite-1), which specifies both headers byte by byte; `packages/crypto` reads and writes them). `packages/vault` reads and writes the whole file (`readDataFile`, `writeDataFile`).

A plain file in an encrypted project is refused (`not-encrypted`), and so is an encrypted one in a project that is taken for a plain one (`encrypted`): then the project has to be asked [whether it is encrypted](encryption.md#encrypted-project-folder). Whoever writes always says which of the two the project is; nothing assumes a plain one.

Checksum and encryption need Web Crypto, which browsers offer only in a secure context. In an insecure one the app writes no data file at all: the document lives in the page, and the app says so ([quality.md](quality.md#devices)).

### Metadata record

The content is the same in both suites. Numbers are unsigned and big-endian; offsets count from the start of the content.

| Offset | Bytes | Field |
|---|---|---|
| 0 | 32 | checksum: SHA-256 of everything behind it, the record included |
| 32 | 1 | kind: 1 update, 2 snapshot |
| 33 | 8 | peer: Loro's ID of the session that wrote the file |
| 41 | 4 | counter: the number of this peer's last update file whose operations are in here, counted from 1; for an update file its own, for a snapshot 0 if the session has not written any |
| 45 | 4 | *n*, the number of entries in the version vector, at most 262,144 (ten sessions a day for seventy years) |
| 49 | 12 × *n* | version vector: a peer ID (8 bytes) and the number of its operations up to the end of this file (4 bytes, from 1 to 2³¹ − 1), in ascending order of the peers, none twice |
| 49 + 12 × *n* | rest | payload |

The version vector of a snapshot names every peer; that of an update file only those that have operations in the payload, because a year of sessions would otherwise add some 15 KB to every update file of a few hundred bytes. A snapshot covers an update file if it names each of these peers with at least the same number.

The checksum covers the record as well: with a changed version vector a snapshot would seem to cover update files that it does not have, and they would be passed over in silence. It finds damage, not forgery: anyone who can write into the folder of a plain project can also compute it. So nothing is decided by the version vector of a record; what a document really has, Loro says after the import, by what the bytes claim. In a plain project nobody can tell in general that a file was forged: whoever can write into its folder can change the project, as its author can.

A reader checks in this order and stops at the first failure. Whatever is wrong, the file stays as it is.

1. the size (`too-large`);
2. the header (`malformed`: not a data file, or cut off inside its header; `unsupported-version`, `unsupported-suite`; and, by the kind of project, `encrypted` or the errors of [suite 1](encryption.md#file-format-suite-1));
3. the checksum (`damaged`: changed or cut off);
4. the record (`invalid-record`: another kind than the folder says, a counter of 0 in an update file, more entries than allowed or than there are bytes, entries out of order or outside their range).

A change to this layout is a new format version.

### Size limits

A file above the limit of its kind is not read (`too-large`), so that one planted in a synced folder cannot fill the memory, and it is not written either, so that the app never stores what it could not open again. They count the file as it is stored.

| Kind | Limit |
|---|---|
| Snapshot | 256 MiB (that of a 300-page project has 7 MB) |
| Update file | 64 MiB |
| Attachment | 512 MiB |
| Change set, mirror map | 16 MiB each |
| Search index | 64 MiB |
| [Key file](encryption.md#key-files) | 65,536 bytes |

`scholion.json` and the files of the mirror get theirs with the tasks that read them; `read` demands one in any case.

### Reading and writing them

`@scholion/vault/project` does both: `ProjectWriter` and `loadProject`. It is an entry of its own, because it brings Loro along, which the first screen does not wait for ([architecture.md](architecture.md#instant-start)).

- **Persist**: 300 ms after the last change, and at the latest a second after the first one that is not stored, the main thread exports what the session has written since the last file (a session is one opening of the project, with a peer ID of its own) and hands it to the storage worker, which writes it as the next file of this session, atomically.
  - A file holds nothing that others wrote: theirs is in files of their own. So an update file can build on changes in other files, and then it waits until those are there as well.
  - The app can ask for everything to be stored at once (`store`), as before it goes into the background or hands over to another window. The answer is yes only if nothing was left over, also of what was written in the meantime.
  - What could not be stored is tried again with the next change, and every 5 seconds without one. Nothing is stored before something older that failed. If more has come together by then than one file may hold, it is stored commit by commit. If a file with the next number is already there, an earlier try did arrive, and the next number is taken; changes that are then in two files do no harm. (A file that somebody else has put there is taken for such a try; M01-03e tells them apart.)
  - The writer keeps the bytes Loro hands out with every commit until they are stored. If Loro fails ([data-model.md](data-model.md#commands)), they are stored commit by commit, and nothing is asked of the broken document any more.
  - Once it is freed, the writer begins no other file and never answers again that everything is stored; `free` comes to its end when the file that was just being written is there or has failed, so that whoever takes over or encrypts the project finds no late one.
- **Load**: read the metadata record of every snapshot (that means the whole file, since nothing of it counts before its checksum has passed: about 8 ms for the 7 MB of a 300-page project; in an encrypted project it is decrypted first, about 10 ms more; both measured in Node on the cloud machine) → import the snapshot that has the most operations in it, and then every other one that has some that are missing → import all update files whose operations the document does not have yet → move sections out of withdrawn ones, as after every import ([data-model.md](data-model.md#invariants-tested-with-property-tests), invariant 6).
  - **What a file has in it** says the beginning of Loro's own bytes, and what the document has, Loro after the import. The record of a file decides neither. Import is idempotent; comparing only saves time.
  - **Of each session** the files are read from the last one back to the first that the document has already, because each goes on where the one before it ended. So thousands of files that a snapshot covers cost nothing. A file ends this search only if its name, its record and Loro's bytes name the same session, that one alone, and the same number of operations.
  - **One by one** with `import`, giving way to the browser after 6 ms, because Loro's `importBatch` blocks the main thread for about a quarter of a second even for two files and does not say which one it cannot read ([ADR-0003](../decisions/0003-crdt-loro.md#importing-updates-m00-11n-one-by-one-not-in-one-batch), M00-11n).
  - **Nothing is changed or deleted** here, whatever is wrong with a file. What ends with `.loro` is read under any name, in `snapshots/`, in `sync/` and in the folder of a device; everything else there belongs to somebody else, the folders inside a device's folder and in `snapshots/` included.
  - **A file that has gone** since the folder was listed may have got another name: then everything is listed and loaded once more, and reported if it is still missing.

What is wrong with a file or a folder is reported with its name, and whether the document has its content all the same:

| Report | Meaning | In the document |
|---|---|---|
| an error of [reading a file](#metadata-record) or of the storage | too large, damaged, plain in an encrypted project, not readable just now; or the folder of a device that cannot be listed, as under [a name that is not allowed](#paths); or a file in the place of `sync/` or `snapshots/` | no |
| `unreadable` | what is behind the record is not of Loro, or cut off | no |
| `incomplete` | a snapshot without the history before it, which this app never writes | no |
| `broken` | Loro failed over it ([data-model.md](data-model.md#commands)) | no |
| `waits` | it builds on changes that are in none of the files, or only in one that was left out | not yet |
| `other-state` | the state in a snapshot cannot be read, or is no project; its history was taken instead | yes |
| `left-out` | the page has ended over it three times | no |
| `renamed` | the name of an update file is not that of its record, as in the copies some sync tools make | yes |
| `other-record` | its record names other versions than Loro's bytes, or an update file has operations of another session or none at all | yes |

- **An encrypted file in a project that is taken for a plain one** ends the loading (`encrypted`), whatever else is there: otherwise a plain file that somebody puts into the folder would open, and what the author writes next would be stored unencrypted. Not every file is read, so this is the last barrier and not the answer to [whether a project is encrypted](encryption.md#encrypted-project-folder).
- **A file that Loro fails over** is left out, and loading starts again with a new document ([below](#files-over-which-loro-fails)).
- **No project** is there only where there is no data file at all (`nothing-stored`). Where there are some and none can be read (`nothing-readable`), or `sync/` or `snapshots/` cannot be listed, the app says so and never shows an empty project. Without the very first update file, and without a snapshot that has it, a project does not say its format and does not open (`unknown-format`).
- **Snapshot**: each device writes a new snapshot when its own update files since the last snapshot exceed 200 files or 10 MB, and when the app goes idle in front. Not when it goes into the background or closes: there is time for an update file, not for the whole project, and it would come with every change of tab.
- **Compaction**: a device deletes only its *own* update files, only when one of its own snapshots, read back and opened by Loro, covers them, and only after a grace period of 7 days (so that sync tools have propagated the snapshot). Other devices' files are never deleted.
- **Single writer per device**: only one window writes a project ([One window writes](#one-window-writes)).

### Files over which Loro fails

The checksum finds damage by chance, so on a device where only the app writes, Loro fails over a file only through a fault of its own or for lack of memory. Where others can write, as in a synced folder, somebody can also make a file for the purpose.

- **A panic** costs the document, not the page: the file is left out and everything else is loaded into a new document. After twenty such files it is rather Loro that fails than the files, and the project does not open (`broken`).
- **The end of the page**: Loro can break as a whole, so that the page has to load anew, take minutes, or need more memory than there is. Nobody can say afterwards which file it was, so its name is noted before it is read and before Loro gets it (`Precaution`, an entry of `localStorage` for each project, because that is written without waiting). If the page ends over the same file three times before the project has opened once, the file is left out from then on and reported (`left-out`), until the author has it tried again (`forget`). A project that does not open for another reason ends no count. Once or twice can be chance: somebody closed the app just then. While loading gives way to the browser, no file is noted. Where the browser refuses `localStorage`, this precaution is missing. Windows take turns at loading the same project, with a Web Lock (M01-04), because the note of one that still loads would look to the others like an end.
- **The state of a snapshot** is there twice: in its history, and as it was at the end, which Loro takes as it stands and never compares with the history. So loading reads the whole state once (about 10 ms for 300 pages), because read part by part a forged one makes Loro panic and read as a whole it does not ([ADR-0003](../decisions/0003-crdt-loro.md#loro-1214-the-version-the-app-starts-with-m01-01)). If it cannot be read, or no project comes out that this version can open, everything is loaded once more, and the state follows from the history (`other-state`).
- **Changes that Loro takes in and cannot carry out** show when they are taken in, not when the project is read, so that the right file is left out: also where the state follows from the history, which begins with the first file (`take`).
- **From the history from the start** (`isFromHistory`) the app loads where others can write into the folder, because there a state can be readable and still not be what the history says: the project would show something else here than on the other devices, and no version would say who wrote it. And it does so when it opens a project again over which Loro has failed while it was open. That takes far longer (600 texts of 1,000 letters, typed one by one: 340 to 500 ms instead of 10 to 35, in Node on the cloud machine, 2027-01-02).

### One window writes

Several windows (tabs, or the installed app and a tab) can have the same project open. `joinProject` in `@scholion/vault` gives each of them a seat, and at most one of them may write, whatever they do; tests in the three engines and with random sequences of steps hold it to that.

- **The lock** is a Web Lock per project, `scholion-project-<projectId>`. The first window in front gets it, the others queue. When the writer leaves, crashes or goes into the background, the one that has waited longest writes from then on. A window that is only reading loads what the writer announces. One that becomes the writer first loads what is stored, because a writer that has crashed announced nothing. Where the browser gives no locks, as where it blocks all storage, nobody may write.
- **In the background** a window neither writes nor queues: as soon as it is hidden, the writer stores everything and lets go, and it queues again when it is visible. So among the visible windows one always writes, and the one the user goes back to writes at once where no other is visible. The reason is that a browser may freeze a window in the background, and a frozen one keeps its lock and answers nobody: on the Galaxy S21 FE (Brave 159) the writer no longer answered two minutes after the user had gone to another tab (M00-09m, 2027-01-01). In Safari on the iPad it still answered after a minute and a half; longer was not tried. Chromium on Android [freezes after one minute](https://groups.google.com/a/chromium.org/g/blink-dev/c/NXZ_aTNzR2w) where its rollout of 2025 has arrived, after five otherwise. Only Chromium announces it (`freeze`), so the change of visibility has to do. Checked on the same phone afterwards (2027-01-01): the writer stored and let go within 47 ms of going into the background, Brave froze it exactly one minute later, and when the user came back after more than four minutes it wrote again in the same second. In Safari on the iPad the first tab let go within 21 ms and wrote again within a second of coming back; with both windows side by side, "Write in this window" moved the seat at once. There the tab was away for twelve seconds only, which is enough, because it holds nothing while it is away. A writer that cannot store stays the writer in the background, because letting go would lose its work; it tries again and hands over as soon as it has stored.
- **Taking over**, for two windows side by side: a window asks with `takeOver`, over a BroadcastChannel of the same name. The writer stores everything first and then lets go; if it cannot store, it stays the writer and the window that asked is told so, because closing the writer would then lose work: the way out is to export or make room there. A window further up in the queue passes the lock on once to the one that asked last; if that one has gone meanwhile, somebody else writes.
- **For the app (M01):** in a browser, a window changes between writing and reading whenever the user changes tabs. It shows nothing of that while it is short, and keeps the caret and the scroll position.
  - `handOver` stores the last update file, and answers that it worked only when nothing is unsaved at that moment. It always answers: if the storage worker is silent, the app ends it, starts another one and stores again, or answers that it did not work. The seat has no time limit of its own, because a late write of the old worker next to the new writer's would be the one way to two writers.
  - What the user types while the window does not write, as in the moment after coming back, stays in the document and is the first thing stored when it writes again. It counts as unsaved until then, also for the warning before the window is closed. If another window has the lock for longer, the app says so before it takes more text.
  - Once it writes again, it looks for files that it does not have yet and imports only those. That nobody has announced anything proves nothing. If it has to hand over before that is done, the next time starts anew.
  - Long work (an import, a backup, turning encryption on or off, a re-keying) stops at its next safe step, hands over, and goes on when the window writes again. Otherwise the browser could freeze it with the lock, and another window would ask the user to close it.
- **Never by force**: the lock is not stolen from a window that no longer answers, because what it has not stored yet would be lost, and it could go on writing. This can now happen only if the browser froze a window before it had stored, if its storage hangs, or if it runs an older version of the app. So the app asks the user to go to that window, which thaws it, and it stores and hands over by itself. Closing it is the last resort, with the warning that what it has not stored is lost. Should another version ever steal the lock, the window that lost it stops writing at once.
- **Messages** are checked with zod, since two windows can run different versions of the app after an update. What a version does not know, it ignores.
- After `onWriter(false)` a window writes nothing more. `leave` comes only after the last write has been answered; a window that leaves while it hands over keeps the lock until its work is stored.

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
