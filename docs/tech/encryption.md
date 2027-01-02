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
| Passphrase to key | Argon2id (RFC 9106), m = 128 MiB, p = 1, t from 3 to 5 passes, calibrated to about one second on the device that sets the passphrase | hash-wasm (MIT, WebAssembly; chosen in M00-09f, ADR-0012), checked with vectors from OpenSSL, because it takes no associated data and so cannot compute the vector of RFC 9106; runs in a worker of its own that ends after each derivation, which frees its memory |
| Randomness | `crypto.getRandomValues` | Web Crypto |

**Argon2id in detail** (version 0x13, 32 bytes of output, no secret, no associated data):

- The salt is 16 random bytes, new whenever a passphrase is set or changed.
- **The worker** receives the passphrase as bytes (moved, not copied) and answers with the key as a non-extractable AES-256-GCM `CryptoKey`; the 32 bytes of output never leave it. The storage worker starts it, or whichever worker holds the keys, and ends it after that one answer, or after a minute without one. If Argon2id cannot run (no WebAssembly, no memory for it), the app says so and never calls it a wrong passphrase.
- **Calibration**, when a passphrase is set: a run with 3 passes in a fresh worker, and a second one unless the first already gives the most passes; the run that gives more counts, so that one slow start (the first load of the worker, a busy device) does not weaken the passphrase for good. Of a run, a third of its derivation counts as the time per pass, the rest as fixed; the number of passes is the largest whose unlock, from starting the worker to its answer, stays within 1.0 s, but at least 3 and at most 5; a clock too coarse to see the derivation counts as a fast device. Five take 0.9 s on the reference phone (ADR-0012, M00-09i). The ceiling is there because a project is unlocked on all of its author's devices: one second on a fast tablet would be more than two on the phone.
- **Limits on unlock**, checked before the worker starts: m exactly 128 MiB, p exactly 1, t a whole number from 3 to 16 (about 2.6 s on the reference phone), salt exactly 16 bytes. Anything else is refused with an error of its own, not as a wrong passphrase. The limits concern only the passphrase: the recovery key still opens the same key file. (A number that no key file may hold at all, such as 3.5 or 2³² passes, already makes the file unreadable, see [Reading](#key-files).)

There is no weaker fallback (no PBKDF2): where Argon2id cannot run, encryption cannot be enabled. The app needs WebAssembly anyway.

Keys are held as **non-extractable `CryptoKey` objects** wherever the API allows it: the project key is unwrapped directly into a non-extractable HKDF key, all subkeys are derived non-extractable. So no script can copy the project key out. A script that got hold of the key object could still derive the subkeys again in a readable form — Web Crypto offers no way to forbid that —, and with them read the existing files and forge new ones later, but not read files written afterwards. Therefore the key object exists only in the storage worker, and never reaches the page. Raw bytes that must exist briefly — the encoded passphrase, the Argon2id output, the recovery key, and the project key while it is wrapped for a new or changed unlock method — are overwritten immediately afterwards. What the Argon2id build itself leaves in its memory (the block the key follows from, part of a long passphrase) cannot be overwritten; it goes when its worker ends, right after the derivation. The passphrase as it was typed and the recovery key as it is shown or typed are JavaScript strings, which nothing can overwrite either; the app keeps no reference to them once they have done their work.

### From the typed passphrase to bytes

Keyboards and systems write the same text differently: `ü` as one character or as `u` with a combining mark, a space as a no-break space, one more space behind a suggested word, a heart with or without the sign that makes it red. So the typed text first gets one form, the same when a passphrase is set and when it is entered:

1. characters that show nothing themselves and that one keyboard, or a pasted text, has and another lacks are removed: U+00AD, U+061C, U+200B to U+200F (the joiners among them), U+202A to U+202E, U+2060, U+2066 to U+2069, U+FEFF, and the variation selectors U+180B to U+180D, U+180F, U+FE00 to U+FE0F and U+E0100 to U+E01EF;
2. every space character (Unicode general category `Zs`) becomes U+0020;
3. Unicode normalization form C (NFC);
4. every run of U+0020 becomes one, and those at the start and at the end are removed;
5. UTF-8, where half of a surrogate pair, which has no form of its own, becomes U+FFFD as in the browsers' `TextEncoder`. (Two halves that step 1 has brought together are one character.)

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

Project key → HKDF subkeys: file encryption (per file, with a random 32-byte salt) · key commitment · key identifier · key file `mac` · attachment names
```

Each subkey has an HKDF info string of its own: those of the files stand [with the file format](#file-format-suite-1), the others [below](#key-identifier-and-attachment-names).

- **Passphrase and recovery key are both required** when encryption is turned on. The recovery key is 256 random bits, shown once as [56 characters in groups of four](#recovery-key), a checksum among them, and offered for download, printing (with QR code) or copying. Setup continues only after the user types back its last group.
- **Passphrase quality**: estimated locally (zxcvbn-ts with the language packs of the UI languages); the minimum is an estimated 10¹⁰ guesses. A "Suggest a passphrase" button generates six random words from a word list in the UI language (English: EFF large word list, CC BY 4.0; German: `de-7776` of dys2p, CC0; their sources are named in the notices of the app, [D-16](../decisions/README.md#maintainer-decisions)).
- **Passkey unlock (ENC-07)** uses the WebAuthn PRF extension. Support in 2026 covers Chrome and Edge (with Google Password Manager, iCloud Keychain, Windows Hello since the February 2026 Windows 11 update, and security keys), Safari 18+ with iCloud Keychain, Firefox 139+ (macOS) and 148+ (Windows), and password managers such as 1Password and Proton Pass. Passkeys are bound to the website's domain, so this method is offered only once the final domain exists (D-04).
- **Wrapped keys** live in a [key file](#key-files) in `.scholion/keys/`, each with its method, parameters and a random nonce. The wrapping uses the project ID, the key epoch, the method, the revision of the entry and the parameters as associated data, so parameters cannot be weakened unnoticed; on unlock the app also enforces the minimum Argon2id parameters, and a maximum, because the associated data is checked only after the derivation, which a tampered file could otherwise make endless (the limits: [above](#cryptography)).
- **Changing the passphrase** asks for the current one (or the recovery key) and re-wraps the project key; only the key file changes. **A new recovery key**, for one that was lost, works in the same way. The project key stays the same, so an older copy of the key file still opens with the old passphrase: someone who knows that and has such a copy can read everything, also what is written later. Only re-keying locks them out, and the dialog says so. **Re-keying** (new project key, ENC-08) re-encrypts every file; old copies elsewhere (other devices' sync history, older backups) stay readable with the old key, and the dialog says so. A project is often re-keyed because someone else knows the old key, who can still write valid files with it. So a reader accepts only files of the project's current key epoch; files of an older epoch, from a device that had not heard of the new key yet, are read during the re-keying itself or after the author confirms them.
- **Key-change detection (ENC-08)**: every device remembers the identifier of the project key it unlocked, a value derived from the key that does not reveal it (trust on first use). A synced key file with a different project key is accepted only together with a key-change record authenticated with the previous key; otherwise the app refuses it and warns — this stops an attacker with folder access from slipping in a key they know. It does not stop someone who knows the previous key: towards a device that has not seen the genuine change yet, they can authenticate one of their own. What the record holds and where it is stored is specified with M09-05.

### Key files

Every project key has a file of its own, `.scholion/keys/<epoch>-<id>.json`: the key epoch in decimal digits without leading zeros, and the first 16 characters of the [key identifier](#key-identifier-and-attachment-names). A key file is only ever replaced by one for the same key. If all keys shared one file, two devices that turn encryption on, re-key or change a passphrase at the same time would overwrite each other's, and with it the only way to open what was written under the lost key.

It is a readable JSON file (UTF-8), because without it nobody could open the project:

```json
{
  "format": "scholion-keys",
  "formatVersion": 1,
  "epoch": 0,
  "passphrase": {
    "memoryKiB": 131072,
    "passes": 5,
    "lanes": 1,
    "salt": "16 bytes",
    "revision": 1,
    "nonce": "12 bytes",
    "wrappedKey": "48 bytes"
  },
  "recoveryKey": {
    "revision": 1,
    "nonce": "12 bytes",
    "wrappedKey": "48 bytes"
  },
  "mac": "32 bytes"
}
```

Bytes are written in lower-case hexadecimal, and upper case is refused. `epoch` is the key epoch: 0 for the project's first key, one more after each re-keying, at most 2³² − 1. Both entries wrap the same project key:

- **`revision`** counts how often this entry was set, from 1 to 2³² − 1.
- **`wrappedKey`** = AES-256-GCM(wrapping key, `nonce`, project key), the ciphertext (32 bytes) followed by the tag (16 bytes). The nonce is random and new for every wrapping.
- **Wrapping key**, 32 bytes: for the passphrase what Argon2id gives with the parameters of the entry ([above](#cryptography)); for the recovery key HKDF-SHA-256 of its 32 bytes with an empty salt and the info `SCHL/1/recovery-key` (ASCII).
- **Associated data** = six fields, each as its length in bytes (2 bytes, big-endian) ‖ its bytes:
  1. the text `SCHL/1/wrapped-key`;
  2. the project ID;
  3. the epoch (4 bytes, big-endian);
  4. the method, `passphrase` or `recovery-key` (ASCII);
  5. the revision (4 bytes, big-endian);
  6. the parameters: for the passphrase `memoryKiB`, `passes` and `lanes` (4 bytes each, big-endian) and the salt; for the recovery key none, so a length of 0.
- **`mac`** = HMAC-SHA-256 with a [subkey](#key-identifier-and-attachment-names) of the project key over six fields, each again behind its length in 2 bytes: associated data, nonce and wrapped key of the passphrase's entry, then the same three of the recovery key's.

**Opening.** An entry that was changed or comes from another project, another epoch or the other method opens nothing. A wrong passphrase looks the same, so the message for it leaves open that the file was changed.

A device remembers, outside the project, the identifier of the key and a copy of the key file. It tries what the user enters on the project's file and on the copy: first on the one with the higher revision for this method, then on the other if that did not open and has another entry. A project key with another identifier than the remembered one counts for nothing; if nothing else opens, the app refuses it, and only a key-change record can vouch for it (ENC-08). A device that has never opened the project has only the project's file and accepts its key.

Then the file and the copy are **merged**, each only if its `mac` fits. Of two entries for the same method the one with the higher revision counts, or, if two devices set the same revision, the one whose `wrappedKey` is greater as text; so every device comes to the same result, and two devices that changed different entries lose neither. The entry that has just opened counts as genuine even if the `mac` of its file does not fit. Members that the app does not know come from both files, and from the project's if both have them; if the result would be larger than a key file may be, those that only the project's file has are left out, because anyone with access to the folder can add them (M01-22b). The app stores the result in the project and as its copy, unless the user has to decide first. It tells the user everything that applies:

- **What they entered does not count any more,** although it opens, because it was replaced on another device or an old file came back. Nothing is stored until they enter the newer secret or set a new one. The app does not refuse the old one: with the copy it opens the project anyway, and someone who once knew the passphrase could otherwise replace both entries and lock the owner out of their own device.
- **The file is damaged:** its `mac` does not fit, so the entry of the other method was changed and is probably dead. The user sets that one anew or has the state put back that the copy holds. Without this check they would find a dead recovery key on the day they need it.
- **The other method was replaced:** another entry counts than the one in the copy, because it was set on another device. Whoever did not do that knows at once that someone else did.

A change of the passphrase or the recovery key opens and merges in the same way and tells the same, since a new file may have arrived after the project was opened.

**Several key files.** Only names of exactly the form above count, and only if the key that the file opens to has the epoch and the identifier in the name (another `epoch` in the file is refused at once, before Argon2id runs); what a sync tool sets aside as a conflict copy never opens a project by itself, but is merged like the device's copy if its `mac` fits, so that a change in it is not lost (M09-05). A device opens the file named after the identifier it remembers. If there is another one with a higher epoch, or with the same epoch and another identifier, a key-change record or the author has to settle which key is valid: after a re-keying the device would otherwise go on writing with a key that someone else may know. Until then it writes nothing into the project, puts no copy back and keeps new edits, encrypted, on the device alone. A device that knows no key tries the files from the highest epoch downwards, those with the same epoch in the order of their names, until one opens; after every eight, unreadable ones included, it stops and offers to go on; if a higher one did not open, or two have the same epoch, it says so and writes nothing until the author has confirmed the key (M09-05).

**Reading.** A key file has at most 65,536 bytes. A larger one is refused, and so is one that is not JSON in UTF-8, has another `format`, lacks one of these members, has another type or length in it (the numbers are whole in value, so `3.0` is 3, and fit into 4 bytes; a revision is at least 1) or has more than 32 levels of objects and lists, the outermost object being the first. So is a `formatVersion` above 1, with a message that names it. The order is: size, JSON, `format`, `formatVersion`, everything else, because another version may have other members and more levels. A byte order mark is skipped, and of two members with the same name only the last one counts, for the levels too. Members it does not know the app ignores, and keeps when it writes the file again, except those inside an entry that is wrapped anew: so an older version of the app does not remove what a newer one has added, such as passkeys (ENC-07). What an older version must not ignore raises `formatVersion`, and with it the first field of the associated data, so that nobody can pass the new file off as an old one.

**Writing.** Whoever writes a key file vouches for both entries with the `mac`. So a change replaces one entry and keeps the merged one of the other method; a damaged file is changed only by replacing the entry that did not open. The new revision is one more than the highest one known for this method. The number in a damaged file is only a claim and counts for at most 2³¹, so that nobody can use up the revisions; at the highest revision, and above 65,536 bytes, a change ends with an error and nothing is written. The project's file is read again just before it is replaced. The key file is stored before the first file is encrypted with its key, and removed only when no file of its key is left. If the project's key file was lost or cannot be read, the app opens and offers to put back the copy: without a key file, all that is encrypted is gone.

### Recovery key

32 random bytes. As text: these 32 bytes and the first 3 bytes of their SHA-256, together 35 bytes, in Crockford's base32 (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, most significant bit first), which gives 56 characters without padding; written in 14 groups of four with `-` between them.

What the user types or pastes is read in this order: Unicode normalization form NFKC (full-width letters become plain ones), upper case, without white space (Unicode property `White_Space`), dashes (general category `Pd` and U+2212) and invisible format characters (`Cf`), `I` and `L` as `1`, `O` as `0`. If this does not leave 56 characters of the alphabet with the right checksum, the app reports a typing error at once instead of trying the key; of random errors, one in 16.8 million gets past it. The checksum gives nothing away, because it is never shown or stored without the key.

### Key identifier and attachment names

Three subkeys of the project key for HMAC-SHA-256, 32 bytes each, derived like those of the files with an empty HKDF salt:

| Value | HKDF info (ASCII) | What the HMAC covers |
|---|---|---|
| Key identifier (ENC-08), which a device remembers next to the project | `SCHL/1/key-identifier` | key epoch (4 bytes, big-endian) ‖ project ID |
| Name of an attachment in `blobs/` | `SCHL/1/attachment-name` | the SHA-256 of its content (32 bytes) |
| `mac` of a key file | `SCHL/1/key-file` | the six fields named [above](#key-files) |

All are written as 64 characters of lower-case hexadecimal. An attachment's hash inside the project ([data-model.md](data-model.md)) stays its plain SHA-256; only the file has the keyed name, and re-keying renames it.

## File format (suite 1)

Every file an encrypted project writes — update files, snapshots, attachments, pending change sets, the mirror map, a persisted search index — uses one envelope: a header, then the content in encrypted segments. Backups and archives are ZIP files that hold these files as they are, next to the key file, which has to stay readable. This section specifies the envelope completely: from it, the project key and its epoch (both from the key file), and the project ID (`projectId` of `scholion.json`, prefix included), a program can read and write such files. Numbers are unsigned and big-endian; `‖` joins bytes.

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

**Padding** (Padmé) hides the exact length and adds at most 12 %. For the length L = 8 + content length, with E = ⌊log₂ L⌋, S = ⌊log₂ E⌋ + 1 and z = E − S, the padded length is L rounded up to the next multiple of 2^z. A reader refuses a plaintext of less than 8 bytes, a content length whose padded length is not the one it decrypted, and padding that is not zero.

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
| `search-index` | any name in `cache/`; specified with the index |

A new kind of file gets a new kind here; that needs no new suite. Apart from the key files, everything the app stores in `.scholion/` of an encrypted project has one of these kinds and is encrypted (where a key-change record goes is specified with M09-05); a program that decrypts a project reports whatever else it finds there, such as what an interrupted write left behind. Project ID and logical name consist of `A`–`Z`, `a`–`z`, `0`–`9`, `.`, `_`, `-` and `/`, 1 to 255 characters. Every file system and sync service stores these as they are; a renamed file would no longer open.

**Reading.** The header does not say how many segments there are; the size of the file does: ⌈(size − 81) / 65,552⌉. A reader checks in this order and stops at the first failure:

1. six bytes that start with the magic, or it is not a data file;
2. the format version, then the suite: unknown ones are refused with a message that names them;
3. suite 0: refused, because the reader of an encrypted project never takes a plain file. Otherwise someone who can write to the folder could put one of their own in place of an encrypted one;
4. all 81 bytes of the header, then the key epoch, which must be that of the key at hand;
5. the key commitment;
6. that there is a segment and that the last one has more than the 16 bytes of its tag; then every segment, then the content length and the padding.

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
    ├── keys/<epoch>-<id>.json      the wrapped project key and its parameters
    ├── sync/…              encrypted update files
    ├── snapshots/…         encrypted snapshots
    ├── changes/…, mirror/…, cache/…    encrypted, where they exist
    └── blobs/<name-hmac>   encrypted attachments, named by [a keyed hash](#key-identifier-and-attachment-names)
```

- **Whether a project is encrypted** follows from the project, never from a single file: it is if this device remembers it as encrypted (next to the identifier of its key), if `scholion.json` says so, or if there is a key file or any file of suite 1. `scholion.json` is readable, and anyone with access to the folder can change it, so its entry can switch encryption on but never off: when a project that this device knows as encrypted turns up as a plain one, the app opens nothing, writes nothing into the folder and says what it found. Otherwise a sync provider could turn the encryption off and receive the author's next text unencrypted. Turning it off on one device reaches the others through a record authenticated with the project key (M09-05). A device that has never opened the project cannot notice.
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
- Offered below the empty question line of a new project ([project list](../ux/components.md#project-list)), so that nothing was ever stored in plain, in the [project menu](../ux/components.md#project-menu) ("Protect with a passphrase", on phones under More), as an app setting "Encrypt new projects", and once as hint H10 after the first longer session.
- Encrypting an existing project rewrites all its files encrypted and deletes the plain ones, those among them that interrupted writes left behind ([`tidy`](storage-sync.md#what-every-adapter-promises)). Because storage media may keep traces of deleted data, the dialog recommends turning encryption on when a project is created when its content is confidential.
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

- **Known-answer tests**: AES-GCM (Wycheproof), HKDF (RFC 5869), HMAC (RFC 4231), Argon2id (vectors from OpenSSL, which itself computes the vector of RFC 9106; hash-wasm takes no associated data, ADR-0012), plus fixed vectors for suite 1, for the bytes of a typed passphrase and for key files with their names, the recovery key, the key identifier and an attachment name.
- **Independent decryption**: a [reference decryptor](../../packages/crypto/reference/README.md) in Python (`cryptography`, `argon2-cffi`), written only from this document, opens a project that `packages/crypto` encrypts anew in every run, once with the passphrase and once with the recovery key, notices a changed file, and computes the fixed vectors again (`pnpm crypto:reference`, in CI; the two tables of Unicode 15.1 only with Python 3.13). It also opens a real project without the app.
- **Property tests**: round trip for random contents and segment boundaries; any changed bit, any swapped, truncated, reordered, duplicated or replayed segment and any file moved to another place is rejected; a wrong key is rejected; file salts never repeat across 10⁶ files, so that no two files share a key; weakened, oversized and fractional Argon2id parameters are rejected (2, 17, 2³², 2³² + 3 and 3.5 passes among them); the calibration chooses 3 to 5 passes; a passphrase gives the same bytes however its characters and spaces are written; a recovery key is read again however it is typed, and refused with a wrong or swapped character; a wrapped key with anything changed opens nothing; two devices that change, exchange, damage and roll back key files in any order never lose a change without a notice, and a stored key file opens with both secrets; a key file with an unauthenticated key change is refused.
- **No plaintext on disk** (e2e): create an encrypted project, write marker text into every object type, attach a PDF, close; scan every stored byte (OPFS, folder, backups, archive) — the markers and the PDF's hash must not appear.
- **Flows** (e2e, all viewports): set up with recovery key, lock, auto-lock, unlock with passphrase and with recovery key, change passphrase, re-key, turn off; passkey unlock with a virtual authenticator.
- **Budgets**: unlock ≤ 1.5 s on the reference phone with 5 passes, the most the calibration sets; encrypting an update file ≤ 2 ms in 95 of 100 files; opening an encrypted 100-page project ≤ 1.2 s warm.
- **Review**: every change in `packages/crypto` gets the `security-reviewer` subagent; an external review before 1.0 if a free route exists (M12-06).

## References (verified 2026-11-25)

- Post-quantum key agreement support in browsers and at Cloudflare: https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/ and https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/
- WebAuthn PRF support by platform (last updated September 2026): https://www.corbado.com/blog/passkeys-prf-webauthn
- age format with post-quantum recipients: https://github.com/FiloSottile/age and its TypeScript implementation https://jsr.io/@age/age-encryption
- Argon2 (RFC 9106): https://www.rfc-editor.org/rfc/rfc9106
