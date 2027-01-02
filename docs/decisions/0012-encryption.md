# ADR-0012: Encryption at rest and in transit

- **Status:** Accepted (Argon2id: hash-wasm, compared in M00-09a, measured on the devices and chosen in M00-09f; its memory and passes settled in M00-09i)
- **Date:** 2026-11-25
- **Related:** ENC-01…ENC-10, SYN-04, [encryption.md](../tech/encryption.md), ADR-0001, ADR-0006, ADR-0011
- **The spikes' code** (`spikes/lab/` and the other paths below `spikes/` named here) left the project with M00-16; commit `38b692e` on `main` has it

## Context

The maintainer requires that users can protect stored data with strong encryption against eavesdropping. Scholion stores unpublished research, client-related legal work and personal notes on devices, in synced cloud folders, in backups and in archives that users pass around. There is no server that could hold keys, and users must be able to work offline on phones, tablets and laptops. Unlocking must stay fast on a mid-range phone (about one second) and encryption must not become an entry barrier. Data recorded today may be attacked later with quantum computers.

## Decision

1. **Optional per project, available from M01.** Encrypted projects keep every byte on disk encrypted: updates, snapshots, attachments, change sets, caches, backups and archives. No plain-text mirror unless the user opts in to a local, non-synced copy.
2. **Standard primitives through Web Crypto**: AES-256-GCM in the STREAM construction (64 KiB segments, per-file keys via HKDF-SHA-256, key commitment, associated data binding project, kind and name), HMAC-SHA-256 for names and key-change records. **Argon2id** (RFC 9106; m = 128 MiB, p = 1, and 3 to 5 passes, calibrated to about one second, see M00-09i below) in WebAssembly (hash-wasm) turns the passphrase into a key. No PBKDF2 fallback.
3. **Key hierarchy**: one random 256-bit project key, wrapped separately by the passphrase (required), a recovery key (required, shown once), and optionally passkeys (WebAuthn PRF) and the desktop OS keychain. Keys live as non-extractable `CryptoKey` objects. Devices detect unauthenticated key changes.
4. **Lock and auto-lock**, default after 30 minutes of inactivity.
5. **In transit**: HTTPS only with HSTS; hybrid post-quantum key exchange (X25519MLKEM768) as provided by Cloudflare and current browsers; content of encrypted projects is encrypted before it travels. Future public-key features must use hybrid ML-KEM-768 + X25519.
6. **Open documentation**: the format is specified well enough that an independent reference implementation decrypts a project in CI.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| libsodium.js `secretstream` (XChaCha20-Poly1305) | Audited construction, random nonces safe | Keys live in WASM memory and can be read by injected script; about 200 KB extra; Web Crypto offers hardware AES and non-extractable keys |
| age format for live storage | Open, interoperable, post-quantum recipients | A recipient stanza and key exchange per file is too heavy for thousands of small update files; used instead for open-format backups (ENC-10) |
| Rely on operating-system disk encryption | No work in the app | Does not protect synced folders, backups and archives; protects only while the device is off; outside the user's control in the app |
| PBKDF2 fallback | Works without WASM | Not memory-hard; weak against GPU attacks; the app needs WASM anyway |
| Encryption always on | Maximum protection | Entry barrier and real risk of total loss through forgotten passphrases; contradicts "start immediately" |
| Server-side key escrow for recovery | Forgiving | Needs a server and trust; contradicts ADR-0001 |

## Consequences

- Users choose: comfort without encryption, or protection with the duty to keep passphrase and recovery key. Losing both loses the project; the setup flow makes this unmissable.
- The storage envelope carries a suite field from M00 on; every reader knows suite 0 (plain) and suite 1 (encrypted), and in an encrypted project refuses suite 0 (M00-09b).
- Agents get no plain files from encrypted projects; MCP access works only through the unlocked desktop app.
- Passkey unlock waits for the final domain (passkeys are bound to it), which D-04 places before the public beta.
- New package `packages/crypto` with a strict rule set (`.claude/rules/crypto.md`); every change is security-reviewed.
- Bundle: Argon2id WASM and the crypto code load only when an encrypted project is opened or created.

## Verification

The spike (M00-09a, M00-09f) and the crypto core (M00-09b … 09d), accepted when all hold:

- [x] known-answer tests pass (Wycheproof AES-GCM, RFC 5869, RFC 4231, RFC 9106; for an Argon2id build that takes no associated data, vectors from OpenSSL instead, see below);
- [x] the Python reference implementation decrypts a suite-1 project written by the app;
- [x] unlock ≤ 1.5 s with the most passes the calibration sets, without memory errors, on the maintainer's Android phone and iPad (M00-09i: 0.9 s and 0.4 s, added up from two measurements);
- [x] encrypting an update file ≤ 2 ms on the phone, in 95 of 100 files (M00-09i: 0.31 ms);
- [x] the chosen Argon2id build is maintained and MIT-, BSD-, ISC- or Apache-licensed; the choice is recorded in this ADR.

## M00-09a: Argon2id builds compared

Four implementations behind one function each, in the spike lab on the page `/argon2id/` (`spikes/lab/src/argon2id/`). Every derivation runs in a fresh worker that ends afterwards, as an unlock in the app will: that frees the 64 MiB, whatever a build leaves in them.

| | hash-wasm 4.13.0 | argon2id 1.0.1 | @phi-ag/argon2 0.6.5 | @noble/hashes 2.5.1 |
|---|---|---|---|---|
| Kind | WebAssembly, C code of its own after Go's implementation | WebAssembly (SIMD, with a plain fallback) and JavaScript, by the OpenPGP.js authors | WebAssembly with SIMD, built with Emscripten | JavaScript |
| Licence | MIT | MIT | MIT | MIT |
| Last release (before it) | 2026-11-07 (2024-11-19) | 2023-08-03; used by OpenPGP.js 6.3.3 (2026-11-20) | 2026-12-11 (about monthly) | 2026-12-18 |
| npm provenance | no | no | yes | yes |
| npm downloads per week | 3.8 million | 33,000 | 40,000 | 169 million (all hashes) |
| Loaded for an unlock, gzip | 11.1 KB | 4.1 KB | 12.5 KB | 6.6 KB |
| Password as bytes | yes | yes | no, string only (cannot be overwritten after use) | yes |
| Independent audit | none found | none found | none found | of version 1.0.0 (January 2022), before it had Argon2 |
| Vector of RFC 9106 | cannot: no associated data | passes | cannot: no secret, no associated data | passes |
| Vectors from OpenSSL | pass | pass | pass | pass |
| Checks its inputs | lower bounds only; the number of passes wraps at 2³² (2³² + 3 gives the key of 3) | no: a missing or 2-byte salt and 2.5 passes are accepted | yes | yes |
| Leaves in its memory | the last block, from which the key follows, also as a JavaScript string; the passphrase from its 73rd byte on | the last block, from which the key follows | most of the password and the key; the 64 MiB are wiped | nothing (read, not probed) |
| Source of the shipped WASM | C in the package, rebuilt byte for byte in M00-09f; the WASM differs from 4.12.0 because upstream went from Clang 17 to 22 | C in the package, built with an unpinned Emscripten image | C not in the package; the WASM is committed to its repository, so the provenance does not cover its build | – (readable JavaScript) |
| Peak memory in Node, above the start | 73 MiB | 91 MiB | 69 MiB | 76 MiB |

Unlock with m = 64 MiB, t = 3, p = 1, from starting the worker to its answer: median of 5 runs in ms on the cloud machine (4 cores of a Xeon at 2.8 GHz, 2026-12-22, Playwright's browsers). It compares the builds; it says nothing about a phone.

| | hash-wasm | argon2id | @phi-ag/argon2 | @noble/hashes |
|---|---|---|---|---|
| Chromium | 452 | 418 | 310 | 1,142 |
| Firefox | 469 | 528 | 298 | 1,237 |
| WebKit | 448 | 443 | 340 | 889 |

- **The test vector of RFC 9106 has a secret and associated data.** hash-wasm takes no associated data and @phi-ag/argon2 neither, so neither can compute it; the app uses neither input. For them three vectors without both stand in, among them the parameters of an unlock. Their tags come from OpenSSL through Node's `crypto.argon2Sync`, and a test proves that this OpenSSL computes the vector of the RFC (`spikes/lab/config/argon2id-vectors.test.ts`).
- **All four compute the same keys** in Chromium, Firefox and WebKit, under the lab's content security policy with Trusted Types enforced (`e2e/lab/argon2id.spec.ts`). Loading a build takes 6 to 18 ms; nearly all the rest is the derivation.
- **Speed is security here:** what a faster build saves is spent on more passes at the same waiting time, and an attacker has to spend them too (up to the 10 passes of M00-09f).
- **Peak memory** is the growth of the process's resident high-water mark (`VmHWM`) over one unlock in Node 26, each build in a process of its own.
- **argon2-browser** was left out: its last release is from 2021-06-05.
- **For any build** (security review, 2026-12-22): it runs in a worker of its own that ends after one derivation; `packages/crypto` checks salt length, whole numbers, minimum and maximum itself; the worker turns the output into a non-extractable `CryptoKey` and hands out nothing else; and the hash of the WASM is pinned, because no build's release proves that its WASM comes from its source.
- **The choice** needed the numbers of the devices: next section.

## M00-09f: measured on the devices, hash-wasm chosen

The maintainer ran the lab page `/argon2id/` on 2026-12-22 (build `2b1f12f`; m = 64 MiB, t = 3, p = 1; every run in a fresh worker). Median of 5 runs in ms, the slowest in brackets; "derive" is the derivation alone.

| | hash-wasm | argon2id | @phi-ag/argon2 | @noble/hashes |
|---|---|---|---|---|
| Galaxy S21 FE, Brave 159, unlock | **395** (482) | 558 (576) | 423 (432) | 626 (641) |
| – derive | 254 | 333 | 227 | 487 |
| iPad Air, Safari 27.2, unlock | **200** (221) | 226 (255) | 217 (280) | 377 (382) |
| – derive | 117 | 103 | 88 | 297 |
| Laptop (Acer Aspire 3, Linux), Brave 159, unlock | **425** (465) | 560 (584) | 464 (884) | 889 (945) |
| – derive | 263 | 295 | 198 | 679 |

- **Every build stays far below 1.5 s** on every device, none ran out of memory, and every key was the expected one (the page compares each with its known tag; argon2id and @noble/hashes also computed the vector of RFC 9106).
- **Loading is measured with the network.** The lab has the browser ask the server for every file again, and argon2id and @phi-ag/argon2 fetch their WASM as a file of its own. In the app the files come from the offline cache. So the derivation says more about a build than the whole unlock, and hash-wasm's contains compiling its WASM, which the others count as loading.

**Decision: hash-wasm.**

- **Its WASM comes from its source, and we checked.** `argon2.c` and `blake2b.c` from the npm package, compiled with the flags of upstream's `scripts/Makefile-clang` (tag v4.13.0) and Clang 22.1.3 from Alpine 3.24.4, give the shipped modules byte for byte. @phi-ag/argon2 has no source in its package, and argon2id's was not rebuilt.
- **It takes the passphrase as bytes,** which the caller can overwrite.
- **It is maintained:** last release 2026-11-07, though two years after the one before.
- **It is fast enough everywhere** and had the shortest unlock on all three devices, loading included. By derivation alone @phi-ag/argon2 is faster.

| Not chosen | Why |
|---|---|
| @phi-ag/argon2 | No source for its WASM. It takes the passphrase only as a string, which nothing can overwrite, and leaves most of it in its memory. Its derivation is 11 % (phone) to 25 % (laptop, iPad) faster, on the phone about one pass more in one second |
| argon2id | No release since 2023, no input checks, a third slower on the phone (on the iPad 12 % faster). In its favour: it computes the vector of RFC 9106 |
| @noble/hashes | Its derivation takes 1.9 (phone) to 2.6 times as long, so an attacker has about half the work or less for the same wait. Readable JavaScript without WASM is its strength; should hash-wasm be abandoned, it is the first to look at. All four compute the same keys, so a change of build changes no file |

What the choice asks of `packages/crypto` (M00-09c), besides the rules above for any build:

- **Two pinned hashes.** hash-wasm carries its WASM as base64 inside its script, in two modules: `argon2` and `blake2b`, which hashes the passphrase and produces the key. A test pins the SHA-256 of both, decoded from `dist/index.esm.js`, the file Vite bundles (Node resolves the package to another one). For 4.13.0: `argon2` `7a25eff94eb7bc559acb7305d8352ed24470670a9ae653d79d86f92f8a395c3d`, `blake2b` `2aa7f33c4ece502997304672bc8defa348a7a30ef9a191e8648d317830e50afd`. An update that changes them is rebuilt as above.
- **Limits of our own, checked before the worker starts,** because hash-wasm has no upper ones: a tampered `keys.json` could otherwise ask for no pass at all (2³²) or for years of them. The limits stand in [encryption.md](../tech/encryption.md#cryptography).
- **Ending the worker is what clears the memory.** Overwriting our own copies is right but not enough, see the table of M00-09a. The output is taken as bytes (`outputType: 'binary'`); by default it would be a string.
- **Only `argon2id` is used, and only by `packages/crypto`** (and by the lab until M00-16); hash-wasm also offers hashes, HMAC and PBKDF2, which the app takes from Web Crypto or not at all. Import rules enforce both.
- Its known answers are the vectors from OpenSSL, because it takes no associated data.

**Calibration needs a ceiling.** A project is unlocked on every device of its author, not only on the one that set the passphrase. The time grows in step with the passes (hash-wasm in Node on the cloud machine: 101 to 111 ms per pass from 3 to 24 passes), so the devices' numbers can be extrapolated:

| Passes | Galaxy S21 FE | Laptop | iPad Air |
|---|---|---|---|
| 3 (minimum) | 0.39 s | 0.43 s | 0.20 s |
| 10 | 1.0 s | 1.0 s | 0.5 s |
| 23 (one second on the iPad) | 2.1 s | 2.2 s | 1.0 s |

A passphrase set on the iPad and calibrated there to one second would take the phone past the limit of 1.5 s. So the calibration chooses between 3 and **10 passes**, what the reference phone does in about one second. This costs protection only where a fast device sets the passphrase: against one second on the iPad at most a factor of 2.3, about one bit. An unlock accepts up to 32 passes, so that the ceiling can rise with the devices. (These numbers are for 64 MiB; M00-09i replaced them.)

**Passes or memory?** RFC 9106 advises to take as much memory as one can afford first, and then passes. 128 MiB with 5 passes make an attacker pay for twice the memory of 64 MiB with 10, for about the same wait (in Node on the cloud machine a fifth longer: 1.2 to 1.3 s against 1.0 to 1.1 s). But 128 MiB are untried on the phone and the iPad, so 64 MiB stand for now; M00-09i measures both, before any project is encrypted, and settles it.

## M00-09b: the file format fixed

`packages/crypto` writes and reads the envelope, and [encryption.md](../tech/encryption.md#file-format-suite-1) specifies it byte by byte. A script written from that text alone computed the vectors in `fixtures/crypto/suite-1.json`; a second one, from the security review, reproduced them. What was settled or changed against the first draft of the spec:

- **The content length stands in front of the content** instead of inside the metadata record, so that the envelope can remove its padding without knowing what it carries. Not even the metadata record can therefore be read before the whole file is decrypted; for a snapshot of 7 MB that takes about 10 ms.
- **Suite 0 has six bytes of header** and nothing else; its content starts right behind them.
- **The key commitment covers the header** and so differs from file to file. What a device remembers of a project key (ENC-08) becomes a value of its own, the key identifier (M00-09g).
- **Names are bound as they are written,** so they are limited to characters that every file system stores unchanged. Snapshot names lose the colons of their timestamps, which Windows forbids.
- **Backups and archives are not wrapped in the envelope.** They hold encrypted files and `keys.json`, without which nobody could open them again.
- **Three limits are stated instead of implied.** The envelope cannot notice a removed file or a returned older version of a rewritten one. A script that gets hold of the key object can derive the keys of existing files, so the object stays in the storage worker. And nothing in the folder proves that a project is encrypted, so the device remembers it and an edited `scholion.json` cannot switch encryption off (M01-22, M09-05).

## M00-09c: from the passphrase to a key

`packages/crypto` turns a passphrase into the key that will wrap the project key (M00-09g); [encryption.md](../tech/encryption.md#from-the-typed-passphrase-to-bytes) specifies every step. What was settled:

- **The app starts the worker, the package does not.** `packages/crypto` exports the worker as `@scholion/crypto/argon2id-worker` and takes a function that starts it. Only the app's bundler knows the URL, Trusted Types will want a named policy for it, and Node, which runs the package's source as it is, cannot import a bundler's worker URL. Tried with a production build of Vite 8.4.4, the Argon2id worker started from a second worker as the storage worker will do it, under `default-src 'none'` with Trusted Types enforced: it runs in Playwright's Chromium, Firefox and WebKit, as a script of 11 KB (gzip) that nothing else contains.
- **The key crosses from worker to worker as a non-extractable `CryptoKey`** in all three engines. Safari itself follows with the lab page of M00-09d.
- **NFC and one kind of space, as RFC 8265 (OpaqueString) has it** and NIST SP 800-63B-4 recommends (NFC for "stabilized strings", hence no unassigned characters in a new passphrase). NFKC, which earlier editions of the NIST guideline named, would also merge full-width letters and ligatures with plain ones. That would help only someone who types full-width letters on one device and plain ones on another.
- **Only characters of Unicode 15.1 in a new passphrase.** An engine has two tables of Unicode, and they can differ in version: Playwright's WebKit 27.2 knows the characters of Unicode 17 in regular expressions, but the system library that normalizes for it does not (found by the security review). For 66 characters it gave other bytes than Chromium and Firefox, and a passphrase with one of them would have opened nowhere else. A test compares each engine's tables with those of Unicode 15.1 from Python, over all code points; it fails when an engine knows a newer version, until its characters are on the list as well.
- **Characters that show nothing do not count,** such as a zero-width space or a byte order mark from pasted text, and neither do joiners and variation selectors: keyboards differ in whether they send ❤ with U+FE0F, and an owner whose new phone leaves it out would be locked out (found by the second security review). Persian words lose the joiner that shapes them, a joined emoji becomes its parts; that costs hardly any guesses, and the strength estimate looks at the shortened text. The rarer ones, such as the Hangul filler, are refused in a new passphrase.
- **Spaces at the ends and runs of them do not count,** which goes beyond RFC 8265 as well: phone keyboards add a space behind a suggested word, and a suggested passphrase is six words. An attacker gains nothing, because the strength estimate looks at the shortened text.
- **The calibration measures twice** if the first run gives fewer than 10 passes (5 since M00-09i). With one run, a worker that loads slowly the first time would have given a fast device 3 passes for good, up to 3.3 times less work for an attacker (1.7 times since M00-09i).
- **What the pinned hashes do not cover** is the JavaScript of hash-wasm around its WebAssembly; the lockfile alone holds that. A test also checks that Vite takes the file whose modules are pinned.
- **The vectors cover the whole way** from the typed text to the key (`fixtures/crypto/passphrase.json`), computed in Python; a test has the OpenSSL of Node compute them again, and that OpenSSL computes the vector of RFC 9106.

## M00-09g: the key hierarchy

`packages/crypto` makes the project key, wraps it for the passphrase and the recovery key, and opens it again; [encryption.md](../tech/encryption.md#key-files) specifies the file byte by byte. What was settled or changed against the first draft of the spec, partly after the security review:

- **Each project key has a file of its own,** `.scholion/keys/<epoch>-<id>.json`, instead of one `keys.json` for all. The review showed how the single file loses a project for good: two devices turn encryption on at the same time, or one re-keys while the other, offline, changes the passphrase. The later file replaces the earlier one, and nothing is left that opens what was written under its key. Each device also keeps a copy of the last file that opened.
- **A `mac` over both entries.** Without it, unlocking with the passphrase would not notice that the entry of the recovery key is damaged; the author would find out on the day the passphrase is forgotten.
- **A revision for each entry, not one for the file.** Without revisions, an older genuine file could come back unnoticed, and with it a recovery key that was replaced because someone had seen it. A number for the whole file was tried first and hides losses: a device that changed the passphrase twice looks newer than one that replaced the recovery key once. With one number per entry, a device merges the project's file with the copy it keeps, and every device comes to the same result. With its copy a device still opens with a passphrase that was replaced elsewhere, and says so. Refusing it was built and taken back: it protects nothing, since the old key file and the old passphrase open the project anyway, but someone who knew the passphrase could replace both entries and lock the owner out. A property test plays two devices, a sync tool and someone who damages files.
- **Whoever opens a project says which key they expect,** the identifier this device remembers, or says that it knows none. Another key is refused with an error of its own, also when a passphrase is changed, unless the copy opens.
- **The epoch is bound as well,** next to project ID, method and parameters. Otherwise someone with access to the folder could change it, and the app would write files that no other device accepts. Epochs do not tell keys apart, the identifier does: a project whose encryption is turned off and on again starts at 0 again.
- **One entry per method, by name,** instead of a list: a file with two passphrases or without a recovery key cannot be written down. Unknown members stay when the file is written again, so that an older app that changes the passphrase does not remove the passkeys of a newer one.
- **The recovery key has 56 characters, checksum included:** 32 bytes and 3 bytes of SHA-256 fill them without a rest, while 52 characters for the key alone would leave four bits without meaning. A test tries every single wrong character and every swapped pair of neighbours. The checksum tells a typing error from the key of another project, which a refused tag cannot.
- **A changed passphrase does not lock out who knew the old one** and kept a copy of the key file, because the project key stays the same. The first draft left that unsaid; the dialog of M01-23b has to say it.
- **The project key is in readable bytes twice in its life:** when it is made, and for a moment when the passphrase or the recovery key changes, after everything slow is done. An unlock unwraps it straight into a non-extractable HKDF key; `unwrapKey` can do that in Chromium, Firefox and WebKit.
- **The key identifier is an HMAC over epoch and project ID,** not a bare subkey: the key object can then keep `deriveKey` as its only use, and two projects never show that they share a key.
- **zod generates code** (`new Function`) for every object it reads, which the app's content security policy forbids and reports. Every module that defines a schema for the app turns that off first (`z.config({ jitless: true })`); a test holds `packages/crypto` to it.
- **AES-GCM does not commit to its key:** someone who can write to the folder and knows several passphrases could make an entry that opens with each of them, to different project keys. That does not make guessing a passphrase easier, a device that knows the project refuses the wrong key, and the files' own [key commitment](../tech/encryption.md#file-format-suite-1) allows one key per file.
- **The vectors** (`fixtures/crypto/key-files.json`) come from Python and cover both entries, the `mac`, the name of the file, the text of the recovery key, the key identifier and an attachment name.

## M00-09d: the format read by someone else

A subagent that never saw the TypeScript code wrote a decryptor in Python (`packages/crypto/reference/`) from [encryption.md](../tech/encryption.md) and the README of the vectors alone. It opened a project from `packages/crypto` at the first attempt, with the passphrase and with the recovery key, and computed all fixed vectors. `pnpm crypto:reference` repeats that in CI with a project encrypted anew each time, and fails unless the decryptor notices a changed file. What was settled:

- **The author of the decryptor found 13 places where the text left something open.** Where the app already has code for it, both had chosen the same. The answers now stand in encryption.md: which step checks that the last segment has any content; that the limits of Argon2id do not keep the recovery key from opening a file; what becomes of half a surrogate pair in an entered passphrase; the order of key files with the same epoch; what counts as a level, a whole number and a file name; and that nothing unencrypted belongs into `.scholion/` except the key files. The review of both programs side by side found four more cases that no real file has, such as 33 levels in a file of another version. The format itself did not change.
- **It is also a way out.** Whoever has the folder and one of the two secrets can open a project with this one file and two Python packages, even if the app no longer exists. Therefore it stays one file, in the order of encryption.md, although it is longer than files in this repository should be; so do its tests. The security review made it fit for that use: it keeps going when one file is huge or damaged, writes only for the user's own eyes, and says that the copy is no longer protected.
- **Its packages stay outside the app** and its licence check: wheels from PyPI, each file held to its hash, installed into a cache folder ([security-privacy-legal.md](../tech/security-privacy-legal.md#supply-chain)).
- **CI uses the runner's own Python,** so that no further action is trusted. The two tables of Unicode 15.1 in `passphrase.json` need Python 3.13 and are left out with another version; a test holds each browser engine to them anyway (M00-09c).

The measurements on the devices, which earlier sections expect from M00-09d, moved to M00-09i.

## M00-09h: the lab page for the budgets

`/unlock/` in the lab measures with the code of `packages/crypto` what the budgets name, and Argon2id alone with 64 MiB and 10 passes against 128 MiB and 5. The storage worker's stand-in starts the Argon2id worker and uses the key it gets, under the lab's content security policy with Trusted Types enforced; Playwright's three engines do it on phone and tablet. First numbers, medians in Chromium on the cloud machine: unlock 0.3 s with 3 passes and 0.8 s with 10; Argon2id alone 0.82 s with 64 MiB and 0.89 s with 128 MiB; one update file of 2.1 KB 0.03 ms, of 65 KB 0.1 ms. What counts are the phone and the iPad (M00-09i).

## M00-09i: measured on the devices, 128 MiB chosen

The maintainer ran `/unlock/` on 2027-01-01 (build `4628b62`), five runs of each step in turn, every derivation in a fresh worker. Median in ms, the slowest in brackets.

| | Galaxy S21 FE, Brave 159 | iPad Air, Safari 27.2 | Limit |
|---|---|---|---|
| Unlock, 64 MiB, 3 passes | 376 (663) | 159 (229) | 1,500 |
| Unlock, 64 MiB, 10 passes | 848 (1,021) | 416 (473) | 1,500 |
| Argon2id alone, 64 MiB, 10 passes | 820 (907) | 413 (421) | |
| – derive | 732 (738) | 344 (352) | |
| Argon2id alone, 128 MiB, 5 passes | 890 (935) | 399 (435) | |
| – derive | 784 (798) | 355 (360) | |
| Encrypt 2.1 KB, 200 files | 0.16 (2.13) | 0.04 (0.46) | 2 |
| Encrypt 65 KB, 200 files | 0.17 (1.11) | 0.06 (0.84) | |

- **Every limit holds**, no step ran out of memory, and every key was right, in Safari too, where a worker passes it to another. One of the 200 small files on the phone took 2.13 ms; 95 of 100 stayed below 0.31 ms.
- **An unlock adds about 30 ms on the phone** to the derivation in its worker (848 against 820 ms), so 5 passes over 128 MiB unlock in about 0.92 s there. Measured as a whole later that day on the phone (build `eaf5282`, five runs of each, one unlock right after the other, as when a passphrase is set): 0.86 s for 5 passes (0.88 s at most) and 0.58 s for 3 (0.65 s at most), every key right and no memory error. On the iPad (build `23803f6`) 0.43 s for 5 passes (0.45 s at most) and 0.29 s for 3 (0.33 s at most), again without an error.

**Decision: 128 MiB with 3 to 5 passes.** The wait is the same as with 64 MiB and 10 passes (9 % longer on the phone, 3 % shorter on the iPad), and whoever tries passphrases needs twice the memory for each attempt, which is what makes graphics cards and special hardware expensive. RFC 9106 gives the same order: memory first, then passes.

- **At least 3 passes** stay, so the least work is now twice that of before. A phone half as fast as the reference phone needs about 1.2 s for them.
- **At most 5** on any device, for the reason given in M00-09f: a project is unlocked on all of its author's devices. The laptop would get 4 by extrapolation (0.7 s for 3 passes, 0.18 s for each more).
- **An unlock accepts up to 16 passes** (about 2.6 s on the reference phone) and no other memory. A passphrase keeps the parameters it was set with, so a later change of the memory would have to accept both values, and wrap the project key anew at the next unlock with the passphrase.
- **What it costs:** 128 MiB have to be free for about a second. Where the browser refuses them, the app says that Argon2id cannot run, does not call the passphrase wrong, and offers the recovery key, which needs no Argon2id (M01-23b). Where the system ends the tab instead, no message can appear. Phones with little memory have not been tried (M11-08).
- Nobody has encrypted a project yet, so there is nothing to convert. The fixed vectors were computed anew by a script that first reproduced the old ones.
