# ADR-0012: Encryption at rest and in transit

- **Status:** Accepted (the Argon2id implementation is chosen by the spike in M00-09a)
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

M00-09a spike, accepted when all hold:

- known-answer tests pass (Wycheproof AES-GCM, RFC 5869, RFC 4231, RFC 9106);
- the Python reference implementation decrypts a suite-1 project written by the app;
- unlock ≤ 1.5 s and Argon2id with m = 64 MiB runs without memory errors on the maintainer's Android phone and iPad;
- encrypting an update file ≤ 2 ms on the phone;
- the chosen Argon2id build is maintained and MIT-, BSD-, ISC- or Apache-licensed; the choice is recorded in this ADR.
