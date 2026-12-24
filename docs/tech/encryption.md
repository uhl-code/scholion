# Encryption

Users can protect a project with strong encryption so that nobody can read it without their passphrase — not someone who takes the laptop, not the cloud that syncs the folder, not anyone listening on the network, and not someone who records data today to break it with future computers. Decision: [ADR-0012](../decisions/0012-encryption.md). Features: ENC-01…ENC-10 in the [feature catalog](../product/feature-catalog.md#enc--encryption).

## What it protects against

| Attacker or event | Protected | How |
|---|---|---|
| Someone gets the device, the disk or a forensic copy while the project is locked (theft, repair shop, seizure) | Yes | All project data on disk is encrypted; keys exist only in memory while unlocked |
| Sync or cloud provider, anyone with access to the synced folder, a leaked backup or archive | Yes | Synced files, backups and archives contain only ciphertext and wrapped keys |
| Eavesdropper on Wi-Fi or at the internet provider | Yes | HTTPS only; project content is additionally encrypted before it leaves the device |
| Recording data now to decrypt it later with a quantum computer | Yes at rest; in transit where the browser negotiates post-quantum TLS | At rest only 256-bit symmetric cryptography; hybrid post-quantum key exchange in transit (see below) |
| Tampering with files in a synced folder (changing, swapping, truncating, replaying) | Detected, except that a file was removed or an older version of a rewritten file came back ([why](#file-format-suite-1)), and that a device which has never opened the project cannot tell that its encryption was switched off ([why](#encrypted-project-folder)) | Authenticated encryption bound to project, file kind and name; key-change detection |
| Malware, a keylogger or a malicious browser extension on an unlocked device | **No** | Nothing in an app can defend against a compromised device; the help article says so |
| Someone using the device while the project is unlocked | Partly | Auto-lock after inactivity and "Lock now" |
| Forgotten passphrase and lost recovery key | **No recovery** | By design there is no backdoor; the setup flow makes this unmissable |

Metadata stays visible to whoever holds the files: that a project exists and its random ID; the number of files, their kind (from the folder they are in), approximate sizes (padded) and modification times, and from these when and how much someone worked; random device and peer IDs and the times of snapshots in file names; how often the project was re-keyed. Titles, text, sources, notes and attachment names are never visible.

## Cryptography

Only standard primitives, only through the browser's Web Crypto API — plus one Argon2id implementation in WebAssembly, because Web Crypto has no memory-hard password function. Nothing is invented.

| Purpose | Primitive | Implementation |
|---|---|---|
| Content encryption | AES-256-GCM in the STREAM construction, 64 KiB segments | Web Crypto |
| Key derivation from keys | HKDF-SHA-256 | Web Crypto |
| Names, commitments, key-change records | HMAC-SHA-256 | Web Crypto |
| Passphrase to key | Argon2id (RFC 9106), m = 64 MiB, p = 1, t from 3 to 10 passes, calibrated to about one second on the device that sets the passphrase | hash-wasm (MIT, WebAssembly; chosen in M00-09f, ADR-0012), checked with vectors from OpenSSL, because it takes no associated data and so cannot compute the vector of RFC 9106; runs in a worker of its own that ends after each derivation, which frees its memory |
| Randomness | `crypto.getRandomValues` | Web Crypto |

**Argon2id in detail** (version 0x13, 32 bytes of output, no secret, no associated data):

- The salt is 16 random bytes, new whenever a passphrase is set or changed.
- **The worker** receives the passphrase as bytes (moved, not copied) and answers with the key as a non-extractable AES-256-GCM `CryptoKey`; the 32 bytes of output never leave it. The storage worker starts it, or whichever worker holds the keys, and ends it after that one answer, or after a minute without one. If Argon2id cannot run (no WebAssembly, no memory for it), the app says so and never calls it a wrong passphrase.
- **Calibration**, when a passphrase is set: a run with 3 passes in a fresh worker, and a second one unless the first already gives the most passes; the run that gives more counts, so that one slow start (the first load of the worker, a busy device) does not weaken the passphrase for good. Of a run, a third of its derivation counts as the time per pass, the rest as fixed; the number of passes is the largest whose unlock, from starting the worker to its answer, stays within 1.0 s, but at least 3 and at most 10; a clock too coarse to see the derivation counts as a fast device. Ten take about one second on the reference phone (extrapolated in ADR-0012, measured in M00-09d). The ceiling is there because a project is unlocked on all of its author's devices: one second on a fast tablet would be more than two on the phone.
- **Limits on unlock**, checked before the worker starts: m exactly 64 MiB, p exactly 1, t a whole number from 3 to 32 (about 3 s on the reference phone), salt exactly 16 bytes. Anything else is refused with an error of its own, not as a wrong passphrase.

There is no weaker fallback (no PBKDF2): where Argon2id cannot run, encryption cannot be enabled. The app needs WebAssembly anyway.

Keys are held as **non-extractable `CryptoKey` objects** wherever the API allows it: the project key is unwrapped directly into a non-extractable HKDF key, all subkeys are derived non-extractable. So no script can copy the project key out. A script that got hold of the key object could still derive the subkeys again in a readable form — Web Crypto offers no way to forbid that —, and with them read the existing files and forge new ones later, but not read files written afterwards. Therefore the key object exists only in the storage worker, and never reaches the page. Raw bytes that must exist briefly — the encoded passphrase, the Argon2id output, and the project key while it is wrapped for a new or changed unlock method — are overwritten immediately afterwards. What the Argon2id build itself leaves in its memory (the block the key follows from, part of a long passphrase) cannot be overwritten; it goes when its worker ends, right after the derivation. The passphrase as it was typed is a JavaScript string, which nothing can overwrite either; the app keeps no reference to it once the key is derived.

### From the typed passphrase to bytes

Keyboards and systems write the same text differently: `ü` as one character or as `u` with a combining mark, a space as a no-break space, one more space behind a suggested word, a heart with or without the sign that makes it red. So the typed text first gets one form, the same when a passphrase is set and when it is entered:

1. characters that show nothing themselves and that one keyboard, or a pasted text, has and another lacks are removed: U+00AD, U+061C, U+200B to U+200F (the joiners among them), U+202A to U+202E, U+2060, U+2066 to U+2069, U+FEFF, and the variation selectors U+180B to U+180D, U+180F, U+FE00 to U+FE0F and U+E0100 to U+E01EF;
2. every space character (Unicode general category `Zs`) becomes U+0020;
3. Unicode normalization form C (NFC);
4. every run of U+0020 becomes one, and those at the start and at the end are removed;
5. UTF-8.

Steps 2 and 3 are those of the OpaqueString profile for passwords (RFC 8265); steps 1 and 4 are additions. Nothing else changes: upper and lower case count, and so do typographic quotes and full-width letters. The strength estimate looks at the text after step 4.

A **new** passphrase is refused if nothing is left of it, or if it still has one of these:

- a character that is not text: control characters, line and paragraph separators, halves of surrogate pairs;
- another character that shows nothing (Unicode property `Default_Ignorable_Code_Point`), such as the Hangul filler U+3164;
- a code point that **Unicode 15.1** does not assign. For the characters of one version, Unicode promises the same normal form in every later one; a newer character can give other bytes in a browser whose system does not know it yet. A test compares the tables of every engine with those of Unicode 15.1. The version may be raised once every supported browser knows the newer one.

An **entered** passphrase is refused only if nothing is left of it. Anything else is tried, so that no version of the app ever refuses what another one has set.

## Keys

```
Project key (256-bit, random, one per project)
├── wrapped by: passphrase      Argon2id(passphrase, salt, params) → AES-256-GCM key
├── wrapped by: recovery key    256-bit random → HKDF → AES-256-GCM key
├── wrapped by: passkey         WebAuthn PRF output → HKDF → AES-256-GCM key      (optional, per authenticator)
└── wrapped by: OS keychain     key kept in the system keychain by the desktop app  (optional, per device)

Project key → HKDF subkeys: file encryption (per file, with a random 32-byte salt) · key commitment · key identifier · attachment names
```

Each subkey has an HKDF info string of its own: those of the files stand [below](#file-format-suite-1), those of the key identifier and the attachment names come with M00-09g.
- **Passphrase and recovery key are both required** when encryption is turned on. The recovery key is 256 random bits shown once as 52 characters of Crockford base32 in groups of four plus a checksum, offered for download, printing (with QR code) or copying. Setup continues only after the user types back its last group.
- **Passphrase quality**: estimated locally (zxcvbn-ts with the language packs of the UI languages); the minimum is an estimated 10¹⁰ guesses. A "Suggest a passphrase" button generates six random words from a word list in the UI language (English: EFF large word list; licences of other lists verified in M01).
- **Passkey unlock (ENC-07)** uses the WebAuthn PRF extension. Support in 2026 covers Chrome and Edge (with Google Password Manager, iCloud Keychain, Windows Hello since the February 2026 Windows 11 update, and security keys), Safari 18+ with iCloud Keychain, Firefox 139+ (macOS) and 148+ (Windows), and password managers such as 1Password and Proton Pass. Passkeys are bound to the website's domain, so this method is offered only once the final domain exists (D-04).
- **Wrapped keys** live in `.scholion/keys.json`, each with its method, parameters and a random nonce. The wrapping uses the project ID, the method and the parameters as associated data, so parameters cannot be weakened unnoticed; on unlock the app also enforces the minimum Argon2id parameters, and a maximum, because the associated data is checked only after the derivation, which a tampered file could otherwise make endless (the limits: [above](#cryptography)).
- **Changing the passphrase** asks for the current one (or the recovery key) and re-wraps the project key; no file changes. **Re-keying** (new project key, ENC-08) re-encrypts every file; old copies elsewhere (other devices' sync history, older backups) stay readable with the old key, and the dialog says so. A project is often re-keyed because someone else knows the old key, who can still write valid files with it. So a reader accepts only files of the project's current key epoch; files of an older epoch, from a device that had not heard of the new key yet, are read during the re-keying itself or after the author confirms them.
- **Key-change detection (ENC-08)**: every device remembers the identifier of the project key it unlocked, a value derived from the key that does not reveal it (trust on first use). A synced `keys.json` with a different project key is accepted only together with a key-change record authenticated with the previous key; otherwise the app refuses it and warns — this stops an attacker with folder access from slipping in a key they know. It does not stop someone who knows the previous key: towards a device that has not seen the genuine change yet, they can authenticate one of their own.

## File format (suite 1)

Every file an encrypted project writes — update files, snapshots, attachments, pending change sets, the mirror map, a persisted search index — uses one envelope: a header, then the content in encrypted segments. Backups and archives are ZIP files that hold these files as they are, next to `keys.json`, which has to stay readable. This section specifies the envelope completely: from it, the project key and its epoch (both from `keys.json`), and the project ID (`projectId` of `scholion.json`, prefix included), a program can read and write such files. Numbers are unsigned and big-endian; `‖` joins bytes.

**Header.** The first six bytes are the same in every suite:

| Offset | Bytes | Field |
|---|---|---|
| 0 | 4 | magic: ASCII `SCHL` (`53 43 48 4C`) |
| 4 | 1 | format version: 1 |
| 5 | 1 | suite: 0 or 1 |

In **suite 0** (not encrypted) the content follows directly. In **suite 1** the header goes on, 81 bytes in all:

| Offset | Bytes | Field |
|---|---|---|
| 6 | 4 | key epoch: 0 for the project's first key, one more after each re-keying (ENC-08) |
| 10 | 32 | file salt: random, new for every file written |
| 42 | 7 | nonce prefix: random, new for every file written |
| 49 | 32 | key commitment |

**Keys.** The project key is the input key of HKDF-SHA-256 (RFC 5869); both subkeys are 32 bytes:

| Subkey | HKDF salt | HKDF info (ASCII) |
|---|---|---|
| File key (AES-256-GCM), one per file | the file salt | `SCHL/1/file-key` |
| Commitment key (HMAC-SHA-256), one per project key | empty | `SCHL/1/key-commitment` |

The `1` in the info is the suite, so that another suite gets keys of its own from the same project key.

**Key commitment** = HMAC-SHA-256(commitment key, bytes 0 to 48 of the header), all 32 bytes. A reader checks it before it decrypts anything. AES-GCM alone would let someone who knows two keys make a file that opens under both, with different content; the commitment allows one key per file. It fails for another project key and for a changed header, and nothing can tell the two apart.

**Plaintext** = content length (8 bytes) ‖ content ‖ zero bytes up to the padded length. The content is what follows the six bytes in suite 0: for update files and snapshots the metadata record and the payload ([storage-sync.md](storage-sync.md#canonical-data-files), which specifies them), for every other kind the file itself. To the envelope it is bytes.

**Padding** (Padmé) hides the exact length and adds at most 12 %. For the length L = 8 + content length, with E = ⌊log₂ L⌋, S = ⌊log₂ E⌋ + 1 and z = E − S, the padded length is L rounded up to the next multiple of 2^z. A reader refuses a content length whose padded length is not the one it decrypted, and padding that is not zero.

**Segments** (the STREAM construction, as in Tink's AES-GCM-HKDF streaming AEAD and the payload of the age format). The plaintext is cut into segments of 65,536 bytes; the last one has 1 to 65,536 bytes and is never empty. Each is encrypted with AES-256-GCM under the file key and written as ciphertext ‖ 16-byte tag, one after the other behind the header:

- nonce (12 bytes) = nonce prefix ‖ segment number from 0 (4 bytes) ‖ 1 for the last segment, 0 for every other (1 byte);
- associated data, the same for every segment = header (all 81 bytes) ‖ project ID ‖ file kind ‖ logical name, each of these three as its length in bytes (2 bytes) ‖ its text.

So a segment that was changed, dropped, repeated, moved or taken from another file fails, and so does a whole file that was cut short or moved to another place.

The **logical name** is the file's path inside `.scholion/` with `/` between its parts, and its first folder gives the **file kind**:

| Kind | Logical name |
|---|---|
| `update` | `sync/<deviceId>/<peerId>-<counter>.loro` |
| `snapshot` | `snapshots/<deviceId>-<timestamp>.loro` |
| `attachment` | `blobs/<name-hmac>` |
| `change-set` | `changes/<chg-id>.json` |
| `mirror-map` | `mirror/<deviceId>.json` |
| `search-index` | in `cache/`, specified with the index |

A new kind of file gets a new kind here; that needs no new suite. Project ID and logical name consist of `A`–`Z`, `a`–`z`, `0`–`9`, `.`, `_`, `-` and `/`, 1 to 255 characters. Every file system and sync service stores these as they are; a renamed file would no longer open.

**Reading.** The header does not say how many segments there are; the size of the file does: ⌈(size − 81) / 65,552⌉, and the last of them must have more than the 16 bytes of its tag. A reader checks in this order and stops at the first failure:

1. six bytes that start with the magic, or it is not a data file;
2. the format version, then the suite: unknown ones are refused with a message that names them;
3. suite 0: refused, because the reader of an encrypted project never takes a plain file. Otherwise someone who can write to the folder could put one of their own in place of an encrypted one;
4. all 81 bytes of the header, then the key epoch, which must be that of the key at hand;
5. the key commitment;
6. every segment, then the content length and the padding.

Until step 5 has passed, the header is only what the file claims: whoever can write to the folder can make it name another version or epoch. The app therefore never asks for a passphrase because of it. No content is handed out before the last segment has passed.

- **A future suite** is added through a new ADR and a migration.
- **What the envelope cannot see:** that a whole file is missing, or that an older version of a file came back under the same name. Update files and snapshots are written once and never changed, so only their absence can go unnoticed, until a later update builds on the missing one. Of a file that is rewritten (change sets, mirror map, search index) an older version is accepted as genuine.

The fixed vectors in [`fixtures/crypto/`](../../fixtures/crypto/README.md) show every intermediate value; CI proves the format with a reference implementation in Python (see Tests).

## Encrypted project folder

Differences from [vault-format.md](vault-format.md):

```
Projekt/
├── scholion.json           format, version, projectId, "encryption": { "suite": 1 } — no title
├── README.md               generic: "This folder is an encrypted Scholion project" — no content
└── .scholion/
    ├── keys.json           wrapped project keys, parameters, key-change records
    ├── sync/…              encrypted update files
    ├── snapshots/…         encrypted snapshots
    ├── changes/…, mirror/…, cache/…    encrypted, where they exist
    └── blobs/<name-hmac>   encrypted attachments, named by HMAC(name key, SHA-256 of content)
```

- **Whether a project is encrypted** follows from the project, never from a single file: it is if this device remembers it as encrypted (next to the identifier of its key), if `scholion.json` says so, or if there is a `keys.json` or any file of suite 1. `scholion.json` is readable, and anyone with access to the folder can change it, so its entry can switch encryption on but never off: when a project that this device knows as encrypted turns up as a plain one, the app opens nothing, writes nothing into the folder and says what it found. Otherwise a sync provider could turn the encryption off and receive the author's next text unencrypted. Turning it off on one device reaches the others through a record authenticated with the project key (M09-05). A device that has never opened the project cannot notice.
- **No plain-text mirror** — no `sections/`, `notes/`, `sources/`, no `AGENTS.md`. A user who wants AI agents to work on files can opt in to a plain-text mirror in a separate, local, non-synced folder, after a warning that this copy is unprotected.
- Attachment names are keyed hashes, so nobody can confirm that the project contains a known PDF by hashing it.
- The app's list of recent projects shows "Locked project" without a title unless the user allows titles on this device.
- The service worker caches only the app itself, never project data.

## Unlocking and locking (ENC-03)

- **Lock screen**: lock icon, the project title only if allowed, one passphrase field, "Use passkey" when configured, "Use recovery key" as a link. Unlocking shows progress for the second it takes.
- **Lock now**: in the project menu and the command palette ("Lock"). No default shortcut — every candidate collides with a browser or operating-system shortcut.
- **Auto-lock** after inactivity: default 30 minutes; choices off, 5, 15, 30, 60 minutes. Locking one tab locks every tab of the project.
- **On lock**: pending edits are written (encrypted), then documents, editor state, search index and keys are dropped from memory, and the view is rebuilt as the lock screen. Garbage collection makes erasure in JavaScript best-effort; the help article says so.
- **Wrong passphrase**: a calm message, no lockout — Argon2id makes each attempt slow for an attacker anyway.

## Turning encryption on (ENC-01, ENC-02)

- No prompt at first run: encryption is never an entry barrier.
- Offered in the "New project" dialog (collapsed "More options"), in project settings ("Protect with passphrase"), as an app setting "Encrypt new projects", and once as hint H10 after the first longer session.
- Encrypting an existing project rewrites all its files encrypted and deletes the plain ones. Because storage media may keep traces of deleted data, the dialog recommends turning encryption on when a project is created when its content is confidential.
- Turning encryption off requires the passphrase and a confirmation; it writes a decrypted project and deletes the encrypted files.

## Leaving the protection (ENC-05, ENC-06)

Whatever leaves the encrypted project is no longer protected. The app says so at the moment it happens, once per session and project:

| Action | Notice and alternative |
|---|---|
| Copying an AI context pack | "This text leaves the encrypted project; the AI service you paste it into can read it." |
| Exporting Word, LaTeX, PDF, Markdown, HTML | Offer "Save as encrypted ZIP" (AES-256, WinZip AES format via zip.js; opens with 7-Zip, Keka, PeaZip and similar tools — built-in ZIP support of some systems cannot) |
| Exporting an archive | Encrypted by default; an unencrypted archive needs explicit confirmation |
| Plain-text mirror for AI agents | Warning before enabling; only in a local, non-synced folder |
| Copy to clipboard | No notice per copy; the help article mentions clipboard history and clipboard sync of some systems |

**Open-format encrypted backups (ENC-10, P2):** archives can also be written in the age format (passphrase via scrypt, or age recipients including post-quantum hybrid keys) with the TypeScript implementation `age-encryption` (typage), so the user can decrypt a backup with the standard `age` tool, without Scholion.

## In transit (ENC-09)

- **HTTPS only.** HSTS (preloaded once the final domain exists; until then the `.dev` top-level domain of `workers.dev` is HTTPS-only in every browser, while plain HTTP to it gets the page without a redirect — D-10), `upgrade-insecure-requests`, and a CSP whose `connect-src` lists only `https:` hosts ([security-privacy-legal.md](security-privacy-legal.md#headers-and-content-security-policy)). User-configured endpoints such as WebDAV must use HTTPS (plain HTTP only for `localhost`); certificate errors are never bypassed.
- **Post-quantum key exchange**: Cloudflare supports the hybrid key agreement X25519MLKEM768 between visitors and its edge, and current browsers use it by default — Chrome and Edge 131+, Brave 1.73.86+, Firefox 132+ (desktop) and 145+ (Android), Safari 26+ (system-wide on iOS and macOS 26). The deployment test checks it on every deployment in Chromium and Firefox through Cloudflare's `/cdn-cgi/trace` (`kex=X25519MLKEM768`, [quality.md](quality.md#deployment-tests)); Safari on the iPad and Chrome on the reference phone are read by hand and recorded in `PROGRESS.md`.
- **Content is encrypted before it travels** for encrypted projects (sync, backups); even a broken TLS connection or a compromised provider reveals no content.
- Lookups send only identifiers (DOI, ISBN …) and appear in the network log.
- **Desktop MCP access** to an encrypted project goes through the running, unlocked desktop app over a local channel authenticated with a per-session token; the user allows agent access per project and session; nothing decrypted is written to disk ([ai-interop.md](ai-interop.md#c-mcp-server-ai-07)).
- **Future public-key features** (device pairing, sharing, collaboration) must use hybrid ML-KEM-768 + X25519 key exchange — for example age's hybrid recipients — never classical key exchange alone.

## Tests

- **Known-answer tests**: AES-GCM (Wycheproof), HKDF (RFC 5869), HMAC (RFC 4231), Argon2id (vectors from OpenSSL, which itself computes the vector of RFC 9106; hash-wasm takes no associated data, ADR-0012), plus fixed vectors for suite 1 and for the bytes of a typed passphrase.
- **Independent decryption**: CI decrypts an encrypted sample project with a reference implementation in Python (`cryptography`, `argon2-cffi`) written only from this document.
- **Property tests**: round trip for random contents and segment boundaries; any changed bit, any swapped, truncated, reordered, duplicated or replayed segment and any file moved to another place is rejected; a wrong key is rejected; file salts never repeat across 10⁶ files, so that no two files share a key; weakened, oversized and fractional Argon2id parameters are rejected (2, 33, 2³², 2³² + 3 and 3.5 passes among them); the calibration chooses 3 to 10 passes; a passphrase gives the same bytes however its characters and spaces are written; a `keys.json` with an unauthenticated key change is refused.
- **No plaintext on disk** (e2e): create an encrypted project, write marker text into every object type, attach a PDF, close; scan every stored byte (OPFS, folder, backups, archive) — the markers and the PDF's hash must not appear.
- **Flows** (e2e, all viewports): set up with recovery key, lock, auto-lock, unlock with passphrase and with recovery key, change passphrase, re-key, turn off; passkey unlock with a virtual authenticator.
- **Budgets**: unlock ≤ 1.5 s on the reference phone with 10 passes, the most the calibration sets; encrypting an update file ≤ 2 ms; opening an encrypted 100-page project ≤ 1.2 s warm.
- **Review**: every change in `packages/crypto` gets the `security-reviewer` subagent; an external review before 1.0 if a free route exists (M12-06).

## References (verified 2026-11-25)

- Post-quantum key agreement support in browsers and at Cloudflare: https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/ and https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/
- WebAuthn PRF support by platform (last updated September 2026): https://www.corbado.com/blog/passkeys-prf-webauthn
- age format with post-quantum recipients: https://github.com/FiloSottile/age and its TypeScript implementation https://jsr.io/@age/age-encryption
- Argon2 (RFC 9106): https://www.rfc-editor.org/rfc/rfc9106
