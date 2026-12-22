# ADR-0012: Encryption at rest and in transit

- **Status:** Accepted (the Argon2id implementation is chosen by the spike: compared in M00-09a, measured on the devices and decided in M00-09f)
- **Date:** 2026-11-25
- **Related:** ENC-01…ENC-10, SYN-04, [encryption.md](../tech/encryption.md), ADR-0001, ADR-0006, ADR-0011

## Context

The maintainer requires that users can protect stored data with strong encryption against eavesdropping. Scholion stores unpublished research, client-related legal work and personal notes on devices, in synced cloud folders, in backups and in archives that users pass around. There is no server that could hold keys, and users must be able to work offline on phones, tablets and laptops. Unlocking must stay fast on a mid-range phone (about one second) and encryption must not become an entry barrier. Data recorded today may be attacked later with quantum computers.

## Decision

1. **Optional per project, available from M01.** Encrypted projects keep every byte on disk encrypted: updates, snapshots, attachments, change sets, caches, backups and archives. No plain-text mirror unless the user opts in to a local, non-synced copy.
2. **Standard primitives through Web Crypto**: AES-256-GCM in the STREAM construction (64 KiB segments, per-file keys via HKDF-SHA-256, key commitment, associated data binding project, kind and name), HMAC-SHA-256 for names and key-change records. **Argon2id** (RFC 9106; m ≥ 64 MiB, t ≥ 3, p = 1, calibrated to about one second) in WebAssembly turns the passphrase into a key. No PBKDF2 fallback.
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
- The storage envelope carries a suite field from M00 on; every reader handles suite 0 (plain) and suite 1 (encrypted).
- Agents get no plain files from encrypted projects; MCP access works only through the unlocked desktop app.
- Passkey unlock waits for the final domain (passkeys are bound to it), which D-04 places before the public beta.
- New package `packages/crypto` with a strict rule set (`.claude/rules/crypto.md`); every change is security-reviewed.
- Bundle: Argon2id WASM and the crypto code load only when an encrypted project is opened or created.

## Verification

The spike (M00-09a, M00-09f) and the crypto core (M00-09b … 09d), accepted when all hold:

- known-answer tests pass (Wycheproof AES-GCM, RFC 5869, RFC 4231, RFC 9106; for an Argon2id build that takes no associated data, vectors from OpenSSL instead, see below);
- the Python reference implementation decrypts a suite-1 project written by the app;
- unlock ≤ 1.5 s and Argon2id with m = 64 MiB runs without memory errors on the maintainer's Android phone and iPad;
- encrypting an update file ≤ 2 ms on the phone;
- the chosen Argon2id build is maintained and MIT-, BSD-, ISC- or Apache-licensed; the choice is recorded in this ADR.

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
| Checks its inputs | yes | no: a missing or 2-byte salt and 2.5 passes are accepted | yes | yes |
| Leaves in its memory | the last block, from which the key follows | the last block, from which the key follows | most of the password and the key; the 64 MiB are wiped | nothing (read, not probed) |
| Source of the shipped WASM | C in the package; the WASM of 4.13.0 differs from 4.12.0, `argon2.c` does not | C in the package, built with an unpinned Emscripten image | C not in the package; the WASM is committed to its repository, so the provenance does not cover its build | – (readable JavaScript) |
| Peak memory in Node, above the start | 73 MiB | 91 MiB | 69 MiB | 76 MiB |

Unlock with m = 64 MiB, t = 3, p = 1, from starting the worker to its answer: median of 5 runs in ms on the cloud machine (4 cores of a Xeon at 2.8 GHz, 2026-12-22, Playwright's browsers). It compares the builds; it says nothing about a phone.

| | hash-wasm | argon2id | @phi-ag/argon2 | @noble/hashes |
|---|---|---|---|---|
| Chromium | 452 | 418 | 310 | 1,142 |
| Firefox | 469 | 528 | 298 | 1,237 |
| WebKit | 448 | 443 | 340 | 889 |

- **The test vector of RFC 9106 has a secret and associated data.** hash-wasm takes no associated data and @phi-ag/argon2 neither, so neither can compute it; the app uses neither input. For them three vectors without both stand in, among them the parameters of an unlock. Their tags come from OpenSSL through Node's `crypto.argon2Sync`, and a test proves that this OpenSSL computes the vector of the RFC (`spikes/lab/config/argon2id-vectors.test.ts`).
- **All four compute the same keys** in Chromium, Firefox and WebKit, under the lab's content security policy with Trusted Types enforced (`e2e/lab/argon2id.spec.ts`). Loading a build takes 6 to 18 ms; nearly all the rest is the derivation.
- **Speed is security here:** what a faster build saves is spent on more passes at the same waiting time, and an attacker has to spend them too.
- **Peak memory** is the growth of the process's resident high-water mark (`VmHWM`) over one unlock in Node 26, each build in a process of its own.
- **argon2-browser** was left out: its last release is from 2021-06-05.
- **Whichever build wins** (security review, 2026-12-22): it runs in a worker of its own that ends after one derivation; `packages/crypto` checks salt length, whole numbers, minimum and maximum itself; the worker turns the output into a non-extractable `CryptoKey` and hands out nothing else; and the hash of the WASM file is pinned, because no build proves that its WASM comes from its source. argon2id's `wasm.c` is small enough to be rebuilt in CI, which would close that gap.
- **Not decided yet.** M00-09f decides, with the numbers of the Galaxy S21 FE, the iPad and the laptop.
